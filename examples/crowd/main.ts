// Crowd. 32,768 skinned figures, each moved by a compute kernel. Culling and four levels of detail happen on the GPU with one indirect draw per level. An orange pole scares them away. Drag to turn the view, click the ground to plant the pole there.
// Example code for sint3d, MIT licence. https://sint3d.com/examples/crowd/
import * as sint3d from 'sint3d';
import { swarm, swarmWgsl } from 'sint3d/addons/swarm';
import { figureMesh, figureSkeleton, mannequinWgsl } from '../skin/figure.ts';
import { fitFovY, hitPlane, orbit } from '../shared/orbit.ts';

const query = new URLSearchParams(location.search);
const COUNT = Number(query.get('count') ?? 32768);
const FIELD = Math.sqrt(COUNT / 32768) * 105;
const WARM = 240;
const gpu = await sint3d.init(document.querySelector('canvas')!, { dev: true });

const views: Record<string, { eye: [number, number, number]; target: [number, number, number] }> = {
  wide: { eye: [0, 7.5, 27], target: [0, 0.2, 0] },
  top: { eye: [0, 150, 1], target: [0, 0, 0] },
  near: { eye: [1.5, 1.9, 7.5], target: [0, 1, 0] },
};
const start = views[query.get('view') ?? 'wide']!;
const camera = sint3d.camera(gpu, { label: 'camera', fovY: 0.75, near: 0.3, far: 600, ...start });

const sceneWgsl = /* wgsl */ `
const INK = vec3f(0.055, 0.055, 0.063);
const SUN = vec3f(0.42, 0.78, 0.46);
fn lit(color: vec3f, normal: vec3f, position: vec3f) -> vec3f {
  let sun = max(dot(normal, SUN), 0.0);
  let sky = mix(vec3f(0.14, 0.14, 0.15), vec3f(0.4, 0.4, 0.42), normal.y * 0.5 + 0.5);
  let fog = 1.0 - exp(-distance(position, view.eye) * 0.018);
  return mix(sint3dToDisplay(sint3dTonemapNeutral(color * (sky + vec3f(1.42, 1.38, 1.3) * sun))), INK, fog);
}
`;

const fox = query.get('model') === 'fox';
let table: sint3d.PoseTable;
let levels: sint3d.GlbPrimitive[];
let people: Awaited<ReturnType<typeof swarm>>;
let unit = 1;
if (fox) {
  const data = await sint3d.loadGlb('/examples/skin/assets/Fox.glb');
  const began = performance.now();
  table = sint3d.bakeClips(data, { fps: 60 });
  const bakeMs = performance.now() - began;
  levels = [data.meshes[0]![0]!];
  unit = 0.011;
  const image = gpu.texture({ label: 'fox image', source: data.images[data.materials[0]!.image]!, mips: true });
  people = await swarm(gpu, {
    label: 'foxes',
    view: camera,
    count: COUNT,
    levels,
    poses: table,
    shade: /* wgsl */ `${sceneWgsl}
@group(0) @binding(8) var foxImage: texture_2d<f32>;
@group(0) @binding(9) var foxSampler: sampler;
fn sint3dSwarmShade(surface: Sint3dSurface, instance: u32, seed: u32) -> vec3f {
  return lit(sint3dToLinear(textureSample(foxImage, foxSampler, surface.uv).rgb), surface.normal, surface.position);
}
`,
    bindings: { foxImage: image.view, foxSampler: gpu.sampler({ label: 'fox sampler', address: 'repeat' }) },
  });
  console.log(JSON.stringify({ bakeMs: +bakeMs.toFixed(1), clips: table.clips.map((clip) => `${clip.name}:${clip.frames}`), joints: table.joints, tableKB: Math.round(table.rows.byteLength / 1024), vertices: levels[0]!.positions.length / 3 }));
} else {
  const { skeleton, clips } = figureSkeleton();
  table = sint3d.bakePoses(skeleton, clips, 60);
  const LEVELS = Number(query.get('levels') ?? 4);
  levels = [figureMesh(0), figureMesh(1), figureMesh(2), figureMesh(3)].slice(0, LEVELS);
  people = await swarm(gpu, {
    label: 'people',
    view: camera,
    count: COUNT,
    levels,
    poses: table,
    pixels: [140, 36, 14].slice(0, LEVELS - 1),
    shade: /* wgsl */ `${sceneWgsl}${mannequinWgsl}
fn sint3dSwarmShade(surface: Sint3dSurface, instance: u32, seed: u32) -> vec3f {
  let face = normalize(cross(dpdx(surface.position), dpdy(surface.position)));
  let normal = select(-face, face, dot(face, view.eye - surface.position) > 0.0);
  return lit(mannequin(surface.color, seed), normal, surface.position);
}
`,
  });
}

