// Ragdolls. Three hundred figures fall into a ring and pile up, and a pole shoves through the pile. Poses are solved every frame, sixteen points per body, four bodies per workgroup. Move the pointer to push, click to blast.
// Solver approach after Luis Bizarro’s SF (webgpu.toys/sf); the WGSL and TypeScript are written from scratch.
// Example code for sint3d, MIT licence. https://sint3d.com/examples/ragdolls/
import * as sint3d from 'sint3d';
import { swarm, swarmWgsl } from 'sint3d/addons/swarm';
import { BONES, figureMesh, mannequinWgsl } from '../skin/figure.ts';

const query = new URLSearchParams(location.search);
const COUNT = Math.min(Math.max(Number(query.get('count') ?? 300), 1), 4096);
const POINTS = 16;
const WALL = 3.4 * Math.sqrt(COUNT / 300);
const SUBSTEPS = 2;
const ITERATIONS = 8;
const CELL = 0.3;
const WARM = 420;
const gpu = await sint3d.init(document.querySelector('canvas')!, { dev: true });

const REST: [number, number, number][] = [
  [0, 1.68, 0], [0, 1.49, 0], [0, 1.3, 0], [0, 0.95, 0],
  [0.225, 1.43, 0], [0.245, 1.16, 0], [0.255, 0.88, 0],
  [-0.225, 1.43, 0], [-0.245, 1.16, 0], [-0.255, 0.88, 0],
  [0.09, 0.92, 0], [0.09, 0.5, 0], [0.09, 0.07, 0],
  [-0.09, 0.92, 0], [-0.09, 0.5, 0], [-0.09, 0.07, 0],
];
const RADIUS = [0.115, 0.07, 0.14, 0.13, 0.075, 0.055, 0.05, 0.075, 0.055, 0.05, 0.095, 0.07, 0.06, 0.095, 0.07, 0.06];
const LINKS: [number, number, number][] = [
  [0, 1, 0.9], [1, 2, 0.9], [2, 3, 0.9], [2, 4, 0.9], [4, 5, 0.9], [5, 6, 0.9], [2, 7, 0.9], [7, 8, 0.9], [8, 9, 0.9],
  [3, 10, 0.9], [10, 11, 0.9], [11, 12, 0.9], [3, 13, 0.9], [13, 14, 0.9], [14, 15, 0.9],
  [4, 7, 0.5], [10, 13, 0.5], [4, 10, 0.5], [7, 13, 0.5], [4, 13, 0.5], [7, 10, 0.5], [1, 4, 0.5], [1, 7, 0.5], [2, 10, 0.5], [2, 13, 0.5], [1, 3, 0.5],
  [0, 2, 0.08], [0, 4, 0.06], [0, 7, 0.06], [4, 6, 0.05], [7, 9, 0.05], [10, 12, 0.05], [13, 15, 0.05], [5, 3, 0.04], [8, 3, 0.04], [11, 2, 0.04], [14, 2, 0.04],
];
const span = (a: number, b: number): number => Math.hypot(REST[a]![0] - REST[b]![0], REST[a]![1] - REST[b]![1], REST[a]![2] - REST[b]![2]);
const f = (value: number): string => value.toFixed(5);

const shared = /* wgsl */ `
struct Point {
  position: vec3f,
  radius: f32,
}
struct World {
  pusher: vec3f,
  pusherRadius: f32,
  pusherVelocity: vec3f,
  dt: f32,
  blast: vec3f,
  blastPower: f32,
  count: u32,
  wall: f32,
}
const POINTS = ${POINTS}u;
const REST = array<vec3f, ${POINTS}>(${REST.map((p) => `vec3f(${p.map(f).join(', ')})`).join(', ')});
const RADIUS = array<f32, ${POINTS}>(${RADIUS.map(f).join(', ')});
const CELL = ${f(CELL)};
fn cellKey(cell: vec3i) -> u32 {
  return (bitcast<u32>(cell.x * 73856093) ^ bitcast<u32>(cell.y * 19349663) ^ bitcast<u32>(cell.z * 83492791)) & 0xffffu;
}
`;

