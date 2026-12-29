# The guide

A 3D engine written directly on WebGPU and WGSL: you write WGSL kernels; the engine handles buffer layout, bindings, pipelines, the frame loop and errors. Read this page in full before writing anything; read a topic's page when you use that topic. Every option of the interface is on the topic pages.

| To do this | Read |
| --- | --- |
| Write your own draw and compute kernels; every option of buffers, kernels and passes | [Core](core.md) |
| Textures, 3D textures (volumes), compute kernels that write textures, samplers, offscreen targets, several colour targets, reading depth, read-back | [Textures](textures.md) |
| Cameras, several views (split screen, stereo, camera arrays), geometry, meshes, matrices | [Scene](scene.md) |
| Lighting, tone mapping, post-processing | [Colour](color.md) |
| Transparent sprites (captions, decals, glows, smoke) | [Sprites](sprites.md) |
| glTF models, skinning and animation, pose tables | [glTF](glb.md) |
| Gaussian splats, GPU sort | [Splats](splats.md) |
| Sphere particles, particle fluid, cloth, screen-space occlusion with one bounce and bloom, denoising for path tracing, swarms (one mesh drawn tens of thousands to millions of times, culled and levelled on the GPU, optionally skinned), light fields (camera array, quilt and interleaving for lenticular screens) | [Add-ons](addons.md) |
| Every example, by topic | [Examples](/examples/) |

## Installing

`npm install sint3d`, then `import * as sint3d from 'sint3d'`; add-ons are `sint3d/addons/<name>`. It is ES modules with no dependencies. Without a bundler, map `sint3d` to `node_modules/sint3d/sint3d.js` and `sint3d/addons/` to its `addons/` folder in an import map, and import add-ons with the `.js` ending. The package carries these docs, type declarations and `SKILL.md` for coding agents.

## Running an example

An example is one file, `main.ts`, and may use top-level `await`. The page gives it a canvas. Every example on this site runs in the browser beside its source.

## Example

A camera, the built-in mesh, and a compute kernel that writes the instance data directly.

```ts
import * as sint3d from 'sint3d';

const COUNT = 1000;
const wgsl = /* wgsl */ `
${sint3d.instanceWgsl}
struct Wave { time: f32, count: u32 }
@group(0) @binding(0) var<uniform> wave: Wave;
@group(0) @binding(1) var<storage, read_write> instances: array<Sint3dInstance>;

@compute @workgroup_size(64)
fn lift(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= wave.count) { return; }
  let x = f32(id.x % 40u) - 20.0;
  let z = f32(id.x / 40u) - 12.0;
  let y = sin(wave.time * 2.0 + x * 0.4 + z * 0.3);
  instances[id.x].model = mat4x4f(vec4f(0.4, 0, 0, 0), vec4f(0, 0.4, 0, 0), vec4f(0, 0, 0.4, 0), vec4f(x, y, z, 1));
  instances[id.x].color = vec4f(0.5 + 0.5 * y, 0.6, 1.0, 1.0);
}
`;

const gpu = await sint3d.init(document.querySelector('canvas')!, { dev: true });
const camera = sint3d.camera(gpu, { label: 'camera', fovY: Math.PI / 4, near: 0.1, far: 200, eye: [0, 18, 34], target: [0, 0, 0] });
const cubes = await sint3d.mesh(gpu, { label: 'cubes', geometry: sint3d.box(gpu, { label: 'box' }), view: camera, count: COUNT });
const wave = gpu.buffer({ label: 'wave', wgsl, struct: 'Wave', usage: 'uniform' });
const lift = await gpu.computeKernel({ label: 'lift', code: wgsl, bindings: { wave, instances: cubes.instances } });

gpu.frame((frame) => {
  wave.write(0, { time: frame.time, count: COUNT });
  frame.compute(lift, Math.ceil(COUNT / 64));
  const pass = frame.pass({ label: 'main', depth: 'clear' });
  cubes.draw(pass);
  pass.end();
});
```

## The interface

Calls marked `await` must be awaited; `?` marks an option. Each topic page explains every option.

