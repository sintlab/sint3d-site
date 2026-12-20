//

export type Rgb = [number, number, number];

export const KIND = { petal: 0, sepal: 1, stamen: 2, leaf: 3, stem: 4, floret: 5, pistil: 6 } as const;
export const FRAMES = 5;

const DEG = Math.PI / 180;
const GOLDEN = Math.PI * (3 - Math.sqrt(5)); // 137.508°


function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;
  return h >>> 0;
}

export interface Random {
  (label: string): number;
  range(label: string, low: number, high: number): number;
  around(label: string): number;
}

export function random(seed: string): Random {
  const base = (label: string): number => hash(`${seed}\u0000${label}`) / 4294967296;
  const fn = base as Random;
  fn.range = (label, low, high) => low + (high - low) * base(label);
  fn.around = (label) => base(label) + base(`${label}'`) - 1;
  return fn;
}


type Span = [number, number];

interface Whorl {
  count: number;
  whorl: number;
  length: Span;
  width: Span;
  widest: number;
  tip: number;
  notch: number;
  open: Span;
  recurve: Span;
  cup: Span;
  ruffle: number;
  ruffleFreq: number;
  curve: number;
  radius: Span;
  lift: Span;
  delay: Span;
  duration: number;
}

interface Archetype {
  name: string;
  petals: Whorl;
  florets: { count: number; length: Span; radius: number };
  stamens: { count: number; length: number; open: number; anther: number };
  sepals: number;
  bilateral: number;
  nod: number;
  spiral: number;
}

