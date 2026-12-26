// Gameplay simulation at a fixed 60 Hz. No rendering code.
import { LENGTH, centre, clamp, current, ground, halfWidth, layout, segDist, slope, smooth, type Log, type Obstacle, type Trunk } from './river.ts';
import { FOREST_REACH, binTrees, scatterBranches, trunksNear, type Branch, type Carry, type TreeSpot } from './forest.ts';

import { driftWood, reachable, useWood, rebuildDams, type Dam } from './wood.ts';

export interface Input { effort: number; steer: number; dash?: boolean; dive?: boolean; use?: boolean } // effort 0..1, steer -1..1 (right is +)
export type Mode = 'swim' | 'walk';
export const DT = 1 / 60, RADIUS = .22, DASH_TIME = 1.1, DASH_REFILL = 5;
export const DRY_SECONDS=15;
const TAU = Math.PI * 2;

export class World {
  rocks: Obstacle[]; logs: Log[]; trunks: Trunk[];
  x = 0; y = 0; z = 0; yaw = 0; yawRate = 0; vx = 0; vz = 0; vy = 0;
  mode: Mode = 'swim'; phase = 0; effort = 0; stroke = 0; rel = 0; time = 0;
  bumps = 0; passed = 0; streak = 0; score = 0; finished = false; free = false; bump = 0; stuck = 0; safe = 0;
  /** Free swim only. Opens the forest, the branches, and the corner map. Races stay on the water. */
  inside=false; gnawing = false; dams: Dam[] = [];
  roam = false; branches: Branch[] = []; carry: Carry | null = null;
  trees: TreeSpot[] = []; treeBins = new Map<number, TreeSpot[]>();
  events: { type: string; power: number }[] = [];
  under = false; diving = false; soak = 0;
  dash = 0; energy = 1; power = 1; clock = 0; // energy fills to 1, and a dash needs a full bar
  private guest: boolean;
  private seen = new Set<object>(); private touched = new Set<object>(); private best = 0; private flapUp = true;
  /** Pass another world to share its river, rocks and logs (rivals in a race do). */
  constructor(seed = 7, share?: World, guest = false) { this.guest = guest; const l = share ?? layout(seed); this.rocks = l.rocks; this.logs = l.logs; this.trunks = l.trunks;
    // The attraction loop also constructs a shared World. Keep the environment's
    // stable tree identities when that loop rewinds or a mode changes.
    if (share) { this.trees = share.trees; this.treeBins = share.treeBins; }
  }
  get s() { return -this.z; }

  /** Remember the spruces the view just scattered, so walking collides with the trunks you can see. */
  plant(trees: TreeSpot[]) { this.trees = trees; this.treeBins = binTrees(trees); }
  /** Lay the fallen branches out again. Passing false puts them away (a scored run, a race). */
  setRoam(on: boolean) { this.roam = on; this.dams = []; this.carry = null; this.branches = on ? scatterBranches() : []; }

