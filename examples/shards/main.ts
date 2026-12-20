// Embers. 65,536 particles stream from a ring of emitters through curl noise, with trails, links to their nearest neighbours and tumbling wireframe shapes; depth of field, scattered-line motion blur and bloom finish it. Click for the next scene (or keys 1 to 5); the pointer stirs, and dragging pulls the particles into a whirl.
// Example code for sint3d, MIT licence. https://sint3d.com/examples/shards/
import * as sint3d from 'sint3d';

const PARTICLES = 1 << 16;
const GRAINS = 1 << 16;
const EMITTERS = 48;
const CELL_BITS = 16;
const GLYPH_STRIDE = 8;
const GLYPH_VERTICES = 48;
const GROUP = 256;

const DISTANCE = 3.45;
const FOV_Y = (42 * Math.PI) / 180;
const PREWARM_SECONDS = 2.5;
const STEP_LIMIT = 1 / 30;

const DUST = 0;
const EMBER = 1;
const GLASS = 2;

type Rgb = [number, number, number];
function rgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

interface Preset {
  name: string;
  formation: number;
  style: number;
  primary: Rgb;
  secondary: Rgb;
  accent: Rgb;
  deep: Rgb;
  background: Rgb;
}
const INK = rgb('#0b0b0c');
const PRESETS: readonly Preset[] = [
  { name: 'ring', formation: 0, style: DUST, primary: rgb('#f2f2f2'), secondary: rgb('#7d8694'), accent: rgb('#ff611a'), deep: rgb('#1d2026'), background: INK },
  { name: 'rose', formation: 1, style: DUST, primary: rgb('#ff611a'), secondary: rgb('#c5420a'), accent: rgb('#ffd9b8'), deep: rgb('#2a1206'), background: INK },
  { name: 'twins', formation: 2, style: GLASS, primary: rgb('#a8a8ad'), secondary: rgb('#5f6b7a'), accent: rgb('#ffffff'), deep: rgb('#1a1c20'), background: INK },
  { name: 'corona', formation: 3, style: EMBER, primary: rgb('#ff611a'), secondary: rgb('#a8a8ad'), accent: rgb('#ffd9b8'), deep: rgb('#5f6b7a'), background: INK },
  { name: 'square', formation: 4, style: DUST, primary: rgb('#d8d8dc'), secondary: rgb('#ff9c6e'), accent: rgb('#ff611a'), deep: rgb('#242426'), background: INK },
];

interface Lens {
  rate: number;
  defocus: number;
  farFrom: number;
  farTo: number;
  bloomRadius: number;
  bloomAmount: number;
  motionScale: number;
  motionLimit: number;
}
const LENSES: readonly Lens[] = [
  { rate: 11700, defocus: 2.5, farFrom: 0.55, farTo: 2.41, bloomRadius: 1.5, bloomAmount: 0.55, motionScale: 1.4, motionLimit: 60 },
  { rate: 9100, defocus: 3.0, farFrom: 0.41, farTo: 2.07, bloomRadius: 3.0, bloomAmount: 0.75, motionScale: 2.2, motionLimit: 120 },
  { rate: 11700, defocus: 3.5, farFrom: 0.48, farTo: 2.24, bloomRadius: 2.0, bloomAmount: 0.6, motionScale: 1.2, motionLimit: 80 },
];
const FOCUS_NEAR_FULL = DISTANCE - 0.95;
const FOCUS_NEAR_SHARP = DISTANCE - 0.54;


const shared = /* wgsl */ `
${sint3d.viewWgsl}
${sint3d.sortWgsl}
const TAU = 6.28318531;
const PARTICLES = ${PARTICLES}u;
const GRAINS = ${GRAINS}u;
const EMITTERS = ${EMITTERS}u;
const GLYPH_STRIDE = ${GLYPH_STRIDE}u;
const NONE = 0xffffffffu;

const STYLE_DUST = ${DUST}u;
const STYLE_EMBER = ${EMBER}u;
const STYLE_GLASS = ${GLASS}u;
const FLAG_GLYPH = 1u;
const FLAG_EMITTED = 2u;

const LINK_RADIUS = 0.103;
const LINK_SHARE = 0.35;
const NEAR_LIMIT = 0.05;

struct Particle { position: vec3f, life: f32, velocity: vec3f, seed: f32, previous: vec3f, flags: u32 }
struct Grain { position: vec3f, stamp: f32, velocity: vec3f, previous: vec3f }
struct Link { first: u32, second: u32 }

struct Scene {
  primary: vec3f, time: f32,
  secondary: vec3f, dt: f32,
  accent: vec3f, pixel: f32,
  deep: vec3f, style: u32,
  pointerVelocity: vec3f, formation: u32,
  pointer: vec2f, pointerOn: f32, press: f32,
  emitStart: u32, emitCount: u32, tick: u32,
}

fn pcg(x: u32) -> u32 {
  let state = x * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}
fn rand(i: u32, salt: u32) -> f32 { return f32(pcg(i ^ pcg(salt)) >> 8u) / 16777216.0; }

fn grainCycle(i: u32, t: f32) -> vec2f {
  let turns = t / mix(3.0, 8.0, rand(i, 11u)) + rand(i, 12u);
  return vec2f(floor(turns), fract(turns));
}
fn grainLooseness(i: u32) -> f32 {
  return select(0.15 * rand(i, 14u), 0.55 + 0.45 * rand(i, 14u), rand(i, 13u) < 0.12);
}
fn grainHome(i: u32, cycle: f32) -> vec3f {
  let salt = u32(i32(cycle)) * 7919u;
  let radius = pow(mix(1.31 * 1.31 * 1.31, 2.83 * 2.83 * 2.83, rand(i, salt + 15u)), 1.0 / 3.0);
  let height = rand(i, salt + 16u) * 2.0 - 1.0;
  let around = rand(i, salt + 17u) * TAU;
  let flat = sqrt(1.0 - height * height);
  return vec3f(flat * cos(around) * 1.5, height, flat * sin(around)) * radius;
}

fn linkable(p: Particle) -> bool {
  if (p.life <= 0.05 || (p.flags & FLAG_GLYPH) != 0u) { return false; }
  let emitted = (p.flags & FLAG_EMITTED) != 0u;
  if (scene.style == STYLE_GLASS) { return !emitted || p.seed < LINK_SHARE * 0.72; }
  if (scene.style == STYLE_DUST) { return p.seed < LINK_SHARE * select(1.0, 0.42, emitted); }
  return false;
}
`;