const ARCHETYPES: readonly Archetype[] = [
  {
    name: 'rosa',
    petals: { count: 38, whorl: 0, length: [1, 0.46], width: [0.5, 0.56], widest: 0.64, tip: 0.34, notch: 0.1, open: [80, 10], recurve: [38, -14], cup: [0.55, 1.7], ruffle: 0.07, ruffleFreq: 3, curve: 1.9, radius: [0.1, 0.015], lift: [0, 0.1], delay: [0, 2.6], duration: 3.4 },
    florets: { count: 0, length: [0, 0], radius: 0 },
    stamens: { count: 18, length: 0.2, open: 14, anther: 1 },
    sepals: 5, bilateral: 0, nod: 34, spiral: 0.9,
  },
  {
    name: 'bellis',
    petals: { count: 34, whorl: 0, length: [1, 0.86], width: [0.105, 0.115], widest: 0.62, tip: 0.5, notch: 0.06, open: [86, 74], recurve: [10, 4], cup: [0.5, 0.7], ruffle: 0.0, ruffleFreq: 2, curve: 1.3, radius: [0.2, 0.17], lift: [0, 0.02], delay: [0, 1.2], duration: 2.6 },
    florets: { count: 233, length: [0.085, 0.04], radius: 0.19 },
    stamens: { count: 0, length: 0, open: 0, anther: 0 },
    sepals: 13, bilateral: 0, nod: 38, spiral: 0.25,
  },
  {
    name: 'lilium',
    petals: { count: 6, whorl: 3, length: [1.18, 1.1], width: [0.2, 0.25], widest: 0.46, tip: 1.25, notch: 0, open: [58, 62], recurve: [82, 74], cup: [0.55, 0.6], ruffle: 0.06, ruffleFreq: 5, curve: 2.3, radius: [0.05, 0.035], lift: [0, 0.02], delay: [0, 0.8], duration: 3.8 },
    florets: { count: 0, length: [0, 0], radius: 0 },
    stamens: { count: 6, length: 0.86, open: 21, anther: 2.6 },
    sepals: 0, bilateral: 0, nod: 52, spiral: 0.35,
  },
  {
    name: 'nelumbo',
    petals: { count: 24, whorl: 0, length: [1, 0.55], width: [0.31, 0.3], widest: 0.5, tip: 0.95, notch: 0, open: [82, 16], recurve: [-18, -22], cup: [0.95, 1.3], ruffle: 0, ruffleFreq: 2, curve: 1.4, radius: [0.12, 0.05], lift: [0, 0.08], delay: [0, 2.4], duration: 3.2 },
    florets: { count: 0, length: [0, 0], radius: 0 },
    stamens: { count: 55, length: 0.24, open: 36, anther: 1.1 },
    sepals: 4, bilateral: 0, nod: 22, spiral: 0.2,
  },
  {
    name: 'papaver',
    petals: { count: 6, whorl: 3, length: [1, 0.9], width: [0.74, 0.7], widest: 0.7, tip: 0.26, notch: 0.04, open: [64, 52], recurve: [26, 18], cup: [0.5, 0.6], ruffle: 0.15, ruffleFreq: 6, curve: 1.6, radius: [0.06, 0.04], lift: [0, 0.02], delay: [0, 0.7], duration: 3.6 },
    florets: { count: 0, length: [0, 0], radius: 0 },
    stamens: { count: 72, length: 0.2, open: 48, anther: 0.9 },
    sepals: 2, bilateral: 0, nod: 30, spiral: 1.2,
  },
  {
    name: 'dahlia',
    petals: { count: 89, whorl: 0, length: [1, 0.3], width: [0.2, 0.26], widest: 0.58, tip: 0.8, notch: 0, open: [94, 8], recurve: [12, -30], cup: [1.5, 2.2], ruffle: 0, ruffleFreq: 2, curve: 1.3, radius: [0.14, 0.01], lift: [0, 0.12], delay: [0, 3.2], duration: 2.8 },
    florets: { count: 0, length: [0, 0], radius: 0 },
    stamens: { count: 0, length: 0, open: 0, anther: 0 },
    sepals: 8, bilateral: 0, nod: 40, spiral: 0.3,
  },
  {
    name: 'prunus',
    petals: { count: 5, whorl: 5, length: [1, 1], width: [0.5, 0.5], widest: 0.66, tip: 0.3, notch: 0.34, open: [78, 78], recurve: [14, 14], cup: [0.6, 0.6], ruffle: 0.03, ruffleFreq: 3, curve: 1.5, radius: [0.06, 0.06], lift: [0, 0], delay: [0, 0.5], duration: 3.0 },
    florets: { count: 0, length: [0, 0], radius: 0 },
    stamens: { count: 30, length: 0.56, open: 30, anther: 1 },
    sepals: 5, bilateral: 0, nod: 36, spiral: 0.6,
  },
  {
    name: 'tulipa',
    petals: { count: 6, whorl: 3, length: [1.12, 1.08], width: [0.4, 0.42], widest: 0.5, tip: 0.6, notch: 0, open: [20, 24], recurve: [10, 6], cup: [1.0, 1.0], ruffle: 0, ruffleFreq: 2, curve: 2.4, radius: [0.07, 0.05], lift: [0, 0.02], delay: [0, 0.5], duration: 3.8 },
    florets: { count: 0, length: [0, 0], radius: 0 },
    stamens: { count: 6, length: 0.4, open: 12, anther: 2 },
    sepals: 0, bilateral: 0, nod: 12, spiral: 0.5,
  },
  {
    name: 'orchis',
    petals: { count: 6, whorl: 3, length: [1, 0.92], width: [0.3, 0.38], widest: 0.5, tip: 0.7, notch: 0, open: [80, 72], recurve: [16, 22], cup: [0.5, 0.7], ruffle: 0.1, ruffleFreq: 5, curve: 1.6, radius: [0.05, 0.035], lift: [0, 0.02], delay: [0, 0.9], duration: 3.4 },
    florets: { count: 0, length: [0, 0], radius: 0 },
    stamens: { count: 3, length: 0.32, open: 10, anther: 1.8 },
    sepals: 0, bilateral: 0.75, nod: 74, spiral: 0.3,
  },
  {
    name: 'cosmos',
    petals: { count: 8, whorl: 8, length: [1, 1], width: [0.34, 0.34], widest: 0.7, tip: 0.3, notch: 0.16, open: [84, 84], recurve: [10, 10], cup: [0.35, 0.35], ruffle: 0.04, ruffleFreq: 8, curve: 1.4, radius: [0.13, 0.13], lift: [0, 0], delay: [0, 0.8], duration: 2.8 },
    florets: { count: 144, length: [0.09, 0.05], radius: 0.125 },
    stamens: { count: 0, length: 0, open: 0, anther: 0 },
    sepals: 8, bilateral: 0, nod: 40, spiral: 0.5,
  },
];


export interface Palette {
  name: string;
  throat: Rgb;
  mid: Rgb;
  tip: Rgb;
  vein: Rgb;
  anther: Rgb;
  leaf: Rgb;
  glow: Rgb;
}

function oklch(lightness: number, chroma: number, hue: number): Rgb {
  const h = (hue * Math.PI) / 180;
  const a = chroma * Math.cos(h);
  const b = chroma * Math.sin(h);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const t = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const encode = (x: number): number => {
    const c = Math.min(1, Math.max(0, x));
    return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  };
  return [encode(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * t), encode(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * t), encode(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * t)];
}