const agentWgsl = /* wgsl */ `
struct Agent {
  position: vec2f,
  heading: f32,
  speed: f32,
  phase: f32,
  fear: f32,
  seed: u32,
  size: f32,
}
struct World {
  beacon: vec2f,
  time: f32,
  dt: f32,
  count: u32,
  field: f32,
  still: u32,
  unit: f32,
}
`;
const agents = gpu.buffer({ label: 'agents', wgsl: agentWgsl, struct: 'Agent', usage: 'storage', count: COUNT });
const world = gpu.buffer({ label: 'world', wgsl: agentWgsl, struct: 'World', usage: 'uniform' });
{
  let state = 0x9e3779b9;
  const random = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  agents.fill((index) => {
    const [angle, far] = [random() * Math.PI * 2, Math.sqrt(random()) * FIELD];
    return { position: [Math.cos(angle) * far, Math.sin(angle) * far], heading: random() * Math.PI * 2, speed: 0, phase: random(), fear: 0, seed: index * 2654435761 + 12345, size: 0.9 + 0.2 * random() };
  });
}

const think = await gpu.computeKernel({
  label: 'think',
  code: /* wgsl */ `
${sint3d.skinWgsl}
${swarmWgsl}
${agentWgsl}
@group(0) @binding(0) var<uniform> world: World;
@group(0) @binding(1) var<storage, read_write> agents: array<Agent>;
@group(0) @binding(2) var<storage, read_write> instances: array<Sint3dSwarmInstance>;
@group(0) @binding(3) var<storage, read> clips: array<Sint3dClip>;

const IDLE = 0u; const WALK = 1u; const RUN = 2u; const CHEER = ${table.clips.length > 3 ? 3 : 0}u;
const WALK_SPEED = 1.4;
const RUN_SPEED = 4.2;
const TAU = 6.2831853;

fn hash(value: u32) -> u32 {
  var state = value * 747796405u + 2891336453u;
  state = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (state >> 22u) ^ state;
}
fn unit(value: u32) -> f32 { return f32(hash(value) >> 8u) / 16777216.0; }
fn turnTo(now: f32, goal: f32) -> f32 { return (fract((goal - now) / TAU + 0.5) - 0.5) * TAU; }
fn frameOf(clip: Sint3dClip, turn: f32) -> u32 { return clip.first + u32(fract(turn) * f32(clip.frames - 1u) + 0.5); }

@compute @workgroup_size(256)
fn think(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= world.count) { return; }
  var a = agents[i];
  let dt = world.dt;
  let t = world.time;
  let r = vec4f(unit(a.seed), unit(a.seed + 1u), unit(a.seed + 2u), unit(a.seed + 3u));

  let away = a.position - world.beacon;
  let gap = length(away);
  if (gap < 10.0 && world.still == 0u) { a.fear = 1.0; }
  a.fear = max(a.fear - dt * 0.09, 0.0);
  let strolling = sin(t * (0.11 + 0.17 * r.x) + r.y * TAU) > -0.25;
  var want = select(0.0, WALK_SPEED * (0.85 + 0.3 * r.z), strolling);
  var turning = (sin(t * (0.23 + 0.31 * r.z) + r.w * TAU) + sin(t * (0.57 + 0.43 * r.x) + r.y * 40.0)) * 0.35;
  if (a.fear > 0.0) {
    want = mix(want, RUN_SPEED * (0.85 + 0.3 * r.w), smoothstep(0.0, 0.5, a.fear));
    if (gap < 30.0) { turning = clamp(turnTo(a.heading, atan2(away.x, away.y)) * 4.0, -5.0, 5.0); }
  }
  let far = length(a.position);
  if (far > world.field) { turning = clamp(turnTo(a.heading, atan2(-a.position.x, -a.position.y)) * 2.0, -2.0, 2.0); }
  if (world.still != 0u) { want = 0.0; turning = 0.0; }

  a.speed += (want - a.speed) * (1.0 - exp(-dt * 2.5));
  a.heading += turning * dt * smoothstep(0.0, 0.3, a.speed);
  a.position += vec2f(sin(a.heading), cos(a.heading)) * a.speed * dt;
  let running = clamp((a.speed - WALK_SPEED) / (RUN_SPEED - WALK_SPEED), 0.0, 1.0);
  let stride = mix(WALK_SPEED * clips[WALK].duration, RUN_SPEED * clips[RUN].duration, running);
  a.phase = fract(a.phase + a.speed * dt / stride);
  agents[i] = a;

  var row: Sint3dSwarmInstance;
  row.position = vec3f(a.position.x, 0.0, a.position.y);
  row.scale = a.size * world.unit;
  row.rotation = sint3dYaw(a.heading);
  row.seed = a.seed;
  if (a.speed < WALK_SPEED) {
    let rest = select(IDLE, CHEER, r.w > 0.9);
    row.pose = frameOf(clips[rest], t / clips[rest].duration + r.x);
    row.next = frameOf(clips[WALK], a.phase);
    row.blend = smoothstep(0.05, 0.9, a.speed / WALK_SPEED);
  } else {
    row.pose = frameOf(clips[WALK], a.phase);
    row.next = frameOf(clips[RUN], a.phase);
    row.blend = running;
  }
  instances[i] = row;
}
`,
  bindings: { world, agents, instances: people.instances, clips: people.clipBuffer! },
});

