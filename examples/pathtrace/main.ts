// Path tracing. One path per pixel at half resolution, accumulated and denoised, then resolved at full resolution against what each pixel sees first. Drag to turn the view, click the floor to roll the glowing ball there.
// Example code for sint3d, MIT licence. https://sint3d.com/examples/pathtrace/
import * as sint3d from 'sint3d';
import { denoise, denoiseWgsl } from 'sint3d/addons/denoise';
import { fitFovY, hitPlane, orbit } from '../shared/orbit.ts';

const gpu = await sint3d.init(document.querySelector('canvas')!, { dev: true });
const SHOW = Number(new URLSearchParams(location.search).get('show') ?? 0);
const WARMUP = 48;
const SKY = [0.62, 0.61, 0.6] as const;

const balls = [
  { center: [0, 1, 0], radius: 1, albedo: [0.78, 0.78, 0.78], emission: [0, 0, 0] },
  { center: [-1.7, 0.6, 0.9], radius: 0.6, albedo: [0.85, 0.105, 0.009], emission: [0, 0, 0] },
  { center: [1.25, 0.45, 0.55], radius: 0.45, albedo: [0, 0, 0], emission: [12, 6.6, 2] },
  { center: [1.6, 0.35, 1.9], radius: 0.35, albedo: [0.02, 0.02, 0.022], emission: [0, 0, 0] },
  { center: [-0.5, 0.3, 2.0], radius: 0.3, albedo: [0.2, 0.24, 0.3], emission: [0, 0, 0] },
] as const;

const sceneWgsl = /* wgsl */ `
${sint3d.viewWgsl}
struct Ball {
  center: vec3f,
  radius: f32,
  albedo: vec3f,
  emission: vec3f,
}
struct Hit {
  t: f32,
  kind: u32,
  normal: vec3f,
  albedo: vec3f,
  emission: vec3f,
}
const SKY = vec3f(${SKY.join(', ')});

fn cameraRay(uv: vec2f) -> vec3f {
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  return vec3f((ndc.x + view.proj[2][0]) / view.proj[0][0], (ndc.y + view.proj[2][1]) / view.proj[1][1], -1.0) * mat3x3f(view.view[0].xyz, view.view[1].xyz, view.view[2].xyz);
}

fn intersect(origin: vec3f, dir: vec3f) -> Hit {
  var hit = Hit(-1.0, 0u, vec3f(0.0), vec3f(0.0), vec3f(0.0));
  var nearest = 1e9;
  if (dir.y < -1e-6 && origin.y > 0.0) {
    nearest = -origin.y / dir.y;
    let p = origin + dir * nearest;
    let dark = f32((i32(floor(p.x)) + i32(floor(p.z))) & 1);
    hit = Hit(nearest, 0u, vec3f(0.0, 1.0, 0.0), mix(vec3f(0.11), vec3f(0.06), dark), vec3f(0.0));
  }
  for (var i = 0u; i < arrayLength(&balls); i++) {
    let ball = balls[i];
    let toOrigin = origin - ball.center;
    let along = dot(toOrigin, dir);
    let inside = along * along - dot(toOrigin, toOrigin) + ball.radius * ball.radius;
    if (inside <= 0.0) { continue; }
    let t = -along - sqrt(inside);
    if (t > 1e-4 && t < nearest) {
      nearest = t;
      hit = Hit(t, i + 1u, (origin + dir * t - ball.center) / ball.radius, ball.albedo, ball.emission);
    }
  }
  return hit;
}
`;