const simWgsl = /* wgsl */ `
${shared}
${sint3d.sortWgsl}
${sint3d.sortCountWgsl}
@group(0) @binding(0) var<uniform> world: World;
@group(0) @binding(1) var<storage, read> current: array<Point>;
@group(0) @binding(2) var<storage, read_write> next: array<Point>;
@group(0) @binding(3) var<storage, read_write> previous: array<Point>;
@group(0) @binding(4) var<storage, read_write> keys: array<Sint3dSortKey>;
@group(0) @binding(5) var<storage, read_write> counts: array<Sint3dSortCount>;
@group(0) @binding(6) var<storage, read> sorted: array<Sint3dSortKey>;
@group(0) @binding(7) var<storage, read> order: array<Sint3dSortIndex>;

const LINKS = ${LINKS.length}u;
const PAIRS = array<vec2u, ${LINKS.length}>(${LINKS.map(([a, b]) => `vec2u(${a}u, ${b}u)`).join(', ')});
const SPANS = array<f32, ${LINKS.length}>(${LINKS.map(([a, b]) => f(span(a, b))).join(', ')});
const STIFF = array<f32, ${LINKS.length}>(${LINKS.map(([, , stiff]) => f(stiff)).join(', ')});
const ITERATIONS = ${ITERATIONS}u;
const GRAVITY = 9.8;
const DRAG = 0.6;
const LIMIT = 9.0;
const GRIP = 0.5;

@compute @workgroup_size(256)
fn key(@builtin(global_invocation_id) id: vec3u) {
  var k = 4294967295u;
  if (id.x < arrayLength(&keys)) {
    if (id.x < world.count * POINTS) { k = cellKey(vec3i(floor(current[id.x].position / CELL))); }
    keys[id.x].key = k;
  }
  sint3dSortCount(k);
  workgroupBarrier();
  sint3dSortCounted(id.x);
}

fn firstAt(wanted: u32) -> u32 {
  var low = 0u;
  var high = world.count * POINTS;
  while (low < high) {
    let mid = (low + high) / 2u;
    if (sorted[order[mid].index].key < wanted) { low = mid + 1u; } else { high = mid; }
  }
  return low;
}

var<workgroup> pose: array<vec3f, 64>;

fn hinge(base: u32, a: u32, m: u32, b: u32, side: vec3f) {
  let off = dot(pose[base + m] - (pose[base + a] + pose[base + b]) * 0.5, side);
  if (off < 0.0) {
    pose[base + m] -= side * off * 0.7;
    pose[base + a] += side * off * 0.15;
    pose[base + b] += side * off * 0.15;
  }
}

@compute @workgroup_size(64)
fn solve(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  let total = world.count * POINTS;
  let live = id.x < total;
  let index = min(id.x, total - 1u);
  let body = index / POINTS;
  let joint = index % POINTS;
  let base = (lane / POINTS) * POINTS;
  let radius = RADIUS[joint];
  let dt = world.dt;
  let now = current[index].position;

  var velocity = (now - previous[index].position) * exp(-DRAG * dt);
  if (world.blastPower > 0.0) {
    let off = current[body * POINTS + 3u].position - world.blast;
    velocity += normalize(off + vec3f(0.0, 1.6, 0.0)) * world.blastPower * exp(-dot(off, off) / 5.0) * dt;
  }
  let speed = length(velocity);
  if (speed > LIMIT * dt) { velocity *= LIMIT * dt / speed; }
  var moved = now + velocity + vec3f(0.0, -GRAVITY, 0.0) * dt * dt;

  let cell = vec3i(floor(moved / CELL));
  var push = vec3f(0.0);
  for (var z = -1; z <= 1; z++) {
    for (var y = -1; y <= 1; y++) {
      for (var x = -1; x <= 1; x++) {
        let wanted = cellKey(cell + vec3i(x, y, z));
        for (var at = firstAt(wanted); at < total; at++) {
          let other = order[at].index;
          if (sorted[other].key != wanted) { break; }
          if (other / POINTS == body) { continue; }
          let them = current[other];
          let off = moved - them.position;
          let reach = radius + them.radius;
          let gap = dot(off, off);
          if (gap < reach * reach && gap > 1e-10) {
            let far = sqrt(gap);
            push += off / far * (reach - far) * 0.5;
          }
        }
      }
    }
  }
  let amount = length(push);
  if (amount > radius) { push *= radius / amount; }
  pose[lane] = moved + push;
  workgroupBarrier();

  if (live && joint == 0u) {
    for (var round = 0u; round < ITERATIONS; round++) {
      for (var k = 0u; k < LINKS; k++) {
        let a = base + PAIRS[k].x;
        let b = base + PAIRS[k].y;
        let off = pose[b] - pose[a];
        let far = max(length(off), 1e-6);
        let fix = off * ((far - SPANS[k]) / far * 0.5 * STIFF[k]);
        pose[a] += fix;
        pose[b] -= fix;
      }
      let across = pose[base + 10u] - pose[base + 13u] + pose[base + 4u] - pose[base + 7u];
      let front = normalize(cross(across, pose[base + 1u] - pose[base + 3u]) + vec3f(0.0, 0.0, 1e-6));
      hinge(base, 10u, 11u, 12u, front);
      hinge(base, 13u, 14u, 15u, front);
      hinge(base, 4u, 5u, 6u, -front);
      hinge(base, 7u, 8u, 9u, -front);
      let spine = normalize(pose[base + 1u] - pose[base + 2u] + vec3f(0.0, 1e-6, 0.0));
      let neck = pose[base] - pose[base + 1u];
      let lean = dot(normalize(neck + vec3f(0.0, 1e-6, 0.0)), spine);
      if (lean < 0.3) { pose[base] = pose[base + 1u] + normalize(normalize(neck + vec3f(0.0, 1e-6, 0.0)) + spine * (0.3 - lean) * 1.5) * length(neck); }
    }
  }
  workgroupBarrier();

  var p = pose[lane];
  let aside = p.xz - world.pusher.xz;
  let near = length(aside);
  let reach = world.pusherRadius + radius;
  if (near < reach && p.y < 2.6) {
    let away = select(vec2f(1.0, 0.0), aside / near, near > 1e-5);
    p = vec3f(p.x + away.x * (reach - near), p.y, p.z + away.y * (reach - near));
    p += world.pusherVelocity * dt * 0.6 * (1.0 - near / reach);
  }
  let centre = length(p.xz);
  if (centre > world.wall - radius) {
    let inward = (world.wall - radius) / centre;
    p = vec3f(p.x * inward, p.y, p.z * inward);
  }
  var travel = p - now;
  if (p.y < radius) {
    p.y = radius;
    travel = p - now;
    travel = vec3f(travel.x * (1.0 - GRIP), max(travel.y, 0.0), travel.z * (1.0 - GRIP));
  }
  if (live) {
    next[index] = Point(p, radius);
    previous[index] = Point(p - travel, 0.0);
  }
}
`;

