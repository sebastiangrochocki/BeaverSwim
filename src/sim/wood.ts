import { clamp, ground, segDist, type Log } from './river.ts';
import { trunksNear, type Branch } from './forest.ts';
import type { World } from './world.ts';

export interface Dam { x: number; z: number; rise: number; pieces:Branch[] }
const samples = [-.5, -.25, 0, .25, .5];
const mass = (b: Pick<Branch, 'r' | 'len'>) => Math.PI * b.r * b.r * b.len * 570;

function closest(b: Branch | Log, x: number, z: number) {
  const dx = Math.cos(b.yaw) * b.len * .5, dz = -Math.sin(b.yaw) * b.len * .5;
  return segDist(x, z, b.x - dx, b.z - dz, b.x + dx, b.z + dz);
}

export function reachable(w: World) {
  if (!w.roam || w.under) return;
  let best: Branch | undefined, distance = .95;
  for (const b of w.branches) {
    if (Math.abs(b.z - w.z) > 1 + b.len / 2 || mass(b) > 18 || b.len > 3) continue;
    const d = closest(b, w.x, w.z).d;
    if (d < distance) { best = b; distance = d; }
  }
  return best;
}

export function useWood(w: World) {
  if (!w.roam || w.under) return;
  const c = w.carry;
  if (!c) {
    const b = reachable(w);
    if (!b) return;
    const drag = b.len > 1.35 || mass(b) > 5.5;
    w.carry = { len: b.len, r: b.r, drag, yaw: -w.yaw - (drag ? .91 : 0) };
    w.branches.splice(w.branches.indexOf(b), 1);
    if (b.anchored) rebuildDams(w);
    w.events.push({ type: 'take', power: .5 });
    return;
  }
  const yaw = c.yaw ?? -w.yaw, offset = c.drag ? c.len * .42 : 0;
  const x = w.x + Math.sin(w.yaw) * .61 + offset * Math.cos(yaw);
  const z = w.z - Math.cos(w.yaw) * .61 - offset * Math.sin(yaw);
  const afloat = ground(x,z) < w.waterRise(x,z);
  w.branches.push({ x, z, yaw, len: c.len, r: c.r, vx: w.vx * .65, vz: w.vz * .65,
    y: w.y + .05, vy: w.vy, w: -w.yawRate * .5, afloat });
  w.carry = null;
  w.events.push({ type: afloat ? 'drop' : 'lay', power: .45 });
}

// A connected pile must be supported by terrain or an obstacle. Rebuild only
// when a new piece catches, a support is removed or a save is loaded.
function touches(a: Branch, b: Branch) {
  if (Math.hypot(a.x - b.x, a.z - b.z) > (a.len + b.len) / 2 + .38) return false;
  return samples.some(t => closest(b, a.x + t * a.len * Math.cos(a.yaw),
    a.z - t * a.len * Math.sin(a.yaw)).d < a.r + b.r + .22);
}
function supported(w: World, b: Branch) {
  return samples.some(t => ground(b.x + t * b.len * Math.cos(b.yaw), b.z - t * b.len * Math.sin(b.yaw)) > -.075)
    || w.rocks.some(r => Math.abs(r.z - b.z) < r.r + b.len && closest(b, r.x, r.z).d < r.r + b.r + .12)
    || w.trunks.some(k => Math.abs(k.z - b.z) < k.len + b.len && samples.some(t =>
      segDist(b.x + t * b.len * Math.cos(b.yaw), b.z - t * b.len * Math.sin(b.yaw),
        k.x, k.z, k.x + k.dx * k.len, k.z + k.dz * k.len).d < k.r + b.r + .12));
}

export function rebuildDams(w: World) {
  const remaining = new Set(w.branches.filter(b => b.anchored));
  w.dams = [];
  for (const start of remaining) {
    remaining.delete(start);
    const group = [start];
    for (const b of group) for (const candidate of remaining) {
      if (touches(b, candidate) || touches(candidate, b)) {
        remaining.delete(candidate);
        group.push(candidate);
      }
    }
    if (!group.some(b => supported(w, b))) {
      for (const b of group) { b.anchored = false; b.stack = 0; }
      continue;
    }
    if (group.length < 3) continue;
    const x = group.reduce((s,b) => s+b.x, 0) / group.length;
    const z = group.reduce((s,b) => s+b.z, 0) / group.length;
    w.dams.push({ x, z, pieces:group, rise: Math.min(.13, .022 * group.length) });
  }
}