const simWgsl = /* wgsl */ `
${shared}
@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var<uniform> view: Sint3dView;
@group(0) @binding(2) var<storage, read_write> particles: array<Particle>;
@group(0) @binding(3) var<storage, read_write> grains: array<Grain>;
@group(0) @binding(4) var<storage, read_write> links: array<Link>;
@group(0) @binding(5) var<storage, read_write> keys: array<Sint3dSortKey>;
@group(0) @binding(6) var<storage, read> order: array<Sint3dSortIndex>;
@group(0) @binding(7) var<storage, read> total: Sint3dSortTotal;

const FLOW_SCALE = 1.22;
const FLOW_PUSH = 0.19;
const DRAG = 0.9;
const LIFT = 0.02;
const SPRAY = 0.207;
const LAUNCH = 0.09;
const ORBIT = 0.22;
const WANDER = 0.0345;
const TRAIL_SECONDS = 0.65;
const EMITTED_SHARE = 0.92;
const GLYPH_SHARE = 0.07;
const STIR_RADIUS = 140.0;
const SPRING = 38.0;
const BREATH = 0.138;

fn latticeDirection(cell: vec3i) -> vec3f {
  var v = vec3u(cell) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return normalize(vec3f(v) / 2147483648.0 - 1.0 + 1e-4);
}

fn simplex(p: vec3f) -> vec4f {
  let skewed = floor(p + dot(p, vec3f(1.0 / 3.0)));
  let x0 = p - skewed + dot(skewed, vec3f(1.0 / 6.0));
  let greater = step(x0.yzx, x0);
  let lesser = 1.0 - greater;
  let second = min(greater, lesser.zxy);
  let third = max(greater, lesser.zxy);
  let base = vec3i(skewed);
  var offsets = array(x0, x0 - second + 1.0 / 6.0, x0 - third + 1.0 / 3.0, x0 - 0.5);
  var lattice = array(base, base + vec3i(second), base + vec3i(third), base + 1);
  var sum = vec4f(0.0);
  for (var k = 0; k < 4; k++) {
    let x = offsets[k];
    let falloff = 0.6 - dot(x, x);
    if (falloff <= 0.0) { continue; }
    let direction = latticeDirection(lattice[k]);
    let along = dot(direction, x);
    let f2 = falloff * falloff;
    sum += vec4f(f2 * f2 * direction - 8.0 * f2 * falloff * along * x, f2 * f2 * along);
  }
  return sum * 32.0;
}

fn flowAt(position: vec3f, t: f32) -> vec3f {
  let p = position * FLOW_SCALE;
  let slide = vec3f(0.2, 0.13, -0.17) * t;
  let a = simplex(p + slide).xyz + 0.45 * simplex(p * 2.1 + slide * 1.6 + 5.9).xyz;
  let b = simplex(p * 0.9 - slide + vec3f(37.2, -11.4, 21.8)).xyz + 0.45 * simplex(p * 1.9 - slide * 1.4 + 17.3).xyz;
  return cross(a, b);
}

struct Emitter { position: vec3f, energy: f32 }

fn emitterAt(e: u32, t: f32) -> Emitter {
  let phase = rand(e, 21u) * 100.0;
  let wobble = 0.6 + 0.8 * rand(e, 22u);
  let spot = f32(e) / f32(EMITTERS) * TAU;
  let turn = ORBIT * t;
  let a = spot + turn + 0.12 * sin(0.4 * wobble * t + phase);
  let r = 1.0 + 0.08 * sin(0.31 * wobble * t + phase);
  var p = vec3f(0.0);

  switch scene.formation {
    case 1u: {
      let petal = r * (0.64 + 0.4 * cos(5.0 * a - 0.28 * t));
      p = vec3f(cos(a) * petal, sin(a) * petal, 0.32 * r * sin(5.0 * a + phase));
    }
    case 2u: {
      let side = f32(e & 1u) * 2.0 - 1.0;
      let b = f32(e / 2u) / f32(EMITTERS / 2u) * TAU + turn * 1.25 * side;
      let sway = 0.16 * t;
      p = r * vec3f(cos(sway) * 0.56 * side + cos(b) * 0.56, sin(sway) * 0.24 * side + sin(b) * 0.52, 0.16 * side + 0.21 * sin(2.0 * b + phase));
    }
    case 3u: {
      let outer = (e & 1u) == 1u;
      let b = f32(e / 2u) / f32(EMITTERS / 2u) * TAU + turn * select(1.45, -0.85, outer);
      let ring = r * select(0.52 + 0.08 * sin(6.0 * b - 0.8 * t), 1.1 + 0.06 * sin(3.0 * b + 0.45 * t), outer);
      let tilt = select(-0.44, 0.34, outer) + 0.12 * sin(0.24 * t);
      let y = sin(b) * ring;
      p = vec3f(cos(b) * ring, y * cos(tilt), y * sin(tilt) + 0.14 * r * sin(2.0 * b + phase));
    }
    case 4u: {
      let lap = fract(a / TAU) * 4.0;
      let edge = floor(lap);
      let along = lap - edge;
      let c0 = vec2f(sin(edge * TAU / 4.0), cos(edge * TAU / 4.0));
      let c1 = vec2f(sin((edge + 1.0) * TAU / 4.0), cos((edge + 1.0) * TAU / 4.0));
      let bulge = select(-1.0, 1.0, u32(edge) % 2u == 0u);
      p = r * vec3f(mix(c0, c1, along) * 1.16, 0.24 * sin(along * TAU / 2.0) * bulge + 0.1 * sin(2.0 * a + phase));
    }
    default: {
      p = r * vec3f(cos(a), sin(a), 0.3 * sin(2.0 * a + phase));
    }
  }

  p += WANDER * vec3f(
    sin(0.9 * wobble * t + phase) + 0.4 * sin(2.3 * t + 1.7 * phase),
    sin(1.1 * wobble * t + 1.3 * phase) + 0.4 * sin(2.9 * t + 0.6 * phase),
    sin(0.7 * wobble * t + 0.7 * phase) + 0.4 * sin(1.9 * t + 2.1 * phase));

  let w = spot - 0.65 * t;
  let crest = 0.5 + 0.5 * sin(2.0 * w + 0.8 * sin(w - 0.3 * t));
  return Emitter(p, 0.35 + 1.35 * crest * crest);
}

fn stir(position: vec3f) -> vec3f {
  if (scene.pointerOn <= 0.0) { return vec3f(0.0); }
  let clip = view.viewProj * vec4f(position, 1.0);
  if (clip.w <= 0.0) { return vec3f(0.0); }
  let offset = (clip.xy / clip.w - scene.pointer) * view.viewport.zw * 0.5;
  let distance = length(offset);
  let radius = STIR_RADIUS * scene.pixel;
  let reach = 1.0 - smoothstep(0.0, radius, distance);
  let radial = select(vec2f(1.0, 0.0), offset / max(distance, 1e-3), distance > 0.5);
  let right = vec3f(view.view[0].x, view.view[1].x, view.view[2].x);
  let up = vec3f(view.view[0].y, view.view[1].y, view.view[2].y);
  let outward = right * radial.x + up * radial.y;
  let around = up * radial.x - right * radial.y;
  let push = scene.pointerVelocity * reach * reach;
  let swirl = around * min(length(scene.pointerVelocity), 3.1) * 1.8 * reach * (1.0 - reach);
  let wide = 1.0 - smoothstep(0.0, radius * 2.4, distance);
  let hold = (around * 0.62 - outward * 0.9) * wide * scene.press;
  return (push + swirl + hold) * scene.pointerOn;
}

@compute @workgroup_size(${GROUP})
fn drift(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= GRAINS) { return; }
  var g = grains[i];
  let cycle = grainCycle(i, scene.time);
  let home = grainHome(i, cycle.x) * (1.0 + 0.12 * cycle.y);
  if (g.stamp != cycle.x + 1.0) {
    g.position = home;
    g.velocity = vec3f(0.0);
    g.stamp = cycle.x + 1.0;
  }
  let looseness = grainLooseness(i);
  let stiffness = SPRING * mix(1.0, 0.18, looseness);
  let flow = flowAt(g.position, scene.time + rand(i, 18u) * 3.0);
  var acceleration = (home - g.position) * stiffness - g.velocity * 1.7 * sqrt(stiffness);
  acceleration += flow * BREATH * (0.4 + 2.0 * looseness);
  acceleration += stir(g.position) * 6.0;
  g.previous = g.position;
  g.velocity += acceleration * scene.dt;
  g.position += g.velocity * scene.dt;
  grains[i] = g;
}

@compute @workgroup_size(${GROUP})
fn advance(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= PARTICLES) { return; }
  var p = particles[i];
  let t = scene.time;

  if ((i + PARTICLES - scene.emitStart) % PARTICLES < scene.emitCount) {
    let salt = scene.tick * 16u;
    let glyph = i % GLYPH_STRIDE == 0u && rand(i, salt) < GLYPH_SHARE;
    let emitted = rand(i, salt + 1u) < EMITTED_SHARE;
    let jitter = vec3f(rand(i, salt + 2u), rand(i, salt + 3u), rand(i, salt + 4u)) - 0.5;

    if (emitted) {
      var e = u32(rand(i, salt + 5u) * f32(EMITTERS)) % EMITTERS;
      if (rand(i, salt + 6u) > emitterAt(e, t).energy / 1.75) {
        e = u32(rand(i, salt + 7u) * f32(EMITTERS)) % EMITTERS;
      }
      let back = pow(rand(i, salt + 8u), 3.0);
      let head = emitterAt(e, t - back * TRAIL_SECONDS);
      let behind = emitterAt(e, t - back * TRAIL_SECONDS - 1.0 / 60.0);
      let carried = (head.position - behind.position) * 60.0;
      let outward = normalize(head.position * vec3f(1.0, 0.8, 1.0) + 1e-4);
      let scatter = normalize(jitter + 1e-4);
      let speed = SPRAY * (0.25 + 0.75 * rand(i, salt + 9u)) * (0.68 + 0.42 * max(head.energy, 0.25));
      let toEye = normalize(view.eye);
      p.position = head.position + jitter * (0.014 + 0.108 * back);
      p.velocity = outward * speed + scatter * speed * 0.6 + carried * 0.35;
      p.velocity += toEye * (rand(i, salt + 10u) * 2.0 - 1.0) * speed * select(0.35, 0.9, glyph);
    } else {
      let g = grains[u32(rand(i, salt + 5u) * f32(GRAINS)) % GRAINS];
      let outward = normalize(g.position + flowAt(g.position, t) * 0.14 + 1e-4);
      p.position = g.position + jitter * 0.01;
      p.velocity = outward * LAUNCH * (0.35 + 0.65 * rand(i, salt + 9u)) + g.velocity * 0.6;
    }

    p.previous = p.position;
    p.life = 1.0;
    p.seed = rand(i, salt + 11u);
    p.flags = select(0u, FLAG_GLYPH, glyph) | select(0u, FLAG_EMITTED, emitted);
    particles[i] = p;
    return;
  }

  if (p.life <= 0.0) { return; }

  let glyph = (p.flags & FLAG_GLYPH) != 0u;
  let emitted = (p.flags & FLAG_EMITTED) != 0u;
  let lifetime = mix(2.4, 5.0, p.seed) * select(select(1.0, 0.45, emitted), 0.8, glyph);
  p.previous = p.position;
  p.life -= scene.dt / lifetime;
  p.velocity += flowAt(p.position, t) * FLOW_PUSH * scene.dt;
  p.velocity.y += LIFT * scene.dt;
  p.velocity += stir(p.position) * 8.0 * scene.dt;
  p.velocity *= exp(-DRAG * scene.dt);
  p.position += p.velocity * scene.dt;
  particles[i] = p;
}

fn cellKey(c: vec3i) -> u32 {
  let u = vec3u(c);
  return ((u.x * 73856093u) ^ (u.y * 19349663u) ^ (u.z * 83492791u)) & ${(1 << CELL_BITS) - 1}u;
}

@compute @workgroup_size(${GROUP})
fn key(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= PARTICLES) { return; }
  let p = particles[i];
  var k = ${sint3d.SORT_SKIP}u;
  if (linkable(p)) { k = cellKey(vec3i(floor(p.position / (2.0 * LINK_RADIUS)))); }
  keys[i].key = k;
}

fn firstAt(wanted: u32) -> u32 {
  var low = 0u;
  var high = total.count;
  while (low < high) {
    let mid = (low + high) / 2u;
    if (keys[order[mid].index].key < wanted) { low = mid + 1u; } else { high = mid; }
  }
  return low;
}

@compute @workgroup_size(${GROUP})
fn link(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= PARTICLES) { return; }
  links[i] = Link(NONE, NONE);
  let p = particles[i];
  if (!linkable(p)) { return; }

  let base = vec3i(floor(p.position / (2.0 * LINK_RADIUS) - 0.5));
  var nearest = vec2u(NONE);
  var distances = vec2f(LINK_RADIUS);
  for (var corner = 0u; corner < 8u; corner++) {
    let wanted = cellKey(base + vec3i(vec3u(corner, corner >> 1u, corner >> 2u) & vec3u(1u)));
    for (var at = firstAt(wanted); at < total.count; at++) {
      let other = order[at].index;
      if (keys[other].key != wanted) { break; }
      if (other <= i || other == nearest.x || other == nearest.y) { continue; }
      let d = distance(particles[other].position, p.position);
      if (d < distances.x) {
        distances = vec2f(d, distances.x);
        nearest = vec2u(other, nearest.x);
      } else if (d < distances.y) {
        distances.y = d;
        nearest.y = other;
      }
    }
  }
  links[i] = Link(nearest.x, nearest.y);
}
`;


