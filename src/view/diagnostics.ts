import * as T from 'three';
import { ground } from '../sim/river.ts';
import { trunksNear } from '../sim/forest.ts';
import type { World } from '../sim/world.ts';

// Only allocate diagnostics when the overlay is enabled. Never block on GPU work.
export class Diagnostics {
  private ext;
  private pending?: WebGLQuery;
  private timing=false;
  private gpu='—';
  private line=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:0x9dffcf,depthTest:false,transparent:true,opacity:.8}));
  private vertices=new T.BufferAttribute(new Float32Array(24000),3);
  constructor(private gl:WebGL2RenderingContext,scene:T.Scene){
    this.ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.line.geometry.setAttribute('position',this.vertices);
    this.line.frustumCulled=false;this.line.renderOrder=900;this.line.visible=false;
    scene.add(this.line);
  }
  begin(){
    const g=this.gl,e=this.ext;
    if(!e)return;
    if(this.pending&&g.getQueryParameter(this.pending,g.QUERY_RESULT_AVAILABLE)){
      this.gpu=g.getParameter(e.GPU_DISJOINT_EXT)?'—':(g.getQueryParameter(this.pending,g.QUERY_RESULT)/1e6).toFixed(2)+' ms';
      g.deleteQuery(this.pending);this.pending=undefined;
    }
    if(!this.pending){
      this.pending=g.createQuery()??undefined;
      if(this.pending){g.beginQuery(e.TIME_ELAPSED_EXT,this.pending);this.timing=true}
    }
  }
  end(){
    if(this.timing){this.gl.endQuery(this.ext!.TIME_ELAPSED_EXT);this.timing=false}
    return this.gpu;
  }
  draw(w:World,mouth:T.Object3D,on:boolean){
    this.line.visible=on;
    if(!on)return;
    let n=0;
    const ring=(x:number,y:number,z:number,r:number)=>{
      for(let i=0;i<16&&n+2<=this.vertices.count;i++){
        for(const a of [i*Math.PI/8,(i+1)*Math.PI/8])this.vertices.setXYZ(n++,x+r*Math.cos(a),y,z+r*Math.sin(a));
      }
    };
    ring(w.x,w.y,w.z,.22);
    const p=mouth.getWorldPosition(new T.Vector3());ring(p.x,p.y,p.z,.045);
    for(const t of trunksNear(w.treeBins,w.x,w.z))if(Math.hypot(w.x-t.x,w.z-t.z)<8)ring(t.x,t.y+.22,t.z,t.trunk);
    for(const b of w.branches)if(Math.hypot(w.x-b.x,w.z-b.z)<9){
      for(let i=-2;i<=2;i++)ring(b.x+i*b.len*.25*Math.cos(b.yaw),b.y??0,b.z-i*b.len*.25*Math.sin(b.yaw),b.r);
    }
    for(const r of w.rocks)if(Math.hypot(w.x-r.x,w.z-r.z)<10)ring(r.x,r.h,r.z,r.r);
    for(let z=-50;z<530;z+=64)if(Math.abs(z-w.z)<40)
      for(let i=-15;i<15&&n+2<=this.vertices.count;i++)for(const x of [w.x+i,w.x+i+1])this.vertices.setXYZ(n++,x,ground(x,z)+.08,z);
    this.vertices.needsUpdate=true;this.line.geometry.setDrawRange(0,n);
  }
}
