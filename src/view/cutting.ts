import * as T from 'three';
import {Gnaw,hinge} from './gnaw.ts';
import { ground, segDist } from '../sim/river.ts';
import { DT, type World } from '../sim/world.ts';
import { trunksNear, type TreeSpot } from '../sim/forest.ts';
import type { Environment } from './environment.ts';

type Cut = { id:number, damage:number, angle:number, speed:number, yaw:number, down:boolean };
export class Cutting {
  private cuts = new Map<TreeSpot,Cut>();
  private scars = new Map<TreeSpot,Gnaw>();
  private bounce = new Map<TreeSpot,number>();
  private w:World;
  private env:Pick<Environment,'group'|'stems'>;
  constructor(w:World,env:Pick<Environment,'group'|'stems'>){this.w=w;this.env=env}
  save(){return [...this.cuts.values()]}
  load(data:Cut[]=[]){
    for(const [t,g] of this.scars){g.dispose();this.transform(t,new T.Matrix4())}
    this.scars.clear();this.bounce.clear();this.cuts.clear();
    for(const c of data){
      const t=this.w.trees[c.id]; if(!t)continue;
      this.cuts.set(t,c);this.draw(t,c);
    }
  }
  eligible(t:TreeSpot){return t.sy<8 && !this.cuts.get(t)?.angle}
  target(){
    const w=this.w;
    if(w.mode!=='walk'||w.carry)return;
    let best:TreeSpot|undefined,dist=1.05;
    for(const t of trunksNear(w.treeBins,w.x,w.z)){
      const d=Math.hypot(w.x-t.x,w.z-t.z);
      if(d<dist&&this.eligible(t)){best=t;dist=d}
    }
    return best;
  }
  progress(t:TreeSpot){return Math.floor((this.cuts.get(t)?.damage||0)*100)}
  step(held:boolean){
    const w=this.w,t=held?this.target():undefined;
    w.gnawing=!!t;
    if(t){
      const yaw=Math.atan2(t.x-w.x,w.z-t.z);
      const turn=yaw-w.yaw;
      w.yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*.18;
      w.yawRate=w.vx=w.vz=0;
      const d=.45+t.trunk;
      w.x+=(t.x-Math.sin(yaw)*d-w.x)*.12;w.z+=(t.z+Math.cos(yaw)*d-w.z)*.12;
      if(Math.cos(turn)>.98){
      const c=this.cuts.get(t)??{id:w.trees.indexOf(t),damage:0,angle:0,speed:0,yaw,down:false};
      this.cuts.set(t,c);c.yaw=yaw;
      const duration=1.5+230*t.trunk*t.trunk;
      const prev=Math.floor(c.damage*duration*4);
      c.damage=Math.min(1,c.damage+DT/duration);
      if(Math.floor(c.damage*duration*4)>prev)w.events.push({type:'gnaw',power:.6});
      if(c.damage===1){c.angle=.035;c.speed=.18;w.events.push({type:'crack',power:1})}
      this.draw(t,c,Math.floor(c.damage*duration*4)>prev||c.damage===1);
      }
    }
    for(const [tree,c] of this.cuts){
      const scar=this.scars.get(tree)!;
      scar.visible=Math.hypot(w.x-tree.x,w.z-tree.z)<68;
      scar.tick(DT);
      const age=this.bounce.get(tree);
      if(age!==undefined){
        if(age>=.48)this.bounce.delete(tree);
        else this.bounce.set(tree,age+DT);
        this.draw(tree,c);
      }
      if(!c.angle)continue;
      const dx=Math.sin(c.yaw),dz=-Math.cos(c.yaw),h=tree.sy*.94;
      if(!c.down){
        // Uniform rod pivoted at the bite. Stop on first sampled bed or rock contact.
        c.speed+=1.5*9.81/h*Math.sin(c.angle)*DT;c.angle+=c.speed*DT;
        for(let l=.6;l<=h;l+=.27){
          const x=tree.x+dx*l*Math.sin(c.angle),z=tree.z+dz*l*Math.sin(c.angle);
          const y=tree.y+.39+l*Math.cos(c.angle)-tree.trunk*(1-l/h);
          if(c.angle<1.88 && y>Math.max(0,ground(x,z))&&!w.rocks.some(r=>y<r.h&&Math.hypot(x-r.x,z-r.z)<r.r))continue;
          c.down=true; this.bounce.set(tree,0); w.events.push({type:'timber',power:1});
          for(const side of [-1,1]){
            const bx=tree.x+dx*.92+side*dz*.47,bz=tree.z+dz*.92-side*dx*.47;
            w.branches.push({x:bx,z:bz,yaw:c.yaw+side*.4,len:side<0?1:1.85,r:side<0?.035:.065,afloat:ground(bx,bz)<0,vx:0,vz:0,w:0});
          }
          break;
        }
        this.draw(tree,c);
      }
      if(c.down&&Math.abs(tree.z-w.z)<10 && w.mode==='walk'){
        const reach=h*Math.sin(c.angle);
        const d=segDist(w.x,w.z,tree.x,tree.z,tree.x+dx*reach,tree.z+dz*reach);
        if(d.d<.2+tree.trunk&&d.d>0){
          const dir=Math.sign((w.x-tree.x)*dz-(w.z-tree.z)*dx);
          w.x+=dir*dz*(.2+tree.trunk-d.d); w.z-=dir*dx*(.2+tree.trunk-d.d);
        }
      }
    }
  }
  private transform(t:TreeSpot,m:T.Matrix4,custom=false){
    const s=this.env.stems.get(t)!;m.multiply(s.base);
    for(const mesh of s.meshes){
      // The scar replaces the entire original trunk. Both needle LODs
      // retain their original world transform relative to the hinge.
      const hide=custom&&mesh===s.meshes.at(-1);
      mesh.setMatrixAt(s.index,hide?new T.Matrix4().makeScale(0,0,0):m);
      mesh.instanceMatrix.needsUpdate=true;
    }
  }
  private draw(t:TreeSpot,c:Cut,burst=false){
    let g=this.scars.get(t);
    if(!g){
      g=new Gnaw(t,c.id);this.scars.set(t,g);this.env.group.add(g);
      g.carve(c.damage,c.yaw,false);
    }
    g.carve(c.damage,c.yaw,burst);
    const axis=new T.Vector3(-Math.cos(c.yaw),0,-Math.sin(c.yaw));
    const elapsed=this.bounce.get(t);
    const rebound=elapsed===undefined?0:.043*Math.abs(Math.sin(elapsed*13.09))*Math.exp(-elapsed*7);
    const rot=new T.Matrix4().makeRotationAxis(axis,c.angle-rebound);
    g.pose(rot);
    const pivot=new T.Vector3(t.x,t.y+hinge,t.z);
    const m=new T.Matrix4().makeTranslation(pivot).multiply(rot)
      .multiply(new T.Matrix4().makeTranslation(pivot.negate()));
    this.transform(t,m,true);
  }
}