const drawWgsl = /* wgsl */ `
${shared}
@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var<uniform> view: Sint3dView;
@group(0) @binding(2) var<storage, read> particles: array<Particle>;
@group(0) @binding(3) var<storage, read> grains: array<Grain>;
@group(0) @binding(4) var<storage, read> links: array<Link>;

const REFERENCE_DEPTH = 2.83;
const SHUTTER = 0.035;
const STRETCH = 3.0;
const TAIL = 0.3;
const DOT_SIZE = 1.1;
const EMBER_SIZE = 3.4;
const GLYPH_SIZE = 0.0172;
const GLYPH_MAX_PIXELS = 20.0;
const GLYPH_SPIN = 1.4;
const HIDDEN = vec4f(0.0, 0.0, 2.0, 1.0);

struct Paint { @location(0) color: vec4f, @location(1) motion: vec4f }
fn paint(rgb: vec3f, alpha: f32, motion: vec3f) -> Paint {
  let a = saturate(alpha);
  return Paint(vec4f(rgb * a, a), vec4f(motion * a, a));
}

fn quadCorner(v: u32) -> vec2f {
  var corners = array(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0));
  return corners[v];
}

fn travel(now: vec4f, before: vec4f) -> vec3f {
  if (before.w <= 0.0) { return vec3f(0.0, 0.0, now.w); }
  return vec3f((now.xy / now.w - before.xy / before.w) * 0.5, now.w);
}

fn envelope(life: f32) -> f32 {
  return smoothstep(0.0, 0.35, life) * (1.0 - smoothstep(0.93, 1.0, life));
}

fn depthLight(position: vec3f) -> f32 {
  return max(1.0 + 0.35 * clamp(dot(position, normalize(view.eye)) / 1.38, -1.0, 1.0), 0.2);
}


struct SpriteVertex {
  @builtin(position) position: vec4f,
  @location(0) color: vec4f,
  @location(1) local: vec2f,
  @location(2) @interpolate(flat) shape: vec4f,
  @location(3) @interpolate(flat) motion: vec3f,
}

fn hiddenSprite() -> SpriteVertex {
  var out: SpriteVertex;
  out.position = HIDDEN;
  return out;
}

fn sprite(v: u32, position: vec3f, velocity: vec3f, previous: vec3f, radius: f32, color: vec4f, softness: f32, core: f32) -> SpriteVertex {
  let corner = quadCorner(v);
  let size = view.viewport.zw;
  let clip = view.viewProj * vec4f(position, 1.0);
  let tail = view.viewProj * vec4f(position - velocity * SHUTTER, 1.0);
  var trail = vec2f(0.0);
  if (tail.w > NEAR_LIMIT) { trail = (tail.xy / tail.w - clip.xy / clip.w) * size * 0.5; }
  let span = length(trail);
  let reach = min(span, radius * STRETCH);
  let along = select(vec2f(1.0, 0.0), trail / max(span, 1e-4), span > 1e-3);
  let across = vec2f(-along.y, along.x);
  let pad = radius + 1.0;
  let local = vec2f(select(-pad, reach + pad, corner.x > 0.0), corner.y * pad);
  let thinning = mix(1.0, 2.0 * radius / (2.0 * radius + reach), 0.35);

  var out: SpriteVertex;
  out.position = vec4f(clip.xy + (along * local.x + across * local.y) * 2.0 / size * clip.w, clip.zw);
  out.color = vec4f(color.rgb, color.a * thinning);
  out.local = local;
  out.shape = vec4f(radius, mix(softness, 1.0, 0.5 * saturate(reach / max(radius * STRETCH, 1e-4))), core, reach);
  out.motion = travel(clip, view.viewProj * vec4f(previous, 1.0));
  return out;
}

@vertex
fn dotVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> SpriteVertex {
  let p = particles[i];
  if (p.life <= 0.0 || (p.flags & FLAG_GLYPH) != 0u) { return hiddenSprite(); }
  let clip = view.viewProj * vec4f(p.position, 1.0);
  if (clip.w <= NEAR_LIMIT) { return hiddenSprite(); }

  let px = scene.pixel;
  let scale = REFERENCE_DEPTH / clip.w;
  let fade = envelope(p.life);
  let light = depthLight(p.position);
  let speed = length(p.velocity);

  if (scene.style == STYLE_EMBER) {
    let heat = saturate(speed / 0.31) * p.life;
    let radius = clamp(EMBER_SIZE * px * (0.35 + p.seed) * scale * (0.6 + heat), 0.5 * px, 7.0 * px);
    let tint = mix(mix(scene.deep, scene.primary, fade), scene.accent, heat * heat);
    return sprite(v, p.position, p.velocity, p.previous, radius, vec4f(tint * light, fade * 0.9), 0.85, heat);
  }

  let age = 1.0 - p.life;
  let fresh = smoothstep(0.74, 0.98, p.life);
  let quick = saturate(speed / 0.52) * p.life;
  let mote = p.seed > 0.945;
  let radius = clamp(
    DOT_SIZE * px * (0.45 + 0.7 * p.seed) * scale * select(1.0, 2.3 + (p.seed - 0.945) * 20.0, mote),
    0.5 * px, select(2.5, 5.4, mote) * px);
  var tint = mix(scene.primary, scene.secondary, p.seed);
  tint = mix(tint, scene.deep, 0.45 * age * age);
  tint = mix(tint, scene.accent, saturate(0.62 * fresh + 0.28 * quick + select(0.0, 0.28, mote)));
  let alpha = fade * select(0.85, 0.72, scene.style == STYLE_GLASS) * select(1.0, 0.68, mote);
  let core = select(0.55 * fresh + 0.3 * quick, 0.25 + 0.35 * fresh, mote);
  return sprite(v, p.position, p.velocity, p.previous, radius, vec4f(tint * light, alpha), select(0.45, 0.78, mote), core);
}

@vertex
fn grainVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> SpriteVertex {
  let g = grains[i];
  let clip = view.viewProj * vec4f(g.position, 1.0);
  if (clip.w <= NEAR_LIMIT) { return hiddenSprite(); }
  let seed = rand(i, 19u);
  let looseness = grainLooseness(i);
  let phase = grainCycle(i, scene.time).y;
  let visible = smoothstep(0.0, 0.25, phase) * (1.0 - smoothstep(0.75, 1.0, phase));
  let stirred = saturate(length(g.velocity) / 0.55);
  let tint = mix(mix(scene.primary, scene.secondary, seed * seed), scene.accent, 0.6 * stirred);
  let radius = clamp(DOT_SIZE * scene.pixel * (0.3 + seed) * REFERENCE_DEPTH / clip.w, 0.5 * scene.pixel, 3.0 * scene.pixel);
  let alpha = (0.45 + 0.55 * seed) * (1.0 - 0.55 * looseness) * 0.32 * visible;
  return sprite(v, g.position, g.velocity, g.previous, radius, vec4f(tint, alpha), 0.3, 0.5 * stirred);
}

fn spriteCoverage(in: SpriteVertex) -> f32 {
  let radius = in.shape.x;
  let reach = in.shape.w;
  let nearest = clamp(in.local.x, 0.0, reach);
  let d = length(vec2f(in.local.x - nearest, in.local.y)) / radius;
  if (d >= 1.0) { return 0.0; }
  let fading = mix(1.0, TAIL, select(0.0, nearest / reach, reach > 0.0));
  let rim = min(1.0 / radius, 1.0);
  let hard = 1.0 - smoothstep(1.0 - 1.5 * rim, 1.0, d);
  let soft = exp(-3.5 * d * d) * (1.0 - d);
  return (mix(hard, soft, in.shape.y) + in.shape.z * exp(-18.0 * d * d)) * fading;
}

@fragment
fn spriteFragment(in: SpriteVertex) -> Paint {
  let amount = spriteCoverage(in);
  if (amount <= 0.0) { discard; }
  let whiten = saturate(0.6 * in.shape.z * exp(-12.0 * dot(in.local, in.local) / (in.shape.x * in.shape.x)));
  return paint(mix(in.color.rgb, vec3f(1.0), whiten), in.color.a * amount, in.motion);
}


struct RibbonVertex {
  @builtin(position) position: vec4f,
  @location(0) color: vec4f,
  @location(1) across: f32,
  @location(2) @interpolate(flat) width: f32,
  @location(3) motion: vec3f,
}

fn hiddenRibbon() -> RibbonVertex {
  var out: RibbonVertex;
  out.position = HIDDEN;
  return out;
}

fn ribbon(a: vec4f, b: vec4f, corner: vec2f, width: f32) -> vec4f {
  let size = view.viewport.zw;
  let start = a.xy / a.w * size * 0.5;
  let finish = b.xy / b.w * size * 0.5;
  let along = select(vec2f(1.0, 0.0), normalize(finish - start), distance(start, finish) > 1e-3);
  let side = vec2f(-along.y, along.x);
  let clip = select(a, b, corner.x > 0.0);
  let offset = side * corner.y * (0.5 * width + 1.0) + along * corner.x * 0.5;
  return vec4f(clip.xy + offset * 2.0 / size * clip.w, clip.zw);
}

@fragment
fn ribbonFragment(in: RibbonVertex) -> Paint {
  var amount = 1.0;
  if (in.width > 0.0) { amount = 1.0 - smoothstep(0.5 * in.width - 0.5, 0.5 * in.width + 0.5, abs(in.across)); }
  return paint(in.color.rgb, in.color.a * amount, in.motion);
}

@vertex
fn linkVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) n: u32) -> RibbonVertex {
  let i = n / 2u;
  let which = n & 1u;
  let pair = links[i];
  let other = select(pair.first, pair.second, which == 1u);
  if (other == NONE || (which == 1u && rand(i, 41u) >= 0.25)) { return hiddenRibbon(); }
  let a = particles[i];
  let b = particles[other];
  let closeness = 1.0 - distance(a.position, b.position) / LINK_RADIUS;
  let alpha = closeness * closeness * envelope(min(a.life, b.life)) * 0.6 * select(1.0, 0.68, (a.flags & FLAG_EMITTED) != 0u);
  if (alpha <= 0.002) { return hiddenRibbon(); }
  let clipA = view.viewProj * vec4f(a.position, 1.0);
  let clipB = view.viewProj * vec4f(b.position, 1.0);
  if (clipA.w <= NEAR_LIMIT || clipB.w <= NEAR_LIMIT) { return hiddenRibbon(); }

  let corner = quadCorner(v);
  let width = scene.pixel;
  var out: RibbonVertex;
  out.position = ribbon(clipA, clipB, corner, width);
  out.across = corner.y * (0.5 * width + 1.0);
  out.width = width;
  out.color = vec4f(mix(scene.primary, scene.secondary, 0.5) * depthLight(a.position), alpha);
  if (corner.x > 0.0) {
    out.motion = travel(clipB, view.viewProj * vec4f(b.previous, 1.0));
  } else {
    out.motion = travel(clipA, view.viewProj * vec4f(a.previous, 1.0));
  }
  return out;
}

fn spin(p: vec3f, axis: vec3f, angle: f32) -> vec3f {
  return p * cos(angle) + cross(axis, p) * sin(angle) + axis * dot(axis, p) * (1.0 - cos(angle));
}

@vertex
fn glyphVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) n: u32) -> RibbonVertex {
  let i = n * GLYPH_STRIDE;
  let p = particles[i];
  if (p.life <= 0.0 || (p.flags & FLAG_GLYPH) == 0u) { return hiddenRibbon(); }

  var sideCounts = array(3u, 4u, 4u, 4u, 5u, 6u);
  var turns = array(0.0, 0.785398, 0.785398, 0.0, 0.0, 0.523599);
  var stretches = array(vec2f(1.0), vec2f(1.0), vec2f(1.4, 0.7), vec2f(0.62, 1.25), vec2f(1.0), vec2f(1.0));
  let kind = u32(rand(i, 31u) * 6.0) % 6u;
  let sides = sideCounts[kind];
  let isFill = v >= 36u;
  let edge = v / 6u;
  let fan = (max(v, 36u) - 36u) / 3u;
  if (!isFill && edge >= sides) { return hiddenRibbon(); }
  if (isFill && (rand(i, 32u) >= 0.18 || fan + 2u >= sides)) { return hiddenRibbon(); }

  let middle = view.viewProj * vec4f(p.position, 1.0);
  if (middle.w <= NEAR_LIMIT) { return hiddenRibbon(); }

  let axis = normalize(vec3f(rand(i, 33u), rand(i, 34u), rand(i, 35u)) - 0.5 + 1e-4);
  let angle = p.seed * TAU + (1.0 - p.life) * GLYPH_SPIN * (0.4 + rand(i, 36u)) * 6.0;
  let facing = spin(vec3f(0.0, 0.0, 1.0), axis, angle);
  let glint = pow(abs(dot(facing, normalize(vec3f(0.28, 0.46, 0.84)))), 10.0);
  let grow = smoothstep(0.0, 0.25, p.life) * (1.0 - 0.7 * smoothstep(0.9, 1.0, p.life));
  let focal = view.proj[1][1] * view.viewport.w * 0.5;
  let size = min(GLYPH_SIZE * (0.5 + p.seed), GLYPH_MAX_PIXELS * scene.pixel * middle.w / focal) * grow;
  let tone = rand(i, 37u);
  let heat = select(0.0, saturate(length(p.velocity) / 0.28), scene.style == STYLE_EMBER);
  var tint = mix(scene.primary, scene.secondary, 0.35 + 0.65 * tone);
  tint = mix(tint, scene.accent, saturate(0.7 * heat + 0.85 * glint + select(0.0, 0.6, tone > 0.94)));
  tint *= depthLight(p.position);
  let fade = envelope(p.life);

  var k = array(0u, 0u);
  if (isFill) {
    let slot = (v - 36u) % 3u;
    k[0] = select(0u, fan + slot, slot > 0u);
  } else {
    k = array(edge, edge + 1u);
  }
  var world = array(vec3f(0.0), vec3f(0.0));
  for (var c = 0; c < 2; c++) {
    let around = turns[kind] + TAU * f32(k[c] % sides) / f32(sides);
    world[c] = spin(vec3f(vec2f(sin(around), cos(around)) * stretches[kind], 0.0) * size, axis, angle);
  }

  var out: RibbonVertex;
  if (isFill) {
    let clip = view.viewProj * vec4f(p.position + world[0], 1.0);
    if (clip.w <= NEAR_LIMIT) { return hiddenRibbon(); }
    out.position = clip;
    out.color = vec4f(tint, fade * (0.055 + 0.14 * glint));
    out.motion = travel(clip, view.viewProj * vec4f(p.previous + world[0], 1.0));
    return out;
  }

  let clipA = view.viewProj * vec4f(p.position + world[0], 1.0);
  let clipB = view.viewProj * vec4f(p.position + world[1], 1.0);
  if (clipA.w <= NEAR_LIMIT || clipB.w <= NEAR_LIMIT) { return hiddenRibbon(); }
  let corner = quadCorner(v % 6u);
  let width = scene.pixel * 1.15 * (1.0 + 0.22 * glint) * clamp(pow(length(view.eye) / middle.w, 1.5), 0.6, 1.8);
  out.position = ribbon(clipA, clipB, corner, width);
  out.across = corner.y * (0.5 * width + 1.0);
  out.width = width;
  out.color = vec4f(tint * (0.85 + 0.55 * glint), fade * (0.62 + 0.25 * glint));
  if (corner.x > 0.0) {
    out.motion = travel(clipB, view.viewProj * vec4f(p.previous + world[1], 1.0));
  } else {
    out.motion = travel(clipA, view.viewProj * vec4f(p.previous + world[0], 1.0));
  }
  return out;
}


struct FacetVertex {
  @builtin(position) position: vec4f,
  @location(0) world: vec3f,
  @location(1) @interpolate(flat) normal: vec3f,
  @location(2) @interpolate(flat) tint: vec2f,
  @location(3) motion: vec3f,
}

@vertex
fn facetVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> FacetVertex {
  var out: FacetVertex;
  out.position = HIDDEN;
  let pair = links[i];
  if (pair.second == NONE) { return out; }
  var corners = array(particles[i], particles[pair.first], particles[pair.second]);
  let a = corners[0].position;
  let b = corners[1].position;
  let c = corners[2].position;
  let longest = max(distance(a, b), max(distance(a, c), distance(b, c)));
  let fade = envelope(min(corners[0].life, min(corners[1].life, corners[2].life))) * (1.0 - smoothstep(0.5, 1.0, longest / (1.4 * LINK_RADIUS)));
  if (fade <= 0.002) { return out; }
  var normal = normalize(cross(b - a, c - a));
  if (dot(normal, view.eye - a) < 0.0) { normal = -normal; }
  let clip = view.viewProj * vec4f(corners[v].position, 1.0);
  out.position = clip;
  out.world = corners[v].position;
  out.normal = normal;
  out.tint = vec2f(fade, corners[0].seed);
  out.motion = travel(clip, view.viewProj * vec4f(corners[v].previous, 1.0));
  return out;
}

@fragment
fn facetFragment(in: FacetVertex) -> Paint {
  let toEye = normalize(view.eye - in.world);
  let facing = abs(dot(toEye, in.normal));
  let rim = pow(1.0 - facing, 3.0);
  let band = 0.5 + 0.5 * cos(TAU * (1.7 * facing + in.tint.y));
  let body = mix(scene.deep, mix(scene.primary, scene.secondary, band), 0.35 + 0.65 * rim);
  let glint = pow(saturate(dot(reflect(-toEye, in.normal), normalize(vec3f(-0.3, 0.8, 0.5)))), 40.0);
  let tint = (body + scene.accent * glint * 1.65) * depthLight(in.world);
  return paint(tint, (0.12 + 0.38 * rim + 0.55 * glint) * in.tint.x, in.motion);
}
`;


