# Core: kernels, buffers, frames and passes

A topic page of [the guide](api.md). Read it when you write your own draw and compute kernels. Textures and offscreen targets are in [Textures](textures.md).

## The smallest draw kernel

An example is one file, `main.ts`, and may use top-level `await`. The page gives it a canvas.

```ts
import * as sint3d from 'sint3d';

const wgsl = /* wgsl */ `
struct Params { tint: vec3f, angle: f32 }
@group(0) @binding(0) var<uniform> params: Params;

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  var corners = array(vec2f(0.0, 0.7), vec2f(-0.6, -0.35), vec2f(0.6, -0.35));
  let c = cos(params.angle);
  let s = sin(params.angle);
  let p = corners[index];
  return vec4f(p.x * c - p.y * s, p.x * s + p.y * c, 0.0, 1.0);
}

@fragment
fn fragment() -> @location(0) vec4f {
  return vec4f(params.tint, 1.0);
}
`;

const gpu = await sint3d.init(document.querySelector('canvas')!, { dev: true });
const params = gpu.buffer({ label: 'params', wgsl, struct: 'Params', usage: 'uniform' });
const triangle = await gpu.drawKernel({ label: 'triangle', code: wgsl, bindings: { params } });

gpu.frame((frame) => {
  params.write(0, { tint: [1, 0.5, 0.2], angle: frame.time });
  const pass = frame.pass({ label: 'main', clear: [0, 0, 0, 1] });
  pass.draw(triangle, 3);
  pass.end();
});
```

## Interface

**`sint3d.init(canvas, { dev: true })` → `Promise<Gpu>`.** `dev` is dev mode: shader, pipeline and per-frame GPU errors all become `Sint3dError`, and draws and dispatches are counted. Turn it on in examples and during development. `alphaMode: 'premultiplied'` lets the page or window beneath show through the canvas (a transparent floating window, a character over a web page); colors written to the canvas must then be premultiplied (already multiplied by alpha), and clear with `[0, 0, 0, 0]`. The default `'opaque'` ignores the alpha channel.

| `Gpu` member | Description |
| --- | --- |
| `buffer({ label, wgsl, struct, usage, count?, indirect? })` → `StructBuffer` | Builds a buffer from a WGSL struct. `usage` is `'uniform'` or `'storage'`; `count` is the number of rows, default 1. `indirect: true` means the buffer is also used as the arguments of indirect draws and indirect dispatches |
| `drawKernel({ label, code, bindings?, ... })` → `Promise<DrawKernel>` | A draw kernel; options below |
| `computeKernel({ label, code, bindings?, entry? })` → `Promise<ComputeKernel>` | A compute kernel. `code` has a `@compute` entry point. When one piece of WGSL has several `@compute` entry points, give the function name in `entry`; with only one, leave it out. Kernels with the same source and options share one pipeline: however many you build, it is compiled once |
| `indices({ label, data })` → `Indices` | An index buffer. `data` is a `Uint16Array` or `Uint32Array` |
| `target({ label, width, height, format?, samples? })` → `Target` | An offscreen target: draw into it with `frame.pass({ target })`, then bind `target.view` to another kernel as a texture. `format` defaults to the canvas format; use `'rgba16float'` to store colours above 1. `samples: 4` is 4× anti-aliasing; `color: false` gives depth only (shadow maps, see [textures.md](textures.md)) |
| `texture({ label, width, height, depth?, format?, mips?, storage?, data? })`, `texture({ label, source, format?, mips?, flipY? })` → `Texture` | A texture. With `depth` it is a 3D texture; with `storage: true` compute kernels can write it. See [Textures](textures.md) |
| `sampler({ label, filter?, address?, anisotropy?, compare? })` → `GPUSampler` | A sampler. Defaults to linear filtering, clamped at the edges |
| `frame(callback)` | Sets the per-frame callback and starts the frame loop. Everything a frame does goes in the callback |
| `submit((frame) => { ... })` | Records commands once, without the frame callback, and submits them at once (returns synchronously). For one-off computation outside the frame loop; afterwards `await buffer.read()` gets the result directly |
| `device`, `format`, `depthFormat`, `canvas` | The native device, the canvas colour format, the depth format, the canvas. The canvas size in pixels is `gpu.canvas.width`, `gpu.canvas.height`; use it to build offscreen targets outside the frame callback |
| `snapshot()` | State you can `JSON.stringify`: the frame count, the draw count, the buffers built (with field offsets) and the kernels built (with what each variable is bound to), errors |
| `check()`, `errors`, `stop()`, `step()`, `capture()` | Wait for the GPU to finish and throw any error caught; the list of errors; stop the frame loop; draw one frame by hand; draw one frame and read back the pixels |

