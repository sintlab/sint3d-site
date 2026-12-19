// Compute into instances. A compute kernel advances particle state and writes each mesh instance’s transform and colour. The CPU writes one time step per frame.
// Example code for sint3d, MIT licence. https://sint3d.com/examples/particles/
import * as sint3d from 'sint3d';

const COUNT = 32768;

const simWgsl = /* wgsl */ `
${sint3d.instanceWgsl}

struct Particle {
  position: vec3f,
  size: f32,
  velocity: vec3f,
  hue: f32,
}

struct Sim {
  dt: f32,
  count: u32,
}

@group(0) @binding(0) var<uniform> sim: Sim;
@group(0) @binding(1) var<storage, read_write> particles: array<Particle>;
@group(0) @binding(2) var<storage, read_write> instances: array<Sint3dInstance>;

@compute @workgroup_size(64)
fn step(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= sim.count) { return; }
  var p = particles[i];
  let toCenter = -p.position;
  let distance = max(length(toCenter), 0.3);
  p.velocity += toCenter / (distance * distance * distance) * 4.0 * sim.dt;
  p.position += p.velocity * sim.dt;
  particles[i] = p;

  let s = p.size;
  instances[i].model = mat4x4f(
    vec4f(s, 0.0, 0.0, 0.0),
    vec4f(0.0, s, 0.0, 0.0),
    vec4f(0.0, 0.0, s, 0.0),
    vec4f(p.position, 1.0),
  );
  let speed = clamp(length(p.velocity) * 0.5, 0.0, 1.0);
  let base = mix(vec3f(0.28, 0.28, 0.3), vec3f(0.91, 0.9, 0.88), p.hue * p.hue);
  let hot = mix(vec3f(1.0, 0.38, 0.1), vec3f(1.0, 0.82, 0.7), smoothstep(0.9, 1.0, speed));
  instances[i].color = vec4f(mix(base, hot, smoothstep(0.5, 0.9, speed) * (0.55 + 0.45 * p.hue)), 1.0);
}
`;

const gpu = await sint3d.init(document.querySelector('canvas')!, { dev: true });
const camera = sint3d.camera(gpu, { label: 'camera', fovY: Math.PI / 4, near: 0.1, far: 100, eye: [0, 4.2, 10.4], target: [0, -0.5, 0] });
const cubes = await sint3d.mesh(gpu, { label: 'particles', geometry: sint3d.box(gpu, { label: 'box' }), view: camera, count: COUNT });

let seed = 12345;
const random = (): number => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};

const particles = gpu.buffer({ label: 'particle state', wgsl: simWgsl, struct: 'Particle', usage: 'storage', count: COUNT });
particles.fill(() => {
  const radius = 1.5 + 3 * Math.sqrt(random());
  const angle = random() * Math.PI * 2;
  const speed = Math.sqrt(4 / radius) * (0.85 + 0.3 * random());
  return {
    position: [radius * Math.cos(angle), (random() - 0.5) * 0.3, radius * Math.sin(angle)],
    size: 0.02 + 0.03 * random() ** 2,
    velocity: [-speed * Math.sin(angle), (random() - 0.5) * 0.15, speed * Math.cos(angle)],
    hue: random(),
  };
});

const sim = gpu.buffer({ label: 'sim', wgsl: simWgsl, struct: 'Sim', usage: 'uniform' });
const step = await gpu.computeKernel({ label: 'step', code: simWgsl, bindings: { sim, particles, instances: cubes.instances } });

gpu.frame((frame) => {
  sim.write(0, { dt: frame.dt, count: COUNT });
  frame.compute(step, Math.ceil(COUNT / 64));
  const pass = frame.pass({ label: 'main', clear: [0.055, 0.055, 0.063, 1], depth: 'clear' });
  cubes.draw(pass);
  pass.end();
});