const postShared = /* wgsl */ `
struct Post {
  resolution: vec2f, pixel: f32, exposure: f32,
  focus: vec4f,
  defocus: f32, bloomRadius: f32, bloomAmount: f32, motionScale: f32,
  grid: vec2f, motionLimit: f32,
}
struct Axis { direction: vec2f }

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  return vec4f(f32(index & 1u) * 4.0 - 1.0, f32(index >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

fn weight(tap: i32) -> f32 {
  var weights = array(0.2042, 0.1802, 0.1238, 0.0663, 0.0276);
  return weights[tap];
}
`;

const defocusWgsl = /* wgsl */ `
${postShared}
@group(0) @binding(0) var<uniform> post: Post;
@group(0) @binding(1) var<uniform> axis: Axis;
@group(0) @binding(2) var image: texture_2d<f32>;
@group(0) @binding(3) var motion: texture_2d<f32>;
@group(0) @binding(4) var pick: sampler;

@fragment
fn fragment(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let uv = at.xy / post.resolution;
  let field = textureLoad(motion, vec2u(at.xy), 0);
  var amount = 1.0;
  if (field.a > 1e-3) {
    let depth = field.z / field.a;
    amount = max(1.0 - smoothstep(post.focus.x, post.focus.y, depth), smoothstep(post.focus.z, post.focus.w, depth));
  }
  let middle = saturate(textureSampleLevel(image, pick, uv, 0.0));
  let stride = axis.direction * amount * post.defocus * post.pixel * length(middle.rgb);
  if (length(stride) < 0.01) { return middle; }
  var sum = middle * weight(0);
  for (var tap = 1; tap < 5; tap++) {
    let offset = stride * f32(tap) / post.resolution;
    sum += (saturate(textureSampleLevel(image, pick, uv - offset, 0.0)) + saturate(textureSampleLevel(image, pick, uv + offset, 0.0))) * weight(tap);
  }
  return sum;
}
`;