**Deciding when to draw a frame.** By default a frame is drawn on every `requestAnimationFrame`. To cap the frame rate (to save power or heat), stop drawing while hidden, or draw only when something changed, call `sint3d.setFrameDriver((gpu) => { ... })` before `gpu.frame()`: it is called once when `gpu.frame()` starts the loop and decides when to call `gpu.step(time, dt)` (in seconds), stopping once `gpu.running` is false; pass `null` to restore the default. Do not call it in examples: the run command uses it to inject fixed time steps.

**When the canvas changes size.** Going full screen, turning a phone or resizing the window changes the canvas box. Change `canvas.width` and `canvas.height` between two frames (outside the frame callback): the next frame's `frame.width` and `frame.height` are the new size, and passes into the canvas and the engine's own depth follow. The rest is yours to follow: at the start of the frame callback compare `frame.width` and `frame.height`, and when they change call `target.resize()` on your offscreen targets and `kernel.bind()` on the kernels that read them, and `camera.resize()` (a camera you `camera.set()` every frame picks up the new aspect ratio by itself). The add-ons each have a `resize()` (spheres, screen-space pipeline, denoise). Whether to widen the vertical field of view in portrait is up to the application.

**Kernels.** A kernel is a complete piece of WGSL plus `bindings`: an object for each variable with `@group` and `@binding`, **by variable name**. The engine builds the pipeline and bind groups. Variables the entry points do not use can be left out. `kernel.bind({ name: newObject })` changes a binding.

| What you can bind | How the shader declares it |
| --- | --- |
| `StructBuffer`, `usage: 'uniform'` | `var<uniform> x: MyStruct;` |
| `StructBuffer`, `usage: 'storage'` | `var<storage, read> x: array<MyStruct>;`; use `read_write` to write it in a compute kernel |
| A camera or view set (draw kernels only) | `var<uniform> view: Sint3dView;` |
| A texture's `texture.view`, an offscreen target's `target.view`, a native `GPUTextureView` | `var image: texture_2d<f32>;`; read it with `textureLoad(image, vec2u(pixel), 0)`, or with a sampler, `textureSample(image, pick, uv)` |
| A 3D texture's `texture.view` | `var cells: texture_3d<f32>;`; `textureSampleLevel(cells, pick, uvw, 0.0)` or `textureLoad(cells, vec3i(cell), 0)` |
| The `texture.view` of a texture with `storage: true` (written in a compute kernel) | `var cells: texture_storage_3d<rgba16float, write>;` (`texture_storage_2d` for 2D), with the same format as the texture; write it with `textureStore(cells, cell, value)` |
| An offscreen target's `target.depthView` | `var depth: texture_depth_2d;`; read it with `textureLoad` |
| The result of `gpu.sampler()` | `var pick: sampler;` (`sampler_comparison` when `compare` was given). The variable cannot be named `smooth`: it is a WGSL reserved word (tested: WebKit and Chrome both refuse to compile it) |
| A native `GPUBuffer` | The matching type |

The WGSL of the buffer and of the kernel must contain the same struct definition: write the struct in one string and paste it into both. The `wgsl` of `gpu.buffer` only has to contain the definition of that struct; it need not be a whole kernel.

When two kernels use the same buffer, each writes its own declaration: `var<storage, read_write>` in the compute kernel, `var<storage, read>` in the draw kernel (vertex and fragment stages cannot write storage buffers). So that is two pieces of WGSL that share the string holding the struct; the variable names may differ, and each kernel's `bindings` uses its own name.

| `drawKernel` option | Description |
| --- | --- |
| `depth` | `'none'` (default, for passes without depth). In a pass with depth: `'test-write'` for opaque things, `'test'` tests without writing, `'always'` neither tests nor writes |
| `blend` | Left out, the kernel overwrites. `'alpha'`: source colour × source alpha + destination × (1 − source alpha); `'premultiplied'`: source colour + destination × (1 − source alpha); `'additive'`: source colour + destination, ignoring alpha. Or a native `GPUBlendState`. With several colour targets that each blend their own way, give a list, with `undefined` for a target that does not blend |
| `cullMode` | `'none'` (default), `'back'`, `'front'`. Counter-clockwise is front |
| `indices` | Give the result of `gpu.indices()` to draw indexed: `@builtin(vertex_index)` gets the value from the index buffer, and the `count` of `pass.draw` is the number of indices. 16-bit or 32-bit follows the type of `data`; nothing else to declare |
| `format`, `samples` | Default: the canvas format, 1. A kernel that draws into an offscreen target must match the target; if it does not, `pass.draw` throws and says how to fix it. When the pass has several colour targets, `format` is a list, one entry per target; `format: []` writes depth only, into a `color: false` target, and the shader may have no `@fragment` |
| `topology`, `vertexEntry`, `fragmentEntry` | Default: `'triangle-list'`, the only entry point in the shader |

