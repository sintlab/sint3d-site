// Strawberry. A real capture: about 1.5 million gaussians from a macro scan, loaded from SOG (a few WebP images and a meta.json, 20 MB), sorted on the GPU and drawn in one pass. Drag to turn it, scroll to zoom.
// Strawberry by danylyon on SuperSplat (superspl.at/scene/84df8849), CC BY 4.0. Only the base colour is used, without the higher-order spherical harmonics.
// Example code for sint3d, MIT licence. https://sint3d.com/examples/strawberry/
import * as sint3d from 'sint3d';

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
if (query.get('tier') === 'reference') strawberry.params.write(0, sint3d.splatQuality.reference);

let yaw = Number(query.get('angle') ?? 4.3);
let pitch = Number(query.get('pitch') ?? 0.35);
let zoom = 1;
const still = query.has('angle');
let dragging: { x: number; y: number } | undefined;
let idle = 0;
const canvas = document.querySelector('canvas')!;
canvas.style.touchAction = 'pan-y';
canvas.addEventListener('pointerdown', (event) => {
  dragging = { x: event.clientX, y: event.clientY };
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', (event) => {
  if (!dragging) return;
  yaw -= (event.clientX - dragging.x) * 0.008;
  pitch = Math.min(1.25, Math.max(-0.3, pitch + (event.clientY - dragging.y) * 0.006));
  dragging = { x: event.clientX, y: event.clientY };
  idle = 0;
});
canvas.addEventListener('pointerup', () => (dragging = undefined));
canvas.addEventListener('pointercancel', () => (dragging = undefined));
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  zoom = Math.min(1.6, Math.max(0.45, zoom * Math.exp(event.deltaY * 0.001)));
}, { passive: false });

const INK: [number, number, number, number] = [0.055, 0.055, 0.063, 1];
let lastEye: number[] = [];
gpu.frame((frame) => {
  idle += frame.dt;
  if (!still && !dragging && idle > 1.5) yaw += frame.dt * 0.25;
  const distance = (radius / Math.sin(fovY / 2)) * 1.18 * zoom;
  const eye: [number, number, number] = [
    center[0] + distance * Math.cos(pitch) * Math.sin(yaw),
    center[1] - distance * Math.sin(pitch),
    center[2] + distance * Math.cos(pitch) * Math.cos(yaw),
  ];
  if (eye.some((x, k) => x !== lastEye[k])) camera.set(0, { eye, target: center, up: UP });
  lastEye = eye;
  strawberry.sort(frame);
  const pass = frame.pass({ label: 'main', clear: INK, depth: 'clear' });
  strawberry.draw(pass);
  pass.end();
});