const BONE_AT = BONES.map((bone) => `vec3f(${bone.at.map(f).join(', ')})`);
const poseWgsl = /* wgsl */ `
${shared}
${sint3d.skinWgsl}
${swarmWgsl}
@group(0) @binding(0) var<uniform> world: World;
@group(0) @binding(1) var<storage, read> current: array<Point>;
@group(0) @binding(2) var<storage, read_write> joints: array<Sint3dJoint>;
@group(0) @binding(3) var<storage, read_write> instances: array<Sint3dSwarmInstance>;

const BONE_COUNT = ${BONES.length}u;
const BONE_AT = array<vec3f, ${BONES.length}>(${BONE_AT.join(', ')});

fn facing(side: vec3f, up: vec3f) -> mat3x3f {
  let x = normalize(side + vec3f(1e-6, 0.0, 0.0));
  let z = normalize(cross(x, up) + vec3f(0.0, 0.0, 1e-6));
  return mat3x3f(x, cross(z, x), z);
}
fn between(a: vec3f, b: vec3f) -> mat3x3f {
  let axis = cross(a, b);
  let c = dot(a, b);
  if (c < -0.9999) {
    var side = cross(a, vec3f(1.0, 0.0, 0.0));
    if (dot(side, side) < 1e-4) { side = cross(a, vec3f(0.0, 1.0, 0.0)); }
    side = normalize(side);
    return mat3x3f(side * side.x * 2.0, side * side.y * 2.0, side * side.z * 2.0) - mat3x3f(1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0);
  }
  let skew = mat3x3f(0.0, axis.z, -axis.y, -axis.z, 0.0, axis.x, axis.y, -axis.x, 0.0);
  return mat3x3f(1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0) + skew + skew * skew * (1.0 / (1.0 + c));
}

var<private> live: array<vec3f, ${POINTS}>;
var<private> origin: vec3f;
var<private> first: u32;

fn put(bone: u32, r: mat3x3f, restAt: vec3f, at: vec3f) {
  let t = at - origin - r * restAt;
  joints[first + bone].rows = mat3x4f(vec4f(r[0].x, r[1].x, r[2].x, t.x), vec4f(r[0].y, r[1].y, r[2].y, t.y), vec4f(r[0].z, r[1].z, r[2].z, t.z));
}
fn limb(bone: u32, parent: mat3x3f, a: u32, b: u32) -> mat3x3f {
  let rest = normalize(REST[b] - REST[a]);
  let now = normalize(live[b] - live[a] + rest * 1e-6);
  let r = between(normalize(parent * rest), now) * parent;
  put(bone, r, REST[a], live[a]);
  return r;
}

@compute @workgroup_size(64)
fn bones(@builtin(global_invocation_id) id: vec3u) {
  let body = id.x;
  if (body >= world.count) { return; }
  for (var k = 0u; k < POINTS; k++) { live[k] = current[body * POINTS + k].position; }
  origin = live[3];
  first = body * BONE_COUNT;

  let hips = facing(live[10] - live[13], live[2] - live[3]);
  let chest = facing(live[4] - live[7], live[1] - live[2]);
  let waist = facing(live[10] - live[13] + live[4] - live[7], live[1] - live[3]);
  put(0u, hips, REST[3], live[3]);
  put(1u, waist, (REST[3] + REST[2]) * 0.5, (live[3] + live[2]) * 0.5);
  put(2u, chest, REST[2], live[2]);
  let neck = limb(3u, chest, 1u, 0u);
  put(4u, neck, REST[0], live[0]);
  for (var side = 0u; side < 2u; side++) {
    let arm = limb(5u + side * 3u, chest, 4u + side * 3u, 5u + side * 3u);
    let fore = limb(6u + side * 3u, arm, 5u + side * 3u, 6u + side * 3u);
    put(7u + side * 3u, fore, REST[6u + side * 3u], live[6u + side * 3u]);
    let thigh = limb(11u + side * 3u, hips, 10u + side * 3u, 11u + side * 3u);
    let shin = limb(12u + side * 3u, thigh, 11u + side * 3u, 12u + side * 3u);
    put(13u + side * 3u, shin, REST[12u + side * 3u], live[12u + side * 3u]);
  }

  var row: Sint3dSwarmInstance;
  row.position = origin;
  row.scale = 1.0;
  row.rotation = vec4f(0.0, 0.0, 0.0, 1.0);
  row.pose = body;
  row.next = body;
  row.blend = 0.0;
  row.seed = body * 2654435761u + 977u;
  instances[body] = row;
}
`;