**`frame`, the argument of the frame callback**

| Member | Description |
| --- | --- |
| `time`, `dt`, `index` | Seconds since the first frame, seconds since the previous frame, the frame number. Animate only with these. Under a test harness that injects time, `dt` is always 1/60; with the engine's own frame loop, `dt` is 0 on frame 0 |
| `pass({ label, target?, clear?, depth?, depthFrom? })` → `Pass` | Opens a pass that draws onto the canvas, or into an offscreen target when `target` is given. `clear` defaults to `[0, 0, 0, 1]`; `'keep'` keeps what is there. `depth` left out means no depth; `'clear'` has depth; `'keep'` carries on the depth of earlier passes on the same target; `'read'` carries it on, read-only (see "Reading depth as a texture" in [Textures](textures.md)). `depthFrom: otherTarget` borrows the depth of another target (both targets must be the same size), together with `depth: 'keep'` or `'read'`: draw into A first, then test against A's depth while drawing into B |
| `compute(kernel, x, y?, z?)` | Dispatches a compute kernel. The numbers are workgroup counts: `Math.ceil(elementCount / workgroup_size)`; the shader must check its own bounds. When only the GPU knows the count, give `x` as `{ buffer, offset? }`: an `indirect: true` buffer holding three `u32`. Cannot be called while a pass is open |
| `write(buffer, row, values)` | Writes one row by field name, only the fields given, like `buffer.write`, but takes effect in this frame's command order: dispatches and passes after it read the values written here. Use it when one kernel needs several sets of parameters in one frame; see "Changing parameters within a frame" below. Cannot be called while a pass is open |
| `width`, `height`, `encoder`, `view` | The canvas size in pixels; the native command encoder and the canvas view |

| `Pass` member | Description |
| --- | --- |
| `draw(kernel, count, instanceCount?)` | `count` is the number of vertices, or of indices when the kernel has indices. The shader uses `@builtin(vertex_index)` and `@builtin(instance_index)`. A kernel bound to a view set draws once per view, and each view counts as one draw. When only the GPU knows the count, give `count` as `{ buffer, offset? }`: an `indirect: true` buffer holding the indirect draw arguments |
| `end()` | Must be called when drawing is done. Within one pass, first drawn, first down: opaque things first (`'test-write'`), transparent ones after (`'test'` with `blend`) |
| `gpu`, `width`, `height` | The native pass encoder; the target size in pixels |

**`StructBuffer`**

| Member | Description |
| --- | --- |
| `write(index, values)` | Writes row `index` by field name. Only the fields given are written. Called outside the frame callback, it takes effect at once; called inside the frame callback, it takes effect before all of this frame's commands, and if you write several times in one frame only the last write counts (for command order use `frame.write`). A new buffer is all zeros |
| `await read(index)` | Reads row `index` back, in the same shape `write` takes: `(await total.read(0)).count`. Results written by compute kernels can be read too. The type is `FieldValues`: scalars are numbers, vectors are number arrays; to use one, write `(row.position as number[])[0]!`. In an example, do checks before `gpu.frame()` and `throw` when one fails, so that the run fails |
| `await download(first?, count?)` | Reads a number of rows as raw bytes into an `ArrayBuffer`, all rows by default. The reverse of `upload` |
| `fill((index) => values, first?, count?)` | Writes many rows at once, all rows by default; every field of each row must be given. Use it for many rows instead of calling `write` in a loop |
| `upload(data, first?)` | Uploads one block of bytes already packed in the layout. For writing millions of rows at once; read the offsets from `layout` |
| `version` | Goes up by one on each `write`, `fill` and `upload`. When a compute kernel writes the buffer the engine does not know, so do `buffer.version++` yourself; only then do the things that depend on it (the sort of splats and sprites) run again. A buffer read only by your own kernels needs nothing |
| `destroy()` | Releases it. Writing after that throws. Calling it inside the frame callback is fine: the engine releases it only after this frame is submitted |
| `gpu`, `layout`, `stride`, `count` | The native `GPUBuffer`, the offset of each field, bytes per row, the number of rows. For the layout without building a buffer: `sint3d.parseStruct(wgsl, structName)` |

