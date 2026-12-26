import * as T from 'three';
import { ground, rng } from '../sim/river.ts';
import type { TreeSpot } from '../sim/forest.ts';

export const hinge=.39;
const count=56, flakes=118;
const grain=new T.MeshStandardMaterial({vertexColors:true,roughness:.92,side:T.DoubleSide});
grain.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec3 woodPos;\n'+shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nwoodPos=position;');
  shader.fragmentShader='varying vec3 woodPos;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    float theta=atan(woodPos.x,woodPos.z);
    float ridge=theta*33.+1.8*sin(woodPos.y*19.+theta*5.)+.6*sin(woodPos.y*86.+theta*7.);
    float stria=.58*sin(ridge)+.31*sin(ridge*2.+theta*25.)+.24*sin(ridge*7.);
    float crossgrain=sin(length(woodPos.xz)*560.+sin(theta*13.)*.8);
    diffuseColor.rgb*=1.+mix(.40*stria,.16*stria+.09*crossgrain,smoothstep(.18,.48,diffuseColor.r));`);
};
const chipMat=new T.MeshStandardMaterial({roughness:.82,side:T.DoubleSide});
// Bent wafer with chipped corners, visible edge and a lighter freshly split face.
const chip=new T.BufferGeometry();
chip.setAttribute('position',new T.Float32BufferAttribute([
  -.45,0,-.55, .28,-.05,-.42, .5,0,.2, .26,.14,.56, -.41,.08,.42, -.14,-.07,0
],3));
chip.setIndex([0,5,1,1,5,2,2,5,3,3,5,4,4,5,0]);
chip.computeVertexNormals();

function shell(rows:number){
  const g=new T.BufferGeometry(),indices:number[]=[];
  for(let j=0;j<rows-1;j++)for(let i=0;i<count;i++){
    const a=j*count+i,b=j*count+(i+1)%count;
    indices.push(a,a+count,b,b,a+count,b+count);
  }
  g.setIndex(indices);
  for(const name of ['position','color'])g.setAttribute(name,new T.Float32BufferAttribute(new Float32Array(rows*count*3),3));
  const mesh=new T.Mesh(g,grain);
  mesh.castShadow=mesh.receiveShadow=true;
  return mesh;
}

type Flake={id:number,age:number,duration:number,origin:T.Vector3,velocity:T.Vector3,spin:number};
export class Gnaw extends T.Group {
  private foot=shell(15);
  private bole=shell(18);
  private debris=new T.InstancedMesh(chip,chipMat,flakes);
  private rest:T.Matrix4[]=[];
  private flying:Flake[]=[];
  private stage=-1;
  private planted=false;
  private obj=new T.Object3D();
  private seed:number;
  private t:TreeSpot;
  constructor(t:TreeSpot,id:number){
    super();
    this.t=t;this.seed=id+182;
    this.position.set(t.x,t.y+hinge,t.z);
    this.add(this.foot,this.bole,this.debris);
    const rand=rng(this.seed);
    for(let i=0;i<flakes;i++){
      const a=rand()*Math.PI*2,r=t.trunk*(1+rand()*.45)+rand()**2*.56;
      const x=Math.cos(a)*r,z=Math.sin(a)*r;
      const o=this.obj,L=.022+rand()**2*.064;
      o.scale.set(L*(.24+rand()*.42),L*.67,L);
      o.rotation.set((rand()-.5)*.8,rand()*6.28,(rand()-.5)*.8);
      o.position.set(x,ground(t.x+x,t.z+z)-this.position.y+.023+rand()*.019,z);
      o.updateMatrix();this.rest.push(o.matrix.clone());
      this.debris.setMatrixAt(i,o.matrix);
      this.debris.setColorAt(i,new T.Color(i%6===0?0x77543b:0xe8b776).multiplyScalar(.48+rand()*.62));
    }
    this.debris.receiveShadow=true;
    this.debris.boundingSphere=new T.Sphere(new T.Vector3(),2.5);
  }
  dispose(){
    this.removeFromParent();this.foot.geometry.dispose();this.bole.geometry.dispose();this.debris.dispose();
  }
  // Opposed bite faces share a torn heartwood profile. The near side opens
  // first, then the notch works around to the far side as the stem yields.
  carve(progress:number,yaw:number,burst:boolean){
    const stage=Math.ceil(progress*48);
    if(stage!==this.stage){
      this.stage=stage;
      this.profile(this.foot.geometry,-1,progress,yaw);
      this.profile(this.bole.geometry,1,progress,yaw);
    }
    const n=Math.floor(flakes*progress);
    if(!this.planted){this.debris.count=n;this.planted=true}
    else if(burst){
      const first=this.debris.count;
      this.debris.count=n;
      const rand=rng(this.seed+first*3);
      for(let i=first;i<n;i++){
        const a=yaw+(i%2?1:-1)*(.35+rand()*.86);
        const origin=new T.Vector3(-Math.sin(yaw)*this.t.trunk+Math.sin(a-yaw)*Math.cos(yaw)*this.t.trunk*.8,
          .025*rand(),Math.cos(yaw)*this.t.trunk+Math.sin(a-yaw)*Math.sin(yaw)*this.t.trunk*.8);
        const duration=.24+rand()*.32;
        // Solve for a deterministic landing on terrain so a reload leaves the same pile.
        const velocity=new T.Vector3().setFromMatrixPosition(this.rest[i]).sub(origin).divideScalar(duration);
        velocity.y+=4.905*duration;
        this.flying.push({id:i,age:0,spin:rand()*25+7,
          origin,velocity,duration});
      }
    }
  }
  tick(dt:number){
    if(!this.flying.length)return;
    const o=this.obj;
    for(let i=this.flying.length-1;i>=0;i--){
      const f=this.flying[i],s=f.age+=dt;
      o.position.copy(f.origin).addScaledVector(f.velocity,s);
      o.position.y-=4.905*s*s;
      o.scale.setFromMatrixScale(this.rest[f.id]);
      o.rotation.set(s*f.spin,f.id+s*4,s*f.spin*.72);
      if(s>=f.duration){
        this.debris.setMatrixAt(f.id,this.rest[f.id]);
        this.flying.splice(i,1);
      }else{
        o.updateMatrix();this.debris.setMatrixAt(f.id,o.matrix);
      }
    }
    this.debris.instanceMatrix.needsUpdate=true;
  }
  pose(rotation:T.Matrix4){this.bole.quaternion.setFromRotationMatrix(rotation)}
  private profile(g:T.BufferGeometry,sign:number,p:number,yaw:number){
    const rand=rng(this.seed),r=this.t.trunk;
    const pos=g.attributes.position,col=g.attributes.color;
    const bark=new T.Color(0x806454),wood=new T.Color(0xf1bd7c),core=new T.Color(0xb27b44);
    const c=new T.Color();
    for(let i=0;i<count;i++){
      const a=i/count*Math.PI*2, x=Math.cos(a),z=Math.sin(a);
      const facing=.5+.5*(z*Math.cos(yaw)-x*Math.sin(yaw));
      const split=(rand()-.5)*.048+(i%7===1?.035:0);
      const d=Math.min(1,p**(1.7-1.13*facing));
      const furrow=.94+.09*rand()+.04*Math.sin(a*9);
      const reach=(.014+r*1.04*Math.sqrt(d))*(.8+rand()*.4);
      const taper=.18+.06*Math.sin(a*5)+rand()*.09;
      const groove=.55+.47*rand();
      for(let j=0;j<pos.count/count;j++){
        let radius=1,h=0;
        if(j===0){
          radius=0;h=0;c.copy(core);
        }else if(j<=8){
          const q=(j-1)/7;
          radius=1-d*(1-taper)*(1-q**.78)+.042*rand()*d;
          h=split*d*(1-q)+sign*q*reach;
          c.copy(wood).lerp(core,(1-q)*.35).multiplyScalar(.61+.36*rand()+.15*Math.sin(i*3.1));
        }else{
          const q=(j-9)/(pos.count/count-10);
          h=sign*(reach+.004+q*((sign>0?this.t.sy*.97-hinge:.62)-reach));
          radius=sign>0?1-.91*q**.72:1+q*.5*(1+Math.sin(7*a));
          c.copy(bark).multiplyScalar(groove*(.48+.79*rand())*(sign<0?1-.62*q:1));
        }
        const idx=j*count+i;
        pos.setXYZ(idx,x*radius*r*furrow,h,z*radius*r*furrow);
        col.setXYZ(idx,c.r,c.g,c.b);
      }
    }
    pos.needsUpdate=col.needsUpdate=true;g.computeVertexNormals();g.computeBoundingSphere();
  }
}