// Planar contact impulse with lever arm from the sample to the centre of mass.
// The normalized inverse inertia m/I of a slender rod is 12 / length².
function collide(w: World, b: Branch, x: number, z: number, dx: number, dz: number,
                 radius: number, vx = 0, vz = 0, other?: Branch | Log) {
  const d = Math.hypot(dx, dz);
  if (d >= radius || d < .00001) return;
  const nx = dx / d, nz = dz / d, arm = (z - b.z) * nx - (x - b.x) * nz;
  const inertia = 12 / (b.len * b.len);
  const speed = (b.vx - vx) * nx + (b.vz - vz) * nz + b.w * arm;
  const ratio = other ? mass(b) / mass(other) : 0;
  const impulse = Math.max(0, -speed * 1.08) / (1 + arm * arm * inertia + ratio);
  const push = (radius - d) / (1 + ratio);
  b.x += nx * push; b.z += nz * push;
  b.vx += nx * impulse; b.vz += nz * impulse; b.w += arm * impulse * inertia;
  if (other) {
    other.x -= nx * push * ratio; other.z -= nz * push * ratio;
    other.vx -= nx * impulse * ratio; other.vz -= nz * impulse * ratio;
  }
  if (impulse > .22 && Math.hypot(w.x - b.x, w.z - b.z) < 7) w.events.push({ type: 'clack', power: Math.min(1, impulse) });
}

// The grip is kinematic, so a snag must feed back to the controller.
// Limit each correction to avoid catapulting the player when taking a piece
// beside a trunk. The animal can always drop the load and turn around.
function constrainGrip(w: World) {
  const c = w.carry!;
  const trees = trunksNear(w.treeBins,w.x,w.z);
  const yaw = c.yaw ?? -w.yaw, fx = Math.sin(w.yaw)*.54, fz = -Math.cos(w.yaw)*.54;
  const offset = c.drag ? .42 : 0;
  const dx = Math.cos(yaw)*c.len, dz = -Math.sin(yaw)*c.len;
  const reject = (x:number,z:number,r:number) => {
    if (Math.abs(z-w.z) > r+c.len+1 || Math.abs(x-w.x)>r+c.len+1) return;
    const px = w.x+fx+dx*offset, pz = w.z+fz+dz*offset;
    const q = segDist(x,z,px-dx*.5,pz-dz*.5,px+dx*.5,pz+dz*.5);
    if (q.d >= r+c.r || q.d < .00001) return;
    const nx = (q.cx-x)/q.d, nz = (q.cz-z)/q.d;
    const push = Math.min(.035,r+c.r-q.d);
    w.x += nx*push; w.z += nz*push;
    const into = Math.min(0,w.vx*nx+w.vz*nz);
    w.vx -= nx*into; w.vz -= nz*into;
  };
  for (const t of trees) reject(t.x,t.z,t.trunk);
  for (const r of w.rocks) reject(r.x,r.z,r.r*.94);
}

