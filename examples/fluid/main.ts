// Particle fluid. PIC/FLIP: a block of water collapses in a box. Particles carry velocity; the grid makes it divergence-free. Drag to turn the box, click to kick up a jet of water.
// Example code for sint3d, MIT licence. https://sint3d.com/examples/fluid/
import * as sint3d from 'sint3d';
import { flip, flipParticleWgsl } from 'sint3d/addons/flip';
import { spheres, sphereWgsl } from 'sint3d/addons/spheres';
import { fitFovY, hitPlane, orbit } from '../shared/orbit.ts';

const query = new URLSearchParams(location.search);
const RES = Number(query.get('res') ?? 32);
const ITERATIONS = Number(query.get('iterations') ?? 20);
const WARMUP = Number(query.get('warmup') ?? 40);
const SIZE = [40, 20, 20] as const;
const RESOLUTION = [RES * 2, RES, RES] as const;
const PER_CELL = 10;
const PRESETS = [
  [[[0, 0, 0], [15, 20, 20]]],
  [[[0, 0, 0], [40, 7, 20]], [[12, 12, 5], [28, 20, 15]]],
  [[[0, 0, 0], [10, 20, 15]], [[30, 0, 5], [40, 20, 20]]],
];
const blocks = PRESETS[Number(query.get('preset') ?? 0)] ?? PRESETS[0]!;
const volumes = blocks.map(([low, high]) => (high![0]! - low![0]!) * (high![1]! - low![1]!) * (high![2]! - low![2]!));
const cellVolume = (SIZE[0] * SIZE[1] * SIZE[2]) / (RESOLUTION[0] * RESOLUTION[1] * RESOLUTION[2]);
const counts = volumes.map((volume) => Math.round((volume / cellVolume) * PER_CELL));
const COUNT = counts.reduce((sum, n) => sum + n, 0);
const RADIUS = 7 / RESOLUTION[0];

const wgsl = /* wgsl */ `
${flipParticleWgsl}
${sphereWgsl}
struct Block { low: vec3f, first: u32, high: vec3f, count: u32 }
@group(0) @binding(0) var<storage, read> blocks: array<Block>;
@group(0) @binding(1) var<storage, read_write> particles: array<Sint3dFluidParticle>;
@group(0) @binding(2) var<storage, read_write> balls: array<Sint3dSphere>;
struct Kick { point: vec2f, radius: f32, strength: f32 }
@group(0) @binding(3) var<uniform> kick: Kick;

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}

@compute @workgroup_size(64)
fn fill(@builtin(global_invocation_id) id: vec3u) {
  for (var b = 0u; b < ${blocks.length}u; b++) {
    let block = blocks[b];
    if (id.x < block.first || id.x >= block.first + block.count) { continue; }
    let x = pcg(id.x);
    let y = pcg(x);
    let z = pcg(y);
    let random = vec3f(vec3u(x, y, z) >> vec3u(8u)) / 16777216.0;
    particles[id.x] = Sint3dFluidParticle(mix(block.low, block.high, random), vec3f(0.0));
  }
}

@compute @workgroup_size(64)
fn push(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${COUNT}u) { return; }
  let p = particles[id.x];
  let away = p.position.xz - kick.point;
  let near = 1.0 - length(away) / kick.radius;
  if (near <= 0.0) { return; }
  let out = select(vec2f(0.0), normalize(away), length(away) > 1e-4);
  particles[id.x].velocity += vec3f(out.x * 0.35, 1.0, out.y * 0.35) * kick.strength * near * near;
}

@compute @workgroup_size(64)
fn paint(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${COUNT}u) { return; }
  let p = particles[id.x];
  let speed = length(p.velocity);
  let water = mix(vec3f(0.46, 0.5, 0.56), vec3f(0.92, 0.92, 0.93), smoothstep(3.0, 24.0, speed));
  balls[id.x] = Sint3dSphere(p.position, ${RADIUS}, mix(water, vec3f(1.0, 0.38, 0.1), smoothstep(34.0, 52.0, speed)));
}
`;

const wireWgsl = /* wgsl */ `
${sint3d.viewWgsl}
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var depthMap: texture_depth_2d;

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let edge = index / 2u;
  let a = f32(edge & 1u);
  let b = f32((edge >> 1u) & 1u);
  let t = f32(index & 1u);
  var corners = array(vec3f(t, a, b), vec3f(a, t, b), vec3f(a, b, t));
  return view.viewProj * vec4f(corners[edge / 4u] * vec3f(${SIZE[0]}, ${SIZE[1]}, ${SIZE[2]}), 1.0);
}

@fragment
fn fragment(@builtin(position) at: vec4f) -> @location(0) vec4f {
  if (textureLoad(depthMap, vec2u(at.xy), 0) < at.z) { discard; }
  return vec4f(vec3f(0.3), 1.0);
}
`;