const ground = await gpu.drawKernel({
  label: 'ground',
  code: /* wgsl */ `
${sint3d.viewWgsl}
${sint3d.colorWgsl}
@group(0) @binding(0) var<uniform> view: Sint3dView;
${sceneWgsl}
struct Corner { @builtin(position) position: vec4f, @location(0) world: vec3f }
@vertex fn vertex(@builtin(vertex_index) index: u32) -> Corner {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u)) * 2.0 - 1.0;
  let world = vec3f(corner.x, 0.0, corner.y) * 1500.0;
  return Corner(view.viewProj * vec4f(world, 1.0), world);
}
@fragment fn fragment(corner: Corner) -> @location(0) vec4f {
  let cell = corner.world.xz / 5.0;
  let line = abs(fract(cell - 0.5) - 0.5) / fwidth(cell);
  let grid = 1.0 - clamp(min(line.x, line.y), 0.0, 1.0);
  let color = mix(vec3f(0.03), vec3f(0.065), grid * exp(-distance(corner.world, view.eye) * 0.02));
  return vec4f(lit(color, vec3f(0.0, 1.0, 0.0), corner.world), 1.0);
}
`,
  bindings: { view: camera },
  topology: 'triangle-strip',
  depth: 'test-write',
});
const RIM = 12;
const disc = {
  positions: [0, 0.012, 0, ...Array.from({ length: RIM }, (_unused, k) => [Math.sin((k / RIM) * Math.PI * 2) * 0.45, 0.012, Math.cos((k / RIM) * Math.PI * 2) * 0.45]).flat()].map((value) => value / unit),
  normals: Array.from({ length: RIM + 1 }, () => [0, 1, 0]).flat(),
  colors: Uint32Array.from({ length: RIM + 1 }, (_unused, k) => (k === 0 ? 0x80000000 : 0)),
  indices: Array.from({ length: RIM }, (_unused, k) => [0, 1 + k, 1 + ((k + 1) % RIM)]).flat(),
};
const blobs = await swarm(gpu, { label: 'blobs', view: camera, count: COUNT, levels: [disc], instances: people.instances, blend: 'premultiplied', hide: 14, radius: 0.45 / unit, center: [0, 0, 0] });
const pole = await sint3d.mesh(gpu, { label: 'pole', geometry: sint3d.box(gpu, { label: 'pole box', size: [0.5, 9, 0.5] }), view: camera });

