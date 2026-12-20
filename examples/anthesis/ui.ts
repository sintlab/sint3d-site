import type { Plant, Rgb } from './genome.ts';

export interface UiOptions {
  enabled: boolean;
  seed: string;
  onSeed: (seed: string) => void;
  onNext: () => void;
  onSound: () => boolean;
}
export interface Ui {
  describe(plant: Plant): void;
  setSeed(seed: string): void;
}

const css = /* css */ `
.anthesis { position: absolute; pointer-events: none; overflow: hidden; color: #ece6da; font-family: "Avenir Next", "Helvetica Neue", Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; user-select: none; }
.anthesis * { box-sizing: border-box; }
.anthesis .caps { font-size: 10px; letter-spacing: 0.28em; text-transform: uppercase; font-weight: 500; }
.anthesis .mark { position: absolute; left: 4.2%; top: 6%; }
.anthesis .mark b { display: block; font-weight: 600; letter-spacing: 0.42em; font-size: 11px; }
.anthesis .mark i { display: block; margin-top: 10px; font-family: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif; font-style: italic; font-size: 15px; letter-spacing: 0.02em; opacity: 0.72; text-transform: none; }
.anthesis .stroke { display: block; width: 28px; height: 1px; background: #ff5a1f; margin: 12px 0 0; transform-origin: left; }
.anthesis .name { position: absolute; left: 0; right: 0; bottom: 5.5%; text-align: center; }
.anthesis .name .caps { opacity: 0.5; }
.anthesis .name input { pointer-events: auto; display: block; margin: 8px auto 0; width: min(80%, 560px); background: none; border: 0; outline: 0; padding: 0; text-align: center; color: inherit; caret-color: #ff5a1f;
  font-family: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif; font-style: italic; font-size: clamp(24px, 3.4vw, 42px); letter-spacing: 0.01em; line-height: 1.15; }
.anthesis .name input::selection { background: rgba(255, 90, 31, 0.35); }
.anthesis .name .line { display: block; width: 22px; height: 1px; margin: 10px auto 0; background: #ece6da; opacity: 0.3; }
.anthesis .spec { position: absolute; left: 4.2%; bottom: 7.5%; opacity: 0.62; line-height: 2; }
.anthesis .dots { display: flex; gap: 6px; margin-bottom: 10px; }
.anthesis .dots span { width: 9px; height: 9px; border-radius: 50%; transition: background 1.2s ease; }
.anthesis .side { position: absolute; right: 4.2%; bottom: 7.5%; text-align: right; }
.anthesis button { pointer-events: auto; display: block; margin: 0 0 0 auto; padding: 7px 0; background: none; border: 0; color: inherit; font: inherit; letter-spacing: inherit; text-transform: inherit; cursor: pointer; opacity: 0.62; transition: opacity 0.25s ease, letter-spacing 0.4s ease; }
.anthesis button:hover, .anthesis button:focus-visible { opacity: 1; letter-spacing: 0.34em; outline: 0; }
.anthesis button em { font-style: normal; color: #ff5a1f; }
.anthesis .hint { position: absolute; right: 4.2%; top: 6%; text-align: right; opacity: 0.45; line-height: 2; transition: opacity 1.6s ease; }
.anthesis .swap { transition: opacity 0.7s ease, transform 0.9s cubic-bezier(0.2, 0.7, 0.2, 1); }
.anthesis .swap.out { opacity: 0; transform: translateY(6px); }
.anthesis.small .spec, .anthesis.small .hint { display: none; }
.anthesis.small .side { top: 6%; bottom: auto; }
@media (prefers-reduced-motion: reduce) { .anthesis .swap { transition: none; } }
`;

const hex = (c: Rgb): string => `#${c.map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0')).join('')}`;

export function createUi(options: UiOptions): Ui {
  if (!options.enabled) return { describe() {}, setSeed() {} };
  const canvas = document.querySelector('canvas')!;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  const root = document.createElement('div');
  root.className = 'anthesis';
  root.innerHTML = `
    <div class="mark caps"><b>Anthesis</b><span class="stroke"></span><i class="swap" data-genus></i></div>
    <div class="hint caps">drag to look<br>click the flower<br>move to stir the air</div>
    <div class="spec caps"><div class="dots"><span></span><span></span><span></span></div><div class="swap" data-spec></div></div>
    <div class="name"><span class="caps">a flower for</span><input type="text" maxlength="24" spellcheck="false" autocomplete="off" aria-label="Name of the flower"><span class="line"></span></div>
    <div class="side caps"><button type="button" data-next>next flower <em>↻</em></button><button type="button" data-sound>sound <em data-state>on</em></button></div>`;
  (canvas.parentElement ?? document.body).append(root);

  const place = (): void => {
    const box = canvas.getBoundingClientRect();
    const host = root.offsetParent;
    const origin = host instanceof HTMLElement && host !== document.body ? host.getBoundingClientRect() : undefined;
    root.style.left = `${origin ? box.left - origin.left - host!.clientLeft : box.left + window.scrollX}px`;
    root.style.top = `${origin ? box.top - origin.top - host!.clientTop : box.top + window.scrollY}px`;
    root.style.width = `${box.width}px`;
    root.style.height = `${box.height}px`;
    root.classList.toggle('small', box.width < 620);
  };
  place();
  window.addEventListener('resize', place);
  new ResizeObserver(place).observe(canvas);

  const input = root.querySelector('input')!;
  const genus = root.querySelector<HTMLElement>('[data-genus]')!;
  const spec = root.querySelector<HTMLElement>('[data-spec]')!;
  const dots = [...root.querySelectorAll<HTMLElement>('.dots span')];
  const hint = root.querySelector<HTMLElement>('.hint')!;
  const soundState = root.querySelector<HTMLElement>('[data-state]')!;
  input.value = options.seed;

  let timer: number | undefined;
  let applied = options.seed;
  const commit = (): void => {
    window.clearTimeout(timer);
    const seed = input.value.trim();
    if (!seed || seed === applied) return;
    applied = seed;
    try { history.replaceState(null, '', `?seed=${encodeURIComponent(seed)}`); } catch {}
    options.onSeed(seed);
  };
  input.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(commit, 700);
  });
  input.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Enter') { commit(); input.blur(); }
  });
  root.querySelector('[data-next]')!.addEventListener('click', () => options.onNext());
  root.querySelector('[data-sound]')!.addEventListener('click', () => { soundState.textContent = options.onSound() ? 'on' : 'off'; });
  const dismiss = (): void => { hint.style.opacity = '0'; };
  canvas.addEventListener('pointerdown', dismiss, { once: true });

  let serial = 0;
  return {
    describe(plant) {
      const mine = ++serial;
      const name = plant.title;
      const petals = `${plant.petals} petal${plant.petals === 1 ? '' : 's'}`;
      for (const el of [genus, spec]) el.classList.add('out');
      window.setTimeout(() => {
        if (mine !== serial) return;
        genus.textContent = name;
        spec.innerHTML = `${petals}<br>${plant.organs.length} organs · ${plant.palette.name}`;
        dots[0]!.style.background = hex(plant.palette.throat);
        dots[1]!.style.background = hex(plant.palette.mid);
        dots[2]!.style.background = hex(plant.palette.tip);
        for (const el of [genus, spec]) el.classList.remove('out');
      }, 650);
    },
    setSeed(seed) {
      applied = seed;
      input.value = seed;
      try { history.replaceState(null, '', `?seed=${encodeURIComponent(seed)}`); } catch {}
    },
  };
}