const streakWgsl = /* wgsl */ `
${postShared}
@group(0) @binding(0) var<uniform> post: Post;
@group(0) @binding(2) var image: texture_2d<f32>;
@group(0) @binding(3) var motion: texture_2d<f32>;
@group(0) @binding(4) var pick: sampler;

const LEAN = 0.05;

struct Streak {
  @builtin(position) position: vec4f,
  @location(0) color: vec3f,
  @location(1) ratio: f32,
  @location(2) @interpolate(flat) weight: f32,
}

@vertex
fn streakVertex(@builtin(vertex_index) v: u32) -> Streak {
  var out: Streak;
  out.position = vec4f(0.0, 0.0, 2.0, 1.0);
  let line = v / 2u;
  let tip = f32(v & 1u);
  let perRow = u32(post.grid.x) / 2u;
  let row = line / perRow;
  let column = (line % perRow) * 2u + (row & 1u);
  let uv = (vec2f(f32(column), f32(row)) + 0.5) / post.grid;
  let field = textureSampleLevel(motion, pick, uv, 0.0);
  let covered = saturate(field.a / 0.05);
  if (covered <= 0.0) { return out; }
  let screen = post.resolution / post.pixel;
  var shift = field.xy / field.a * screen * post.motionScale;
  let length = length(shift);
  if (length < 0.25) { return out; }
  shift *= min(1.0, post.motionLimit / length);
  out.position = vec4f(vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0) - shift / screen * 2.0 * (tip - LEAN), 0.0, 1.0);
  out.color = saturate(textureSampleLevel(image, pick, uv, 0.0).rgb);
  out.ratio = tip;
  out.weight = covered;
  return out;
}

@fragment
fn streakFragment(in: Streak) -> @location(0) vec4f {
  let alpha = smoothstep(0.0, LEAN, in.ratio) * (1.0 - smoothstep(LEAN, 1.0, in.ratio)) * in.weight;
  if (alpha < 1.0 / 255.0) { discard; }
  return vec4f(in.color * alpha, alpha);
}
`;

