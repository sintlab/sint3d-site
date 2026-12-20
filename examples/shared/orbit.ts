export type Vec3 = [number, number, number];
export interface Ray { origin: Vec3; direction: Vec3 }

export interface OrbitOptions {
  eye: Vec3;
  target: Vec3;
  fovY: number;
  up?: 1 | -1;
  pitch?: [number, number];
  zoom?: [number, number];
  spin?: number;
  onClick?: (ray: Ray, event: PointerEvent) => void;
}

export interface Orbit {
  update(dt: number): Vec3;
  readonly target: Vec3;
  readonly up: Vec3;
  readonly dragging: boolean;
  fovY: number;
  ray(clientX: number, clientY: number): Ray;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export function fitFovY(fovY: number, aspect: number, wide = 1): number {
  return aspect >= wide ? fovY : 2 * Math.atan((Math.tan(fovY / 2) * wide) / aspect);
}

export function hitPlane(ray: Ray, height: number): Vec3 | undefined {
  if (Math.abs(ray.direction[1]) < 1e-6) return undefined;
  const t = (height - ray.origin[1]) / ray.direction[1];
  if (t <= 0) return undefined;
  return [ray.origin[0] + ray.direction[0] * t, height, ray.origin[2] + ray.direction[2] * t];
}

export function orbit(canvas: HTMLCanvasElement, options: OrbitOptions): Orbit {
  const sign = options.up ?? 1;
  const up: Vec3 = [0, sign, 0];
  const target: Vec3 = [...options.target];
  const offset = sub(options.eye, target);
  const start = Math.hypot(...offset);
  let yaw = Math.atan2(offset[0], offset[2]);
  let pitch = Math.asin((offset[1] * sign) / start);
  let distance = start;
  const [minPitch, maxPitch] = options.pitch ?? [-0.15, 1.45];
  let eye: Vec3 = [...options.eye];
  let press: { x: number; y: number; id: number; moved: boolean } | undefined;
  let idle = Infinity;

  canvas.style.touchAction = 'pan-y';
  canvas.style.cursor = 'grab';
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    press = { x: event.clientX, y: event.clientY, id: event.pointerId, moved: false };
    try { canvas.setPointerCapture(event.pointerId); } catch {}
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!press || event.pointerId !== press.id) return;
    const dx = event.clientX - press.x, dy = event.clientY - press.y;
    if (!press.moved && Math.hypot(dx, dy) < 6) return;
    if (!press.moved) canvas.style.cursor = 'grabbing';
    press.moved = true;
    yaw -= dx * 0.008;
    pitch = Math.min(maxPitch, Math.max(minPitch, pitch + dy * 0.006));
    press.x = event.clientX;
    press.y = event.clientY;
    idle = 0;
  });
  const release = (event: PointerEvent, click: boolean): void => {
    if (!press || event.pointerId !== press.id) return;
    const moved = press.moved;
    press = undefined;
    canvas.style.cursor = 'grab';
    if (click && !moved) options.onClick?.(api.ray(event.clientX, event.clientY), event);
  };
  canvas.addEventListener('pointerup', (event) => release(event, true));
  canvas.addEventListener('pointercancel', (event) => release(event, false));
  if (options.zoom) {
    const [near, far] = options.zoom;
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      distance = Math.min(start * far, Math.max(start * near, distance * Math.exp(event.deltaY * 0.001)));
      idle = 0;
    }, { passive: false });
  }

  const api: Orbit = {
    target,
    up,
    fovY: options.fovY,
    get dragging() { return press?.moved ?? false; },
    update(dt) {
      idle += dt;
      if (options.spin && !press?.moved && idle > 2) yaw += options.spin * dt;
      eye = [
        target[0] + distance * Math.cos(pitch) * Math.sin(yaw),
        target[1] + sign * distance * Math.sin(pitch),
        target[2] + distance * Math.cos(pitch) * Math.cos(yaw),
      ];
      return eye;
    },
    ray(clientX, clientY) {
      const box = canvas.getBoundingClientRect();
      const x = ((clientX - box.left) / box.width) * 2 - 1;
      const y = 1 - ((clientY - box.top) / box.height) * 2;
      const forward = normalize(sub(target, eye));
      const right = normalize(cross(forward, up));
      const upward = cross(right, forward);
      const h = Math.tan(api.fovY / 2);
      const aspect = box.width / box.height;
      const direction = normalize([0, 1, 2].map((k) => forward[k]! + right[k]! * x * h * aspect + upward[k]! * y * h) as Vec3);
      return { origin: [...eye], direction };
    },
  };
  return api;
}
