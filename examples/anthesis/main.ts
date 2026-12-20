// Anthesis. A flower grown from a name. Each petal is a parametric surface computed in the vertex shader and unfolds from the bud on springs in a compute kernel; three archetypes blend and every gene mutates, so every name grows a different flower. Once it is fully open, vortex rings carry its pollen away, casting faint shadows on the petals; the music is generated from the petal arrangement. Drag to turn, click the flower for a puff of pollen, move the pointer to stir the air, type a name or press Space for the next flower.
// Example code for sint3d, MIT licence. https://sint3d.com/examples/anthesis/
import * as sint3d from 'sint3d';
import { orbit } from '../shared/orbit.ts';
import { BLOOM_AT, STEM_SECONDS, plant, random, type FlowerRow, type Plant, type Rgb } from './genome.ts';
import { drawWgsl, growWgsl, structsWgsl } from './organ.ts';
import { RINGS, STEM_POINTS, flowWgsl, moteShadowWgsl, motesWgsl, simWgsl } from './pollen.ts';
import { blurWgsl, brightWgsl, cocWgsl, defocusWgsl, finishWgsl } from './post.ts';
import { createScore } from './score.ts';
import { createUi } from './ui.ts';

const query = new URLSearchParams(location.search);
const AT = Number(query.get('at') ?? 3.6);
const FIELD = Math.min(1900, Number(query.get('field') ?? 28));
const MOTES = Number(query.get('motes') ?? 98304);
const POLLEN = Math.floor(MOTES / 3);
const POST = query.get('post') !== '0';
const HELIX = query.get('helix') === '1';
const COLORS = query.get('palette') === 'any' ? 'any' : 'brand';
const HDR = 'rgba16float' as const;
const HERO_GRID: [number, number] = [16, 22];
const FIELD_GRID: [number, number] = [6, 9];
const HERO_SLOTS = 3;
const HERO_ORGANS = 512;
const FIELD_ORGANS = 40;
const MAX_FLOWERS = HERO_SLOTS + FIELD;
const MAX_ORGANS = HERO_SLOTS * HERO_ORGANS + FIELD * FIELD_ORGANS;

const canvas = document.querySelector('canvas')!;
const gpu = await sint3d.init(canvas, { dev: true });
const { width, height } = gpu.canvas;

const fovFor = (aspect: number): number => 2 * Math.atan(Math.tan((15 * Math.PI) / 180) * Math.max(1, 0.85 / aspect));
const FOV_Y = fovFor(width / height);
const START_TARGET: [number, number, number] = [0.04, 0.88, 0.2];
const [camDistance, camYaw, camPitch] = (query.get('cam') ?? '2.95,11,7').split(',').map(Number) as [number, number, number];
const START_EYE: [number, number, number] = [
  START_TARGET[0] + camDistance * Math.cos((camPitch * Math.PI) / 180) * Math.sin((camYaw * Math.PI) / 180),
  START_TARGET[1] + camDistance * Math.sin((camPitch * Math.PI) / 180),
  START_TARGET[2] + camDistance * Math.cos((camPitch * Math.PI) / 180) * Math.cos((camYaw * Math.PI) / 180),
];
const camera = sint3d.camera(gpu, { label: 'camera', fovY: FOV_Y, near: 0.1, far: 40, eye: START_EYE, target: START_TARGET });

const stage = gpu.buffer({ label: 'stage', wgsl: structsWgsl, struct: 'Stage', usage: 'uniform' });
const flowers = gpu.buffer({ label: 'flowers', wgsl: structsWgsl, struct: 'Flower', usage: 'storage', count: MAX_FLOWERS });
const organs = gpu.buffer({ label: 'organs', wgsl: structsWgsl, struct: 'Organ', usage: 'storage', count: MAX_ORGANS });
const frames = gpu.buffer({ label: 'frames', wgsl: structsWgsl, struct: 'Frame', usage: 'storage', count: MAX_FLOWERS * 5 });
const poses = gpu.buffer({ label: 'poses', wgsl: structsWgsl, struct: 'Pose', usage: 'storage', count: MAX_ORGANS });
const heroBatch = gpu.buffer({ label: 'hero batch', wgsl: structsWgsl, struct: 'Batch', usage: 'uniform' });
const fieldBatch = gpu.buffer({ label: 'field batch', wgsl: structsWgsl, struct: 'Batch', usage: 'uniform' });
heroBatch.write(0, { first: 0, dim: 1 });
fieldBatch.write(0, { first: HERO_SLOTS * HERO_ORGANS, dim: 0.085 });
const flow = gpu.buffer({ label: 'flow', wgsl: flowWgsl, struct: 'Flow', usage: 'uniform' });
const motes = gpu.buffer({ label: 'motes', wgsl: flowWgsl, struct: 'Mote', usage: 'storage', count: MOTES });