How to give field values: a scalar is a number; a vector is a list of numbers; a matrix is a column-major list of numbers without padding (`mat3x3f` takes 9 numbers); `array<T, N>` is a list of N items, such as `[[1, 0, 0, 1], [0, 1, 0, 1]]`; a nested struct is an object. Plain arrays and `Float32Array` both work.

**Destroying.** Buffers, kernels, index buffers, offscreen targets, textures, geometry, meshes, splats, sorts and cameras all have `destroy()`. Composite objects destroy what they built themselves: `splats.destroy()` releases `rows` too, `mesh.destroy()` leaves the geometry alone. Call it when you change scenes, or the GPU memory is not given back.

**Changing parameters within a frame.** `buffer.write` goes through a write on the queue, which is done before this frame's commands: write the same uniform several times in one frame and every dispatch reads the last value. To give each dispatch a different value, call `frame.write` before the dispatch:

```ts
gpu.submit((frame) => {
  for (let i = 0; i < 150; i++) {                        // warm up 150 steps in one submit
    frame.write(params, 0, { time: i * DT, dt: DT });
    frame.compute(advect, groups);
  }
});
```

Each `frame.write` is a copy placed between commands. On an Apple M4 one costs about 26 µs (the same in WebKit and Chrome; 128 writes in one frame added 3.4 ms), so a few writes per frame do not matter. For hundreds of **fixed** parameter sets per frame (for example a range per slice or per constraint group), build one uniform buffer and one kernel per set (kernels with the same source share a pipeline), so the bindings are built only once; the cloth add-on (`sint3d/addons/cloth`) works this way. While a pass is open you cannot call `frame.write` or `frame.compute`: it throws and tells you to call `pass.end()` first. It also throws when a pass has not been ended by the time the frame callback returns.

`gpu.submit()` also advances `frame.index` by one: if you warmed up with it before the frame loop starts, `frame.index` in the frame callback does not start from 0; to count frames, keep your own count.

## Errors

Everything the engine throws is a `Sint3dError`, in English; `kind` is the source (`usage`, `shader`, `pipeline`, `validation` and so on) and `label` is the label of the object at fault. Shader errors carry the line number and the source of that line with two lines either side, counting lines from the start of the WGSL string. For anything the engine does not wrap, use native WebGPU on `gpu.device`, and remember to give it a `label`.

## Rules: buffers and structs

- The layout of a buffer is parsed from the WGSL struct, and you write by field name. Do not compute offsets and padding yourself, and do not hand-write a `Float32Array` to push into a uniform.
- Supported field types: `f32`, `i32`, `u32`, all vectors and matrices, fixed-size arrays, nested structs, `alias`, `@align` and `@size`. An array length can be an integer literal, or a `const` written as an integer literal in the source.
- `bool` cannot go in a buffer; use `u32`.
- An array with a runtime length has no fixed layout: build the buffer from the element struct plus `count`, and write `array<MyStruct>` in the shader.
- Vertex data also lives in storage buffers, and the shader reads it with `@builtin(vertex_index)`. There are no vertex buffers and no vertex attributes: data has only one home, a buffer laid out by a struct.
- A buffer and the kernels that use it must paste the same struct definition. If the definitions differ, building the kernel throws. Each of the engine's own structs has an exported piece of WGSL: `sint3d.viewWgsl`, `vertexWgsl`, `instanceWgsl`, `splatWgsl`, `sortWgsl`; the add-ons' are `sphereWgsl`, `flipParticleWgsl`.
- To change many rows every frame, write a compute kernel; do not loop `write` on the CPU. To fill many rows once, use `fill`.
- **In a uniform, the element stride of an array must be a multiple of 16 bytes** (tested). With `array<f32, 5>` in a uniform struct, WebKit refuses to compile and Chrome 159 accepts it. Write for WebKit: change it to `array<vec4f, N>`, or put it in a storage buffer.

## Rules: frames and time

- Everything a frame does goes in the callback of `gpu.frame()`: `frame.compute()` dispatches computation, `frame.pass()` opens a pass, `pass.draw()` draws, `pass.end()` finishes the pass. The engine submits after the callback returns.
- The number given to a dispatch is the workgroup count, not the element count. The shader must start by returning when `id.x >= count`.
- A kernel with depth can only draw into a pass with depth, and the other way round; a mismatch throws and says how to fix it.
- A camera's aspect ratio follows the pixels its view covers on the canvas; in split screen each view gets its own, with no stretching. There is no `aspect` option.
- Animate only with `frame.time` and `frame.dt`. Do not use `performance.now()`, `Date.now()` or `Math.random()`: in a test run time is injected, and with the wall clock or random numbers the screenshots will not match the baseline images. If you need random numbers, use your own seeded generator.
- The canvas size in pixels is set by the page; the engine does not change it.
