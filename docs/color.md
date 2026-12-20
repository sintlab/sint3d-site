# Colour: lighting, tone mapping, post-processing

A topic page of [the guide](api.md).

The numbers on the canvas are display-encoded values (sRGB). Every colour in the engine is given this way, and blending happens in this space too. Unlit kernels need not care. Lit kernels convert to linear light in the fragment shader, compute, and convert back:

```ts
const wgsl = `${sint3d.colorWgsl} ...
  let base = sint3dToLinear(instance.color.rgb) * textureSample(image, pick, uv).rgb;  // the texture is 'rgba8unorm-srgb', so the sample is already linear light
  let light = base * (ambient + sun * max(dot(n, toSun), 0.0)) + emission;             // may be above 1
  return vec4f(sint3dToDisplay(sint3dTonemapNeutral(light)), 1.0);`;
```

| Export | Description |
| --- | --- |
| `sint3d.colorWgsl` | Functions to paste into kernels: `sint3dToLinear(vec3f)` display-encoded to linear light; `sint3dToDisplay(vec3f)` the reverse; `sint3dTonemapNeutral(vec3f)` tone mapping (the shoulder of Khronos PBR Neutral: values below 0.76 pass through unchanged, highlights roll off towards white, colour textures keep their colours; without the original curve's 0.04 offset and toe for PBR Fresnel, so very dark backgrounds are not crushed to black); `sint3dTonemapAces(vec3f)` (more contrast, mid-tones shift); `sint3dToLinearPremultiplied(vec4f)` a premultiplied texture value to a premultiplied linear value |
| `sint3d.displayWgsl(tonemap?)` | The source of a full-screen kernel that tone-maps and encodes a linear-light float target onto the canvas. `tonemap` is `'neutral'` (default), `'aces'` or `'none'`. Used like `blitWgsl`: `bindings: { image: hdr.view }`, `pass.draw(thatKernel, 3)`; when the pass has depth, give the kernel `depth: 'always'` |

Magnitudes: ambient light around 0.2 and a directional light around 1.5 are a safe start. Neutral passes values below 0.76 through unchanged, so most pixels have to come out within 1 for the picture not to wash out.

For post-processing (bloom and the like), take the second path: the lit kernels use `format: 'rgba16float'` and write linear-light values into a float target; `displayWgsl` draws it onto the canvas; splats and sprites are then drawn in the canvas pass, `frame.pass({ depth: 'read', depthFrom: hdr })`. Splats cannot be drawn into a linear-light target (the blending space is wrong and quality drops to 25 dB). Write the post-processing kernels yourself (the full-screen triangle template is in [Textures](textures.md)); the last step is `sint3dToDisplay(sint3dTonemapNeutral(x))`. When the built-in unlit mesh also draws into the float target, give it `format: 'rgba16float'`; its `color` must then be a linear-light value, converted on the CPU: `c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4`.

## Rules

Both paths have been built for the same scene and give the same picture (differing by at most 1 level).

- **The numbers on the canvas are display-encoded values** (the sRGB transfer function), and blending happens in this space. Every colour in the engine is given this way: the clear colour, the `color` of mesh instances, the `color` of sprites, the `color` of splats, and texture samples when unlit.
- **Splats blend only in display-encoded space**, the way they were trained. Blending in linear light was measured: against reference images it dropped from 52.7 dB to 26.4 dB and from 51.0 to 25.2 dB on two test scenes, so there is no option for it.
- **Lit kernels** convert in the fragment shader themselves: the base colour through `sint3dToLinear()` (or use `'rgba8unorm-srgb'` for textures), compute in linear light, and at the end write out `sint3dToDisplay(sint3dTonemapNeutral(light))`. The functions are in `sint3d.colorWgsl`.
- **For post-processing** (bloom and other work that must happen in linear light): the lit kernels write linear-light values into an `rgba16float` target; after post-processing, `sint3d.displayWgsl()` maps it onto the canvas; splats and sprites are then drawn onto the canvas, with the pass given `depth: 'read', depthFrom: thatTarget`. Splats and sprites do not go through post-processing.
- Draw opaque things first, writing depth; then splats and sprites (depth test only, no depth write).
- The cost: transparent meshes and sprites blend in display-encoded space, which is not physically correct blending; the same as web pages and most 2D compositors.
- For images with partial transparency that will be lit, do not use `'rgba8unorm-srgb'`: textures from images are premultiplied, hardware decoding does not take premultiplication into account, and the semi-transparent edges come out dark. Use the default format and apply `sint3dToLinearPremultiplied()` after sampling.
- A float target is not the same as linear light: the space a target holds depends on what is written into it. When splats are compared against reference images they are drawn into an `rgba16float` target, which still holds display-encoded values, only not clamped to 1 before blending.
- Not done: wide gamut (Display P3) and HDR display output; the canvas is always sRGB.
