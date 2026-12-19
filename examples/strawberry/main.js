import * as sint3d from "sint3d";
const query = new URLSearchParams(location.search);
const gpu = await sint3d.init(document.querySelector("canvas"), { dev: true });
const data = await sint3d.loadSog(new URL("./assets/meta.json", import.meta.url).href);
const { count, rows } = data;
const axis = (k) => {
  const values = new Float32Array(count);
  for (let i = 0; i < count; i++) values[i] = rows[i * sint3d.SPLAT_FLOATS + sint3d.SPLAT_OFFSET.position + k];
  return values.sort();
};
const center = [0, 1, 2].map((k) => axis(k)[count >> 1]);
const distances = new Float32Array(count);
for (let i = 0; i < count; i++) {
  const base = i * sint3d.SPLAT_FLOATS + sint3d.SPLAT_OFFSET.position;
  distances[i] = Math.hypot(rows[base] - center[0], rows[base + 1] - center[1], rows[base + 2] - center[2]);
}
const radius = distances.sort()[Math.floor(count * 0.99)];
console.log(`strawberry: ${count} splats, center [${center.map((x) => x.toFixed(3)).join(", ")}], radius ${radius.toFixed(3)}`);
const UP = [0, -1, 0];
const fovY = Math.PI / 5;
const camera = sint3d.camera(gpu, { label: "camera", fovY, near: radius * 0.02, far: radius * 20, up: UP, eye: [center[0], center[1], center[2] + radius * 3], target: center });
const strawberry = await sint3d.splats(gpu, { label: "strawberry", data, view: camera });
if (query.get("tier") === "reference") strawberry.params.write(0, sint3d.splatQuality.reference);
let yaw = Number(query.get("angle") ?? 4.3);
let pitch = Number(query.get("pitch") ?? 0.35);
let zoom = 1;
const still = query.has("angle");
let dragging;
let idle = 0;
const canvas = document.querySelector("canvas");
canvas.style.touchAction = "pan-y";
canvas.addEventListener("pointerdown", (event) => {
  dragging = { x: event.clientX, y: event.clientY };
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", (event) => {
  if (!dragging) return;
  yaw -= (event.clientX - dragging.x) * 8e-3;
  pitch = Math.min(1.25, Math.max(-0.3, pitch + (event.clientY - dragging.y) * 6e-3));
  dragging = { x: event.clientX, y: event.clientY };
  idle = 0;
});
canvas.addEventListener("pointerup", () => dragging = void 0);
canvas.addEventListener("pointercancel", () => dragging = void 0);
canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  zoom = Math.min(1.6, Math.max(0.45, zoom * Math.exp(event.deltaY * 1e-3)));
}, { passive: false });
const INK = [0.055, 0.055, 0.063, 1];
let lastEye = [];
gpu.frame((frame) => {
  idle += frame.dt;
  if (!still && !dragging && idle > 1.5) yaw += frame.dt * 0.25;
  const distance = radius / Math.sin(fovY / 2) * 1.18 * zoom;
  const eye = [
    center[0] + distance * Math.cos(pitch) * Math.sin(yaw),
    center[1] - distance * Math.sin(pitch),
    center[2] + distance * Math.cos(pitch) * Math.cos(yaw)
  ];
  if (eye.some((x, k) => x !== lastEye[k])) camera.set(0, { eye, target: center, up: UP });
  lastEye = eye;
  strawberry.sort(frame);
  const pass = frame.pass({ label: "main", clear: INK, depth: "clear" });
  strawberry.draw(pass);
  pass.end();
});
