import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Matrix4, InstancedMesh, CylinderGeometry, MeshStandardMaterial } from 'three';
import { World } from '../src/sim/world.ts';
import { rng,ground } from '../src/sim/river.ts';
import { tryTree } from '../src/sim/forest.ts';
import { Cutting } from '../src/view/cutting.ts';

test('a partial cut resumes, falls once, and restores across mode changes',()=>{
  const rand=rng(38), w=new World();
  const t=Array.from({length:200},()=>tryTree(rand,0)).find(o=>o&&o.sy<7)!;
  const mesh=new InstancedMesh(new CylinderGeometry(),new MeshStandardMaterial(),1);
  const base=new Matrix4().makeTranslation(t.x,t.y,t.z);
  const env={group:new Group(),stems:new Map([[t,{meshes:[mesh],base,index:0}]])};
  w.plant([t]);w.mode='walk';w.roam=true;w.x=t.x;w.z=t.z+.6;
  const cuts=new Cutting(w,env);
  for(let i=0;i<60;i++)cuts.step(true);
  assert.ok(cuts.progress(t)>0&&cuts.progress(t)<100);
  const snapshot=JSON.parse(JSON.stringify(cuts.save()));
  cuts.load();assert.equal(env.group.children.length,0);
  cuts.load(snapshot);
  for(let i=0;i<900;i++)cuts.step(true);
  assert.equal(w.branches.length,2);
  assert.equal(cuts.save()[0].down,true);
  cuts.load(JSON.parse(JSON.stringify(cuts.save())));
  assert.equal(cuts.eligible(t),false);
  assert.equal(new World(7,w).trees[0],t);
  assert.equal(env.group.children.length,1);
});

test('walking away from the river and beyond the original finish never scores or resets',()=>{
  const w=new World();w.setRoam(true);w.free=true;w.mode='walk';
  w.x=29;w.z=-460;w.y=ground(w.x,w.z)+.205;
  for(let i=0;i<300;i++)w.step({effort:.7,steer:0});
  assert.equal(w.mode,'walk');assert.ok(w.s>462);assert.equal(w.finished,false);assert.equal(w.score,0);
});

test('the exposed back dries over 15 seconds at the surface and on shore, and a dive rewets it',()=>{
  const w=new World();
  w.free=w.roam=true;w.soak=1;w.trunks=[];w.rocks=[];w.logs=[];
  const tick=(n:number,dive=false)=>{for(let i=0;i<n;i++)w.step({effort:0,steer:0,dive})};
  tick(450);assert.ok(Math.abs(w.soak-.5)<1e-6);
  tick(450);assert.ok(w.soak<1e-6);
  tick(120,true);assert.ok(w.under);assert.equal(w.soak,1);
  w.mode='walk';w.x=16;w.vy=0;w.y=ground(w.x,w.z)+.205;
  tick(900);assert.equal(w.mode,'walk');assert.ok(w.soak<1e-6);
});