  step(inp: Input) {
    const dt = DT; this.time += dt; this.bump *= .94; if (!this.finished) this.clock += dt;
    if (inp.dash && !this.carry && this.energy >= 1 && this.dash <= 0 && this.mode === 'swim') { this.dash = DASH_TIME; this.energy = 0; this.events.push({ type: 'dash', power: 1 }); }
    if (inp.use) useWood(this);
    if (this.dash > 0) this.dash -= dt; else this.energy = Math.min(1, this.energy + dt / DASH_REFILL);
    const burst = this.dash > 0 ? 1 : 0;
    const g = ground(this.x, this.z), flow = this.flowAt(this.x, this.z), level = this.waterRise(this.x,this.z);
    // hold to dive; with wood overhead it stays down until the way up is clear
    const deep = !this.carry && g < level - .72, was = this.under; this.diving = this.mode === 'swim' && deep && (!!inp.dive || (this.under && this.covered())); this.under = this.mode === 'swim' && this.y < level - .30;
    if (this.under !== was) this.events.push({ type: this.under ? 'dive' : 'surface', power: .8 }); // Waterline wetness is local to the shader. Only immersion resets the back.
    this.soak=this.under||this.y<level-.12?1:Math.max(0,this.soak-dt/DRY_SECONDS);
    if (this.mode === 'swim' && g > level - .17) this.mode = 'walk'; else if (this.mode === 'walk' && g < level - .24) { this.mode = 'swim'; this.events.push({ type: 'enter', power: .6 }); }
    this.effort += (inp.effort - this.effort) * (1 - Math.exp(-dt * 2.2)); // an animal ramps up, it has no throttle
    const fx = Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = -fz, rz = fx;

    if (this.mode === 'swim') {
      const rx_ = this.vx - flow.x, rz_ = this.vz - flow.z; // everything works on speed relative to the water
      let vf = rx_ * fx + rz_ * fz, vs = rx_ * rx + rz_ * rz;
      const before = Math.sin(this.phase);
      this.phase += dt * TAU * (this.effort > .06 || burst ? .62 + .75 * this.effort + burst * .9 : .12);
      if (before * Math.sin(this.phase) < 0 && this.effort > .06) this.events.push({ type: 'stroke', power: this.effort });
      if (Math.cos(this.phase) < 0 && this.flapUp && this.effort > .06) this.events.push({ type: 'flap', power: this.effort }); this.flapUp = Math.cos(this.phase) >= 0;
      this.stroke = Math.abs(Math.sin(this.phase)); // alternate feet: one push per half cycle
      vf += (this.effort * 2.75 * this.power * (this.carry?.drag ? .47 : this.carry ? .76 : 1) + burst * 5) * (this.under ? .94 : 1) * (.45 + .864 * this.stroke) * dt;
      vf -= (.55 * Math.abs(vf) + .3) * vf * dt; vs -= (2.2 * Math.abs(vs) + 1.3) * vs * dt;
      const grip = .35 + .65 * smooth(0, .9, Math.abs(vf) + this.effort * .4);
      this.yawRate += (inp.steer * 3.4 * grip - this.yawRate * (2.6 + Math.abs(this.yawRate))) * dt;
      this.vx = flow.x + fx * vf + rx * vs; this.vz = flow.z + fz * vf + rz * vs; this.rel = vf;
      const bob = Math.sin(this.time * 1.7) * .008 + Math.sin(this.time * 2.9 + 1) * .004 + .018 * smooth(.8, 2, vf);
      const want = this.diving ? Math.max(-.66 + bob * 2, g + .27) : Math.max(bob + level, g + .19), k = this.diving || this.y < -.1 ? 15 : 60; this.vy += ((want - this.y) * k - this.vy * (k === 60 ? 9 : 6.2)) * dt;
    } else {
      const load = this.carry?.drag ? .54 : this.carry ? .78 : 1, sp = inp.effort > .1 ? (.35 + .4 * this.effort + (this.roam ? .48*smooth(.75,1,this.effort) : 0)) * load : 0; const oldPhase=this.phase;this.phase += dt * TAU * sp * 2.1;
      if(this.roam&&Math.floor(this.phase/Math.PI)!==Math.floor(oldPhase/Math.PI))this.events.push({type:'step',power:sp});
      const k = 1 - Math.exp(-dt * 7); this.vx += (fx * sp - this.vx) * k; this.vz += (fz * sp - this.vz) * k; this.rel = sp; this.stroke = 0;
      this.yawRate += (inp.steer * 1.7 * (this.carry ? .72 : 1) - this.yawRate) * (1 - Math.exp(-dt * 7));
      this.vy += ((g + .205 - this.y) * 160 - this.vy * 22) * dt;
    }
    this.y += this.vy * dt; this.yaw += this.yawRate * dt; this.x += this.vx * dt; this.z += this.vz * dt;
    if (!this.guest) { this.moveLogs(); if (this.roam) driftWood(this, dt); } this.collide(); this.banks(); this.rules(dt, inp);
  }

