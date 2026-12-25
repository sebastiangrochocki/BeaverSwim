// Free-swim woodland: the same spruces the view draws, plus fallen branches.
// The river run never reads this. Free swim uses it for walking, carrying, and the corner map.
import { beach, centre, ground, halfWidth, noise2, rng } from './river.ts';

/** How far past the waterline a free-swim beaver may walk, inside the drawn terrain. */
export const FOREST_REACH = 58;

export interface TreeSpot {
  x: number; y: number; z: number;
  rotX: number; rotY: number; rotZ: number;
  sx: number; sy: number; sz: number;
  kind: number; hue: number; sat: number; lit: number;
  /** Trunk radius in metres. Foliage stays soft; only the trunk stops the beaver. */
  trunk: number;
}

export interface Branch {
  x: number; z: number; yaw: number;
  len: number; r: number;
  vx: number; vz: number; w: number;
  y?: number; vy?: number; pitch?: number; spin?: number;
  anchored?: boolean; stack?: number;
  afloat: boolean;
}

export interface Carry { len: number; r: number; drag?: boolean; yaw?: number }

/** Rise over run, sampled wide enough that pebbles do not count as cliffs. */
export function grade(x: number, z: number, span = 1.2) {
  const gx = ground(x + span, z) - ground(x - span, z), gz = ground(x, z + span) - ground(x, z - span);
  return Math.hypot(gx, gz) / (2 * span);
}

/**
 * One tree attempt. Call this from the environment scatter, in the same place as before,
 * so reeds and grass keep their random sequence. Returns null when the spot is rejected.
 */
export function tryTree(R: () => number, s0: number): TreeSpot | null {
  const s = s0 + R() * 40, side = R() < .5 ? -1 : 1, e = 1.6 + Math.pow(R(), 1.35) * 52, t = side * (halfWidth(s) + e), b = beach(s, side);
  if (e < 5 && (b > .2 || R() < .35)) return null;
  if (noise2(s * .09 + side * 40, e * .12) < .30) return null;
  const x = centre(s) + t, h = (e < 7 ? 5 + R() * 11 : 10 + R() * 13) * (R() < .15 ? .45 : 1), kind = Math.floor(R() * 3);
  const rotX = (R() - .5) * .05, rotY = R() * 6.28, rotZ = (R() - .5) * .05;
  const sx = h * (.85 + R() * .3), sy = h, sz = h * (.85 + R() * .3);
  return {
    x, y: ground(x, -s) - .1, z: -s, rotX, rotY, rotZ, sx, sy, sz, kind,
    hue: .21 + R() * .07, sat: .25 + R() * .2, lit: .62 + R() * .25,
    trunk: Math.max(sx, sz) * .02,
  };
}

const CELL = 14;
export function binTrees(trees: TreeSpot[]) {
  const bins = new Map<number, TreeSpot[]>();
  for (const t of trees) {
    const k = (Math.floor(t.x / CELL) + 512) * 4096 + Math.floor(t.z / CELL) + 2048;
    const list = bins.get(k); if (list) list.push(t); else bins.set(k, [t]);
  }
  return bins;
}

/** Trunks in the nine cells around a point. */
export function trunksNear(bins: Map<number, TreeSpot[]>, x: number, z: number) {
  const ix = Math.floor(x / CELL), iz = Math.floor(z / CELL), out: TreeSpot[] = [];
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const list = bins.get((ix + i + 512) * 4096 + (iz + j) + 2048); if (list) out.push(...list);
  }
  return out;
}

/** Fallen branches on the forest floor. Same seed every time, so a restart lays them back down. */
export function scatterBranches(): Branch[] {
  const R = rng(501), out: Branch[] = [];
  for (let i = 0; i < 160 && out.length < 36; i++) {
    const s = -6 + R() * 500, side = R() < .5 ? -1 : 1, e = 5 + R() * 48;
    const x = centre(s) + side * (halfWidth(s) + e), z = -s, h = ground(x, z);
    if (h < .4 || h > 5 || grade(x, z) > .62) continue;
    out.push({ x, z, yaw: R() * 6.28, len: .72 + R() * .9, r: .038 + R() * .028, vx: 0, vz: 0, w: 0, afloat: false });
  }
  // Driftwood windrows just above the high-water line, including the first bend.
  for (const [s, side] of [[4, 1], [15, -1], [94, 1], [162, -1], [236, -1], [320, 1], [395, -1], [467, 1]]) {
    for (let i = 0; i < 5; i++) {
      const t = s + i * 1.2, x = centre(t) + side * (halfWidth(t) + .62 + R() * .5);
      out.push({ x, z: -t, yaw: Math.PI / 2 + R() - .5, len: i === 3 ? 1.85 : .8 + .45 * R(),
        r: i === 3 ? .058 : .038, vx: 0, vz: 0, w: 0, afloat: false });
    }
  }
  return out;
}
