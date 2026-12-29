# Add-ons: sphere particles, particle fluid, screen-space pipeline, denoising, cloth, swarms, light fields

A topic page of [the guide](api.md).

Add-ons are not part of the main `sint3d` module; import each one on its own when you need it, from `sint3d/addons/<name>`: `spheres`, `flip`, `screen`, `denoise`, `cloth`, `swarm`, `lightfield`. All of them are written only with the public interface described in the other pages.

## Sphere particles and particle fluid

```ts
import { spheres, sphereWgsl } from 'sint3d/addons/spheres';
import { flip, flipParticleWgsl } from 'sint3d/addons/flip';

const fluid = await flip(gpu, { label: 'fluid', size: [40, 20, 20], resolution: [64, 32, 32], count: COUNT });
const balls = await spheres(gpu, { label: 'balls', view: camera, count: COUNT, light: { direction: [0, -1, 0], target: [20, 10, 10], radius: 23 } });
// your own compute kernels: at the start, fill in the positions of fluid.particles; every frame, write the particles as spheres into balls.rows
gpu.frame((frame) => {
  fluid.step(frame, frame.dt);
  frame.compute(paint, Math.ceil(COUNT / 64));
  balls.draw(frame);
});
```

| Export | Description |
| --- | --- |
| `spheres(gpu, { label, view, count, light?, floor?, shadowSize?, occlusionReach?, shadeWgsl?, antialias?, compact? })` → `Promise<Spheres>` | The sphere renderer: tens of thousands to over a million spheres with shadows and ambient occlusion. `view` takes one camera. `light` is `{ direction, target, radius }`: the direction the light travels, and the spherical region the shadow map must cover. `floor` is `{ y, color, center, fade }`; without it there is no floor. `occlusionReach` is how many radii a sphere's occlusion reaches, default 5. `compact: true` first compacts the spheres with a radius above 0 on the GPU every frame and draws only those, with the same image. Turn it on only when a sizeable share of the spheres have radius 0; when all of them are drawn it is pure overhead (0.2 to 0.7 ms more per frame at 260,000 spheres). Off by default |
| `balls.rows`, `sphereWgsl` | The data, one `Sint3dSphere { position: vec3f, radius: f32, color: vec3f }` per row, 32 bytes. Rows with `radius` 0 are not drawn. Write it with a compute kernel |
| `balls.draw(frame, (pass) => { ... }?)` | Draws one frame to the canvas, in five passes. In the callback you can draw more opaque things into the G-buffer: build the kernel with `format: sphereGbufferFormats` and `depth: 'test-write'`, paste in `gbufferWgsl`, give the fragment shader the return type `Sint3dGbuffer`, and return `sint3dGbuffer(viewDepth, normal, color)` with the normal in world space. View depth is the w of clip coordinates: `1.0 / position.w` in the fragment shader |
| `shadeWgsl`, `sphereShadeWgsl` | The two WGSL functions for shading and background; you can replace them as a whole: `sint3dShade(color, occlusion, direct, position, normal)` (position in the world) and `sint3dBackground(ray, uv)` (the view ray and the screen position) |
| `balls.params`, `setLight(light)`, `resize()`, `count` | Quality parameters (`Sint3dSphereParams`, for example `shadowSpread`, the step used to soften shadows); changes the light; call it after the canvas size changes; how many spheres are drawn |
| `balls.gbuffer` | The four texture views of the G-buffer, for your own post-processing or occlusion, read with `textureLoad`: `color` (`texture_2d<f32>`, rgb), `normal` (`texture_2d<f32>`, xy is octahedral-encoded; decode it with `sint3dOctDecode`), `viewDepth` (`texture_2d<f32>`, x is the view depth, 0 on empty pixels), `depth` (`texture_depth_2d`, 1 on empty pixels; compare it directly with your own `position.z` in the fragment shader). Fetch them again after `resize()` |
| `flip(gpu, { label, size, resolution, count, particlesPerCell?, iterations?, gravity?, flipness?, reorder? })` → `Promise<Flip>` | PIC/FLIP particle fluid. One corner of the box is at the origin; `size` is its size in the world, `resolution` the number of cells along each axis (cells must be cubes). `particlesPerCell` defaults to 10; the initial block of water is filled with particles at this density. `iterations` is the number of pressure iterations, default 20. `reorder` reorders the particles by cell every this many steps, default 32: twice as fast with many particles, but the particles' row numbers change, so if you store data by row number, give 0 |
| `fluid.particles`, `flipParticleWgsl` | One `Sint3dFluidParticle { position: vec3f, velocity: vec3f }` per row. Fill in the positions yourself before starting; all of them must be inside the box |
| `fluid.step(frame, dt)`, `fluid.params`, `fluid.iterations` | Advances one step, `7 + 2 × iterations` dispatches; the parameters (`Sint3dFlipParams`: `gravity`, `flipness`, `density` and so on) can be written at any time |