function gridIndices([cols, rows]: [number, number]): Uint16Array {
  const data = new Uint16Array(cols * rows * 6);
  let k = 0;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i;
      const b = a + 1;
      const c = a + cols + 1;
      const d = c + 1;
      data.set([a, b, c, b, d, c], k);
      k += 6;
    }
  }
  return data;
}
const heroGrid = gpu.indices({ label: 'hero grid', data: gridIndices(HERO_GRID) });
const fieldGrid = gpu.indices({ label: 'field grid', data: gridIndices(FIELD_GRID) });


const SHADOW = 2048;
const shadow = gpu.target({ label: 'shadow', width: SHADOW, height: SHADOW, format: 'rgba8unorm' });
const scene = gpu.target({ label: 'scene', width, height, format: HDR, samples: 4 });
const sharp = gpu.target({ label: 'defocused', width, height, format: HDR });
const quarter = { width: Math.max(1, Math.floor(width / 4)), height: Math.max(1, Math.floor(height / 4)) };
const bloomA = gpu.target({ label: 'bloom a', width: quarter.width, height: quarter.height, format: HDR });
const bloomB = gpu.target({ label: 'bloom b', width: quarter.width, height: quarter.height, format: HDR });
const linearPick = gpu.sampler({ label: 'linear pick' });

const growBindings = { stage, flowers, organs, frames, poses };
const growFrames = await gpu.computeKernel({ label: 'grow frames', code: growWgsl, entry: 'placeFrames', bindings: { stage, flowers, frames } });
const growPoses = await gpu.computeKernel({ label: 'grow poses', code: growWgsl, entry: 'settlePoses', bindings: { stage, organs, frames, poses } });
const advect = await gpu.computeKernel({ label: 'advect motes', code: simWgsl, bindings: { stage, flow, flowers, organs, frames, poses, motes } });

const shadowDraw = await gpu.drawKernel({
  label: 'organs shadow', code: drawWgsl(...HERO_GRID, sint3d.viewWgsl, sint3d.colorWgsl, true), bindings: { ...growBindings, batch: heroBatch },
  depth: 'test-write', indices: heroGrid, format: 'rgba8unorm',
});
const shadowPick = gpu.sampler({ label: 'shadow pick', compare: 'less' });
const heroDraw = await gpu.drawKernel({
  label: 'organs hero', code: drawWgsl(...HERO_GRID, sint3d.viewWgsl, sint3d.colorWgsl, false),
  bindings: { view: camera, ...growBindings, batch: heroBatch, shadowMap: shadow.depthView, shadowPick, pollenShade: shadow.view, softPick: linearPick },
  depth: 'test-write', indices: heroGrid, format: HDR, samples: 4,
});
const fieldDraw = await gpu.drawKernel({
  label: 'organs field', code: drawWgsl(...FIELD_GRID, sint3d.viewWgsl, sint3d.colorWgsl, false),
  bindings: { view: camera, ...growBindings, batch: fieldBatch, shadowMap: shadow.depthView, shadowPick, pollenShade: shadow.view, softPick: linearPick },
  depth: 'test-write', indices: fieldGrid, format: HDR, samples: 4,
});

