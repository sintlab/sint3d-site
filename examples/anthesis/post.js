import { structsWgsl } from "./organ.js";
const MAX_COC = 22;
const fullscreen = (
  /* wgsl */
  `
@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  return vec4f(f32(index & 1u) * 4.0 - 1.0, f32(index >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
`
);
function cocWgsl(viewWgsl) {
  return (
    /* wgsl */
    `
${structsWgsl}
${viewWgsl}
${fullscreen}
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var<uniform> stage: Stage;
@group(0) @binding(2) var depth: texture_depth_multisampled_2d;
@fragment
fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let pixel = vec2i(position.xy);
  let d = min(min(textureLoad(depth, pixel, 0), textureLoad(depth, pixel, 1)), min(textureLoad(depth, pixel, 2), textureLoad(depth, pixel, 3)));
  let z = view.near * view.far / (view.far - d * (view.far - view.near));
  let coc = min(stage.aperture * abs(1.0 / stage.focus - 1.0 / z) * view.viewport.w, ${MAX_COC}.0);
  return vec4f(coc, z, 0.0, 1.0);
}
`
  );
}
function defocusWgsl(taps) {
  return (
    /* wgsl */
    `
${fullscreen}
@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var blur: texture_2d<f32>;
const TAPS = ${taps};

fn cocAt(pixel: vec2i) -> f32 { return textureLoad(blur, pixel, 0).r; }

@fragment
fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let size = vec2i(textureDimensions(image));
  let here = vec2i(position.xy);
  let center = textureLoad(image, here, 0).rgb;
  let coc = cocAt(here);
  if (coc < 0.6) { return vec4f(center, 1.0); }
  let turn = ign(position.xy) * 6.2831853;
  var sum = center;
  var weight = 1.0;
  for (var i = 0; i < TAPS; i++) {
    let r = sqrt((f32(i) + 0.5) / f32(TAPS)) * coc;
    let a = f32(i) * 2.3999632 + turn;
    let at = clamp(here + vec2i(vec2f(cos(a), sin(a)) * r), vec2i(0), size - 1);
    let w = saturate(cocAt(at) - r);
    sum += textureLoad(image, at, 0).rgb * w;
    weight += w;
  }
  return vec4f(sum / weight, 1.0);
}
`
  );
}
const brightWgsl = (
  /* wgsl */
  `
${fullscreen}
@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var pick: sampler;
@fragment
fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let uv = position.xy * 4.0 / vec2f(textureDimensions(image));
  let texel = 1.0 / vec2f(textureDimensions(image));
  var c = vec3f(0.0);
  c += textureSampleLevel(image, pick, uv + texel * vec2f(-1.0, -1.0), 0.0).rgb;
  c += textureSampleLevel(image, pick, uv + texel * vec2f(1.0, -1.0), 0.0).rgb;
  c += textureSampleLevel(image, pick, uv + texel * vec2f(-1.0, 1.0), 0.0).rgb;
  c += textureSampleLevel(image, pick, uv + texel * vec2f(1.0, 1.0), 0.0).rgb;
  c *= 0.25;
  let luma = max(c.r, max(c.g, c.b));
  let keep = smoothstep(1.0, 2.6, luma);
  return vec4f(c * keep, 1.0);
}
`
);
const blurWgsl = (
  /* wgsl */
  `
${fullscreen}
struct Axis { step: vec2f }
@group(0) @binding(0) var<uniform> axis: Axis;
@group(0) @binding(1) var image: texture_2d<f32>;
@group(0) @binding(2) var pick: sampler;
@fragment
fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let texel = 1.0 / vec2f(textureDimensions(image));
  let uv = position.xy * texel;
  var c = textureSampleLevel(image, pick, uv, 0.0).rgb * 0.1964826;
  let o1 = axis.step * texel * 1.4117647;
  let o2 = axis.step * texel * 3.2941176;
  let o3 = axis.step * texel * 5.1764706;
  c += (textureSampleLevel(image, pick, uv + o1, 0.0).rgb + textureSampleLevel(image, pick, uv - o1, 0.0).rgb) * 0.2969069;
  c += (textureSampleLevel(image, pick, uv + o2, 0.0).rgb + textureSampleLevel(image, pick, uv - o2, 0.0).rgb) * 0.0944703;
  c += (textureSampleLevel(image, pick, uv + o3, 0.0).rgb + textureSampleLevel(image, pick, uv - o3, 0.0).rgb) * 0.0103814;
  return vec4f(c, 1.0);
}
`
);
function finishWgsl(colorWgsl) {
  return (
    /* wgsl */
    `
${structsWgsl}
${colorWgsl}
${fullscreen}
@group(0) @binding(0) var<uniform> stage: Stage;
@group(0) @binding(1) var image: texture_2d<f32>;
@group(0) @binding(2) var bloom: texture_2d<f32>;
@group(0) @binding(3) var pick: sampler;
fn grainHash(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
@fragment
fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(image));
  let uv = position.xy / size;
  var c = textureLoad(image, vec2i(position.xy), 0).rgb;
  c += textureSampleLevel(bloom, pick, uv, 0.0).rgb * 0.32;
  let p = (uv - 0.5) * vec2f(size.x / size.y, 1.0);
  c *= 1.0 - 0.42 * smoothstep(0.35, 1.05, length(p));
  let peak = max(c.r, max(c.g, c.b));
  let knee = 0.55;
  let mapped = select(knee + (1.0 - knee) * (1.0 - exp(-(peak - knee) / (1.0 - knee))), peak, peak <= knee);
  c = c * (mapped / max(peak, 1e-5));
  c = mix(c, vec3f(mapped), smoothstep(0.8, 1.0, mapped) * 0.5);
  var out = sint3dToDisplay(saturate(c));
  let cell = vec2u(position.xy);
  let h1 = grainHash(cell.x + cell.y * 4099u + u32(stage.time * 60.0) * 7919u);
  let h2 = grainHash(h1);
  let n = (f32(h1 >> 8u) - f32(h2 >> 8u)) / 16777216.0;
  let luma = dot(out, vec3f(0.3, 0.59, 0.11));
  out += n * (stage.grain * (0.35 + 0.65 * smoothstep(0.0, 0.5, luma)) + 1.0 / 255.0);
  return vec4f(out, 1.0);
}
`
  );
}
export {
  blurWgsl,
  brightWgsl,
  cocWgsl,
  defocusWgsl,
  finishWgsl
};
