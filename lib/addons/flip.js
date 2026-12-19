/* sint3d · © 2026 SintLab */
import{a as w,e as S}from"../chunks/RNWUHWTG.js";import{b as m}from"../chunks/Z4SOSOOW.js";var P=`
struct Sint3dFluidParticle {
position: vec3f,
velocity: vec3f,
}
`,B=`
struct Sint3dFlipParams {
gravity: vec3f,
dt: f32,
force: vec3f,
flipness: f32,
forceOrigin: vec3f,
density: f32,
forceRay: vec3f,
forceRadius: f32,
count: u32,
frame: u32,
jitter: f32,
relaxation: f32,
}
`,K=32,T=32768;function j(n,e){let[t,i,r]=n,o=Math.max(0,Math.ceil(Math.log2(t*i*r))-16);return`
${P}
${B}
${w}



const CELLS = vec3i(${t}, ${i}, ${r});
const NODES = vec3i(${t+1}, ${i+1}, ${r+1});
const NODE_COUNT = ${(t+1)*(i+1)*(r+1)}u;
const SIZE = vec3f(${e[0]}, ${e[1]}, ${e[2]});
const TO_GRID = vec3f(CELLS) / SIZE;
const FIXED = ${T}.0;

struct Sum {
weight: array<atomic<i32>, 4>,
momentum: array<atomic<i32>, 3>,
count: atomic<i32>,
}
struct Node {
velocity: vec3f,
density: f32,
before: vec3f,
fluid: f32,
}
struct Cell { pressure: f32, divergence: f32 }

struct Active { n: atomic<u32> }
struct Listed { cell: u32 }

struct Plan { red: u32, redY: u32, redZ: u32, black: u32, blackY: u32, blackZ: u32, redCount: u32, blackCount: u32 }
const HALF = ${Math.ceil(t*i*r/2)}u;

@group(0) @binding(0) var<uniform> params: Sint3dFlipParams;
@group(0) @binding(1) var<storage, read_write> particles: array<Sint3dFluidParticle>;
@group(0) @binding(2) var<storage, read_write> sums: array<Sum>;
@group(0) @binding(3) var<storage, read_write> nodes: array<Node>;
@group(0) @binding(4) var<storage, read_write> cells: array<Cell>;
@group(0) @binding(5) var<storage, read> nodesIn: array<Node>;
@group(0) @binding(6) var<storage, read_write> sortKeys: array<Sint3dSortKey>;
@group(0) @binding(7) var<storage, read> sortOrder: array<Sint3dSortIndex>;
@group(0) @binding(8) var<storage, read_write> shelf: array<Sint3dFluidParticle>;
@group(0) @binding(9) var<storage, read_write> tally: array<Active>;
@group(0) @binding(10) var<storage, read_write> listed: array<Listed>;
@group(0) @binding(11) var<storage, read_write> plan: Plan;
@group(0) @binding(12) var<storage, read> planIn: Plan;

fn nodeIndex(n: vec3i) -> u32 {
return u32((n.z * NODES.y + n.y) * NODES.x + n.x);
}

fn nodeAt(index: u32) -> vec3i {
let i = i32(index);
return vec3i(i % NODES.x, (i / NODES.x) % NODES.y, i / (NODES.x * NODES.y));
}


fn stagger(c: i32) -> vec3f {
var table = array(vec3f(0.0, 0.5, 0.5), vec3f(0.5, 0.0, 0.5), vec3f(0.5, 0.5, 0.0), vec3f(0.5, 0.5, 0.5));
return table[c];
}


@compute @workgroup_size(64)
fn cellKey(@builtin(global_invocation_id) id: vec3u) {
if (id.x >= params.count) { return; }
let cell = clamp(vec3i(floor(particles[id.x].position * TO_GRID)), vec3i(0), CELLS - 1);
sortKeys[id.x].key = u32((cell.z * CELLS.y + cell.y) * CELLS.x + cell.x) >> ${o}u;
}

@compute @workgroup_size(64)
fn shelve(@builtin(global_invocation_id) id: vec3u) {
if (id.x >= params.count) { return; }
shelf[id.x] = particles[sortOrder[id.x].index];
}

@compute @workgroup_size(64)
fn unshelve(@builtin(global_invocation_id) id: vec3u) {
if (id.x >= params.count) { return; }
particles[id.x] = shelf[id.x];
}

@compute @workgroup_size(64)
fn clear(@builtin(global_invocation_id) id: vec3u) {
if (id.x >= NODE_COUNT) { return; }
for (var c = 0; c < 4; c++) { atomicStore(&sums[id.x].weight[c], 0); }
for (var c = 0; c < 3; c++) { atomicStore(&sums[id.x].momentum[c], 0); }
atomicStore(&sums[id.x].count, 0);
if (id.x < 2u) { atomicStore(&tally[id.x].n, 0u); }
}


@compute @workgroup_size(64)
fn scatter(@builtin(global_invocation_id) id: vec3u) {
if (id.x >= params.count) { return; }
let p = particles[id.x];
let g = p.position * TO_GRID;
atomicAdd(&sums[nodeIndex(clamp(vec3i(floor(g)), vec3i(0), CELLS - 1))].count, 1);
for (var c = 0; c < 4; c++) {
let at = g - stagger(c);
let base = vec3i(floor(at));
let f = at - vec3f(base);
for (var corner = 0; corner < 8; corner++) {
let d = vec3i(corner & 1, (corner >> 1) & 1, corner >> 2);
let n = base + d;
if (any(n < vec3i(0)) || any(n >= NODES)) { continue; }
let w3 = mix(1.0 - f, f, vec3f(d));
let w = w3.x * w3.y * w3.z;
let fixed = i32(round(w * FIXED));
if (fixed == 0) { continue; }
let index = nodeIndex(n);
atomicAdd(&sums[index].weight[c], fixed);
if (c < 3) { atomicAdd(&sums[index].momentum[c], i32(round(w * p.velocity[c] * FIXED))); }
}
}
}


@compute @workgroup_size(64)
fn gather(@builtin(global_invocation_id) id: vec3u) {
if (id.x >= NODE_COUNT) { return; }
let n = nodeAt(id.x);
var velocity = vec3f(0.0);
for (var c = 0; c < 3; c++) {
let weight = atomicLoad(&sums[id.x].weight[c]);
if (weight > 0) { velocity[c] = f32(atomicLoad(&sums[id.x].momentum[c])) / f32(weight); }
}
var node: Node;
node.before = velocity;
node.density = f32(atomicLoad(&sums[id.x].weight[3])) / FIXED;
node.fluid = select(0.0, 1.0, atomicLoad(&sums[id.x].count) > 0);

velocity += params.gravity * params.dt;
if (params.forceRadius > 0.0) {
for (var c = 0; c < 3; c++) {
let world = (vec3f(n) + stagger(c)) / TO_GRID;
let reach = length(cross(params.forceRay, world - params.forceOrigin)) * TO_GRID.x / params.forceRadius;
velocity[c] += params.force[c] * (1.0 - smoothstep(0.9, 1.0, reach));
}
}
if (n.x == 0 || n.x == CELLS.x) { velocity.x = 0.0; }
if (n.y == 0) { velocity.y = 0.0; }
if (n.y == CELLS.y) { velocity.y = min(velocity.y, 0.0); }
if (n.z == 0 || n.z == CELLS.z) { velocity.z = 0.0; }
node.velocity = velocity;
nodes[id.x] = node;
}


@compute @workgroup_size(64)
fn divergence(@builtin(global_invocation_id) id: vec3u) {
if (id.x >= NODE_COUNT) { return; }
let n = nodeAt(id.x);
if (any(n >= CELLS)) { return; }
let node = nodesIn[id.x];
if (node.fluid == 0.0) {
cells[id.x] = Cell(0.0, 0.0);
return;
}
let out = vec3f(
nodesIn[nodeIndex(n + vec3i(1, 0, 0))].velocity.x,
nodesIn[nodeIndex(n + vec3i(0, 1, 0))].velocity.y,
nodesIn[nodeIndex(n + vec3i(0, 0, 1))].velocity.z,
);
let spread = out - node.velocity;
cells[id.x].divergence = spread.x + spread.y + spread.z - max(node.density - params.density, 0.0);

let color = u32(n.x + n.y + n.z) & 1u;
listed[color * HALF + atomicAdd(&tally[color].n, 1u)].cell = id.x;
}


@compute @workgroup_size(1)
fn schedule() {
let red = atomicLoad(&tally[0].n);
let black = atomicLoad(&tally[1].n);
plan = Plan((red + 63u) / 64u, 1u, 1u, (black + 63u) / 64u, 1u, 1u, red, black);
}

fn pressureAt(n: vec3i) -> f32 {
return cells[nodeIndex(clamp(n, vec3i(0), CELLS - 1))].pressure;
}



fn relax(slot: u32, color: u32) {
if (slot >= select(planIn.redCount, planIn.blackCount, color == 1u)) { return; }
let index = listed[color * HALF + slot].cell;
let n = nodeAt(index);
let cell = cells[index];
let around = pressureAt(n - vec3i(1, 0, 0)) + pressureAt(n + vec3i(1, 0, 0)) + pressureAt(n - vec3i(0, 1, 0))
+ pressureAt(n + vec3i(0, 1, 0)) + pressureAt(n - vec3i(0, 0, 1)) + pressureAt(n + vec3i(0, 0, 1));
cells[index].pressure = mix(cell.pressure, (around - cell.divergence) / 6.0, params.relaxation);
}

@compute @workgroup_size(64)
fn relaxRed(@builtin(global_invocation_id) id: vec3u) { relax(id.x, 0u); }

@compute @workgroup_size(64)
fn relaxBlack(@builtin(global_invocation_id) id: vec3u) { relax(id.x, 1u); }


@compute @workgroup_size(64)
fn project(@builtin(global_invocation_id) id: vec3u) {
if (id.x >= NODE_COUNT) { return; }
let n = nodeAt(id.x);
let here = pressureAt(n);
nodes[id.x].velocity -= vec3f(here - pressureAt(n - vec3i(1, 0, 0)), here - pressureAt(n - vec3i(0, 1, 0)), here - pressureAt(n - vec3i(0, 0, 1)));
}

struct Sample { velocity: f32, before: f32 }


fn sampleComponent(g: vec3f, c: i32) -> Sample {
let at = clamp(g - stagger(c), vec3f(0.0), vec3f(CELLS));
let base = min(vec3i(at), CELLS - 1);
let f = at - vec3f(base);
var result = Sample(0.0, 0.0);
for (var corner = 0; corner < 8; corner++) {
let d = vec3i(corner & 1, (corner >> 1) & 1, corner >> 2);
let w3 = mix(1.0 - f, f, vec3f(d));
let node = nodesIn[nodeIndex(base + d)];
result.velocity += w3.x * w3.y * w3.z * node.velocity[c];
result.before += w3.x * w3.y * w3.z * node.before[c];
}
return result;
}

fn pcg(v: u32) -> u32 {
let s = v * 747796405u + 2891336453u;
let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
return (w >> 22u) ^ w;
}



@compute @workgroup_size(64)
fn advect(@builtin(global_invocation_id) id: vec3u) {
if (id.x >= params.count) { return; }
var p = particles[id.x];
let g = p.position * TO_GRID;
var grid = vec3f(0.0);
var change = vec3f(0.0);
for (var c = 0; c < 3; c++) {
let s = sampleComponent(g, c);
grid[c] = s.velocity;
change[c] = s.velocity - s.before;
}
p.velocity = mix(grid, p.velocity + change, params.flipness);

let halfway = (p.position + grid * params.dt * 0.5) * TO_GRID;
var step = vec3f(sampleComponent(halfway, 0).velocity, sampleComponent(halfway, 1).velocity, sampleComponent(halfway, 2).velocity) * params.dt;
let a = pcg(id.x ^ (params.frame * 2654435761u));
let b = pcg(a);
let c = pcg(b);
let random = vec3f(vec3u(a, b, c) >> vec3u(8u)) / 8388608.0 - 1.0;
step += params.jitter * random * length(grid) * params.dt;
p.position = clamp(p.position + step, vec3f(0.01), SIZE - 0.01);
particles[id.x] = p;
}
`}var h=class{label;particles;params;size;resolution;count;iterations;reorder;#e;#t;#o;#r;#n;#c=0;#i=!1;constructor(e,t,i,r,o,s,a){this.label=e.label,this.particles=t,this.params=i,this.size=e.size,this.resolution=e.resolution,this.count=e.count,this.iterations=e.iterations??20,this.reorder=e.reorder??K,this.#e=s,this.#t=a,this.#o=r,this.#r=o;let[c,d,u]=e.resolution;this.#n=Math.ceil((c+1)*(d+1)*(u+1)/64)}get dispatches(){return 7+2*this.iterations}step(e,t){if(this.#i)throw new m("usage",`flip "${this.label}": step after destroy()`,this.label);if(!(t>0))return;let i=this.#r,r=this.#n,o=Math.ceil(this.count/64);this.reorder>0&&this.#c%this.reorder===0&&(e.compute(i.cellKey,o),this.#e.run(e),e.compute(i.shelve,o),e.compute(i.unshelve,o)),this.params.write(0,{dt:Math.min(t,1/30),frame:this.#c++}),e.compute(i.clear,r),e.compute(i.scatter,o),e.compute(i.gather,r),e.compute(i.divergence,r),e.compute(i.schedule,1);for(let s=0;s<this.iterations;s++)e.compute(i.relaxRed,{buffer:this.#t,offset:0}),e.compute(i.relaxBlack,{buffer:this.#t,offset:12});e.compute(i.project,r),e.compute(i.advect,o)}destroy(){if(!this.#i){this.#i=!0;for(let e of Object.values(this.#r))e.destroy();for(let e of this.#o)e.destroy();this.#e.destroy(),this.particles.destroy(),this.params.destroy()}}};async function U(n,e){let{label:t,size:i,resolution:r}=e;if(!t)throw new m("usage","flip needs a label");if(r.length!==3||r.some(v=>!Number.isInteger(v)||v<2))throw new m("usage",`flip "${t}": resolution must be three integers of at least 2, got [${r.join(", ")}]`,t);if(!Number.isInteger(e.count)||e.count<1)throw new m("usage",`flip "${t}": count must be a positive integer, got ${e.count}`,t);let o=j(r,i),s=(r[0]+1)*(r[1]+1)*(r[2]+1),a=n.buffer({label:`${t} particles`,wgsl:o,struct:"Sint3dFluidParticle",usage:"storage",count:e.count}),c=n.buffer({label:`${t} params`,wgsl:o,struct:"Sint3dFlipParams",usage:"uniform"}),d=n.buffer({label:`${t} sums`,wgsl:o,struct:"Sum",usage:"storage",count:s}),u=n.buffer({label:`${t} nodes`,wgsl:o,struct:"Node",usage:"storage",count:s}),f=n.buffer({label:`${t} cells`,wgsl:o,struct:"Cell",usage:"storage",count:s}),g=n.buffer({label:`${t} active`,wgsl:o,struct:"Active",usage:"storage",count:2}),y=n.buffer({label:`${t} listed`,wgsl:o,struct:"Listed",usage:"storage",count:2*Math.ceil(r[0]*r[1]*r[2]/2)}),p=n.buffer({label:`${t} plan`,wgsl:o,struct:"Plan",usage:"storage",indirect:!0}),b=n.buffer({label:`${t} shelf`,wgsl:o,struct:"Sint3dFluidParticle",usage:"storage",count:e.count}),x=await S(n,{label:`${t} reorder`,count:e.count,bits:16}),l=(v,F)=>n.computeKernel({label:`${t} ${v}`,code:o,entry:v,bindings:F}),[_,I,C,E,L,O,k,$,z,D,A,N]=await Promise.all([l("clear",{sums:d,tally:g}),l("scatter",{params:c,particles:a,sums:d}),l("gather",{params:c,sums:d,nodes:u}),l("divergence",{params:c,nodesIn:u,cells:f,tally:g,listed:y}),l("relaxRed",{params:c,cells:f,listed:y,planIn:p}),l("relaxBlack",{params:c,cells:f,listed:y,planIn:p}),l("project",{nodes:u,cells:f}),l("advect",{params:c,particles:a,nodesIn:u}),l("cellKey",{params:c,particles:a,sortKeys:x.keys}),l("shelve",{params:c,particles:a,sortOrder:x.order,shelf:b}),l("unshelve",{params:c,particles:a,shelf:b}),l("schedule",{tally:g,plan:p})]);c.write(0,{gravity:e.gravity??[0,-40,0],flipness:e.flipness??.99,density:e.particlesPerCell??10,count:e.count,jitter:.05,relaxation:1.7});let R={clear:_,scatter:I,gather:C,divergence:E,relaxRed:L,relaxBlack:O,project:k,advect:$,cellKey:z,shelve:D,unshelve:A,schedule:N};return new h(e,a,c,[d,u,f,b,g,y,p],R,x,p)}export{h as Flip,U as flip,B as flipParamsWgsl,P as flipParticleWgsl};
