import { KIND, random, type Plant } from './genome.ts';

interface Note { at: number; midi: number; gain: number; long: number }

const SCALES: Record<string, number[]> = {
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  pentatonic: [0, 2, 4, 7, 9],
  minorPentatonic: [0, 3, 5, 7, 10],
  ionian: [0, 2, 4, 5, 7, 9, 11],
};
const CHARACTER: Record<string, { scale: string; tempo: number; root: number }> = {
  rosa: { scale: 'aeolian', tempo: 96, root: 55 },
  bellis: { scale: 'pentatonic', tempo: 112, root: 57 },
  lilium: { scale: 'lydian', tempo: 84, root: 53 },
  nelumbo: { scale: 'dorian', tempo: 88, root: 50 },
  papaver: { scale: 'minorPentatonic', tempo: 104, root: 52 },
  dahlia: { scale: 'dorian', tempo: 108, root: 55 },
  prunus: { scale: 'pentatonic', tempo: 100, root: 59 },
  tulipa: { scale: 'ionian', tempo: 92, root: 53 },
  orchis: { scale: 'lydian', tempo: 88, root: 56 },
  cosmos: { scale: 'pentatonic', tempo: 116, root: 54 },
};

export interface Score {
  start(): void;
  toggle(): boolean;
  plant(plant: Plant, delay: number): void;
  puff(): void;
  update(time: number, tau: number, shedding: boolean): void;
}

