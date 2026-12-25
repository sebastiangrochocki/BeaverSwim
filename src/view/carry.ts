// Branches on the ground, and the one in the beaver's mouth.
import * as THREE from 'three';
import { ground } from '../sim/river.ts';
import type { World } from '../sim/world.ts';

/** Draws free-swim wood. The mouth mesh is parented to the beaver so it nods with the head. */
export class CarryView {
  group = new THREE.Group();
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