const total = COUNT * POINTS;
const points = [0, 1].map((k) => gpu.buffer({ label: `points ${k}`, wgsl: shared, struct: 'Point', usage: 'storage', count: total }));
const previous = gpu.buffer({ label: 'previous', wgsl: shared, struct: 'Point', usage: 'storage', count: total });
{
  let state = 0x1234abcd;
  const random = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const perLayer = Math.max(1, Math.floor((Math.PI * (WALL - 0.9) ** 2) / 1.5));
  const packed = new Float32Array(total * 4);
  for (let body = 0; body < COUNT; body++) {
    const layer = Math.floor(body / perLayer);
    const [angle, far] = [random() * Math.PI * 2, Math.sqrt(random()) * (WALL - 0.9)];
    const centre = [Math.cos(angle) * far, 2.2 + layer * 1.6 + random() * 0.6, Math.sin(angle) * far];
    const [tilt, turn] = [random() * Math.PI * 2, random() * Math.PI * 2];
    const [ct, st, cy, sy] = [Math.cos(tilt), Math.sin(tilt), Math.cos(turn), Math.sin(turn)];
    REST.forEach((rest, k) => {
      const [x, y, z] = [rest[0], rest[1] - 0.95, rest[2]];
      const [y1, z1] = [y * ct - z * st, y * st + z * ct];
      packed.set([centre[0]! + x * cy + z1 * sy, centre[1]! + y1, centre[2]! - x * sy + z1 * cy, RADIUS[k]!], (body * POINTS + k) * 4);
    });
  }
  for (const buffer of [...points, previous]) buffer.upload(packed);
}