## Screen-space pipeline: occlusion, one bounce, bloom

Your own kernels compute only direct light and emission, and draw into the pipeline's G-buffer. The pipeline adds ambient light, ambient occlusion, one bounce of diffuse light (lit surfaces nearby cast their colour across, and emitters light their surroundings), bloom and tone mapping, and finally draws to the canvas. Each frame's indirect light is noisy and converges by accumulating over frames: when the camera turns, the history is reprojected using the previous frame's camera; where objects move by themselves, there are a few more frames of noise. Only what is in the image counts: surfaces that are off-screen or hidden cast no light across.

```ts
import { screen, screenGbufferFormats, screenWgsl } from 'sint3d/addons/screen';

const post = await screen(gpu, { label: 'post', view: camera, radius: 1.2 });
const draw = await gpu.drawKernel({ label: 'scene', code: wgsl, bindings: { view: camera, ... }, depth: 'test-write', format: screenGbufferFormats });
gpu.frame((frame) => {
  const pass = post.pass(frame);       // the G-buffer pass, already with depth
  pass.draw(draw, count);
  pass.end();
  post.draw(frame);                    // every pass after it, drawn to the canvas
});
// WGSL: paste in screenWgsl; the fragment shader's return type is Sint3dScreenSurface
//   let direct = albedo * sun * max(dot(n, toSun), 0.0) * shadow;            // linear light
//   return sint3dScreenSurface(emission + direct, albedo, n);
```

| Export | Description |
| --- | --- |
| `screen(gpu, { label, view, radius?, thickness?, slices?, steps?, maxPixels?, maxHistory?, sky?, ground?, background?, bounce?, bloom?, exposure?, tonemap? })` → `Promise<Screen>` | `view` takes one camera that covers the whole canvas. `radius` is how far occlusion and bounce look, in world units, default 1; set it to how far one object can affect others. `maxPixels` is its limit on screen, default 128. `thickness` is how thick a slab each sample point is taken to be, default 0.5. `slices` (default 2) × `steps` (default 8) is the number of samples per pixel. `sky` and `ground` are the ambient light (linear light): how much faces with normals pointing up and down receive, default `[0.3, 0.35, 0.45]` and `[0.1, 0.09, 0.08]`. `background` is the colour of empty pixels. `bounce` is the strength of the bounce, default 1. `bloom` is `{ strength, radius }`, default 0.04 and 0.6; `false` turns it off. `exposure` defaults to 1; `tonemap` is `'neutral'` (the default), `'aces'` or `'none'`. `maxHistory` is how many frames the running average remembers, default 32 |
| `screenWgsl`, `screenGbufferFormats` | For kernels that draw into the G-buffer: `sint3dScreenSurface(light, albedo, normal)` with the normal in world space, return type `Sint3dScreenSurface`. **light** is emission plus the colour lit by direct light (albedo × direct light), in linear light; it may exceed 1; do not include ambient light. **albedo** is linear light from 0 to 1; give 0 for emitters. Give the kernel `format: screenGbufferFormats` (three colour targets) and `depth: 'test-write'` |
| `post.pass(frame)`, `post.draw(frame)` | Opens the G-buffer pass (clear and depth already set); draws every pass after that. `draw` is 6 dispatches plus "bloom levels × 2 + 1" draws, about 0.75 ms at 512×512 (Apple M4, Chrome) |
| `post.params` | Parameters (`Sint3dScreenParams`), writable at any time: `radius`, `thickness`, `sky`, `ground`, `bounce`, `exposure`, `bloom`, and `show` for debugging (1 shows visibility only, 2 the bounce only, 3 direct light only) |
| `post.indirect`, `post.lit`, `post.targets`, `await post.resize()`, `destroy()` | The denoised indirect light (a half-resolution texture: rgb is the bounce, a is visibility; `read()` can be used to check it); the finished image (a linear-light offscreen target); the three targets of the G-buffer; rebuilds after the canvas size changes; releases everything |