const backdropWgsl = /* wgsl */ `
${structsWgsl}
${sint3d.viewWgsl}
@group(0) @binding(0) var<uniform> stage: Stage;
@group(0) @binding(1) var<uniform> view: Sint3dView;
struct Varyings { @builtin(position) position: vec4f, @location(0) uv: vec2f }
@vertex
fn vertex(@builtin(vertex_index) index: u32) -> Varyings {
  let p = vec2f(f32(index & 1u) * 4.0 - 1.0, f32(index >> 1u) * 4.0 - 1.0);
  return Varyings(vec4f(p, 1.0, 1.0), p);
}
@fragment
fn fragment(in: Varyings) -> @location(0) vec4f {
  let aspect = view.viewport.z / view.viewport.w;
  let at = view.viewProj * vec4f(0.0, 1.05, -1.2, 1.0);
  let center = at.xy / max(at.w, 0.1);
  let d = length((in.uv - center) * vec2f(aspect, 1.0)) * 0.62;
  let ink = vec3f(0.0042, 0.0042, 0.0047);
  let glow = stage.glowColor * (exp(-d * d * 2.0) * 0.15 + exp(-d * d * 10.0) * 0.16);
  let ray = normalize((vec4f(in.uv.x * aspect / view.proj[1][1], in.uv.y / view.proj[1][1], -1.0, 0.0) * view.view).xyz);
  let ground = smoothstep(0.02, -0.5, ray.y);
  return vec4f((ink + glow) * (1.0 - 0.75 * ground) * stage.exposure, 1.0);
}`;
const backdrop = await gpu.drawKernel({ label: 'backdrop', code: backdropWgsl, bindings: { stage, view: camera }, depth: 'always', format: HDR, samples: 4 });

const TAPS = 28;
const cocMap = gpu.target({ label: 'coc', width, height, format: HDR });
const coc = await gpu.drawKernel({ label: 'coc', code: cocWgsl(sint3d.viewWgsl), bindings: { view: camera, stage, depth: scene.depthView }, format: HDR });
const defocus = await gpu.drawKernel({ label: 'defocus', code: defocusWgsl(TAPS), bindings: { image: scene.view, blur: cocMap.view }, format: HDR });
const moteDraw = await gpu.drawKernel({
  label: 'motes', code: motesWgsl(sint3d.viewWgsl), bindings: { view: camera, stage, flow, motes, flowers, depth: scene.depthView, shadowMap: shadow.depthView }, blend: 'additive', format: HDR,
});
const moteShadow = await gpu.drawKernel({ label: 'motes shadow', code: moteShadowWgsl, bindings: { stage, flow, motes }, depth: 'test', blend: 'additive', format: 'rgba8unorm' });
const across = gpu.buffer({ label: 'blur across', wgsl: blurWgsl, struct: 'Axis', usage: 'uniform' });
const down = gpu.buffer({ label: 'blur down', wgsl: blurWgsl, struct: 'Axis', usage: 'uniform' });
across.write(0, { step: [1, 0] });
down.write(0, { step: [0, 1] });
const bright = await gpu.drawKernel({ label: 'bright', code: brightWgsl, bindings: { image: sharp.view, pick: linearPick }, format: HDR });
const blurX = await gpu.drawKernel({ label: 'blur x', code: blurWgsl, bindings: { axis: across, image: bloomA.view, pick: linearPick }, format: HDR });
const blurY = await gpu.drawKernel({ label: 'blur y', code: blurWgsl, bindings: { axis: down, image: bloomB.view, pick: linearPick }, format: HDR });
const finish = await gpu.drawKernel({ label: 'finish', code: finishWgsl(sint3d.colorWgsl), bindings: { stage, image: sharp.view, bloom: bloomA.view, pick: linearPick } });


const linear = (c: Rgb): Rgb => c.map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)) as Rgb;
const rgba = (c: Rgb): number[] => [c[0], c[1], c[2], 1];
const BLANK_ORGAN = {
  flower: 0, kind: 0, node: 0, seed: 0, theta: 0, radius: 0, lift: 0, rank: 0, extent: 0, width: 0, widest: 0.5, tip: 0.5, notch: 0, claw: 0, ruffle: 0, ruffleFreq: 0,
  openBase: 0, openTip: 0, budBase: 0, budTip: 0, cupOpen: 0, cupBud: 0, curve: 1, twist: 0, delay: 0, duration: 1, fold: 0, tone: 0, budLength: 0, spin: 0, anther: 0, fall: 0, fringe: 0, teeth: 0, tint: 0, spare: 0,
};

