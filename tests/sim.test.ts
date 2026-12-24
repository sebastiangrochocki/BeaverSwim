import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.ts';
import { Race, pilot } from '../src/sim/race.ts';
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
    while (!w.finished && t < 400) { w.step({ ...pilot(w), effort: .8 }); w.events.length = 0; t += 1 / 60; assert.ok(Number.isFinite(w.x + w.y + w.z)); }
    console.log(`seed ${seed}: ${t.toFixed(0)} s, ${w.bumps} bumps, score ${w.score.toFixed(0)}`); assert.ok(w.finished, 'seed ' + seed);
  }
});
test('dash is quick, short, and needs a full bar', () => {
  const w = bare(); run(w, 6, () => ({ effort: 1, steer: 0 })); w.step({ effort: 1, steer: 0, dash: true }); let top = 0; for (let i = 0; i < 90; i++) { w.step({ effort: 1, steer: 0, dash: true }); top = Math.max(top, w.rel); }
  console.log('dash top speed', top.toFixed(2)); assert.ok(top > 2.8 && top < 3.6); assert.ok(w.dash <= 0 && w.energy < .5); w.step({ effort: 1, steer: 0, dash: true }); assert.ok(w.dash <= 0, 'no second dash yet');
  run(w, 5.2, () => ({ effort: 1, steer: 0 })); assert.equal(w.energy, 1); w.step({ effort: 1, steer: 0, dash: true }); assert.ok(w.dash > 0);
});
test('races finish, stay close, and can be won or lost', () => {
  const places: number[] = [];
  for (const [skill, dashes] of [[1, true], [1, false], [.75, false], [.5, false]] as [number, boolean][]) {
    const w = new World(7), r = new Race(w); let t = 0;
    while (r.order.length < 4 && t < 300) { const p = pilot(w); w.step({ effort: skill, steer: p.steer, dash: dashes && p.clear < 1.2 }); w.events.length = 0; r.step(); r.rivals.forEach(o => { o.events.length = 0; }); t += 1 / 60; }
    assert.equal(r.order.length, 4, 'all finish'); places.push(r.place); console.log('skill', skill, dashes, r.results().map(x => x.name + ' ' + x.time!.toFixed(0)).join(', '));
  }
  assert.ok(places[0] <= 2); assert.equal(places[3], 4);
});
test('it dives under a fallen tree without touching it, and surfaces after', () => {
  const go = (dive: boolean) => { const w = new World(7); w.rocks = []; w.logs = []; const k = w.trunks[1]; w.x = k.x + k.dx * 2.6; w.z = k.z + 5; let deep = 0, under = false; for (let i = 0; i < 60 * 7; i++) { w.step({ effort: 1, steer: 0, dive: dive && w.z > k.z - 1.2 }); deep = Math.min(deep, w.y); under ||= w.under; } return { w, deep, under, past: w.z < k.z - 1 }; };
  const a = go(true), b = go(false); assert.equal(a.w.bumps, 0); assert.ok(a.past && a.under && a.deep < -.5); assert.ok(!a.w.under && a.w.y > -.1, 'back at the surface'); assert.ok(b.w.bumps > 0, 'without diving it bumps');
});
