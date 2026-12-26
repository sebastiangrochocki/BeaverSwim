import * as T from 'three';
import {ground} from '../sim/river.ts';
import {trunksNear} from '../sim/forest.ts';
import type {World} from '../sim/world.ts';
import {CornerMap} from './corner-map.ts';
import {Lodge} from './lodge.ts';
import {Cutting} from './cutting.ts';
import type {Environment} from './environment.ts';
import type {Habitat} from './habitat.ts';

const id=(name:string)=>document.getElementById(name)!;
const key='riverbound.valley.v1';
export class Roam {
  map=new CornerMap(id('chart') as HTMLCanvasElement);
  cuts:Cutting;
  lodge:Lodge;
  private held=false;
  private pressed=false;
  private timer=0;
  private visited=new Set<string>();
  private hidden=false;
  constructor(private w:World,env:Environment,readonly habitat:Habitat,grain:T.Texture,young:import("./beaver.ts").Beaver){
    this.lodge=new Lodge(w,habitat,grain,young);
    this.cuts=new Cutting(w,env);
    const start=()=>{if(w.roam&&document.body.dataset.state==='play')this.pressed=this.held=true};
    const release=()=>this.held=false;
    const button=id('interact');
    button.onpointerdown=e=>{button.setPointerCapture(e.pointerId);e.preventDefault();start()};
    button.onpointerup=button.onpointercancel=release;
    id('mapToggle').onclick=()=>{this.hidden=!this.hidden;id('chart').hidden=this.hidden};
    addEventListener('keydown',e=>{
      if(e.repeat)return;
      if(e.code==='KeyE')start();
      if(e.code==='KeyN'&&w.roam)id('mapToggle').click();
    });
    addEventListener('keyup',e=>{if(e.code==='KeyE')release()});
    addEventListener('pagehide',()=>this.save());
  }
  save(){
    this.pressed=this.held=false;
    if(this.w.roam)this.write();
  }
  private write(){
    const {x,y,z,yaw,mode,branches,carry,logs,soak}=this.w;
    const data={lodge:this.lodge.save(),version:1,seed:7,player:{x,y,z,yaw,mode,soak},logs,branches,carry,cuts:this.cuts.save(),families:this.habitat.save(),visited:[...this.visited]};
    try{localStorage.setItem(key,JSON.stringify(data))}catch{id('dist').textContent='Saving unavailable'}
  }
  begin(on:boolean){
    const w=this.w;
    w.setRoam(on);this.map.clear();this.visited.clear();this.timer=0;
    id('restart').textContent=on?'Return to river entrance':'Start again';
    this.pressed=this.held=false;
    id('field').hidden=!on;
    let data;
    try{data=on&&JSON.parse(localStorage.getItem(key)||'null')}catch{}
    if(!data||data.version!==1||data.seed!==7||!Number.isFinite(data.player?.x+data.player?.z+data.player?.y+data.player?.yaw)||!Array.isArray(data.branches))data=undefined;
    this.cuts.load(data?.cuts);this.habitat.load(data?.families);
    this.lodge.load(data?.lodge);
    if(data){
      const {x,y,z,yaw,mode,soak}=data.player;
      Object.assign(w,{x,y,z,yaw,mode,soak,branches:data.branches,carry:data.carry});
      w.logs.forEach((l,i)=>Object.assign(l,data.logs?.[i]));
      this.visited=new Set(data.visited);w.rebuildDams();
    }
  }
  returnToEntrance(){
    const w=this.w;
    Object.assign(w,{x:0,y:0,z:0,yaw:0,vx:0,vy:0,vz:0,yawRate:0,mode:'swim',under:false,diving:false,stuck:0,gnawing:false,dash:0});
    this.lodge.index=-1;w.inside=false;this.map.clear();this.save();
  }
  step(input:{effort:number,steer:number}){
    const w=this.w,guide=this.habitat.action(),wood=w.carry||w.nearWood();
    if(this.pressed&&this.lodge.action()){
      this.lodge.use();this.pressed=this.held=false;this.write();return;
    }
    if(w.inside){
      this.lodge.walk(input);this.pressed=false;if(++this.timer%120===0)this.write();return;
    }
    const kit=this.habitat.carrying||guide==='Lift kit';
    const cut=!kit&&!wood&&!guide&&this.held;
    if(this.pressed&&guide&&(kit||!wood))this.habitat.use();
    w.step({...input,use:!kit&&!!wood&&this.pressed,...(cut&&this.cuts.target()?{effort:0,steer:0}:{})});
    this.pressed=false;this.cuts.step(cut);this.habitat.step();
    if(++this.timer%120===0)this.write();
    this.visited.add(Math.floor(w.x/10)+','+Math.floor(w.z/10));
  }
  update(dt:number,frame:number,cam:T.PerspectiveCamera){
    this.habitat.update(dt);
    const w=this.w;if(!w.roam)return;
    id('chart').hidden=w.inside||this.hidden;
    id('mapToggle').hidden=w.inside;
    const t=this.cuts.target();
    const guide=this.habitat.action();
    const label=this.lodge.action()||((guide==='Lift kit'||this.habitat.carrying)?guide:w.carry?(w.carry.drag?'Release log':'Place branch'):w.nearWood()?'Take wood':this.habitat.action()||(t?'Hold to gnaw · '+this.cuts.progress(t)+'%':''));
    id('interact').hidden=!label;
    if(label)id('interact').textContent=(matchMedia('(pointer:coarse)').matches?'':'E   ')+label;
    if(w.inside)return;
    if(!this.hidden&&(frame%5===0||this.timer<6))this.map.update(w,w.trees,w.x,w.z,w.yaw,this.habitat.markers(),this.cuts,this.visited);
    if(cam.position.y<0)return;
    const p=cam.position;
    for(const tree of trunksNear(w.treeBins,w.x,w.z)){
      if(Math.abs(tree.z-w.z)>9)continue;
      const dx=p.x-w.x,dz=p.z-w.z;
      const u=Math.min(1,((tree.x-w.x)*dx+(tree.z-w.z)*dz)/(dx*dx+dz*dz||1));
      if(u>0&&Math.hypot(w.x+u*dx-tree.x,w.z+u*dz-tree.z)<tree.trunk+.15){
        const f=Math.max(.12,u-(tree.trunk+.15)/Math.hypot(dx,dz));
        p.set(w.x+dx*f,w.y+(p.y-w.y)*f+.12,w.z+dz*f);
      }
    }
    p.y=Math.max(p.y,ground(p.x,p.z)+.22);
  }
}