Scale: give the sun about 1.5 (how bright a white surface facing it is) and `exposure` 0.8 to 1, so the image does not wash out. Not done: temporal upsampling, motion blur, depth of field, screen-space reflections, reprojection with velocity (where objects move, variance clipping covers it). The built-in meshes and GLB models cannot yet draw into this G-buffer directly; write your own kernel.

## Denoising: tracing a few random paths per pixel

Effects such as path tracing, soft shadows, occlusion and reflections can trace only a few random paths per pixel per frame, so a single frame is all noise. This module takes two images (the noisy result, and the geometry each pixel sees first), accumulates them over frames, then applies an edge-preserving blur. The indirect light of the screen-space pipeline converges with it.

```ts
import { denoise, denoiseWgsl } from 'sint3d/addons/denoise';

const clean = await denoise(gpu, { label: 'clean', view: camera, width: gpu.canvas.width >> 1, height: gpu.canvas.height >> 1, passes: 4 });
const trace = await gpu.computeKernel({ label: 'trace', code: wgsl, bindings: { view: camera.buffer, geometryOut: clean.geometry.view, noisyOut: clean.noisy.view, ... } });
gpu.frame((frame) => {
  frame.compute(trace, Math.ceil(clean.width / 8), Math.ceil(clean.height / 8));
  clean.run(frame);                    // after this, clean.result is clean
  // then draw to the canvas: your own full-screen kernel reads clean.result.view (and clean.geometry.view)
});
// WGSL of the trace kernel: paste in denoiseWgsl
//   @group(0) @binding(1) var geometryOut: texture_storage_2d<rgba32float, write>;
//   @group(0) @binding(2) var noisyOut: texture_storage_2d<rgba16float, write>;
//   textureStore(geometryOut, id.xy, sint3dDenoiseGeometry(viewDepth, worldNormal, kind));   // empty pixels write vec4f(0.0)
//   textureStore(noisyOut, id.xy, vec4f(thisFrameResult, 1.0));
```

| Export | Description |
| --- | --- |
| `denoise(gpu, { label, view, width, height, uv?, maxHistory?, passes?, clip?, depthTolerance?, planeSigma?, normalPower? })` → `Promise<Denoise>` | `view` is the camera used for tracing; `width` and `height` are the number of cells in the trace image (usually half the canvas). `passes` is how many blur passes, default 2; give 4 for tracing with one path per pixel. `maxHistory` defaults to 32. `uv` is `{ scale, offset }`: cell (x, y) of the trace image sits on screen at `(x, y) × scale + offset`, by default the centre of each cell; the trace kernel must shoot its rays from the same position |
| `clean.geometry`, `clean.noisy`, `denoiseWgsl` | The two textures the trace kernel writes every frame. Write the geometry as `sint3dDenoiseGeometry(viewDepth, normal, kind)`. **View depth** is the distance along the camera's forward direction (the w of clip coordinates); a distance along the ray must be divided by the length of the unnormalised ray direction. **kind** is a small integer: surfaces of different kinds never borrow each other's history or blur into each other (one number per object, or 0 for all). `sint3dDenoiseDecode(g.yz)` decodes the normal |
| `clean.run(frame)`, `clean.result` | Call it after the trace kernel has been dispatched; "blur passes + 2" dispatches. The denoised texture (`rgba16float`, the same size as the trace image) |
| `clean.resize(width, height)` | Changes the size of the trace image after the canvas changes size: the textures are rebuilt and the history cleared. `geometry`, `noisy` and `result` are new, so get them again and `kernel.bind()` them in the trace kernel and in the kernel that reads the result. If `uv` was given at creation, write `uvScale` and `uvOffset` in `params` yourself |
| `clean.params`, `destroy()` | Parameters (`Sint3dDenoiseParams`); releases everything |