const traceWgsl = /* wgsl */ `
${sceneWgsl}
${denoiseWgsl}
struct Trace { frame: u32 }
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var<storage, read> balls: array<Ball>;
@group(0) @binding(2) var<uniform> tracing: Trace;
@group(0) @binding(3) var geometryOut: texture_storage_2d<rgba32float, write>;
@group(0) @binding(4) var noisyOut: texture_storage_2d<rgba16float, write>;

var<private> seed: u32;

fn random() -> f32 {
  seed = seed * 747796405u + 2891336453u;
  let word = ((seed >> ((seed >> 28u) + 4u)) ^ seed) * 277803737u;
  return f32((word >> 22u) ^ word) / 4294967296.0;
}

fn scatter(n: vec3f) -> vec3f {
  let u = random();
  let angle = 6.2831853 * random();
  let s = select(-1.0, 1.0, n.z >= 0.0);
  let a = -1.0 / (s + n.z);
  let b = n.x * n.y * a;
  let tangent = vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x);
  let bitangent = vec3f(b, s + n.y * n.y * a, -n.y);
  return normalize((tangent * cos(angle) + bitangent * sin(angle)) * sqrt(u) + n * sqrt(1.0 - u));
}

@compute @workgroup_size(8, 8)
fn trace(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(noisyOut);
  if (any(id.xy >= size)) { return; }
  seed = (id.x + id.y * size.x) * 9781u + tracing.frame * 6271u + 1u;
  seed = seed ^ (seed >> 15u);
  let ray = cameraRay((vec2f(id.xy) + 0.5) / vec2f(size));
  let dir = normalize(ray);
  let first = intersect(view.eye, dir);
  if (first.t < 0.0) {
    textureStore(geometryOut, id.xy, vec4f(0.0));
    textureStore(noisyOut, id.xy, vec4f(0.0));
    return;
  }
  var light = vec3f(0.0);
  var carried = vec3f(1.0);
  var origin = view.eye + dir * first.t + first.normal * 1e-3;
  var normal = first.normal;
  for (var bounce = 0; bounce < 2; bounce++) {
    let toward = scatter(normal);
    let hit = intersect(origin, toward);
    if (hit.t < 0.0) {
      light += carried * SKY;
      break;
    }
    light += carried * hit.emission;
    carried *= hit.albedo;
    origin += toward * hit.t + hit.normal * 1e-3;
    normal = hit.normal;
  }
  textureStore(geometryOut, id.xy, sint3dDenoiseGeometry(first.t / length(ray), first.normal, first.kind));
  textureStore(noisyOut, id.xy, vec4f(light, 1.0));
}
`;

const showWgsl = /* wgsl */ `
${sceneWgsl}
${denoiseWgsl}
${sint3d.colorWgsl}
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var<storage, read> balls: array<Ball>;
@group(0) @binding(2) var cleaned: texture_2d<f32>;
@group(0) @binding(3) var geometry: texture_2d<f32>;

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  return vec4f(f32(index & 1u) * 4.0 - 1.0, f32(index >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fragment(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let uv = (at.xy - view.viewport.xy) / view.viewport.zw;
  let ray = cameraRay(uv);
  let dir = normalize(ray);
  let hit = intersect(view.eye, dir);
  let INK = vec3f(0.055, 0.055, 0.063);
  if (hit.t < 0.0) {
    return vec4f(INK, 1.0);
  }
  let P = view.eye + dir * hit.t;
  let depth = hit.t / length(ray);

  let size = vec2i(textureDimensions(geometry));
  let h = uv * vec2f(size) - 0.5;
  let base = vec2i(floor(h));
  let f = h - floor(h);
  var sum = vec3f(0.0);
  var weight = 0.0;
  var closest = vec3f(0.0);
  var best = -1.0;
  for (var j = 0; j < 4; j++) {
    let corner = vec2i(j & 1, j >> 1u);
    let q = clamp(base + corner, vec2i(0), size - vec2i(1));
    let g = textureLoad(geometry, q, 0);
    if (g.x <= 0.0 || u32(g.w) != hit.kind) { continue; }
    let there = view.eye + cameraRay((vec2f(q) + 0.5) / vec2f(size)) * g.x;
    let alike = exp(-abs(dot(hit.normal, there - P)) / (0.02 * depth)) * pow(max(dot(hit.normal, sint3dDenoiseDecode(g.yz)), 0.0), 8.0);
    let w = mix(1.0 - f.x, f.x, f32(corner.x)) * mix(1.0 - f.y, f.y, f32(corner.y)) * alike;
    let value = textureLoad(cleaned, q, 0).rgb;
    sum += w * value;
    weight += w;
    if (alike > best) {
      best = alike;
      closest = value;
    }
  }
  let light = select(closest, sum / max(weight, 1e-6), weight > 0.02);
  let shaded = sint3dToDisplay(sint3dTonemapNeutral((hit.emission + hit.albedo * light) * 0.9));
  return vec4f(mix(shaded, INK, smoothstep(6.0, 22.0, hit.t)), 1.0);
}
`;

