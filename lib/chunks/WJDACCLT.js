/* sint3d · © 2026 SintLab */
import{f as P}from"./ZCVJ5N2Q.js";import{b as u}from"./Z4SOSOOW.js";var O="rgba32float",C=`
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
`,z=`
struct Sint3dDenoiseParams {
uvScale: vec2f,
uvOffset: vec2f,
maxHistory: f32,
clip: f32,
depthTolerance: f32,
planeSigma: f32,
normalPower: f32,
}
`,q=`
${P}
${z}
${C}
struct Sint3dDenoisePrevious { viewProj: mat4x4f }
struct Sint3dDenoiseGap { gap: i32 }


fn sint3dDenoiseWorld(texel: vec2i, depth: f32) -> vec3f {
let uv = vec2f(texel) * params.uvScale + params.uvOffset;
let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
let inCamera = vec3f((ndc.x + view.proj[2][0]) / view.proj[0][0], (ndc.y + view.proj[2][1]) / view.proj[1][1], -1.0) * depth;
return view.eye + inCamera * mat3x3f(view.view[0].xyz, view.view[1].xyz, view.view[2].xyz);
}
`,m=`
${q}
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
`,y=class{label;params;#l;#n;#s;#o;#a;#f;#m;#e;#t;#r;#u=0;#i=!1;constructor(e,r,n,o,i,s){this.label=r.label,this.#l=e,this.#t=r.width,this.#r=r.height,this.#m=r.uv!==void 0,this.#e=n,this.params=o,this.#n=i.accumulate,this.#s=i.first,this.#o=i.rest,this.#a=i.remember,this.#f=s}get width(){return this.#t}get height(){return this.#r}get geometry(){return this.#e.geometry}get noisy(){return this.#e.noisy}get result(){return this.#e.softened[this.#o.length&1]}run(e){if(this.#i)throw new u("usage",`denoise "${this.label}": run after destroy()`,this.label);let r=this.#u&1;this.#u++;let n=Math.ceil(this.#t/8),o=Math.ceil(this.#r/8);e.compute(this.#n[r],n,o),e.compute(this.#s[r],n,o);for(let i of this.#o)e.compute(i,n,o);e.compute(this.#a,n,o)}resize(e,r){if(this.#i)throw new u("usage",`denoise "${this.label}": resize after destroy()`,this.label);if(!Number.isInteger(e)||!Number.isInteger(r)||e<1||r<1)throw new u("usage",`denoise "${this.label}": resize needs positive integers, got ${e} and ${r}`,this.label);if(e===this.#t&&r===this.#r)return;let n=this.#e;this.#e=T(this.#l,this.label,e,r),this.#t=e,this.#r=r,this.#u=0,B(this.#e,this.#n,this.#s,this.#o,this.#a),this.#m||this.params.write(0,{uvScale:[1/e,1/r],uvOffset:[.5/e,.5/r]});for(let o of $(n))o.destroy()}destroy(){if(!this.#i){this.#i=!0;for(let e of this.#f)e.destroy();for(let e of $(this.#e))e.destroy()}}};function T(t,e,r,n){let o=(i,s)=>t.texture({label:`${e} ${i}`,width:r,height:n,format:s,storage:!0});return{geometry:o("geometry",O),geometryBefore:o("geometry before",O),noisy:o("noisy","rgba16float"),history:[o("history 0","rgba16float"),o("history 1","rgba16float")],age:[o("age 0","r32float"),o("age 1","r32float")],softened:[o("softened 0","rgba16float"),o("softened 1","rgba16float")]}}var $=t=>[t.geometry,t.geometryBefore,t.noisy,...t.history,...t.age,...t.softened],_=(t,e)=>({noisy:t.noisy.view,geometry:t.geometry.view,geometryBefore:t.geometryBefore.view,historyBefore:t.history[1-e].view,ageBefore:t.age[1-e].view,historyOut:t.history[e].view,ageOut:t.age[e].view}),v=(t,e,r)=>({source:(e===0?t.history[r]:t.softened[e-1&1]).view,geometry:t.geometry.view,softenedOut:t.softened[e&1].view}),K=t=>({geometry:t.geometry.view,geometryBeforeOut:t.geometryBefore.view});function B(t,e,r,n,o){e.forEach((i,s)=>i.bind(_(t,s))),r.forEach((i,s)=>i.bind(v(t,0,s))),n.forEach((i,s)=>i.bind(v(t,s+1,0))),o.bind(K(t))}async function G(t,e){if(!e.label)throw new u("usage","denoise needs a label");let{label:r,view:n,width:o,height:i}=e;if(n.count!==1)throw new u("usage",`denoise "${r}": view must be a single camera, got a view set with ${n.count} views`,r);if(!Number.isInteger(o)||!Number.isInteger(i)||o<1||i<1)throw new u("usage",`denoise "${r}": width and height must be positive integers, got ${o} and ${i}`,r);let s=e.passes??2;if(!Number.isInteger(s)||s<1||s>6)throw new u("usage",`denoise "${r}": passes must be an integer from 1 to 6, got ${s}`,r);let c=T(t,r,o,i),l=t.buffer({label:`${r} params`,wgsl:z,struct:"Sint3dDenoiseParams",usage:"uniform"});l.write(0,{uvScale:e.uv?.scale??[1/o,1/i],uvOffset:e.uv?.offset??[.5/o,.5/i],maxHistory:e.maxHistory??32,clip:e.clip??2.5,depthTolerance:e.depthTolerance??.03,planeSigma:e.planeSigma??.01,normalPower:e.normalPower??16});let g=t.buffer({label:`${r} previous`,wgsl:m,struct:"Sint3dDenoisePrevious",usage:"storage"}),b=Array.from({length:s},(a,f)=>{let d=t.buffer({label:`${r} gap ${f}`,wgsl:m,struct:"Sint3dDenoiseGap",usage:"uniform"});return d.write(0,{gap:1<<f}),d}),x=a=>Promise.all([a(0),a(1)]),h=await x(a=>t.computeKernel({label:`${r} accumulate ${a}`,code:m,entry:"accumulate",bindings:{view:n.buffer,params:l,previous:g,..._(c,a)}})),w=(a,f,d)=>t.computeKernel({label:`${r} soften ${a}`,code:m,entry:"soften",bindings:{view:n.buffer,params:l,spacing:b[f],...v(c,f,d)}}),D=await x(a=>w(`0 from history ${a}`,0,a)),p=[];for(let a=1;a<s;a++)p.push(await w(String(a),a,0));let S=await t.computeKernel({label:`${r} remember`,code:m,entry:"remember",bindings:{view:n.buffer,previousOut:g,...K(c)}});return new y(t,e,c,l,{accumulate:h,first:D,rest:p,remember:S},[...h,...D,...p,S,l,g,...b])}export{O as a,C as b,z as c,y as d,G as e};
