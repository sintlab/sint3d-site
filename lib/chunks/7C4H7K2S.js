/* sint3d · © 2026 SintLab */
import{a as ie}from"./T7Z7ZRNW.js";import{a as U,b as le,f as ce}from"./ZCVJ5N2Q.js";import{b as S}from"./Z4SOSOOW.js";var Z=`
struct Sint3dVertex {
position: vec3f,
normal: vec3f,
uv: vec2f,
}
`;function W(s,t){let{label:e,positions:n,normals:o,uvs:d}=t,a=n.length/3;if(!Number.isInteger(a)||a<1)throw new S("usage",`geometry "${e}": positions length must be a non-zero multiple of 3, got ${n.length}`,e);if(o&&o.length!==a*3)throw new S("usage",`geometry "${e}": normals needs ${a*3} numbers, got ${o.length}`,e);if(d&&d.length!==a*2)throw new S("usage",`geometry "${e}": uvs needs ${a*2} numbers, got ${d.length}`,e);if(t.indices.length%3!==0)throw new S("usage",`geometry "${e}": indices length must be a multiple of 3, got ${t.indices.length}`,e);let i=s.buffer({label:`${e} vertices`,wgsl:Z,struct:"Sint3dVertex",usage:"storage",count:a}),c=i.stride/4,l=y=>i.layout.fields.find(r=>r.name===y).offset/4,[f,h,w]=[l("position"),l("normal"),l("uv")],m=new Float32Array(a*c);for(let y=0;y<a;y++){let r=y*c;m[r+f]=n[y*3],m[r+f+1]=n[y*3+1],m[r+f+2]=n[y*3+2],o&&(m[r+h]=o[y*3],m[r+h+1]=o[y*3+1],m[r+h+2]=o[y*3+2]),d&&(m[r+w]=d[y*2],m[r+w+1]=d[y*2+1])}i.upload(m);let u=a>65535?Uint32Array.from(t.indices):Uint16Array.from(t.indices),b=s.indices({label:`${e} indices`,data:u});return{label:e,vertices:i,indices:b,destroy:()=>{i.destroy(),b.destroy()}}}function ge(s,t){let[e,n,o]=[(t.size?.[0]??1)/2,(t.size?.[1]??1)/2,(t.size?.[2]??1)/2],d=[[[1,0,0],[0,0,-1],[0,1,0]],[[-1,0,0],[0,0,1],[0,1,0]],[[0,1,0],[1,0,0],[0,0,-1]],[[0,-1,0],[1,0,0],[0,0,1]],[[0,0,1],[1,0,0],[0,1,0]],[[0,0,-1],[-1,0,0],[0,1,0]]],a=[],i=[],c=[],l=[];for(let[f,h,w]of d){let m=a.length/3;for(let[u,b]of[[-1,-1],[1,-1],[1,1],[-1,1]])a.push((f[0]+u*h[0]+b*w[0])*e,(f[1]+u*h[1]+b*w[1])*n,(f[2]+u*h[2]+b*w[2])*o),i.push(f[0],f[1],f[2]),c.push((u+1)/2,(1-b)/2);l.push(m,m+1,m+2,m,m+2,m+3)}return W(s,{label:t.label,positions:a,normals:i,uvs:c,indices:l})}function we(s,t){let[e,n]=[(t.size?.[0]??1)/2,(t.size?.[1]??1)/2];return W(s,{label:t.label,positions:[-e,0,n,e,0,n,e,0,-n,-e,0,-n],normals:[0,1,0,0,1,0,0,1,0,0,1,0],uvs:[0,1,1,1,1,0,0,0],indices:[0,1,2,0,2,3]})}var P=10,_=`
struct Sint3dJoint {
rows: mat3x4f,
}
struct Sint3dSkinVertex {
joints: vec4u,
weights: vec4f,
}
struct Sint3dClip {
first: u32,
frames: u32,
duration: f32,
}
struct Sint3dPoseAt {
pose: u32,
next: u32,
blend: f32,
}

fn sint3dClipAt(clip: Sint3dClip, time: f32, looped: bool) -> Sint3dPoseAt {
let span = f32(max(clip.frames, 1u) - 1u);
let turn = time / max(clip.duration, 1e-6);
let at = select(clamp(turn, 0.0, 1.0), fract(turn), looped) * span;
let frame = min(floor(at), max(span - 1.0, 0.0));
return Sint3dPoseAt(clip.first + u32(frame), clip.first + u32(min(frame + 1.0, span)), at - frame);
}
`;function q(s){let t=new Float32Array(s.nodes.length*P);return s.nodes.forEach((e,n)=>{let o=n*P;t.set(e.translation??[0,0,0],o),t.set(e.rotation??[0,0,0,1],o+3),t.set(e.scale??[1,1,1],o+7)}),t}var M=new Float32Array(4);function me(s,t){let{times:e,values:n}=s,o=s.path==="rotation"?4:3,d=s.interpolation==="cubic",a=d?o*3:o,i=d?o:0,c=e.length-1,l=0;if(t>=e[c])l=c;else if(t>e[0]){let u=c;for(;u-l>1;){let b=l+u>>1;e[b]<=t?l=b:u=b}}let f=l*a+i;if(l===c||t<=e[0]||s.interpolation==="step"){for(let u=0;u<o;u++)M[u]=n[f+u];return}let h=f+a,w=e[l+1]-e[l],m=w>0?(t-e[l])/w:0;if(d){let u=m*m,b=u*m,y=2*b-3*u+1,r=(b-2*u+m)*w,p=-2*b+3*u,k=(b-u)*w;for(let v=0;v<o;v++)M[v]=y*n[f+v]+r*n[f+o+v]+p*n[h+v]+k*n[h-o+v]}else if(o===4){let u=n[f]*n[h]+n[f+1]*n[h+1]+n[f+2]*n[h+2]+n[f+3]*n[h+3],b=u<0?-1:1;u=Math.min(u*b,1);let y=1-m,r=m;if(u<.9995){let p=Math.acos(u),k=1/Math.sin(p);y=Math.sin((1-m)*p)*k,r=Math.sin(m*p)*k}for(let p=0;p<4;p++)M[p]=y*n[f+p]+r*b*n[h+p]}else for(let u=0;u<o;u++)M[u]=n[f+u]+(n[h+u]-n[f+u])*m;if(o===4){let u=Math.hypot(M[0],M[1],M[2],M[3])||1;for(let b=0;b<4;b++)M[b]=M[b]/u}}function ee(s,t,e,n=1){for(let o of s.channels){me(o,t);let d=o.node*P+(o.path==="translation"?0:o.path==="rotation"?3:7);if(o.path!=="rotation")for(let a=0;a<3;a++)e[d+a]=e[d+a]+(M[a]-e[d+a])*n;else if(n>=1)for(let a=0;a<4;a++)e[d+a]=M[a];else{let i=e[d]*M[0]+e[d+1]*M[1]+e[d+2]*M[2]+e[d+3]*M[3]<0?-n:n,c=0;for(let l=0;l<4;l++)e[d+l]=e[d+l]*(1-n)+M[l]*i,c+=e[d+l]*e[d+l];c=Math.sqrt(c)||1;for(let l=0;l<4;l++)e[d+l]=e[d+l]/c}}}function J(s,t,e,n){let o=s[t+3],d=s[t+4],a=s[t+5],i=s[t+6],c=s[t+7],l=s[t+8],f=s[t+9];e[n]=(1-2*(d*d+a*a))*c,e[n+1]=2*(o*d+a*i)*c,e[n+2]=2*(o*a-d*i)*c,e[n+3]=0,e[n+4]=2*(o*d-a*i)*l,e[n+5]=(1-2*(o*o+a*a))*l,e[n+6]=2*(d*a+o*i)*l,e[n+7]=0,e[n+8]=2*(o*a+d*i)*f,e[n+9]=2*(d*a-o*i)*f,e[n+10]=(1-2*(o*o+d*d))*f,e[n+11]=0,e[n+12]=s[t],e[n+13]=s[t+1],e[n+14]=s[t+2],e[n+15]=1}function te(s){let t=[],e=new Set,n=s.roots.map(o=>[o,-1]);for(;n.length>0;){let[o,d]=n.pop();if(!e.has(o)){e.add(o),t.push(o,d);for(let a of s.nodes[o].children)n.push([a,o])}}return Int32Array.from(t)}function N(s,t,e,n){for(let o=0;o<s.length;o+=2){let d=s[o],a=s[o+1],i=a<0?e:n,c=a<0?0:a*16,l=d*16;for(let f=0;f<16;f+=4){let h=t[l+f],w=t[l+f+1],m=t[l+f+2],u=t[l+f+3];n[l+f]=i[c]*h+i[c+4]*w+i[c+8]*m+i[c+12]*u,n[l+f+1]=i[c+1]*h+i[c+5]*w+i[c+9]*m+i[c+13]*u,n[l+f+2]=i[c+2]*h+i[c+6]*w+i[c+10]*m+i[c+14]*u,n[l+f+3]=i[c+3]*h+i[c+7]*w+i[c+11]*m+i[c+15]*u}}}function K(s,t,e,n,o){for(let d=0;d<s.length;d++){let a=s[d]*16,i=d*16,c=o+d*12;for(let l=0;l<4;l++){let f=t[i+l*4],h=t[i+l*4+1],w=t[i+l*4+2],m=t[i+l*4+3];n[c+l]=e[a]*f+e[a+4]*h+e[a+8]*w+e[a+12]*m,n[c+4+l]=e[a+1]*f+e[a+5]*h+e[a+9]*w+e[a+13]*m,n[c+8+l]=e[a+2]*f+e[a+6]*h+e[a+10]*w+e[a+14]*m}}}function Ae(s,t={}){let e=s.skins?.[t.skin??0];if(!e)throw new S("usage",`bakeClips: the model has no skin ${t.skin??0} (it has ${s.skins?.length??0}). Only skinned models can be baked`);let n=t.fps??30;if(!(n>0))throw new S("usage",`bakeClips: fps must be positive, got ${String(n)}`);let o=s.animations??[],d=(t.clips??o.map((r,p)=>p)).map(r=>{let p=typeof r=="number"?o[r]:o.find(k=>k.name===r);if(!p)throw new S("usage",`bakeClips: no animation ${typeof r=="number"?r:`named "${r}"`}. The model has ${o.length}: ${o.map(k=>k.name).join(", ")}`);return p}),a=d.length>0?d.map(r=>({animation:r,name:r.name,duration:r.duration,frames:Math.max(Math.ceil(r.duration*n),1)+1})):[{animation:void 0,name:"rest",duration:0,frames:1}],i=e.joints.length,c=new Float32Array(a.reduce((r,p)=>r+p.frames,0)*i*12),l=te(s),f=q(s),h=new Float32Array(f.length),w=new Float32Array(s.nodes.length*16),m=new Float32Array(s.nodes.length*16),u=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],b=[],y=0;for(let r of a){for(let p=0;p<r.frames;p++)h.set(f),r.animation&&ee(r.animation,r.frames>1?p/(r.frames-1)*r.duration:0,h),s.nodes.forEach((k,v)=>{k.rotation?J(h,v*P,w,v*16):w.set(k.matrix,v*16)}),N(l,w,u,m),K(e.joints,e.inverseBind,m,c,(y+p)*i*12);b.push({name:r.name,first:y,frames:r.frames,duration:r.duration}),y+=r.frames}return{joints:i,rows:c,clips:b}}function he(s,t,e,n){let[o,d,a,i,c,l,f,h,w]=[s[t],s[t+1],s[t+2],s[t+4],s[t+5],s[t+6],s[t+8],s[t+9],s[t+10]],[m,u,b]=[c*w-l*h,l*f-i*w,i*h-c*f],y=1/(o*m+d*u+a*b||1),r=[m*y,(a*h-d*w)*y,(d*l-a*c)*y,u*y,(o*w-a*f)*y,(a*i-o*l)*y,b*y,(d*f-o*h)*y,(o*c-d*i)*y],[p,k,v]=[s[t+12],s[t+13],s[t+14]];e.set([r[0],r[1],r[2],0,r[3],r[4],r[5],0,r[6],r[7],r[8],0,-(r[0]*p+r[3]*k+r[6]*v),-(r[1]*p+r[4]*k+r[7]*v),-(r[2]*p+r[5]*k+r[8]*v),1],n)}function ke(s,t,e=30){let n=s.parents.length;if(n===0||s.rest.length!==n*P)throw new S("usage",`bakePoses: rest must hold ${P} numbers per joint (translation 3, rotation quaternion 4, scale 3); got ${s.rest.length} numbers for ${n} joints`);if(!(e>0))throw new S("usage",`bakePoses: fps must be positive, got ${String(e)}`);let o=new Int32Array(n*2);for(let r=0;r<n;r++){let p=s.parents[r];if(!(p<r)||p<-1)throw new S("usage",`bakePoses: joint ${r} has parent ${p}. Parents must come before their children; roots use -1`);o.set([r,p],r*2)}let d=Float32Array.from(s.rest),a=new Float32Array(d.length),i=new Float32Array(n*16),c=new Float32Array(n*16),l=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],f=()=>{for(let r=0;r<n;r++)J(a,r*P,i,r*16);N(o,i,l,c)},h;if(s.inverseBind){if(s.inverseBind.length!==n*16)throw new S("usage",`bakePoses: inverseBind must hold 16 numbers per joint; got ${s.inverseBind.length} for ${n} joints`);h=Float32Array.from(s.inverseBind)}else{a.set(d),f(),h=new Float32Array(n*16);for(let r=0;r<n;r++)he(c,r*16,h,r*16)}let w=t.length>0?t.map(r=>({clip:r,name:r.name,duration:r.duration,frames:Math.max(Math.ceil(r.duration*e),1)+1})):[{clip:void 0,name:"rest",duration:0,frames:1}],m=new Float32Array(w.reduce((r,p)=>r+p.frames,0)*n*12),u=Array.from({length:n},(r,p)=>p),b=[],y=0;for(let r of w){for(let p=0;p<r.frames;p++)a.set(d),r.clip?.pose(r.frames>1?p/(r.frames-1)*r.duration:0,a),f(),K(u,h,c,m,(y+p)*n*12);b.push({name:r.name,first:y,frames:r.frames,duration:r.duration}),y+=r.frames}return{joints:n,rows:m,clips:b}}var R=`
struct Sint3dModelInstance {
model: mat4x4f,
normal: mat3x3f,
}
struct Sint3dMaterial {
color: vec4f,
cutoff: f32,
}
struct Sint3dVertexColor {
rgba: u32,
}

struct Sint3dSurface {
color: vec3f,
alpha: f32,
normal: vec3f,
position: vec3f,
uv: vec2f,
}
`,be=`
fn sint3dModelShade(surface: Sint3dSurface) -> vec3f {
return sint3dToDisplay(surface.color);
}
`;function ye(s,t){let{colors:e,mode:n,mirrored:o,doubleSided:d,joints:a}=s,i=a>0;return`
${ce}
${Z}
${ie}
${R}
${i?_:""}
@group(0) @binding(0) var<uniform> view: Sint3dView;
@group(0) @binding(1) var<storage, read> vertices: array<Sint3dVertex>;
${i?`@group(0) @binding(2) var<storage, read> joints: array<Sint3dJoint>;
@group(0) @binding(7) var<storage, read> skin: array<Sint3dSkinVertex>;`:"@group(0) @binding(2) var<storage, read> instances: array<Sint3dModelInstance>;"}
@group(0) @binding(3) var<uniform> material: Sint3dMaterial;
@group(0) @binding(4) var image: texture_2d<f32>;
@group(0) @binding(5) var pick: sampler;
${e?"@group(0) @binding(6) var<storage, read> colors: array<Sint3dVertexColor>;":""}
${t}

struct Sint3dModelCorner {
@builtin(position) position: vec4f,
@location(0) world: vec3f,
@location(1) normal: vec3f,
@location(2) uv: vec2f,
@location(3) color: vec4f,
@location(4) @interpolate(flat) facing: f32,
}

@vertex
fn vertex(@builtin(vertex_index) index: u32, @builtin(instance_index) instance: u32) -> Sint3dModelCorner {
let v = vertices[index];
let color = ${e?"unpack4x8unorm(colors[index].rgba)":"vec4f(1.0)"};
${i?`  // \u8499\u76AE\uFF1A4 \u6839\u9AA8\u5934\u7684\u77E9\u9635\u6309\u6743\u91CD\u52A0\u8D77\u6765\u518D\u53D8\u9876\u70B9\u3002\u8499\u76AE\u7684\u56FE\u5143\u4E0D\u770B\u8282\u70B9\u81EA\u5DF1\u7684\u53D8\u6362\u3002\u6CD5\u7EBF\u76F4\u63A5\u7528\u8FD9\u4E2A\u77E9\u9635\u53D8\uFF0C\u9AA8\u5934\u6709\u4E0D\u7B49\u6BD4\u7F29\u653E\u65F6\u4F1A\u504F\u3002
  let s = skin[index];
  let first = instance * ${a}u;
  let rows = joints[first + s.joints.x].rows * s.weights.x + joints[first + s.joints.y].rows * s.weights.y + joints[first + s.joints.z].rows * s.weights.z + joints[first + s.joints.w].rows * s.weights.w;
  let world = vec4f(vec4f(v.position, 1.0) * rows, 1.0);
  let normal = vec4f(v.normal, 0.0) * rows;
  let facing = ${o?"sign(determinant(mat3x3f(rows[0].xyz, rows[1].xyz, rows[2].xyz)))":"1.0"};`:`  let row = instances[instance];
  let world = row.model * vec4f(v.position, 1.0);
  let normal = row.normal * v.normal;
  // \u955C\u50CF\u8FC7\u7684\u5B9E\u4F8B\uFF0C\u4E09\u89D2\u5F62\u5728\u5C4F\u5E55\u4E0A\u7684\u7ED5\u5411\u662F\u53CD\u7684\u3002
  let facing = ${o?"sign(determinant(mat3x3f(row.model[0].xyz, row.model[1].xyz, row.model[2].xyz)))":"1.0"};`}
return Sint3dModelCorner(view.viewProj * world, world.xyz, normal, v.uv, color, facing);
}

@fragment
fn fragment(corner: Sint3dModelCorner, @builtin(front_facing) front: bool) -> @location(0) vec4f {

let texel = textureSample(image, pick, corner.uv);
let base = vec4f(sint3dToLinear(texel.rgb / max(texel.a, 0.0001)), texel.a) * material.color * corner.color;
let outside = front == (corner.facing > 0.0);
${o&&!d?"if (!outside) { discard; }":""}
${n==="mask"?"if (base.a < material.cutoff) { discard; }":""}
let alpha = ${n==="blend"?"base.a":"1.0"};
let normal = normalize(corner.normal) * select(-1.0, 1.0, outside);
let shaded = sint3dModelShade(Sint3dSurface(base.rgb, alpha, normal, corner.world, corner.uv));
return vec4f(shaded * alpha, alpha);
}
`}var ne=class{label;data;primitives;materials;get bounds(){return this.#b(),this.#i&&this.#y(),this.#h}clips;#c;#e;#n;#d;#f;#u;#r;#m;#o;#s;#a=U();#t=!0;#i=!0;#h={min:[0,0,0],max:[0,0,0]};#l=!1;constructor(t,e,n,o,d,a){this.label=t,this.data=e,this.primitives=n,this.materials=o,this.clips=(e.animations??[]).map(i=>({name:i.name,duration:i.duration})),this.#c=d,this.#s=a,this.#e=new Float32Array(e.nodes.length*16),e.nodes.forEach((i,c)=>this.#e.set(i.matrix,c*16)),this.#n=q(e),this.#d=(e.animations??[]).map(i=>Int32Array.from(new Set(i.channels.map(c=>c.node)))),this.#f=te(e),this.#u=n.length>0?n[0].instances.layout.fields.find(i=>i.name==="normal").offset/4:0,this.#r=new Float32Array(e.nodes.length*16),this.#m=n.map(i=>new Float32Array(i.nodes.length*i.instances.stride/4)),this.#o=n.map(i=>new Float32Array(i.joints?i.joints.count*12:0))}get transform(){return this.#a}set transform(t){this.#a=Float32Array.from(t),this.#t=!0}setNode(t,e){let n=typeof t=="number"?t:this.data.nodes.findIndex(o=>o.name===t);if(!this.data.nodes[n]){let o=this.data.nodes.map(d=>d.name);throw new S("usage",`model "${this.label}": no node ${typeof t=="number"?t:`named "${t}"`}. The model has ${o.length} nodes: ${o.slice(0,20).join(", ")}${o.length>20?", \u2026":""}`,this.label)}if(e.length!==16)throw new S("usage",`model "${this.label}": setNode needs a 16-number matrix, got ${e.length} numbers`,this.label);this.#e.set(e,n*16),this.#t=!0}animate(t,e,n={}){let o=this.data.animations??[],d=typeof t=="number"?t:o.findIndex(l=>l.name===t),a=o[d];if(!a)throw new S("usage",`model "${this.label}": no animation ${typeof t=="number"?t:`named "${t}"`}. The model has ${o.length}: ${o.map(l=>l.name).join(", ")}`,this.label);let{duration:i}=a,c=i<=0?0:n.loop??!0?(e%i+i)%i:Math.min(Math.max(e,0),i);ee(a,c,this.#n,n.weight??1);for(let l of this.#d[d])J(this.#n,l*P,this.#e,l*16);this.#t=!0}rest(){this.#n.set(q(this.data)),this.data.nodes.forEach((t,e)=>this.#e.set(t.matrix,e*16)),this.#t=!0}#b(){if(!this.#t)return;this.#t=!1,this.#i=!0;let t=this.#r;N(this.#f,this.#e,this.#a,t);for(let e=0;e<this.primitives.length;e++){let n=this.primitives[e],{instances:o,nodes:d}=n,a=o.stride/4,i=this.#u,c=this.#m[e];for(let l=0;l<d.length;l++){let f=d[l]*16,h=l*a;for(let j=0;j<16;j++)c[h+j]=t[f+j];let w=t[f],m=t[f+1],u=t[f+2],b=t[f+4],y=t[f+5],r=t[f+6],p=t[f+8],k=t[f+9],v=t[f+10],O=y*v-r*k,x=r*p-b*v,$=b*k-y*p,A=w*O+m*x+u*$,g=h+i;if(Math.abs(A)<1e-30)c[g]=w,c[g+1]=m,c[g+2]=u,c[g+4]=b,c[g+5]=y,c[g+6]=r,c[g+8]=p,c[g+9]=k,c[g+10]=v;else{let j=1/A;c[g]=O*j,c[g+1]=x*j,c[g+2]=$*j,c[g+4]=(u*k-m*v)*j,c[g+5]=(w*v-u*p)*j,c[g+6]=(m*p-w*k)*j,c[g+8]=(m*r-u*y)*j,c[g+9]=(u*b-w*r)*j,c[g+10]=(w*y-m*b)*j}}if(o.upload(c),n.joints){let l=this.data.skins[this.#s[e].skin],f=this.#o[e];for(let h=0;h<d.length;h++)K(l.joints,l.inverseBind,t,f,h*l.joints.length*12);n.joints.upload(f)}}}#y(){this.#i=!1;let t=this.#r,e=[1/0,1/0,1/0],n=[-1/0,-1/0,-1/0];this.primitives.forEach((o,d)=>{let a=this.#s[d],i=o.joints?this.#o[d]:void 0,c=i?i.length/12:o.nodes.length;for(let l=0;l<c;l++){let f=i?l*12:o.nodes[l]*16;for(let h=0;h<8;h++){let w=h&1?a.max[0]:a.min[0],m=h&2?a.max[1]:a.min[1],u=h&4?a.max[2]:a.min[2];for(let b=0;b<3;b++){let y=f+b*4,r=i?i[y]*w+i[y+1]*m+i[y+2]*u+i[y+3]:t[f+b]*w+t[f+4+b]*m+t[f+8+b]*u+t[f+12+b];r<e[b]&&(e[b]=r),r>n[b]&&(n[b]=r)}}}}),this.#h=e[0]<=n[0]?{min:e,max:n}:{min:[0,0,0],max:[0,0,0]}}draw(t,e){if(this.#l)throw new S("usage",`model "${this.label}" was destroyed and can no longer be drawn`,this.label);this.#b();for(let n of[!1,!0])if(!(e!==void 0&&e==="blend"!==n))for(let o of this.primitives)o.blended===n&&t.draw(o.kernel,o.geometry.indices.count,o.nodes.length)}destroy(){if(!this.#l){this.#l=!0;for(let t of this.primitives)t.kernel.destroy(),t.geometry.destroy(),t.instances.destroy(),t.colors?.destroy(),t.skin?.destroy(),t.joints?.destroy();for(let t of this.materials)t.destroy();for(let t of this.#c)t.destroy()}}};function de(s){return s[0]*(s[5]*s[10]-s[6]*s[9])-s[4]*(s[1]*s[10]-s[2]*s[9])+s[8]*(s[1]*s[6]-s[2]*s[5])}async function Ie(s,t){let{label:e,data:n,view:o}=t;if(!e)throw new S("usage","model needs a label");let d=t.shade??be;if(!/fn\s+sint3dModelShade\s*\(/.test(d))throw new S("usage",`model "${e}": shade must define "fn sint3dModelShade(surface: Sint3dSurface) -> vec3f". It returns the display-encoded color, for example: return sint3dToDisplay(surface.color);`,e);let a=n.meshes.map(()=>[]),i=n.meshes.map(()=>!1),c=n.skins??[],l=new Set,f=new Map,h=n.roots.map(x=>({node:x,parent:U()}));for(;h.length>0;){let{node:x,parent:$}=h.pop();if(l.has(x))continue;l.add(x);let A=n.nodes[x],g=le($,A.matrix);f.set(x,g),A.mesh>=0&&(a[A.mesh].push(x),de(g)<0&&(i[A.mesh]=!0));for(let j of A.children)h.push({node:j,parent:g})}for(let x of a)x.sort(($,A)=>$-A);let w={color:[1,1,1,1],image:-1,sampler:{filter:"linear",address:["repeat","repeat"],mips:!0},alphaMode:"opaque",alphaCutoff:0,doubleSided:!1},m=[...n.materials,w],u=m.map((x,$)=>{let A=s.buffer({label:`${e} material ${$}`,wgsl:R,struct:"Sint3dMaterial",usage:"uniform"});return A.write(0,{color:x.color,cutoff:x.alphaCutoff}),A}),b=new Map,y=(x,$)=>{let A=`${x}:${$}`,g=b.get(A);return g||(g=x<0?s.texture({label:`${e} white`,width:1,height:1,data:new Uint8Array([255,255,255,255])}):s.texture({label:`${e} image ${x}`,source:n.images[x],mips:$}),b.set(A,g)),g},r=new Map,p=t.anisotropy??4,k=x=>{let $=`${x.filter}:${x.address.join(":")}:${x.mips}`,A=r.get($);return A||(A=s.sampler({label:`${e} sampler ${$}`,filter:x.filter,address:x.address,anisotropy:x.filter==="linear"&&x.mips?p:1}),r.set($,A)),A},v=[],O=[];return n.meshes.forEach((x,$)=>{let A=a[$];A.length!==0&&x.forEach((g,j)=>{if(g.indices.length===0)return;let D=new Map;for(let I of A){let z=g.joints&&g.weights?n.nodes[I].skin??-1:-1,F=D.get(z);F?F.push(I):D.set(z,[I])}let H=g.material>=0&&g.material<n.materials.length?g.material:n.materials.length,G=m[H];for(let[I,z]of D){let F=c[I],B=`${e} mesh ${$}.${j}${F&&D.size>1?` skin ${I}`:""}`,Q=W(s,{label:B,positions:g.positions,normals:g.normals,uvs:g.uvs,indices:g.indices}),re=s.buffer({label:`${B} instances`,wgsl:R,struct:"Sint3dModelInstance",usage:"storage",count:z.length}),C;g.colors&&(C=s.buffer({label:`${B} colors`,wgsl:R,struct:"Sint3dVertexColor",usage:"storage",count:g.colors.length}),C.upload(g.colors));let E,X;if(F){let V=g.positions.length/3;E=s.buffer({label:`${B} skin`,wgsl:_,struct:"Sint3dSkinVertex",usage:"storage",count:V});let se=new ArrayBuffer(V*32),ue=new Float32Array(se),ae=new Uint32Array(se);for(let T=0;T<V;T++)for(let L=0;L<4;L++)ae[T*8+L]=g.joints[T*4+L],ue[T*8+4+L]=g.weights[T*4+L];E.upload(ae),X=s.buffer({label:`${B} joints`,wgsl:_,struct:"Sint3dJoint",usage:"storage",count:z.length*F.joints.length})}let fe=F?de(f.get(F.joints[0])??U())<0:i[$],oe={colors:C!==void 0,mode:G.alphaMode,mirrored:fe,doubleSided:G.doubleSided,joints:F?F.joints.length:0},Y=G.alphaMode==="blend";O.push({min:g.min,max:g.max,skin:F?I:-1}),v.push(s.drawKernel({label:B,code:ye(oe,d),bindings:{...t.bindings,view:o,vertices:Q.vertices,...F?{joints:X,skin:E}:{instances:re},material:u[H],image:y(G.image,G.image>=0&&G.sampler.mips).view,pick:k(G.sampler),...C?{colors:C}:{}},indices:Q.indices,cullMode:G.doubleSided||oe.mirrored?"none":"back",depth:Y?"test":"test-write",...Y?{blend:"premultiplied"}:{},...t.format?{format:t.format}:{},...t.samples?{samples:t.samples}:{}}).then(V=>({label:B,geometry:Q,instances:re,colors:C,material:H,blended:Y,nodes:z,skin:E,joints:X,kernel:V})))}})}),new ne(e,n,await Promise.all(v),u,[...b.values()],O)}export{Z as a,W as b,ge as c,we as d,_ as e,Ae as f,ke as g,R as h,ne as i,Ie as j};
