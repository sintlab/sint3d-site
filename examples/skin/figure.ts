import type { GlbAnimation, GlbChannel, GlbData, GlbPrimitive, PoseClip, Skeleton } from 'sint3d';

type Vec3 = readonly [number, number, number];

export const BONES: readonly { name: string; parent: number; at: Vec3 }[] = [
  { name: 'hips', parent: -1, at: [0, 0.95, 0] },
  { name: 'spine', parent: 0, at: [0, 1.07, 0] },
  { name: 'chest', parent: 1, at: [0, 1.22, 0] },
  { name: 'neck', parent: 2, at: [0, 1.49, 0] },
  { name: 'head', parent: 3, at: [0, 1.57, 0] },
  { name: 'upperArm.L', parent: 2, at: [0.225, 1.43, 0] },
  { name: 'forearm.L', parent: 5, at: [0.245, 1.16, 0] },
  { name: 'hand.L', parent: 6, at: [0.255, 0.9, 0] },
  { name: 'upperArm.R', parent: 2, at: [-0.225, 1.43, 0] },
  { name: 'forearm.R', parent: 8, at: [-0.245, 1.16, 0] },
  { name: 'hand.R', parent: 9, at: [-0.255, 0.9, 0] },
  { name: 'thigh.L', parent: 0, at: [0.09, 0.92, 0] },
  { name: 'shin.L', parent: 11, at: [0.09, 0.5, 0] },
  { name: 'foot.L', parent: 12, at: [0.09, 0.07, 0] },
  { name: 'thigh.R', parent: 0, at: [-0.09, 0.92, 0] },
  { name: 'shin.R', parent: 14, at: [-0.09, 0.5, 0] },
  { name: 'foot.R', parent: 15, at: [-0.09, 0.07, 0] },
];
const [HIPS, SPINE, CHEST, NECK, HEAD, UPPER_ARM, FOREARM, HAND, THIGH, SHIN, FOOT] = [0, 1, 2, 3, 4, 5, 6, 7, 11, 12, 13];

const SKIN = 0xff0000ff;
const TOP = 0xff00ff00;
const BOTTOM = 0xffff0000;
const HAIR = 0xff00ffff;
const SHOE = 0xff000000;

interface Ring {
  at: Vec3;
  u: Vec3;
  v: Vec3;
  bones: readonly (readonly [number, number])[];
  tint: number;
  fine?: boolean;
}

const ring = (x: number, y: number, rx: number, rz: number, bones: Ring['bones'], tint: number, fine = false): Ring => ({ at: [x, y, 0], u: [rx, 0, 0], v: [0, 0, rz], bones, tint, fine });

