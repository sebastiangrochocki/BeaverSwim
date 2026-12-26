import test from 'node:test';
import assert from 'node:assert/strict';
import { World, DT } from '../src/sim/world.ts';
import { driftWood, useWood } from '../src/sim/wood.ts';
import { ground, current } from '../src/sim/river.ts';
import type { Branch } from '../src/sim/forest.ts';

function bare() {
  const w = new World();
  w.roam = w.free = true;
  w.logs = []; w.rocks = []; w.trunks = [];
  return w;
}
const wood = (x:number,z:number): Branch => ({x,z,len:1,r:.045,yaw:0,vx:0,vz:0,w:0,afloat:true});
const idle = {effort:0, steer:0};
test('carry into the water, drop, drift, recover and carry back', () => {
  const w = bare();
  w.x = 8.6; w.y = ground(w.x,0)+.2; w.mode = 'walk'; w.yaw = -Math.PI/2;
  w.branches.push({...wood(w.x-.2,0),afloat:false});
  w.step({...idle,use:true}); assert.ok(w.carry);
  for (let i=0;i<330;i++) w.step({effort:.8,steer:0});
  assert.equal(w.mode,'swim'); assert.ok(w.carry);
  w.step({...idle,use:true});
  assert.equal(w.carry,null);
  const piece = w.branches[0], z = piece.z;
  w.x = 0;
  for (let i=0;i<240;i++) driftWood(w, DT);
  assert.ok(piece.afloat && piece.z < z-.2 && Math.abs(piece.y!) < .04);
  w.x = piece.x; w.z = piece.z+.4;
  assert.ok(w.nearWood()); w.step({...idle,use:true});
  assert.equal(w.branches.length,0); assert.ok(w.carry);
});
test('heavy pieces drag and oversized timber cannot be collected', () => {
  const w = bare();
  w.branches.push({...wood(0,0),len:4},{...wood(.1,.3),len:1.75});
  useWood(w);
  assert.ok(w.carry?.drag);
  assert.equal(w.branches[0].len,4); assert.equal(w.nearWood(),false);
});
test('three pieces against a rock form a dam, removal releases the unsupported span', () => {
  const w = bare(); w.x = 4;
  w.rocks.push({x:-1,z:0,r:.5,h:.4,kind:0,rot:0});
  w.branches.push(wood(.05,0),wood(1,.04),wood(1.95,.06));
  for (let i=0;i<100;i++) driftWood(w, DT);
  assert.equal(w.dams.length,1);
  assert.ok(w.waterRise(1,1)>.05 && w.waterRise(1,-2)===0);
  assert.ok(w.flowAt(1,1).speed<current(1,1).speed);
  const save = bare(); save.rocks=w.rocks; save.branches=JSON.parse(JSON.stringify(w.branches));
  save.rebuildDams(); assert.deepEqual(save.dams,w.dams);
  w.x = .1; useWood(w);
  assert.equal(w.dams.length,0); assert.ok(w.branches.every(b=>!b.anchored));
});
test('floating branches remain bounded after crossing and contacting the animal', () => {
  const w = bare();
  w.branches.push({...wood(.25,.05),vx:-1},{...wood(-.4,.15),vx:1,yaw:1});
  for (let i=0;i<1800;i++) driftWood(w, DT);
  for (const b of w.branches) {
    assert.ok(Number.isFinite(b.x+b.z+b.yaw+b.y!));
    assert.ok(Math.abs(b.y!)<.04 && Math.abs(b.w)<.5);
  }
});
test('a grounded drop settles onto the slope and sleeps until collected', () => {
  const w = bare();
  w.x = 11; w.mode = 'walk'; w.y = ground(w.x,w.z)+.21;
  w.carry = {len:1,r:.04}; useWood(w);
  const piece = w.branches[0], start = piece.y!;
  for (let i=0;i<60;i++) driftWood(w, DT);
  assert.ok(!piece.afloat && piece.y! < start && piece.y! >= ground(piece.x,piece.z));
  const settled = {...piece};
  for (let i=0;i<60;i++) driftWood(w, DT);
  assert.deepEqual(piece,settled);
  useWood(w);
  assert.equal(w.branches.length,0);
});
test('Free Swim wood actions cannot alter a run', () => {
  const w = bare();
  w.setRoam(false);
  w.step({...idle,use:true});
  assert.equal(w.nearWood(),false); assert.equal(w.carry,null);
  assert.equal(w.waterRise(0,0),0); assert.deepEqual(w.flowAt(0,0),current(0,0));
});

test('connected wood stops surface passage but allows dives underneath',()=>{
  const w=bare();
  w.rocks.push({x:-1,z:0,r:.5,h:.4,kind:0,rot:0});
  w.branches=[.05,1,1.95].map(x=>({...wood(x,0),anchored:true}));
  w.rebuildDams();w.x=1;w.z=.15;w.vz=-1;
  driftWood(w,DT);assert.ok(w.z>.30);assert.equal(w.vz,0);
  w.under=true;w.z=.15;driftWood(w,DT);assert.equal(w.z,.15);
});