- **Store light, not colour.** The trace image stores "the light arriving at this point", not multiplied by the surface's own base colour; the base colour is multiplied in at the last, full-resolution step. That way textures and sharp pattern edges (a checkered floor, say) are not blurred away.
- **Back to full resolution.** The last pass finds again, for each pixel, what it sees first (the same intersection code, no tracing), takes the four surrounding cells of the trace image, and accepts only those of the same kind, on the same plane and facing the same way. The weight is bilinear × `exp(−distance from the plane / (0.02 × view depth))` × the dot product of the normals to the 8th power. If none of them matches, it takes the closest-matching cell.
- Accumulation reprojects by the camera only: where things in the scene move by themselves, their history does not match and is discarded or clamped back. The trace kernel's random numbers must change every frame (put the frame number in the seed).

## Cloth

Position-based dynamics (XPBD) on a regular grid, computed entirely in compute kernels: constraints are coloured by grid coordinates and solved in parallel, and the cloth collides with a distance field stored in a 3D texture. For how to bake a collider into a distance field, see "3D textures and compute kernels that write textures" in [Textures](textures.md).

```ts
import { cloth } from 'sint3d/addons/cloth';

// distances: an rgba16float 3D texture whose r channel is the distance to the object's surface (world units, positive outside), covering [-1.3, 1.3]³ in the world
const sheet = await cloth(gpu, { label: 'sheet', size: [2.2, 2.2], resolution: [96, 96], view: camera, field: { view: distances.view, min: [-1.3, -1.3, -1.3], max: [1.3, 1.3, 1.3] } });
gpu.frame((frame) => {
  sheet.step(frame, frame.dt);
  const pass = frame.pass({ label: 'main', depth: 'clear' });
  sheet.draw(pass);
  pass.end();
});
```

| Export | Description |
| --- | --- |
| `cloth(gpu, { label, size, resolution, transform?, field?, substeps?, gravity?, thickness?, friction?, selfCollision?, view?, color?, backColor?, shadeWgsl? })` → `Promise<Cloth>` | `size` is the size in the world when laid flat, `[width, length]`; `resolution` is the number of particles, `[columns, rows]`. `transform` is the 4×4 matrix that places the flat cloth in the world (rotation and translation only); by default the cloth lies at y = 0, centred on the origin, front facing +Y. `field` is `{ view, min, max }`: the 3D texture view of the distance field (its format must support linear filtering, such as `rgba16float`) and the box it occupies in the world; outside the box counts as empty. Without `field` there is no collision. `substeps` defaults to 16; finer cloth needs more. `gravity` defaults to `[0, -9.8, 0]`. `thickness` is the minimum distance between particles and a surface, default 0.3 grid spacings. `friction` defaults to 0.4. `selfCollision: true` turns on self-collision (different parts of the cloth do not pass through each other); off by default. There is a default drawing only when `view` is given (a camera or a view set); `color` and `backColor` are the colours of the front and back (display-encoded) |
| `sheet.particles`, `clothParticleWgsl`, `sheet.indices` | One `Sint3dClothParticle { position: vec3f, inverseMass: f32, velocity: vec3f, normal: vec3f, previous: vec3f }` per row, 64 bytes; the particle at (column, row) is buffer row `row × columns + column`. Writing 0 to `inverseMass` pins a particle: `sheet.particles.write(i, { inverseMass: 0 })`; to carry it along, change its `position` yourself. `normal` is computed at the end of each step. `indices` are the triangle indices (counter-clockwise seen from the front); to draw the cloth yourself, give the kernel `indices: sheet.indices` and call `pass.draw(kernel, sheet.indices.count)` |
| `sheet.step(frame, dt)`, `sheet.substeps`, `sheet.dispatches` | Advances one step (a `dt` above 1/30 counts as 1/30); the number of substeps, which can be changed at any time; the number of dispatches in one step, `18 × substeps + 1` without self-collision. `step` can be called several times in one submission, each time with its own `dt` and `substeps` |
| `sheet.draw(pass)`, `shadeWgsl`, `clothShadeWgsl` | The default drawing: both sides, into a pass with depth, in the canvas format; lighting is computed in linear light. The shading function can be replaced as a whole: `sint3dClothShade(color, normal, position, toEye, uv, front) -> vec3f`, where `color` is the colour of this side (linear light), `position` is in the world, `toEye` points towards the camera, `uv` is the position on the cloth from 0 to 1, and `front` says whether this is the front side |
| `sheet.params`, `clothParamsWgsl` | Parameters (`Sint3dClothParams`), writable at any time: `gravity`; `wind` (the velocity of the air) and `drag` (how strongly the cloth resists the wind, default 3); `damping` (velocity decay, default 0.3); `stretch`, `shear` and `bend`, the compliance of the three kinds of constraint (0 is inextensible; defaults 0, 1e-4, 1e-4); `thickness`, `friction`; `selfRadius` (spacing for self-collision, default one grid spacing); `color`, `backColor`, `toLight` |
| `sheet.reset(transform?)`, `sheet.destroy()` | Lays the cloth flat again, zeroes the velocities and unpins every particle; releases it (the distance field texture and the camera are not its to release) |

