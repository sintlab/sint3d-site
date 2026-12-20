# Textures: 3D textures, samplers, offscreen targets, read-back

A topic page of [the guide](api.md).

## Textures and samplers

```ts
const image = gpu.texture({ label: 'image', source: await sint3d.loadImage('badge.png'), mips: true });
const pick = gpu.sampler({ label: 'pick', address: 'repeat', anisotropy: 8 });
const kernel = await gpu.drawKernel({ label: 'quad', code: wgsl, bindings: { image: image.view, pick }, blend: 'premultiplied' });
// WGSL: @group(0) @binding(0) var image: texture_2d<f32>;  @group(0) @binding(1) var pick: sampler;
//       in the fragment shader: textureSample(image, pick, uv)
```

| Export | Description |
| --- | --- |
| `gpu.texture({ label, width, height, format?, mips?, data? })` | Built from bytes. `format` defaults to `'rgba8unorm'`. `data` is the pixels of level 0, row by row from the top; `rgba8unorm` is 4 bytes per pixel, given as a `Uint8Array`; float formats take a `Float32Array`, one number per channel (for 16-bit float formats the engine converts to half precision). The size need not be a power of 2. Build cube maps with `gpu.device` |
| `depth: layers`, `storage: true` | A 3D texture; a texture that compute kernels can write. See "3D textures and compute kernels that write textures" below |
| `gpu.texture({ label, source, format?, mips?, flipY? })` | Built from an image, taking the image's size. `source` is the result of `sint3d.loadImage(url)`, or a canvas (`HTMLCanvasElement`, `OffscreenCanvas`), a video, `ImageData`. **Images with an alpha channel are stored premultiplied**; draw them with `blend: 'premultiplied'`. Texture coordinate (0, 0) is the top-left of the image; `flipY: true` flips it upside down |
| `mips: true` | Builds mipmaps, recomputed automatically after each `write` and `copy`. Textures seen shrunk (the ground, distant objects) flicker without them. Needs an 8-bit format (including `'rgba8unorm-srgb'`) or a 16-bit float format. With mipmaps on an atlas, leave a few transparent pixels between cells, or neighbouring cells bleed into each other when shrunk |
| `format` | What you sample is what was stored. For colour textures whose linear-light values you need in the shader (for lighting), use `'rgba8unorm-srgb'`; images with partial transparency are the exception, see [Colour](color.md) |
| `texture.write(data, { x, y, width, height }?)`, `texture.copy(source, { flipY }?)` | Change pixels: the whole texture or a region; copy from an image, a canvas, or the current frame of a video (the size must match). For a region of a 3D texture also give `z` and `depth` (the first layer and the number of layers; default layer 0, 1 layer) |
| `texture.view`, `width`, `height`, `depth`, `mips`, `gpu`, `read()`, `destroy()` | The view to bind in shaders; the size (`depth` is 1 for 2D); the number of mip levels; the native texture; read-back; release |
| `gpu.sampler({ label, filter?, address?, anisotropy?, compare? })` | `filter` defaults to `'linear'` (linear for magnifying, minifying and between levels; a 3D texture interpolates in all three directions); `'nearest'` takes the nearest pixel. `address` defaults to `'clamp-to-edge'`; tile with `'repeat'`; for different modes across and down give `[u, v]`, for a 3D texture `[u, v, w]` (across, down, layer). `anisotropy` takes 4 to 16: surfaces seen at a slant look sharper; the texture needs `mips`. With `compare` it is a comparison sampler, used on depth textures with `textureSampleCompare`. Samplers need no destroying |
| `sint3d.loadImage(url)` → `Promise<ImageBitmap>` | Downloads and decodes PNG, JPEG, WebP |

`r32float`, `rgba32float` and depth cannot be filtered linearly: read them with `textureLoad`, not with a sampler.

## 3D textures and compute kernels that write textures

Volumes (distance fields, smoke, fog, noise volumes) go in 3D textures: give `depth` the number of layers. For a compute kernel to write a texture, add `storage: true`; the same goes for 2D textures.

```ts
const cells = gpu.texture({ label: 'cells', width: 32, height: 32, depth: 32, format: 'rgba16float', storage: true });
const fill = await gpu.computeKernel({ label: 'fill', code: fillWgsl, bindings: { cells: cells.view } });
const draw = await gpu.drawKernel({ label: 'draw', code: drawWgsl, bindings: { cells: cells.view, pick: gpu.sampler({ label: 'pick' }) } });
// every frame: frame.compute(fill, 32 / 4, 32 / 4, 32 / 4);  then open a pass and pass.draw(draw, 3)
```

