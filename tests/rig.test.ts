import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Bone,SkinnedMesh,Vector3} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {posePaddle} from '../src/view/paddle.ts';
import {Forelimb} from '../src/view/cradle.ts';

async function animal(){
  const glb=await readFile(new URL('../src/assets/castor.glb',import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'');
  const skin=scene.getObjectByName('Pelt') as SkinnedMesh;
  const bones:Record<string,Bone>={};
  for(const bone of skin.skeleton.bones)bones[bone.name]=bone;
  return {scene,skin,bones};
}

test('the exported paddle shares a connected surface with the torso',async()=>{
  const {skin}=await animal();
  const g=skin.geometry,p=g.attributes.position,index=g.index!;
  const adjacent=Array.from({length:p.count},()=>new Set<number>());
  let tip=0;
  for(let i=0;i<index.count;i+=3){
    for(let j=0;j<3;j++){
      const a=index.getX(i+j),b=index.getX(i+(j+1)%3);
      // Sample the last full ring. The tiny end cap has its own UV island.
      if(p.getZ(a)<.77&&p.getZ(a)>p.getZ(tip))tip=a;
      adjacent[a].add(b);
      adjacent[b].add(a);
    }
  }
  assert.ok(p.getZ(tip)>.75);
  const component=new Set([tip]);
  for(const v of component)for(const n of adjacent[v])component.add(n);
  assert.ok([...component].some(i=>p.getZ(i)<-.4),'tip must reach muzzle through shared edges');
});

test('paddle breaks the surface, then flattens and dips on the return stroke',async()=>{
  const {scene,bones,skin}=await animal();
  const p=skin.geometry.attributes.position;
  let tip=0;
  for(let i=1;i<p.count;i++)if(p.getZ(i)>p.getZ(tip))tip=i;
  scene.position.y=-.079;
  scene.rotation.x=.11;
  function elevation(phase:number){
    posePaddle(bones,0,1,0,0,.11,0,phase,1,0);
    scene.updateMatrixWorld(true);
    return skin.localToWorld(skin.getVertexPosition(tip,new Vector3())).y;
  }
  assert.ok(elevation(0)>.045);
  assert.ok(Math.abs(elevation(Math.PI/2))<.022);
  assert.ok(elevation(Math.PI)<-.015);
});

test('both wrists reach around the kit and the Blender preview tracks the runtime solve',async()=>{
  const {scene,bones:b}=await animal();
  const {adult}=JSON.parse(await readFile(new URL('../tools/cradle_pose.json',import.meta.url),'utf8'));
  b.Pelvis.rotation.x=.97;
  b.Pelvis.position.z=.003;
  b.Brood.position.set(0,.075,-.217);
  const arm=new Forelimb();
  posePaddle(b,1,0,1,0,0,0,0,0,0);
  for(const [side,sign] of [['L',-1],['R',1]] as const){
    const hand=b['Wrist'+side];
    arm.solve(b['Shoulder'+side],b['Elbow'+side],hand,b.Brood,sign,1);
    scene.updateMatrixWorld(true);
    const target=b.Thorax.localToWorld(b.Brood.position.clone().add(new Vector3(.089*sign,.048,-.068)));
    assert.ok(hand.getWorldPosition(new Vector3()).distanceTo(target)<.002);
  }
  for(const key of ['Caudal','Blade0','Blade1','Blade2','ShoulderL','ShoulderR','ElbowL','ElbowR','WristL','WristR']){
    const bone=b[key];
    const pose=[...bone.position.toArray(),...bone.quaternion.toArray(),...bone.scale.toArray()];
    assert.ok(pose.every((v,i)=>Math.abs(v-adult[key][i])<.0001),key);
  }
});
