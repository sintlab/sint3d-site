/* sint3d · © 2026 SintLab */
import{e as F}from"../chunks/HKBZ3LQF.js";import{a as D}from"../chunks/T7Z7ZRNW.js";import{f as L}from"../chunks/ZCVJ5N2Q.js";import{b as d}from"../chunks/Z4SOSOOW.js";var A=["rgba16float","rgba8unorm","rg16float"],C=`
fn sint3dScreenEncode(n: vec3f) -> vec2f {
let p = n.xy / (abs(n.x) + abs(n.y) + abs(n.z));
let folded = (1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0));
return select(p, folded, n.z < 0.0);
}

fn sint3dScreenDecode(e: vec2f) -> vec3f {
var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
let t = max(-n.z, 0.0);
n.x += select(t, -t, n.x >= 0.0);
n.y += select(t, -t, n.y >= 0.0);
return normalize(n);
}

struct Sint3dScreenSurface {
@location(0) light: vec4f,
@location(1) albedo: vec4f,
@location(2) normal: vec4f,
}


fn sint3dScreenSurface(light: vec3f, albedo: vec3f, normal: vec3f) -> Sint3dScreenSurface {
return Sint3dScreenSurface(vec4f(light, 1.0), vec4f(sqrt(saturate(albedo)), 1.0), vec4f(sint3dScreenEncode(normalize(normal)), 0.0, 0.0));
}
`,P=`
struct Sint3dScreenParams {
sky: vec3f,
radius: f32,
ground: vec3f,
thickness: f32,
full: vec2f,
maxPixels: f32,
frame: u32,
slices: u32,
steps: u32,
show: u32,
bounce: f32,
exposure: f32,
bloom: f32,
bloomScale: f32,
}
`,_=`
${L}
${P}
${C}
const PI = 3.14159265;


fn sint3dScreenNoise(p: vec2f) -> f32 {
return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715))));
}


fn sint3dScreenPosition(uv: vec2f, depth: f32) -> vec3f {
let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
let inCamera = vec3f((ndc.x + view.proj[2][0]) / view.proj[0][0], (ndc.y + view.proj[2][1]) / view.proj[1][1], -1.0) * depth;
return view.eye + inCamera * mat3x3f(view.view[0].xyz, view.view[1].xyz, view.view[2].xyz);
}


fn sint3dScreenWorld(texel: vec2i, depth: f32) -> vec3f {
return sint3dScreenPosition((vec2f(texel * 2) + 0.5) / params.full, depth);
}
`,E=`
${_}
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var<uniform> params: Sint3dScreenParams;
@group(0) @binding(2) var depthMap: texture_depth_2d;
@group(0) @binding(3) var normalMap: texture_2d<f32>;
@group(0) @binding(4) var geometryOut: texture_storage_2d<rgba32float, write>;

@compute @workgroup_size(8, 8)
fn gather(@builtin(global_invocation_id) id: vec3u) {
if (any(id.xy >= textureDimensions(geometryOut))) { return; }
let pixel = min(id.xy * 2u, vec2u(params.full) - 1u);
let depth = textureLoad(depthMap, pixel, 0);
var g = vec4f(0.0);

if (depth < 1.0) { g = vec4f(view.proj[3][2] / (depth + view.proj[2][2]), textureLoad(normalMap, pixel, 0).xy, 0.0); }
textureStore(geometryOut, id.xy, g);
}
`,H=`
${_}
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var<uniform> params: Sint3dScreenParams;
@group(0) @binding(2) var geometry: texture_2d<f32>;
@group(0) @binding(3) var lit: texture_2d<f32>;
@group(0) @binding(4) var bilinear: sampler;
@group(0) @binding(5) var tracedOut: texture_storage_2d<rgba16float, write>;


fn arc(x: f32, n: f32) -> f32 {
return sign(x) * (cos(n) - cos(2.0 * x - n) + 2.0 * x * sin(n)) * 0.25;
}

@compute @workgroup_size(8, 8)
fn trace(@builtin(global_invocation_id) id: vec3u) {
let size = vec2i(textureDimensions(geometry));
let p = vec2i(id.xy);
if (any(p >= size)) { return; }
let g = textureLoad(geometry, p, 0);
let shift = 5.588238 * f32(params.frame % 64u);
let turn = sint3dScreenNoise(vec2f(p) + shift);
let offset = sint3dScreenNoise(vec2f(p) + shift + vec2f(47.0, 17.0));
let cut = sint3dScreenNoise(vec2f(p) + shift + vec2f(101.0, 59.0));

let reach = min(params.radius * view.proj[1][1] * 0.5 * f32(size.y) / max(g.x, 1e-6), params.maxPixels * 0.5 * mix(0.35, 1.0, cut));
if (g.x <= 0.0 || reach < 1.5) {
textureStore(tracedOut, p, vec4f(0.0, 0.0, 0.0, 1.0));
return;
}
let P = sint3dScreenWorld(p, g.x);
let N = sint3dScreenDecode(g.yz);
let V = normalize(view.eye - P);
let right = vec3f(view.view[0].x, view.view[1].x, view.view[2].x);
let up = vec3f(view.view[0].y, view.view[1].y, view.view[2].y);
let thick = params.thickness * (1.0 + 0.05 * g.x);
let limit = params.radius * mix(0.5, 1.0, cut);

var visibility = 0.0;
var bounce = vec3f(0.0);
var total = 0.0;
for (var i = 0u; i < params.slices; i++) {

let phi = (f32(i) + turn) * PI / f32(params.slices);
let onScreen = vec2f(cos(phi), -sin(phi));
let across = right * cos(phi) + up * sin(phi);
let axis = normalize(cross(across, V));
let inSlice = N - axis * dot(N, axis);
let inSliceLength = length(inSlice);
if (inSliceLength < 1e-4) { continue; }
let n = sign(dot(across - dot(across, V) * V, inSlice)) * acos(clamp(dot(inSlice, V) / inSliceLength, -1.0, 1.0));
let lowest = arc(n - PI * 0.5, n);
let span = cos(n) + n * sin(n);


var occluded = 0u;
var gathered = vec3f(0.0);
for (var side = -1.0; side <= 1.0; side += 2.0) {
for (var s = 0u; s < params.steps; s++) {

let t = (f32(s) + offset) / f32(params.steps);
let q = p + vec2i(round(onScreen * (side * (1.0 + t * t * (reach - 1.0)))));
if (any(q < vec2i(0)) || any(q >= size)) { break; }
let gs = textureLoad(geometry, q, 0);
if (gs.x <= 0.0) { continue; }
let delta = sint3dScreenWorld(q, gs.x) - P;
let range = length(delta);
if (range > limit || range < 1e-5) { continue; }

let front = delta / range;
let back = normalize(delta - V * thick);
let a = side * acos(clamp(dot(front, V), -1.0, 1.0));
let b = side * acos(clamp(dot(back, V), -1.0, 1.0));
let lowAngle = clamp(min(a, b), n - PI * 0.5, n + PI * 0.5);
let highAngle = clamp(max(a, b), n - PI * 0.5, n + PI * 0.5);
let first = u32(round(saturate((arc(lowAngle, n) - lowest) / span) * 32.0));
let last = u32(round(saturate((arc(highAngle, n) - lowest) / span) * 32.0));
if (last <= first) { continue; }
let mask = (0xFFFFFFFFu >> (32u - (last - first))) << first;
let fresh = countOneBits(mask & ~occluded);
occluded |= mask;

if (fresh > 0u) {
let radiance = min(textureSampleLevel(lit, bilinear, (vec2f(q * 2) + 0.5) / params.full, 0.0).rgb, vec3f(8.0));
gathered += radiance * (saturate(dot(sint3dScreenDecode(gs.yz), -front)) * f32(fresh) / 32.0);
}
}
}
let weight = inSliceLength * span;
visibility += weight * (1.0 - f32(countOneBits(occluded)) / 32.0);
bounce += weight * gathered;
total += weight;
}
if (total <= 0.0) {
textureStore(tracedOut, p, vec4f(0.0, 0.0, 0.0, 1.0));
return;
}
textureStore(tracedOut, p, vec4f(bounce / total, visibility / total));
}
`,U=`
${_}
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var<uniform> params: Sint3dScreenParams;
@group(0) @binding(2) var lightMap: texture_2d<f32>;
@group(0) @binding(3) var albedoMap: texture_2d<f32>;
@group(0) @binding(4) var normalMap: texture_2d<f32>;
@group(0) @binding(5) var depthMap: texture_depth_2d;
@group(0) @binding(6) var indirect: texture_2d<f32>;
@group(0) @binding(7) var geometry: texture_2d<f32>;

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
return vec4f(f32(index & 1u) * 4.0 - 1.0, f32(index >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fragment(@builtin(position) at: vec4f) -> @location(0) vec4f {
let pixel = vec2i(at.xy);
let light = textureLoad(lightMap, pixel, 0).rgb;
let depth = textureLoad(depthMap, pixel, 0);
if (depth >= 1.0) { return vec4f(light, 1.0); }
let z = view.proj[3][2] / (depth + view.proj[2][2]);
let N = sint3dScreenDecode(textureLoad(normalMap, pixel, 0).xy);

let size = vec2i(textureDimensions(geometry));
let h = vec2f(pixel) * 0.5;
let base = vec2i(floor(h));
let f = h - floor(h);
var sum = vec4f(0.0);
var weight = 0.0;
var closest = vec4f(0.0, 0.0, 0.0, 1.0);
var best = -1.0;
for (var j = 0; j < 4; j++) {
let corner = vec2i(j & 1, j >> 1u);
let q = min(base + corner, size - vec2i(1));
let gq = textureLoad(geometry, q, 0);
if (gq.x <= 0.0) { continue; }
let alike = exp(-abs(gq.x - z) / (0.02 * z)) * pow(max(dot(N, sint3dScreenDecode(gq.yz)), 0.0), 8.0);
let w = mix(1.0 - f.x, f.x, f32(corner.x)) * mix(1.0 - f.y, f.y, f32(corner.y)) * alike;
let value = textureLoad(indirect, q, 0);
sum += w * value;
weight += w;
if (alike > best) {
best = alike;
closest = value;
}
}

let gi = select(closest, sum / max(weight, 1e-6), weight > 0.02);
let stored = textureLoad(albedoMap, pixel, 0).rgb;
let ambient = mix(params.ground, params.sky, N.y * 0.5 + 0.5);
return vec4f(light + stored * stored * (ambient * gi.a + gi.rgb * params.bounce), 1.0);
}
`,R=t=>`
@group(0) @binding(0) var source: texture_2d<f32>;
@group(0) @binding(1) var bilinear: sampler;

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
return vec4f(f32(index & 1u) * 4.0 - 1.0, f32(index >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

fn tap(uv: vec2f, x: f32, y: f32) -> vec3f {
return min(textureSampleLevel(source, bilinear, uv + vec2f(x, y) / vec2f(textureDimensions(source)), 0.0).rgb, vec3f(64.0));
}

fn box(a: vec3f, b: vec3f, c: vec3f, d: vec3f) -> vec4f {
let mean = (a + b + c + d) * 0.25;
let weight = ${t?"1.0 / (1.0 + dot(mean, vec3f(0.2126, 0.7152, 0.0722)))":"1.0"};
return vec4f(mean * weight, weight);
}

@fragment
fn fragment(@builtin(position) at: vec4f) -> @location(0) vec4f {
let uv = at.xy / vec2f(max(textureDimensions(source) / 2u, vec2u(1u)));
let a = tap(uv, -2.0, -2.0);
let b = tap(uv, 0.0, -2.0);
let c = tap(uv, 2.0, -2.0);
let d = tap(uv, -2.0, 0.0);
let e = tap(uv, 0.0, 0.0);
let f = tap(uv, 2.0, 0.0);
let g = tap(uv, -2.0, 2.0);
let h = tap(uv, 0.0, 2.0);
let i = tap(uv, 2.0, 2.0);

let sum = box(tap(uv, -1.0, -1.0), tap(uv, 1.0, -1.0), tap(uv, -1.0, 1.0), tap(uv, 1.0, 1.0)) * 0.5
+ (box(a, b, d, e) + box(b, c, e, f) + box(d, e, g, h) + box(e, f, h, i)) * 0.125;
return vec4f(sum.rgb / sum.a, 1.0);
}
`,J=t=>`
@group(0) @binding(0) var lower: texture_2d<f32>;
@group(0) @binding(1) var same: texture_2d<f32>;
@group(0) @binding(2) var bilinear: sampler;

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
return vec4f(f32(index & 1u) * 4.0 - 1.0, f32(index >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

fn tap(uv: vec2f, x: f32, y: f32) -> vec3f {
return textureSampleLevel(lower, bilinear, uv + vec2f(x, y) / vec2f(textureDimensions(lower)), 0.0).rgb;
}


@fragment
fn fragment(@builtin(position) at: vec4f) -> @location(0) vec4f {
let uv = at.xy / vec2f(textureDimensions(same));
let tent = (tap(uv, 0.0, 0.0) * 4.0
+ (tap(uv, -1.0, 0.0) + tap(uv, 1.0, 0.0) + tap(uv, 0.0, -1.0) + tap(uv, 0.0, 1.0)) * 2.0
+ tap(uv, -1.0, -1.0) + tap(uv, 1.0, -1.0) + tap(uv, -1.0, 1.0) + tap(uv, 1.0, 1.0)) / 16.0;
return vec4f(textureLoad(same, vec2i(at.xy), 0).rgb + tent * ${t.toFixed(4)}, 1.0);
}
`,Q={neutral:"sint3dTonemapNeutral(color)",aces:"sint3dTonemapAces(color)",none:"color"},X=(t,e)=>`
${P}
${D}
@group(0) @binding(0) var<uniform> params: Sint3dScreenParams;
@group(0) @binding(1) var lit: texture_2d<f32>;
@group(0) @binding(2) var indirect: texture_2d<f32>;
@group(0) @binding(3) var lightMap: texture_2d<f32>;
@group(0) @binding(4) var bilinear: sampler;
${e?"@group(0) @binding(5) var glow: texture_2d<f32>;":""}

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
return vec4f(f32(index & 1u) * 4.0 - 1.0, f32(index >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fragment(@builtin(position) at: vec4f) -> @location(0) vec4f {
let uv = at.xy / params.full;
var color = textureLoad(lit, vec2i(at.xy), 0).rgb;

${e?"color = mix(color, textureSampleLevel(glow, bilinear, uv, 0.0).rgb * params.bloomScale, params.bloom);":""}
let gi = textureSampleLevel(indirect, bilinear, uv, 0.0);
if (params.show == 1u) { color = vec3f(gi.a); }
if (params.show == 2u) { color = gi.rgb * params.bounce; }
if (params.show == 3u) { color = textureLoad(lightMap, vec2i(at.xy), 0).rgb; }
color *= params.exposure;

let noise = fract(52.9829189 * fract(dot(at.xy, vec2f(0.06711056, 0.00583715))));
return vec4f(sint3dToDisplay(${Q[t]}) + (noise - 0.5) / 255.0, 1.0);
}
`,k=class{label;params;#a;#t;#e;#n=0;#r=!1;constructor(e,r,i,o){this.label=r.label,this.params=i,this.#a=e,this.#t=r,this.#e=o}get targets(){return this.#e.targets}get lit(){return this.#e.lit}get indirect(){return this.#e.clean.result}#i(e){if(this.#r)throw new d("usage",`screen "${this.label}": ${e} after destroy()`,this.label)}pass(e){this.#i("pass");let[r]=this.#e.targets;if(r.width!==e.width||r.height!==e.height)throw new d("usage",`screen "${this.label}": the canvas is ${e.width}x${e.height} but the buffers were created at ${r.width}x${r.height}. Call await screen.resize() after the canvas size changes`,this.label);let i=this.#t.background??this.#t.sky??[.3,.35,.45];return e.pass({label:`${this.label} gbuffer`,target:this.#e.targets,clear:[[i[0],i[1],i[2],1],[0,0,0,0],[0,0,0,0]],depth:"clear"})}draw(e){this.#i("draw");let r=this.#e;this.params.write(0,{frame:this.#n}),this.#n++;let[i,o]=r.groups;e.compute(r.gather,i,o),e.compute(r.trace,i,o),r.clean.run(e);let a=e.pass({label:`${this.label} composite`,target:r.lit});a.draw(r.composite,3),a.end();for(let f of r.bloom){let g=e.pass({label:f.kernel.label,target:f.target});g.draw(f.kernel,3),g.end()}let l=e.pass({label:`${this.label} final`});l.draw(r.final,3),l.end()}async resize(){this.#i("resize"),O(this.#e),this.#e=await V(this.#a,this.#t,this.params)}destroy(){this.#r||(this.#r=!0,O(this.#e),this.params.destroy())}};function O(t){for(let e of[t.gather,t.trace,t.composite,t.final,...t.bloom.map(r=>r.kernel)])e.destroy();for(let e of[...t.targets,t.lit,...t.bloomTargets])e.destroy();t.clean.destroy()}async function V(t,e,r){let{label:i,view:o}=e,{width:a,height:l}=t.canvas,f=Math.ceil(a/2),g=Math.ceil(l/2),[N,j,q]=A,v=t.target({label:`${i} light`,width:a,height:l,format:N}),z=t.target({label:`${i} albedo`,width:a,height:l,format:j}),x=t.target({label:`${i} normal`,width:a,height:l,format:q}),p=t.target({label:`${i} lit`,width:a,height:l,format:"rgba16float"}),u=await F(t,{label:`${i} denoise`,view:o,width:f,height:g,uv:{scale:[2/a,2/l],offset:[.5/a,.5/l]},maxHistory:e.maxHistory??32,passes:2}),b=t.sampler({label:`${i} bilinear`});r.write(0,{full:[a,l]});let K=await t.computeKernel({label:`${i} gather`,code:E,bindings:{view:o.buffer,params:r,depthMap:v.depthView,normalMap:x.view,geometryOut:u.geometry.view}}),W=await t.computeKernel({label:`${i} trace`,code:H,bindings:{view:o.buffer,params:r,geometry:u.geometry.view,lit:p.view,bilinear:b,tracedOut:u.noisy.view}}),B=await t.drawKernel({label:`${i} composite`,code:U,bindings:{view:o,params:r,lightMap:v.view,albedoMap:z.view,normalMap:x.view,depthMap:v.depthView,indirect:u.result.view,geometry:u.geometry.view},format:"rgba16float"}),w=e.bloom===!1?void 0:e.bloom??{},y=[],S=[],m,T=1;if(w){let M=w.radius??.6,s=[];for(let n=a>>1,c=l>>1;s.length<6&&Math.min(n,c)>=8;n>>=1,c>>=1)s.push(t.target({label:`${i} bloom down ${s.length}`,width:n,height:c,format:"rgba16float"}));for(let[n,c]of s.entries()){let I=n===0?p:s[n-1];S.push({target:c,kernel:await t.drawKernel({label:`${i} bloom down ${n}`,code:R(n===0),bindings:{source:I.view,bilinear:b},format:"rgba16float"})})}let h=s[s.length-1],$=1;for(let n=s.length-2;n>=0&&h;n--){let c=t.target({label:`${i} bloom up ${n}`,width:s[n].width,height:s[n].height,format:"rgba16float"});S.push({target:c,kernel:await t.drawKernel({label:`${i} bloom up ${n}`,code:J(M),bindings:{lower:h.view,same:s[n].view,bilinear:b},format:"rgba16float"})}),y.push(c),h=c,$=1+M*$}y.push(...s),m=h,T=1/$}r.write(0,{bloom:m?w?.strength??.04:0,bloomScale:T});let G=await t.drawKernel({label:`${i} final`,code:X(e.tonemap??"neutral",m!==void 0),bindings:{params:r,lit:p.view,indirect:u.result.view,lightMap:v.view,bilinear:b,...m?{glow:m.view}:{}}});return{targets:[v,z,x],lit:p,clean:u,bloomTargets:y,gather:K,trace:W,composite:B,bloom:S,final:G,groups:[Math.ceil(f/8),Math.ceil(g/8)]}}async function re(t,e){if(!e.label)throw new d("usage","screen needs a label");let{label:r}=e;if(e.view.count!==1)throw new d("usage",`screen "${r}": view must be a single camera, got a view set with ${e.view.count} views`,r);let i=e.slices??2,o=e.steps??8;if(!Number.isInteger(i)||i<1||!Number.isInteger(o)||o<1)throw new d("usage",`screen "${r}": slices and steps must be positive integers, got ${i} and ${o}`,r);let a=t.buffer({label:`${r} params`,wgsl:P,struct:"Sint3dScreenParams",usage:"uniform"});return a.write(0,{sky:e.sky??[.3,.35,.45],ground:e.ground??[.1,.09,.08],radius:e.radius??1,thickness:e.thickness??.5,maxPixels:e.maxPixels??128,slices:i,steps:o,show:0,bounce:e.bounce??1,exposure:e.exposure??1}),new k(t,e,a,await V(t,e,a))}export{k as Screen,re as screen,A as screenGbufferFormats,P as screenParamsWgsl,C as screenWgsl};