  /** True when a log or trunk is right above the animal. */
  private covered() {
    return this.trunks.some(k => segDist(this.x, this.z, k.x, k.z, k.x + k.dx * k.len, k.z + k.dz * k.len).d < k.r + .5) || this.logs.some(l => { const ax = Math.cos(l.yaw) * l.len / 2, az = -Math.sin(l.yaw) * l.len / 2; return segDist(this.x, this.z, l.x - ax, l.z - az, l.x + ax, l.z + az).d < l.r + .45; });
  }
  private moveLogs() {
    for (const l of this.logs) {
      const f = this.flowAt(l.x, l.z), t = l.x - centre(-l.z), hw = halfWidth(-l.z);
      l.vx += (f.x * .5 - l.vx) * .012 - Math.sign(t) * Math.max(0, Math.abs(t) / hw - .55) * .02; l.vz += (f.z * .5 - l.vz) * .012; l.w *= .998;
      l.x += l.vx * DT; l.z += l.vz * DT; l.yaw += l.w * DT;
      for (const r of this.rocks) { const d = Math.hypot(l.x - r.x, l.z - r.z), m = r.r + l.len * .32; if (d < m && d > 0) { l.x += (l.x - r.x) / d * (m - d) * .1; l.z += (l.z - r.z) / d * (m - d) * .1; l.w += .002; } }
      for (const k of this.trunks) { const q = segDist(l.x, l.z, k.x, k.z, k.x + k.dx * k.len, k.z + k.dz * k.len); if (q.d < l.len * .35 + k.r) { l.x += k.dx * .012; l.z += .006; } } // slides along a fallen tree
      if (-l.z > LENGTH + 30) { l.z = -50; l.x = centre(50) + (Math.sin(this.time) * .4) * halfWidth(50); }
    }
  }