function paint(r: Random): Palette {
  const u = r('paint.hue') * 285;
  const hue = u > 110 ? u + 75 : u;
  const pickScheme = r('paint.scheme');
  const scheme = pickScheme < 0.4 ? 'tonal' : pickScheme < 0.6 ? 'pale' : pickScheme < 0.75 ? 'velvet' : 'bicolor';
  const turn = (r('paint.turn') < 0.5 ? -1 : 1) * (8 + 10 * r('paint.turn.by'));
  let mid: [number, number, number];
  let tip: [number, number, number];
  let throat: [number, number, number];
  if (scheme === 'pale') {
    mid = [0.9, 0.022 + 0.02 * r('paint.c'), hue];
    tip = [0.965, 0.012, hue];
    throat = [0.56 + 0.12 * r('paint.l'), 0.17, hue];
  } else if (scheme === 'velvet') {
    const l = 0.33 + 0.12 * r('paint.l');
    mid = [l, 0.13 + 0.05 * r('paint.c'), hue];
    tip = [l + 0.17, 0.12, hue + turn];
    throat = [0.13, 0.05, hue - turn];
  } else {
    const yellow = hue > 70 && hue < 112;
    const l = yellow ? 0.84 + 0.06 * r('paint.l') : 0.6 + 0.17 * r('paint.l');
    const c = yellow ? 0.15 + 0.04 * r('paint.c') : 0.11 + 0.08 * r('paint.c');
    mid = [l, c, hue];
    tip = [Math.min(0.95, l + 0.15), c * 0.45, hue + turn * 0.6];
    throat = yellow ? [0.62, 0.16, hue - 28] : [l - 0.32, c * 1.05, hue - turn];
    if (scheme === 'bicolor') {
      const other = r('paint.other') < 0.5 ? 92 : hue + (r('paint.side') < 0.5 ? -1 : 1) * (40 + 50 * r('paint.gap'));
      throat = [0.62 + 0.2 * r('paint.tl'), 0.16, other];
    }
  }
  const vein: [number, number, number] = [(mid[0] + throat[0]) / 2, (mid[1] + throat[1]) / 2 + 0.02, throat[2]];
  return {
    name: `${scheme} ${Math.round(((hue % 360) + 360) % 360)}°`,
    throat: oklch(...throat), mid: oklch(...mid), tip: oklch(...tip), vein: oklch(...vein),
    anther: oklch(0.72, 0.19, 46 + 24 * r('paint.anther')),
    leaf: oklch(0.38 + 0.03 * r.around('paint.leaf'), 0.05, 142 + 12 * r.around('paint.leaf.hue')),
    glow: oklch(0.21, 0.045, scheme === 'pale' ? throat[2] : hue),
  };
}

function paintBrand(r: Random): Palette {
  const orange = 36 + 16 * r('brand.hue');
  const pickScheme = r('brand.scheme');
  const scheme = pickScheme < 0.35 ? 'bone' : pickScheme < 0.6 ? 'ember' : pickScheme < 0.8 ? 'graphite' : 'ink';
  const grey = (l: number): [number, number, number] => [l, 0.006, 75];
  let mid: [number, number, number];
  let tip: [number, number, number];
  let throat: [number, number, number];
  if (scheme === 'bone') {
    mid = grey(0.86 + 0.06 * r('brand.l'));
    tip = grey(0.95 + 0.03 * r('brand.tip'));
    throat = [0.6 + 0.12 * r('brand.tl'), 0.17 + 0.04 * r('brand.c'), orange];
  } else if (scheme === 'ember') {
    const l = 0.56 + 0.16 * r('brand.l');
    const c = 0.14 + 0.06 * r('brand.c');
    mid = [l, c, orange];
    tip = [Math.min(0.94, l + 0.2), c * 0.4, orange + 8];
    throat = [l - 0.3, c * 0.9, orange - 8];
  } else if (scheme === 'graphite') {
    const l = 0.4 + 0.22 * r('brand.l');
    mid = [l, 0.008, 255];
    tip = grey(Math.min(0.95, l + 0.3));
    throat = r('brand.throat') < 0.6 ? [0.64, 0.19, orange] : grey(0.16);
  } else {
    const l = 0.2 + 0.08 * r('brand.l');
    mid = grey(l);
    tip = r('brand.tip') < 0.5 ? [0.62, 0.16, orange] : grey(l + 0.32);
    throat = grey(0.1);
  }
  const vein: [number, number, number] = [(mid[0] + throat[0]) / 2, (mid[1] + throat[1]) / 2, throat[1] > 0.05 ? throat[2] : mid[2]];
  return {
    name: `${scheme} ${Math.round(orange)}°`,
    throat: oklch(...throat), mid: oklch(...mid), tip: oklch(...tip), vein: oklch(...vein),
    anther: oklch(0.72, 0.19, 46 + 6 * r('paint.anther')),
    leaf: oklch(0.39 + 0.03 * r.around('paint.leaf'), 0.025, 140),
    glow: oklch(0.2, 0.03, orange),
  };
}

function rgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export const PALETTES: readonly Palette[] = [
  { name: 'signal', throat: rgb('#ff5a1f'), mid: rgb('#ece6da'), tip: rgb('#f8f5ef'), vein: rgb('#c9bfae'), anther: rgb('#ff6a2b'), leaf: rgb('#3d4a3a'), glow: rgb('#3a2a22') },
  { name: 'ember', throat: rgb('#4a0f06'), mid: rgb('#e2491c'), tip: rgb('#ff9a4a'), vein: rgb('#8a1c08'), anther: rgb('#ffb347'), leaf: rgb('#34452f'), glow: rgb('#3d1a10') },
  { name: 'dusk', throat: rgb('#5a0f33'), mid: rgb('#cf4a76'), tip: rgb('#f6bcc8'), vein: rgb('#8e1f4d'), anther: rgb('#ff8a3c'), leaf: rgb('#2f4638'), glow: rgb('#3a1828') },
  { name: 'wisteria', throat: rgb('#2a1760'), mid: rgb('#7e66cf'), tip: rgb('#d6ccf5'), vein: rgb('#43299a'), anther: rgb('#ff8a3c'), leaf: rgb('#33473a'), glow: rgb('#221a3d') },
  { name: 'glacier', throat: rgb('#0e4254'), mid: rgb('#63b7c8'), tip: rgb('#eaf8f5'), vein: rgb('#1f6f86'), anther: rgb('#ff7a33'), leaf: rgb('#2c4640'), glow: rgb('#12303a') },
  { name: 'apricot', throat: rgb('#b03a10'), mid: rgb('#f28f4e'), tip: rgb('#ffe0b2'), vein: rgb('#c4521a'), anther: rgb('#ff6a2b'), leaf: rgb('#3a4a30'), glow: rgb('#3d2414') },
  { name: 'noir', throat: rgb('#0e050f'), mid: rgb('#4e1140'), tip: rgb('#9a2f68'), vein: rgb('#1e0820'), anther: rgb('#ff8a3c'), leaf: rgb('#2a3b30'), glow: rgb('#2a1026') },
  { name: 'butter', throat: rgb('#c8700a'), mid: rgb('#f5d560'), tip: rgb('#fff7d4'), vein: rgb('#d99a1e'), anther: rgb('#ff6a2b'), leaf: rgb('#3b4b2e'), glow: rgb('#3a3014') },
  { name: 'porcelain', throat: rgb('#1c2d78'), mid: rgb('#eeece6'), tip: rgb('#ffffff'), vein: rgb('#3654c0'), anther: rgb('#ff7a33'), leaf: rgb('#31463c'), glow: rgb('#141c3a') },
  { name: 'coral', throat: rgb('#7c0f3f'), mid: rgb('#e4497f'), tip: rgb('#ffa6b4'), vein: rgb('#a5175a'), anther: rgb('#ffb347'), leaf: rgb('#2f4636'), glow: rgb('#3d1424') },
];

const BRAND_PALETTES = PALETTES.filter((p) => ['signal', 'ember', 'apricot'].includes(p.name));


export interface OrganRow {
  flower: number; kind: number; node: number; seed: number;
  theta: number; radius: number; lift: number; rank: number;
  length: number; width: number; widest: number; tip: number;
  notch: number; claw: number; ruffle: number; ruffleFreq: number;
  openBase: number; openTip: number; budBase: number; budTip: number;
  cupOpen: number; cupBud: number; curve: number; twist: number;
  delay: number; duration: number; fold: number; tone: number;
  budLength: number; spin: number; anther: number; fall: number;
  fringe: number; teeth: number; tint: number; spare: number;
}

export interface FlowerRow {
  root: [number, number, number]; birth: number;
  lean: [number, number, number]; height: number;
  bendBase: number; bendTip: number; curve: number; rate: number;
  girth: number; size: number; seed: number; shed: number;
  nodes: [number, number, number, number];
  marks: [number, number, number, number];
}

