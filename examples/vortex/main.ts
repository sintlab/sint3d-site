// Vortex spheres. No grid and no pressure solve: a few vortex rings set the flow, and 65,536 spheres ride it, hot near the cores. Drag to turn the view; click or press Space to drop everything.
// Example code for sint3d, MIT licence. https://sint3d.com/examples/vortex/
import * as sint3d from 'sint3d';
import { gbufferWgsl, sphereGbufferFormats, spheres, sphereWgsl } from 'sint3d/addons/spheres';
import { fitFovY, orbit } from '../shared/orbit.ts';

const query = new URLSearchParams(location.search);
const COUNT = Number(query.get('count') ?? 65536);
const VERTS = Number(query.get('verts') ?? 16);
const METHOD = query.get('method') ?? 'ab2';
const DROP_AT = Number(query.get('drop') ?? -1);
const TUBES = query.get('tubes') === '1';
const RINGS = 10;
const PERIOD = 50;
const LIFE = PERIOD * RINGS;
const WARMUP = LIFE + PERIOD;
const SUB = 4;
const SIDES = 6;

const ALONG: Record<string, string> = {
  ab2: 'if (p.dropSpeed == 0.0 && sim.stepBefore > 0.0) { along += (velocity - p.velocity) * (0.5 * sim.step / sim.stepBefore); }',
  midpoint: 'along = induced(p.position + velocity * (SPEED * sim.step * 0.5), newest, fadeIn, oldest, fadeOut);',
  euler: '',
};

