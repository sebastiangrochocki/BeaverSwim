import * as T from 'three';
import {rng,clamp} from '../sim/river.ts';
import {DT,World} from '../sim/world.ts';
import {territories,type Habitat} from './habitat.ts';
import type {Beaver} from './beaver.ts';

// A separate cutaway pass keeps the chase camera and the near bank outside
// the chamber. The player keeps the same rig and simulation coordinates.
export class Lodge {
  index=-1;
  growth=territories.map(()=>0);
  private room=new T.Scene();
  private nest=new T.Group();
  private cam=new T.PerspectiveCamera(63,1,.04,12);
  private pool:T.Mesh;
  private shadow:T.Mesh;
  private time=0;
  private resting:World;
  constructor(private w:World,private family:Habitat,grain:T.Texture,private young:Beaver){
    this.resting=new World(7,w,true);
    Object.assign(this.resting,{mode:'walk',inside:true,roam:true});
    young.setKit();young.setLayers(4);this.room.add(young.root);
    const R=rng(6184);
    this.room.background=new T.Color(0x150d09);
    this.room.add(this.nest,new T.HemisphereLight(0xffe6c6,0x68432a,.9));
    const sky=new T.PointLight(0xffd294,4.6,4),blue=new T.PointLight(0x87d9ef,.86,2);
    sky.position.set(-.35,1.12,-.41);blue.position.set(0,.35,1.12);
    this.room.add(sky,blue);
    const mud=new T.MeshStandardMaterial({color:0x503322,bumpMap:grain,bumpScale:.09,side:T.DoubleSide});
    // A recessed tunnel facing open water, framed with bent root arches.
    const throat=new T.MeshBasicMaterial({color:0x06100e});
    family.lodges.forEach((g,i)=>{
      const tunnel=new T.Group();
      tunnel.position.set(-territories[i].side*.99,-.48,0);
      tunnel.rotation.y=-territories[i].side*Math.PI/2;
      const hole=new T.Mesh(new T.CircleGeometry(.405,26),throat);
      tunnel.add(hole);
      for(let j=0;j<5;j++){
        const arch=new T.Mesh(new T.TorusGeometry(.396+j*.014,.059,7,24),mud);
        arch.position.z=.09*j;arch.scale.y=.8;tunnel.add(arch);
      }
      tunnel.scale.y=.82;g.add(tunnel);
    });
    const shell=new T.Mesh(new T.SphereGeometry(1.93,42,18,Math.PI,Math.PI,0,Math.PI*.52),mud);
    shell.scale.y=.8;this.nest.add(shell);
    const floor=new T.Mesh(new T.CylinderGeometry(2,2,.1,48),mud);floor.position.y=-.05;this.nest.add(floor);
    this.pool=new T.Mesh(new T.CircleGeometry(.56,50),new T.MeshStandardMaterial({color:0x10333b,roughness:.34,emissive:0x04191e,bumpMap:grain,bumpScale:.19}));
    this.pool.rotation.x=-Math.PI/2;this.pool.position.set(0,.012,1.15);this.nest.add(this.pool);
    const stick=new T.CylinderGeometry(.57,1,1,7,5);
    const pos=stick.attributes.position;
    for(let i=0;i<pos.count;i++){
      const y=pos.getY(i);
      pos.setX(i,pos.getX(i)+Math.sin(y*9)*.26);
      pos.setZ(i,pos.getZ(i)+y*y*1.35);
    }
    stick.computeVertexNormals();
    const bark=new T.MeshStandardMaterial({roughness:.91,bumpMap:grain,bumpScale:.14});
    bark.onBeforeCompile=s=>{
      s.uniforms.detail={value:grain};
      s.fragmentShader='uniform sampler2D detail;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        vec3 sampleBark=texture2D(detail,vBumpMapUv*vec2(4.,.67)).rgb;
        diffuseColor.rgb*=.26+sampleBark.b*.83+sampleBark.r*.25;`);
    };
    const weave=new T.InstancedMesh(stick,bark,3650);
    const obj=new T.Object3D(),up=new T.Vector3(0,1,0),col=new T.Color();
    const point=(a:number,h:number,r:number)=>new T.Vector3(Math.cos(a)*r*Math.cos(h),Math.sin(h)*1.47,Math.sin(a)*r*Math.cos(h));
    for(let i=0;i<weave.count;i++){
      const a=R()*Math.PI*2,h=R()*1.55,r=1.77+R()*.16;
      const straw=i>=1020;
      const start=straw?point(a,0,R()*1.84):point(a,h,r);
      const end=straw?start.clone().add(new T.Vector3(R()*.32-.16,R()*.043,R()*.32-.16)):point(a+R()*.9-.45,h+.17+R()*.55,r);
      const v=end.clone().sub(start),thick=straw?.002+R()*.005:.014+R()**2*.067;
      obj.position.copy(start).lerp(end,.5);
      obj.scale.set(thick,v.length(),thick);
      if(!straw&&obj.position.z>.28&&Math.abs(obj.position.x)<1.12)obj.scale.setScalar(0);
      if(straw&&Math.hypot(obj.position.x,obj.position.z-1.15)<.62)obj.scale.setScalar(0);
      obj.quaternion.setFromUnitVectors(up,v.normalize());obj.updateMatrix();
      weave.setMatrixAt(i,obj.matrix);weave.setColorAt(i,col.setHSL(.055+R()*.05,.32+R()*.22,(straw?.23:.12)+R()*.26));
    }
    this.nest.add(weave);
    const rim=new T.Mesh(new T.TorusGeometry(.56,.045,10,46),mud);
    rim.rotation.x=Math.PI/2;rim.position.copy(this.pool.position);this.nest.add(rim);
    this.shadow=new T.Mesh(new T.PlaneGeometry(.61,1.21),new T.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:'varying vec2 p;void main(){p=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'varying vec2 p;void main(){gl_FragColor=vec4(.04,.019,.01,.84*(1.-smoothstep(.15,.50,length(p))));}'
    }));
    this.shadow.rotation.order='YXZ';this.shadow.rotation.x=-Math.PI/2;this.room.add(this.shadow);
    const shade=new T.Mesh(new T.CircleGeometry(.33,32),new T.MeshBasicMaterial({transparent:true,opacity:.48,color:0x130b04}));
    shade.rotation.x=-Math.PI/2;shade.position.set(-.72,.026,-.72);this.nest.add(shade);
  }
  load(data?:{index:number,growth:number[]}){
    this.index=data&&territories[data.index]?data.index:-1;
    this.growth=territories.map((_,i)=>clamp(data?.growth?.[i]||0,0,8));
    this.family.lodges.forEach((g,i)=>g.scale.setScalar(1+this.growth[i]*.06));
    this.w.inside=this.index>=0;
  }
  save(){return {index:this.index,growth:this.growth}}
  nearby(){
    const w=this.w;
    return territories.findIndex((t,i)=>Math.hypot(t.x-w.x,t.z-w.z)<3.15+.08*this.growth[i]);
  }
  action(){
    if(this.index>=0)return 'Dive out of lodge';
    const i=this.nearby();
    if(i<0||this.family.carrying)return '';
    if(this.w.carry&&this.growth[i]<8)return 'Expand lodge · '+this.growth[i]+'/8';
    return this.w.under?'Enter lodge':'';
  }
  use(){
    const w=this.w;
    if(this.index>=0){
      const t=territories[this.index];this.index=-1;
      Object.assign(w,{x:t.x-t.side*3.1,z:t.z,y:-.54,yaw:-t.side*Math.PI/2,mode:'swim',under:true,inside:false,soak:1});
      w.events.push({type:'dive',power:1});
    }else{
      const i=this.nearby();if(i<0)return;
      if(w.carry){
        this.family.lodges[i].scale.setScalar(1+.06*++this.growth[i]);w.carry=null;
        w.events.push({type:'lay',power:1});return;
      }
      this.index=i;
      const t=territories[i];
      Object.assign(w,{x:t.x,y:.205,z:t.z+.46,yaw:0,under:false,inside:true,mode:'walk',soak:1});
      w.events.push({type:'surface',power:.6});
    }
    this.time=0;w.vx=w.vy=w.vz=w.yawRate=w.rel=w.dash=0;w.diving=false;
  }
  walk(input:{effort:number,steer:number}){
    const w=this.w,t=territories[this.index];w.time+=DT;w.soak=Math.max(0,w.soak-DT/15);
    w.yawRate=input.steer*2.15;w.yaw+=w.yawRate*DT;
    w.rel=w.effort=input.effort*.69;
    w.vx=Math.sin(w.yaw)*w.rel;w.vz=-Math.cos(w.yaw)*w.rel;
    const x=w.x-t.x+w.vx*DT,z=w.z-t.z+w.vz*DT;
    const k=Math.max(1,Math.hypot(x,z)/(1.02+.055*this.growth[this.index]));
    w.x=t.x+x/k;w.z=t.z+Math.min(.62,z/k);
    const dx=w.x-t.x+.72,dz=w.z-t.z+.72,d=Math.hypot(dx,dz);
    if(d>0&&d<.48){w.x+=dx*(.48/d-1);w.z+=dz*(.48/d-1)}w.phase+=w.rel*DT*13;
  }
  render(renderer:T.WebGLRenderer,player:Beaver,dt:number){
    const root=player.root,parent=root.parent!,p=root.position.clone(),t=territories[this.index];
    this.room.add(root);root.position.set(this.w.x-t.x,.205,this.w.z-t.z);
    this.shadow.position.set(root.position.x,.05,root.position.z);this.shadow.rotation.y=-this.w.yaw;
    const k=1+.04*this.growth[this.index];this.nest.scale.set(k,1,k);
    this.time+=dt;
    this.pool.scale.x=1+.012*Math.sin(this.time*5);
    this.cam.aspect=innerWidth/innerHeight;this.cam.fov=this.cam.aspect<1?89:65;this.cam.updateProjectionMatrix();
    this.resting.time+=dt;
    this.young.update(this.resting,new T.Vector3(-.72*k,.123,-.72*k),2.1,dt,0);
    this.cam.position.set(0,1.12,1.84*k);
    this.cam.lookAt(root.position.x*.8,.14,root.position.z*.72);
    renderer.render(this.room,this.cam);
    parent.add(root);root.position.copy(p);
  }
}