export interface Plant {
  seed: string;
  archetypes: [string, string];
  blend: number;
  palette: Palette;
  title: string;
  flower: FlowerRow;
  organs: OrganRow[];
  pollen: { first: number; count: number };
  pollenAt: number;
  bloomStart: number;
  bloomSpan: number;
  petals: number;
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const span = (s: Span, t: number): number => mix(s[0], s[1], t);

function blendWhorl(a: Whorl, b: Whorl, t: number): Whorl {
  const s = (x: Span, y: Span): Span => [mix(x[0], y[0], t), mix(x[1], y[1], t)];
  const count = Math.max(3, Math.round(Math.exp(mix(Math.log(a.count), Math.log(b.count), t))));
  return {
    count: a.whorl > 0 ? Math.max(a.whorl, Math.round(count / a.whorl) * a.whorl) : count,
    whorl: a.whorl,
    length: s(a.length, b.length), width: s(a.width, b.width), widest: mix(a.widest, b.widest, t), tip: mix(a.tip, b.tip, t), notch: mix(a.notch, b.notch, t),
    open: s(a.open, b.open), recurve: s(a.recurve, b.recurve), cup: s(a.cup, b.cup), ruffle: mix(a.ruffle, b.ruffle, t), ruffleFreq: mix(a.ruffleFreq, b.ruffleFreq, t),
    curve: mix(a.curve, b.curve, t), radius: s(a.radius, b.radius), lift: s(a.lift, b.lift), delay: s(a.delay, b.delay), duration: mix(a.duration, b.duration, t),
  };
}

const clamp = (x: number, low: number, high: number): number => Math.min(high, Math.max(low, x));

function mutate(w: Whorl, r: Random): Whorl {
  const m = (label: string, by: number): number => Math.exp(r.around(`mutate.${label}`) * by);
  let count = Math.round(clamp(w.count * m('count', 1.1), 3, 144));
  let whorl = w.whorl;
  if (count <= 10 && r('mutate.arrange') < 0.6) whorl = count === 6 && r('mutate.double') < 0.6 ? 3 : count;
  else if (count > 14) whorl = 0;
  if (whorl > 0) count = Math.max(whorl, Math.round(count / whorl) * whorl);
  const open: Span = [clamp(w.open[0] + r.around('mutate.open') * 16, 14, 100), clamp(w.open[1] + r.around('mutate.open.in') * 14, 4, 96)];
  const flat = clamp(open[0] / 90, 0, 1) ** 2;
  const widest = clamp(w.widest + r.around('mutate.widest') * 0.12, 0.36, 0.74);
  const tip = clamp(w.tip * m('tip', 0.9), 0.24, 1.5);
  const wide = m('width', 0.7);
  const room = mix(0.78, Math.max(0.085, 2.9 / count), flat);
  const narrow = count <= 8 ? 0.2 : 0.07;
  const width: Span = [clamp(w.width[0] * wide, narrow, Math.max(narrow, room)), clamp(w.width[1] * wide * m('width.in', 0.2), narrow, Math.max(narrow, room * 1.1))];
  const notch = tip > 0.62 ? 0 : r('mutate.notch') < 0.3 ? 0.08 + 0.3 * r('mutate.notch.depth') : w.notch * m('notch.by', 0.5);
  return {
    count, whorl,
    length: [w.length[0] * m('length', 0.2), clamp(w.length[1] * m('length.in', 0.35), 0.25, 1.25)],
    width, widest, tip, notch,
    open, recurve: [clamp(w.recurve[0] + r.around('mutate.recurve') * 34, -30, 95), clamp(w.recurve[1] + r.around('mutate.recurve.in') * 26, -36, 90)],
    cup: [clamp(w.cup[0] * m('cup', 0.7), 0.15, 2.2), clamp(w.cup[1] * m('cup.in', 0.6), 0.2, 2.6)],
    ruffle: r('mutate.ruffle') < 0.3 ? 0.05 + 0.13 * r('mutate.ruffle.amount') : w.ruffle * m('ruffle.by', 0.4),
    ruffleFreq: clamp(w.ruffleFreq * m('ruffle.freq', 0.6), 2, 9),
    curve: clamp(w.curve + r.around('mutate.curve') * 0.7, 1, 2.8),
    radius: w.radius, lift: w.lift,
    delay: [w.delay[0], clamp(w.delay[1] * m('delay', 0.4), 0.4, 3.4)], duration: clamp(w.duration * m('duration', 0.25), 2.2, 4.2),
  };
}

const title = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export interface PlantOptions {
  index: number;
  root: [number, number, number];
  birth: number;
  size: number;
  facing: [number, number];
  archetype?: string;
  palette?: string;
  colors?: 'brand' | 'any';
  budget?: number;
}

export function plant(seed: string, options: PlantOptions): Plant {
  const r = random(seed.trim().toLowerCase() || 'sint3d');
  const pick = <T>(label: string, list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(r(label) * list.length))]!;
  const wild = !options.archetype;
  const first = (options.archetype && ARCHETYPES.find((a) => a.name === options.archetype)) || pick('archetype', ARCHETYPES);
  const second = pick('archetype.second', ARCHETYPES);
  const third = pick('archetype.third', ARCHETYPES);
  const blend = second === first ? 0 : (wild ? 0.5 : 0.42) * r('archetype.blend') ** (wild ? 1.2 : 1.6);
  const blendThird = wild && third !== first ? 0.3 * r('archetype.blend.third') ** 1.5 : 0;
  const brand = options.colors === 'brand';
  const palette = (options.palette && PALETTES.find((p) => p.name === options.palette)) || (wild ? (brand ? paintBrand(r) : paint(r)) : pick('palette', brand ? BRAND_PALETTES : PALETTES));
  const budget = options.budget ?? 420;

  let petals = blendWhorl(blendWhorl(first.petals, second.petals, blend), third.petals, blendThird);
  if (wild) petals = mutate(petals, r);
  const chance = (label: string, odds: number): number => (wild && r(`trait.${label}`) < odds ? 0.45 + 0.55 * r(`trait.${label}.amount`) : 0);
  const marks: [number, number, number, number] = [chance('speckle', 0.2), chance('picotee', 0.2), chance('stripe', 0.2), chance('blotch', 0.3)];
  const fringe = petals.tip < 0.7 && petals.count <= 40 ? chance('fringe', 0.16) * 0.2 : 0;
  const teeth = 3 + Math.floor(r('trait.teeth') * 4);
  const corona = petals.count <= 13 && first.florets.count === 0 ? chance('corona', 0.2) : 0;
  const bilateral = mix(first.bilateral, second.bilateral, blend);
  const nod = mix(first.nod, second.nod, blend) + r.around('nod') * 8;
  const spiral = mix(first.spiral, second.spiral, blend) * (r('spiral.hand') < 0.5 ? -1 : 1);
  const scale = 0.4 * options.size * (1 + r.around('size') * 0.12);
  const organs: OrganRow[] = [];
  const flowerIndex = options.index;

