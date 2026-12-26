// Branches on the ground, and the one in the beaver's mouth.
import * as THREE from 'three';
import { ground, rng } from '../sim/river.ts';
import type { World } from '../sim/world.ts';

/** Draws free-swim wood. The mouth mesh is parented to the beaver so it nods with the head. */
export class CarryView {
  group = new THREE.Group();
  private dams?:World['dams'];
  private brush?:THREE.InstancedMesh;
  private willow=new THREE.CylinderGeometry(.52,1,1,6);
  private twigs=new THREE.MeshStandardMaterial({roughness:.72});
  private rebuildBrush(w:World){
    if(this.dams===w.dams)return;
    this.dams=w.dams;
    if(this.brush){this.brush.removeFromParent();this.brush.dispose();this.brush=undefined}
    const pieces=w.dams.flatMap(d=>d.pieces);
    if(!pieces.length)return;
    const mesh=this.brush=new THREE.InstancedMesh(this.willow,this.twigs,pieces.length*19);
    const twig=new THREE.Object3D(),color=new THREE.Color(),up=new THREE.Vector3(0,1,0);
    let i=0;
    for(const b of pieces){
      const R=rng(Math.round(b.x*117+b.z*591));
      for(let j=0;j<19;j++){
        const along=(R()-.5)*b.len,cross=(R()-.5)*.24;
        const x=b.x+along*Math.cos(b.yaw)+cross*Math.sin(b.yaw),z=b.z-along*Math.sin(b.yaw)+cross*Math.cos(b.yaw);
        const angle=b.yaw+(R()-.5)*1.6;
        twig.position.set(x,Math.max(ground(x,z),w.waterRise(x,z))+(b.stack??0)+R()*.18-.055,z);
        twig.quaternion.setFromUnitVectors(up,new THREE.Vector3(Math.cos(angle),R()*.94-.47,-Math.sin(angle)).normalize());
        const r=.009+R()*.018;
        twig.scale.set(r,.25+R()*.58,r);twig.updateMatrix();
        mesh.setMatrixAt(i,twig.matrix);mesh.setColorAt(i++,color.setHSL(.055+.05*R(),.25+.22*R(),.12+.27*R()));
      }
    }
    mesh.castShadow=mesh.receiveShadow=true;this.group.add(mesh);
  }
  private pool: THREE.Mesh[] = [];
  private held: THREE.Mesh;
  private dry = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88 });
  private wet = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .43, color: 0xc3b7ab });
  private grip = new THREE.Vector3();
  private inverse = new THREE.Quaternion();
  constructor(private geo: THREE.BufferGeometry, private mouth: THREE.Object3D) {
    this.held = new THREE.Mesh(geo, this.dry); this.held.castShadow = true; this.held.visible = false;
    mouth.add(this.held);
  }
  update(w: World, time: number) {
    this.rebuildBrush(w);
    let count = 0;
    if (w.roam) for (const b of w.branches) {
      if (Math.abs(b.x-w.x)>64 || Math.abs(b.z-w.z)>64) continue;
      if (!this.pool[count]) {
        const mesh = new THREE.Mesh(this.geo,this.dry);
        mesh.castShadow = mesh.receiveShadow = true;
        this.group.add(mesh); this.pool.push(mesh);
      }
      const m = this.pool[count++];
      m.visible = true;
      m.material = b.afloat ? this.wet : this.dry;
      const y = b.y ?? (b.afloat ? w.waterRise(b.x,b.z) : ground(b.x,b.z)+b.r*.75);
      m.position.set(b.x, y, b.z);
      m.rotation.set(b.afloat && !b.anchored ? Math.sin(time*.8+b.z)*.08 : .04, b.yaw, b.pitch ?? 0, 'YZX');
      m.scale.set(b.len / 3, b.r / .165, b.r / .165);
    }
    for (let i=count; i<this.pool.length; i++) this.pool[i].visible=false;
    const c = w.carry;
    this.held.visible = !!c && w.roam;
    if (!c) return;
    this.held.material = w.mode==='swim' ? this.wet : this.dry;
    this.held.scale.set(c.len / 3, c.r / .165, c.r / .165);
    const yaw = c.yaw ?? -w.yaw;
    let pitch = 0;
    if (c.drag) {
      const p = this.mouth.getWorldPosition(this.grip);
      const x = p.x + Math.cos(yaw)*c.len*.92, z = p.z - Math.sin(yaw)*c.len*.92;
      const height = Math.max(ground(x,z)+c.r,w.waterRise(x,z));
      pitch = Math.atan2(height-p.y, c.len*.92);
    }
    this.held.rotation.set(0,yaw,pitch,'YZX');
    this.held.quaternion.premultiply(this.mouth.getWorldQuaternion(this.inverse).invert());
    this.held.position.set(c.drag ? c.len*.42 : 0,0,0).applyQuaternion(this.held.quaternion);
  }
}
