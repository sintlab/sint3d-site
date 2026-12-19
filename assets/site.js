// Page behaviour. The page is complete without it; this adds the theme keys, copy keys, the header line,
// section rules drawing in, the mistake reel, the example filter, full screen, and the home page's demo window.
const root = document.documentElement;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const press = (keys, chosen) => { for (const key of keys) key.setAttribute('aria-pressed', String(key === chosen)); };
// Counted events go to Umami when the page has it (see /privacy/); without it this does nothing.
const track = (name, data) => { try { window.umami?.track(name, data); } catch {} };

// Theme: system, light or dark. The choice stays on this device; the first paint is set by the inline script in <head>.
const media = matchMedia('(prefers-color-scheme: dark)');
const themeKeys = document.querySelectorAll('[data-theme-set]');
const applyTheme = () => {
  const choice = localStorage.getItem('theme') ?? 'system';
  root.dataset.theme = choice === 'system' ? (media.matches ? 'dark' : 'light') : choice;
  press(themeKeys, [...themeKeys].find((k) => k.dataset.themeSet === choice));
};
for (const key of themeKeys) key.addEventListener('click', () => { localStorage.setItem('theme', key.dataset.themeSet); applyTheme(); });
media.addEventListener('change', applyTheme);
applyTheme();

// Copy keys: copy the text of the element they name; the glyph turns into a tick for a moment.
for (const key of document.querySelectorAll('[data-copy]')) {
  key.addEventListener('click', async () => {
    await navigator.clipboard.writeText(document.getElementById(key.dataset.copy)?.textContent.trim() ?? '');
    key.classList.add('is-done');
    clearTimeout(key.timer);
    key.timer = setTimeout(() => key.classList.remove('is-done'), 1400);
  });
}

// Header: an engraved line under it once the page has scrolled.
const top = document.querySelector('.top');
if (top) {
  const mark = () => top.classList.toggle('is-scrolled', scrollY > 8);
  addEventListener('scroll', mark, { passive: true });
  mark();
}

// Section rules draw in from the left when they come into view, once.
const seen = new IntersectionObserver((entries) => {
  for (const entry of entries) if (entry.isIntersecting) { entry.target.classList.add('is-in'); seen.unobserve(entry.target); }
}, { rootMargin: '0px 0px -10% 0px' });
for (const rule of document.querySelectorAll('.rule')) still ? rule.classList.add('is-in') : seen.observe(rule);

// Covers fade in as each one loads.
for (const img of document.querySelectorAll('.tile img')) {
  if (img.complete) img.classList.add('on');
  else img.addEventListener('load', () => img.classList.add('on'), { once: true });
}

// Mistake reel: a selector key per mistake; arrow keys move between them.
for (const reel of document.querySelectorAll('[data-reel]')) {
  const keys = [...reel.querySelectorAll('[data-mistake]')];
  const bodies = reel.querySelectorAll('[data-mistake-body]');
  const show = (key) => {
    press(keys, key);
    for (const body of bodies) body.hidden = body.dataset.mistakeBody !== key.dataset.mistake;
  };
  keys.forEach((key, i) => {
    key.addEventListener('click', () => show(key));
    key.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      const next = keys[(i + step + keys.length) % keys.length];
      next.focus();
      show(next);
    });
  });
}

// Example filter: selector keys show one topic or all, without leaving the page.
const filter = document.querySelector('[data-filter]');
if (filter) {
  const keys = filter.querySelectorAll('button');
  for (const key of keys) {
    key.addEventListener('click', () => {
      press(keys, key);
      for (const tile of document.querySelectorAll('.tile')) tile.hidden = key.dataset.topic !== 'all' && tile.dataset.topic !== key.dataset.topic;
    });
  }
}

// Full screen for an example's screen.
for (const key of document.querySelectorAll('[data-fullscreen]')) {
  const screen = key.closest('.demo')?.querySelector('.demo__screen');
  if (!screen?.requestFullscreen) { key.hidden = true; continue; }
  key.addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : screen.requestFullscreen()));
}

// Demo window: one scene at a time in a frame. The scene's still shows at once; the live frame fades in over it
// after its first frame. Off screen the scene pauses and the lamp goes idle; the readings come from the frame.
const demo = document.querySelector('[data-demo]');
if (demo) {
  const screen = demo.querySelector('.demo__screen');
  const keys = [...demo.querySelectorAll('[data-scene]')];
  const name = demo.querySelector('[data-scene-name]');
  const lamp = demo.querySelector('.lamp');
  const readings = demo.querySelectorAll('[data-read]');
  let frame = null;
  let visible = true;
  let running = false;
  const send = (kind) => frame?.contentWindow?.postMessage({ sint3d: true, kind }, location.origin);
  const setLamp = () => lamp.classList.toggle('lamp--busy', running && visible);
  const still_ = (key, text = '') => {
    screen.replaceChildren();
    screen.insertAdjacentHTML('beforeend', `<img src="${key.dataset.poster}" alt="">${text ? `<div class="fallback">${text}</div>` : ''}`);
  };
  const play = (key, live = true) => {
    press(keys, key);
    name.textContent = key.textContent.trim();
    for (const node of readings) node.textContent = '—';
    frame = null;
    running = false;
    setLamp();
    still_(key, navigator.gpu || !live ? '' : 'This page needs a browser with WebGPU.');
    if (!live || !navigator.gpu) return;
    frame = document.createElement('iframe');
    frame.title = `${key.textContent.trim()}, running live`;
    frame.src = `/examples/${key.dataset.scene}/embed/`;
    frame.addEventListener('load', () => { if (!visible) send('pause'); }, { once: true });
    screen.append(frame);
  };
  addEventListener('message', (event) => {
    if (event.origin !== location.origin || !event.data?.sint3d || !frame || event.source !== frame.contentWindow) return;
    const data = event.data;
    if (data.kind === 'ready') { frame.classList.add('is-on'); running = true; setLamp(); }
    if (data.kind === 'read') for (const node of readings) node.textContent = data[node.dataset.read] ?? '—';
    if (data.kind === 'fail') { const key = keys.find((k) => k.getAttribute('aria-pressed') === 'true'); play(key, false); still_(key, data.text); }
  });
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; send(visible ? 'resume' : 'pause'); setLamp(); }).observe(screen);
  keys.forEach((key, i) => {
    key.addEventListener('click', () => play(key));
    key.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      const next = keys[(i + step + keys.length) % keys.length];
      next.focus();
      play(next);
    });
  });
  // With reduced motion the window shows the still until a scene key is pressed.
  play(keys[0], !still);
  if (!navigator.gpu) track('no-webgpu', { page: 'home' });
}