  const vary = {
    length: 1 + r.around('petal.length') * 0.14,
    width: 1 + r.around('petal.width') * 0.22,
    open: r.around('petal.open') * 8,
    recurve: r.around('petal.recurve') * 14,
    cup: 1 + r.around('petal.cup') * 0.3,
    ruffle: 1 + r.around('petal.ruffle') * 0.5,
    notch: 1 + r.around('petal.notch') * 0.5,
  };

  const blank = (kind: number, node: number, label: string): OrganRow => ({
    flower: flowerIndex, kind, node, seed: r(`${label}.seed`),
    theta: 0, radius: 0, lift: 0, rank: 0, length: 0, width: 0, widest: 0.5, tip: 0.5, notch: 0, claw: 0.12, ruffle: 0, ruffleFreq: 3,
    openBase: 0, openTip: 0, budBase: 0, budTip: 0, cupOpen: 0, cupBud: 0, curve: 1.5, twist: 0, delay: 0, duration: 3, fold: 0, tone: 0, budLength: 0.4, spin: 0, anther: 0, fall: 0, fringe: 0, teeth: 0, tint: 0, spare: 0,
  });

  const height = 1.18 * options.size * (1 + r.around('stem.height') * 0.1);
  const bendTip = nod * DEG;
  const bendBase = -bendTip * (0.12 + 0.2 * r('stem.sway'));
  const girth = 0.017 * options.size * (1 + r.around('stem.girth') * 0.15);
  const stem = blank(KIND.stem, 0, 'stem');
  Object.assign(stem, { length: height, width: girth, curve: 2.2 + r('stem.curve') * 1.2, duration: 3.2 });
  organs.push(stem);

  const nodes: [number, number, number, number] = [0.16 + r('leaf.0') * 0.08, 0.36 + r('leaf.1') * 0.08, 0.56 + r('leaf.2') * 0.08, 0];
  const leafTurn = r('leaf.turn') * Math.PI * 2;
  for (let k = 0; k < 3; k++) {
    const leaf = blank(KIND.leaf, 2 + k, `leaf.${k}`);
    const big = 1 - k * 0.2;
    Object.assign(leaf, {
      theta: leafTurn + k * GOLDEN + r.around(`leaf.${k}.theta`) * 0.3, rank: k / 2,
      length: 0.5 * options.size * big * (1 + r.around(`leaf.${k}.length`) * 0.15), width: 0.19, widest: 0.38, tip: 1.3, claw: 0.1,
      openBase: (38 + r(`leaf.${k}.open`) * 16) * DEG, openTip: (92 + r(`leaf.${k}.droop`) * 34) * DEG, budBase: 4 * DEG, budTip: -6 * DEG,
      cupOpen: 0.5, cupBud: 9, curve: 1.6, fold: 0.34, ruffle: 0.05, ruffleFreq: 4, twist: r.around(`leaf.${k}.twist`) * 0.5,
      delay: 0, duration: 2.6, budLength: 0.12, tone: r.around(`leaf.${k}.tone`),
    });
    organs.push(leaf);
  }

  const sepalCount = Math.round(mix(first.sepals, second.sepals, blend));
  for (let k = 0; k < sepalCount; k++) {
    const sepal = blank(KIND.sepal, 1, `sepal.${k}`);
    Object.assign(sepal, {
      theta: (k / sepalCount) * Math.PI * 2 + 0.4, rank: 0, radius: span(petals.radius, 0) * scale * 1.05, lift: -0.012 * scale,
      length: scale * (sepalCount > 6 ? 0.3 : 0.44), width: sepalCount > 6 ? 0.2 : 0.26, widest: 0.34, tip: 1.2, claw: 0.5,
      openBase: (96 + r(`sepal.${k}.open`) * 16) * DEG, openTip: (128 + r(`sepal.${k}.curl`) * 30) * DEG, budBase: 6 * DEG, budTip: -34 * DEG,
      cupOpen: 0.7, cupBud: 2.4, curve: 1.5, fold: 0.1, delay: -0.9 + r(`sepal.${k}.delay`) * 0.3, duration: 2.2, budLength: 0.9, tone: r.around(`sepal.${k}.tone`),
    });
    organs.push(sepal);
  }