const simWgsl = /* wgsl */ `
${sphereWgsl}

const RINGS = ${RINGS}u;
const VERTS = ${VERTS}u;
const RING_RADIUS = 0.1;
const SPEED = 0.00004;
const FADE = 0.09;
const TAU = 6.2831853;

struct Sim {
  step: f32,
  stepBefore: f32,
  cycle: f32,
  cycleBefore: f32,
  emissionT: f32,
  emission: i32,
  emissionBefore: i32,
  generation: u32,
  count: u32,
  smoothing: f32,
  variation: f32,
  sizeScale: f32,
  drop: u32,
}

struct RingVertex { position: vec3f, smoothing: f32 }
struct RingMotion { velocity: vec3f }
struct Particle { position: vec3f, radius: f32, velocity: vec3f, dropSpeed: f32 }

@group(0) @binding(0) var<uniform> sim: Sim;
@group(0) @binding(1) var<storage, read> rings: array<RingVertex>;
@group(0) @binding(2) var<storage, read_write> ringsOut: array<RingVertex>;
@group(0) @binding(3) var<storage, read_write> motion: array<RingMotion>;
@group(0) @binding(4) var<storage, read_write> particles: array<Particle>;
@group(0) @binding(5) var<storage, read_write> balls: array<Sint3dSphere>;

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}

fn hash3(seed: u32) -> vec3f {
  let a = pcg(seed);
  let b = pcg(a);
  let c = pcg(b);
  return vec3f(vec3u(a, b, c) >> vec3u(8u)) / 16777216.0;
}

fn hsv(h: f32, s: f32, v: f32) -> vec3f {
  let p = abs(fract(vec3f(h) + vec3f(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return v * mix(vec3f(1.0), saturate(p - 1.0), s);
}

//   (γ1 × γ0) · [γ1·(γ1 − γ0) / √(a² + |γ1|²) − γ0·(γ1 − γ0) / √(a² + |γ0|²)] / (a²|γ1 − γ0|² + |γ1 × γ0|²)
fn induced(p: vec3f, newest: u32, fadeIn: f32, oldest: u32, fadeOut: f32) -> vec3f {
  var total = vec3f(0.0);
  for (var r = 0u; r < RINGS; r++) {
    let base = r * VERTS;
    let first = rings[base];
    if (first.smoothing <= 0.0) { continue; }
    let a2 = first.smoothing * first.smoothing;
    let gFirst = first.position - p;
    let sFirst = dot(gFirst, gFirst);
    let iFirst = inverseSqrt(a2 + sFirst);
    var g0 = gFirst;
    var s0 = sFirst;
    var i0 = iFirst;
    var sum = vec3f(0.0);
    for (var j = 1u; j <= VERTS; j++) {
      var g1 = gFirst;
      var s1 = sFirst;
      var i1 = iFirst;
      if (j < VERTS) {
        g1 = rings[base + j].position - p;
        s1 = dot(g1, g1);
        i1 = inverseSqrt(a2 + s1);
      }
      let d = dot(g0, g1);
      let c = cross(g1, g0);
      let numerator = (s1 - d) * i1 + (s0 - d) * i0;
      let denominator = a2 * (s0 + s1 - 2.0 * d) + dot(c, c);
      sum += c * (numerator / max(denominator, 1e-20));
      g0 = g1;
      s0 = s1;
      i0 = i1;
    }
    var weight = 1.0;
    if (r == newest) { weight = fadeIn; }
    if (r == oldest) { weight = fadeOut; }
    total += sum * weight;
  }
  return total;
}

@compute @workgroup_size(64)
fn ringVelocity(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= RINGS * VERTS || rings[i].smoothing <= 0.0) { return; }
  motion[i].velocity = induced(rings[i].position, RINGS, 1.0, RINGS, 1.0);
}

@compute @workgroup_size(64)
fn ringMove(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= RINGS * VERTS) { return; }
  let slot = i32(i / VERTS);
  let rings32 = i32(RINGS);
  let number = sim.emission - ((sim.emission - slot) % rings32 + rings32) % rings32;
  if (number >= 0 && number > sim.emissionBefore) {
    let angle = f32(i % VERTS) * TAU / f32(VERTS);
    let jitter = (hash3(u32(number) * 4099u + i) * 2.0 - 1.0) * sim.variation;
    ringsOut[i] = RingVertex(vec3f(cos(angle), 0.0, sin(angle)) * RING_RADIUS + jitter, sim.smoothing);
    motion[i].velocity = vec3f(0.0);
    return;
  }
  var vertex = rings[i];
  var velocity = motion[i].velocity;
  if (vertex.smoothing > 0.0 && sim.drop == 1u) { vertex.smoothing = -vertex.smoothing; }
  if (vertex.smoothing != 0.0) { vertex.position += velocity * SPEED * sim.step; }
  if (vertex.smoothing < 0.0) {
    velocity.y -= 2.5 * sim.step;
    let ground = 0.035 * -vertex.smoothing;
    if (vertex.position.y < ground) {
      vertex.position.y = ground;
      velocity = vec3f(velocity.x, 0.0, velocity.z) * pow(0.98, sim.step);
    }
    motion[i].velocity = velocity;
  }
  ringsOut[i] = vertex;
}

fn plasma(t: f32) -> vec3f {
  const STOPS = array<vec3f, 5>(vec3f(0.37, 0.42, 0.48), vec3f(0.71, 0.71, 0.72), vec3f(1.0, 0.38, 0.1), vec3f(1.0, 0.61, 0.43), vec3f(1.0, 0.9, 0.82));
  let x = saturate(t) * 4.0;
  let i = min(u32(x), 3u);
  return mix(STOPS[i], STOPS[i + 1u], x - f32(i));
}

@compute @workgroup_size(64)
fn advect(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= sim.count) { return; }
  var p = particles[i];
  let offset = f32(i) / f32(sim.count);
  let before = select(sim.cycleBefore, sim.cycleBefore - 1.0, sim.cycle < sim.cycleBefore);
  let phase = sim.cycle + offset;
  if (floor(phase) > floor(before + offset)) {
    let h = hash3(i * 2654435761u + (sim.generation + u32(phase)) * 40503u);
    p.radius = (0.6 + pow(h.z, 100.0) * 1.6) * 0.003 * sim.sizeScale;
    let r = sqrt(h.x) * RING_RADIUS;
    p.position = vec3f(cos(h.y * TAU) * r, -p.radius, sin(h.y * TAU) * r);
    p.velocity = vec3f(0.0);
    p.dropSpeed = -1.0;
  } else if (p.radius > 0.0) {
    if (sim.drop == 1u && p.dropSpeed <= 0.0) { p.dropSpeed = max(length(p.velocity), 0.001); }
    if (p.dropSpeed > 0.0) {
      p.position += p.velocity * SPEED * sim.step;
      p.velocity.y -= 3.0 * sim.step;
      if (p.position.y < p.radius) {
        p.position.y = p.radius;
        p.velocity = vec3f(p.velocity.x, 0.0, p.velocity.z) * pow(0.98, sim.step);
      }
    } else {
      let newest = u32(sim.emission) % RINGS;
      let oldest = (newest + 1u) % RINGS;
      let fadeIn = smoothstep(0.0, 0.1, sim.emissionT);
      let fadeOut = 1.0 - smoothstep(0.6, 1.0, sim.emissionT);
      let velocity = induced(p.position, newest, fadeIn, oldest, fadeOut);
      var along = velocity;
      ${ALONG[METHOD] ?? ALONG.ab2}
      p.position += along * SPEED * sim.step;
      p.velocity = velocity;
      p.dropSpeed = 0.0;
    }
  }
  particles[i] = p;

  let speed = select(length(p.velocity), p.dropSpeed, p.dropSpeed > 0.0);
  var ball: Sint3dSphere;
  ball.position = p.position;
  ball.radius = p.radius * (1.0 - smoothstep(1.0 - FADE, 1.0, fract(phase)));
  ball.color = plasma(smoothstep(8.0, 190.0, speed));
  balls[i] = ball;
}
`;

