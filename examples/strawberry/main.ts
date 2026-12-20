// Strawberry. A real capture: about 1.5 million gaussians from a macro scan, loaded from SOG (a few WebP images and a meta.json, 20 MB), sorted on the GPU and drawn in one pass. Drag to turn it, scroll to zoom, click to shrink every gaussian and see what the berry is made of.
// Example code for sint3d, MIT licence. https://sint3d.com/examples/strawberry/
import * as sint3d from 'sint3d';
import { fitFovY, orbit } from '../shared/orbit.ts';

const query = new URLSearchParams(location.search);
const gpu = await sint3d.init(document.querySelector('canvas')!, { dev: true });
const data = await sint3d.loadSog(new URL('./assets/meta.json', import.meta.url).href);

const { count, rows } = data;
const axis = (k: number): Float32Array => {
  const values = new Float32Array(count);
  for (let i = 0; i < count; i++) values[i] = rows[i * sint3d.SPLAT_FLOATS + sint3d.SPLAT_OFFSET.position + k]!;
  return values.sort();
};
const center = [0, 1, 2].map((k) => axis(k)[count >> 1]!) as [number, number, number];
const distances = new Float32Array(count);
for (let i = 0; i < count; i++) {
  const base = i * sint3d.SPLAT_FLOATS + sint3d.SPLAT_OFFSET.position;
  distances[i] = Math.hypot(rows[base]! - center[0], rows[base + 1]! - center[1], rows[base + 2]! - center[2]);
}
const radius = distances.sort()[Math.floor(count * 0.99)]!;
console.log(`strawberry: ${count} splats, center [${center.map((x) => x.toFixed(3)).join(', ')}], radius ${radius.toFixed(3)}`);

const UP: [number, number, number] = [0, -1, 0];
const fovY = Math.PI / 5;
const camera = sint3d.camera(gpu, { label: 'camera', fovY, near: radius * 0.02, far: radius * 20, up: UP, eye: [center[0], center[1], center[2] + radius * 3], target: center });
const strawberry = await sint3d.splats(gpu, { label: 'strawberry', data, view: camera });

const yaw = Number(query.get('angle') ?? 4.3);
const pitch = Number(query.get('pitch') ?? 0.35);
const distance = (radius / Math.sin(fovY / 2)) * 1.18;
let reveal = 0;
let revealGoal = query.get('reveal') === '1' ? 1 : 0;
const view = orbit(document.querySelector('canvas')!, {
  eye: [center[0] + distance * Math.cos(pitch) * Math.sin(yaw), center[1] - distance * Math.sin(pitch), center[2] + distance * Math.cos(pitch) * Math.cos(yaw)],
  target: center,
  fovY,
  up: -1,
  pitch: [-0.3, 1.25],
  zoom: [0.4, 1.4],
  spin: query.has('angle') ? 0 : 0.25,
  onClick: () => (revealGoal = 1 - revealGoal),
});

const INK: [number, number, number, number] = [0.055, 0.055, 0.063, 1];
const base = query.get('tier') === 'reference' ? sint3d.splatQuality.reference : sint3d.splatQuality.realtime;
let lastEye: number[] = [];
let lastReveal = -1;
let aspect = 0;
gpu.frame((frame) => {
  const eye = view.update(frame.dt);
  const shape = frame.width / frame.height;
  if (shape !== aspect) {
    aspect = shape;
    view.fovY = fitFovY(fovY, aspect);
    lastEye = [];
  }
  if (eye.some((x, k) => x !== lastEye[k])) camera.set(0, { eye, target: center, up: UP, fovY: view.fovY });
  lastEye = eye;
  reveal += (revealGoal - reveal) * Math.min(1, frame.dt * 4);
  if (Math.abs(reveal - revealGoal) < 0.002) reveal = revealGoal;
  if (reveal !== lastReveal) {
    const t = reveal * reveal * (3 - 2 * reveal);
    strawberry.params.write(0, { ...base, maxStdDev: base.maxStdDev + (0.25 - base.maxStdDev) * t });
    lastReveal = reveal;
  }
  strawberry.sort(frame);
  const pass = frame.pass({ label: 'main', clear: INK, depth: 'clear' });
  strawberry.draw(pass);
  pass.end();
});