  const petalCount = Math.min(petals.count, budget);
  const lipAt = r('lip') * Math.PI * 2;
  for (let k = 0; k < petalCount; k++) {
    const rank = petalCount > 1 ? k / (petalCount - 1) : 0;
    let theta: number;
    let ring = rank;
    if (petals.whorl > 0) {
      const row = Math.floor(k / petals.whorl);
      const rows = Math.ceil(petalCount / petals.whorl);
      theta = ((k % petals.whorl) + row * 0.5) * ((Math.PI * 2) / petals.whorl);
      ring = rows > 1 ? row / (rows - 1) : 0;
    } else {
      theta = k * GOLDEN;
    }
    const label = `petal.${k}`;
    const side = Math.cos(theta - lipAt);
    const lip = bilateral * side;
    const length = scale * span(petals.length, ring) * vary.length * (1 + lip * 0.34) * (1 + r.around(`${label}.length`) * 0.07);
    const open = (span(petals.open, ring) + vary.open + lip * 14 + r.around(`${label}.open`) * 2) * DEG;
    const recurve = (span(petals.recurve, ring) + vary.recurve * (1 - ring) + r.around(`${label}.recurve`) * 3.5) * DEG;
    const petal = blank(KIND.petal, 1, label);
    Object.assign(petal, {
      theta: theta + r.around(`${label}.theta`) * 0.05, rank: ring,
      radius: span(petals.radius, ring) * scale, lift: span(petals.lift, ring) * scale,
      length, width: span(petals.width, ring) * vary.width * (1 + Math.max(0, lip) * 0.5), widest: petals.widest + r.around(`${label}.widest`) * 0.03,
      tip: petals.tip * (1 + r.around(`${label}.tip`) * 0.1), notch: petals.notch * vary.notch, claw: 0.1,
      ruffle: petals.ruffle * vary.ruffle * (1 + Math.max(0, lip)), ruffleFreq: petals.ruffleFreq + r.around(`${label}.freq`),
      openBase: open, openTip: open + recurve,
      budBase: (4 + ring * 3) * DEG, budTip: -(52 - ring * 20) * DEG,
      cupOpen: span(petals.cup, ring) * vary.cup, cupBud: 3.2 + ring * 1.6, curve: petals.curve, twist: spiral * 0.35,
      delay: span(petals.delay, ring) + r(`${label}.delay`) * 0.18, duration: petals.duration * (1 + r.around(`${label}.duration`) * 0.12),
      tone: r.around(`${label}.tone`), budLength: 0.42 + ring * 0.12, spin: spiral, fall: r(`${label}.fall`), fringe, teeth,
    });
    organs.push(petal);
  }

  let coronaCount = 0;
  if (corona > 0) {
    coronaCount = Math.min(petals.whorl > 0 ? petals.whorl * (r('corona.double') < 0.4 ? 2 : 1) : 5 + Math.floor(r('corona.count') * 4), Math.max(0, budget - petalCount));
    const tall = 0.34 + 0.3 * corona;
    const lean = 12 + 26 * r('corona.open');
    const lastDelay = span(petals.delay, 1);
    for (let k = 0; k < coronaCount; k++) {
      const label = `corona.${k}`;
      const inner = blank(KIND.petal, 1, label);
      Object.assign(inner, {
        theta: ((k + 0.5) / coronaCount) * Math.PI * 2 + r.around(`${label}.theta`) * 0.04, rank: 1,
        radius: span(petals.radius, 1) * scale * 0.8, lift: (span(petals.lift, 1) + 0.03) * scale,
        length: scale * tall * (1 + r.around(`${label}.length`) * 0.06), width: clamp(2.4 / coronaCount, 0.3, 0.62), widest: 0.68, tip: 0.3, notch: 0.06, claw: 0.3,
        ruffle: 0.09 + 0.08 * r('corona.ruffle'), ruffleFreq: 5,
        openBase: lean * DEG, openTip: (lean + 18 + 30 * r('corona.flare')) * DEG, budBase: 3 * DEG, budTip: -30 * DEG,
        cupOpen: 1.5, cupBud: 4.2, curve: 2.2, twist: spiral * 0.3,
        delay: lastDelay + 0.5 + r(`${label}.delay`) * 0.2, duration: petals.duration * 0.9,
        tone: r.around(`${label}.tone`), budLength: 0.5, spin: spiral, fall: r(`${label}.fall`), tint: 0.55 + 0.4 * corona, fringe: fringe * 0.7, teeth,
      });
      organs.push(inner);
    }
  }

  const floretSource = first.florets;
  const floretCount = Math.min(floretSource.count, Math.max(0, budget - petalCount - coronaCount));
  const pollenFirst = organs.length;
  for (let k = 0; k < floretCount; k++) {
    const t = (k + 0.5) / floretCount;
    const rank = 1 - Math.sqrt(t);
    const floret = blank(KIND.floret, 1, `floret.${k}`);
    Object.assign(floret, {
      theta: k * GOLDEN, rank, radius: floretSource.radius * scale * Math.sqrt(t), lift: 0.035 * scale * (1 - t) + 0.01 * scale,
      length: scale * span(floretSource.length, rank), width: 0.0052 * options.size * (1 + r(`floret.${k}.w`) * 0.3),
      openBase: 60 * Math.sqrt(t) * DEG, openTip: 66 * Math.sqrt(t) * DEG, budBase: 30 * Math.sqrt(t) * DEG, budTip: 30 * Math.sqrt(t) * DEG,
      delay: 1.4 + rank * 2.6, duration: 1.6, budLength: 0.45, anther: 1.2, tone: r.around(`floret.${k}.tone`),
    });
    organs.push(floret);
  }