function tubes(): Ring[][] {
  const torso: Ring[] = [
    ring(0, 0.84, 0.125, 0.09, [[HIPS, 1]], BOTTOM),
    ring(0, 0.95, 0.155, 0.1, [[HIPS, 1]], BOTTOM),
    ring(0, 1.02, 0.15, 0.095, [[HIPS, 0.5], [SPINE, 0.5]], BOTTOM),
    ring(0, 1.02, 0.15, 0.095, [[HIPS, 0.5], [SPINE, 0.5]], TOP),
    ring(0, 1.13, 0.14, 0.09, [[SPINE, 0.6], [CHEST, 0.4]], TOP, true),
    ring(0, 1.3, 0.17, 0.105, [[CHEST, 1]], TOP),
    ring(0, 1.44, 0.18, 0.1, [[CHEST, 1]], TOP),
    ring(0, 1.49, 0.07, 0.065, [[CHEST, 0.5], [NECK, 0.5]], TOP),
    ring(0, 1.49, 0.07, 0.065, [[CHEST, 0.5], [NECK, 0.5]], SKIN),
    ring(0, 1.55, 0.05, 0.052, [[NECK, 1]], SKIN, true),
    ring(0, 1.575, 0.08, 0.085, [[HEAD, 0.8], [NECK, 0.2]], SKIN),
    ring(0, 1.66, 0.1, 0.108, [[HEAD, 1]], SKIN),
    ring(0, 1.73, 0.1, 0.108, [[HEAD, 1]], SKIN),
    ring(0, 1.73, 0.1, 0.108, [[HEAD, 1]], HAIR),
    ring(0, 1.81, 0.065, 0.075, [[HEAD, 1]], HAIR),
  ];
  const result = [torso];
  for (const side of [1, -1]) {
    const bone = (index: number): number => index + (side < 0 ? 3 : 0);
    result.push([
      ring(side * 0.26, 0.8, 0.028, 0.04, [[bone(HAND), 1]], SKIN),
      ring(side * 0.255, 0.9, 0.032, 0.034, [[bone(HAND), 0.5], [bone(FOREARM), 0.5]], SKIN),
      ring(side * 0.255, 0.9, 0.036, 0.038, [[bone(HAND), 0.5], [bone(FOREARM), 0.5]], TOP),
      ring(side * 0.25, 1.03, 0.042, 0.044, [[bone(FOREARM), 1]], TOP, true),
      ring(side * 0.245, 1.16, 0.044, 0.046, [[bone(FOREARM), 0.5], [bone(UPPER_ARM), 0.5]], TOP),
      ring(side * 0.235, 1.29, 0.05, 0.052, [[bone(UPPER_ARM), 1]], TOP, true),
      ring(side * 0.225, 1.41, 0.056, 0.058, [[bone(UPPER_ARM), 1]], TOP),
      ring(side * 0.2, 1.47, 0.035, 0.04, [[bone(UPPER_ARM), 0.6], [CHEST, 0.4]], TOP),
    ]);
    result.push([
      ring(side * 0.09, 0.075, 0.04, 0.042, [[bone(SHIN), 0.5], [bone(FOOT), 0.5]], BOTTOM),
      ring(side * 0.09, 0.29, 0.054, 0.058, [[bone(SHIN), 1]], BOTTOM, true),
      ring(side * 0.09, 0.5, 0.055, 0.058, [[bone(SHIN), 0.5], [bone(THIGH), 0.5]], BOTTOM),
      ring(side * 0.09, 0.72, 0.074, 0.078, [[bone(THIGH), 1]], BOTTOM, true),
      ring(side * 0.085, 0.9, 0.08, 0.088, [[bone(THIGH), 0.7], [HIPS, 0.3]], BOTTOM),
    ]);
    const foot = (z: number, ry: number, rx: number): Ring => ({ at: [side * 0.09, 0.005 + ry, z], u: [0, ry, 0], v: [rx, 0, 0], bones: [[bone(FOOT), 1]], tint: SHOE });
    result.push([foot(-0.07, 0.04, 0.042), foot(0.04, 0.042, 0.046), foot(0.17, 0.022, 0.04)]);
  }
  return result;
}

function column(): Ring[][] {
  return [[
    ring(0, 0, 0.17, 0.13, [[HIPS, 1]], SHOE),
    ring(0, 0.07, 0.17, 0.13, [[HIPS, 1]], SHOE),
    ring(0, 0.07, 0.17, 0.13, [[HIPS, 1]], BOTTOM),
    ring(0, 0.98, 0.21, 0.13, [[HIPS, 1]], BOTTOM),
    ring(0, 0.98, 0.25, 0.14, [[SPINE, 1]], TOP),
    ring(0, 1.47, 0.27, 0.14, [[CHEST, 1]], TOP),
    ring(0, 1.5, 0.11, 0.11, [[HEAD, 1]], SKIN),
    ring(0, 1.73, 0.12, 0.12, [[HEAD, 1]], SKIN),
    ring(0, 1.73, 0.12, 0.12, [[HEAD, 1]], HAIR),
    ring(0, 1.82, 0.08, 0.08, [[HEAD, 1]], HAIR),
  ]];
}