const mergeWgsl = /* wgsl */ `
${postShared}
@group(0) @binding(2) var image: texture_2d<f32>;
@group(0) @binding(3) var streaks: texture_2d<f32>;
@group(0) @binding(4) var pick: sampler;

@fragment
fn fragment(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let uv = at.xy / vec2f(textureDimensions(image));
  let base = saturate(textureSampleLevel(image, pick, uv, 0.0).rgb);
  let smear = textureSampleLevel(streaks, pick, uv, 0.0);
  return vec4f((base + smear.rgb * 2.0) / (1.0 + smear.a * 2.0), 1.0);
}
`;

const bloomWgsl = /* wgsl */ `
${postShared}
@group(0) @binding(0) var<uniform> post: Post;
@group(0) @binding(1) var<uniform> axis: Axis;
@group(0) @binding(2) var image: texture_2d<f32>;
@group(0) @binding(4) var pick: sampler;

@fragment
fn fragment(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let uv = at.xy / post.resolution;
  let stride = axis.direction * post.bloomRadius * post.pixel / post.resolution;
  var sum = textureSampleLevel(image, pick, uv, 0.0).rgb * weight(0);
  for (var tap = 1; tap < 5; tap++) {
    let offset = stride * f32(tap);
    sum += (textureSampleLevel(image, pick, uv - offset, 0.0).rgb + textureSampleLevel(image, pick, uv + offset, 0.0).rgb) * weight(tap);
  }
  return vec4f(sum, 1.0);
}
`;

