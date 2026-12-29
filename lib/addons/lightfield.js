/* sint3d · © 2026 SintLab */
import{b as f}from"../chunks/K5NHLSOB.js";function M(u){let{cols:t,rows:i,fovY:v,aspect:a,cone:d,near:r,far:m}=u;if(!(Number.isInteger(t)&&t>0&&Number.isInteger(i)&&i>0))throw new f("usage",`lightFieldViews: cols and rows must be positive integers, got ${t} and ${i}`);if(!(a>0&&Number.isFinite(a)))throw new f("usage",`lightFieldViews: aspect is the screen's width / height and must be a positive number, got ${a}`);if(!(d>=0&&d<Math.PI))throw new f("usage",`lightFieldViews: cone is in radians and must be between 0 and Math.PI, got ${d}. Write 40 degrees as 40 * Math.PI / 180`);let c=[...u.eye],s=[...u.target],o=u.up??[0,1,0],n=[s[0]-c[0],s[1]-c[1],s[2]-c[2]],w=Math.hypot(n[0],n[1],n[2]);if(!(w>0))throw new f("usage","lightFieldViews: eye and target are the same point");let e=[n[1]*o[2]-n[2]*o[1],n[2]*o[0]-n[0]*o[2],n[0]*o[1]-n[1]*o[0]],l=Math.hypot(e[0],e[1],e[2]);if(!(l>0))throw new f("usage","lightFieldViews: up is parallel to the view direction");let g=1/Math.tan(v/2)/a,b=t*i,x=[];for(let h=0;h<b;h++){let q=(h+.5)/b-.5,y=-w*Math.tan(q*d),p=e.map(S=>S/l*y),I=h%t,F=Math.floor(h/t);x.push({fovY:v,near:r,far:m,eye:[c[0]+p[0],c[1]+p[1],c[2]+p[2]],target:[s[0]+p[0],s[1]+p[1],s[2]+p[2]],up:[...o],shift:[y*g/w,0],aspect:a,viewport:[I/t,1-(F+1)/i,1/t,1/i]})}return x}var z=`
struct Sint3dInterweave {
resolution: vec2f,
quilt: vec2f,
views: f32,
dpi: f32,
lpi: f32,
slope: f32,
center: f32,
invert: f32,
reverse: f32,
taps: f32,
sigma: f32,
dither: f32,
}
`,V=`
${z}
@group(0) @binding(0) var quilt: texture_2d<f32>;
@group(0) @binding(1) var quiltSampler: sampler;
@group(0) @binding(2) var<uniform> weave: Sint3dInterweave;

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
return vec4f(f32(index & 1u) * 4.0 - 1.0, f32(index >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}


fn sint3dWeaveMod(x: f32, y: f32) -> f32 {
return x - y * floor(x / y);
}


fn sint3dWeaveTile(uv: vec2f, zc: f32) -> vec2f {
let z = floor(zc * weave.views);
var x: f32;
if (weave.reverse != 0.0) {
x = (weave.quilt.x - sint3dWeaveMod(z, weave.quilt.x) - 1.0 + uv.x) / weave.quilt.x;
} else {
x = (sint3dWeaveMod(z, weave.quilt.x) + uv.x) / weave.quilt.x;
}
let y = (floor(z / weave.quilt.x) + uv.y) / weave.quilt.y;
return vec2f(x, 1.0 - y);
}

fn sint3dWeaveSample(uv: vec2f, zcIn: f32, channel: i32) -> f32 {
let zc = clamp(zcIn, 0.00001, 0.999999);
let c = textureSampleLevel(quilt, quiltSampler, sint3dWeaveTile(uv, zc), 0.0);
return c[channel];
}

fn sint3dWeaveFiltered(uv: vec2f, zc: f32, channel: i32) -> f32 {
if (weave.taps == 0.0) {
return sint3dWeaveSample(uv, zc, channel);
}
let dz = 1.0 / weave.views;
let sigma = max(weave.sigma, 1e-4) / weave.views;
let m = 2.0 * sigma * sigma;
var k: i32 = 1;
if (weave.taps >= 2.0) { k = 3; }
var sum = 0.0;
var weights = 0.0;
for (var j: i32 = -3; j <= 3; j++) {
if (j < -k || j > k) { continue; }
let zj = zc + f32(j) * dz;
let s = (floor(zj * weave.views) + 0.5) / weave.views;
let w = exp(-(zc - s) * (zc - s) / m);
sum = sum + w * sint3dWeaveSample(uv, zj, channel);
weights = weights + w;
}
return sum / weights;
}


fn sint3dWeaveNoise(pIn: vec2f) -> f32 {
let p = vec2f(sint3dWeaveMod(pIn.x, 1024.0), sint3dWeaveMod(pIn.y, 1024.0));
return fract(52.9829189 * fract(0.06711056 * p.x + 0.00583715 * p.y));
}

@fragment
fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
let pitch = (weave.lpi * weave.resolution.x) / weave.dpi;
let subpixel = 1.0 / (weave.resolution.x * 3.0);

let uv = vec2f(position.x / weave.resolution.x, 1.0 - position.y / weave.resolution.y);
let jitter = (sint3dWeaveNoise(position.xy) - 0.5) * weave.dither / weave.views;
var rgb = vec3f(0.0);
for (var channel: i32 = 0; channel < 3; channel++) {
var z = (uv.x + f32(channel) * subpixel + uv.y * weave.slope) * pitch + weave.center;
z = sint3dWeaveMod(z + ceil(abs(z)), 1.0);
z = (1.0 - weave.invert) * z + weave.invert * (1.0 - z);
z = clamp(z + jitter, 0.0, 1.0);
rgb[channel] = sint3dWeaveFiltered(uv, z, channel);
}
return vec4f(rgb, 1.0);
}
`;async function $(u,t){let{label:i}=t,v=t.cols,a=t.rows,d=(e,l)=>{if(!(Number.isInteger(e)&&e>0&&Number.isInteger(l)&&l>0))throw new f("usage",`interweave "${i}": cols and rows must be positive integers, got ${e} and ${l}`,i)};d(v,a);let r={invert:0,reverse:0,filter:0,sigma:1,dither:0,...t.screen},m=u.buffer({label:`${i} params`,wgsl:z,struct:"Sint3dInterweave",usage:"uniform"}),c=u.sampler({label:`${i} sampler`}),s=await u.drawKernel({label:i,code:V,format:t.format,bindings:{quilt:t.quilt,quiltSampler:c,weave:m}}),o=0,n=0,w=()=>{for(let e of["dpi","lpi","slope","center"])if(!Number.isFinite(r[e]))throw new f("usage",`interweave "${i}": screen.${e} must be a number, got ${r[e]}`,i);m.write(0,{resolution:[o,n],quilt:[v,a],views:v*a,dpi:r.dpi,lpi:r.lpi,slope:r.slope,center:r.center,invert:r.invert,reverse:r.reverse,taps:r.filter,sigma:r.sigma,dither:r.dither})};return w(),{params:m,kernel:s,set(e){r={...r,...e},w()},bind(e,l=v,g=a){d(l,g),v=l,a=g,s.bind({quilt:e}),w()},draw(e){(e.width!==o||e.height!==n)&&(o=e.width,n=e.height,w()),e.draw(s,3)},destroy(){m.destroy(),s.destroy()}}}export{$ as interweave,z as interweaveWgsl,M as lightFieldViews};