export function driftWood(w: World, dt: number) {
  const c = w.carry;
  if (c) {
    const target = -w.yaw - (c.drag ? .91 : 0);
    c.yaw = target + clamp((c.yaw ?? target) - target, -.27, .27) * (c.drag ? .93 : .8);
    constrainGrip(w);
  }
  // The interlocked crown resists surface passage. A deep dive clears its toe.
  if(!w.under)for(const dam of w.dams)for(const b of dam.pieces){
    if(Math.abs(w.z-b.z)>b.len+1)continue;
    const q=closest(b,w.x,w.z),span=.28+b.r;
    if(q.d>=span)continue;
    const nx=q.d>1e-6?(w.x-q.cx)/q.d:Math.sin(b.yaw);
    const nz=q.d>1e-6?(w.z-q.cz)/q.d:Math.cos(b.yaw);
    const inward=Math.min(0,nx*w.vx+nz*w.vz);
    w.x+=nx*(span-q.d);w.z+=nz*(span-q.d);
    w.vx-=nx*inward;w.vz-=nz*inward;
  }
  for (const b of w.branches) {
    if (Math.abs(b.z - w.z) > 75 || Math.abs(b.x - w.x) > 75) continue;
    if (!b.afloat && b.y !== undefined && b.vy === undefined) continue;
    const cx = Math.cos(b.yaw), cz = -Math.sin(b.yaw);
    if (!b.afloat || b.anchored) {
      const bed = ground(b.x,b.z);
      const end = (t: number) => Math.max(w.waterRise(b.x,b.z), ground(b.x + cx*t, b.z + cz*t));
      const l = end(-b.len / 2), r = end(b.len / 2);
      b.pitch = Math.atan2(r-l, b.len);
      const rest = Math.max(bed, (r+l)/2) + (b.anchored ? b.r*.24 + (b.stack ?? 0) : b.r*.8);
      if (!b.anchored && b.y !== undefined && b.y > rest && b.vy !== undefined) {
        b.vy -= 9.81*dt;
        b.y += b.vy*dt;
        if (b.y > rest) continue;
        if (b.vy < -.85) w.events.push({ type:'clack', power:.25 });
      }
      b.y = rest;
      b.vx = b.vz = b.w = 0; delete b.vy;
      continue;
    }
    b.y ??= w.waterRise(b.x,b.z); b.pitch ??= 0;
    let lift = 0, torque = 0, grounded = false;
    for (const t of samples) {
      const arm = b.len * t, x = b.x + cx * arm, z = b.z + cz * arm;
      const y = b.y + arm * b.pitch;
      const level = w.waterRise(x,z) + .01 * Math.sin(2*w.time + x*3 + z);
      const wet = clamp(.5 + (level-y)/(2*b.r), 0, 1);
      const buoyancy = 9.81 * wet / .57 / samples.length;
      lift += buoyancy; torque += arm * buoyancy;
      const flow = w.flowAt(x,z), drag = wet * dt * .18 / (b.r * samples.length);
      const fx = (flow.x - b.vx - cz*arm*b.w) * drag, fz = (flow.z - b.vz + cx*arm*b.w) * drag;
      b.vx += fx; b.vz += fz; b.w += arm * (cz*fx - cx*fz) * 12 / (b.len*b.len);
      if (ground(x,z) >= -.07) grounded = true;
      if (!w.under) collide(w,b,x,z,x-w.x,z-w.z,b.r+.28,w.vx,w.vz);
      for (const r of w.rocks) if (Math.abs(r.z-z) < r.r+b.r) collide(w,b,x,z,x-r.x,z-r.z,r.r+b.r);
      for (const k of w.trunks) {
        if (Math.abs(k.z-z) > k.len+1) continue;
        const q = segDist(x,z,k.x,k.z,k.x+k.dx*k.len,k.z+k.dz*k.len);
        collide(w,b,x,z,x-q.cx,z-q.cz,k.r+b.r);
      }
      for (const list of [w.logs, w.branches]) for (const o of list) {
        if (o===b || Math.abs(z-o.z)>o.len/2+.5 || ('afloat' in o && !o.afloat)) continue;
        const q = closest(o,x,z);
        if ('anchored' in o && o.anchored && q.d < b.r+o.r+.16) { grounded = true; b.stack = Math.min(.12, (o.stack ?? 0) + o.r); }
        else collide(w,b,x,z,x-q.cx,z-q.cz,b.r+o.r,o.vx,o.vz,o);
      }
    }
    b.vy = ((b.vy ?? 0) + dt*(lift-9.81)) * .88;
    b.y += b.vy * dt;
    b.spin = ((b.spin ?? 0) + torque * dt * 12 / (b.len*b.len)) * .85;
    b.pitch = clamp(b.pitch + b.spin * dt, -.45, .45);
    b.w = clamp(b.w * .99, -3, 3);
    b.x += b.vx * dt; b.z = clamp(b.z+b.vz*dt,-510,36); b.yaw += b.w*dt;
    if (grounded || supported(w,b)) {
      b.anchored = true; b.vx = b.vz = b.w = 0;
      rebuildDams(w);
    }
  }
}
