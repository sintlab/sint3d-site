/* sint3d · © 2026 SintLab */
var t=`
fn sint3dToLinear(c: vec3f) -> vec3f {
let x = max(c, vec3f(0.0));
return select(pow((x + 0.055) / 1.055, vec3f(2.4)), x / 12.92, x <= vec3f(0.04045));
}

fn sint3dToDisplay(c: vec3f) -> vec3f {
let x = max(c, vec3f(0.0));
return select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308));
}

fn sint3dToLinearPremultiplied(texel: vec4f) -> vec4f {
if (texel.a <= 0.0) { return vec4f(0.0); }
return vec4f(sint3dToLinear(texel.rgb / texel.a) * texel.a, texel.a);
}

fn sint3dTonemapNeutral(c: vec3f) -> vec3f {
let start = 0.8 - 0.04;
let desaturation = 0.15;
let low = min(c.r, min(c.g, c.b));
let offset = select(0.04, low - 6.25 * low * low, low < 0.08);
var color = max(c, vec3f(0.0)) - offset;
let peak = max(color.r, max(color.g, color.b));
if (peak < start) { return color; }
let d = 1.0 - start;
let newPeak = 1.0 - d * d / (peak + d - start);
color *= newPeak / peak;
let g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);
return mix(color, vec3f(newPeak), g);
}

fn sint3dTonemapAces(c: vec3f) -> vec3f {
let x = max(c, vec3f(0.0));
return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
}
`;function c(e="neutral"){return`
${t}
@group(0) @binding(0) var image: texture_2d<f32>;

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
return vec4f(f32(index & 1u) * 4.0 - 1.0, f32(index >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
let c = textureLoad(image, vec2u(position.xy), 0);
return vec4f(sint3dToDisplay(${e==="neutral"?"sint3dTonemapNeutral(c.rgb)":e==="aces"?"sint3dTonemapAces(c.rgb)":"c.rgb"}), c.a);
}
`}export{t as a,c as b};
