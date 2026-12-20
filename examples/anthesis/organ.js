import { BLOOM_AT, FRAMES, KIND, STEM_SECONDS } from "./genome.js";
const structsWgsl = (
  /* wgsl */
  `
struct Organ {
  flower: u32, kind: u32, node: u32, seed: f32,
  theta: f32, radius: f32, lift: f32, rank: f32,
  extent: f32, width: f32, widest: f32, tip: f32,
  notch: f32, claw: f32, ruffle: f32, ruffleFreq: f32,
  openBase: f32, openTip: f32, budBase: f32, budTip: f32,
  cupOpen: f32, cupBud: f32, curve: f32, twist: f32,
  delay: f32, duration: f32, fold: f32, tone: f32,
  budLength: f32, spin: f32, anther: f32, fall: f32,
  fringe: f32, teeth: f32, tint: f32, spare: f32,
}
struct Pose { open: f32, openSpeed: f32, flutter: f32, flutterSpeed: f32 }
struct Flower {
  root: vec3f, birth: f32,
  lean: vec3f, height: f32,
  bendBase: f32, bendTip: f32, curve: f32, rate: f32,
  girth: f32, size: f32, seed: f32, shed: f32,
  nodes: vec4f,
  marks: vec4f,
  throat: vec4f, mid: vec4f, tip: vec4f, vein: vec4f, anther: vec4f, leaf: vec4f,
}
struct Frame { origin: vec3f, grow: f32, axis: vec3f, clock: f32, side: vec3f, bud: f32 }
struct Stage {
  time: f32, dt: f32, snap: u32, organs: u32,
  gust: vec3f, flowers: u32,
  keyDir: vec3f, breeze: f32,
  keyColor: vec3f, focus: f32,
  rimDir: vec3f, aperture: f32,
  rimColor: vec3f, exposure: f32,
  skyColor: vec3f, grain: f32,
  groundColor: vec3f, hero: u32,
  glowColor: vec3f, fade: f32,
  shadowProj: mat4x4f,
  windOrigin: vec3f, windRadius: f32,
  windDir: vec3f, windAt: f32,
  windVelocity: vec3f, windDepth: f32,
}
struct Batch { first: u32, dim: f32 }
const FRAMES = ${FRAMES}u;
const KIND_PETAL = ${KIND.petal}u;
const KIND_SEPAL = ${KIND.sepal}u;
const KIND_STAMEN = ${KIND.stamen}u;
const KIND_LEAF = ${KIND.leaf}u;
const KIND_STEM = ${KIND.stem}u;
const KIND_FLORET = ${KIND.floret}u;
const KIND_PISTIL = ${KIND.pistil}u;
const STEM_SECONDS = ${STEM_SECONDS};
const BLOOM_AT = ${BLOOM_AT};
const PI = 3.14159265;
`
);
const surfaceWgsl = (
  /* wgsl */
  `
fn spine(s: f32, phi0: f32, phi1: f32, curve: f32) -> vec3f {
  let h = s / 8.0;
  var p = vec2f(0.0);
  for (var i = 0; i < 8; i++) {
    let t = (f32(i) + 0.5) * h;
    let phi = phi0 + (phi1 - phi0) * pow(t, curve);
    p += vec2f(sin(phi), cos(phi)) * h;
  }
  return vec3f(p, phi0 + (phi1 - phi0) * pow(max(s, 1e-5), curve));
}

fn outline(v: f32, widest: f32, tip: f32) -> f32 {
  let b = tip;
  let a = b * widest / (1.0 - widest);
  return pow(max(v, 1e-5) / widest, a) * pow(max(1.0 - v, 0.0) / (1.0 - widest), b);
}

fn sinc(a: f32) -> f32 { if (abs(a) < 1e-3) { return 1.0 - a * a / 6.0; } return sin(a) / a; }
fn cosc(a: f32) -> f32 { if (abs(a) < 1e-3) { return a * 0.5; } return (1.0 - cos(a)) / a; }

struct Shape {
  kind: u32,
  length: f32, width: f32, phi0: f32, phi1: f32, curve: f32,
  cup: f32, twist: f32, ruffle: f32, ruffleFreq: f32, fold: f32,
  widest: f32, tip: f32, cut: f32, cap: f32, notch: f32, claw: f32, fringe: f32, teeth: f32,
  theta: f32, radius: f32, lift: f32, anther: f32, seed: f32, open: f32,
}

fn stemGrow(tau: f32) -> f32 { return 1.0 - pow(1.0 - saturate(tau / STEM_SECONDS), 2.6); }
fn budSize(tau: f32) -> f32 { return mix(0.1, 1.0, smoothstep(0.3, BLOOM_AT + 0.6, tau)); }

fn resolve(organ: Organ, pose: Pose, frame: Frame, flower: Flower, stage: Stage) -> Shape {
  var s: Shape;
  s.kind = organ.kind;
  s.seed = organ.seed;
  s.curve = organ.curve;
  s.widest = organ.widest;
  s.tip = organ.tip;
  s.claw = organ.claw;
  s.anther = organ.anther;
  s.ruffleFreq = organ.ruffleFreq;
  if (organ.kind == KIND_STEM) {
    s.length = organ.extent * frame.grow;
    s.width = organ.width;
    s.phi0 = flower.bendBase;
    s.phi1 = frame.clock;
    s.open = frame.grow;
    return s;
  }
  let a = pose.open;
  let late = a * abs(a);
  let early = 1.0 - (1.0 - a) * abs(1.0 - a);
  let wind = pose.flutter;
  s.open = a;
  s.length = organ.extent * frame.bud * mix(organ.budLength, 1.0, a);
  s.width = organ.width * mix(0.74, 1.0, saturate(a));
  s.phi0 = mix(organ.budBase, organ.openBase, a) + wind * 0.35;
  s.phi1 = mix(organ.budTip, organ.openTip, late) + wind;
  s.cup = mix(organ.cupBud, organ.cupOpen, early);
  s.twist = organ.twist * (1.0 - a) + wind * 0.4 * (organ.seed - 0.5);
  s.ruffle = organ.ruffle * saturate(late);
  s.fold = organ.fold * saturate(a);
  s.theta = organ.theta + organ.spin * (1.0 - a);
  s.radius = organ.radius * frame.bud;
  s.lift = organ.lift * frame.bud;
  s.notch = organ.notch;
  s.fringe = organ.fringe;
  s.teeth = organ.teeth;
  s.cut = mix(0.8, 1.0, smoothstep(0.35, 0.9, organ.tip));
  s.cap = 0.8 * outline(s.cut, organ.widest, organ.tip) * s.width;
  return s;
}

fn tubeRadius(s: Shape, v: f32) -> f32 {
  let closed = sqrt(max(1.0 - pow(v, 12.0), 0.0));
  if (s.kind == KIND_STEM) {
    return s.width * (1.0 - 0.38 * v + 0.5 * exp(-v * 14.0) + 1.5 * smoothstep(0.93, 1.0, v) * s.open * s.open) * closed;
  }
  var r = s.width * (1.0 - 0.3 * v);
  if (s.kind == KIND_FLORET) { r = s.width * (0.8 + 0.7 * smoothstep(0.5, 1.0, v)); }
  let t = (v - 0.9) / 0.1;
  let bulb = sqrt(max(1.0 - t * t, 0.0)) * step(0.8, v);
  if (s.kind == KIND_STAMEN) { r = max(r * step(v, 0.9), s.width * 2.0 * s.anther * bulb * smoothstep(0.2, 0.8, s.open)); }
  if (s.kind == KIND_PISTIL) { r = max(r, s.width * 1.6 * bulb); }
  return r * closed;
}

fn organPoint(s: Shape, u: f32, v: f32) -> vec3f {
  if (s.kind == KIND_STEM || s.kind == KIND_STAMEN || s.kind == KIND_FLORET || s.kind == KIND_PISTIL) {
    let c = spine(v, s.phi0, s.phi1, s.curve);
    let up = vec2f(-cos(c.z), sin(c.z));
    let r = tubeRadius(s, v);
    let around = PI * u;
    return vec3f(c.xy * s.length + up * (r * cos(around)), r * sin(around));
  }
  let edge = s.cap * (1.0 - sqrt(max(1.0 - 0.96 * u * u, 0.0))) + s.notch * exp(-u * u / 0.09) + s.fringe * (0.5 + 0.5 * cos(u * PI * s.teeth * 2.0));
  let along = v * (1.0 - v * v * v * edge);
  let c = spine(along, s.phi0, s.phi1, s.curve);
  let up = vec2f(-cos(c.z), sin(c.z));
  let half = s.length * (s.width * outline(v * s.cut, s.widest, s.tip) + s.claw * s.width * pow(1.0 - v, 3.0));
  let bend = s.cup / max(s.width * s.length, 1e-6) * u * half;
  var lateral = u * half * sinc(bend);
  var rise = u * half * cosc(bend);
  rise += s.fold * abs(u) * half;
  let edgeness = pow(abs(u), 1.6) * smoothstep(0.08, 0.6, v);
  rise += s.ruffle * half * edgeness * sin(s.ruffleFreq * v * 6.2832 + sign(u) * 1.7 + s.seed * 40.0);
  let turn = s.twist * v;
  let ct = cos(turn);
  let st = sin(turn);
  let l2 = lateral * ct - rise * st;
  let r2 = lateral * st + rise * ct;
  return vec3f(c.xy * s.length + up * r2, l2);
}

fn toWorld(s: Shape, frame: Frame, local: vec3f) -> vec3f {
  let other = cross(frame.axis, frame.side);
  let radial = cos(s.theta) * frame.side + sin(s.theta) * other;
  let tangent = cross(frame.axis, radial);
  return frame.origin + frame.axis * (s.lift + local.y) + radial * (s.radius + local.x) + tangent * local.z;
}

fn hash11(x: f32) -> f32 { return fract(sin(x * 127.1 + 31.7) * 43758.5453); }

fn shed(p: vec3f, pivot: vec3f, outward: vec3f, seed: f32, elapsed: f32, wind: vec3f) -> vec3f {
  let t = elapsed;
  let axis = normalize(vec3f(hash11(seed * 3.1) - 0.5, hash11(seed * 5.3) - 0.5, hash11(seed * 7.7) - 0.5) + vec3f(0.0, 0.2, 0.0));
  let angle = t * (1.6 + 3.0 * hash11(seed * 9.1));
  let d = p - pivot;
  let rotated = d * cos(angle) + cross(axis, d) * sin(angle) + axis * dot(axis, d) * (1.0 - cos(angle));
  let fallen = 0.62 * (t - (1.0 - exp(-2.4 * t)) / 2.4);
  let drift = outward * (0.2 + 0.25 * hash11(seed * 11.3)) * (1.0 - exp(-1.2 * t)) + wind * t * 0.6;
  let swing = vec3f(sin(t * 2.6 + seed * 20.0), 0.0, cos(t * 2.1 + seed * 31.0)) * 0.05 * t;
  let shrink = 1.0 - smoothstep(2.2, 3.4, t);
  return pivot + rotated * shrink + drift + swing - vec3f(0.0, fallen, 0.0);
}
`
);
const growWgsl = (
  /* wgsl */
  `
${structsWgsl}
${surfaceWgsl}
@group(0) @binding(0) var<uniform> stage: Stage;
@group(0) @binding(1) var<storage, read> flowers: array<Flower>;
@group(0) @binding(2) var<storage, read> organs: array<Organ>;
@group(0) @binding(3) var<storage, read_write> frames: array<Frame>;
@group(0) @binding(4) var<storage, read_write> poses: array<Pose>;

@compute @workgroup_size(64)
fn placeFrames(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= stage.flowers) { return; }
  let flower = flowers[id.x];
  let tau = (stage.time - flower.birth) * flower.rate;
  var alive = 1.0;
  if (flower.shed >= 0.0) { alive = 1.0 - smoothstep(flower.shed + 0.9, flower.shed + 3.3, stage.time); }
  let grow = stemGrow(tau) * alive;
  let t = stage.time;
  let k = flower.seed * 40.0;
  let sway = stage.breeze * (sin(t * 0.83 + k) + sin(t * 1.31 + k * 1.7)) * 0.022;
  let swing = stage.breeze * (sin(t * 0.57 + k * 2.3) + sin(t * 1.07 + k * 0.6)) * 0.03;
  let lean0 = normalize(flower.lean);
  let cross0 = cross(vec3f(0.0, 1.0, 0.0), lean0);
  let push = dot(stage.gust, lean0);
  let twist = swing + dot(stage.gust, cross0) * 0.5;
  let lean = normalize(lean0 + cross0 * twist);
  let up = vec3f(0.0, 1.0, 0.0);
  let phi1 = flower.bendBase + (flower.bendTip - flower.bendBase) * pow(grow, flower.curve) + (sway + push * 0.45) * grow;
  let length = flower.height * grow;
  let base = id.x * FRAMES;
  frames[base] = Frame(flower.root, grow, up, phi1, lean, 1.0);
  let tip = spine(1.0, flower.bendBase, phi1, flower.curve);
  let axis = sin(tip.z) * lean + cos(tip.z) * up;
  let side = cos(tip.z) * lean - sin(tip.z) * up;
  frames[base + 1u] = Frame(flower.root + (tip.x * lean + tip.y * up) * length, grow, axis, tau - BLOOM_AT, side, budSize(tau) * alive);
  for (var n = 0u; n < 3u; n++) {
    let at = min(flower.nodes[n] / max(grow, 1e-3), 1.0);
    let c = spine(at, flower.bendBase, phi1, flower.curve);
    let reached = smoothstep(flower.nodes[n], flower.nodes[n] + 0.12, grow) * alive;
    frames[base + 2u + n] = Frame(flower.root + (c.x * lean + c.y * up) * length, grow, sin(c.z) * lean + cos(c.z) * up, (tau - 0.6) * reached, cos(c.z) * lean - sin(c.z) * up, reached);
  }
}

@compute @workgroup_size(64)
fn settlePoses(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= stage.organs) { return; }
  let organ = organs[id.x];
  let frame = frames[organ.flower * FRAMES + organ.node];
  var p = poses[id.x];
  let x = saturate((frame.clock - organ.delay) / organ.duration);
  let goal = 1.0 - pow(1.0 - x, 3.0);
  let dt = min(stage.dt, 1.0 / 30.0);
  if (stage.snap == 1u) {
    p = Pose(goal, 0.0, 0.0, 0.0);
  } else {
    let stiff = 46.0;
    let damp = 8.4;
    p.openSpeed += (stiff * (goal - p.open) - damp * p.openSpeed) * dt;
    p.open += p.openSpeed * dt;
    let force = length(stage.gust) * (0.4 + organ.seed) + stage.breeze * 0.012 * sin(stage.time * (1.3 + organ.seed * 2.0) + organ.seed * 50.0);
    let w = 7.0 + organ.seed * 9.0;
    p.flutterSpeed += (w * w * (force * 0.5 - p.flutter) - 2.2 * p.flutterSpeed) * dt;
    p.flutter += p.flutterSpeed * dt;
  }
  poses[id.x] = p;
}
`
);
function drawWgsl(cols, rows, viewWgsl, colorWgsl, shadow) {
  return (
    /* wgsl */
    `
${structsWgsl}
${surfaceWgsl}
${viewWgsl}
${colorWgsl}
const COLS = ${cols}u;
const ROWS = ${rows}u;
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var<uniform> stage: Stage;
@group(0) @binding(2) var<storage, read> flowers: array<Flower>;
@group(0) @binding(3) var<storage, read> organs: array<Organ>;
@group(0) @binding(4) var<storage, read> frames: array<Frame>;
@group(0) @binding(5) var<storage, read> poses: array<Pose>;
@group(0) @binding(6) var<uniform> batch: Batch;
${shadow ? "" : `@group(0) @binding(7) var shadowMap: texture_depth_2d;
@group(0) @binding(8) var shadowPick: sampler_comparison;
@group(0) @binding(9) var pollenShade: texture_2d<f32>;
@group(0) @binding(10) var softPick: sampler;`}

struct Varyings {
  @builtin(position) position: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) @interpolate(flat) organ: u32,
  @location(4) open: f32,
}

@vertex
fn vertex(@builtin(vertex_index) index: u32, @builtin(instance_index) slot: u32) -> Varyings {
  let instance = slot + batch.first;
  let organ = organs[instance];
  let flower = flowers[organ.flower];
  let frame = frames[organ.flower * FRAMES + organ.node];
  let shape = resolve(organ, poses[instance], frame, flower, stage);
  let u = f32(index % (COLS + 1u)) / f32(COLS) * 2.0 - 1.0;
  let v = f32(index / (COLS + 1u)) / f32(ROWS);
  let e = 0.012;
  let v0 = min(v, 1.0 - e);
  var p = toWorld(shape, frame, organPoint(shape, u, v));
  var pu = toWorld(shape, frame, organPoint(shape, u + e, v0));
  var pv = toWorld(shape, frame, organPoint(shape, u, v0 + e));
  var p0 = toWorld(shape, frame, organPoint(shape, u, v0));
  if (flower.shed >= 0.0 && (organ.kind == KIND_PETAL || organ.kind == KIND_SEPAL || organ.kind == KIND_STAMEN)) {
    let elapsed = stage.time - flower.shed - organ.fall * 1.4;
    if (elapsed > 0.0) {
      let pivot = toWorld(shape, frame, organPoint(shape, 0.0, 0.5));
      let outward = normalize(pivot - frame.origin + vec3f(0.0, 1e-4, 0.0));
      p = shed(p, pivot, outward, organ.seed, elapsed, stage.gust);
      pu = shed(pu, pivot, outward, organ.seed, elapsed, stage.gust);
      pv = shed(pv, pivot, outward, organ.seed, elapsed, stage.gust);
      p0 = shed(p0, pivot, outward, organ.seed, elapsed, stage.gust);
    }
  }
  var out: Varyings;
  out.world = p;
  out.normal = normalize(cross(pv - p0, pu - p0));
  out.uv = vec2f(u, v);
  out.organ = instance;
  out.open = shape.open;
  ${shadow ? "out.position = stage.shadowProj * vec4f(p, 1.0);" : "out.position = view.viewProj * vec4f(p, 1.0);"}
  return out;
}

fn hash21(p: vec2f) -> f32 {
  var q = fract(p * vec2f(123.34, 456.21));
  q += dot(q, q + 45.32);
  return fract(q.x * q.y);
}
fn noise2(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let s = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2f(1.0, 0.0)), s.x), mix(hash21(i + vec2f(0.0, 1.0)), hash21(i + vec2f(1.0, 1.0)), s.x), s.y);
}

${shadow ? `
@fragment
fn fragment(in: Varyings) -> @location(0) vec4f {
  return vec4f(0.0);
}` : `
fn lit(world: vec3f, normal: vec3f) -> f32 {
  let clip = stage.shadowProj * vec4f(world + normal * 0.012, 1.0);
  let uv = vec2f(clip.x * 0.5 + 0.5, 0.5 - clip.y * 0.5);
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return 1.0; }
  let texel = 1.0 / vec2f(textureDimensions(shadowMap));
  var sum = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      sum += textureSampleCompareLevel(shadowMap, shadowPick, uv + vec2f(f32(x), f32(y)) * texel * 1.6, clip.z - 0.004);
    }
  }
  let spread = texel * 4.0;
  var dust = textureSampleLevel(pollenShade, softPick, uv, 0.0).r * 0.4;
  dust += textureSampleLevel(pollenShade, softPick, uv + vec2f(spread.x, 0.0), 0.0).r * 0.15;
  dust += textureSampleLevel(pollenShade, softPick, uv - vec2f(spread.x, 0.0), 0.0).r * 0.15;
  dust += textureSampleLevel(pollenShade, softPick, uv + vec2f(0.0, spread.y), 0.0).r * 0.15;
  dust += textureSampleLevel(pollenShade, softPick, uv - vec2f(0.0, spread.y), 0.0).r * 0.15;
  return sum / 9.0 * (1.0 - 0.2 * (1.0 - exp(-dust * 2.0)));
}

