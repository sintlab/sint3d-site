# GLB models, skinning and animation

A topic page of [the guide](api.md).

```ts
const data = await sint3d.loadGlb('/model.glb');
const model = await sint3d.model(gpu, { label: 'model', data, view: camera });
const { min, max } = model.bounds;                       // bounding box in the world, for framing
model.transform = mat4.multiply(mat4.translation([0, 1, 0]), mat4.scaling(0.5));
gpu.frame((frame) => {
  const pass = frame.pass({ label: 'main', depth: 'clear' });
  model.draw(pass);
  pass.end();
});
```

| Export | Description |
| --- | --- |
| `sint3d.loadGlb(url)`, `sint3d.parseGlb(bytes, name?)` → `Promise<GlbData>` | Reads glTF 2.0 `.glb`. `GlbData { nodes, roots, meshes, materials, images, warnings }` is all CPU-side data; you can also build one yourself and hand it to `model()`. `warnings` lists what the file uses but was ignored; empty means everything is supported. **Look at it after loading** |
| Supported | The node hierarchy of the default scene; triangles (lists, strips, fans); positions, normals (computed if missing), the first set of texture coordinates, vertex colours; base colour factor and colour texture (PNG, JPEG, WebP); sampler filtering and wrapping; the three alpha modes `OPAQUE`, `MASK`, `BLEND`; double-sided; negative scale; skinning (4 joints per vertex); node translation, rotation and scale animation (linear, step, cubic spline) |
| Not supported | Errors: required compression extensions such as Draco, meshopt and Basis; points and lines; `.gltf` with its data outside the file. Ignored and recorded in `warnings`: morph targets and their animation, joints 5 to 8 of each vertex, texture-coordinate transforms, a second set of texture coordinates. Metallic, roughness, normal maps and emission are not read (there is no built-in lighting) |
| Skinning and animation in `GlbData` | `skins[i] { name, joints (which nodes act as joints), inverseBind (16 numbers per joint) }`; `animations[i] { name, duration, channels: [{ node, path, interpolation, times, values }] }`; primitives gain `joints` (4 joint indices per vertex) and `weights`; nodes gain `skin`, `translation`, `rotation`, `scale`. When you build the data yourself, all of these can be left out |
| `sint3d.model(gpu, { label, data, view, shade?, bindings?, anisotropy?, format?, samples? })` → `Promise<Model>` | `view` takes a camera or a view set. One draw per primitive; a primitive attached to several nodes is that many instances. Unlit by default: it draws the base colour (factor × texture × vertex colour). `anisotropy` defaults to 4 |
| `shade` | Replaces the function that computes the final colour. Give a piece of WGSL that defines `fn sint3dModelShade(surface: Sint3dSurface) -> vec3f` and returns a display-encoded colour; the engine does nothing more to the return value. When drawing into a linear-light float target (`format: 'rgba16float'`), return the linear-light value directly, without tone mapping or encoding. On the back face of a double-sided material, `normal` has already been flipped towards the viewer. `Sint3dSurface { color: vec3f (base colour, linear light), alpha: f32, normal: vec3f (unit normal in the world), position: vec3f (position in the world), uv: vec2f }`. Inside it you can use `view` (`view.eye` is the camera position) and the functions of `sint3d.colorWgsl` (the engine has already pasted them in; do not paste them again). For resource variables of your own, declare them in this piece with binding numbers from 8 up, and put their values in `bindings` |
| `model.draw(pass, which?)` | Draws in a pass with depth. Without `which`, it draws the opaque primitives first, then the alpha-blended ones. To draw splats in between, split it into two calls: `draw(pass, 'opaque')`, draw the splats, `draw(pass, 'blend')`. Blended primitives are not sorted by distance among themselves. When the model has no blended primitives, `draw(pass, 'blend')` draws nothing |
| `model.transform`, `model.setNode(index or name, matrix)`, `model.bounds` | The matrix from the whole model to the world; changes one node's matrix relative to its parent (to animate it yourself); the bounding box in the world, `{ min: [x, y, z], max: [x, y, z] }`, which follows `transform`, `setNode` and `animate` (skinned parts are computed from the current pose, erring large so nothing is left out) |
| `model.clips`, `model.animate(index or name, seconds, { loop?, weight? })`, `model.rest()` | The animations in the file, `[{ name, duration }]`; plays one animation to a given moment (call it every frame; it loops by default, and with `loop: false` it stops at the end); returns all nodes to the rest pose. Several animations that move different nodes can each be called once in the same frame. To cross-fade between two: first `animate(old, t)`, then `animate(new, t, { weight: 0 to 1 })` |
| `model.materials[i]` | One buffer per material, in the order of `data.materials`: `write(0, { color: [r, g, b, a], cutoff: 0 })` changes the base colour factor (linear light, not premultiplied) |
| `model.primitives[i]`, `sint3d.modelWgsl` | `{ geometry, instances, colors, material, blended, nodes, skin, joints, kernel }` (`skin` and `joints` exist only on skinned primitives: each vertex's joints and weights, and each joint's matrix). `geometry` is the same as what `sint3d.box()` returns. To draw it with your own kernel, paste `sint3d.vertexWgsl`, declare `var<storage, read> vertices: array<Sint3dVertex>`, bind `geometry.vertices` to it, give the kernel `indices: geometry.indices`, and draw `geometry.indices.count` vertices. The instance row struct is `Sint3dModelInstance { model: mat4x4f, normal: mat3x3f }` |
| `model.destroy()` | Releases the buffers, textures and kernels the model created |

