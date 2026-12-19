/* sint3d · © 2026 SintLab */
import{a as _,b as U,c as I,e as G}from"../chunks/RNWUHWTG.js";import{b as F,d as L,f as B}from"../chunks/ZCVJ5N2Q.js";import{b as w}from"../chunks/Z4SOSOOW.js";var O=`
struct Sint3dSphere {
position: vec3f,
radius: f32,
color: vec3f,
}
`,W=`
fn sint3dOctEncode(n: vec3f) -> vec2f {
let p = n.xy / (abs(n.x) + abs(n.y) + abs(n.z));
let folded = (1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0));
return select(p, folded, n.z < 0.0);
}

fn sint3dOctDecode(e: vec2f) -> vec3f {
var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
let t = max(-n.z, 0.0);
n.x += select(t, -t, n.x >= 0.0);
n.y += select(t, -t, n.y >= 0.0);
return normalize(n);
}



struct Sint3dGbuffer {
@location(0) color: vec4f,
@location(1) normal: vec4f,
@location(2) viewDepth: vec4f,
}

fn sint3dGbuffer(viewDepth: f32, normal: vec3f, color: vec3f) -> Sint3dGbuffer {
return Sint3dGbuffer(vec4f(color, 0.0), vec4f(sint3dOctEncode(normal), 0.0, 0.0), vec4f(viewDepth, 0.0, 0.0, 0.0));
}


fn sint3dViewRay(view: mat4x4f, proj: mat4x4f, viewport: vec4f, pixel: vec2f) -> vec3f {
let ndc = vec2f((pixel.x - viewport.x) / viewport.z * 2.0 - 1.0, 1.0 - (pixel.y - viewport.y) / viewport.w * 2.0);
let dir = vec3f((ndc.x + proj[2][0]) / proj[0][0], (ndc.y + proj[2][1]) / proj[1][1], -1.0);
return dir * mat3x3f(view[0].xyz, view[1].xyz, view[2].xyz);
}
`,P=["rgba8unorm","rg16float","r32float"],K=`
struct Sint3dSphereParams {
lightViewProj: mat4x4f,
toLight: vec3f,
occlusionReach: f32,
lightRight: vec3f,
depthPerUnit: f32,
lightUp: vec3f,
shadowBias: f32,
floorColor: vec3f,
floorY: f32,
floorCenter: vec3f,
floorFade: f32,
shadowSpread: f32,
floorOn: f32,
shadowTexel: f32,
count: u32,
}
`,E=`
fn sint3dShade(color: vec3f, occlusion: f32, direct: f32, position: vec3f, normal: vec3f) -> vec3f {
return color * ((1.0 - occlusion * 0.7) * 0.5 + direct * 0.5);
}

fn sint3dBackground(ray: vec3f, uv: vec2f) -> vec3f {
return vec3f(0.8 + pow(saturate(dot(ray, params.toLight)), 1.5) * 0.2);
}
`,N=`



fn sint3dCorner(index: u32, small: bool) -> vec2f {
if (small) {
var triangle = array(vec2f(-1.7320508, -1.0), vec2f(1.7320508, -1.0), vec2f(0.0, 2.0), vec2f(0.0, 2.0));
return triangle[index];
}
return vec2f(f32(index & 1u), f32((index >> 1u) & 1u)) * 2.0 - 1.0;
}

const SINT3D_SMALL = 6.0;

struct Billboard { world: vec3f, visible: bool }



fn sint3dBillboard(eye: vec3f, center: vec3f, radius: f32, index: u32, pixels: f32) -> Billboard {
let toCenter = center - eye;
let d = length(toCenter);
if (radius <= 0.0 || d <= 1e-6) { return Billboard(center, false); }
let forward = toCenter / d;
let helper = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(forward.y) > 0.99);
let right = normalize(cross(forward, helper));
let up = cross(right, forward);

let half = radius * d / sqrt(max(d * d - radius * radius, 0.04 * d * d));
let corner = sint3dCorner(index, half * pixels < SINT3D_SMALL * d);
return Billboard(center + (right * corner.x + up * corner.y) * half, true);
}

const SINT3D_OUTSIDE = vec4f(0.0, 0.0, 2.0, 1.0);
`,x=`${B}${O}${K}${W}${_}${N}`,z=`
${O}${K}${_}${I}
struct Sint3dSphereDraw { vertices: u32, instances: u32, firstVertex: u32, firstInstance: u32 }
@group(0) @binding(0) var<uniform> params: Sint3dSphereParams;
@group(0) @binding(1) var<storage, read> spheres: array<Sint3dSphere>;
@group(0) @binding(2) var<storage, read_write> keys: array<Sint3dSortKey>;
@group(0) @binding(3) var<storage, read_write> counts: array<Sint3dSortCount>;
@group(0) @binding(4) var<storage, read> total: Sint3dSortTotal;
@group(0) @binding(5) var<storage, read_write> args: Sint3dSphereDraw;

@compute @workgroup_size(256)
fn pick(@builtin(global_invocation_id) id: vec3u) {
var key = ${U}u;
if (id.x < arrayLength(&keys)) {
if (id.x < params.count && spheres[id.x].radius > 0.0) { key = 0u; }
keys[id.x].key = key;
}
sint3dSortCount(key);
workgroupBarrier();
sint3dSortCounted(id.x);
}


@compute @workgroup_size(1)
fn arm() {
args = Sint3dSphereDraw(4u, total.count, 0u, 0u);
}
`,A=t=>`
${x}
@group(0) @binding(0) var<uniform> params: Sint3dSphereParams;
@group(0) @binding(1) var<storage, read> spheres: array<Sint3dSphere>;
${t?"@group(0) @binding(2) var<storage, read> order: array<Sint3dSortIndex>;":""}

struct Out {
@builtin(position) clip: vec4f,
@location(0) local: vec2f,
@location(1) @interpolate(flat) bulge: f32,
}

@vertex
fn vertex(@builtin(vertex_index) index: u32, @builtin(instance_index) instance: u32) -> Out {
let s = spheres[${t?"order[instance].index":"instance"}];
var out: Out;
if (s.radius <= 0.0) { out.clip = SINT3D_OUTSIDE; return out; }
let corner = sint3dCorner(index, s.radius < SINT3D_SMALL * params.shadowTexel);

let world = s.position + (params.lightRight * corner.x + params.lightUp * corner.y) * s.radius;
out.clip = params.lightViewProj * vec4f(world, 1.0);
out.local = corner;
out.bulge = s.radius * params.depthPerUnit;
return out;
}

struct Fragment { @location(0) unused: vec4f, @builtin(frag_depth) depth: f32 }

@fragment
fn fragment(in: Out) -> Fragment {
let r2 = dot(in.local, in.local);
if (r2 > 1.0) { discard; }

return Fragment(vec4f(0.0), in.clip.z - sqrt(1.0 - r2) * in.bulge);
}
`,q=t=>`
${x}
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var<storage, read> spheres: array<Sint3dSphere>;
${t?"@group(0) @binding(2) var<storage, read> order: array<Sint3dSortIndex>;":""}

struct Out {
@builtin(position) clip: vec4f,
@location(0) world: vec3f,
@location(1) @interpolate(flat) center: vec3f,
@location(2) @interpolate(flat) radius: f32,
@location(3) @interpolate(flat) color: vec3f,
}

@vertex
fn vertex(@builtin(vertex_index) index: u32, @builtin(instance_index) instance: u32) -> Out {
let s = spheres[${t?"order[instance].index":"instance"}];
var out: Out;
let board = sint3dBillboard(view.eye, s.position, s.radius, index, view.proj[1][1] * view.viewport.w * 0.5);
if (!board.visible) { out.clip = SINT3D_OUTSIDE; return out; }
out.clip = view.viewProj * vec4f(board.world, 1.0);
out.world = board.world;
out.center = s.position;
out.radius = s.radius;
out.color = s.color;
return out;
}

struct Fragment { @location(0) color: vec4f, @location(1) normal: vec4f, @location(2) viewDepth: vec4f, @builtin(frag_depth) depth: f32 }

@fragment
fn fragment(in: Out) -> Fragment {

let dir = normalize(in.world - view.eye);
let toEye = view.eye - in.center;
let along = dot(toEye, dir);
let perpendicular = toEye - along * dir;
let h = in.radius * in.radius - dot(perpendicular, perpendicular);
if (h < 0.0) { discard; }
let hit = view.eye + dir * (-along - sqrt(h));
let clip = view.viewProj * vec4f(hit, 1.0);
let g = sint3dGbuffer(clip.w, (hit - in.center) / in.radius, in.color);
return Fragment(g.color, g.normal, g.viewDepth, clip.z / clip.w);
}
`,Y=`
${x}
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var<uniform> params: Sint3dSphereParams;

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
return vec4f(f32(index & 1u) * 4.0 - 1.0, f32(index >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

struct Fragment { @location(0) color: vec4f, @location(1) normal: vec4f, @location(2) viewDepth: vec4f, @builtin(frag_depth) depth: f32 }


@fragment
fn fragment(@builtin(position) position: vec4f) -> Fragment {
let ray = sint3dViewRay(view.view, view.proj, view.viewport, position.xy);
let t = (params.floorY - view.eye.y) / ray.y;
if (params.floorOn < 0.5 || ray.y == 0.0 || t <= view.near || t >= view.far) { discard; }
let clip = view.viewProj * vec4f(view.eye + ray * t, 1.0);
let up = select(-1.0, 1.0, view.eye.y >= params.floorY);
return Fragment(vec4f(params.floorColor, 1.0), vec4f(sint3dOctEncode(vec3f(0.0, up, 0.0)), 0.0, 0.0), vec4f(t, 0.0, 0.0, 0.0), clip.z / clip.w);
}
`,H=t=>`
${x}
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var<uniform> params: Sint3dSphereParams;
@group(0) @binding(2) var<storage, read> spheres: array<Sint3dSphere>;
@group(0) @binding(3) var viewDepthMap: texture_2d<f32>;
@group(0) @binding(4) var normalMap: texture_2d<f32>;
${t?"@group(0) @binding(5) var<storage, read> order: array<Sint3dSortIndex>;":""}

struct Out {
@builtin(position) clip: vec4f,
@location(0) @interpolate(flat) center: vec3f,
@location(1) @interpolate(flat) radius: f32,
}

@vertex
fn vertex(@builtin(vertex_index) index: u32, @builtin(instance_index) instance: u32) -> Out {
let s = spheres[${t?"order[instance].index":"instance"}];
var out: Out;



let reach = s.radius * params.occlusionReach;
let board = sint3dBillboard(view.eye, s.position, reach, index, 0.0);
if (!board.visible) { out.clip = SINT3D_OUTSIDE; return out; }
let d = distance(s.position, view.eye);
let front = view.eye + (board.world - view.eye) * max((d - reach) / d, 2.0 * view.near / d);
out.clip = view.viewProj * vec4f(front, 1.0);
out.center = s.position;
out.radius = s.radius;
return out;
}



@fragment
fn fragment(in: Out) -> @location(0) vec4f {

let pixel = vec2u(in.clip.xy);
let viewDepth = textureLoad(viewDepthMap, pixel, 0).x;
let position = view.eye + sint3dViewRay(view.view, view.proj, view.viewport, in.clip.xy) * viewDepth;
let toSphere = in.center - position;
let reach = length(toSphere);
let h = reach / in.radius;
if (viewDepth <= 0.0 || h >= params.occlusionReach) { return vec4f(0.0); }
let normal = sint3dOctDecode(textureLoad(normalMap, pixel, 0).xy);
let cosine = dot(normal, toSphere / max(reach, 1e-9));
let h2 = max(h * h, 1.0);
var occlusion = max(cosine, 0.0) / h2;
let k2 = 1.0 - h2 * cosine * cosine;
if (k2 > 0.001 && h2 > 1.001) {
let s = sqrt(h2 - 1.0);
let k = sqrt(k2);
occlusion = cosine * acos(clamp(-cosine * s / sqrt(max(1.0 - cosine * cosine, 1e-6)), -1.0, 1.0)) - k * s;
occlusion = (occlusion / h2 + atan(k / s)) / 3.14159265;
}

occlusion *= 1.0 - smoothstep(0.7, 1.0, h / params.occlusionReach);
return vec4f(max(occlusion, 0.0));
}
`,Q=t=>`
${x}
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var<uniform> params: Sint3dSphereParams;
@group(0) @binding(2) var colorMap: texture_2d<f32>;
@group(0) @binding(3) var normalMap: texture_2d<f32>;
@group(0) @binding(4) var viewDepthMap: texture_2d<f32>;
@group(0) @binding(5) var occlusionMap: texture_2d<f32>;
@group(0) @binding(6) var shadowMap: texture_depth_2d;

${t}

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
return vec4f(f32(index & 1u) * 4.0 - 1.0, f32(index >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fragment(@builtin(position) at: vec4f) -> @location(0) vec4f {
let pixel = vec2u(at.xy);
let viewDepth = textureLoad(viewDepthMap, pixel, 0).x;
let ray = sint3dViewRay(view.view, view.proj, view.viewport, at.xy);
let background = sint3dBackground(normalize(ray), (at.xy - view.viewport.xy) / view.viewport.zw);
if (viewDepth <= 0.0) { return vec4f(background, 1.0); }
let position = view.eye + ray * viewDepth;
let normal = sint3dOctDecode(textureLoad(normalMap, pixel, 0).xy);
let surface = textureLoad(colorMap, pixel, 0);
let occlusion = min(textureLoad(occlusionMap, pixel, 0).r, 1.0);


let light = params.lightViewProj * vec4f(position + normal * params.shadowBias, 1.0);
let size = vec2i(textureDimensions(shadowMap));
let texel = vec2i(vec2f(light.x * 0.5 + 0.5, 0.5 - light.y * 0.5) * vec2f(size));
let spread = i32(params.shadowSpread);
let limit = light.z - params.shadowBias * params.depthPerUnit;
var lit = 1.0;

if (all(abs(light.xy) < vec2f(1.0)) && light.z < 1.0) {
lit = 0.0;
for (var y = -2; y <= 2; y++) {
for (var x = -2; x <= 2; x++) {
lit += select(0.0, 0.04, limit <= textureLoad(shadowMap, clamp(texel + vec2i(x, y) * spread, vec2i(0), size - vec2i(1)), 0));
}
}
}

let direct = min(lit, smoothstep(-0.1, 0.3, dot(normal, params.toLight)));
let color = sint3dShade(surface.rgb, occlusion, direct, position, normal);
let fade = select(1.0, 1.0 - smoothstep(0.0, params.floorFade, distance(position, params.floorCenter)), surface.a > 0.5);
return vec4f(mix(background, color, fade), 1.0);
}
`,J=`
@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var bilinear: sampler;

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
return vec4f(f32(index & 1u) * 4.0 - 1.0, f32(index >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

fn tap(uv: vec2f) -> vec3f {
return textureSampleLevel(image, bilinear, uv, 0.0).rgb;
}

@fragment
fn fragment(@builtin(position) at: vec4f) -> @location(0) vec4f {
let texel = 1.0 / vec2f(textureDimensions(image));
let uv = at.xy * texel;
let weights = vec3f(0.299, 0.587, 0.114);
let middle = tap(uv);
let nw = dot(tap(uv + vec2f(-1.0, -1.0) * texel), weights);
let ne = dot(tap(uv + vec2f(1.0, -1.0) * texel), weights);
let sw = dot(tap(uv + vec2f(-1.0, 1.0) * texel), weights);
let se = dot(tap(uv + vec2f(1.0, 1.0) * texel), weights);
let m = dot(middle, weights);
let lowest = min(m, min(min(nw, ne), min(sw, se)));
let highest = max(m, max(max(nw, ne), max(sw, se)));
var dir = vec2f(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
let reduce = max((nw + ne + sw + se) * 0.03125, 0.0078125);
dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + reduce), vec2f(-8.0), vec2f(8.0)) * texel;
let narrow = 0.5 * (tap(uv + dir * (1.0 / 3.0 - 0.5)) + tap(uv + dir * (2.0 / 3.0 - 0.5)));
let wide = narrow * 0.5 + 0.25 * (tap(uv - dir * 0.5) + tap(uv + dir * 0.5));
let wideLuma = dot(wide, weights);
return vec4f(select(wide, narrow, wideLuma < lowest || wideLuma > highest), 1.0);
}
`,M=class{label;rows;params;count;#c;#u;#a;#e;#t;#r;#n;#i;#s;#o;#d=-1;#l=!1;constructor(e,r,a,i,n,u,o){this.label=r.label,this.count=r.count,this.rows=a,this.params=i,this.#c=e,this.#u=r.view,[this.#a,this.#e,this.#t,this.#r,this.#n,this.#i]=n,this.#s=u,this.#o=o}get gbuffer(){return{color:this.#e.view,normal:this.#t.view,viewDepth:this.#r.view,depth:this.#e.depthView}}draw(e,r){if(this.#l)throw new w("usage",`spheres "${this.label}": draw after destroy()`,this.label);if(this.#e.width!==e.width||this.#e.height!==e.height)throw new w("usage",`spheres "${this.label}": the canvas is ${e.width}x${e.height} but the buffers were created at ${this.#e.width}x${this.#e.height}. Call spheres.resize() after the canvas size changes`,this.label);let[a,i,n,u,o,l]=this.#s,c=Math.min(this.count,this.rows.count),s=this.#o;s&&(c!==this.#d&&(this.params.write(0,{count:c}),this.#d=c),e.compute(s.pick,s.sorter.blocks),s.sorter.run(e,!0),e.compute(s.arm,1));let g=e.pass({label:`${this.label} shadow`,target:this.#a,depth:"clear"});s?g.draw(a,s.visible):g.draw(a,4,c),g.end();let p=e.pass({label:`${this.label} gbuffer`,target:[this.#e,this.#t,this.#r],clear:[0,0,0,0],depth:"clear"});s?p.draw(n,s.visible):p.draw(n,4,c),r?.(p),p.draw(i,3),p.end();let m=e.pass({label:`${this.label} occlusion`,target:this.#n,clear:[0,0,0,0],depth:"keep",depthFrom:this.#e});if(s?m.draw(u,s.visible):m.draw(u,4,c),m.end(),l&&this.#i){let d=e.pass({label:`${this.label} composite`,target:this.#i});d.draw(o,3),d.end();let f=e.pass({label:`${this.label} antialias`});f.draw(l,3),f.end()}else{let d=e.pass({label:`${this.label} composite`});d.draw(o,3),d.end()}}resize(){let{width:e,height:r}=this.#c.canvas;this.#e.resize(e,r),this.#t.resize(e,r),this.#r.resize(e,r),this.#n.resize(e,r),this.#i?.resize(e,r);let[,,,a,i,n]=this.#s;a.bind({viewDepthMap:this.#r.view,normalMap:this.#t.view}),i.bind({colorMap:this.#e.view,normalMap:this.#t.view,viewDepthMap:this.#r.view,occlusionMap:this.#n.view}),n&&this.#i&&n.bind({image:this.#i.view})}setLight(e){let r=X(e.direction??[-1,-1,-1]),a=e.target??[0,0,0],i=e.radius??1,n=[a[0]-r[0]*i*2,a[1]-r[1]*i*2,a[2]-r[2]*i*2],u=Math.abs(r[1])>.99?[1,0,0]:[0,1,0],o=L(n,a,u),l=i*4,c=new Float32Array([1/i,0,0,0,0,1/i,0,0,0,0,-1/l,0,0,0,0,1]);this.params.write(0,{lightViewProj:F(c,o),toLight:[-r[0],-r[1],-r[2]],lightRight:[o[0],o[4],o[8]],lightUp:[o[1],o[5],o[9]],depthPerUnit:1/l,shadowBias:i*2/this.#a.width*1.5,shadowTexel:i*2/this.#a.width})}destroy(){if(!this.#l){this.#l=!0;for(let e of this.#s)e.destroy();this.#o&&(this.#o.pick.destroy(),this.#o.arm.destroy(),this.#o.sorter.destroy(),this.#o.args.destroy()),this.#a.destroy(),this.#e.destroy(),this.#t.destroy(),this.#r.destroy(),this.#n.destroy(),this.#i?.destroy(),this.rows.destroy(),this.params.destroy()}}};function X(t){let e=Math.hypot(t[0],t[1],t[2])||1;return[t[0]/e,t[1]/e,t[2]/e]}async function ie(t,e){if(!e.label)throw new w("usage","spheres needs a label");if(!Number.isInteger(e.count)||e.count<1)throw new w("usage",`spheres "${e.label}": count must be a positive integer, got ${e.count}`,e.label);if(e.view.count!==1)throw new w("usage",`spheres "${e.label}": view must be a single camera, got a view set with ${e.view.count} views`,e.label);let{label:r,view:a}=e,{width:i,height:n}=t.canvas,u=e.antialias??!0,o=t.buffer({label:`${r} rows`,wgsl:O,struct:"Sint3dSphere",usage:"storage",count:e.count}),l=t.buffer({label:`${r} params`,wgsl:K,struct:"Sint3dSphereParams",usage:"uniform"}),c=e.shadowSize??2048,s=t.target({label:`${r} shadow`,width:c,height:c,format:"r8unorm"}),[g,p,m]=P,d=t.target({label:`${r} color`,width:i,height:n,format:g}),f=t.target({label:`${r} normal`,width:i,height:n,format:p}),y=t.target({label:`${r} view depth`,width:i,height:n,format:m}),D=t.target({label:`${r} occlusion`,width:i,height:n,format:"r16float"}),S=u?t.target({label:`${r} lit`,width:i,height:n}):void 0,b;if(e.compact){let v=await G(t,{label:`${r} visible`,count:e.count,bits:4}),T=t.buffer({label:`${r} draw args`,wgsl:z,struct:"Sint3dSphereDraw",usage:"storage",indirect:!0}),j=await t.computeKernel({label:`${r} pick`,code:z,entry:"pick",bindings:{params:l,spheres:o,keys:v.keys,counts:v.counts}}),R=await t.computeKernel({label:`${r} arm`,code:z,entry:"arm",bindings:{total:v.total,args:T}});b={sorter:v,pick:j,arm:R,args:T,visible:{buffer:T}}}let $=b!==void 0,k=b?{order:b.sorter.order}:{},V=await Promise.all([t.drawKernel({label:`${r} shadow`,code:A($),bindings:{params:l,spheres:o,...k},topology:"triangle-strip",depth:"test-write",format:"r8unorm"}),t.drawKernel({label:`${r} floor`,code:Y,bindings:{view:a,params:l},depth:"test-write",format:P}),t.drawKernel({label:`${r} gbuffer`,code:q($),bindings:{view:a,spheres:o,...k},topology:"triangle-strip",depth:"test-write",format:P}),t.drawKernel({label:`${r} occlusion`,code:H($),bindings:{view:a,params:l,spheres:o,viewDepthMap:y.view,normalMap:f.view,...k},topology:"triangle-strip",depth:"test",blend:"additive",format:"r16float"}),t.drawKernel({label:`${r} composite`,code:Q(e.shadeWgsl??E),bindings:{view:a,params:l,colorMap:d.view,normalMap:f.view,viewDepthMap:y.view,occlusionMap:D.view,shadowMap:s.depthView}})]);if(S){let v=t.sampler({label:`${r} smooth`});V.push(await t.drawKernel({label:`${r} antialias`,code:J,bindings:{image:S.view,bilinear:v}}))}let C=new M(t,e,o,l,S?[s,d,f,y,D,S]:[s,d,f,y,D],V,b),h=e.floor;return l.write(0,{occlusionReach:e.occlusionReach??5,floorOn:h?1:0,floorY:h?.y??0,floorColor:h?.color??[.6,.6,.6],floorCenter:h?.center??[0,h?.y??0,0],floorFade:h?.fade??3,shadowSpread:1}),C.setLight(e.light??{}),C}export{M as Spheres,W as gbufferWgsl,P as sphereGbufferFormats,K as sphereParamsWgsl,E as sphereShadeWgsl,O as sphereWgsl,ie as spheres};