const finishWgsl = /* wgsl */ `
${postShared}
@group(0) @binding(0) var<uniform> post: Post;
@group(0) @binding(2) var image: texture_2d<f32>;
@group(0) @binding(3) var bloom: texture_2d<f32>;

@fragment
fn fragment(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let base = saturate(textureLoad(image, vec2u(at.xy), 0).rgb);
  let glow = saturate(textureLoad(bloom, vec2u(at.xy), 0).rgb);
  let screened = 1.0 - (1.0 - base) * (1.0 - glow);
  return vec4f(saturate(mix(base, screened, post.bloomAmount) * post.exposure), 1.0);
}
`;


const canvas = document.querySelector('canvas')!;
const gpu = await sint3d.init(canvas, { dev: true });
let width = gpu.canvas.width;
let height = gpu.canvas.height;
let pixel = Math.min(width, height) / 720;
let aspect = width / height;
const fovFor = (a: number): number => (a >= 1 ? FOV_Y : 2 * Math.atan(Math.tan(FOV_Y / 2) / a));
let fovY = fovFor(aspect);

const query = new URLSearchParams(location.search);
let current = Math.min(Math.max(Number(query.get('scene') ?? 3) | 0, 0), PRESETS.length - 1);
const scripted = query.has('stir');

const camera = sint3d.camera(gpu, { label: 'camera', fovY, near: 0.03, far: 20, eye: [0, 0, DISTANCE], target: [0, 0, 0] });

const scene = gpu.buffer({ label: 'scene', wgsl: shared, struct: 'Scene', usage: 'uniform' });
const particles = gpu.buffer({ label: 'particles', wgsl: shared, struct: 'Particle', usage: 'storage', count: PARTICLES });
const grains = gpu.buffer({ label: 'grains', wgsl: shared, struct: 'Grain', usage: 'storage', count: GRAINS });
const links = gpu.buffer({ label: 'links', wgsl: shared, struct: 'Link', usage: 'storage', count: PARTICLES });

const drift = await gpu.computeKernel({ label: 'drift', code: simWgsl, entry: 'drift', bindings: { scene, view: camera.buffer, grains } });
const advance = await gpu.computeKernel({ label: 'advance', code: simWgsl, entry: 'advance', bindings: { scene, view: camera.buffer, particles, grains } });
const sorter = await sint3d.sort(gpu, { label: 'cells', count: PARTICLES, bits: CELL_BITS });
const key = await gpu.computeKernel({ label: 'key', code: simWgsl, entry: 'key', bindings: { scene, particles, keys: sorter.keys } });
const link = await gpu.computeKernel({ label: 'link', code: simWgsl, entry: 'link', bindings: { scene, particles, links, keys: sorter.keys, order: sorter.order, total: sorter.total } });

const HDR = 'rgba16float';
const color = gpu.target({ label: 'color', width, height, format: HDR });
const motion = gpu.target({ label: 'motion', width, height, format: HDR });
const pingA = gpu.target({ label: 'ping a', width, height, format: HDR });
const pingB = gpu.target({ label: 'ping b', width, height, format: HDR });
const bloomA = gpu.target({ label: 'bloom a', width, height, format: HDR });
const bloomB = gpu.target({ label: 'bloom b', width, height, format: HDR });
let gridWidth = Math.max(2, Math.floor(width / pixel / 4) * 2);
let gridHeight = Math.max(1, Math.floor(height / pixel / 2));
const streaks = gpu.target({ label: 'streaks', width: gridWidth, height: gridHeight, format: HDR });

const sceneKernel = (label: string, vertexEntry: string, fragmentEntry: string, bindings: Record<string, sint3d.StructBuffer | sint3d.ViewSet>) =>
  gpu.drawKernel({ label, code: drawWgsl, vertexEntry, fragmentEntry, bindings, format: [HDR, HDR], blend: ['premultiplied', 'additive'] });
const dots = await sceneKernel('dots', 'dotVertex', 'spriteFragment', { scene, view: camera, particles });
const grainDots = await sceneKernel('grain dots', 'grainVertex', 'spriteFragment', { scene, view: camera, grains });
const linkLines = await sceneKernel('link lines', 'linkVertex', 'ribbonFragment', { scene, view: camera, particles, links });
const glyphs = await sceneKernel('glyphs', 'glyphVertex', 'ribbonFragment', { scene, view: camera, particles });
const facets = await sceneKernel('facets', 'facetVertex', 'facetFragment', { scene, view: camera, particles, links });

const post = gpu.buffer({ label: 'post', wgsl: postShared, struct: 'Post', usage: 'uniform' });
const across = gpu.buffer({ label: 'axis x', wgsl: postShared, struct: 'Axis', usage: 'uniform' });
const down = gpu.buffer({ label: 'axis y', wgsl: postShared, struct: 'Axis', usage: 'uniform' });
across.write(0, { direction: [1, 0] });
down.write(0, { direction: [0, 1] });
const pick = gpu.sampler({ label: 'pick' });

const defocusX = await gpu.drawKernel({ label: 'defocus x', code: defocusWgsl, format: HDR, bindings: { post, axis: across, image: color.view, motion: motion.view, pick } });
const defocusY = await gpu.drawKernel({ label: 'defocus y', code: defocusWgsl, format: HDR, bindings: { post, axis: down, image: pingA.view, motion: motion.view, pick } });
const streakLines = await gpu.drawKernel({
  label: 'streaks',
  code: streakWgsl,
  vertexEntry: 'streakVertex',
  fragmentEntry: 'streakFragment',
  topology: 'line-list',
  blend: 'additive',
  format: HDR,
  bindings: { post, image: pingB.view, motion: motion.view, pick },
});
const merge = await gpu.drawKernel({ label: 'merge', code: mergeWgsl, format: HDR, bindings: { image: pingB.view, streaks: streaks.view, pick } });
const bloomX = await gpu.drawKernel({ label: 'bloom x', code: bloomWgsl, format: HDR, bindings: { post, axis: across, image: pingA.view, pick } });
const bloomY = await gpu.drawKernel({ label: 'bloom y', code: bloomWgsl, format: HDR, bindings: { post, axis: down, image: bloomA.view, pick } });
const finish = await gpu.drawKernel({ label: 'finish', code: finishWgsl, bindings: { post, image: pingA.view, bloom: bloomB.view } });


const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
const lerp3 = (a: Rgb, b: Rgb, t: number): void => {
  for (let k = 0; k < 3; k++) a[k] = a[k]! + (b[k]! - a[k]!) * t;
};

const first = PRESETS[current]!;
const palette = { primary: [...first.primary] as Rgb, secondary: [...first.secondary] as Rgb, accent: [...first.accent] as Rgb, deep: [...first.deep] as Rgb, background: [...first.background] as Rgb };
const lens: Lens = { ...LENSES[first.style]! };