const world = gpu.buffer({ label: 'world', wgsl: shared, struct: 'World', usage: 'uniform' });
const sorter = await sint3d.sort(gpu, { label: 'grid', count: total, bits: 16 });
const key = await gpu.computeKernel({ label: 'key', code: simWgsl, entry: 'key', bindings: { world, current: points[0]!, keys: sorter.keys, counts: sorter.counts } });
const solvers = await Promise.all(
  [0, 1].map((k) =>
    gpu.computeKernel({ label: `solve ${k}`, code: simWgsl, entry: 'solve', bindings: { world, current: points[k]!, next: points[1 - k]!, previous, sorted: sorter.keys, order: sorter.order } }),
  ),
);

const views: Record<string, { eye: [number, number, number]; target: [number, number, number] }> = {
  wide: { eye: [0, 4.6 * Math.sqrt(COUNT / 300), 9.5 * Math.sqrt(COUNT / 300)], target: [0, 0.7, 0] },
  top: { eye: [0, 13 * Math.sqrt(COUNT / 300), 0.5], target: [0, 0, 0] },
  near: { eye: [1.2, 1.6, 4.4], target: [0, 0.7, 0] },
};
const view = views[query.get('view') ?? 'wide']!;
const FOV = 0.7;
const camera = sint3d.camera(gpu, { label: 'camera', fovY: FOV, near: 0.2, far: 300, ...view });

const sceneWgsl = /* wgsl */ `
const SUN = vec3f(0.42, 0.78, 0.46);
fn lit(color: vec3f, normal: vec3f, position: vec3f) -> vec3f {
  let sun = max(dot(normal, SUN), 0.0);
  let sky = mix(vec3f(0.14, 0.14, 0.15), vec3f(0.4, 0.4, 0.42), normal.y * 0.5 + 0.5);
  let buried = mix(0.5, 1.0, smoothstep(0.0, 0.9, position.y));
  return sint3dToDisplay(sint3dTonemapNeutral(color * (sky + vec3f(1.42, 1.38, 1.3) * sun) * buried));
}
`;

const poses = gpu.buffer({ label: 'poses', wgsl: sint3d.skinWgsl, struct: 'Sint3dJoint', usage: 'storage', count: COUNT * BONES.length });
const people = await swarm(gpu, {
  label: 'people',
  view: camera,
  count: COUNT,
  levels: [figureMesh(0), figureMesh(1), figureMesh(2)],
  poses,
  joints: BONES.length,
  pixels: [150, 50],
  center: [0, 0, 0],
  radius: 1.25,
  shade: /* wgsl */ `${sceneWgsl}${mannequinWgsl}
fn sint3dSwarmShade(surface: Sint3dSurface, instance: u32, seed: u32) -> vec3f {
  let face = normalize(cross(dpdx(surface.position), dpdy(surface.position)));
  let normal = select(-face, face, dot(face, view.eye - surface.position) > 0.0);
  return lit(mannequin(surface.color, seed), normal, surface.position);
}
`,
});
const bones = await gpu.computeKernel({ label: 'bones', code: poseWgsl, bindings: { world, current: points[0]!, joints: poses, instances: people.instances } });