function writeFlower(p: Plant, tint?: (c: Rgb) => Rgb): void {
  const t = tint ?? ((c: Rgb) => c);
  const f = p.flower;
  flowers.write(p.organs[0]!.flower, {
    root: f.root, birth: f.birth, lean: f.lean, height: f.height, bendBase: f.bendBase, bendTip: f.bendTip, curve: f.curve, rate: f.rate,
    girth: f.girth, size: f.size, seed: f.seed, shed: f.shed, nodes: f.nodes, marks: f.marks,
    throat: rgba(t(p.palette.throat)), mid: rgba(t(p.palette.mid)), tip: rgba(t(p.palette.tip)), vein: rgba(t(p.palette.vein)), anther: rgba(t(p.palette.anther)), leaf: rgba(t(p.palette.leaf)),
  });
}

function sow(p: Plant, firstOrgan: number, capacity: number, tint?: (c: Rgb) => Rgb): void {
  writeFlower(p, tint);
  organs.fill((i) => {
    const row = p.organs[i - firstOrgan];
    if (!row) return BLANK_ORGAN;
    const { length, ...rest } = row;
    return { ...rest, extent: length };
  }, firstOrgan, capacity);
  poses.fill(() => ({ open: 0, openSpeed: 0, flutter: 0, flutterSpeed: 0 }), firstOrgan, capacity);
}

function spine(s: number, phi0: number, phi1: number, curve: number): [number, number, number] {
  const h = s / 8;
  let x = 0;
  let y = 0;
  for (let i = 0; i < 8; i++) {
    const phi = phi0 + (phi1 - phi0) * ((i + 0.5) * h) ** curve;
    x += Math.sin(phi) * h;
    y += Math.cos(phi) * h;
  }
  return [x, y, phi0 + (phi1 - phi0) * Math.max(s, 1e-5) ** curve];
}
const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
interface Standing { grow: number; tau: number; phi1: number; length: number; head: [number, number, number]; axis: [number, number, number] }
function standing(f: FlowerRow, now: number): Standing {
  const tau = (now - f.birth) * f.rate;
  const alive = f.shed >= 0 ? 1 - smoothstep(f.shed + 0.9, f.shed + 3.3, now) : 1;
  const grow = (1 - (1 - Math.min(1, Math.max(0, tau / STEM_SECONDS))) ** 2.6) * alive;
  const phi1 = f.bendBase + (f.bendTip - f.bendBase) * grow ** f.curve;
  const length = f.height * grow;
  const [r, a, phi] = spine(1, f.bendBase, phi1, f.curve);
  return {
    grow, tau, phi1, length,
    head: [f.root[0] + f.lean[0] * r * length, f.root[1] + a * length, f.root[2] + f.lean[2] * r * length],
    axis: [Math.sin(phi) * f.lean[0], Math.cos(phi), Math.sin(phi) * f.lean[2]],
  };
}
function stemPoint(f: FlowerRow, s: Standing, at: number): [number, number, number] {
  const [r, a] = spine(at, f.bendBase, s.phi1, f.curve);
  return [f.root[0] + f.lean[0] * r * s.length, f.root[1] + a * s.length, f.root[2] + f.lean[2] * r * s.length];
}

const FACING: [number, number] = [0.2, 0.98];
let slot = 0;
function plantHero(seed: string, birth: number, forced: boolean): Plant {
  const p = plant(seed, {
    index: slot, root: [0, 0, 0], birth, size: 1, facing: FACING, budget: HERO_ORGANS - 48,
    archetype: forced ? (query.get('kind') ?? undefined) : undefined,
    palette: forced ? (query.get('palette') ?? (query.has('seed') ? undefined : 'signal')) : undefined,
    colors: COLORS,
  });
  sow(p, slot * HERO_ORGANS, HERO_ORGANS);
  slot = (slot + 1) % HERO_SLOTS;
  return p;
}
let hero = plantHero(query.get('seed') ?? 'sint3d', -AT, true);
console.log(`anthesis seed=${hero.seed} ${hero.archetypes.join('×')} blend=${hero.blend.toFixed(2)} palette=${hero.palette.name} organs=${hero.organs.length} field=${FIELD} motes=${MOTES}`);