```wgsl
// The kernel that writes: declare it as texture_storage_3d<format, write>, with the same format as the texture
@group(0) @binding(0) var cells: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4)
fn fill(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= textureDimensions(cells))) { return; }
  let p = (vec3f(id) + 0.5) / vec3f(textureDimensions(cells));   // texture coordinate of the voxel centre, all three from 0 to 1
  textureStore(cells, id, vec4f(length(p - 0.5) - 0.3, 0.0, 0.0, 1.0));
}
// The kernel that reads: declare it as texture_3d<f32>
@group(0) @binding(1) var cells: texture_3d<f32>;
@group(0) @binding(2) var pick: sampler;
//   textureSampleLevel(cells, pick, uvw, 0.0)   interpolates in all three directions; textureSample also works in a fragment shader
//   textureLoad(cells, vec3i(cell), 0)           reads by cell, without interpolation
```

- **Formats.** The writable formats are `rgba8unorm`, `rgba16float`, `r32float`, `rg32float`, `rgba32float` and several integer formats. There are no one- or two-channel 8-bit and 16-bit formats (for one channel, use a four-channel format too). If you also need linear filtering, use `rgba16float` or `rgba8unorm`. 32-bit float formats cannot be filtered, only read with `textureLoad`; they are precise, and suit quantities read only by cell, such as pressure. A 3D texture whose data comes only from the CPU, and that no kernel writes, is not limited this way: `r8unorm` and `r16float` both work.
- **No reading and writing at once.** One kernel cannot both read and write the same texture. For a simulation that goes back and forth, build two textures and two kernels (the same source with the bindings swapped, sharing the pipeline): one reads A and writes B, the other reads B and writes A, dispatched in turn. Several entry points can live in one piece of WGSL; each kernel picks its entry point with `entry` and binds only the variables that entry point uses.
- **Dispatch.** The three numbers of `frame.compute(kernel, x, y, z)` are the workgroup counts in each direction; the shader starts by returning when `any(id >= size)`.
- **Data order.** `data`, `write()` and `read()` all go layer after layer, each layer row by row: voxel (x, y, z) starts at `((z * height + y) * width + x) * channels`. The result of `read()` carries `depth`.
- **Not available.** A 3D texture cannot have `mips` and cannot be built from an image; a texture with `storage: true` cannot have `mips`. To draw a volume, use a full-screen kernel that marches along the view ray: the ray starts at `view.eye` and its direction comes from `view.proj` and `view.view`. In the fragment shader, with `position` the `@builtin(position)`:

```wgsl
let ndc = vec2f((position.x - view.viewport.x) / view.viewport.z * 2.0 - 1.0, 1.0 - (position.y - view.viewport.y) / view.viewport.w * 2.0);
let inCamera = vec3f(ndc.x / view.proj[0][0], ndc.y / view.proj[1][1], -1.0);
let dir = normalize(transpose(mat3x3f(view.view[0].xyz, view.view[1].xyz, view.view[2].xyz)) * inCamera);
```

## Offscreen targets

**Offscreen target `Target`.** `width`, `height`, `format`, `samples`, `view` (the view of the colour texture), `depthView` (the view of the depth texture), `texture`, `read()` (reads back the colour), `resize(width, height)` (rebuilds it; afterwards bind it again with `kernel.bind({ image: target.view })`), `destroy()`. To draw it onto the canvas: `gpu.drawKernel({ label, code: sint3d.blitWgsl, bindings: { image: target.view } })`, and in the canvas pass `pass.draw(thatKernel, 3)`: a pixel-for-pixel copy, so both sides must be the same size. When a camera draws into a target whose size differs from the canvas, give `size: [target.width, target.height]` when building the camera.

**Several colour targets in one pass.** `frame.pass({ target: [a, b], depth: 'clear' })`: the targets must have the same size and the same sample count; depth uses the first target's. The kernel that draws into them takes `format: [a.format, b.format]`, and its fragment shader returns a struct: the `@location(0)` field goes into the first target, `@location(1)` into the second. Give one colour in `clear` to clear them all to it, or a list to clear each to its own: `clear: [[0, 0, 0, 1], [0, 0, 0, 0]]`.