export function figureMesh(detail: 0 | 1 | 2 | 3): GlbPrimitive {
  const sides = [8, 6, 4, 3][detail]!;
  const positions: number[] = [];
  const colors: number[] = [];
  const joints: number[] = [];
  const weights: number[] = [];
  const indices: number[] = [];
  const push = (at: Vec3, source: Ring): number => {
    positions.push(...at);
    colors.push(source.tint);
    for (let k = 0; k < 4; k++) {
      joints.push(source.bones[k]?.[0] ?? 0);
      weights.push(source.bones[k]?.[1] ?? 0);
    }
    return positions.length / 3 - 1;
  };
  for (const tube of detail === 3 ? column() : tubes()) {
    const rings = tube.filter((candidate) => detail < 2 || !candidate.fine);
    const starts = rings.map((source) => {
      const first = positions.length / 3;
      for (let k = 0; k < sides; k++) {
        const angle = ((k + (sides === 4 ? 0.5 : 0)) / sides) * Math.PI * 2;
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        push([source.at[0] + source.u[0] * c + source.v[0] * s, source.at[1] + source.u[1] * c + source.v[1] * s, source.at[2] + source.u[2] * c + source.v[2] * s], source);
      }
      return first;
    });
    for (let r = 0; r + 1 < rings.length; r++) {
      for (let k = 0; k < sides; k++) {
        const [a, b] = [starts[r]! + k, starts[r]! + ((k + 1) % sides)];
        const [c, d] = [starts[r + 1]! + k, starts[r + 1]! + ((k + 1) % sides)];
        indices.push(a, c, b, b, c, d);
      }
    }
    const low = push(rings[0]!.at, rings[0]!);
    const high = push(rings[rings.length - 1]!.at, rings[rings.length - 1]!);
    for (let k = 0; k < sides; k++) {
      indices.push(low, starts[0]! + k, starts[0]! + ((k + 1) % sides));
      indices.push(high, starts[rings.length - 1]! + ((k + 1) % sides), starts[rings.length - 1]! + k);
    }
  }
  const count = positions.length / 3;
  const normals = new Float32Array(count * 3);
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i]! * 3, indices[i + 1]! * 3, indices[i + 2]! * 3];
    const u = [positions[b]! - positions[a]!, positions[b + 1]! - positions[a + 1]!, positions[b + 2]! - positions[a + 2]!];
    const v = [positions[c]! - positions[a]!, positions[c + 1]! - positions[a + 1]!, positions[c + 2]! - positions[a + 2]!];
    const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    for (const at of [a, b, c]) for (let axis = 0; axis < 3; axis++) normals[at + axis] = normals[at + axis]! + n[axis]!;
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i]!, normals[i + 1]!, normals[i + 2]!) || 1;
    for (let axis = 0; axis < 3; axis++) normals[i + axis] = normals[i + axis]! / length;
  }
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  positions.forEach((value, i) => {
    min[i % 3] = Math.min(min[i % 3]!, value);
    max[i % 3] = Math.max(max[i % 3]!, value);
  });
  return { positions: new Float32Array(positions), normals, uvs: new Float32Array(count * 2), colors: new Uint32Array(colors), joints: new Uint32Array(joints), weights: new Float32Array(weights), indices: new Uint32Array(indices), material: -1, min, max };
}

function turn(x: number, y: number, z: number): [number, number, number, number] {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(x / 2), Math.sin(x / 2), Math.cos(y / 2), Math.sin(y / 2), Math.cos(z / 2), Math.sin(z / 2)];
  return [sx * cy * cz - cx * sy * sz, cx * sy * cz + sx * cy * sz, cx * cy * sz - sx * sy * cz, cx * cy * cz + sx * sy * sz];
}

type Motion = (a: number) => { lift: number; turns: Record<number, Vec3> };