A lighting example (one directional light plus ambient light):

```ts
const shade = `fn sint3dModelShade(surface: Sint3dSurface) -> vec3f {
  let sun = max(dot(surface.normal, normalize(vec3f(0.4, 0.8, 0.45))), 0.0);
  return sint3dToDisplay(sint3dTonemapNeutral(surface.color * (vec3f(0.25) + vec3f(1.5) * sun)));
}`;
```

## Skinning and animation

```ts
const data = await sint3d.loadGlb('/Fox.glb');
const fox = await sint3d.model(gpu, { label: 'fox', data, view: camera });
gpu.frame((frame) => {
  fox.animate('Run', frame.time);          // every frame: play this animation to this moment
  const pass = frame.pass({ label: 'main', depth: 'clear' });
  fox.draw(pass);
  pass.end();
});
```

On the `model()` path, every model samples its animation on the CPU each frame, computes the joint matrices, uploads them, and is drawn on its own. Tens of characters are fine (200 figures take 0.73 ms per frame). **To draw hundreds or thousands of the same character, use the swarm add-on** ([Add-ons](addons.md)): the animation is baked into a pose table and takes no CPU time per frame.

Skinning data is not limited to GLB. These exports turn "a skeleton plus animations" into a pose table the GPU can use directly:

| Export | Description |
| --- | --- |
| `sint3d.skinWgsl` | Structs: `Sint3dJoint { rows: mat3x4f }` (one joint's matrix: the three **rows** of the affine matrix; a point is transformed with `vec4f(p, 1.0) * joint.rows`, and several joints are blended by adding their `rows` by weight), `Sint3dSkinVertex { joints: vec4u, weights: vec4f }`, `Sint3dClip { first, frames, duration }`, and `sint3dClipAt(clip, time, looped)` (returns which two frames to use at this moment and the blend factor) |
| `sint3d.bakeClips(glbData, { skin?, fps?, clips? })` → `PoseTable` | Bakes the animations of a GLB into a pose table (done once at load time; the three animations of the Khronos Fox sample model take 3 ms). `fps` defaults to 30 |
| `sint3d.bakePoses(skeleton, animations, fps?)` → `PoseTable` | Without GLB. The skeleton is `{ parents: each joint's parent joint (-1 for the root; parents come before children), rest: 10 numbers per joint (translation 3, quaternion 4, scale 3), inverseBind? }`. The animations are `[{ name, duration, pose(seconds, pose) }]`; `pose` writes the values at that moment into the array passed in (which arrives holding the rest pose) |
| `PoseTable { joints, rows, clips }` | `rows` has 12 numbers per joint: joint j of pose p starts at `(p × joints + j) × 12`. `clips[i] { name, first, frames, duration }`: this animation occupies the `frames` poses starting at pose `first`, evenly spread from 0 to `duration`, with both ends included (for a looping animation the first and last frames are the same pose). You can also skip baking entirely and build a `Sint3dJoint` buffer yourself, written every frame |

## Rules

- Models are unlit by default. As glTF specifies, a material's base colour factor and the vertex colours are linear-light values, and textures are sRGB-encoded. The kernel converts to linear light, multiplies, and converts back to display encoding for output.
- Colour textures are stored premultiplied (like other image textures), and the kernel divides the alpha back out first. The cost: where opacity is very low, colour keeps only a few levels of precision. When a material is opaque but its texture has an alpha channel, the parts of the texture with opacity near 0 show banding or turn black, and WebKit and Chrome also disagree there.
- For mirrored nodes (negative scale), front and back faces are flipped per instance, and culling moves into the fragment shader, so these primitives cost a little more fill.
- Alpha-blended primitives are drawn after the opaque ones and do not write depth. Among themselves they keep the order in the file and are not sorted by distance.
- There is no built-in lighting; write your own with `shade`. Animation does not advance by itself: call `model.animate()` every frame, or call `model.setNode()` yourself.
- Skinned primitives ignore the transform of the node they are attached to (as glTF specifies); their position comes entirely from the joints. `model.transform` still applies.
- Skinned normals are transformed directly by the blended joint matrix, so they are off when joints have non-uniform scale.
- Animation moves only the nodes that the file describes with translation, rotation and scale. Nodes given as a matrix cannot be animated, and a `warnings` entry is recorded.
