/* sint3d · © 2026 SintLab */
import{a as Y,b as H,e as k,h as W}from"../chunks/OBEGS66B.js";import{a as J}from"../chunks/AR63XDKI.js";import{a as M,b as x,c as Q,e as X}from"../chunks/RNWUHWTG.js";import{f as D}from"../chunks/ZCVJ5N2Q.js";import{b as a}from"../chunks/Z4SOSOOW.js";var G=`
struct Sint3dSwarmInstance {
position: vec3f,
scale: f32,
rotation: vec4f,
pose: u32,
next: u32,
blend: f32,
seed: u32,
}

fn sint3dYaw(angle: f32) -> vec4f {
return vec4f(0.0, sin(angle * 0.5), 0.0, cos(angle * 0.5));
}

fn sint3dTurn(q: vec4f, v: vec3f) -> vec3f {
return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}
`,I=`
struct Sint3dSwarmDraw { indices: u32, instances: u32, firstIndex: u32, baseVertex: u32, firstInstance: u32 }
struct Sint3dSwarmTally { n: atomic<u32> }
struct Sint3dSwarmBase { first: u32 }
`,Z=`
struct Sint3dSwarmCull {
center: vec3f,
radius: f32,
pixels: vec4f,
count: u32,
hide: f32,
}
`,oe=`
fn sint3dSwarmShade(surface: Sint3dSurface, instance: u32, seed: u32) -> vec3f {
return sint3dToDisplay(surface.color);
}
`;function le(s,e){let r=s===1?"view: Sint3dView":`views: array<Sint3dView, ${s}>`;return`
${D}
${G}
${M}
${Q}
${I}
${Z}
@group(0) @binding(0) var<uniform> ${r};
@group(0) @binding(1) var<uniform> params: Sint3dSwarmCull;
@group(0) @binding(2) var<storage, read> instances: array<Sint3dSwarmInstance>;
@group(0) @binding(3) var<storage, read_write> keys: array<Sint3dSortKey>;
@group(0) @binding(4) var<storage, read_write> counts: array<Sint3dSortCount>;
@group(0) @binding(5) var<storage, read_write> tally: array<Sint3dSwarmTally>;
@group(0) @binding(6) var<storage, read_write> args: array<Sint3dSwarmDraw>;
@group(0) @binding(7) var<storage, read_write> bases: array<Sint3dSwarmBase>;

const LEVELS = ${e.length}u;
const INDICES = array<u32, ${e.length}>(${e.map(n=>`${n}u`).join(", ")});



fn seen(v: Sint3dView, center: vec3f, radius: f32) -> f32 {
let m = v.viewProj;
let r0 = vec4f(m[0].x, m[1].x, m[2].x, m[3].x);
let r1 = vec4f(m[0].y, m[1].y, m[2].y, m[3].y);
let r2 = vec4f(m[0].z, m[1].z, m[2].z, m[3].z);
let r3 = vec4f(m[0].w, m[1].w, m[2].w, m[3].w);
var planes = array<vec4f, 6>(r3 + r0, r3 - r0, r3 + r1, r3 - r1, r2, r3 - r2);
let p = vec4f(center, 1.0);
for (var k = 0; k < 6; k++) {
if (dot(planes[k], p) < -radius * length(planes[k].xyz)) { return -1.0; }
}
return radius * v.proj[1][1] * v.viewport.w / max(dot(r3, p), radius);
}


fn levelOf(i: u32) -> u32 {
let row = instances[i];
if (row.scale == 0.0) { return ${x}u; }
let center = row.position + sint3dTurn(row.rotation, params.center) * row.scale;
let radius = params.radius * abs(row.scale);

var size = -1.0;
${s===1?"  size = seen(view, center, radius);":`  for (var k = 0u; k < ${s}u; k++) { size = max(size, seen(views[k], center, radius)); }`}
if (size < params.hide) { return ${x}u; }
var level = 0u;
for (var k = 0u; k + 1u < LEVELS; k++) {
if (size < params.pixels[k]) { level = k + 1u; }
}
return level;
}


@compute @workgroup_size(256)
fn cull(@builtin(global_invocation_id) id: vec3u) {
var key = ${x}u;
if (id.x < arrayLength(&keys)) {
if (id.x < params.count) { key = levelOf(id.x); }
keys[id.x].key = key;
if (key != ${x}u) { atomicAdd(&tally[key].n, 1u); }
}
sint3dSortCount(key);
workgroupBarrier();
sint3dSortCounted(id.x);
}


@compute @workgroup_size(1)
fn arm() {
var first = 0u;
for (var k = 0u; k < LEVELS; k++) {
let n = atomicExchange(&tally[k].n, 0u);
args[k] = Sint3dSwarmDraw(INDICES[k], n, 0u, 0u, 0u);
bases[k].first = first;
first += n;
}
}
`}function ue(s,e,r,n,i,l,c){return`
${D}
${Y}
${J}
${W}
${k}
${G}
${M}
struct Sint3dSwarmBase { first: u32 }
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var<storage, read> vertices: array<Sint3dVertex>;
@group(0) @binding(2) var<storage, read> skin: array<Sint3dSkinVertex>;
@group(0) @binding(3) var<storage, read> instances: array<Sint3dSwarmInstance>;
@group(0) @binding(4) var<storage, read> poses: array<Sint3dJoint>;
@group(0) @binding(5) var<storage, read> order: array<Sint3dSortIndex>;
@group(0) @binding(7) var<storage, read> bases: array<Sint3dSwarmBase>;
${n?"@group(0) @binding(6) var<storage, read> colors: array<Sint3dVertexColor>;":""}
${l}

struct Sint3dSwarmCorner {
@builtin(position) position: vec4f,
@location(0) world: vec3f,
@location(1) normal: vec3f,
@location(2) uv: vec2f,
@location(3) color: vec4f,
@location(4) @interpolate(flat) who: vec2u,
}




fn sint3dSwarmRows(pose: u32, s: Sint3dSkinVertex) -> mat3x4f {
let first = ${e?`pose * ${s}u`:"0u"};
var rows = poses[first + s.joints.x].rows * s.weights.x;
if (s.weights.y > 0.0) { rows += poses[first + s.joints.y].rows * s.weights.y; }
if (s.weights.z > 0.0) { rows += poses[first + s.joints.z].rows * s.weights.z; }
if (s.weights.w > 0.0) { rows += poses[first + s.joints.w].rows * s.weights.w; }
return rows;
}

@vertex
fn vertex(@builtin(vertex_index) index: u32, @builtin(instance_index) slot: u32) -> Sint3dSwarmCorner {
let id = order[bases[${r}].first + slot].index;
let row = instances[id];
let v = vertices[index];
let s = skin[index];
var rows = sint3dSwarmRows(row.pose, s);
if (row.blend > 0.0) { rows = rows * (1.0 - row.blend) + sint3dSwarmRows(row.next, s) * row.blend; }
let world = row.position + sint3dTurn(row.rotation, vec4f(v.position, 1.0) * rows) * row.scale;
let normal = sint3dTurn(row.rotation, vec4f(v.normal, 0.0) * rows);
let color = ${n?"unpack4x8unorm(colors[index].rgba)":"vec4f(1.0)"};
return Sint3dSwarmCorner(view.viewProj * vec4f(world, 1.0), world, normal, v.uv, color, vec2u(id, row.seed));
}

${c?"// \u53EA\u5199\u6DF1\u5EA6\uFF08\u9634\u5F71\u56FE\uFF09\uFF1A\u4E0D\u8DD1\u7247\u5143\u3002":`@fragment
fn fragment(corner: Sint3dSwarmCorner) -> @location(0) vec4f {
  let surface = Sint3dSurface(corner.color.rgb, 1.0, normalize(corner.normal), corner.world, corner.uv);
  let alpha = ${i?"corner.color.a":"1.0"};
  return vec4f(sint3dSwarmShade(surface, corner.who.x, corner.who.y) * alpha, alpha);
}`}
`}var U=class{label;instances;poses;joints;clips;clipBuffer;capacity;#e;#u;#s;#r;#a;#o;#c;#t;#n;#l=!0;#i=!1;constructor(e,r,n,i){this.label=e,this.instances=r.instances,this.poses=r.poses,this.joints=r.joints,this.clips=r.clips,this.clipBuffer=r.clipBuffer,this.capacity=r.capacity,this.#n=r.capacity,this.#e=n,this.#u=i.params,this.#s=i.sorter,this.#r=i.args,this.#a=i.cull,this.#o=i.arm,this.#c=i.owned,this.#t=i.cull_}get count(){return this.#n}set count(e){if(!Number.isInteger(e)||e<0||e>this.capacity)throw new a("usage",`swarm "${this.label}": count must be an integer from 0 to ${this.capacity}, got ${String(e)}`,this.label);this.#n=e,this.#l=!0}clip(e){let r=this.clips.find(n=>n.name===e);if(!r)throw new a("usage",`swarm "${this.label}": no clip named "${e}". It has ${this.clips.length}: ${this.clips.map(n=>n.name).join(", ")}`,this.label);return r}update(e){if(this.#i)throw new a("usage",`swarm "${this.label}" was destroyed`,this.label);this.#l&&(this.#l=!1,this.#u.write(0,{center:[...this.#t.center],radius:this.#t.radius,pixels:this.#t.pixels,count:this.#n,hide:this.#t.hide})),e.compute(this.#a,this.#s.blocks),this.#s.run(e,!0),e.compute(this.#o,1)}draw(e){if(this.#i)throw new a("usage",`swarm "${this.label}" was destroyed and can no longer be drawn`,this.label);this.#e.forEach((r,n)=>e.draw(r.kernel,{buffer:this.#r,offset:n*this.#r.stride}))}async drawn(){let e=new Uint32Array(await this.#r.download(0,this.#e.length));return this.#e.map((r,n)=>e[n*this.#r.stride/4+1])}destroy(){if(!this.#i){this.#i=!0;for(let e of this.#e)e.kernel.destroy(),e.geometry.destroy(),e.skin.destroy(),e.colors?.destroy();this.#a.destroy(),this.#o.destroy(),this.#s.destroy();for(let e of this.#c)e.destroy()}}};async function pe(s,e){let{label:r,view:n,count:i,levels:l}=e;if(!r)throw new a("usage","swarm needs a label");if(!Number.isInteger(i)||i<1)throw new a("usage",`swarm "${r}": count must be a positive integer, got ${String(i)}`,r);if(l.length<1||l.length>4)throw new a("usage",`swarm "${r}": levels must hold 1 to 4 meshes (fine to coarse), got ${l.length}`,r);let c=[...e.pixels??[]];if(c.length!==l.length-1||c.some((t,$)=>!(t>0)||$>0&&t>c[$-1]))throw new a("usage",`swarm "${r}": pixels must hold ${l.length-1} descending positive numbers (one fewer than levels), e.g. ${l.length===3?"[150, 50]":"[100]"}; got [${c.join(", ")}]`,r);let N=Array.isArray(e.format)&&e.format.length===0;if(N&&e.blend)throw new a("usage",`swarm "${r}": format: [] draws depth only (a shadow map), it cannot also have blend`,r);let O=e.shade??oe;if(!/fn\s+sint3dSwarmShade\s*\(/.test(O))throw new a("usage",`swarm "${r}": shade must define "fn sint3dSwarmShade(surface: Sint3dSurface, instance: u32, seed: u32) -> vec3f". It returns the display-encoded color, for example: return sint3dToDisplay(surface.color);`,r);let v=[],V=e.poses??{joints:1,rows:new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0]),clips:[]},o="rows"in V?V:void 0,u=o?o.joints:e.joints;if(!u||!Number.isInteger(u)||u<1)throw new a("usage",`swarm "${r}": joints (bones per pose) is required when poses is a buffer, got ${String(u)}`,r);let d,B;if(o){if(o.rows.length===0||o.rows.length%(u*12)!==0)throw new a("usage",`swarm "${r}": the pose table has ${o.rows.length} numbers, not a multiple of ${u} joints \xD7 12`,r);d=s.buffer({label:`${r} poses`,wgsl:k,struct:"Sint3dJoint",usage:"storage",count:o.rows.length/12}),d.upload(o.rows),v.push(d),o.clips.length>0&&(B=s.buffer({label:`${r} clips`,wgsl:k,struct:"Sint3dClip",usage:"storage",count:o.clips.length}),B.fill(t=>({first:o.clips[t].first,frames:o.clips[t].frames,duration:o.clips[t].duration})),v.push(B))}else if(d=V,d.count%u!==0)throw new a("usage",`swarm "${r}": pose buffer "${d.label}" has ${d.count} rows, not a multiple of joints (${u})`,r);let f=e.instances;if(f){if(f.count<i)throw new a("usage",`swarm "${r}": instances buffer "${f.label}" has ${f.count} rows, fewer than count (${i})`,r)}else f=s.buffer({label:`${r} instances`,wgsl:G,struct:"Sint3dSwarmInstance",usage:"storage",count:i}),v.push(f);let z=l[0].positions,g=[1/0,1/0,1/0],h=[-1/0,-1/0,-1/0];for(let t=0;t<z.length;t++)g[t%3]=Math.min(g[t%3],z[t]),h[t%3]=Math.max(h[t%3],z[t]);let ee=e.center??[(g[0]+h[0])/2,(g[1]+h[1])/2,(g[2]+h[2])/2],re=e.radius??Math.hypot(h[0]-g[0],h[1]-g[1],h[2]-g[2])*.5*1.3,L=s.buffer({label:`${r} cull params`,wgsl:Z,struct:"Sint3dSwarmCull",usage:"uniform"}),A=s.buffer({label:`${r} draw args`,wgsl:I,struct:"Sint3dSwarmDraw",usage:"storage",count:l.length,indirect:!0}),_=s.buffer({label:`${r} tally`,wgsl:I,struct:"Sint3dSwarmTally",usage:"storage",count:l.length}),P=s.buffer({label:`${r} bases`,wgsl:I,struct:"Sint3dSwarmBase",usage:"storage",count:l.length});v.push(L,A,_,P);let j=await X(s,{label:`${r} order`,count:i,bits:4}),q=le(n.count,l.map(t=>t.indices.length)),[te,se]=await Promise.all([s.computeKernel({label:`${r} cull`,code:q,entry:"cull",bindings:{[n.count===1?"view":"views"]:n.buffer,params:L,instances:f,keys:j.keys,counts:j.counts,tally:_}}),s.computeKernel({label:`${r} arm`,code:q,entry:"arm",bindings:{tally:_,args:A,bases:P}})]),ne=await Promise.all(l.map(async(t,$)=>{let p=`${r} level ${$}`,w=t.positions.length/3,m=t.joints&&t.weights?{joints:t.joints,weights:t.weights}:void 0;if(m&&(m.joints.length!==w*4||m.weights.length!==w*4))throw new a("usage",`swarm "${p}": joints and weights need 4 numbers per vertex (${w*4}); got ${m.joints.length} and ${m.weights.length}`,r);let T=H(s,{label:p,positions:t.positions,...t.normals?{normals:t.normals}:{},...t.uvs?{uvs:t.uvs}:{},indices:t.indices}),F=new ArrayBuffer(w*32),R=new Uint32Array(F),ie=new Float32Array(F);for(let b=0;b<w;b++)for(let y=0;y<4;y++){let C=m?m.joints[b*4+y]:0,E=m?m.weights[b*4+y]:y===0?1:0;if(E>0&&!(C>=0&&C<u))throw new a("usage",`swarm "${p}": vertex ${b} uses joint ${C}, but a pose has ${u} joints`,r);R[b*8+y]=E>0?C:0,ie[b*8+4+y]=E}let K=s.buffer({label:`${p} skin`,wgsl:k,struct:"Sint3dSkinVertex",usage:"storage",count:w});K.upload(R);let S;if(t.colors){if(t.colors.length!==w)throw new a("usage",`swarm "${p}": colors needs one u32 per vertex (${w}), got ${t.colors.length}`,r);S=s.buffer({label:`${p} colors`,wgsl:W,struct:"Sint3dVertexColor",usage:"storage",count:w}),S.upload(t.colors)}let ae=await s.drawKernel({label:p,code:ue(u,e.poses!==void 0,$,S!==void 0,e.blend!==void 0,O,N),bindings:{...e.bindings,view:n,vertices:T.vertices,skin:K,poses:d,instances:f,order:j.order,bases:P,...S?{colors:S}:{}},indices:T.indices,cullMode:e.cullMode??"back",depth:e.depth??(e.blend?"test":"test-write"),...e.blend?{blend:e.blend==="alpha"?"premultiplied":e.blend}:{},...e.format!==void 0?{format:e.format}:{},...e.samples?{samples:e.samples}:{}});return{geometry:T,skin:K,colors:S,kernel:ae}}));return new U(r,{instances:f,poses:d,joints:u,clips:o?o.clips:[],clipBuffer:B,capacity:i},ne,{params:L,sorter:j,args:A,cull:te,arm:se,owned:v,cull_:{center:ee,radius:re,pixels:[c[0]??0,c[1]??0,c[2]??0,0],hide:e.hide??0}})}export{U as Swarm,pe as swarm,G as swarmWgsl};