const bend = (value: number): number => Math.max(value, 0) ** 2;
const MOTIONS: readonly { name: string; duration: number; motion: Motion }[] = [
  {
    name: 'idle',
    duration: 3,
    motion: (a) => ({
      lift: 0.004 * Math.sin(a),
      turns: {
        [SPINE]: [0.015 * Math.sin(a), 0, 0],
        [CHEST]: [0.02 * Math.sin(a), 0, 0],
        [HEAD]: [0.03 * Math.sin(a + 1), 0.18 * Math.sin(a), 0],
        [UPPER_ARM]: [0.03 * Math.sin(a), 0, 0.07 + 0.015 * Math.sin(a)],
        [UPPER_ARM + 3]: [0.03 * Math.sin(a + 0.5), 0, -0.07 - 0.015 * Math.sin(a)],
        [FOREARM]: [-0.12, 0, 0],
        [FOREARM + 3]: [-0.12, 0, 0],
      },
    }),
  },
  {
    name: 'walk',
    duration: 1,
    motion: (a) => ({
      lift: 0.018 * Math.cos(2 * a) - 0.012,
      turns: {
        [HIPS]: [0.03, 0.09 * Math.sin(a), 0.03 * Math.cos(a)],
        [SPINE]: [0.02, -0.1 * Math.sin(a), -0.03 * Math.cos(a)],
        [CHEST]: [0.02, -0.08 * Math.sin(a), 0],
        [HEAD]: [-0.04, 0.08 * Math.sin(a), 0],
        [THIGH]: [-0.5 * Math.sin(a) - 0.08, 0, 0],
        [THIGH + 3]: [0.5 * Math.sin(a) - 0.08, 0, 0],
        [SHIN]: [0.12 + 0.95 * bend(Math.cos(a)), 0, 0],
        [SHIN + 3]: [0.12 + 0.95 * bend(-Math.cos(a)), 0, 0],
        [FOOT]: [-0.25 * Math.sin(a + 0.6), 0, 0],
        [FOOT + 3]: [0.25 * Math.sin(a + 0.6), 0, 0],
        [UPPER_ARM]: [0.5 * Math.sin(a), 0, 0.06],
        [UPPER_ARM + 3]: [-0.5 * Math.sin(a), 0, -0.06],
        [FOREARM]: [-0.3 + 0.2 * Math.sin(a), 0, 0],
        [FOREARM + 3]: [-0.3 - 0.2 * Math.sin(a), 0, 0],
      },
    }),
  },
  {
    name: 'run',
    duration: 0.62,
    motion: (a) => ({
      lift: 0.045 * Math.cos(2 * a) - 0.03,
      turns: {
        [HIPS]: [0.16, 0.14 * Math.sin(a), 0.04 * Math.cos(a)],
        [SPINE]: [0.08, -0.16 * Math.sin(a), -0.04 * Math.cos(a)],
        [CHEST]: [0.06, -0.14 * Math.sin(a), 0],
        [HEAD]: [-0.22, 0.12 * Math.sin(a), 0],
        [THIGH]: [-0.85 * Math.sin(a) - 0.3, 0, 0],
        [THIGH + 3]: [0.85 * Math.sin(a) - 0.3, 0, 0],
        [SHIN]: [0.35 + 1.5 * bend(Math.cos(a)), 0, 0],
        [SHIN + 3]: [0.35 + 1.5 * bend(-Math.cos(a)), 0, 0],
        [FOOT]: [-0.35 * Math.sin(a + 0.6), 0, 0],
        [FOOT + 3]: [0.35 * Math.sin(a + 0.6), 0, 0],
        [UPPER_ARM]: [0.95 * Math.sin(a), 0, 0.1],
        [UPPER_ARM + 3]: [-0.95 * Math.sin(a), 0, -0.1],
        [FOREARM]: [-1.35 + 0.25 * Math.sin(a), 0, 0],
        [FOREARM + 3]: [-1.35 - 0.25 * Math.sin(a), 0, 0],
      },
    }),
  },
  {
    name: 'cheer',
    duration: 0.8,
    motion: (a) => {
      const up = Math.abs(Math.sin(a));
      return {
        lift: 0.14 * up - 0.06,
        turns: {
          [SPINE]: [-0.05 * up, 0, 0.05 * Math.sin(a)],
          [HEAD]: [-0.25 * up, 0, 0],
          [THIGH]: [-0.45 * (1 - up), 0, 0.04],
          [THIGH + 3]: [-0.45 * (1 - up), 0, -0.04],
          [SHIN]: [0.9 * (1 - up), 0, 0],
          [SHIN + 3]: [0.9 * (1 - up), 0, 0],
          [UPPER_ARM]: [0, 0, 2.5 + 0.3 * Math.sin(2 * a)],
          [UPPER_ARM + 3]: [0, 0, -2.5 - 0.3 * Math.sin(2 * a)],
          [FOREARM]: [0, 0, 0.35 * up],
          [FOREARM + 3]: [0, 0, -0.35 * up],
        },
      };
    },
  },
];