const lens = { fovY: 0.75, near: 0.1, far: 100, eye: [3.4, 2.6, 5.6], target: [0, 0.6, 0.6] } as const;
const camera = sint3d.camera(gpu, { label: 'camera', ...lens });
let width = gpu.canvas.width >> 1;
let height = gpu.canvas.height >> 1;
const clean = await denoise(gpu, { label: 'clean', view: camera, width, height, passes: 4 });

const ballBuffer = gpu.buffer({ label: 'balls', wgsl: sceneWgsl, struct: 'Ball', usage: 'storage', count: balls.length });
ballBuffer.fill((i) => balls[i]!);
const tracing = gpu.buffer({ label: 'tracing', wgsl: traceWgsl, struct: 'Trace', usage: 'uniform' });
const trace = await gpu.computeKernel({
  label: 'trace',
  code: traceWgsl,
  bindings: { view: camera.buffer, balls: ballBuffer, tracing, geometryOut: clean.geometry.view, noisyOut: clean.noisy.view },
});
const shown = (): sint3d.Texture => (SHOW === 1 ? clean.noisy : clean.result);
const show = await gpu.drawKernel({ label: 'show', code: showWgsl, bindings: { view: camera, balls: ballBuffer, cleaned: shown().view, geometry: clean.geometry.view } });

let frames = 0;
function render(frame: sint3d.Frame): void {
  tracing.write(0, { frame: frames++ });
  frame.compute(trace, Math.ceil(width / 8), Math.ceil(height / 8));
  clean.run(frame);
  const pass = frame.pass({ label: 'main' });
  pass.draw(show, 3);
  pass.end();
}

for (let i = 0; i < WARMUP; i++) gpu.submit(render);

const raw = await clean.noisy.read();
const result = await clean.result.read();
const kinds = await clean.geometry.read();
function patch(image: sint3d.Texels, x0: number, y0: number, n: number): { mean: number[]; noise: number } | undefined {
  const mean = [0, 0, 0];
  let square = 0;
  for (let y = y0; y < y0 + n; y++) {
    for (let x = x0; x < x0 + n; x++) {
      const at = (y * image.width + x) * 4;
      if (kinds.data[at + 3] !== 0 || kinds.data[at]! <= 0) return undefined;
      for (let c = 0; c < 3; c++) mean[c]! += image.data[at + c]! / (n * n);
      square += image.data[at + 1]! ** 2 / (n * n);
    }
  }
  return { mean, noise: Math.sqrt(Math.max(square - mean[1]! ** 2, 0)) / mean[1]! };
}
const at = (x: number, y: number): [number, number] => [Math.round(width / 2 + ((x - 128) * height) / 256), Math.round(height / 2 + ((y - 128) * height) / 256)];
const [[openX, openY], [shadeX, shadeY]] = [at(10, 56), at(116, 147)];
const inside = openX >= 0 && openX + 12 <= width && openY >= 0 && openY + 12 <= height;
const open = inside ? patch(result, openX, openY, 12) : undefined;
const coarse = height < 224;
let under: ReturnType<typeof patch>;
const reach = Math.max(2, Math.round((4 * height) / 256));
for (let dy = -reach; inside && !coarse && dy <= reach; dy++) {
  for (let dx = -reach; dx <= reach; dx++) {
    const p = patch(result, shadeX + dx, shadeY + dy, 2);
    if (p && (!under || p.mean[1]! < under.mean[1]!)) under = p;
  }
}
if (inside && (!open || (!under && !coarse))) throw new Error('the patches picked for the checks are not on the floor');
let noisiest = { x: 0, y: 0, noise: 0 };
for (let y = 0; y + 8 <= raw.height; y += 8) {
  for (let x = 0; x + 8 <= raw.width; x += 8) {
    const noise = patch(raw, x, y, 8)?.noise ?? 0;
    if (noise > noisiest.noise) noisiest = { x, y, noise };
  }
}
const calmed = patch(result, noisiest.x, noisiest.y, 8)!.noise;
const round = (v: number): number => Math.round(v * 1000) / 1000;
if (!open) console.log(`checks skipped: the open-floor patch is outside this ${width}x${height} trace`);
else {
  console.log(`open floor: sky [${SKY.join(', ')}], denoised [${open.mean.map(round).join(', ')}]; under the big ball ${under ? `[${under.mean.map(round).join(', ')}]` : `not checked at this ${width}x${height} trace`}; noisiest floor patch (${noisiest.x}, ${noisiest.y}): ${round(noisiest.noise)} traced, ${round(calmed)} denoised`);
  for (let c = 0; c < 3; c++) {
    if (Math.abs(open.mean[c]! / SKY[c]! - 1) > 0.03) throw new Error(`open floor: denoised light [${open.mean.join(', ')}] should be the sky colour [${SKY.join(', ')}] within 3%`);
  }
  if (under && !(under.mean[1]! < 0.5 * SKY[1])) throw new Error(`under the big ball: light [${under.mean.join(', ')}], expected less than half the sky`);
  if (!(noisiest.noise > 0.5 && calmed < noisiest.noise * 0.2)) throw new Error(`noisiest floor patch: noise ${noisiest.noise} traced, ${calmed} denoised, expected less than a fifth after denoising`);
}