const beaconAt = (time: number): [number, number] => [Math.sin(time * 0.21) * 8, Math.cos(time * 0.16) * 9 - 4];
const step = (time: number, dt: number, beacon = beaconAt(time)): void => {
  world.write(0, { beacon, time, dt, count: COUNT, field: FIELD, still: query.get('still') === '1' ? 1 : 0, unit });
};
for (let k = 0; k < WARM; k++) {
  step(k / 60, 1 / 60);
  gpu.submit((frame) => frame.compute(think, Math.ceil(COUNT / 256)));
}

const skip = new Set((query.get('skip') ?? '').split(','));
let held: { at: [number, number]; until: number } | undefined;
let clock = WARM / 60;
const beacon = beaconAt(clock);
const offset: [number, number] = [0, 0];
const view = orbit(document.querySelector('canvas')!, {
  eye: [...start.eye],
  target: [...start.target],
  fovY: 0.75,
  pitch: [0.06, 1.5],
  onClick: (ray) => {
    const p = hitPlane(ray, 0);
    if (!p) return;
    const far = Math.hypot(p[0], p[2]), limit = FIELD * 0.9;
    held = { at: far > limit ? [(p[0] * limit) / far, (p[2] * limit) / far] : [p[0], p[2]], until: clock + 8 };
  },
});

let frames = 0;
let aspect = 0;
gpu.frame((frame) => {
  const time = WARM / 60 + frame.time;
  clock = time;
  if (held && time > held.until) held = undefined;
  const route = beaconAt(time);
  if (held) {
    const k = Math.min(1, frame.dt * 2.5);
    offset[0] += (held.at[0] - route[0] - offset[0]) * k;
    offset[1] += (held.at[1] - route[1] - offset[1]) * k;
  } else {
    const k = Math.exp(-frame.dt * 1.2);
    offset[0] *= k;
    offset[1] *= k;
  }
  beacon[0] = route[0] + offset[0];
  beacon[1] = route[1] + offset[1];
  step(time, Math.min(frame.dt, 1 / 30), beacon);
  if (frame.width / frame.height !== aspect) {
    aspect = frame.width / frame.height;
    view.fovY = fitFovY(0.75, aspect);
  }
  camera.set(0, { eye: view.update(frame.dt), target: view.target, fovY: view.fovY });
  const [x, z] = beacon;
  pole.instances.write(0, { model: sint3d.mat4.translation([x, 4.5, z]), color: [1, 0.38, 0.1, 1] });
  if (!skip.has('think')) frame.compute(think, Math.ceil(COUNT / 256));
  if (!skip.has('cull') || frames < 2) people.update(frame);
  if (!skip.has('blobs')) blobs.update(frame);
  const pass = frame.pass({ label: 'main', clear: [0.055, 0.055, 0.063, 1], depth: 'clear' });
  pass.draw(ground, 4);
  if (!skip.has('blobs')) blobs.draw(pass);
  if (!skip.has('people')) people.draw(pass);
  pole.draw(pass);
  pass.end();
  if (++frames === 20) {
    void people.drawn().then((drawn) => {
      const triangles = drawn.reduce((sum, count, level) => sum + count * (levels[level]!.indices.length / 3), 0);
      console.log(JSON.stringify({ people: COUNT, drawn, triangles, levelTriangles: levels.map((level) => level.indices.length / 3), levelVertices: levels.map((level) => level.positions.length / 3), poses: table.rows.length / 12 / table.joints }));
    });
  }
});