function animations(): GlbAnimation[] {
  return MOTIONS.map(({ name, duration, motion }) => {
    const keys = Math.round(duration * 30) + 1;
    const times = Float32Array.from({ length: keys }, (_unused, k) => (k / (keys - 1)) * duration);
    const rotations = BONES.map(() => new Float32Array(keys * 4));
    const lift = new Float32Array(keys * 3);
    for (let k = 0; k < keys; k++) {
      const pose = motion((k / (keys - 1)) * Math.PI * 2);
      lift.set([BONES[HIPS]!.at[0], BONES[HIPS]!.at[1] + pose.lift, BONES[HIPS]!.at[2]], k * 3);
      BONES.forEach((_unused, bone) => rotations[bone]!.set(turn(...(pose.turns[bone] ?? [0, 0, 0])), k * 4));
    }
    const channels: GlbChannel[] = rotations.map((values, node) => ({ node, path: 'rotation', interpolation: 'linear', times, values }));
    channels.push({ node: HIPS, path: 'translation', interpolation: 'linear', times, values: lift });
    return { name, duration, channels };
  });
}

export function figureSkeleton(): { skeleton: Skeleton; clips: PoseClip[] } {
  const rest = new Float32Array(BONES.length * 10);
  BONES.forEach((bone, index) => {
    const from = bone.parent < 0 ? [0, 0, 0] : BONES[bone.parent]!.at;
    rest.set([bone.at[0] - from[0]!, bone.at[1] - from[1]!, bone.at[2] - from[2]!, 0, 0, 0, 1, 1, 1, 1], index * 10);
  });
  const clips = MOTIONS.map(({ name, duration, motion }): PoseClip => ({
    name,
    duration,
    pose(time, pose) {
      const now = motion((time / duration) * Math.PI * 2);
      pose[HIPS * 10 + 1] = BONES[HIPS]!.at[1] + now.lift;
      for (const [bone, angles] of Object.entries(now.turns)) pose.set(turn(...angles), Number(bone) * 10 + 3);
    },
  }));
  return { skeleton: { parents: BONES.map((bone) => bone.parent), rest }, clips };
}

export function figure(detail: 0 | 1 | 2 = 0): GlbData {
  const nodes: GlbData['nodes'] = BONES.map((bone, index) => {
    const from = bone.parent < 0 ? [0, 0, 0] : BONES[bone.parent]!.at;
    const translation: [number, number, number] = [bone.at[0] - from[0]!, bone.at[1] - from[1]!, bone.at[2] - from[2]!];
    const children = BONES.flatMap((candidate, child) => (candidate.parent === index ? [child] : []));
    return { name: bone.name, parent: bone.parent, children, matrix: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...translation, 1]), mesh: -1, skin: -1, translation, rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
  });
  nodes.push({ name: 'body', parent: -1, children: [], matrix: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), mesh: 0, skin: 0 });
  const inverseBind = new Float32Array(BONES.length * 16);
  BONES.forEach((bone, index) => inverseBind.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -bone.at[0], -bone.at[1], -bone.at[2], 1], index * 16));
  return {
    nodes,
    roots: [HIPS, BONES.length],
    meshes: [[figureMesh(detail)]],
    materials: [],
    images: [],
    skins: [{ name: 'figure', joints: BONES.map((_unused, index) => index), inverseBind }],
    animations: animations(),
    warnings: [],
  };
}