  const stamenMany = wild ? Math.exp(r.around('mutate.stamens') * 0.8) : 1;
  const stamenBase = mix(first.stamens.count, second.stamens.count, blend);
  const stamenCount = Math.min(stamenBase < 0.5 ? 0 : Math.max(3, Math.round(stamenBase * stamenMany)), Math.max(0, budget - petalCount - coronaCount - floretCount));
  const stamenLength = mix(first.stamens.length, second.stamens.length, blend) * (wild ? Math.exp(r.around('mutate.stamen.length') * 0.5) : 1);
  const stamenOpen = mix(first.stamens.open, second.stamens.open, blend);
  const antherSize = mix(first.stamens.anther, second.stamens.anther, blend);
  for (let k = 0; k < stamenCount; k++) {
    const t = (k + 0.5) / stamenCount;
    const stamen = blank(KIND.stamen, 1, `stamen.${k}`);
    const open = (stamenOpen * (0.35 + 0.65 * Math.sqrt(t)) + r.around(`stamen.${k}.open`) * 4) * DEG;
    Object.assign(stamen, {
      theta: stamenCount <= 8 ? (k / stamenCount) * Math.PI * 2 + 0.5 : k * GOLDEN, rank: 1 - t,
      radius: 0.045 * scale * Math.sqrt(t), lift: 0.03 * scale,
      length: scale * stamenLength * (0.86 + 0.14 * r(`stamen.${k}.length`)) * (1 - 0.18 * (1 - t)), width: 0.0042 * options.size,
      openBase: open, openTip: open + (10 + r(`stamen.${k}.curl`) * 26) * DEG, budBase: open * 0.2, budTip: open * 0.2 - 0.5,
      curve: 1.8, delay: 2.0 + r(`stamen.${k}.delay`) * 1.2, duration: 2.4, budLength: 0.3, anther: antherSize, tone: r.around(`stamen.${k}.tone`),
    });
    organs.push(stamen);
  }
  let pollen = { first: pollenFirst, count: floretCount + stamenCount };
  let pollenAt = 0.86;
  if (pollen.count === 0) {
    const all = petalCount + coronaCount;
    const skip = Math.floor(all * 0.65);
    pollen = { first: pollenFirst - all + skip, count: all - skip };
    pollenAt = 0.1;
  }

  if (floretCount === 0) {
    const pistil = blank(KIND.pistil, 1, 'pistil');
    Object.assign(pistil, {
      length: scale * Math.max(0.16, stamenLength * 0.92), width: 0.0075 * options.size, lift: 0.02 * scale,
      openBase: 0, openTip: (stamenCount <= 8 ? 14 : 0) * DEG, delay: 1.6, duration: 2.6, budLength: 0.3, anther: 1.5,
    });
    organs.push(pistil);
  }

  const [fx, fz] = options.facing;
  const flower: FlowerRow = {
    root: options.root, birth: options.birth, lean: [fx, 0, fz], height,
    bendBase, bendTip, curve: stem.curve, rate: 1, girth, size: options.size, seed: r('flower.seed'), shed: -1, nodes, marks,
  };
  const traits: [number, string][] = [
    [corona, 'coronata'], [fringe * 5, 'fimbriata'], [marks[0], 'punctata'], [marks[1], 'marginata'], [marks[2], 'striata'],
    [bilateral * 1.2, 'labiata'], [petalCount / 55, 'plena'], [(petals.recurve[0] - 30) / 45, 'reflexa'], [petals.ruffle * 6, 'undulata'],
    [petals.notch * 3, 'emarginata'], [(0.16 - petals.width[0]) * 8, 'linearis'], [(40 - petals.open[0]) / 22, 'campanulata'], [(petals.tip - 0.9) * 2, 'acuminata'], [0.3, 'simplex'],
  ];
  traits.sort((a, b) => b[0] - a[0]);
  const genus = blend > 0.3 && second !== first ? `${title(first.name)} × ${title(second.name)}` : title(first.name);
  const delays = organs.filter((o) => o.kind === KIND.petal).map((o) => o.delay);
  return {
    seed, archetypes: [first.name, second.name], blend, palette, title: `${genus} ${traits[0]![1]}`, flower, organs, pollen, pollenAt,
    bloomStart: BLOOM_AT, bloomSpan: Math.max(...delays) + petals.duration, petals: petalCount + coronaCount,
  };
}

export const STEM_SECONDS = 3.4;
export const BLOOM_AT = 2.6;
export const archetypeNames = ARCHETYPES.map((a) => a.name);
export const paletteNames = PALETTES.map((p) => p.name);