const GLOW = 2;
const glow = [...balls[GLOW]!.center] as [number, number, number];
const goal = [...glow] as [number, number, number];
const view = orbit(document.querySelector('canvas')!, {
  eye: [...lens.eye],
  target: [...lens.target],
  fovY: lens.fovY,
  pitch: [0.12, 1.2],
  spin: 0.3,
  onClick: (ray) => {
    const p = hitPlane(ray, 0);
    if (!p) return;
    const r = balls[GLOW]!.radius;
    let [x, z] = [p[0], p[2]];
    const far = Math.hypot(x, z);
    if (far > 2.6) [x, z] = [(x * 2.6) / far, (z * 2.6) / far];
    for (const [i, b] of balls.entries()) {
      if (i === GLOW) continue;
      const dx = x - b.center[0], dz = z - b.center[2];
      const d = Math.hypot(dx, dz), min = Math.sqrt((b.radius + r) ** 2 - (b.center[1] - r) ** 2) || 0;
      if (d < min) [x, z] = d > 1e-4 ? [b.center[0] + (dx / d) * min, b.center[2] + (dz / d) * min] : [b.center[0] + min, b.center[2]];
    }
    goal[0] = x;
    goal[2] = z;
  },
});

let aspect = 0;
gpu.frame((frame) => {
  if (frame.width >> 1 !== width || frame.height >> 1 !== height) {
    width = frame.width >> 1;
    height = frame.height >> 1;
    clean.resize(width, height);
    trace.bind({ geometryOut: clean.geometry.view, noisyOut: clean.noisy.view });
    show.bind({ cleaned: shown().view, geometry: clean.geometry.view });
  }
  if (frame.width / frame.height !== aspect) {
    aspect = frame.width / frame.height;
    view.fovY = fitFovY(lens.fovY, aspect);
  }
  camera.set(0, { eye: view.update(frame.dt), target: view.target, fovY: view.fovY });
  const k = Math.min(1, frame.dt * 3);
  if (Math.hypot(goal[0] - glow[0], goal[2] - glow[2]) > 1e-4) {
    glow[0] += (goal[0] - glow[0]) * k;
    glow[2] += (goal[2] - glow[2]) * k;
    ballBuffer.write(GLOW, { center: glow });
  }
  render(frame);
});
