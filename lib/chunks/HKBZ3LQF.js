/* sint3d · © 2026 SintLab */
import{f as q}from"./ZCVJ5N2Q.js";import{b as c}from"./Z4SOSOOW.js";var T="rgba32float",C=`
fn sint3dDenoiseEncode(n: vec3f) -> vec2f {
let p = n.xy / (abs(n.x) + abs(n.y) + abs(n.z));
let folded = (1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0));
return select(p, folded, n.z < 0.0);
}

fn sint3dDenoiseDecode(e: vec2f) -> vec3f {
var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
let t = max(-n.z, 0.0);
n.x += select(t, -t, n.x >= 0.0);
n.y += select(t, -t, n.y >= 0.0);
return normalize(n);
}

fn sint3dDenoiseGeometry(viewDepth: f32, normal: vec3f, kind: u32) -> vec4f {
return vec4f(viewDepth, sint3dDenoiseEncode(normalize(normal)), f32(kind));
}
`,K=`
struct Sint3dDenoiseParams {
uvScale: vec2f,
uvOffset: vec2f,
maxHistory: f32,
clip: f32,
depthTolerance: f32,
planeSigma: f32,
normalPower: f32,
}
`,B=`
${q}
${K}
${C}
struct Sint3dDenoisePrevious { viewProj: mat4x4f }
struct Sint3dDenoiseGap { gap: i32 }


fn sint3dDenoiseWorld(texel: vec2i, depth: f32) -> vec3f {
let uv = vec2f(texel) * params.uvScale + params.uvOffset;
let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
let inCamera = vec3f((ndc.x + view.proj[2][0]) / view.proj[0][0], (ndc.y + view.proj[2][1]) / view.proj[1][1], -1.0) * depth;
return view.eye + inCamera * mat3x3f(view.view[0].xyz, view.view[1].xyz, view.view[2].xyz);
}
`,d=`
${B}
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var<uniform> params: Sint3dDenoiseParams;
@group(0) @binding(2) var<storage, read> previous: Sint3dDenoisePrevious;
@group(0) @binding(3) var noisy: texture_2d<f32>;
@group(0) @binding(4) var geometry: texture_2d<f32>;
@group(0) @binding(5) var geometryBefore: texture_2d<f32>;
@group(0) @binding(6) var historyBefore: texture_2d<f32>;
@group(0) @binding(7) var ageBefore: texture_2d<f32>;
@group(0) @binding(8) var historyOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(9) var ageOut: texture_storage_2d<r32float, write>;
@group(0) @binding(10) var<uniform> spacing: Sint3dDenoiseGap;
@group(0) @binding(11) var source: texture_2d<f32>;
@group(0) @binding(12) var softenedOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(13) var<storage, read_write> previousOut: Sint3dDenoisePrevious;
@group(0) @binding(14) var geometryBeforeOut: texture_storage_2d<rgba32float, write>;

@compute @workgroup_size(8, 8)
fn accumulate(@builtin(global_invocation_id) id: vec3u) {
let size = vec2i(textureDimensions(geometry));
let p = vec2i(id.xy);
if (any(p >= size)) { return; }
let current = textureLoad(noisy, p, 0);
let g = textureLoad(geometry, p, 0);
if (g.x <= 0.0) {
textureStore(historyOut, p, current);
textureStore(ageOut, p, vec4f(0.0));
return;
}
let P = sint3dDenoiseWorld(p, g.x);
let N = sint3dDenoiseDecode(g.yz);
let V = normalize(view.eye - P);


var history = vec4f(0.0);
var age = 0.0;
var weight = 0.0;
let clip = previous.viewProj * vec4f(P, 1.0);
if (clip.w > 0.0) {
let h = ((clip.xy / clip.w * vec2f(0.5, -0.5) + 0.5) - params.uvOffset) / params.uvScale;
let base = vec2i(floor(h));
let f = h - floor(h);

let tolerance = params.depthTolerance / max(abs(dot(N, V)), 0.05);
for (var j = 0; j < 4; j++) {
let corner = vec2i(j & 1, j >> 1u);
let q = base + corner;
if (any(q < vec2i(0)) || any(q >= size)) { continue; }
let before = textureLoad(geometryBefore, q, 0);
if (before.x <= 0.0 || before.w != g.w) { continue; }
let share = mix(1.0 - f.x, f.x, f32(corner.x)) * mix(1.0 - f.y, f.y, f32(corner.y));
let w = share * saturate(1.0 - abs(before.x - clip.w) / (tolerance * clip.w)) * step(0.8, dot(N, sint3dDenoiseDecode(before.yz)));
history += w * textureLoad(historyBefore, q, 0);
age += w * textureLoad(ageBefore, q, 0).x;
weight += w;
}
}
if (weight < 1e-3) {
textureStore(historyOut, p, current);
textureStore(ageOut, p, vec4f(1.0, 0.0, 0.0, 0.0));
return;
}
history /= weight;
age = age / weight * saturate(weight * 2.0);

var mean = vec4f(0.0);
var square = vec4f(0.0);
for (var y = -1; y <= 1; y++) {
for (var x = -1; x <= 1; x++) {
let c = textureLoad(noisy, clamp(p + vec2i(x, y), vec2i(0), size - vec2i(1)), 0);
mean += c;
square += c * c;
}
}
mean /= 9.0;
let deviation = sqrt(max(square / 9.0 - mean * mean, vec4f(0.0)));
history = clamp(history, mean - params.clip * deviation, mean + params.clip * deviation);


age = min(age + 1.0, params.maxHistory);
textureStore(historyOut, p, mix(history, current, 1.0 / age));
textureStore(ageOut, p, vec4f(age, 0.0, 0.0, 0.0));
}

@compute @workgroup_size(8, 8)
fn soften(@builtin(global_invocation_id) id: vec3u) {
let size = vec2i(textureDimensions(geometry));
let p = vec2i(id.xy);
if (any(p >= size)) { return; }
let g = textureLoad(geometry, p, 0);
if (g.x <= 0.0) {
textureStore(softenedOut, p, textureLoad(source, p, 0));
return;
}
let P = sint3dDenoiseWorld(p, g.x);
let N = sint3dDenoiseDecode(g.yz);
var taps = array(0.375, 0.25, 0.0625);
var sum = vec4f(0.0);
var weight = 0.0;
for (var y = -2; y <= 2; y++) {
for (var x = -2; x <= 2; x++) {
let q = p + vec2i(x, y) * spacing.gap;
if (any(q < vec2i(0)) || any(q >= size)) { continue; }
let gq = textureLoad(geometry, q, 0);
if (gq.x <= 0.0 || gq.w != g.w) { continue; }
let offPlane = abs(dot(N, sint3dDenoiseWorld(q, gq.x) - P));
let w = taps[abs(x)] * taps[abs(y)] * exp(-offPlane / (params.planeSigma * f32(spacing.gap) * g.x)) * pow(max(dot(N, sint3dDenoiseDecode(gq.yz)), 0.0), params.normalPower);
sum += w * textureLoad(source, q, 0);
weight += w;
}
}
textureStore(softenedOut, p, sum / max(weight, 1e-6));
}


@compute @workgroup_size(8, 8)
fn remember(@builtin(global_invocation_id) id: vec3u) {
if (all(id.xy == vec2u(0u))) { previousOut.viewProj = view.viewProj; }
if (any(id.xy >= textureDimensions(geometry))) { return; }
textureStore(geometryBeforeOut, id.xy, textureLoad(geometry, id.xy, 0));
}
`,D=class{label;width;height;geometry;noisy;result;params;#t;#r;#o;#i;#n;#a;#s=0;#e=!1;constructor(e,t,i,o,n){this.label=e.label,this.width=e.width,this.height=e.height,this.geometry=t.geometry,this.noisy=t.noisy,this.result=t.result,this.params=i,this.#t=o.accumulate,this.#r=o.first,this.#o=o.rest,this.#i=o.remember,this.#n=n,this.#a=[Math.ceil(e.width/8),Math.ceil(e.height/8)]}run(e){if(this.#e)throw new c("usage",`denoise "${this.label}": run after destroy()`,this.label);let t=this.#s&1;this.#s++;let[i,o]=this.#a;e.compute(this.#t[t],i,o),e.compute(this.#r[t],i,o);for(let n of this.#o)e.compute(n,i,o);e.compute(this.#i,i,o)}destroy(){if(!this.#e){this.#e=!0;for(let e of this.#n)e.destroy()}}};async function G(u,e){if(!e.label)throw new c("usage","denoise needs a label");let{label:t,view:i,width:o,height:n}=e;if(i.count!==1)throw new c("usage",`denoise "${t}": view must be a single camera, got a view set with ${i.count} views`,t);if(!Number.isInteger(o)||!Number.isInteger(n)||o<1||n<1)throw new c("usage",`denoise "${t}": width and height must be positive integers, got ${o} and ${n}`,t);let l=e.passes??2;if(!Number.isInteger(l)||l<1||l>6)throw new c("usage",`denoise "${t}": passes must be an integer from 1 to 6, got ${l}`,t);let s=(r,a)=>u.texture({label:`${t} ${r}`,width:o,height:n,format:a,storage:!0}),m=s("geometry",T),y=s("geometry before",T),w=s("noisy","rgba16float"),g=[s("history 0","rgba16float"),s("history 1","rgba16float")],x=[s("age 0","r32float"),s("age 1","r32float")],p=[s("softened 0","rgba16float"),s("softened 1","rgba16float")],f=u.buffer({label:`${t} params`,wgsl:K,struct:"Sint3dDenoiseParams",usage:"uniform"});f.write(0,{uvScale:e.uv?.scale??[1/o,1/n],uvOffset:e.uv?.offset??[.5/o,.5/n],maxHistory:e.maxHistory??32,clip:e.clip??2.5,depthTolerance:e.depthTolerance??.03,planeSigma:e.planeSigma??.01,normalPower:e.normalPower??16});let b=u.buffer({label:`${t} previous`,wgsl:d,struct:"Sint3dDenoisePrevious",usage:"storage"}),S=Array.from({length:l},(r,a)=>{let v=u.buffer({label:`${t} gap ${a}`,wgsl:d,struct:"Sint3dDenoiseGap",usage:"uniform"});return v.write(0,{gap:1<<a}),v}),P=r=>Promise.all([r(0,1),r(1,0)]),O=await P((r,a)=>u.computeKernel({label:`${t} accumulate ${r}`,code:d,entry:"accumulate",bindings:{view:i.buffer,params:f,previous:b,noisy:w.view,geometry:m.view,geometryBefore:y.view,historyBefore:g[a].view,ageBefore:x[a].view,historyOut:g[r].view,ageOut:x[r].view}})),_=(r,a,v)=>u.computeKernel({label:`${t} soften ${r}`,code:d,entry:"soften",bindings:{view:i.buffer,params:f,spacing:S[a],source:v.view,geometry:m.view,softenedOut:p[a&1].view}}),$=await P(r=>_(`0 from history ${r}`,0,g[r])),h=[];for(let r=1;r<l;r++)h.push(await _(String(r),r,p[r-1&1]));let z=await u.computeKernel({label:`${t} remember`,code:d,entry:"remember",bindings:{view:i.buffer,geometry:m.view,previousOut:b,geometryBeforeOut:y.view}});return new D(e,{geometry:m,noisy:w,result:p[l-1&1]},f,{accumulate:O,first:$,rest:h,remember:z},[...O,...$,...h,z,m,y,w,...g,...x,...p,f,b,...S])}export{T as a,C as b,K as c,D as d,G as e};