const grey = (c: Rgb): Rgb => {
  const l = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
  return [l * 0.9 + c[0] * 0.1, l * 0.9 + c[1] * 0.1, l * 0.92 + c[2] * 0.08];
};
{
  const r = random('garden');
  const wide = FIELD > 200;
  for (let i = 0; i < FIELD; i++) {
    const t = (i + 0.5) / Math.max(FIELD, 1);
    const far = 1.25 + 7.5 * Math.sqrt(t) * (wide ? Math.sqrt(FIELD / 200) : 1);
    const angle = Math.PI + (r(`angle.${i}`) - 0.5) * 2 * Math.PI * (wide ? 0.98 : 0.62);
    const root: [number, number, number] = [Math.sin(angle) * far * 1.25, 0, Math.cos(angle) * far + 0.2];
    const toward = Math.hypot(root[0] - 0.3, root[2] - 3) || 1;
    const p = plant(`garden/${i}`, {
      index: HERO_SLOTS + i, root, birth: -AT - 4 + far * 0.55 + r(`birth.${i}`) * 0.6, size: 0.62 + 0.4 * r(`size.${i}`),
      facing: [(0.3 - root[0]) / toward, (3 - root[2]) / toward], budget: FIELD_ORGANS - 12, palette: 'signal',
    });
    sow(p, HERO_SLOTS * HERO_ORGANS + i * FIELD_ORGANS, FIELD_ORGANS, grey);
  }
}


const normalize = (v: number[]): [number, number, number] => {
  const l = Math.hypot(...v) || 1;
  return [v[0]! / l, v[1]! / l, v[2]! / l];
};
const KEY = normalize([-0.42, 0.78, 0.55]);
const RIM = normalize([0.5, 0.25, -0.85]);
function shadowMatrix(at: [number, number, number]): Float32Array {
  const span = 1.15;
  const eye: [number, number, number] = [at[0] + KEY[0] * 4, at[1] + KEY[1] * 4, at[2] + KEY[2] * 4];
  const near = 1;
  const far = 7;
  const ortho = new Float32Array([1 / span, 0, 0, 0, 0, 1 / span, 0, 0, 0, 0, -1 / (far - near), 0, 0, 0, -near / (far - near), 1]);
  return sint3d.mat4.multiply(ortho, sint3d.mat4.lookAt(eye, at, [0, 1, 0]));
}


interface Ring { center: [number, number, number]; axis: [number, number, number]; radius: number; strength: number }
const puffs: Ring[] = [];
const CORE = 0.045;
let antherBurst = 0;
let nextPuff = Infinity;
const score = createScore();
function puff(now: number, strength: number): void {
  const s = standing(hero.flower, now);
  if (s.tau < hero.bloomStart + hero.bloomSpan - 0.4 || hero.flower.shed >= 0) return;
  if (puffs.length >= RINGS - 1) puffs.shift();
  puffs.push({ center: [s.head[0] + s.axis[0] * 0.06, s.head[1] + s.axis[1] * 0.06, s.head[2] + s.axis[2] * 0.06], axis: s.axis, radius: 0.085, strength });
  antherBurst = Math.max(antherBurst, (0.32 * strength) / 0.2);
  score.puff();
}


let time = 0;
let gust: [number, number, number] = [0, 0, 0];
let eyeNow: [number, number, number] = START_EYE;
const look = orbit(canvas, {
  eye: START_EYE, target: START_TARGET, fovY: FOV_Y, pitch: [-0.3, 1.35], zoom: [0.3, 1.7], spin: query.has('cam') ? 0 : 0.045,
  onClick: () => {
    score.start();
    puff(time, 0.2);
  },
});
let pointer: { x: number; y: number } | undefined;
canvas.addEventListener('pointermove', (event) => { pointer = { x: event.clientX, y: event.clientY }; });
canvas.addEventListener('pointerleave', () => { pointer = undefined; });
const WIND_RADIUS = 0.2;
const WIND_MAX = 1.6;
let windPoint: [number, number, number] | undefined;
let windVelocity: [number, number, number] = [0, 0, 0];
let windRay = { origin: START_EYE, direction: [0, 0, -1] as [number, number, number], at: 3 };