const tubeWgsl = /* wgsl */ `
${sint3d.viewWgsl}
${gbufferWgsl}
const VERTS = ${VERTS};
const SUB = ${SUB};
const SIDES = ${SIDES};
struct RingVertex { position: vec3f, smoothing: f32 }
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var<storage, read> rings: array<RingVertex>;

fn at(ring: i32, k: i32) -> vec3f {
  return rings[ring * VERTS + (k % VERTS + VERTS) % VERTS].position;
}

struct Out { @builtin(position) clip: vec4f, @location(0) normal: vec3f }

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> Out {
  let quad = i32(index / 6u);
  let corner = index % 6u;
  var sideStep = array(0, 0, 1, 1, 0, 1);
  var alongStep = array(0, 1, 0, 0, 1, 1);
  let side = quad % SIDES + sideStep[corner];
  let along = (quad / SIDES) % (VERTS * SUB) + alongStep[corner];
  let ring = quad / (SIDES * VERTS * SUB);
  var out: Out;
  let smoothing = rings[ring * VERTS].smoothing;
  if (smoothing == 0.0) { out.clip = vec4f(0.0, 0.0, 2.0, 1.0); return out; }

  let k = along / SUB;
  let t = f32(along % SUB) / f32(SUB);
  let p0 = at(ring, k - 1);
  let p1 = at(ring, k);
  let p2 = at(ring, k + 1);
  let p3 = at(ring, k + 2);
  let a = 2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3;
  let b = 3.0 * (p1 - p2) + p3 - p0;
  let center = 0.5 * (2.0 * p1 + (p2 - p0) * t + a * t * t + b * t * t * t);
  let tangent = normalize((p2 - p0) + 2.0 * a * t + 3.0 * b * t * t);

  let helper = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(tangent.y) > 0.95);
  let n1 = normalize(cross(tangent, helper));
  let n2 = cross(tangent, n1);
  let angle = f32(side) * 6.2831853 / f32(SIDES);
  out.normal = n1 * cos(angle) + n2 * sin(angle);
  out.clip = view.viewProj * vec4f(center + out.normal * (0.035 * abs(smoothing)), 1.0);
  return out;
}

@fragment
fn fragment(in: Out) -> Sint3dGbuffer {
  return sint3dGbuffer(1.0 / in.clip.w, normalize(in.normal), vec3f(0.35, 0.35, 0.37));
}
`;

const gpu = await sint3d.init(document.querySelector('canvas')!, { dev: true });
const camera = sint3d.camera(gpu, { label: 'camera', fovY: 0.9, near: 0.01, far: 100, eye: [0.62, 0.72, 1.48], target: [0, 0.56, 0] });
const shadeWgsl = /* wgsl */ `
fn sint3dShade(color: vec3f, occlusion: f32, direct: f32, position: vec3f, normal: vec3f) -> vec3f {
  return color * ((1.0 - occlusion * 0.7) * 0.5 + direct * 0.5);
}
fn sint3dBackground(ray: vec3f, uv: vec2f) -> vec3f {
  return vec3f(0.055, 0.055, 0.063) + vec3f(0.05, 0.048, 0.045) * pow(saturate(dot(ray, params.toLight)), 2.0);
}
`;
const balls = await spheres(gpu, {
  label: 'balls',
  view: camera,
  count: COUNT,
  light: { direction: [-1, -1, -1], target: [0, 0.45, 0], radius: 0.8 },
  floor: { y: 0, color: [0.13, 0.13, 0.14], fade: 2.2 },
  shadeWgsl,
  compact: query.get('compact') === '1',
});