const pointer = { on: 0, down: 0, press: 0, target: [0, 0], ndc: [0, 0], velocity: [0, 0, 0] };
if (!scripted) {
  const canvas = document.querySelector('canvas')!;
  canvas.style.touchAction = 'pan-y';
  let start: { x: number; y: number; moved: boolean } | undefined;
  const at = (event: PointerEvent): [number, number] => {
    const box = canvas.getBoundingClientRect();
    return [((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2];
  };
  canvas.addEventListener('pointermove', (event) => {
    pointer.target = at(event);
    if (!pointer.on) pointer.ndc = [...pointer.target];
    pointer.on = 1;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 6) start.moved = true;
  });
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    pointer.target = at(event);
    if (!pointer.on) pointer.ndc = [...pointer.target];
    pointer.on = 1;
    pointer.down = 1;
    start = { x: event.clientX, y: event.clientY, moved: false };
    try { canvas.setPointerCapture(event.pointerId); } catch {}
  });
  canvas.addEventListener('pointerup', () => {
    if (start && !start.moved) current = (current + 1) % PRESETS.length;
    start = undefined;
    pointer.down = 0;
  });
  const leave = (): void => {
    start = undefined;
    pointer.on = 0;
    pointer.down = 0;
  };
  canvas.addEventListener('pointercancel', leave);
  canvas.addEventListener('pointerleave', (event) => {
    if (!canvas.hasPointerCapture(event.pointerId)) leave();
  });
}
window.addEventListener('keydown', (event) => {
  const n = Number(event.key);
  if (n >= 1 && n <= PRESETS.length) current = n - 1;
});

let time = 0;
let tick = 0;
let pending = 0;
let emitStart = 0;

function update(dt: number): void {
  const preset = PRESETS[current]!;
  time += dt;
  tick += 1;

  lerp3(palette.primary, preset.primary, ease(1.6, dt));
  lerp3(palette.secondary, preset.secondary, ease(1.6, dt));
  lerp3(palette.accent, preset.accent, ease(1.6, dt));
  lerp3(palette.deep, preset.deep, ease(1.6, dt));
  lerp3(palette.background, preset.background, ease(1.6, dt));
  const goal = LENSES[preset.style]!;
  for (const key of Object.keys(lens) as (keyof Lens)[]) lens[key] += (goal[key] - lens[key]) * ease(1.2, dt);

  if (scripted) {
    const angle = 1.7 * time;
    pointer.target = [(0.757 / aspect) * Math.cos(angle), 0.757 * Math.sin(angle)];
    pointer.on = 1;
  }
  const before = [...pointer.ndc];
  pointer.ndc[0] = pointer.ndc[0]! + (pointer.target[0]! - pointer.ndc[0]!) * ease(24, dt);
  pointer.ndc[1] = pointer.ndc[1]! + (pointer.target[1]! - pointer.ndc[1]!) * ease(24, dt);
  pointer.press += (pointer.down - pointer.press) * ease(10, dt);
  const halfHeight = Math.tan(fovY / 2) * DISTANCE;
  const moving = [((pointer.ndc[0]! - before[0]!) * halfHeight * aspect) / dt, ((pointer.ndc[1]! - before[1]!) * halfHeight) / dt, 0];
  for (let k = 0; k < 3; k++) {
    const clamped = Math.min(Math.max(moving[k]!, -8.6), 8.6);
    pointer.velocity[k] = pointer.velocity[k]! + (clamped - pointer.velocity[k]!) * ease(12, dt);
  }

  pending += lens.rate * dt;
  const emitCount = Math.min(Math.floor(pending), Math.floor(PARTICLES / 3));
  pending -= emitCount;

  scene.write(0, {
    primary: palette.primary,
    secondary: palette.secondary,
    accent: palette.accent,
    deep: palette.deep,
    time,
    dt,
    pixel,
    style: preset.style,
    formation: preset.formation,
    pointerVelocity: pointer.velocity,
    pointer: pointer.ndc,
    pointerOn: pointer.on,
    press: pointer.press,
    emitStart,
    emitCount,
    tick,
  });
  emitStart = (emitStart + emitCount) % PARTICLES;
}

function simulate(frame: sint3d.Frame): void {
  frame.compute(drift, Math.ceil(GRAINS / GROUP));
  frame.compute(advance, Math.ceil(PARTICLES / GROUP));
  if (PRESETS[current]!.style !== EMBER) {
    frame.compute(key, Math.ceil(PARTICLES / GROUP));
    sorter.run(frame);
    frame.compute(link, Math.ceil(PARTICLES / GROUP));
  }
}

for (let done = 0; done < PREWARM_SECONDS; done += STEP_LIMIT) {
  update(STEP_LIMIT);
  gpu.submit(simulate);
}

function resize(w: number, h: number): void {
  width = w;
  height = h;
  pixel = Math.min(w, h) / 720;
  aspect = w / h;
  fovY = fovFor(aspect);
  camera.set(0, { fovY });
  for (const target of [color, motion, pingA, pingB, bloomA, bloomB]) target.resize(w, h);
  gridWidth = Math.max(2, Math.floor(w / pixel / 4) * 2);
  gridHeight = Math.max(1, Math.floor(h / pixel / 2));
  streaks.resize(gridWidth, gridHeight);
  defocusX.bind({ image: color.view, motion: motion.view });
  defocusY.bind({ image: pingA.view, motion: motion.view });
  streakLines.bind({ image: pingB.view, motion: motion.view });
  merge.bind({ image: pingB.view, streaks: streaks.view });
  bloomX.bind({ image: pingA.view });
  bloomY.bind({ image: bloomA.view });
  finish.bind({ image: pingA.view, bloom: bloomB.view });
}

gpu.frame((frame) => {
  if (frame.width !== width || frame.height !== height) resize(frame.width, frame.height);
  const dt = Math.min(frame.dt, STEP_LIMIT);
  if (dt > 0) {
    update(dt);
    simulate(frame);
  }
  const style = PRESETS[current]!.style;

  post.write(0, {
    resolution: [width, height],
    pixel,
    exposure: 1,
    focus: [FOCUS_NEAR_FULL, FOCUS_NEAR_SHARP, DISTANCE + lens.farFrom, DISTANCE + lens.farTo],
    defocus: lens.defocus,
    bloomRadius: lens.bloomRadius,
    bloomAmount: lens.bloomAmount,
    motionScale: lens.motionScale * Math.min(Math.max(1 / 60 / Math.max(dt, 1 / 480), 0.25), 4),
    grid: [gridWidth, gridHeight],
    motionLimit: lens.motionLimit,
  });

  const main = frame.pass({ label: 'scene', target: [color, motion], clear: [[...palette.background, 1], [0, 0, 0, 0]] });
  if (style === GLASS) main.draw(facets, 3, PARTICLES);
  if (style === DUST) main.draw(linkLines, 6, PARTICLES * 2);
  main.draw(dots, 6, PARTICLES);
  main.draw(glyphs, GLYPH_VERTICES, PARTICLES / GLYPH_STRIDE);
  main.draw(grainDots, 6, GRAINS);
  main.end();

  const screen = (label: string, target: sint3d.Target | undefined, kernel: sint3d.DrawKernel, count = 3, clear: [number, number, number, number] = [0, 0, 0, 1]): void => {
    const pass = frame.pass({ label, target, clear });
    pass.draw(kernel, count);
    pass.end();
  };
  screen('defocus x', pingA, defocusX);
  screen('defocus y', pingB, defocusY);
  screen('streaks', streaks, streakLines, gridWidth * gridHeight, [0, 0, 0, 0]);
  screen('merge', pingA, merge);
  screen('bloom x', bloomA, bloomX);
  screen('bloom y', bloomB, bloomY);
  screen('finish', undefined, finish);
});
