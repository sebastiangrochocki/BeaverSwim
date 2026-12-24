// The single source of truth for the river: shape, depth, current, ground. No Three.js here.
// World axes: +X right, +Y up, the river runs towards -Z. s = distance downstream = -z.
export const LENGTH = 360;

type Keys = [number, number][];
const HALF_WIDTH: Keys = [[-40, 7.5], [60, 7.5], [100, 5.6], [130, 4.8], [165, 3.9], [200, 4.6], [226, 8.6], [250, 7.4], [285, 5.8], [320, 6.6], [360, 9], [520, 11]];
const DEPTH: Keys = [[-40, 1.6], [70, 1.5], [110, 1.2], [165, 1.5], [226, 1.8], [285, 1.05], [330, 1.5], [360, 1.9], [520, 2]];

export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function sample(k: Keys, s: number) {
  if (s <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (s <= k[i][0]) return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * smooth(k[i - 1][0], k[i][0], s);
  return k[k.length - 1][1];
}
export function noise2(x: number, y: number) {
  const h = (i: number, j: number) => { const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return n - Math.floor(n); };
  const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
}
export const fbm2 = (x: number, y: number) => noise2(x, y) * .53 + noise2(x * 2.1 + 7, y * 2.1) * .27 + noise2(x * 4.3, y * 4.3 + 3) * .2;

export const centre = (s: number) => 5 * Math.sin((s - 25) / 38) * smooth(25, 95, s) + 2.6 * Math.sin(s / 21 + 1) * smooth(60, 140, s);
export const slope = (s: number) => (centre(s + .5) - centre(s - .5));
export const halfWidth = (s: number) => sample(HALF_WIDTH, s);
export const maxDepth = (s: number) => sample(DEPTH, s);
/** 0..1: how much of a gentle gravel beach there is (right bank, near 95 m, and left bank, near 236 m). */
export const beach = (s: number, t: number) => t > 0 ? smooth(84, 94, s) * (1 - smooth(112, 124, s)) : smooth(226, 234, s) * (1 - smooth(246, 256, s));

/** Ground height at world x,z. Negative means under water. */
export function ground(x: number, z: number) {
  const s = -z, t = x - centre(s), hw = halfWidth(s), d = maxDepth(s), b = beach(s, t), wob = (noise2(s * .35, t > 0 ? 9 : 2) - .5) * .9;
  const e = Math.abs(t) - hw - wob;
  const bumps = (fbm2(x * .9, z * .9) - .5);
  if (e < 0) { const u = clamp(1 + e / hw, 0, 1); return -d * (1 - Math.pow(u, 3 - 1.5 * b)) + bumps * .22 * smooth(0, .8, -e); }
  const steep = .55 * (1 - Math.exp(-e * 1.5)) + .16 * Math.min(e, 7), gentle = .085 * e + .012 * e * e;
  const near = steep + (Math.min(gentle, steep) - steep) * b;
  return near + smooth(6, 45, e) * (3.2 * fbm2(x * .045, z * .045) + 1.2) + bumps * .35 * smooth(0, 2, e);
}

export interface Flow { x: number; z: number; speed: number }
/** Current follows from the cross-section: narrow or shallow water runs faster on its own. */
export function current(x: number, z: number, rocks: Obstacle[] = []): Flow {
  const s = -z, t = x - centre(s), hw = halfWidth(s), u = Math.abs(t) / hw;
  if (u >= 1) return { x: 0, z: 0, speed: 0 };
  let v = clamp(4.4 / (hw * maxDepth(s)), .2, 1.1) * Math.pow(1 - u * u, .6);
  const bend = (slope(s + 3) - slope(s - 3)) * .8; v *= 1 - clamp(bend * t, -.3, .3);
  for (const r of rocks) { // slack water behind a rock
    const dz = r.z - z, dx = x - r.x; if (dz > 0 && dz < r.r * 5 && Math.abs(dx) < r.r) v *= .35 + .65 * (dz / (r.r * 5));
  }
  const k = slope(s), n = Math.hypot(k, 1); return { x: v * k / n, z: -v / n, speed: v };
}

export interface Obstacle { x: number; z: number; r: number; h: number; kind: number; rot: number }
export interface Log { x: number; z: number; yaw: number; vx: number; vz: number; w: number; len: number; r: number; kind: number }
export interface Trunk { x: number; z: number; dx: number; dz: number; len: number; r: number }

export function rng(seed: number) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Same seed, same river. Rocks are only kept if a 1.6 m wide route survives. */
export function layout(seed: number) {
  const R = rng(seed), rocks: Obstacle[] = [], logs: Log[] = [], trunks: Trunk[] = [];
  const at = (s: number, t: number) => ({ x: centre(s) + t, z: -s });
  // set pieces: [distance, side offset in half-widths, radius]
  const hero: [number, number, number][] = [[46, .62, .8], [72, -.45, .85], [77, -.72, .6], [98, .2, .55], [122, -.55, .8], [148, .55, .7], [196, -.35, .75], [262, .3, .9], [272, -.5, 1], [281, .62, .7], [290, -.05, .85], [303, .5, 1], [312, -.5, .7]];
  const put = (s: number, u: number, r: number) => { const p = at(s, u * halfWidth(s)); rocks.push({ ...p, r, h: .25 + R() * .35, kind: Math.floor(R() * 4), rot: R() * 6.28 }); };
  hero.forEach(([s, u, r]) => put(s, u, r));
  for (const [s, side, len] of [[116, -1, 4.6], [172, -1, 4.5], [209, 1, 3.8], [310, -1, 4.2], [334, 1, 6.0]]) { const p = at(s, side * (halfWidth(s) + .3)); trunks.push({ ...p, dx: -side * .93, dz: -.36, len, r: .24 }); }
  for (let i = 0; i < 78; i++) {
    const s = 34 + R() * 316, r = .22 + R() * .45, u = (R() < .5 ? -1 : 1) * (.18 + R() * .76);
    if (s > 222 && s < 246) continue;
    put(s, u, r); if (!routeOpen(rocks, trunks)) rocks.pop();
  }
  for (const s of [38, 54, 66, 88, 102, 128, 140, 156, 186, 214, 230, 244, 256, 268, 284, 296, 318, 342]) {
    const p = at(s + R() * 5, (R() - .5) * halfWidth(s)); logs.push({ ...p, yaw: R() * 3.14, vx: 0, vz: 0, w: (R() - .5) * .1, len: 1.5 + R() * 1.1, r: .15 + R() * .05, kind: Math.floor(R() * 2) });
  }
  return { rocks, logs, trunks };
}

/** Flood fill down the river with the obstacles grown by half the route width. */
const COLS = 60, STEP = .4, ROWS = new Map<number, { c: number; lim: number }>();
export function routeOpen(rocks: Obstacle[], trunks: Trunk[] = [], width = 1.6) {
  let open = new Uint8Array(COLS).fill(1), next = new Uint8Array(COLS);
  for (let n = 0, s = 30; s < LENGTH; s = 30 + ++n * STEP) {
    let row = ROWS.get(n); if (!row) ROWS.set(n, row = { c: centre(s), lim: halfWidth(s) - .3 }); let any = 0;
    for (let i = 0; i < COLS; i++) { const t = (i - COLS / 2 + .5) * STEP; next[i] = Math.abs(t) <= row.lim - width / 2 && (open[i] || (i && open[i - 1]) || open[i + 1]) ? 1 : 0; }
    for (const r of rocks) { const m = r.r + width / 2, dz = r.z + s; if (Math.abs(dz) >= m) continue; const h = Math.sqrt(m * m - dz * dz); for (let i = 0; i < COLS; i++) if (Math.abs(row.c + (i - COLS / 2 + .5) * STEP - r.x) < h) next[i] = 0; }
    for (const k of trunks) { if (Math.abs(k.z + s) > k.len + 2) continue; for (let i = 0; i < COLS; i++) if (next[i] && segDist(row.c + (i - COLS / 2 + .5) * STEP, -s, k.x, k.z, k.x + k.dx * k.len, k.z + k.dz * k.len).d < k.r + width / 2) next[i] = 0; }
    for (let i = 0; i < COLS; i++) any |= next[i]; if (!any) return false; [open, next] = [next, open];
  }
  return true;
}
export function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az, u = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1), cx = ax + dx * u, cz = az + dz * u;
  return { d: Math.hypot(px - cx, pz - cz), cx, cz, u };
}