```ts
// Core (core.md, textures.md)
const gpu = await sint3d.init(canvas, { dev: true });
gpu.buffer({ label, wgsl, struct, usage: 'uniform' | 'storage', count? })   // built from a WGSL struct, written by field name
   .write(row, { field: value })   .fill((row) => ({ all fields }))   await .read(row)   .version
await gpu.drawKernel({ label, code, bindings, depth?, blend?, cullMode?, indices?, format?, samples? })
await gpu.computeKernel({ label, code, bindings })
gpu.texture({ label, source | (width, height, data), mips?, depth?, storage? })   // depth: a 3D texture; storage: compute kernels can write it
gpu.sampler({ label, filter?, address?, anisotropy? })
gpu.target({ label, width, height, format?, samples?, color? }) // offscreen target: .view, .depthView, await .read(); color: false is depth only
gpu.frame((frame) => { ... })                                   // frame.time, frame.dt, frame.index
frame.compute(kernel, workgroups)
frame.write(buffer, row, { field: value })                      // takes effect in command order
const pass = frame.pass({ label, target?, clear?: [r, g, b, a], depth? });   pass.draw(kernel, vertices, instances?);   pass.end();
gpu.canvas.width, gpu.canvas.height                             // the canvas size in pixels, readable outside the frame callback too

// 3D (scene.md)
sint3d.camera(gpu, { label, fovY, near, far, eye, target })     sint3d.views(gpu, { label, views: [{ ...camera options, viewport }] })
sint3d.box(gpu, { label, size? })   sint3d.plane(...)   sint3d.geometry(gpu, { label, positions, normals?, uvs?, indices })
await sint3d.mesh(gpu, { label, geometry, view, count? })       // .instances (model, color), .draw(pass)
sint3d.mat4.multiply / translation / scaling / rotationX / rotationY / rotationZ / compose / lookAt / perspective

// One page each
await sint3d.sprites(gpu, { label, view, texture, count, sort? })           // .rows, .sort(frame), .draw(pass)
await sint3d.model(gpu, { label, data: await sint3d.loadGlb(url), view })   // .draw(pass), .bounds, .transform
await sint3d.splats(gpu, { label, data: await sint3d.loadPly(url), view })  // .sort(frame), .draw(pass), .rows
sint3d.colorWgsl   sint3d.displayWgsl()   sint3d.blitWgsl
// Structs to paste into WGSL: viewWgsl, vertexWgsl, instanceWgsl, spriteWgsl, splatWgsl, modelWgsl
```

## What you must know

**Kernels and buffers**

- A kernel is a complete piece of WGSL. `bindings` gives each `@group(0) @binding(n)` variable an object **by variable name**: a buffer, a camera, a `texture.view`, a sampler.
- A buffer and the kernels that use it paste the same struct definition: keep the struct in one string and use it in both places (the `wgsl` of `gpu.buffer` only has to contain that struct). Write by field name, give vectors as lists of numbers, never compute offsets yourself. `bool` cannot go in a buffer; use `u32`.
- Vertex data lives in storage buffers and the shader reads it with `@builtin(vertex_index)`. There are no vertex attributes.
- The number given to `frame.compute` is a workgroup count: `Math.ceil(count / workgroup_size)`, and the shader checks its own bounds first.
- After a compute kernel writes the `rows` of splats or sprites, do `rows.version++` so the sort runs again. Other buffers need nothing.
- To change many rows every frame, write a compute kernel; to fill many rows once, use `fill` rather than calling `write` in a loop.
- `buffer.write` takes effect before **all commands** of the frame. When one kernel needs different parameters within one frame (the time of each substep), call `frame.write` before each dispatch.

**Passes and order**

- A 3D pass takes `depth: 'clear'`. Your own draw kernels use `depth: 'test-write'` for opaque things and `depth: 'test'` with `blend` for transparent ones. A kernel with depth can only draw into a pass with depth.
- First drawn, first down: opaque things first, then splats, sprites and anything transparent. Call `sort(frame)` before opening the pass.
- `pass.end()` must be called.

**Coordinates and colour**

- Right-handed, Y up, a camera looks down its own −Z. Angles are radians, `fovY` included. Matrices are column-major. Counter-clockwise triangles face front.
- Cameras have no `aspect`: the aspect ratio follows the pixels the view covers.
- Texture coordinate (0, 0) is the top-left of the image. Textures made from images are premultiplied; pair them with `blend: 'premultiplied'`.
- Colours are display-encoded (sRGB): what a fragment writes is what shows. Lighting has to be done in linear light; see [Colour](color.md).

**Writing**

- TypeScript with erasable syntax only (no `enum`, no `namespace`), and no `any`.
- Type checking is strict: indexing an array gives a type that includes `undefined`. Write `list[i]!`, or use destructuring or `for...of`.
- Write options inline as object literals at the call, so a misspelled option name is caught by the type check.
- Every object has a `label`; errors are located by it. Pass `dev: true` to `init`.
- Animate only with `frame.time` and `frame.dt`, never the wall clock or `Math.random()` (if you need randomness, use your own seeded generator), so every run looks the same.
- WGSL reserved words cannot be identifiers. The ones people hit most often (tested in WebKit and Chrome, both refuse to compile): `smooth`, `filter`, `target`, `pass`, `ref`, `set`, `get`, `self`, `type`, `mod`, `final`, `shared`, `common`, `from`, `of`, `new`, `move`, `match`, `precise`, `resource`. When an identifier carries the engine's name, write it in full, `sint3d`: `sint` alone is a WebGPU format suffix (`rgba8sint`).
- Errors are `Sint3dError`, in English, carrying the object's label; shader errors carry the line number and the source line. Fix what they say.
- For anything the engine does not wrap, use native WebGPU on `gpu.device`.
