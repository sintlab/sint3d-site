/* sint3d · © 2026 SintLab */
import{b}from"./Z4SOSOOW.js";var C=`
struct Sint3dSortKey { key: u32 }
struct Sint3dSortIndex { index: u32 }

struct Sint3dSortTotal { count: u32, groups: u32, groupsY: u32, groupsZ: u32, blocks: u32, blocksY: u32, blocksZ: u32 }
`,k=4294967295,K="struct Sint3dSortCount { n: atomic<u32> }",T=`
${K}
var<workgroup> sint3dSortDigits: array<atomic<u32>, 16>;

fn sint3dSortCount(key: u32) {
if (key != ${k}u) { atomicAdd(&sint3dSortDigits[key & 15u], 1u); }
}


fn sint3dSortCounted(id: u32) {
let digit = id & 255u;
if (digit < 16u) { atomicStore(&counts[(id >> 8u) * 16u + digit].n, atomicLoad(&sint3dSortDigits[digit])); }
}
`,B=4095*4096,v=`
${C}
struct Sint3dSortPair { key: u32, index: u32 }
struct Sint3dSortSlot { at: u32 }
${K}
`,z=`
${C}
${T}
@group(0) @binding(0) var<storage, read> keys: array<Sint3dSortKey>;
@group(0) @binding(1) var<storage, read_write> counts: array<Sint3dSortCount>;


@compute @workgroup_size(256)
fn count(@builtin(global_invocation_id) id: vec3u) {
var key = ${k}u;
if (id.x < arrayLength(&keys)) { key = keys[id.x].key; }
sint3dSortCount(key);
workgroupBarrier();
sint3dSortCounted(id.x);
}
`,S=`
${v}
@group(0) @binding(0) var<storage, read_write> table: array<Sint3dSortCount>;
@group(0) @binding(1) var<storage, read_write> next: array<Sint3dSortCount>;
@group(0) @binding(2) var<storage, read_write> bases: array<Sint3dSortSlot>;
@group(0) @binding(3) var<storage, read_write> total: Sint3dSortTotal;
var<workgroup> cells: array<u32, 256>;
var<workgroup> digits: array<atomic<u32>, 16>;



@compute @workgroup_size(256)
fn reduce(@builtin(global_invocation_id) id: vec3u) {
let thread = id.x & 255u;
let n = atomicLoad(&table[id.x].n);
cells[thread] = n;
atomicStore(&next[id.x].n, 0u);
workgroupBarrier();
var sum = 0u;
for (var t = thread & 15u; t < thread; t += 16u) { sum += cells[t]; }
atomicStore(&table[id.x].n, sum);
if (thread >= 240u) { bases[(id.x >> 8u) * 16u + (thread & 15u)].at = sum + n; }
}



fn starts(thread: u32, groups: u32) -> u32 {
let span = (groups + 15u) / 16u;
let digit = thread & 15u;
let first = min((thread >> 4u) * span, groups);
let last = min(first + span, groups);
var sum = 0u;
for (var g = first; g < last; g++) { sum += bases[g * 16u + digit].at; }
cells[thread] = sum;
atomicAdd(&digits[digit], sum);
workgroupBarrier();
var at = 0u;
for (var d = 0u; d < digit; d++) { at += atomicLoad(&digits[d]); }
for (var t = digit; t < thread; t += 16u) { at += cells[t]; }
for (var g = first; g < last; g++) {
let n = bases[g * 16u + digit].at;
bases[g * 16u + digit].at = at;
at += n;
}
var all = 0u;
for (var d = 0u; d < 16u; d++) { all += atomicLoad(&digits[d]); }
return all;
}


@compute @workgroup_size(256)
fn prefixAll(@builtin(local_invocation_index) thread: u32) {
let count = starts(thread, arrayLength(&bases) / 16u);
if (thread == 0u) { total = Sint3dSortTotal(count, (count + 4095u) / 4096u, 1u, 1u, (count + 255u) / 256u, 1u, 1u); }
}


@compute @workgroup_size(256)
fn prefix(@builtin(local_invocation_index) thread: u32) {
starts(thread, total.groups);
}
`,W=(e,i)=>`
${v}
@group(0) @binding(0) var<storage, read> keys: array<Sint3dSortKey>;
@group(0) @binding(1) var<storage, read> pairsIn: array<Sint3dSortPair>;
@group(0) @binding(2) var<storage, read_write> table: array<Sint3dSortCount>;
@group(0) @binding(3) var<storage, read_write> next: array<Sint3dSortCount>;
@group(0) @binding(4) var<storage, read> bases: array<Sint3dSortSlot>;
@group(0) @binding(5) var<storage, read_write> pairsOut: array<Sint3dSortPair>;
@group(0) @binding(6) var<storage, read_write> order: array<Sint3dSortIndex>;
@group(0) @binding(7) var<storage, read> total: Sint3dSortTotal;
var<workgroup> masks: array<atomic<u32>, 128>;

@compute @workgroup_size(256)
fn scatter(@builtin(global_invocation_id) id: vec3u) {
let i = id.x;
var inside = i < ${e===0?"arrayLength(&keys)":"total.count"};
let thread = i & 255u;
let word = thread >> 5u;
let bit = 1u << (thread & 31u);
var key = 0u;
var index = i;
if (inside) {
${e===0?`key = keys[i].key; inside = key != ${k}u;`:"let pair = pairsIn[i]; key = pair.key; index = pair.index;"}
}
if (inside) { atomicOr(&masks[((key >> ${e*4}u) & 15u) * 8u + word], bit); }
workgroupBarrier();
if (inside) {
let digit = (key >> ${e*4}u) & 15u;
var at = bases[(i >> 12u) * 16u + digit].at + atomicLoad(&table[(i >> 8u) * 16u + digit].n);
for (var w = 0u; w < word; w++) { at += countOneBits(atomicLoad(&masks[digit * 8u + w])); }
at += countOneBits(atomicLoad(&masks[digit * 8u + word]) & (bit - 1u));
${e===i-1?"order[at].index = index;":`pairsOut[at] = Sint3dSortPair(key, index);
    atomicAdd(&next[(at >> 8u) * 16u + ((key >> ${e*4+4}u) & 15u)].n, 1u);`}
}
}
`,y=class{keys;order;total;counts;blocks;#t;#r;constructor(i,t,r,a,c,g,n){this.counts=a,this.blocks=c,this.keys=i,this.order=t,this.total=r,this.#t=g,this.#r=n}destroy(){for(let[i]of this.#t)i.destroy();for(let i of this.#r)i.destroy()}run(i,t=!1){for(let r=t?1:0;r<this.#t.length;r++)i.compute(this.#t[r][0],this.#t[r][1])}};async function M(e,i){let{label:t,count:r}=i,a=i.bits??32;if(!t)throw new b("usage","sort needs a label");if(!Number.isInteger(r)||r<1||r>B)throw new b("usage",`sort "${t}": count must be an integer from 1 to ${B}, got ${r}`,t);if(!Number.isInteger(a)||a<4||a>32||a%4!==0)throw new b("usage",`sort "${t}": bits must be a multiple of 4 from 4 to 32, got ${String(a)}`,t);let c=a/4,g=Math.ceil(r/256),n=Math.ceil(g/16),w=[],u=(o,f,P,A=!1)=>{let _=e.buffer({label:`${t} ${o}`,wgsl:v,struct:f,usage:"storage",count:P,indirect:A});return w.push(_),_},p=u("keys","Sint3dSortKey",r),x=u("order","Sint3dSortIndex",r),h=[u("pairs a","Sint3dSortPair",r),u("pairs b","Sint3dSortPair",r)],s=[u("table a","Sint3dSortCount",n*256),u("table b","Sint3dSortCount",n*256)],l=u("bases","Sint3dSortSlot",n*16),d=u("total","Sint3dSortTotal",1,!0),I=await e.computeKernel({label:`${t} count`,code:z,bindings:{keys:p,counts:s[0]}}),L=await e.computeKernel({label:`${t} prefix all`,code:S,entry:"prefixAll",bindings:{bases:l,total:d}}),O=await e.computeKernel({label:`${t} prefix`,code:S,entry:"prefix",bindings:{bases:l,total:d}}),$=[await e.computeKernel({label:`${t} reduce a`,code:S,entry:"reduce",bindings:{table:s[0],next:s[1],bases:l}}),await e.computeKernel({label:`${t} reduce b`,code:S,entry:"reduce",bindings:{table:s[1],next:s[0],bases:l}})],m=[[I,n*16]];for(let o=0;o<c;o++){let f=await e.computeKernel({label:`${t} scatter ${o}`,code:W(o,c),bindings:{...o===0?{keys:p}:{pairsIn:h[(o-1)%2]},...o===c-1?{order:x}:{pairsOut:h[o%2],next:s[(o+1)%2]},...o===0?{}:{total:d},table:s[o%2],bases:l}});o===0?m.push([$[0],n],[L,1],[f,g]):m.push([$[o%2],{buffer:d,offset:4}],[O,1],[f,{buffer:d,offset:16}])}return new y(p,x,d,s[0],n*16,m,w)}export{C as a,k as b,T as c,y as d,M as e};
