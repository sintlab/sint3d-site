# Scene: cameras, view sets, geometry, meshes, matrices

A topic page of [the guide](api.md).

## Cameras and view sets

| Export | Description |
| --- | --- |
| `sint3d.camera(gpu, { label, fovY, near, far, eye, target, up?, size? })` | One camera. `fovY` is the vertical field of view, in **radians**. Right-handed, Y up. By default the aspect ratio follows the pixels this view covers, with no stretching; the optional `aspect` (width over height), when given, is used instead and the picture is stretched to the viewport. Use it for light-field quilts whose tiles have a different shape than the screen: give the screen's aspect ratio and the picture is undistorted after interleaving. `up` defaults to `[0, 1, 0]`; there is no need to change it even when looking straight up or straight down: then the right of the picture is world +X (looking down, the top of the picture is world −Z). `eye`, `target`, `up` are lists of numbers `[x, y, z]`. When the camera covers only part of the canvas, also give `viewport` (as in a view set). `size` is the pixel size `[width, height]` of the target it draws into, by default the canvas; give it when drawing into an offscreen target of a different size |
| `sint3d.views(gpu, { label, views: [...], size? })` | A view set: each item is the camera options plus `viewport: [x, y, width, height]`, each a fraction from 0 to 1, origin at the top-left. The items have no `label`. Views may face different directions (only splats and sprites with sorting on need them to face the same way) |
| `shift: [x, y]` in the camera options | Lens shift (off-axis projection): moves the whole picture, in units of half a viewport, x to the right, y up. For camera arrays and stereo: all cameras face the same way; move `eye` and `target` sideways together by d, then give `shift: [d × f / D, 0]` so that the plane at distance D from the camera lines up in every view. f is `1 / tan(fovY / 2) / aspect`, where aspect is this view's `aspect`, or, when not given, the width over the height of its own pixels; D is measured along the view direction; d is positive towards the camera's right |
| `views.parallel` | Whether all views face the same way. If they do, splats share one sort |
| `camera.set(index, { eye, target, ... })` | Changes view `index`; give only what changes. A camera's `index` is 0; view sets use `set(i, ...)` the same way |
| `camera.resize()`, `camera.resize(width, height)` | Call it after the pixel size of the canvas or of the offscreen target changes; the aspect ratio is recomputed. With no arguments it follows the canvas |
| `camera.buffer` | The uniform buffer of the view. Bind it when a compute kernel needs to read the camera |
| `sint3d.viewWgsl` | The definition of `Sint3dView`, to paste into WGSL. Fields: `viewProj`, `view`, `proj` (`mat4x4f`), `eye: vec3f`, `near`, `far`, `viewport: vec4f` (pixels), `index: u32` |

Clip coordinates are `view.viewProj * vec4f(worldPosition, 1.0)`. `view.view` is world to camera, `view.proj` is camera to clip (a standard perspective). To draw your own camera-facing quads: the camera's right and up in world space are `vec3f(view.view[0].x, view.view[1].x, view.view[2].x)` and `vec3f(view.view[0].y, view.view[1].y, view.view[2].y)`; add them, multiplied by each corner's offset, to the centre.

## Geometry and meshes

| Export | Description |
| --- | --- |
| `sint3d.box(gpu, { label, size? })`, `sint3d.plane(gpu, { label, size? })` | A box centred at the origin, `size` its edge lengths `[x, y, z]`, default `[1, 1, 1]`; a rectangle in the XZ plane centred at the origin, normal +Y, `size` is `[width, depth]`, default `[1, 1]`. Both have texture coordinates from 0 to 1 on each face; to tile, multiply by the repeat count in the shader |
| `sint3d.geometry(gpu, { label, positions, normals?, uvs?, indices })` | Your own vertex data: `positions` and `normals` 3 numbers per vertex, `uvs` 2 per vertex, all flat number arrays or `Float32Array`; `indices` one triangle per three, a number array or a typed array. Counter-clockwise triangles face front. For flat faces, give each face its own vertices |
| A geometry's `vertices`, `indices` | The vertex storage buffer, the index buffer. The number of indices is `indices.count` |
| `sint3d.vertexWgsl` | `Sint3dVertex { position: vec3f, normal: vec3f, uv: vec2f }`. In your own draw kernel declare `var<storage, read> vertices: array<Sint3dVertex>;`, read `vertices[vertex_index]`, add `indices: geometry.indices` to the options, and draw with `pass.draw(kernel, geometry.indices.count)` |
| `sint3d.mesh(gpu, { label, geometry, view, count?, cullMode?, format?, samples? })` → `Promise<Mesh>` | An unlit mesh, drawn `count` times (default 1). Each copy is one `color` throughout and every face is equally bright, so edges do not show (for shading, write your own kernel; see [Colour](color.md)). It writes depth, so it hides splats and sprites drawn after it. `cullMode` defaults to `'back'`. `view` is a camera or a view set. It must be drawn in a pass with depth. When drawing into an offscreen target, give the target's `format` and `samples`. For ten thousand copies or more, for culling and levels of detail, or for skinned animation, use the swarm add-on ([Add-ons](addons.md)) |
| `mesh.instances` | The instance data, a `StructBuffer` (storage); each row is `model` (model to world) and `color`, starting as the identity transform and white. Change it with `write` or `fill`, or bind it in a compute kernel and write it there |
| `mesh.draw(pass)`, `mesh.count` | Draws; how many rows are drawn |
| `sint3d.instanceWgsl` | `Sint3dInstance { model: mat4x4f, color: vec4f }` |

**`sint3d.mat4`.** A column-major `Float32Array(16)`: `identity()`, `multiply(a, b, ...)` (the rightmost applies first), `translation([x, y, z])`, `scaling(number or [x, y, z])`, `rotationX/Y/Z(radians)`, `compose(translation, quaternion [x, y, z, w], scale)`, `perspective(fovY, aspect, near, far)`, `lookAt(eye, target, up?)`.
