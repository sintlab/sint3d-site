import { structsWgsl, surfaceWgsl } from "./organ.js";
const STEM_POINTS = 10;
const RINGS = 6;
const RING_SEGMENTS = 12;
const flowWgsl = (
  /* wgsl */
  `
struct Mote { position: vec3f, age: f32, velocity: vec3f, life: f32 }
struct Flow {
  stem: array<vec4f, ${STEM_POINTS}>,
  ringCenter: array<vec4f, ${RINGS}>,
  ringAxis: array<vec4f, ${RINGS}>,
  head: vec4f,
  axis: vec4f,
  count: u32, pollen: u32, organFirst: u32, organCount: u32,
  tick: u32, drift: f32, core: f32, reset: u32,
  birthAt: f32,
}
`
);
const simWgsl = (
  /* wgsl */
  `
${structsWgsl}
${surfaceWgsl}
${flowWgsl}
@group(0) @binding(0) var<uniform> stage: Stage;
@group(0) @binding(1) var<uniform> flow: Flow;
@group(0) @binding(2) var<storage, read> flowers: array<Flower>;
@group(0) @binding(3) var<storage, read> organs: array<Organ>;
@group(0) @binding(4) var<storage, read> frames: array<Frame>;
@group(0) @binding(5) var<storage, read> poses: array<Pose>;
@group(0) @binding(6) var<storage, read_write> motes: array<Mote>;

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn rand3(seed: u32) -> vec3f {
  let a = pcg(seed);
  let b = pcg(a);
  let c = pcg(b);
  return vec3f(vec3u(a, b, c) >> vec3u(8u)) / 16777216.0;
}

fn segment(g0: vec3f, g1: vec3f, a2: f32) -> vec3f {
  let s0 = dot(g0, g0);
  let s1 = dot(g1, g1);
  let d = dot(g0, g1);
  let c = cross(g1, g0);
  let numerator = (s1 - d) * inverseSqrt(a2 + s1) + (s0 - d) * inverseSqrt(a2 + s0);
  let denominator = a2 * (s0 + s1 - 2.0 * d) + dot(c, c);
  return c * (numerator / max(denominator, 1e-12));
}

fn induced(p: vec3f) -> vec3f {
  var total = vec3f(0.0);
  let a2 = flow.core * flow.core;
  var g0 = flow.stem[0].xyz - p;
  for (var i = 1; i < ${STEM_POINTS}; i++) {
    let g1 = flow.stem[i].xyz - p;
    let strength = flow.stem[i - 1].w;
    if (strength != 0.0) { total += segment(g0, g1, a2 * 0.25) * strength; }
    g0 = g1;
  }
  for (var r = 0; r < ${RINGS}; r++) {
    let strength = flow.ringAxis[r].w;
    if (strength == 0.0) { continue; }
    let axis = flow.ringAxis[r].xyz;
    let center = flow.ringCenter[r].xyz;
    let radius = flow.ringCenter[r].w;
    let e1 = normalize(cross(axis, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(axis.y) > 0.9)));
    let e2 = cross(axis, e1);
    var sum = vec3f(0.0);
    var h0 = center + e1 * radius - p;
    for (var j = 1; j <= ${RING_SEGMENTS}; j++) {
      let angle = f32(j) * (6.2831853 / ${RING_SEGMENTS}.0);
      let h1 = center + (e1 * cos(angle) + e2 * sin(angle)) * radius - p;
      sum += segment(h0, h1, a2);
      h0 = h1;
    }
    total -= sum * strength;
  }
  return total * 0.0795775;   // 1 / 4\u03C0
}

fn drift(p: vec3f, t: f32) -> vec3f {
  let q = p * 1.7 + vec3f(0.0, t * 0.11, 0.0);
  return vec3f(
    sin(q.y * 1.3 + t * 0.21) - cos(q.z * 1.1 - t * 0.17),
    sin(q.z * 0.9 + t * 0.13) - cos(q.x * 1.4 + t * 0.19),
    sin(q.x * 1.2 - t * 0.15) - cos(q.y * 0.8 + t * 0.23));
}

const BOX_LOW = vec3f(-2.6, 0.0, -3.4);
const BOX_HIGH = vec3f(2.6, 2.7, 2.4);

@compute @workgroup_size(64)
fn advect(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= flow.count) { return; }
  var m = motes[id.x];
  let dt = min(stage.dt, 1.0 / 30.0);
  let seed = id.x * 9781u + flow.tick * 6271u;
  let r = rand3(seed);
  let pollen = id.x < flow.pollen;

  if (flow.reset == 1u) {
    let s = rand3(id.x * 31u + 7u);
    m.position = mix(BOX_LOW, BOX_HIGH, s);
    m.velocity = vec3f(0.0);
    m.age = s.x * 20.0;
    m.life = select(1e9, 0.0, pollen);
    motes[id.x] = m;
    return;
  }

  if (pollen && m.age >= m.life) {
    let q = rand3(seed + 17u);
    let fromCore = flow.axis.w * dt;
    let fromAnther = flow.head.w * dt;
    if (q.x < fromCore) {
      let axis = flow.ringAxis[0].xyz;
      let e1 = normalize(cross(axis, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(axis.y) > 0.9)));
      let e2 = cross(axis, e1);
      let arm = f32(pcg(seed + 5u) % 3u);
      let angle = arm * 2.0943951 + stage.time * 8.5 + (r.x - 0.5) * 0.1;
      let around = r.y * 6.2831853;
      let radial = e1 * cos(angle) + e2 * sin(angle);
      let off = flow.core * (0.04 + 0.3 * r.z * r.z);
      m.position = flow.ringCenter[0].xyz + radial * (flow.ringCenter[0].w + cos(around) * off) + axis * (sin(around) * off);
      m.velocity = vec3f(0.0);
      m.age = 0.0;
      m.life = 1.9 + 1.9 * q.y;
    } else if (q.x < fromCore + fromAnther && flow.organCount > 0u) {
      let index = flow.organFirst + pcg(seed + 3u) % flow.organCount;
      let organ = organs[index];
      let frame = frames[organ.flower * FRAMES + organ.node];
      let shape = resolve(organ, poses[index], frame, flowers[organ.flower], stage);
      let tip = toWorld(shape, frame, organPoint(shape, r.x * 2.0 - 1.0, flow.birthAt + 0.13 * r.y));
      let below = toWorld(shape, frame, organPoint(shape, 0.0, flow.birthAt * 0.7));
      m.position = tip;
      m.velocity = normalize(tip - below + (r - 0.5) * 0.5) * (0.05 + 0.2 * q.z);
      m.age = 0.0;
      m.life = 5.0 + 6.0 * q.y;
    }
    motes[id.x] = m;
    return;
  }

  let carried = induced(m.position) + drift(m.position, stage.time) * flow.drift;
  let rel = m.position - stage.windOrigin;
  let t = dot(rel, stage.windDir);
  let p = rel - stage.windDir * t;
  let r2 = stage.windRadius * stage.windRadius;
  let near = exp(-dot(p, p) / r2) * exp(-(t - stage.windAt) * (t - stage.windAt) / (stage.windDepth * stage.windDepth));
  let g = stage.windVelocity;
  let wind = near * (g + (2.0 / r2) * dot(cross(g, p), stage.windDir) * cross(stage.windDir, p));
  let pull = saturate(length(wind) / (length(g) + 1e-4));
  m.velocity = mix(m.velocity, wind * 0.8, pull * (1.0 - exp(-14.0 * dt)));
  m.velocity *= exp(-1.5 * dt);
  var along = carried + m.velocity;
  if (pollen) {
    along.y -= 0.018 * smoothstep(1.0, 5.0, m.age);
    along += (r - 0.5) * 0.07;
  }
  let speed = length(along);
  if (speed > 2.5) { along *= 2.5 / speed; }
  m.position += along * dt;
  m.age += dt;
  if (!pollen) {
    let size = BOX_HIGH - BOX_LOW;
    m.position = BOX_LOW + ((m.position - BOX_LOW) % size + size) % size;
  }
  motes[id.x] = m;
}
`
);
function motesWgsl(viewWgsl) {
  return (
    /* wgsl */
    `
${structsWgsl}
${flowWgsl}
${viewWgsl}
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var<uniform> stage: Stage;
@group(0) @binding(2) var<uniform> flow: Flow;
@group(0) @binding(3) var<storage, read> motes: array<Mote>;
@group(0) @binding(4) var<storage, read> flowers: array<Flower>;
@group(0) @binding(5) var depth: texture_depth_multisampled_2d;
@group(0) @binding(6) var shadowMap: texture_depth_2d;

struct Varyings {
  @builtin(position) position: vec4f,
  @location(0) corner: vec2f,
  @location(1) color: vec3f,
  @location(2) blur: f32,
  @location(3) distance: f32,
}

fn hash11(x: f32) -> f32 { return fract(sin(x * 127.1 + 31.7) * 43758.5453); }

@vertex
fn vertex(@builtin(vertex_index) index: u32, @builtin(instance_index) instance: u32) -> Varyings {
  var corners = array(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0), vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0));
  let corner = corners[index];
  let m = motes[instance];
  let pollen = instance < flow.pollen;
  let k = hash11(f32(instance) * 0.731);
  var out: Varyings;
  out.corner = corner;
  let alive = m.age < m.life;
  let eyeSpace = view.view * vec4f(m.position, 1.0);
  let z = -eyeSpace.z;
  if (!alive || z < view.near * 1.5) {
    out.position = vec4f(2.0, 2.0, 2.0, 1.0);
    return out;
  }
  let pixels = view.viewport.w;
  let coc = min(stage.aperture * abs(1.0 / stage.focus - 1.0 / z) * pixels, 26.0);
  let pixel = z / (view.proj[1][1] * pixels * 0.5);
  let k2 = hash11(f32(instance) * 1.917 + 3.3);
  var size = mix(0.0012, 0.0046, pow(k, 6.0));
  var fade = 1.0;
  var color = vec3f(0.6, 0.66, 0.76) * mix(0.03, 0.14, pow(k2, 4.0));
  if (pollen) {
    size = mix(0.0013, 0.0046, pow(k, 3.0));
    let life = m.age / m.life;
    fade = smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.55, 1.0, life));
    let anther = flowers[stage.hero].anther.rgb;
    let warm = pow(anther, vec3f(2.2));
    let twinkle = 0.6 + 0.4 * sin(stage.time * (3.0 + k * 5.0) + k * 40.0);
    color = mix(warm, vec3f(1.0, 0.62, 0.3), 0.25 * k2) * mix(0.3, 5.0, pow(k2, 6.0)) * twinkle;
    let lightClip = stage.shadowProj * vec4f(m.position, 1.0);
    let lightUv = vec2f(lightClip.x * 0.5 + 0.5, 0.5 - lightClip.y * 0.5);
    if (all(lightUv > vec2f(0.0)) && all(lightUv < vec2f(1.0))) {
      let size2 = vec2f(textureDimensions(shadowMap));
      let nearest = textureLoad(shadowMap, vec2u(lightUv * size2), 0);
      color *= mix(0.16, 1.0, smoothstep(-0.012, -0.002, nearest - lightClip.z));
    }
  } else {
    fade = 0.5 + 0.5 * sin(stage.time * (0.4 + k) + k * 30.0);
  }
  let radius = max(size, pixel * 0.62) + coc * pixel;
  let energy = (size * size) / (radius * radius);
  out.color = color * fade * energy;
  out.blur = coc;
  out.distance = z;
  let offset = vec4f(corner * radius, 0.0, 0.0);
  out.position = view.proj * (eyeSpace + offset);
  return out;
}

@fragment
fn fragment(in: Varyings) -> @location(0) vec4f {
  let d = length(in.corner);
  if (d > 1.0) { discard; }
  let scene = textureLoad(depth, vec2u(in.position.xy), 0);
  let far = view.far;
  let near = view.near;
  let sceneZ = near * far / (far - scene * (far - near));
  if (in.distance > sceneZ + 0.004) { discard; }
  let soft = 1.0 - smoothstep(0.0, 1.0, d);
  let disc = (1.0 - smoothstep(0.82, 1.0, d)) * (0.75 + 0.5 * smoothstep(0.5, 0.95, d));
  let shape = mix(soft * 2.0, disc, saturate(in.blur / 3.0));
  return vec4f(in.color * shape, 0.0);
}
`
  );
}
const moteShadowWgsl = (
  /* wgsl */
  `
${structsWgsl}
${flowWgsl}
@group(0) @binding(0) var<uniform> stage: Stage;
@group(0) @binding(1) var<uniform> flow: Flow;
@group(0) @binding(2) var<storage, read> motes: array<Mote>;

struct Varyings { @builtin(position) position: vec4f, @location(0) corner: vec2f, @location(1) weight: f32 }

@vertex
fn vertex(@builtin(vertex_index) index: u32, @builtin(instance_index) instance: u32) -> Varyings {
  var corners = array(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0), vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0));
  let corner = corners[index];
  let m = motes[instance];
  var out: Varyings;
  out.corner = corner;
  if (m.age >= m.life) {
    out.position = vec4f(2.0, 2.0, 2.0, 1.0);
    return out;
  }
  let life = m.age / m.life;
  out.weight = smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.55, 1.0, life));
  let center = stage.shadowProj * vec4f(m.position, 1.0);
  let radius = 0.011 * length(stage.shadowProj[0].xyz);
  out.position = vec4f(center.xy + corner * radius, center.z, 1.0);
  return out;
}

@fragment
fn fragment(in: Varyings) -> @location(0) vec4f {
  let d = length(in.corner);
  if (d > 1.0) { discard; }
  let soft = (1.0 - d * d);
  return vec4f(vec3f(soft * soft * 0.085 * in.weight), 0.0);
}
`
);
export {
  RINGS,
  STEM_POINTS,
  flowWgsl,
  moteShadowWgsl,
  motesWgsl,
  simWgsl
};
