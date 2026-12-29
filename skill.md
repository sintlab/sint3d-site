---
name: sint3d
description: Use when building 3D in the browser with the sint3d package (a 3D engine written directly on WebGPU and WGSL) - meshes, glTF models with skinning, transparent sprites, gaussian splats (3DGS), several views, GPU particles and fluids, your own WGSL draw and compute kernels. Read it before writing code that imports sint3d.
---

# Building with sint3d

sint3d is a low-level 3D engine made for coding agents. You write WGSL kernels; the engine handles buffer layout, bindings, pipelines and the frame loop, and turns every GPU error into an exception that carries the object's label and the offending source line. Paths below are relative to the package (`node_modules/sint3d/`).

## The loop

1. Read `docs/api.md` in full. Its last section, the things you must know, covers the usual mistakes.
2. Read the topic page for the task, usually one or two:

   | The task has | Read |
   | --- | --- |
   | Your own draw or compute kernels; every option of buffers, kernels and passes | `docs/core.md` |
   | Textures, volumes (3D textures), offscreen targets, post-processing, read-back | `docs/textures.md` |
   | Cameras, split screen, stereo, camera arrays, meshes | `docs/scene.md` |
   | Lighting, tone mapping | `docs/color.md` |
   | Captions, decals, glows | `docs/sprites.md` |
   | glTF models, skinning and animation | `docs/glb.md` |
   | Gaussian splats, GPU sorting | `docs/splats.md` |
   | Many shaded spheres, fluid, cloth; ambient occlusion, bounce light, bloom; denoising a path tracer; one mesh drawn tens of thousands to a million times | `docs/addons.md` |

3. Write the code. Create the engine with `dev: true` while developing.
4. Run it in a browser with WebGPU and collect what went wrong (below). An error message names the object, the line and the fix: do what it says.
5. No error is not the end. Take a picture of the canvas and look at it: a shader with wrong logic (black screen, bad framing, things drawn in the wrong order) throws nothing.

## Setting up

Install it with `npm install sint3d`. The same docs are also on the web at https://sint3d.com/docs/.

```js
import * as sint3d from 'sint3d';
import { swarm } from 'sint3d/addons/swarm';
```

- The package is ES modules with no dependencies. With a bundler the imports above work as they are.
- Without a bundler, add an import map to the page and import add-ons with the `.js` ending:

  ```html
  <script type="importmap">
  { "imports": { "sint3d": "/node_modules/sint3d/sint3d.js", "sint3d/addons/": "/node_modules/sint3d/addons/" } }
  </script>
  <script type="module">
  import * as sint3d from 'sint3d';
  import { swarm } from 'sint3d/addons/swarm.js';
  </script>
  ```

- TypeScript: the declarations use the WebGPU types (`GPUDevice` and so on). TypeScript 7 has them in its DOM library, so nothing else is needed. Its DOM library does not have the constants `GPUBufferUsage`, `GPUTextureUsage` and `GPUMapMode`, though: if your own native WebGPU code uses them, or you are on an older TypeScript, install `@webgpu/types`, add it to `types` in `tsconfig.json` and set `skipLibCheck: true`.
- WebGPU needs a secure context: serve the page from `localhost` or over HTTPS, not from `file://`.

## Finding out what went wrong

With `dev: true` the engine checks every shader, pipeline and frame.

- Creation calls (`gpu.drawKernel`, `gpu.computeKernel`, `sint3d.mesh`, loaders) reject with a `Sint3dError`. `error.kind` is the source (`usage`, `shader`, `pipeline`, `validation`), `error.label` the object, `error.message` the text. Let them reach the console, or catch `unhandledrejection` and `error` on `window` and print them.
- GPU validation errors raised by a frame arrive a moment later. `await gpu.check()` waits for the GPU and throws the first one; `gpu.errors` holds them all.
- `gpu.snapshot()` returns plain JSON: every object the engine created, what each kernel variable is bound to, and how many draws and dispatches the last frame made. Print it when the picture is empty and nothing threw.
- For a repeatable picture, drive the frames yourself instead of waiting for the screen: `gpu.step(time, dt)` draws one frame, and `await gpu.capture(time, dt)` draws one and returns `{ width, height, data }` with 8-bit RGBA rows from the top. Animate only from `frame.time` and `frame.dt`, never from the wall clock or `Math.random()`, or two runs will not give the same picture.

## Framing

Most rework is about framing and looks, not errors.

- Work out the bounds of the scene first, then place the camera: the distance from `eye` to `target` is about 1.2 × (scene radius / tan(fovY / 2)). `fovY` is in radians, usually 0.6 to 0.8. Looking down at an angle, near things are bigger than the radius suggests, so leave another tenth; flat things (ground, terrain) hit the sides first, so raise the angle to fill the frame.
- Give `near` and `far` at the scale of the scene, not 0.001 and 1e6.
- Never compute an aspect ratio yourself: each view uses the pixels it covers.
- A black screen: check that the pass has `depth: 'clear'`, that the kernel's `depth` matches the pass, that `pass.end()` was called, and that your own buffers were written (new buffers are all zero; mesh instances start as the identity transform in white).

## Not included

There is no built-in PBR lighting and no WebGL fallback. Write lighting in your own kernel (`docs/color.md`). Anything the engine does not wrap is plain WebGPU on `gpu.device`; give native objects a `label` too.