  private hit(nx: number, nz: number, depth: number, what: object, ox = 0, oz = 0, share = 1, quiet = false) {
    this.x += nx * depth * share; this.z += nz * depth * share;
    const vn = (this.vx - ox) * nx + (this.vz - oz) * nz; if (vn >= 0) return 0;
    this.vx -= nx * vn * 1.15 * share; this.vz -= nz * vn * 1.15 * share;
    const side = Math.cos(this.yaw) * nx + Math.sin(this.yaw) * nz; this.yawRate += clamp(side * -vn * 1.1, -.8, .8);
    if (!quiet && vn < -.3 && !this.touched.has(what)) { this.touched.add(what); this.bumps++; this.streak = 0; this.bump = Math.min(1, -vn * .7); this.events.push({ type: 'bump', power: Math.min(1, -vn / 1.6) }); }
    return -vn;
  }
  private collide() {
    // two circles: chest and hips
    for (const o of [-.24, .2]) {
      const px = this.x - Math.sin(this.yaw) * o, pz = this.z + Math.cos(this.yaw) * o;
      for (const r of this.rocks) { const dx = px - r.x, dz = pz - r.z, d = Math.hypot(dx, dz), m = r.r * .93 + RADIUS; if (d < m && d > 0) this.hit(dx / d, dz / d, m - d, r); }
      if (this.y < -.36) continue; // deep enough to pass below floating wood
      for (const k of this.trunks) { const q = segDist(px, pz, k.x, k.z, k.x + k.dx * k.len, k.z + k.dz * k.len), m = k.r + RADIUS; if (q.d < m && q.d > 0) this.hit((px - q.cx) / q.d, (pz - q.cz) / q.d, m - q.d, k); }
      for (const l of this.logs) {
        const ax = Math.cos(l.yaw) * l.len / 2, az = -Math.sin(l.yaw) * l.len / 2, q = segDist(px, pz, l.x - ax, l.z - az, l.x + ax, l.z + az), m = l.r + RADIUS;
        if (q.d < m && q.d > 0) { const nx = (px - q.cx) / q.d, nz = (pz - q.cz) / q.d, p = this.hit(nx, nz, m - q.d, l, l.vx, l.vz, .55); l.vx -= nx * p * .5; l.vz -= nz * p * .5; l.x -= nx * (m - q.d) * .45; l.z -= nz * (m - q.d) * .45; l.w += ((q.cx - l.x) * -nz + (q.cz - l.z) * nx) * -p * .8; }
      }
      if (this.roam && this.mode === 'walk') for (const t of trunksNear(this.treeBins, px, pz)) {
        const dx = px - t.x, dz = pz - t.z, d = Math.hypot(dx, dz), m = t.trunk + RADIUS; if (d < m && d > 0) this.hit(dx / d, dz / d, m - d, t, 0, 0, 1, true);
      }
    }
  }
  private banks() {
    if (this.roam && this.mode === 'walk') { this.forestEdge(); return; }
    const e = .15, h = ground(this.x, this.z); if (h < .42) return; // steep or high ground: slide back
    const gx = ground(this.x + e, this.z) - ground(this.x - e, this.z), gz = ground(this.x, this.z + e) - ground(this.x, this.z - e), n = Math.hypot(gx, gz) || 1;
    const nx = -gx / n, nz = -gz / n, vn = this.vx * nx + this.vz * nz; this.x += nx * .012; this.z += nz * .012; if (vn < 0) { this.vx -= nx * vn; this.vz -= nz * vn; }
  }
  /** Free swim: walk the forest floor, stop on a real cliff, and stop at the edge of the map. */
  private forestEdge() {
    const s = this.s, t = this.x - centre(s), hw = halfWidth(s), past = Math.abs(t) - hw;
    if (past > FOREST_REACH) this.shove(t === 0 ? 0 : -Math.sign(t), 0, past - FOREST_REACH + .02);
    const span = 1.2, gx = ground(this.x + span, this.z) - ground(this.x - span, this.z), gz = ground(this.x, this.z + span) - ground(this.x, this.z - span);
    const n = Math.hypot(gx, gz) || 1, rise = n / (2 * span);
    if (rise > 1.05) this.shove(-gx / n, -gz / n, (rise - 1.05) * .06);
  }
  private shove(nx: number, nz: number, dist: number) {
    this.x += nx * dist; this.z += nz * dist; const vn = this.vx * nx + this.vz * nz; if (vn < 0) { this.vx -= nx * vn; this.vz -= nz * vn; }
  }
  nearWood() { return !!reachable(this); }
  rebuildDams() { rebuildDams(this); }
  waterRise(x: number, z: number) {
    let level = 0;
    for (const d of this.dams) {
      const dz = z - d.z;
      level = Math.max(level, d.rise * Math.max(0, 1-Math.abs(x-d.x)/4) * Math.max(0, 1-Math.abs(dz)/(dz>=0 ? 10 : 1.2)));
    }
    return level;
  }
  flowAt(x: number, z: number) {
    const f = current(x,z,this.rocks);
    if (!this.dams.length) return f;
    const k = 1 - Math.min(.83, this.waterRise(x,z)*7 + this.waterRise(x,z+2)*2);
    return { x: f.x*k, z: f.z*k, speed: f.speed*k };
  }
  private rules(dt: number, inp: Input) {
    const back = this.roam ? 36 : 12; if (this.z > back) { this.z = back; this.vz = Math.min(0, this.vz); }
    if (this.roam && this.s > 510) { this.z = -510; this.vz = Math.max(0, this.vz); }
    for (const o of [...this.rocks, ...this.trunks, ...this.logs]) if (!this.seen.has(o) && -o.z < this.s - 1.6) {
      this.seen.add(o); if (Math.abs(o.x - this.x) < 4 && !this.touched.has(o)) { this.passed++; this.streak++; if (!this.free) this.score += 10 + Math.min(this.streak, 10); }
    }
    if (this.s > this.best) { if (!this.free) this.score += (this.s - this.best) * 2; this.best = this.s; }
    this.stuck = inp.effort > .3 && Math.hypot(this.vx, this.vz) < .09 ? this.stuck + dt : 0;
    if (this.stuck > 4 && !(this.roam && this.mode === 'walk')) this.rescue();
    if (!this.roam && this.s >= LENGTH && !this.finished) { this.finished = true; this.events.push({ type: 'finish', power: 1 }); }
  }
  /** Forgiving reset: back to the middle of the river, a few metres upstream. */
  rescue() {
    let s = Math.max(0, this.s - 4), x = centre(s);
    for (let i = 0; i < 40; i++) { const u = [0, .3, -.3, .5, -.5][i % 5]; x = centre(s) + u * halfWidth(s); if (!this.rocks.some(r => Math.hypot(r.x - x, r.z + s) < r.r + .8) && !this.trunks.some(k => segDist(x, -s, k.x, k.z, k.x + k.dx * k.len, k.z + k.dz * k.len).d < 1)) break; if (i % 5 === 4) s = Math.max(0, s - 1); }
    this.x = x; this.z = -s; this.yaw = Math.atan(slope(s)); this.vx = this.vz = this.vy = this.yawRate = this.stuck = 0; this.y = 0; this.mode = 'swim'; this.events.push({ type: 'rescue', power: 1 });
  }
}