fn cells(p: vec2f) -> f32 {
  let i = floor(p);
  var nearest = 9.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let c = i + vec2f(f32(x), f32(y));
      let jitter = vec2f(hash21(c), hash21(c + 17.3));
      nearest = min(nearest, length(c + jitter - p));
    }
  }
  return nearest;
}

@fragment
fn fragment(in: Varyings, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let organ = organs[in.organ];
  let flower = flowers[organ.flower];
  let u = in.uv.x;
  let v = in.uv.y;
  let dpx = dpdx(in.world);
  let dpy = dpdy(in.world);
  let dux = dpdx(u);
  let duy = dpdy(u);
  let toEye = normalize(view.eye - in.world);
  var n = normalize(in.normal);
  let tube = organ.kind == KIND_STEM || organ.kind == KIND_STAMEN || organ.kind == KIND_FLORET || organ.kind == KIND_PISTIL;
  let inner = dot(n, toEye) < 0.0;
  if (inner) { n = -n; }
  let upper = (inner != front) || tube;

  var albedo = vec3f(0.5);
  var thin = 0.0;
  var gloss = 0.25;
  var sheen = 0.0;
  let grainy = noise2(vec2f(u * 46.0 + organ.seed * 91.0, v * 5.0));
  if (organ.kind == KIND_PETAL) {
    let wob = (noise2(vec2f(u * 5.0 + organ.seed * 17.0, v * 3.0)) - 0.5) * 0.16;
    let t1 = smoothstep(0.04, 0.46 + organ.tone * 0.06, v + wob - abs(u) * 0.08);
    let t2 = smoothstep(0.6, 1.04, v + wob);
    let block = flower.marks.w;
    let t1b = mix(t1, smoothstep(0.18 + 0.2 * block, 0.26 + 0.24 * block, v + wob * 1.6 - abs(u) * 0.1), step(0.01, block));
    var c = mix(flower.throat.rgb, flower.mid.rgb, t1b);
    c = mix(c, flower.tip.rgb, t2);
    c = mix(c, mix(flower.throat.rgb, flower.anther.rgb, 0.25), organ.tint * (0.55 + 0.45 * smoothstep(0.2, 1.0, v)));
    let band = exp(-u * u / (0.012 + 0.03 * v)) * (1.0 - smoothstep(0.55, 0.98, v)) * flower.marks.z;
    c = mix(c, flower.vein.rgb, band * 0.85);
    let rimAt = max(abs(u), pow(v, 2.2) * (1.0 - 0.25 * u * u) + 0.02);
    let rimBand = smoothstep(0.9 - 0.1 * flower.marks.y, 0.99, rimAt) * step(0.01, flower.marks.y);
    c = mix(c, mix(flower.throat.rgb, flower.vein.rgb, 0.3), rimBand * 0.9);
    if (flower.marks.x > 0.0) {
      let spot = cells(vec2f(u * 5.5 + organ.seed * 30.0, v * 15.0));
      let dense = (1.0 - smoothstep(0.12, 0.62 + 0.2 * flower.marks.x, v)) * flower.marks.x;
      c = mix(c, flower.throat.rgb * 0.75, (1.0 - smoothstep(0.16, 0.3, spot)) * dense);
    }
    let phase = u * 31.0 + (noise2(vec2f(u * 9.0, v * 2.0 + organ.seed * 7.0)) - 0.5) * 3.0;
    let lines = abs(sin(phase));
    let veins = pow(1.0 - lines, 6.0) * (1.0 - smoothstep(0.25, 0.9, v)) * (0.35 + 0.65 * smoothstep(0.0, 0.5, abs(u)));
    c = mix(c, flower.vein.rgb, veins * 0.42);
    c *= 0.955 + 0.09 * grainy;
    let r1 = cross(dpy, n);
    let r2 = cross(n, dpx);
    let grad = r1 * dux + r2 * duy;
    let across = grad / max(length(grad), 1e-6);
    n = normalize(n - across * cos(phase) * sign(sin(phase)) * 0.1 * (1.0 - 0.6 * v));
    if (!upper) { c = mix(c, vec3f(dot(c, vec3f(0.3, 0.6, 0.1))), 0.22) * 0.95 + 0.03; }
    albedo = c;
    thin = 0.85;
    gloss = 0.18;
    sheen = 0.5;
  } else if (organ.kind == KIND_LEAF || organ.kind == KIND_SEPAL) {
    var c = flower.leaf.rgb * (0.86 + 0.2 * organ.tone);
    let rib = 1.0 - smoothstep(0.0, 0.07, abs(u));
    let side = pow(abs(sin((v * 11.0 - abs(u) * 3.2) * PI)), 12.0) * smoothstep(0.05, 0.3, abs(u));
    c = mix(c, c * 1.5 + 0.04, rib * 0.5 + side * 0.22);
    c *= 0.9 + 0.2 * grainy;
    if (!upper) { c = c * 0.8 + vec3f(0.02, 0.035, 0.02); }
    if (organ.kind == KIND_SEPAL) { c = mix(c, flower.throat.rgb * 0.5, 0.18) * 0.9; }
    albedo = c;
    thin = 0.45;
    gloss = 0.45;
  } else if (organ.kind == KIND_STEM) {
    let c = flower.leaf.rgb * mix(0.62, 0.9, v);
    albedo = mix(c, flower.throat.rgb * 0.5, 0.12) * (0.92 + 0.16 * grainy);
    gloss = 0.4;
  } else if (organ.kind == KIND_STAMEN) {
    let filament = mix(flower.tip.rgb, vec3f(0.93, 0.9, 0.74), 0.6);
    albedo = mix(filament, flower.anther.rgb, smoothstep(0.84, 0.9, v));
    thin = 0.3;
    gloss = 0.15;
  } else if (organ.kind == KIND_FLORET) {
    albedo = mix(flower.anther.rgb * 0.34, flower.anther.rgb * 1.05, smoothstep(0.2, 1.0, v) * (0.6 + 0.4 * in.open)) * (0.85 + 0.3 * organ.tone);
    gloss = 0.1;
  } else {
    albedo = mix(flower.leaf.rgb * 1.3 + 0.05, mix(flower.anther.rgb, vec3f(0.95, 0.9, 0.7), 0.5), smoothstep(0.82, 0.92, v));
    gloss = 0.3;
  }
  let base = sint3dToLinear(saturate(albedo));

  let frame = frames[organ.flower * FRAMES + 1u];
  let shade = lit(in.world, n);
  let keyDot = dot(n, stage.keyDir);
  let rimDot = dot(n, stage.rimDir);
  let wrap = 0.35;
  let front1 = saturate((keyDot + wrap) / (1.0 + wrap));
  let front2 = saturate((rimDot + wrap) / (1.0 + wrap));
  let through1 = saturate(-keyDot) * thin;
  let through2 = saturate(-rimDot) * thin;
  let pigment = mix(base, base * base * 2.2 + base * 0.2, 0.55);
  var occlusion = 1.0;
  if (organ.kind == KIND_PETAL) {
    occlusion = mix(0.16, 1.0, smoothstep(0.0, 0.72, v)) * mix(1.0, 0.7, organ.rank * (1.0 - smoothstep(0.5, 1.0, v)));
  } else if (organ.kind == KIND_STAMEN || organ.kind == KIND_PISTIL) {
    occlusion = mix(0.4, 1.0, smoothstep(0.0, 0.7, v));
  } else if (organ.kind == KIND_FLORET) {
    occlusion = mix(0.5, 1.0, smoothstep(0.3, 1.0, v));
  }
  let skyUp = n.y * 0.5 + 0.5;
  let ambient = mix(stage.groundColor, stage.skyColor, skyUp) * occlusion;
  var light = base * (ambient + stage.keyColor * front1 * shade * mix(0.6, 1.0, occlusion) + stage.rimColor * front2 * 0.6);
  light += pigment * (stage.keyColor * through1 * mix(0.45, 1.0, shade) + stage.rimColor * through2) * 0.9 * mix(0.7, 1.0, occlusion);
  let rimThin = thin * smoothstep(0.55, 1.0, abs(u)) * 0.5;
  light += pigment * stage.keyColor * thin * (0.16 * (1.0 - front1 * shade) + rimThin * 0.25) * occlusion * (1.0 - 0.7 * dot(base, vec3f(0.3, 0.59, 0.11)));
  let h1 = normalize(stage.keyDir + toEye);
  let shininess = mix(14.0, 90.0, gloss);
  light += stage.keyColor * pow(saturate(dot(n, h1)), shininess) * gloss * 0.5 * shade * step(0.0, keyDot);
  let fresnel = pow(1.0 - saturate(dot(n, toEye)), 4.0);
  light += (stage.skyColor * 1.2 + stage.rimColor * 0.25) * fresnel * (0.12 + sheen * 0.3) * occlusion;
  let away = length(in.world.xz - flowers[stage.hero].root.xz);
  let back = step(batch.dim, 0.99);
  let haze = mix(1.0, exp(-away * 0.2), back);
  let hue = stage.glowColor / max(max(stage.glowColor.r, max(stage.glowColor.g, stage.glowColor.b)), 1e-4);
  light *= mix(vec3f(1.0), hue * 1.25, back * 0.6);
  return vec4f(light * stage.exposure * batch.dim * haze, 1.0);
}`}
`
  );
}
export {
  drawWgsl,
  growWgsl,
  structsWgsl,
  surfaceWgsl
};
