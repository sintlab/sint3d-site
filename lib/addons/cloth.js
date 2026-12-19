/* sint3d · © 2026 SintLab */
import{a as O}from"../chunks/T7Z7ZRNW.js";import{a as j,e as N}from"../chunks/RNWUHWTG.js";import{f as V}from"../chunks/ZCVJ5N2Q.js";import{b as g}from"../chunks/Z4SOSOOW.js";var S=`
struct Sint3dClothParticle {
position: vec3f,
inverseMass: f32,
velocity: vec3f,
normal: vec3f,
previous: vec3f,
}
`,_=`
struct Sint3dClothParams {
gravity: vec3f,
h: f32,
wind: vec3f,
drag: f32,
fieldMin: vec3f,
damping: f32,
fieldMax: vec3f,
thickness: f32,
color: vec3f,
friction: f32,
backColor: vec3f,
stretch: f32,
toLight: vec3f,
shear: f32,
size: vec2u,
bend: f32,
maxMove: f32,
selfRadius: f32,
}
`,F=`
fn sint3dClothShade(color: vec3f, normal: vec3f, position: vec3f, toEye: vec3f, uv: vec2f, front: bool) -> vec3f {
let facing = dot(normal, params.toLight);
let sun = max(facing, 0.0) + 0.25 * max(-facing, 0.0);
return color * (mix(0.08, 0.25, normal.y * 0.5 + 0.5) + 1.1 * sun);
}
`,x=16,L=1.5,R=4,z=`
${S}
${_}
${j}


struct Batch {
offset: vec2i,
along: u32,
span: u32,
color: u32,
kind: u32,
rest: f32,
}


struct Start { at: u32 }
struct Near { list: array<u32, ${x}> }
struct Push { shift: vec3f }
const NONE = 0xffffffffu;

@group(0) @binding(0) var<uniform> params: Sint3dClothParams;
@group(0) @binding(1) var<storage, read_write> particles: array<Sint3dClothParticle>;
@group(0) @binding(2) var<uniform> batch: Batch;
@group(0) @binding(3) var field: texture_3d<f32>;
@group(0) @binding(4) var fieldSampler: sampler;
@group(0) @binding(5) var<storage, read_write> sortKeys: array<Sint3dSortKey>;
@group(0) @binding(6) var<storage, read> sortOrder: array<Sint3dSortIndex>;
@group(0) @binding(7) var<storage, read_write> starts: array<Start>;
@group(0) @binding(8) var<storage, read_write> nearby: array<Near>;
@group(0) @binding(9) var<storage, read_write> pushes: array<Push>;


@compute @workgroup_size(64)
fn predict(@builtin(global_invocation_id) id: vec3u) {
let i = id.x;
if (i >= params.size.x * params.size.y) { return; }
let start = particles[i].position;
particles[i].previous = start;
if (particles[i].inverseMass == 0.0) { return; }
let h = params.h;
var v = particles[i].velocity * exp(-params.damping * h) + params.gravity * h;

let n = particles[i].normal;
v += n * dot(n, params.wind - v) * (1.0 - exp(-params.drag * h));
var shift = v * h;
let reach = length(shift);
if (reach > params.maxMove) { shift *= params.maxMove / reach; }
particles[i].position = start + shift;
}


fn compliance(kind: u32, span: u32) -> f32 {
switch kind {
case 1u { return params.shear; }
case 2u { return params.bend; }
case 3u { return params.stretch * f32(span); }
default { return params.stretch; }
}
}


@compute @workgroup_size(64)
fn solve(@builtin(global_invocation_id) id: vec3u) {
let size = vec2i(params.size);
let lanes = u32(size[batch.along]);
let rows = u32(size[1u - batch.along]);

let span = batch.span;
let slots = span * ((lanes + 2u * span - 1u) / (2u * span));
let m = id.x % slots;
let v = id.x / slots;
if (v >= rows) { return; }
let u = 2u * span * (m / span) + span * batch.color + m % span;
var a = vec2i(i32(u), i32(v));
if (batch.along == 1u) { a = a.yx; }
let b = a + batch.offset;
if (any(a >= size) || any(b < vec2i(0)) || any(b >= size)) { return; }
let ia = u32(a.y * size.x + a.x);
let ib = u32(b.y * size.x + b.x);
let wa = particles[ia].inverseMass;
let wb = particles[ib].inverseMass;
if (wa + wb == 0.0) { return; }
let pa = particles[ia].position;
let pb = particles[ib].position;
let apart = pa - pb;
let len = length(apart);
if (len < 1e-12) { return; }
var c = len - batch.rest;
if (batch.kind == 2u) { c = min(c, 0.0); }
if (batch.kind == 3u) { c = max(c, 0.0); }
let soft = compliance(batch.kind, span) / (params.h * params.h);
let correction = apart * (-c / (len * (wa + wb + soft)));
particles[ia].position = pa + correction * wa;
particles[ib].position = pb - correction * wb;
}

fn tap(uvw: vec3f) -> f32 {
return textureSampleLevel(field, fieldSampler, uvw, 0.0).r;
}


@compute @workgroup_size(64)
fn settle(@builtin(global_invocation_id) id: vec3u) {
let i = id.x;
if (i >= params.size.x * params.size.y) { return; }
particles[i].velocity = (particles[i].position - particles[i].previous) / params.h;
}


@compute @workgroup_size(64)
fn collide(@builtin(global_invocation_id) id: vec3u) {
let i = id.x;
if (i >= params.size.x * params.size.y) { return; }
let start = particles[i].previous;
var x = particles[i].position;
if (particles[i].inverseMass == 0.0) {
particles[i].velocity = vec3f(0.0);
return;
}
let extent = params.fieldMax - params.fieldMin;
let uvw = (x - params.fieldMin) / extent;
if (all(uvw > vec3f(0.0)) && all(uvw < vec3f(1.0))) {
let depth = params.thickness - tap(uvw);
if (depth > 0.0) {

let e = 0.5 / vec3f(textureDimensions(field));
let k = vec2f(1.0, -1.0);
let slope = k.xyy * tap(uvw + k.xyy * e) + k.yyx * tap(uvw + k.yyx * e) + k.yxy * tap(uvw + k.yxy * e) + k.xxx * tap(uvw + k.xxx * e);
let gradient = slope / (e * extent);
let steep = length(gradient);
if (steep > 0.0) {
let n = gradient / steep;
x += n * depth;

let moved = x - start;
let along = moved - n * dot(moved, n);
let slide = length(along);
if (slide > 0.0) { x -= along * min(1.0, params.friction * depth / slide); }
particles[i].position = x;
}
}
}
particles[i].velocity = (x - start) / params.h;
}


fn cellOf(p: vec3f) -> vec3i {
return vec3i(floor(p / (params.selfRadius * ${L})));
}


fn bucket(cell: vec3i) -> u32 {
let c = vec3u(cell);
return ((c.x * 73856093u) ^ (c.y * 19349663u) ^ (c.z * 83492791u)) & (arrayLength(&starts) - 1u);
}

@compute @workgroup_size(64)
fn selfKey(@builtin(global_invocation_id) id: vec3u) {
if (id.x >= params.size.x * params.size.y) { return; }
sortKeys[id.x].key = bucket(cellOf(particles[id.x].position));
}


@compute @workgroup_size(64)
fn selfStart(@builtin(global_invocation_id) id: vec3u) {
let s = id.x;
if (s >= params.size.x * params.size.y) { return; }
let key = sortKeys[sortOrder[s].index].key;
if (s == 0u || sortKeys[sortOrder[s - 1u].index].key != key) { starts[key].at = s + 1u; }
}


@compute @workgroup_size(64)
fn selfList(@builtin(global_invocation_id) id: vec3u) {
let i = id.x;
let size = params.size;
let count = size.x * size.y;
if (i >= count) { return; }
let p = particles[i].position;
let home = cellOf(p);
let grid = vec2i(i32(i % size.x), i32(i / size.x));
let reach = params.selfRadius * ${L};
var found: array<u32, ${x}>;
var gaps: array<f32, ${x}>;
var n = 0u;
for (var corner = 0; corner < 27; corner++) {
let cell = home + vec3i(corner % 3, (corner / 3) % 3, corner / 9) - 1;
let key = bucket(cell);
let first = starts[key].at;
if (first == 0u) { continue; }
for (var s = first - 1u; s < count; s++) {
let j = sortOrder[s].index;
if (sortKeys[j].key != key) { break; }

let other = particles[j].position;
let steps = abs(vec2i(i32(j % size.x), i32(j / size.x)) - grid);
if (max(steps.x, steps.y) <= 2 || any(cellOf(other) != cell)) { continue; }
let gap = distance(p, other);
if (gap >= reach) { continue; }
var slot = n;
if (n == ${x}u) {
slot = 0u;
for (var k = 1u; k < ${x}u; k++) {
if (gaps[k] > gaps[slot]) { slot = k; }
}
if (gap >= gaps[slot]) { continue; }
} else {
n++;
}
found[slot] = j;
gaps[slot] = gap;
}
}
for (var k = n; k < ${x}u; k++) { found[k] = NONE; }
nearby[i].list = found;
}



@compute @workgroup_size(64)
fn selfPush(@builtin(global_invocation_id) id: vec3u) {
let i = id.x;
if (i >= params.size.x * params.size.y) { return; }
var shift = vec3f(0.0);
var hits = 0.0;
if (particles[i].inverseMass > 0.0) {
let p = particles[i].position;
for (var k = 0u; k < ${x}u; k++) {
let j = nearby[i].list[k];
if (j == NONE) { break; }
let apart = p - particles[j].position;
let gap = length(apart);
if (gap >= params.selfRadius || gap < 1e-9) { continue; }
let share = select(0.5, 1.0, particles[j].inverseMass == 0.0);
shift += apart * ((params.selfRadius - gap) * share / gap);
hits += 1.0;
}
}
pushes[i].shift = shift * min(1.0, 2.0 / max(hits, 1.0));
}

@compute @workgroup_size(64)
fn selfApply(@builtin(global_invocation_id) id: vec3u) {
if (id.x >= params.size.x * params.size.y) { return; }
particles[id.x].position += pushes[id.x].shift;
}


@compute @workgroup_size(64)
fn normals(@builtin(global_invocation_id) id: vec3u) {
let size = params.size;
if (id.x >= size.x * size.y) { return; }
let c = vec2u(id.x % size.x, id.x / size.x);
let left = particles[c.y * size.x + max(c.x, 1u) - 1u].position;
let right = particles[c.y * size.x + min(c.x + 1u, size.x - 1u)].position;
let above = particles[(max(c.y, 1u) - 1u) * size.x + c.x].position;
let below = particles[min(c.y + 1u, size.y - 1u) * size.x + c.x].position;
let n = cross(below - above, right - left);
let len = length(n);
if (len > 0.0) { particles[id.x].normal = n / len; }
}
`;function U(r){return`
${V}
${O}
${S}
${_}
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var<uniform> params: Sint3dClothParams;
@group(0) @binding(2) var<storage, read> particles: array<Sint3dClothParticle>;

struct ClothVertex {
@builtin(position) clip: vec4f,
@location(0) world: vec3f,
@location(1) normal: vec3f,
@location(2) uv: vec2f,
}

${r}

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> ClothVertex {
var out: ClothVertex;
out.world = particles[index].position;
out.clip = view.viewProj * vec4f(out.world, 1.0);
out.normal = particles[index].normal;
out.uv = vec2f(f32(index % params.size.x), f32(index / params.size.x)) / vec2f(params.size - 1u);
return out;
}


@fragment
fn fragment(in: ClothVertex, @builtin(front_facing) front: bool) -> @location(0) vec4f {
let normal = normalize(in.normal) * select(-1.0, 1.0, front);
let color = sint3dToLinear(select(params.backColor, params.color, front));
let light = sint3dClothShade(color, normal, in.world, normalize(view.eye - in.world), in.uv, front);
return vec4f(sint3dToDisplay(sint3dTonemapNeutral(light)), 1.0);
}
`}var H=[{name:"reach x",kind:3,offset:[4,0],along:0,span:4},{name:"reach z",kind:3,offset:[0,4],along:1,span:4},{name:"bend x",kind:2,offset:[2,0],along:0,span:2},{name:"bend z",kind:2,offset:[0,2],along:1,span:2},{name:"shear a",kind:1,offset:[1,1],along:0,span:1},{name:"shear b",kind:1,offset:[-1,1],along:0,span:1},{name:"stretch x",kind:0,offset:[1,0],along:0,span:1},{name:"stretch z",kind:0,offset:[0,1],along:1,span:1}],$=class{label;particles;params;indices;size;resolution;count;substeps;#i;#a;#o;#s;#r;#e;#n;#t=!1;constructor(e,t,i,f,a,n,p,d){this.label=e.label,this.particles=t,this.params=i,this.indices=f,this.size=e.size,this.resolution=e.resolution,this.count=t.count,this.substeps=e.substeps??16,this.#i=a.predict,this.#a=a.finish,this.#o=a.normals,this.#s=n,this.#r=p,this.#e=d,this.#n=Math.ceil(this.count/64),this.reset(e.transform)}get dispatches(){let e=this.#e?2*this.substeps+(3+this.#e.sortDispatches)*Math.ceil(this.substeps/R):0;return this.substeps*(2+this.#s.length)+1+e}step(e,t){if(this.#t)throw new g("usage",`cloth "${this.label}": step after destroy()`,this.label);if(!Number.isInteger(this.substeps)||this.substeps<1)throw new g("usage",`cloth "${this.label}": substeps must be a positive integer, got ${this.substeps}`,this.label);if(!(t>0))return;e.write(this.params,0,{h:Math.min(t,1/30)/this.substeps});let i=this.#n;for(let f=0;f<this.substeps;f++){e.compute(this.#i,i);for(let n of this.#s)e.compute(n.kernel,n.groups);let a=this.#e;a&&(f%R===0&&(e.compute(a.key,i),a.sorter.run(e),e.compute(a.start,i),e.compute(a.list,i)),e.compute(a.push,i),e.compute(a.apply,i)),e.compute(this.#a,i)}e.compute(this.#o,i)}draw(e){if(this.#t)throw new g("usage",`cloth "${this.label}": draw after destroy()`,this.label);if(!this.#r)throw new g("usage",`cloth "${this.label}": draw needs a camera. Create the cloth with view: <camera>, or draw cloth.particles with cloth.indices in your own kernel`,this.label);e.draw(this.#r,this.indices.count)}reset(e){if(this.#t)throw new g("usage",`cloth "${this.label}": reset after destroy()`,this.label);let t=e??[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];if(t.length!==16)throw new g("usage",`cloth "${this.label}": transform must be a 4x4 matrix of 16 numbers, got ${t.length}`,this.label);let[i,f]=this.resolution,[a,n]=this.size,p=Math.hypot(t[4],t[5],t[6])||1,d=[t[4]/p,t[5]/p,t[6]/p];this.particles.fill(v=>{let l=(v%i/(i-1)-.5)*a,o=(Math.floor(v/i)/(f-1)-.5)*n,w=[t[0]*l+t[8]*o+t[12],t[1]*l+t[9]*o+t[13],t[2]*l+t[10]*o+t[14]];return{position:w,inverseMass:1,velocity:[0,0,0],normal:d,previous:w}})}destroy(){if(!this.#t){this.#t=!0;for(let e of[this.#i,this.#a,this.#o])e.destroy();for(let e of this.#s)e.kernel.destroy(),e.uniform.destroy();if(this.#r?.destroy(),this.#e){let e=this.#e;for(let t of[e.key,e.start,e.list,e.push,e.apply])t.destroy();for(let t of e.buffers)t.destroy();e.sorter.destroy()}this.indices.destroy(),this.particles.destroy(),this.params.destroy()}}};function q(r){let e=Math.hypot(r[0],r[1],r[2])||1;return[r[0]/e,r[1]/e,r[2]/e]}async function Z(r,e){let{label:t,size:i,resolution:f,field:a}=e;if(!t)throw new g("usage","cloth needs a label");if(f.length!==2||f.some(s=>!Number.isInteger(s)||s<2))throw new g("usage",`cloth "${t}": resolution must be two integers of at least 2 (columns, rows), got [${f.join(", ")}]`,t);if(i.length!==2||i.some(s=>!(s>0)))throw new g("usage",`cloth "${t}": size must be two positive numbers (width, length), got [${i.join(", ")}]`,t);let[n,p]=f,d=[i[0]/(n-1),i[1]/(p-1)],v=n*p,l=r.buffer({label:`${t} particles`,wgsl:S,struct:"Sint3dClothParticle",usage:"storage",count:v}),o=r.buffer({label:`${t} params`,wgsl:_,struct:"Sint3dClothParams",usage:"uniform"});o.write(0,{gravity:e.gravity??[0,-9.8,0],h:1/960,wind:[0,0,0],drag:3,fieldMin:a?.min??[0,0,0],damping:.3,fieldMax:a?.max??[1,1,1],thickness:e.thickness??.3*Math.min(d[0],d[1]),color:e.color??[.85,.3,.25],friction:e.friction??.4,backColor:e.backColor??[.9,.82,.68],stretch:0,toLight:q([.4,.8,.45]),shear:1e-4,size:[n,p],bend:1e-4,maxMove:Math.min(d[0],d[1]),selfRadius:Math.min(d[0],d[1])});let w=new Uint32Array((n-1)*(p-1)*6),M=0;for(let s=0;s<p-1;s++)for(let c=0;c<n-1;c++){let u=s*n+c,y=u+1,b=u+n,h=b+1;w.set((s+c)%2===0?[u,b,y,y,b,h]:[u,b,h,u,h,y],M),M+=6}let K=r.indices({label:`${t} indices`,data:w}),m=(s,c,u)=>r.computeKernel({label:`${t} ${s}`,code:z,entry:c,bindings:u}),P=[];for(let s of H){let[c,u]=s.along===0?[n,p]:[p,n],y=s.span*Math.ceil(c/(2*s.span)),b=Math.hypot(s.offset[0]*d[0],s.offset[1]*d[1]);for(let h=0;h<2;h++){let k=r.buffer({label:`${t} ${s.name} ${h}`,wgsl:z,struct:"Batch",usage:"uniform"});k.write(0,{offset:s.offset,along:s.along,span:s.span,color:h,kind:s.kind,rest:b}),P.push(m(`${s.name} ${h}`,"solve",{params:o,particles:l,batch:k}).then(C=>({kernel:C,uniform:k,groups:Math.ceil(y*u/64)})))}}let[W,D,I,E,A]=await Promise.all([m("predict","predict",{params:o,particles:l}),m("normals","normals",{params:o,particles:l}),a?m("collide","collide",{params:o,particles:l,field:a.view,fieldSampler:r.sampler({label:`${t} field sampler`})}):m("settle","settle",{params:o,particles:l}),e.view?r.drawKernel({label:`${t} draw`,code:U(e.shadeWgsl??F),bindings:{view:e.view,params:o,particles:l},indices:K,depth:"test-write"}):void 0,Promise.all(P)]),B;if(e.selfCollision){let s=v<=4096?8:v<=65536?12:16,c=await N(r,{label:`${t} self sort`,count:v,bits:s}),u=r.buffer({label:`${t} self starts`,wgsl:z,struct:"Start",usage:"storage",count:1<<s}),y=r.buffer({label:`${t} self neighbors`,wgsl:z,struct:"Near",usage:"storage",count:v}),b=r.buffer({label:`${t} self pushes`,wgsl:z,struct:"Push",usage:"storage",count:v}),[h,k,C,G,T]=await Promise.all([m("self key","selfKey",{params:o,particles:l,sortKeys:c.keys,starts:u}),m("self start","selfStart",{params:o,sortKeys:c.keys,sortOrder:c.order,starts:u}),m("self list","selfList",{params:o,particles:l,sortKeys:c.keys,sortOrder:c.order,starts:u,nearby:y}),m("self push","selfPush",{params:o,particles:l,nearby:y,pushes:b}),m("self apply","selfApply",{params:o,particles:l,pushes:b})]);B={sorter:c,sortDispatches:1+3*s/4,buffers:[u,y,b],key:h,start:k,list:C,push:G,apply:T}}return new $(e,l,o,K,{predict:W,finish:I,normals:D},A,E,B)}export{$ as Cloth,Z as cloth,_ as clothParamsWgsl,S as clothParticleWgsl,F as clothShadeWgsl};