const sim = gpu.buffer({ label: 'sim', wgsl: simWgsl, struct: 'Sim', usage: 'uniform' });
const ringBuffers = [0, 1].map((n) => gpu.buffer({ label: `rings ${n}`, wgsl: simWgsl, struct: 'RingVertex', usage: 'storage', count: RINGS * VERTS }));
const motion = gpu.buffer({ label: 'ring motion', wgsl: simWgsl, struct: 'RingMotion', usage: 'storage', count: RINGS * VERTS });
const particles = gpu.buffer({ label: 'particles', wgsl: simWgsl, struct: 'Particle', usage: 'storage', count: COUNT });

const ringVelocity = await Promise.all([0, 1].map((n) => gpu.computeKernel({ label: `ring velocity ${n}`, code: simWgsl, entry: 'ringVelocity', bindings: { rings: ringBuffers[n]!, motion } })));
const ringMove = await Promise.all([0, 1].map((n) => gpu.computeKernel({ label: `ring move ${n}`, code: simWgsl, entry: 'ringMove', bindings: { sim, rings: ringBuffers[n]!, ringsOut: ringBuffers[1 - n]!, motion } })));
const advect = await Promise.all([0, 1].map((n) => gpu.computeKernel({ label: `advect ${n}`, code: simWgsl, entry: 'advect', bindings: { sim, rings: ringBuffers[n]!, particles, balls: balls.rows } })));
const tubes = await Promise.all([0, 1].map((n) => gpu.drawKernel({ label: `tubes ${n}`, code: tubeWgsl, bindings: { view: camera, rings: ringBuffers[n]! }, depth: 'test-write', format: sphereGbufferFormats })));

const sizeScale = Math.pow(65536 / COUNT, 0.42);
let now = 0;
let before = -1;
let current = 0;
let drop = false;
let shown = 0;
let stepBefore = 0;

function advance(frame: sint3d.Frame, beats: number): void {
  now = before < 0 ? 0 : now + beats;
  sim.write(0, {
    step: beats,
    stepBefore,
    cycle: (now / LIFE) % 1,
    cycleBefore: before < 0 ? -1 / LIFE : (before / LIFE) % 1,
    emissionT: (now / PERIOD) % 1,
    emission: Math.floor(now / PERIOD),
    emissionBefore: before < 0 ? -1 : Math.floor(before / PERIOD),
    generation: Math.floor(now / LIFE) % 65536,
    count: COUNT,
    smoothing: 0.04,
    variation: 0.005,
    sizeScale,
    drop: drop ? 1 : 0,
  });
  drop = false;
  before = now;
  stepBefore = beats;
  frame.compute(ringVelocity[current]!, Math.ceil((RINGS * VERTS) / 64));
  frame.compute(ringMove[current]!, Math.ceil((RINGS * VERTS) / 64));
  current = 1 - current;
  frame.compute(advect[current]!, Math.ceil(COUNT / 64));
}

for (let i = 0; i < WARMUP; i++) gpu.submit((frame) => advance(frame, 1));

addEventListener('keydown', (event) => {
  if (event.code === 'Space') drop = true;
});

const view = orbit(document.querySelector('canvas')!, {
  eye: [0.62, 0.72, 1.48],
  target: [0, 0.56, 0],
  fovY: 0.9,
  pitch: [-0.05, 1.3],
  onClick: () => (drop = true),
});

let shape = [0, 0];
gpu.frame((frame) => {
  if (frame.width !== shape[0] || frame.height !== shape[1]) {
    shape = [frame.width, frame.height];
    view.fovY = fitFovY(0.9, frame.width / frame.height);
    balls.resize();
  }
  camera.set(0, { eye: view.update(frame.dt), target: view.target, fovY: view.fovY });
  if (shown++ === DROP_AT) drop = true;
  advance(frame, Math.min(frame.dt * 60, 2));
  balls.draw(frame, TUBES ? (pass) => pass.draw(tubes[current]!, RINGS * VERTS * SUB * SIDES * 6) : undefined);
});
