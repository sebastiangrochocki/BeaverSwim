// Race mode: three rival beavers with the same body and the same physics as the player.
import { centre, clamp, halfWidth, rng, segDist } from './river.ts';
import { RADIUS, World, type Input } from './world.ts';

/** Looks a few metres ahead, scores 13 headings and steers for the best one. */
export function pilot(w: World, others: World[] = [], bias = 0): Input & { clear: number } { // wood can be dived under, so it costs less than rock
  const lo = w.s - 1, hi = w.s + 8, on = (o: { z: number }) => -o.z > lo && -o.z < hi;
  const rocks = w.rocks.filter(on), logs = w.logs.filter(on), trunks = w.trunks.filter(k => -k.z > lo - 3 && -k.z < hi + 5); let best = 0, cost = 1e9;
  for (let i = 0; i < 13; i++) {
    const a = (i - 6) * .15; let c = Math.abs(a) * .5;
    for (const d of [1.3, 2.6, 4.2, 6]) {
      const s = w.s + d, x = w.x + Math.tan(a) * d, t = (x - centre(s)) / halfWidth(s); c += Math.max(0, Math.abs(t) - .55) * 9 + Math.abs(t - bias) * .12;
      for (const r of rocks) { const g = Math.hypot(r.x - x, r.z + s) - r.r; if (g < .75) c += (12 / d) * (1.2 - g); }
      for (const k of trunks) for (let u = 0; u <= 1; u += .125) if (Math.hypot(k.x + k.dx * k.len * u - x, k.z + k.dz * k.len * u + s) < .85) c += 2.2 / d;
      for (const l of logs) if (Math.hypot(l.x - x, l.z + s) < l.len / 2 + .45) c += 2 / d;
      if (d < 3) for (const o of others) if (o !== w && Math.hypot(o.x - x, o.z + s) < .7) c += 1.5;
    }
    if (c < cost) { cost = c; best = a; }
  }
  const hx = Math.sin(w.yaw), hz = -Math.cos(w.yaw), wood = [.3, .8, 1.3, 1.9].some(d => { const x = w.x + hx * d, z = w.z + hz * d; return trunks.some(k => segDist(x, z, k.x, k.z, k.x + k.dx * k.len, k.z + k.dz * k.len).d < k.r + .42) || logs.some(l => segDist(x, z, l.x - Math.cos(l.yaw) * l.len / 2, l.z + Math.sin(l.yaw) * l.len / 2, l.x + Math.cos(l.yaw) * l.len / 2, l.z - Math.sin(l.yaw) * l.len / 2).d < l.r + .42); });
  return { dive: wood, effort: 1, steer: clamp((best - w.yaw) * 2.6 - w.yawRate * .5, -1, 1), clear: cost };
}

export const RIVALS = [
  { name: 'Green hat', hat: [.015, .20, .045], fur: 1.25, pace: .945, bias: -.25 },
  { name: 'Blue hat', hat: [.02, .07, .36], fur: .72, pace: .97, bias: .22 },
  { name: 'Gold hat', hat: [.62, .30, .012], fur: 1.0, pace: .995, bias: 0 },
];
const GRID = [[-1.2, 1.2], [1.25, 1.4], [-2.1, 2.6]]; // rivals start just ahead, so you can see who you are chasing

export class Race {
  rivals: World[]; private plan: Input[]; private tick = 0; private R = rng(31); order: World[] = [];
  private me: World;
  constructor(me: World) {
    this.me = me;
    me.x = 0; me.z = 0;
    this.rivals = RIVALS.map((_, i) => { const w = new World(0, me, true); w.x = GRID[i][0]; w.z = -GRID[i][1]; w.phase = i * 2.1; w.time = i * 1.7; w.free = true; return w; }); this.plan = RIVALS.map(() => ({ effort: 1, steer: 0 }));
  }
  /** Moves the rivals one step. Call after the player's own step. */
  step() {
    const all = [this.me, ...this.rivals]; this.tick++;
    this.rivals.forEach((w, i) => {
      if ((this.tick + i) % 5 === 0) {
        const p = pilot(w, all, RIVALS[i].bias), gap = this.me.s - w.s; // leaders ease off a little, stragglers dig in
        w.power = RIVALS[i].pace + clamp(gap * .012, -.12, .12); p.dash = p.clear < 1.2 && w.clock > 3 + i * 1.3 && this.R() < .06 + clamp(gap * .01, -.04, .08); if (w.finished) { p.effort = .3; p.dash = false; } this.plan[i] = p;
      }
      w.step(this.plan[i]); this.plan[i].dash = false;
    });
    // beavers shoulder each other aside, softly
    for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) for (const i of [-.24, .2]) for (const j of [-.24, .2]) {
      const A = all[a], B = all[b]; if (Math.abs(A.y - B.y) > .3) continue; const dx = B.x - Math.sin(B.yaw) * j - A.x + Math.sin(A.yaw) * i, dz = B.z + Math.cos(B.yaw) * j - A.z - Math.cos(A.yaw) * i, d = Math.hypot(dx, dz), m = RADIUS * 2;
      if (d >= m || d < 1e-5) continue; const nx = dx / d, nz = dz / d, p = (m - d) * .5, v = (B.vx - A.vx) * nx + (B.vz - A.vz) * nz;
      A.x -= nx * p; A.z -= nz * p; B.x += nx * p; B.z += nz * p; if (v < 0) { const k = v * .55; A.vx += nx * k; A.vz += nz * k; B.vx -= nx * k; B.vz -= nz * k; }
    }
    for (const w of all) if (w.finished && !this.order.includes(w)) this.order.push(w);
  }
  /** 1 to 4. */
  get place() { const f = this.order.indexOf(this.me); return f >= 0 ? f + 1 : 1 + this.rivals.filter(r => this.order.includes(r) || r.s > this.me.s).length; }
  results() { return [...this.order, ...[this.me, ...this.rivals].filter(w => !this.order.includes(w)).sort((a, b) => b.s - a.s)].map(w => ({ name: w === this.me ? 'You' : RIVALS[this.rivals.indexOf(w)].name, me: w === this.me, time: w.finished ? w.clock : null })); }
}
