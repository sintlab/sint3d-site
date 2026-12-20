// Runs one example on its page.
// Sizes the canvas to its box and again whenever the box changes (full screen, a phone turning, a window being
// resized), drives frames only while the canvas is on screen and the tab is visible,
// reports frames per second and the engine's draw and dispatch counts, and shows the cover picture
// with a short note when the browser has no WebGPU or the example stops.
// Inside the home page's demo window (?embed) the parent pauses and resumes it and receives the readings.
import { setFrameDriver } from 'sint3d';

const canvas = document.querySelector('canvas');
const embed = document.body.classList.contains('embed');
const screen = canvas.parentElement;
const post = (message) => { if (embed && parent !== window) parent.postMessage({ sint3d: true, ...message }, location.origin); };

const NO_WEBGPU = 'This page needs a browser with WebGPU.';

// Until the first frame the cover stays under the canvas with a note, so a slow download (the
// strawberry's splats are 20 MB) does not look like a dead window. Removed on the first frame or on failure.
let waiting = embed || !screen.dataset.cover ? [] : (() => {
  screen.insertAdjacentHTML('afterbegin', `<img class="wait" src="${screen.dataset.cover}" alt=""><div class="fallback wait">Loading</div>`);
  canvas.style.opacity = '0'; // a configured canvas shows opaque black before its first frame
  return [...screen.querySelectorAll('.wait')];
})();
const ready = () => { for (const el of waiting) el.remove(); waiting = []; canvas.style.opacity = ''; };

function fail(text) {
  post({ kind: 'fail', text });
  light(false);
  ready();
  if (embed) return;
  const cover = screen.dataset.cover;
  screen.insertAdjacentHTML('beforeend', `${cover ? `<img src="${cover}" alt="">` : ''}<div class="fallback">${text}</div>`);
  canvas.remove();
}

// The canvas's pixel size: its box times the pixel ratio. The ratio is at most 2 (1.5 in the home page's demo
// window); data-ratio caps it lower for heavy examples (strawberry: 1.5 million splats, all on screen). Full screen
// on a large display is held to about 4 million pixels.
const MAX_PIXELS = 2560 * 1600;
function measure() {
  const box = canvas.getBoundingClientRect();
  let ratio = Math.min(devicePixelRatio || 1, embed ? 1.5 : 2, Number(canvas.dataset.ratio) || 2);
  const pixels = box.width * box.height * ratio * ratio;
  if (pixels > MAX_PIXELS) ratio *= Math.sqrt(MAX_PIXELS / pixels);
  // Even sizes: several examples build targets at half the canvas size (711 would give 355.5).
  return [Math.max(2, 2 * Math.round((box.width * ratio) / 2)), Math.max(2, 2 * Math.round((box.height * ratio) / 2))];
}
function size() {
  [canvas.width, canvas.height] = measure();
}
// When the box changes the new size is set between two frames, at most every 100 ms while it keeps changing.
// The examples see the new frame size at the start of the next frame and rebuild what depends on it.
let resized = false;
let sizedAt = 0;
function resize(ms) {
  if (!resized || ms - sizedAt < 100) return;
  resized = false;
  sizedAt = ms;
  const [width, height] = measure();
  if (width !== canvas.width || height !== canvas.height) [canvas.width, canvas.height] = [width, height];
}

let paused = false;
let onScreen = true;
let wake = () => {};
new ResizeObserver(() => { resized = true; wake(); }).observe(canvas);
addEventListener('message', (event) => {
  if (event.origin !== location.origin || !event.data?.sint3d) return;
  if (event.data.kind === 'pause') paused = true;
  if (event.data.kind === 'resume') { paused = false; wake(); }
});
if (!embed) {
  new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; wake(); }).observe(canvas);
}
document.addEventListener('visibilitychange', () => wake());

const readings = document.querySelectorAll('[data-read]');
// The lamp on an example page: lit while frames are being drawn, idle while paused or stopped.
const lamp = embed ? null : document.querySelector('.demo .lamp');
let started = false;
const light = (on) => lamp?.classList.toggle('lamp--busy', on);
function show(values) {
  post({ kind: 'read', ...values });
  for (const node of readings) node.textContent = values[node.dataset.read] ?? '—';
}

setFrameDriver((gpu) => {
  let time = 0;
  let last;
  let scheduled = false;
  let frames = 0;
  let since = performance.now();
  const live = () => !paused && onScreen && !document.hidden;
  const tick = (ms) => {
    scheduled = false;
    if (!gpu.running) return;
    if (!live()) { last = undefined; light(false); return; }
    const dt = last === undefined ? 1 / 60 : Math.min((ms - last) / 1000, 1 / 15);
    last = ms;
    time += dt;
    resize(ms);
    try {
      gpu.step(time, dt);
    } catch (error) {
      fail(`Stopped: ${error.message}`);
      return;
    }
    if (frames++ === 0) post({ kind: 'ready' });
    if (!started || !lamp?.classList.contains('lamp--busy')) { started = true; light(true); ready(); }
    if (ms - since > 500) {
      const counts = gpu.snapshot().lastFrame;
      show({ fps: Math.round((frames * 1000) / (ms - since)), draws: counts.draws, dispatches: counts.dispatches });
      frames = 0;
      since = ms;
    }
    wake();
  };
  wake = () => {
    if (scheduled || !gpu.running || !live()) return;
    scheduled = true;
    requestAnimationFrame(tick);
  };
  wake();
});

addEventListener('error', (event) => fail(`Stopped: ${event.message}`));
addEventListener('unhandledrejection', (event) => fail(`Stopped: ${event.reason?.message ?? event.reason}`));

if (!navigator.gpu) {
  fail(NO_WEBGPU);
} else {
  size();
  try {
    await import(canvas.dataset.main);
  } catch (error) {
    fail(error?.kind === 'unsupported' || /adapter|webgpu/i.test(String(error?.message)) ? NO_WEBGPU : `Stopped: ${error?.message ?? error}`);
  }
}