- Stretch is controlled by substeps, not iterations: for a 96×96 cloth, 16 substeps give at most about 2.3% stretch, 20 about 2.0%, 32 about 0.84%.
- With too stiff a `shear` (below 1e-5) the cloth cannot spread over a sphere, and stretch actually increases.
- Not done: friction and anti-penetration for colliders that move by themselves (re-baking the distance field every frame works, but objects thinner than one substep's movement get passed through); self-collision has no friction between layers, and two stacked layers sit too far apart; the default drawing has no shadows.

## Swarms: one mesh drawn tens of thousands to millions of times, optionally with skinned animation

This is the engine's path for large numbers of instances. Three things draw one mesh many times; choose like this:

| To draw | Use |
| --- | --- |
| Not many copies (a few thousand at most), nearly all in view, each with an arbitrary matrix and a colour | `sint3d.mesh({ count })`: the simplest, with no culling and no levels of detail ([Scene](scene.md)) |
| One whole GLB: materials, textures, node hierarchy, the animations in the file | `sint3d.model()` ([GLB models](glb.md)) |
| Many copies (tens of thousands to millions) that need culling and levels of detail; or many copies of the same character, each playing its own animation; things without joints, such as rocks, trees and ground shadows, count too | A swarm, below |

```ts
import { swarm, swarmWgsl } from 'sint3d/addons/swarm';

const table = sint3d.bakeClips(await sint3d.loadGlb(url), { fps: 60 });   // or sint3d.bakePoses(skeleton, animations, 60)
const people = await swarm(gpu, { label: 'people', view: camera, count: 30000, levels: [fine, medium, coarse], poses: table, pixels: [140, 36] });
people.instances.fill((i) => ({ position: [x, 0, z], scale: 1, rotation: [0, 0, 0, 1], pose: table.clips[0].first, next: 0, blend: 0, seed: i }));
gpu.frame((frame) => {
  people.update(frame);                                  // culling, choosing levels of detail, ordering: all on the GPU
  const pass = frame.pass({ label: 'main', depth: 'clear' });
  people.draw(pass);                                     // one indirect draw per level
  pass.end();
});
```

The CPU touches neither the instances nor the joints during a frame. The instance rows are usually written by your own compute kernel (position, heading, which frame of the animation to show). 32,768 skinned figures moved by a compute kernel take 1.6 ms per frame, a million take 12 ms (1280×720, Apple M4).

| Option or member | Description |
| --- | --- |
| `levels` | 1 to 4 levels of mesh, from fine to coarse, each a set of flat arrays `{ positions, normals?, uvs?, colors?, joints?, weights?, indices }`. **Not limited to GLB**: a GLB primitive (`data.meshes[i][j]`) works directly as a level, and so do arrays you generate yourself. `joints` and `weights` have 4 values each per vertex; without them the mesh has no joints |
| `poses`, `joints` | Where the poses come from. Give a `PoseTable` (the result of `sint3d.bakeClips` or `sint3d.bakePoses`) and the buffer is built for you. Give a `Sint3dJoint` buffer (written every frame by your own compute kernel or by the CPU, or another swarm's `poses`) and it is used directly; then also give `joints` (the number of joints in one pose). A swarm without joints needs neither |
| `pixels` | The thresholds for choosing a level: one fewer than the number of levels, largest first. When the diameter of the bounding sphere on screen (in pixels) is below `pixels[k]`, a level coarser than level k is used. `hide` is the size in pixels below which an instance is not drawn at all, default 0 |
| `center`, `radius` | The bounding sphere of one instance (in the mesh's own coordinates); by default computed from the positions of level 0, with the radius enlarged by 30% |
| `shade`, `bindings` | Replaces the function that computes the colour: `fn sint3dSwarmShade(surface: Sint3dSurface, instance: u32, seed: u32) -> vec3f`, returning a display-encoded colour. `surface` is the same as a model's (`color` is the vertex colour); `seed` is the `seed` of the instance row. Your own resource variables (textures and so on) take binding numbers from 8 up, as with a model's `shade` |
| `blend`, `depth`, `cullMode`, `format`, `samples` | Giving `blend` makes the swarm translucent, with opacity taken from the vertex colour's a; by default it then does not write depth, and instances are not sorted by distance among themselves (ground shadows use this). `format: []` writes depth only, into a shadow map (see the rules below). The rest are the same as for draw kernels |
| `instances` | The instance buffer. Without it, a new one is created; give another swarm's `instances` and the two swarms share the same instances (an extra layer of mesh over the body, shadows, drawing into another view set) |
| `people.instances`, `swarmWgsl` | `Sint3dSwarmInstance { position: vec3f, scale: f32, rotation: vec4f (quaternion), pose: u32, next: u32, blend: f32, seed: u32 }`. Instances with `scale` 0 are not drawn. `pose` and `next` are pose numbers, and `blend` blends between them (two adjacent frames of one animation, or one frame each from two animations). A swarm without `poses` ignores these three fields, so it can share instance rows with a swarm that has joints. Pose numbers must be inside the table: what an out-of-range read returns differs between platforms, and it does not throw. Also `sint3dYaw(angle)` (a quaternion about the Y axis) and `sint3dTurn(q, v)` |
| `people.poses`, `people.clips`, `people.clip(name)`, `people.clipBuffer` | The pose buffer; where each animation sits in the table, `{ name, first, frames, duration }`; the same information as a buffer (`Sint3dClip`), used in compute kernels together with `sint3dClipAt()` |
| `people.count`, `people.update(frame)`, `people.draw(pass)`, `await people.drawn()`, `destroy()` | How many instances are drawn; call it once per frame, after the instances have been written; draws into a pass with depth; how many instances each level drew in the previous frame (for debugging; do not call it every frame); releases everything |

Rules:

- Differences from `sint3d.mesh()`: an instance row is a position, a uniform scale and a quaternion (not an arbitrary matrix), and there is no colour in the instance row (derive it yourself from `seed` in `shade`); there is one extra step, `update(frame)`.
- The two ways of using poses share one data layout. For baked animation, `pose` is a frame number in the table, and all instances share one table. For poses computed every frame by physics or by other means, build your own `Sint3dJoint` buffer of `count × joints` rows and write i as the `pose` of instance i. Ragdolls work this way: a compute kernel solves the joint matrices from the physics points every frame and writes them relative to the instance position, so culling and level choice work as usual.
- When the pose table is baked at 60 frames per second, there is no need to blend between frames, and `pose` and `next` can be kept for transitions between two animations (blending walk and run by speed). When it is baked at 30, use the two frames and the blend factor that `sint3dClipAt()` returns.
- The drawing order is fixed (by level first, then by instance number within a level), so the same input gives the same image every time.
- With several views, an instance is drawn if any view can see it, and its level of detail follows the view in which it is largest.
- Drawing into a shadow map: create a second swarm with `view` set to the light's camera, `instances`, `poses` and `joints` from the main swarm (`swarm.instances`, `swarm.poses`, `swarm.joints`), the same `levels` (or coarser ones), and `format: []`. Call `update(frame)` on both every frame and draw the shadow one in a pass into a `color: false` target (`depth: 'clear'`). Culling and level selection follow the light's camera; no fragment stage runs. The main swarm's `shade` binds `target.depthView` and a comparison sampler and reads them itself, as in "Depth-only targets" in [textures.md](textures.md). 96 walking figures and 7 columns casting shadows take 0.3 ms per frame on a Mac.
- You supply the levels of detail yourself; the module does not simplify meshes. The level for far away, a few pixels tall, can be as coarse as a single prism: with a million figures it brought the frame time down from 29.6 ms to 15 ms.

## Light fields: camera array, quilt and interleaving for lenticular screens

```ts
import { lightFieldViews, interweave } from 'sint3d/addons/lightfield';

const quilt = gpu.target({ label: 'quilt', width: 1024, height: 1024 });
const views = sint3d.views(gpu, { label: 'quilt views', size: [1024, 1024], views: lightFieldViews({ cols: 8, rows: 4, eye: [0, 0, 9.5], target: [0, 0, 0], fovY, aspect: 1440 / 2560, cone: 40 * Math.PI / 180, near: 0.1, far: 30 }) });
const weave = await interweave(gpu, { label: 'weave', quilt: quilt.view, cols: 8, rows: 4, screen: { dpi: 515, lpi: 78.719, slope: -10.44 * Math.PI / 180, center: 0.25 } });
gpu.frame((frame) => {
  const pass = frame.pass({ label: 'quilt', target: quilt, depth: 'clear' });
  // draw the scene into the quilt: kernels, splats and sprites bound to views draw once per tile; splats face the same way, so they are sorted once
  pass.end();
  const screen = frame.pass({ label: 'screen' });
  weave.draw(screen);
  screen.end();
});
```

| Interface | Description |
| --- | --- |
| `lightFieldViews({ cols, rows, eye, target, up?, fovY, aspect, cone, near, far })` | Returns the options of `cols × rows` views for `sint3d.views()`. Parallel off-axis cameras: moved sideways from the middle one (`eye` looking at `target`) along the camera's right; the plane through `target` is the zero-parallax plane and `shift` brings it back to the center of each tile. `aspect` is the screen's aspect ratio and the projection uses it, so tiles of another shape do not distort the picture. `cone` is the angle between the leftmost and rightmost cameras, in radians |
| `interweave(gpu, { label, quilt, cols, rows, screen, format? })` → `Promise<Interweave>` | A full-screen kernel: for each subpixel of the screen it works out the view number from its position under the lenticules and takes that tile from the quilt. `screen` is `{ dpi, lpi, slope, center, invert?, reverse?, filter?, sigma?, dither? }`; the first four are calibrated on the real screen, and `slope` is a number in radians multiplied straight into the formula. `filter` 0 takes the nearest tile only; 1 and 2 are Gaussians over one and three tiles on each side |
| `weave.draw(pass)`, `weave.set(changes)`, `weave.bind(quilt, cols?, rows?)`, `weave.destroy()` | Fill the pass target (the screen size comes from the pass); change screen parameters; switch to another quilt or number of views |

- Quilt layout: tile i is in column `i % cols`, row `floor(i / cols)` counted from the bottom; tile 0 is the rightmost camera. Anything else drawn into the quilt (captions, sprites) lines up when it binds the same view set.
- The interleaving formula is the one commonly used for lenticular screens, written line for line, with the screen origin at the bottom-left: calibration values depend on that, so do not rewrite it into a mathematically equivalent form with different floating-point behavior.