export function createScore(): Score {
  let context: AudioContext | undefined;
  let master: GainNode | undefined;
  let reverb: ConvolverNode | undefined;
  let pad: { gain: GainNode; filter: BiquadFilterNode; a: OscillatorNode; b: OscillatorNode; c: OscillatorNode } | undefined;
  let air: { gain: GainNode; filter: BiquadFilterNode } | undefined;
  let on = true;
  let notes: Note[] = [];
  let cursor = 0;
  let lastTau = -Infinity;
  let rootMidi = 55;
  let phrase: Note[] = [];
  let bar = 2.4;
  let loopFrom = Infinity;
  let nextLoop = Infinity;

  const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

  function build(): void {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    context = new Ctor();
    master = context.createGain();
    master.gain.value = 0;
    const squash = context.createDynamicsCompressor();
    squash.threshold.value = -18;
    squash.ratio.value = 3;
    master.connect(squash).connect(context.destination);
    master.gain.linearRampToValueAtTime(on ? 0.9 : 0, context.currentTime + 1.5);

    const seconds = 3.6;
    const impulse = context.createBuffer(2, Math.floor(context.sampleRate * seconds), context.sampleRate);
    const r = random('anthesis/reverb');
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      let low = 0;
      let state = Math.floor(r(`seed.${channel}`) * 4294967296) || 1;
      for (let i = 0; i < data.length; i++) {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        const white = ((state >>> 0) / 4294967296) * 2 - 1;
        const t = i / data.length;
        const k = 0.5 * (1 - t) ** 2 + 0.03;
        low += (white - low) * k;
        data[i] = low * (1 - t) ** 2.6 * 1.6;
      }
    }
    reverb = context.createConvolver();
    reverb.buffer = impulse;
    const wet = context.createGain();
    wet.gain.value = 0.5;
    reverb.connect(wet).connect(master);

    const gain = context.createGain();
    gain.gain.value = 0;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 300;
    const make = (type: OscillatorType, level: number): OscillatorNode => {
      const osc = context!.createOscillator();
      osc.type = type;
      const g = context!.createGain();
      g.gain.value = level;
      osc.connect(g).connect(filter);
      osc.start();
      return osc;
    };
    pad = { gain, filter, a: make('sine', 0.5), b: make('triangle', 0.22), c: make('sine', 0.14) };
    filter.connect(gain);
    gain.connect(master);
    gain.connect(reverb);

    const noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const samples = noise.getChannelData(0);
    let state = 22222;
    for (let i = 0; i < samples.length; i++) {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      samples[i] = ((state >>> 0) / 4294967296) * 2 - 1;
    }
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const band = context.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 500;
    band.Q.value = 0.6;
    const airGain = context.createGain();
    airGain.gain.value = 0.012;
    source.connect(band).connect(airGain);
    airGain.connect(master);
    airGain.connect(reverb);
    source.start();
    air = { gain: airGain, filter: band };
    tune();
  }

  function tune(): void {
    if (!context || !pad) return;
    const t = context.currentTime;
    pad.a.frequency.setTargetAtTime(hz(rootMidi - 12), t, 0.8);
    pad.b.frequency.setTargetAtTime(hz(rootMidi - 5) * 1.003, t, 0.8);
    pad.c.frequency.setTargetAtTime(hz(rootMidi + 12) * 0.998, t, 0.8);
  }

  function strike(midi: number, gain: number, long: number, delay = 0): void {
    if (!context || !master || !reverb || !on) return;
    const t = context.currentTime + 0.03 + delay;
    const f = hz(midi);
    const out = context.createGain();
    out.gain.value = gain;
    const tone = context.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = Math.min(5200, 900 + f * 3.2);
    tone.connect(out);
    out.connect(master);
    const send = context.createGain();
    send.gain.value = 0.7;
    out.connect(send).connect(reverb);
    const partials: [number, number, number][] = [[1, 1, long], [2.001, 0.42, long * 0.6], [3.004, 0.18, long * 0.38], [4.012, 0.07, long * 0.25], [0.5, 0.16, long * 0.9]];
    for (const [ratio, level, decay] of partials) {
      const osc = context.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f * ratio;
      const env = context.createGain();
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(level, t + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0004, t + decay);
      osc.connect(env).connect(tone);
      osc.start(t);
      osc.stop(t + decay + 0.05);
    }
  }

  return {
    start() {
      if (!context) build();
      void context?.resume();
    },
    toggle() {
      on = !on;
      if (context && master) master.gain.setTargetAtTime(on ? 0.9 : 0, context.currentTime, 0.25);
      return on;
    },
    plant(plant, delay) {
      const character = CHARACTER[plant.archetypes[0]] ?? CHARACTER.rosa!;
      const r = random(`${plant.seed}/score`);
      const scale = SCALES[character.scale]!;
      rootMidi = character.root + Math.round(r.around('root') * 2);
      const beat = 60 / (character.tempo + r.around('tempo') * 6);
      const sixteenth = beat / 4;
      bar = beat * 4;
      const degree = (index: number): number => {
        const octave = Math.floor(index / scale.length);
        return rootMidi + scale[((index % scale.length) + scale.length) % scale.length]! + octave * 12;
      };
      const list: Note[] = [];
      list.push({ at: 0.05, midi: rootMidi - 12, gain: 0.2, long: 5 });
      list.push({ at: 0.05 + beat * 2, midi: rootMidi - 5, gain: 0.11, long: 4 });
      list.push({ at: 0.05 + beat * 4, midi: rootMidi, gain: 0.1, long: 4 });
      const petals = plant.organs.filter((o) => o.kind === KIND.petal);
      const every = Math.max(1, Math.ceil(petals.length / 26));
      const taken = new Set<number>();
      petals.forEach((petal, k) => {
        if (k % every !== 0) return;
        const raw = plant.bloomStart + Math.max(0, petal.delay) + 0.15;
        const slot = Math.round(raw / sixteenth);
        if (taken.has(slot)) return;
        taken.add(slot);
        const turn = ((petal.theta % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2);
        const index = Math.floor(turn * scale.length) + Math.round(petal.rank * (scale.length + 2));
        list.push({ at: slot * sixteenth, midi: degree(index) + (petals.length <= 8 ? 0 : 0), gain: 0.15 - 0.05 * petal.rank, long: 3.2 - 1.2 * petal.rank });
      });
      list.sort((a, b) => a.at - b.at);
      notes = list;
      const firstPetal = list.findIndex((n) => n.at >= plant.bloomStart);
      const head = list.slice(firstPetal, firstPetal + 5);
      const t0 = head[0]?.at ?? 0;
      phrase = head.map((n, i) => ({ at: i * beat * (i % 2 === 0 ? 1 : 0.75), midi: n.midi, gain: n.gain * 0.6, long: 3.6 })).map((n) => ({ ...n, at: n.at + 0 * t0 }));
      loopFrom = plant.bloomStart + plant.bloomSpan + bar;
      nextLoop = loopFrom;
      cursor = 0;
      lastTau = -delay - 1e-3 < 0 ? -Infinity : -delay;
      if (delay < 0) {
        while (cursor < notes.length && notes[cursor]!.at < -delay) cursor++;
        lastTau = -delay;
      }
      tune();
    },
    puff() {
      if (!context || !air || !on) return;
      const t = context.currentTime;
      air.gain.gain.cancelScheduledValues(t);
      air.gain.gain.setValueAtTime(air.gain.gain.value, t);
      air.gain.gain.linearRampToValueAtTime(0.11, t + 0.12);
      air.gain.gain.exponentialRampToValueAtTime(0.012, t + 2.2);
      air.filter.frequency.cancelScheduledValues(t);
      air.filter.frequency.setValueAtTime(380, t);
      air.filter.frequency.exponentialRampToValueAtTime(1900, t + 0.25);
      air.filter.frequency.exponentialRampToValueAtTime(500, t + 2.4);
      strike(rootMidi + 19, 0.05, 2.8, 0.05);
      strike(rootMidi + 24, 0.035, 2.8, 0.22);
    },
    update(_time, tau, shedding) {
      if (!context || !pad) { lastTau = tau; return; }
      if (tau < lastTau - 0.5) cursor = 0;
      while (cursor < notes.length && notes[cursor]!.at <= tau) {
        const n = notes[cursor]!;
        if (tau - n.at < 0.25 && !shedding) strike(n.midi, n.gain, n.long);
        cursor++;
      }
      if (!shedding && tau >= nextLoop) {
        for (const n of phrase) strike(n.midi, n.gain, n.long, n.at);
        nextLoop += bar * 4;
      }
      const grown = Math.min(1, Math.max(0, tau / 3));
      const opened = Math.min(1, Math.max(0, (tau - 2.6) / 5));
      const level = shedding ? 0.02 : 0.03 + 0.05 * grown + 0.05 * opened;
      const t = context.currentTime;
      pad.gain.gain.setTargetAtTime(level, t, 0.6);
      pad.filter.frequency.setTargetAtTime(240 + 900 * opened, t, 0.8);
      lastTau = tau;
    },
  };
}