export const figureColorWgsl = /* wgsl */ `
fn figureHash(value: u32) -> u32 {
  var state = value * 747796405u + 2891336453u;
  state = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (state >> 22u) ^ state;
}
fn figureColor(mark: vec3f, seed: u32) -> vec3f {
  const SKINS = array<vec3f, 6>(vec3f(0.92, 0.72, 0.58), vec3f(0.82, 0.6, 0.45), vec3f(0.68, 0.45, 0.31), vec3f(0.5, 0.31, 0.2), vec3f(0.33, 0.2, 0.13), vec3f(0.95, 0.8, 0.68));
  const TOPS = array<vec3f, 8>(vec3f(0.78, 0.16, 0.14), vec3f(0.12, 0.3, 0.62), vec3f(0.9, 0.88, 0.82), vec3f(0.1, 0.42, 0.3), vec3f(0.92, 0.66, 0.12), vec3f(0.16, 0.16, 0.18), vec3f(0.5, 0.26, 0.56), vec3f(0.3, 0.56, 0.72));
  const BOTTOMS = array<vec3f, 5>(vec3f(0.1, 0.14, 0.26), vec3f(0.2, 0.2, 0.22), vec3f(0.5, 0.42, 0.3), vec3f(0.24, 0.3, 0.42), vec3f(0.34, 0.22, 0.16));
  const HAIRS = array<vec3f, 4>(vec3f(0.07, 0.05, 0.04), vec3f(0.26, 0.15, 0.07), vec3f(0.62, 0.46, 0.2), vec3f(0.4, 0.4, 0.42));
  let pick = figureHash(seed);
  let hair = min(mark.r, mark.g);
  let shoe = 1.0 - max(max(mark.r, mark.g), mark.b);
  let display = SKINS[pick % 6u] * (mark.r - hair) + TOPS[(pick >> 4u) % 8u] * (mark.g - hair) + BOTTOMS[(pick >> 8u) % 5u] * mark.b
    + HAIRS[(pick >> 12u) % 4u] * hair + vec3f(0.08, 0.075, 0.07) * shoe;
  return pow(display, vec3f(2.2));
}
`;

export const mannequinWgsl = /* wgsl */ `${figureColorWgsl}
fn mannequin(mark: vec3f, seed: u32) -> vec3f {
  let pick = figureHash(seed);
  let hair = min(mark.r, mark.g);
  let shoe = 1.0 - max(max(mark.r, mark.g), mark.b);
  const TOPS = array<vec3f, 8>(vec3f(0.95, 0.95, 0.95), vec3f(0.66, 0.66, 0.68), vec3f(0.77, 0.26, 0.04), vec3f(0.36, 0.37, 0.39), vec3f(0.37, 0.42, 0.48), vec3f(0.17, 0.17, 0.18), vec3f(0.95, 0.95, 0.95), vec3f(0.09, 0.09, 0.1));
  const BOTTOMS = array<vec3f, 3>(vec3f(0.2, 0.2, 0.21), vec3f(0.1, 0.1, 0.11), vec3f(0.3, 0.33, 0.38));
  let body = vec3f(0.93, 0.93, 0.92) * (0.74 + 0.05 * f32(pick % 5u));
  let top = TOPS[(pick >> 4u) % 8u];
  let bottom = BOTTOMS[(pick >> 8u) % 3u];
  let display = body * (mark.r - hair) + top * (mark.g - hair) + bottom * mark.b + vec3f(0.12) * hair + vec3f(0.08) * shoe;
  return pow(display, vec3f(2.2));
}
`;