const chain = random('anthesis/sequence');
let sequence = 0;
const ONSETS = ['', 'b', 'c', 'd', 'f', 'l', 'm', 'n', 'r', 's', 't', 'v', 'z', 'br', 'cl', 'fl', 'gl', 'th', 'sh', 'ph', 'st', 'h', 'k', 'w'];
const VOWELS = ['a', 'e', 'i', 'o', 'u', 'ia', 'ea', 'io', 'ae', 'a', 'e', 'i', 'o'];
const CODAS = ['', '', '', '', 'n', 'l', 'r', 's', 'm'];
function nextName(): string {
  const at = <T>(list: readonly T[], label: string): T => list[Math.floor(chain(`name.${sequence}.${label}`) * list.length)]!;
  const syllables = 2 + (chain(`name.${sequence}.count`) < 0.45 ? 1 : 0);
  let name = '';
  for (let k = 0; k < syllables; k++) name += at(ONSETS, `onset.${k}`) + at(VOWELS, `vowel.${k}`) + (k === syllables - 1 ? at(CODAS, 'coda') : '');
  sequence++;
  return name;
}
let lastSow = -Infinity;
function regrow(seed: string): void {
  if (time - lastSow < 1.1) return;
  lastSow = time;
  hero.flower.shed = time;
  writeFlower(hero);
  hero = plantHero(seed, time + 0.9, false);
  puffs.length = 0;
  antherBurst = 0;
  nextPuff = Infinity;
  ui.describe(hero);
  score.plant(hero, 0.9);
}
const ui = createUi({
  enabled: query.get('ui') !== '0',
  seed: hero.seed,
  onSeed: (seed) => { score.start(); regrow(seed); },
  onNext: () => { score.start(); const name = nextName(); ui.setSeed(name); regrow(name); },
  onSound: () => score.toggle(),
});
ui.describe(hero);
score.plant(hero, -AT);
window.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLInputElement) return;
  if (event.code === 'Space') {
    event.preventDefault();
    score.start();
    const name = nextName();
    ui.setSeed(name);
    regrow(name);
  }
});


let first = true;
let tick = 0;
let headSmooth: [number, number, number] | undefined;
const shadowProj = shadowMatrix(standing({ ...hero.flower, birth: -100 }, 0).head);

let shape = [width, height];
function resize(w: number, h: number): void {
  shape = [w, h];
  for (const target of [scene, sharp, cocMap]) target.resize(w, h);
  bloomA.resize(Math.max(1, Math.floor(w / 4)), Math.max(1, Math.floor(h / 4)));
  bloomB.resize(bloomA.width, bloomA.height);
  coc.bind({ depth: scene.depthView });
  defocus.bind({ image: scene.view, blur: cocMap.view });
  moteDraw.bind({ depth: scene.depthView });
  bright.bind({ image: sharp.view });
  blurX.bind({ image: bloomA.view });
  blurY.bind({ image: bloomB.view });
  finish.bind({ image: sharp.view, bloom: bloomA.view });
  look.fovY = fovFor(w / h);
}