const gpu = await sint3d.init(document.querySelector('canvas')!, { dev: true });
const camera = sint3d.camera(gpu, { label: 'camera', fovY: Math.PI / 3, near: 0.1, far: 200, eye: [20, 18.6, 57], target: [20, 6.4, 10] });

const fluid = await flip(gpu, { label: 'fluid', size: SIZE, resolution: RESOLUTION, count: COUNT, particlesPerCell: PER_CELL, iterations: ITERATIONS, reorder: Number(query.get('reorder') ?? 32) });
const balls = await spheres(gpu, {
  label: 'balls',
  view: camera,
  count: COUNT,
  light: { direction: [0, -1, 0], target: [20, 10, 10], radius: 23 },
  shadowSize: 1024,
  compact: query.get('compact') === '1',
  shadeWgsl: /* wgsl */ `
fn sint3dShade(color: vec3f, occlusion: f32, direct: f32, position: vec3f, normal: vec3f) -> vec3f {
  return color * (1.0 - occlusion * 0.55) * (0.42 + 0.58 * direct);
}
fn sint3dBackground(ray: vec3f, uv: vec2f) -> vec3f {
  return vec3f(0.075, 0.075, 0.085) - length(uv * 2.0 - 1.0) * 0.02;
}
`,
});
balls.params.write(0, { shadowSpread: 6 });

const blockBuffer = gpu.buffer({ label: 'blocks', wgsl, struct: 'Block', usage: 'storage', count: blocks.length });
let first = 0;
blocks.forEach(([low, high], i) => {
  blockBuffer.write(i, { low: low!, first, high: high!, count: counts[i]! });
  first += counts[i]!;
});
const fill = await gpu.computeKernel({ label: 'fill', code: wgsl, entry: 'fill', bindings: { blocks: blockBuffer, particles: fluid.particles } });
const paint = await gpu.computeKernel({ label: 'paint', code: wgsl, entry: 'paint', bindings: { particles: fluid.particles, balls: balls.rows } });
const kick = gpu.buffer({ label: 'kick', wgsl, struct: 'Kick', usage: 'uniform' });
const push = await gpu.computeKernel({ label: 'push', code: wgsl, entry: 'push', bindings: { particles: fluid.particles, kick } });
const wire = await gpu.drawKernel({ label: 'wireframe', code: wireWgsl, bindings: { view: camera, depthMap: balls.gbuffer.depth }, topology: 'line-list' });

const groups = Math.ceil(COUNT / 64);
gpu.submit((frame) => frame.compute(fill, groups));
for (let i = 0; i < WARMUP; i++) gpu.submit((frame) => fluid.step(frame, 1 / 60));

let kicked = false;
const view = orbit(document.querySelector('canvas')!, {
  eye: [20, 18.6, 57],
  target: [20, 6.4, 10],
  fovY: Math.PI / 3,
  pitch: [0.0, 1.45],
  onClick: (ray) => {
    const p = hitPlane(ray, 0) ?? hitPlane(ray, SIZE[1]);
    if (!p) return;
    const point: [number, number] = [Math.min(SIZE[0] - 2, Math.max(2, p[0])), Math.min(SIZE[2] - 2, Math.max(2, p[2]))];
    kick.write(0, { point, radius: 5, strength: 55 });
    kicked = true;
  },
});

let shape = [0, 0];
gpu.frame((frame) => {
  if (frame.width !== shape[0] || frame.height !== shape[1]) {
    shape = [frame.width, frame.height];
    view.fovY = fitFovY(Math.PI / 3, frame.width / frame.height);
    balls.resize();
    wire.bind({ depthMap: balls.gbuffer.depth });
  }
  camera.set(0, { eye: view.update(frame.dt), target: view.target, fovY: view.fovY });
  if (kicked) frame.compute(push, groups);
  kicked = false;
  fluid.step(frame, frame.dt);
  frame.compute(paint, groups);
  balls.draw(frame);
  const overlay = frame.pass({ label: 'wireframe', clear: 'keep' });
  overlay.draw(wire, 24);
  overlay.end();
});