**Depth-only targets (shadow maps).** `gpu.target({ label, width, height, color: false })` creates only depth, no colour, so a pass that needs only depth skips the colour writes. The pass must have depth (`depth: 'clear'`) and no `clear`; kernels drawing into it use `format: []` and `depth: 'test-write'`. The shader may have no `@fragment` (then no fragment stage runs); write one that returns no colour when you need `discard` or `@builtin(frag_depth)`. Afterwards bind `target.depthView` to the shading kernel: `var shadowMap: texture_depth_2d;` with `gpu.sampler({ label, compare: 'less' })` (`sampler_comparison` in the shader), read with `textureSampleCompareLevel(shadowMap, sampler, uv, depth - bias)`; 0 means in shadow. Such a target has no `view`, `texture` or `read()`, and its `format` is the depth format. The light's camera is an ordinary camera (`sint3d.camera({ ..., size: [side, side] })`); the shading kernel binds its `buffer` (`sun: light.buffer`; binding the camera itself would make the kernel draw once per view). Drawing a swarm into a shadow map is in the swarm section of [addons.md](addons.md).

**Reading depth as a texture.** After a pass with depth has drawn into a target, `target.depthView` can be bound to another kernel: in the shader `var depth: texture_depth_2d;` (`texture_depth_multisampled_2d` for a target with `samples: 4`); `textureLoad(depth, vec2u(pixel), 0)` gives 0 (nearest) to 1 (farthest), and the distance to the camera is `near * far / (far - d * (far - near))`. A pass that is writing this depth cannot read it at the same time. To both depth-test against it and read it (soft particles, decals), give the pass `depth: 'read'`; the kernels in that pass can only be `depth: 'test'` or `'always'`.

**Writing your own full-screen kernel** (post-processing, compositing). One triangle that covers the whole screen, `pass.draw(kernel, 3)`; when the pass has depth, give the kernel `depth: 'always'`.

```wgsl
@group(0) @binding(0) var image: texture_2d<f32>;
@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  return vec4f(f32(index & 1u) * 4.0 - 1.0, f32(index >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
@fragment
fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let uv = position.xy / vec2f(textureDimensions(image));    // 0 to 1, origin at the top-left
  return textureLoad(image, vec2u(position.xy), 0);          // read by pixel when the sizes match; to scale, use a sampler: textureSample(image, pick, uv)
}
```

## Read-back

**Read-back.** It is all asynchronous and waits for the GPU. Use it for debugging, tests and getting a result once; do not read every frame. You get the contents at the moment of the call; called inside the frame callback, you get the contents after this frame is submitted.

| Call | Gives |
| --- | --- |
| `await buffer.read(index)`, `await buffer.download(first?, count?)` | The fields of one row; the bytes of several rows |
| `await target.read()`, `await texture.read()` | `{ width, height, depth, channels, data }`, row by row from the top, layer after layer for 3D textures. 8-bit formats give a `Uint8Array` (`bgra` already reordered to RGBA), float formats a `Float32Array`. Pixel (x, y) starts at `(y * width + x) * channels` |
| `await gpu.capture(time, dt)` | Draws one frame and reads back the canvas |

## Rules

- Texture coordinate (0, 0) is the top-left of the image, and pixels go row by row from the top. Read-back uses the same order.
- Textures made from images with an alpha channel are stored premultiplied; pair them with `blend: 'premultiplied'`. The reason (tested): WKWebView only gives premultiplied bytes when it decodes an image, so the only way for WebKit and Chrome to agree is to premultiply in both. To keep the alpha channel as it is (to store data in it), give your own bytes with `data`.
- With the default format, what is stored is what is sampled, with no sRGB decoding: an unlit kernel that writes it straight out is right. For colour textures that will be lit, use `'rgba8unorm-srgb'`; sampling then gives linear-light values.
- Do not name a sampler variable `smooth`: it is a WGSL reserved word, and WebKit and Chrome both refuse to compile it.
- Depth textures, `r32float` and `rgba32float` cannot be filtered linearly; use `textureLoad`. Sampling one with a filtering sampler bound gives a bind group validation error when the kernel is built.
- One depth cannot be both written and read in the same pass. To test against it without writing and also read it, give the pass `depth: 'read'`.
- The texture view must match the declaration in the shader: a 3D texture with `texture_3d`, `texture_storage_*` with a texture that has `storage: true` and the same format. A mismatch throws when the kernel is built and says which side to change.
- Read-back is asynchronous and gives the contents at the moment of the call (called inside the frame callback, the contents after this frame is submitted). In an example, do checks before `gpu.frame()`: a test run draws its frames back to back and then takes the screenshot, so a check whose result only arrives after the frame loop has started comes too late.
