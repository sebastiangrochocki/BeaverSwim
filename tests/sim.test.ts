import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.ts';
import { LENGTH, centre, current, ground, halfWidth, layout, routeOpen } from '../src/sim/river.ts';

const run = (w: World, sec: number, f: (w: World) => { effort: number; steer: number }) => { for (let i = 0; i < sec * 60; i++) { w.step(f(w)); w.events.length = 0; } };
const bare = () => { const w = new World(1); w.rocks = []; w.logs = []; w.trunks = []; return w; };

test('same seed gives the same river', () => assert.deepEqual(layout(5), layout(5)));
test('500 seeds all leave a route', () => { for (let i = 0; i < 500; i++) { const l = layout(i); assert.ok(routeOpen(l.rocks, l.trunks), 'seed ' + i); } });
test('current is faster in the narrows and below sprint speed', () => {
  const v = (s: number) => current(centre(s), -s).speed; assert.ok(v(165) > v(20) * 1.5);
  for (let s = 0; s < LENGTH; s += 2) assert.ok(v(s) < 1.5 && v(s) > .15);
});
test('cruise and sprint speeds are beaver speeds', () => {
  const c = bare(); run(c, 10, () => ({ effort: .45, steer: 0 })); const a = bare(); run(a, 10, () => ({ effort: 1, steer: 0 }));
  console.log('cruise', c.rel.toFixed(2), 'sprint', a.rel.toFixed(2)); assert.ok(c.rel > .9 && c.rel < 1.45); assert.ok(a.rel > 1.6 && a.rel < 2.1);
});
test('a resting beaver drifts at the speed of the current', () => { const w = bare(); run(w, 12, () => ({ effort: 0, steer: 0 })); const f = current(w.x, w.z); assert.ok(Math.abs(Math.hypot(w.vx, w.vz) - f.speed) < .08); });
test('it glides after the last stroke', () => { const w = bare(); run(w, 6, () => ({ effort: 1, steer: 0 })); const v = w.rel; run(w, .7, () => ({ effort: 0, steer: 0 })); assert.ok(w.rel > v * .4 && w.rel < v); });
test('steering right goes right', () => { const w = bare(); run(w, 2, () => ({ effort: .6, steer: 1 })); assert.ok(w.yaw > .4 && w.x > .1); });
test('it can walk onto the gravel beach and swim again', () => {
  const w = bare(); w.z = -100; w.x = centre(100) + halfWidth(100) - 2.2; w.yaw = Math.PI / 2;
  run(w, 9, () => ({ effort: .6, steer: 0 })); assert.equal(w.mode, 'walk'); assert.ok(ground(w.x, w.z) > 0); w.yaw = -Math.PI / 2; let t = 0; while (w.mode === 'walk' && t++ < 1200) w.step({ effort: .6, steer: 0 }); assert.equal(w.mode, 'swim');
});
test('a simple pilot finishes the run on several seeds', () => {
  for (const seed of [1, 7, 12, 30, 77]) {
    const w = new World(seed); let t = 0;
    while (!w.finished && t < 400) { w.step(pilot(w)); w.events.length = 0; t += 1 / 60; assert.ok(Number.isFinite(w.x + w.y + w.z)); }
    console.log(`seed ${seed}: ${t.toFixed(0)} s, ${w.bumps} bumps, score ${w.score.toFixed(0)}`); assert.ok(w.finished, 'seed ' + seed);
  }
});
function pilot(w: World) {
  let best = 0, cost = 1e9;
  for (let a = -.9; a <= .9; a += .15) {
    let c = Math.abs(a) * .5; for (const d of [1.5, 3, 5]) { const s = w.s + d, x = w.x + Math.tan(a) * d, t = Math.abs(x - centre(s)) / halfWidth(s); c += Math.max(0, t - .55) * 9;
      for (const r of w.rocks) if (Math.hypot(r.x - x, r.z + s) < r.r + .7) c += 6 / d * 2; for (const k of w.trunks) for (let u = 0; u <= 1; u += .1) if (Math.hypot(k.x + k.dx * k.len * u - x, k.z + k.dz * k.len * u + s) < .9) c += 1; for (const l of w.logs) if (Math.hypot(l.x - x, l.z + s) < l.len / 2 + .5) c += 5 / d; }
    if (c < cost) { cost = c; best = a; }
  }
  return { effort: .8, steer: Math.max(-1, Math.min(1, (best - w.yaw) * 2.5 - w.yawRate * .5)) };
}
