# Transparent sprites

A topic page of [the guide](api.md).

One row is one textured rectangle: captions, labels, decals, glows, smoke. Draw opaque things first, then sprites. Opaque things hide sprites; sprites do not write depth themselves.

```ts
const atlas = gpu.texture({ label: 'atlas', source: await sint3d.loadImage('/path/atlas.png'), mips: true });
const cloud = await sint3d.sprites(gpu, { label: 'cloud', view: camera, texture: atlas, count: 100, sort: true });
cloud.rows.write(0, { position: [0, 1, 0], size: [1, 1], color: [1, 0.5, 0.2, 0.8] });

gpu.frame((frame) => {
  cloud.sort(frame);                                     // only needed with sort on; call it before opening the pass
  const pass = frame.pass({ label: 'main', depth: 'clear' });
  box.draw(pass);
  cloud.draw(pass);
  pass.end();
});
```

| Export | Description |
| --- | --- |
| `sint3d.sprites(gpu, { label, view, texture, count, sampler?, facing?, blend?, sort?, depth?, format?, samples? })` → `Promise<Sprites>` | `view` takes a camera or a view set. `texture` takes a texture or a texture view (such as `target.view`). Its colours must be premultiplied: textures made from images already are; for a texture made from `data` bytes, multiply the colour by the alpha yourself before storing it. `facing` defaults to `'camera'`: the sprite always faces the camera, with the top edge of the texture towards the camera's up, so text reads upright. `'world'`: the sprite is placed in the world by each row's `rotation` (caption boards, decals on the ground). `blend` defaults to `'premultiplied'`; glows use `'additive'` (what is added is the texture colour times `color`, and the opacity of `color` still multiplies into the brightness). `depth` defaults to `'test'`; `'none'` draws into a pass without depth |
| `sort: true` | Sorts far to near on the GPU every frame before drawing. Overlapping translucent sprites need it, otherwise far ones cover near ones; `'additive'` does not need it. With it on, call `sprites.sort(frame)` every frame before opening the pass; when the camera and the data have not changed, it does nothing. All views in a view set must have the same orientation. Without it, rows are drawn in row order |
| `sprites.rows`, `sint3d.spriteWgsl` | The data, one `Sint3dSprite { position: vec3f, angle: f32, size: vec2f, uv: vec4f, color: vec4f, rotation: vec4f }` per row, 80 bytes. `position` is the centre. `angle` is a counter-clockwise turn within the sprite's own plane, in radians. `size` is width and height (world units); if either is 0, the row is not drawn. `uv` is which part of the texture to use, `[top-left x, y, width, height]` (0 to 1); atlases work through it. `color` is a colour multiplied in (not premultiplied) plus opacity. `rotation` is used only with `facing: 'world'`: a unit quaternion x y z w. `[0, 0, 0, 1]` stands in the XY plane with the front facing +Z (the texture reads correctly from the +Z side; the back is drawn too and is mirrored when seen from behind). Lying flat on the ground, front up, is `[-0.7071, 0, 0, 0.7071]`. A new row has size 0, the whole texture, opaque white and no rotation; write only the fields you change. After writing rows with a compute kernel, do `rows.version++` so the sort runs again (`write` and `fill` do it themselves). For tens to hundreds of rows, `fill` on the CPU every frame is fine |
| `sprites.draw(pass)`, `count`, `kernel`, `destroy()` | Draws; how many rows are drawn; the draw kernel (to change the texture: `sprites.kernel.bind({ image: other.view })`); releases the sprites (the texture is not theirs to release) |

Text: write it with the 2D API on an `OffscreenCanvas`, make a texture with `gpu.texture({ label, source: canvas })`, and use one sprite per line of text. Sprites are not sorted against splats, and groups of sprites are not sorted against each other: whatever is in front must be drawn later. Sprites do not write depth, so even an opaque sign cannot hide sprites that are behind it and drawn after it. To make it occlude, draw it as a mesh or with your own kernel.