const ground = await gpu.drawKernel({
  label: 'ground',
  code: /* wgsl */ `
${sint3d.viewWgsl}
${sint3d.colorWgsl}
${shared}
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var<uniform> world: World;
${sceneWgsl}
struct Corner { @builtin(position) position: vec4f, @location(0) at: vec3f }
@vertex fn vertex(@builtin(vertex_index) index: u32) -> Corner {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u)) * 2.0 - 1.0;
  let at = vec3f(corner.x, 0.0, corner.y) * 200.0;
  return Corner(view.viewProj * vec4f(at, 1.0), at);
}
@fragment fn fragment(corner: Corner) -> @location(0) vec4f {
  let cell = corner.at.xz;
  let line = abs(fract(cell - 0.5) - 0.5) / fwidth(cell);
  let grid = 1.0 - clamp(min(line.x, line.y), 0.0, 1.0);
  let ring = 1.0 - clamp(abs(length(corner.at.xz) - world.wall) / fwidth(length(corner.at.xz)) - 1.0, 0.0, 1.0);
  let far = distance(corner.at, view.eye);
  var color = mix(vec3f(0.016), vec3f(0.04), grid * exp(-far * 0.03));
  color = mix(color, vec3f(0.75, 0.1, 0.012), ring);
  let display = sint3dToDisplay(sint3dTonemapNeutral(color * (vec3f(0.4) + vec3f(1.36) * SUN.y)));
  return vec4f(mix(display, vec3f(0.055, 0.055, 0.063), smoothstep(10.0, 40.0, far)), 1.0);
}
`,
  bindings: { view: camera, world },
  topology: 'triangle-strip',
  depth: 'test-write',
});
const blobs = await gpu.drawKernel({
  label: 'blobs',
  code: /* wgsl */ `
${sint3d.viewWgsl}
${shared}
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var<storage, read> current: array<Point>;
struct Corner { @builtin(position) position: vec4f, @location(0) at: vec2f, @location(1) strength: f32 }
@vertex fn vertex(@builtin(vertex_index) index: u32, @builtin(instance_index) instance: u32) -> Corner {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u)) * 2.0 - 1.0;
  let point = current[instance];
  let lift = max(point.position.y - point.radius, 0.0);
  let size = point.radius * (1.6 + lift * 1.2);
  let at = vec3f(point.position.x + corner.x * size - lift * 0.3, 0.01, point.position.z + corner.y * size - lift * 0.33);
  return Corner(view.viewProj * vec4f(at, 1.0), corner, 0.42 * (1.0 - smoothstep(0.0, 1.4, lift)));
}
@fragment fn fragment(corner: Corner) -> @location(0) vec4f {
  return vec4f(0.0, 0.0, 0.0, corner.strength * smoothstep(1.0, 0.2, length(corner.at)));
}
`,
  bindings: { view: camera, current: points[0]! },
  topology: 'triangle-strip',
  depth: 'test',
  blend: 'premultiplied',
});