gpu.frame((frame) => {
  if (frame.width !== shape[0] || frame.height !== shape[1]) resize(frame.width, frame.height);
  time = frame.time;
  const dt = Math.min(frame.dt, 1 / 30);
  const s = standing(hero.flower, time);
  const bloom = s.tau - BLOOM_AT;

  const aim: [number, number, number] = [s.head[0] * 0.6 + 0.01, Math.max(0.42, s.head[1] - 0.15 + 0.04 * smoothstep(0, 4, bloom)), s.head[2] * 0.6];
  headSmooth = headSmooth ? (headSmooth.map((v, i) => v + (aim[i]! - v) * (1 - Math.exp(-dt * 1.6))) as [number, number, number]) : aim;
  look.target[0] = headSmooth[0];
  look.target[1] = headSmooth[1];
  look.target[2] = headSmooth[2];
  eyeNow = look.update(frame.dt);
  camera.set(0, { eye: eyeNow, target: look.target, fovY: look.fovY });
  const focus = Math.hypot(eyeNow[0] - s.head[0], eyeNow[1] - s.head[1], eyeNow[2] - s.head[2]);

  let raw: [number, number, number] = [0, 0, 0];
  if (pointer && !look.dragging) {
    const ray = look.ray(pointer.x, pointer.y);
    const forward = normalize([look.target[0] - eyeNow[0], look.target[1] - eyeNow[1], look.target[2] - eyeNow[2]]);
    const depth = (s.head[0] - eyeNow[0]) * forward[0] + (s.head[1] - eyeNow[1]) * forward[1] + (s.head[2] - eyeNow[2]) * forward[2];
    const at = depth / Math.max(0.2, ray.direction[0] * forward[0] + ray.direction[1] * forward[1] + ray.direction[2] * forward[2]);
    const point: [number, number, number] = [ray.origin[0] + ray.direction[0] * at, ray.origin[1] + ray.direction[1] * at, ray.origin[2] + ray.direction[2] * at];
    if (windPoint && frame.dt > 0) {
      raw = [(point[0] - windPoint[0]) / frame.dt, (point[1] - windPoint[1]) / frame.dt, (point[2] - windPoint[2]) / frame.dt];
      const speed = Math.hypot(...raw);
      if (speed > WIND_MAX) raw = [(raw[0] * WIND_MAX) / speed, (raw[1] * WIND_MAX) / speed, (raw[2] * WIND_MAX) / speed];
    }
    windPoint = point;
    windRay = { origin: ray.origin, direction: ray.direction, at };
  } else {
    windPoint = undefined;
  }
  const follow = 1 - Math.exp(-dt / 0.09);
  windVelocity = [windVelocity[0] + (raw[0] - windVelocity[0]) * follow, windVelocity[1] + (raw[1] - windVelocity[1]) * follow, windVelocity[2] + (raw[2] - windVelocity[2]) * follow];
  const toHead: [number, number, number] = [s.head[0] - windRay.origin[0], s.head[1] - windRay.origin[1], s.head[2] - windRay.origin[2]];
  const along = toHead[0] * windRay.direction[0] + toHead[1] * windRay.direction[1] + toHead[2] * windRay.direction[2];
  const off = Math.hypot(toHead[0] - windRay.direction[0] * along, toHead[1] - windRay.direction[1] * along, toHead[2] - windRay.direction[2] * along);
  const nearHead = Math.exp(-(off * off) / (0.42 * 0.42)) * 0.16;
  gust = [windVelocity[0] * nearHead, windVelocity[1] * nearHead, windVelocity[2] * nearHead];

  stage.write(0, {
    time, dt: frame.dt, snap: first ? 1 : 0, organs: MAX_ORGANS,
    gust, flowers: MAX_FLOWERS,
    keyDir: KEY, breeze: 1,
    keyColor: [1.0, 0.95, 0.86], focus,
    rimDir: RIM, aperture: POST ? 0.075 : 0,
    rimColor: [0.62, 0.72, 0.9], exposure: 1,
    skyColor: [0.15, 0.17, 0.21], grain: 0.018,
    groundColor: [0.06, 0.05, 0.045], hero: hero.organs[0]!.flower,
    glowColor: linear(hero.palette.glow), fade: 0,
    shadowProj,
    windOrigin: windRay.origin, windRadius: WIND_RADIUS, windDir: windRay.direction, windAt: windRay.at, windVelocity, windDepth: 0.9,
  });

  const growing = 1 - smoothstep(STEM_SECONDS - 0.4, STEM_SECONDS + 2.5, s.tau);
  const stemStrength = s.tau > 0 ? 0.012 + 0.04 * growing : 0;
  const stem: number[][] = [];
  for (let i = 0; i < STEM_POINTS; i++) {
    const p = stemPoint(hero.flower, s, i / (STEM_POINTS - 1));
    stem.push([p[0], p[1], p[2], i < STEM_POINTS - 1 && s.length > 0.02 ? stemStrength : 0]);
  }
  const opened = smoothstep(0, 4.5, bloom);
  const tipRadius = 0.085 + 0.29 * opened;
  const tipStrength = HELIX && s.tau > 0.05 && hero.flower.shed < 0 ? 0.022 * smoothstep(0.05, 0.5, s.tau) * (1 - 0.8 * opened) : 0;
  const ringCenter: number[][] = [[s.head[0] - s.axis[0] * 0.03, s.head[1] - s.axis[1] * 0.03, s.head[2] - s.axis[2] * 0.03, tipRadius]];
  const ringAxis: number[][] = [[...s.axis, tipStrength]];
  for (const ring of puffs) {
    const speed = (ring.strength / (4 * Math.PI * ring.radius)) * (Math.log((8 * ring.radius) / CORE) - 0.25);
    ring.center = [ring.center[0] + ring.axis[0] * speed * dt, ring.center[1] + ring.axis[1] * speed * dt, ring.center[2] + ring.axis[2] * speed * dt];
    ring.radius += 0.035 * dt;
    ring.strength *= Math.exp(-0.42 * dt);
  }
  while (puffs.length && puffs[0]!.strength < 0.012) puffs.shift();
  for (let i = 0; i < RINGS - 1; i++) {
    const ring = puffs[i];
    ringCenter.push(ring ? [...ring.center, ring.radius] : [0, 0, 0, 1]);
    ringAxis.push(ring ? [...ring.axis, ring.strength] : [0, 1, 0, 0]);
  }
  antherBurst *= Math.exp(-dt * 3.2);
  const full = hero.bloomStart + hero.bloomSpan;
  const fromCore = HELIX && s.tau > 0.05 && hero.flower.shed < 0 ? 0.075 * (1 - smoothstep(0.2, 2.6, bloom)) : 0;
  const fromAnther = hero.flower.shed < 0 ? 0.006 * smoothstep(full, full + 1.5, s.tau) + antherBurst : 0;
  if (s.tau > full + 0.3 && nextPuff === Infinity) nextPuff = time;
  if (time >= nextPuff && hero.flower.shed < 0) {
    puff(time, 0.16);
    nextPuff = time + 7 + 3 * chain(`puff.${tick}`);
  }
  flow.write(0, {
    stem, ringCenter, ringAxis, head: [...s.head, fromAnther], axis: [...s.axis, fromCore],
    count: MOTES, pollen: POLLEN, organFirst: hero.organs[0]!.flower * HERO_ORGANS + hero.pollen.first, organCount: hero.pollen.count,
    tick, drift: 0.022, core: CORE, reset: first ? 1 : 0, birthAt: hero.pollenAt,
  });
  score.update(time, s.tau, hero.flower.shed >= 0);

  frame.compute(growFrames, Math.ceil(MAX_FLOWERS / 64));
  frame.compute(growPoses, Math.ceil(MAX_ORGANS / 64));
  frame.compute(advect, Math.ceil(MOTES / 64));
  first = false;
  tick++;

  const shade = frame.pass({ label: 'shadow', target: shadow, clear: [0, 0, 0, 1], depth: 'clear' });
  shade.draw(shadowDraw, heroGrid.count, HERO_SLOTS * HERO_ORGANS);
  shade.draw(moteShadow, 6, POLLEN);
  shade.end();

  const main = frame.pass({ label: 'scene', target: scene, clear: [0, 0, 0, 1], depth: 'clear' });
  main.draw(backdrop, 3);
  main.draw(heroDraw, heroGrid.count, HERO_SLOTS * HERO_ORGANS);
  if (FIELD > 0) main.draw(fieldDraw, fieldGrid.count, FIELD * FIELD_ORGANS);
  main.end();

  const circles = frame.pass({ label: 'coc', target: cocMap });
  circles.draw(coc, 3);
  circles.end();
  const blurred = frame.pass({ label: 'defocus', target: sharp });
  blurred.draw(defocus, 3);
  blurred.draw(moteDraw, 6, MOTES);
  blurred.end();

  const b0 = frame.pass({ label: 'bright', target: bloomA });
  b0.draw(bright, 3);
  b0.end();
  const b1 = frame.pass({ label: 'blur x', target: bloomB });
  b1.draw(blurX, 3);
  b1.end();
  const b2 = frame.pass({ label: 'blur y', target: bloomA });
  b2.draw(blurY, 3);
  b2.end();

  const out = frame.pass({ label: 'finish' });
  out.draw(finish, 3);
  out.end();
});