const PUSHER = 0.42;
const SIDES = 24;
const ring = Array.from({ length: SIDES }, (_unused, k) => [Math.cos((k / SIDES) * Math.PI * 2), Math.sin((k / SIDES) * Math.PI * 2)] as const);
const pole = await sint3d.mesh(gpu, {
  label: 'pole',
  view: camera,
  geometry: sint3d.geometry(gpu, {
    label: 'pole shape',
    positions: [...ring.flatMap(([x, z]) => [x * PUSHER * 0.92, 0, z * PUSHER * 0.92]), ...ring.flatMap(([x, z]) => [x * PUSHER * 0.92, 2.6, z * PUSHER * 0.92]), 0, 2.6, 0],
    normals: [...ring.flatMap(([x, z]) => [x, 0, z]), ...ring.flatMap(([x, z]) => [x, 0, z]), 0, 1, 0],
    indices: ring.flatMap((_unused, k) => {
      const n = (k + 1) % SIDES;
      return [k, SIDES + k, n, n, SIDES + k, SIDES + n, SIDES * 2, SIDES + n, SIDES + k];
    }),
  }),
});

const still = query.get('still') === '1';
let pointer: [number, number] | undefined;
let clicked = false;
const forward = [view.target[0] - view.eye[0], view.target[1] - view.eye[1], view.target[2] - view.eye[2]];
window.addEventListener('pointermove', (event) => {
  const box = (gpu.canvas as HTMLCanvasElement).getBoundingClientRect();
  const half = Math.tan(FOV / 2);
  const [nx, ny] = [((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2];
  const length = Math.hypot(forward[0]!, forward[1]!, forward[2]!);
  const fw = forward.map((value) => value / length);
  const right = [-fw[2]!, 0, fw[0]!].map((value) => value / Math.hypot(fw[0]!, fw[2]!));
  const up = [right[1]! * fw[2]! - right[2]! * fw[1]!, right[2]! * fw[0]! - right[0]! * fw[2]!, right[0]! * fw[1]! - right[1]! * fw[0]!];
  const ray = fw.map((value, axis) => value + right[axis]! * nx * half * (box.width / box.height) + up[axis]! * ny * half);
  if (ray[1]! < -1e-3) {
    const far = -view.eye[1] / ray[1]!;
    pointer = [view.eye[0] + ray[0]! * far, view.eye[2] + ray[2]! * far];
  }
});
window.addEventListener('pointerdown', () => (clicked = true));
const routeAt = (time: number): [number, number] => [Math.cos(time * 0.45) * WALL * 0.5, Math.sin(time * 0.7) * WALL * 0.5];

let last: [number, number] = routeAt(0);
const step = (frame: sint3d.Frame, time: number, dt: number, moving: boolean): void => {
  const at = !moving ? ([WALL * 3, 0] as [number, number]) : (pointer ?? routeAt(time));
  const boom = moving && (clicked || (pointer === undefined && Math.floor((time + 2) / 6) !== Math.floor((time + 2 - dt) / 6)));
  clicked = false;
  world.write(0, {
    pusher: [at[0], 0, at[1]],
    pusherRadius: PUSHER,
    pusherVelocity: dt > 0 && moving ? [(at[0] - last[0]) / dt, 0, (at[1] - last[1]) / dt] : [0, 0, 0],
    dt: dt / SUBSTEPS,
    blast: [at[0], 0.2, at[1]],
    blastPower: boom ? 6 : 0,
    count: COUNT,
    wall: WALL,
  });
  last = at;
  pole.instances.write(0, { model: sint3d.mat4.translation([at[0], 0, at[1]]), color: [1, 0.38, 0.1, 1] });
  frame.compute(key, sorter.blocks);
  sorter.run(frame, true);
  for (let k = 0; k < SUBSTEPS; k++) frame.compute(solvers[k % 2]!, Math.ceil(total / 64));
  frame.compute(bones, Math.ceil(COUNT / 64));
};
for (let k = 0; k < WARM; k++) gpu.submit((frame) => step(frame, 0, 1 / 60, false));

gpu.frame((frame) => {
  step(frame, frame.time, Math.min(frame.dt, 1 / 30), !still);
  people.update(frame);
  const pass = frame.pass({ label: 'main', clear: [0.055, 0.055, 0.063, 1], depth: 'clear' });
  pass.draw(ground, 4);
  pass.draw(blobs, 4, total);
  people.draw(pass);
  pole.draw(pass);
  pass.end();
});
