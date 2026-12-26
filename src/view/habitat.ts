import * as THREE from 'three';
import { centre, clamp, ground, halfWidth, rng, segDist } from '../sim/river.ts';
import { trunksNear } from '../sim/forest.ts';
import { DT, World } from '../sim/world.ts';
import { Beaver } from './beaver.ts';
import type { makeTextures } from './common.ts';

type Point = { x: number; z: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
export const territories = [[13, 1], [238, -1], [427, 1]].map(([s, side]) => ({
  x: centre(s) + side * (halfWidth(s) - .45), z: -s, side,
}));


// Outer poles lean into a core of mud and brush. Shorter sticks cross the
// long ones at irregular angles. Each lodge costs two draws before shadows.
function lodge(seed: number, pole: THREE.BufferGeometry, bark: THREE.Material, mud: THREE.Material) {
  const rand = rng(seed), group = new THREE.Group();
  const mound = new THREE.IcosahedronGeometry(1, 4), p = mound.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const f = 1 + .06 * Math.sin(x * 13 + y * 7) * Math.sin(z * 9 - y * 15);
    p.setXYZ(i, x * f * 1.27, y * f * 1.18 - .19, z * f * 1.32);
  }
  mound.computeVertexNormals();
  const core = new THREE.Mesh(mound, mud), sticks = new THREE.InstancedMesh(pole, bark, 312);
  const object = new THREE.Object3D(), axis = new THREE.Vector3(0, 1, 0), tint = new THREE.Color();
  for (let i = 0; i < sticks.count; i++) {
    const a = i * 2.4 + rand() * .28, h = rand(), r = Math.sqrt(1 - h * h) * (1.29 + .11 * rand());
    const c = Math.cos(a), s = Math.sin(a), t = (rand() - .5) * (i < 90 ? 1.45 : 4.8);
    const normal = new THREE.Vector3(c * r, h * 1.5, s * r).normalize();
    const tangent = new THREE.Vector3(-s, 0, c).cross(normal).applyAxisAngle(normal, t);
    const size = i < 90 ? .029 + rand() * .035 : .011 + rand() * .02;
    object.position.set(c * r, h * 1.23 - .16, s * r);
    object.scale.set(size, i < 90 ? .92 + rand() * .65 : .41 + rand() * .64, size);
    object.quaternion.setFromUnitVectors(axis, tangent); object.updateMatrix();
    sticks.setMatrixAt(i, object.matrix);
    sticks.setColorAt(i, tint.setHex(rand() < .18 ? 0xb59a72 : 0x856446).multiplyScalar((.4 + rand()) * (.42 + h * .65)));
  }
  core.castShadow = core.receiveShadow = sticks.castShadow = sticks.receiveShadow = true;
  group.add(core, sticks); group.visible = false;
  return group;
}

/** Separate controls for the kit, sharing the adult's animation inputs only.
 * Territories are far enough apart to reuse one visible rig. */
export class Habitat {
  private kit: Beaver;
  private actor: World;
  readonly lodges: THREE.Group[] = [];
  private pos = new THREE.Vector3();
  private seed = 0;
  private families = territories.map(() => ({
    x: 0, z: 0, yaw: 0, phase: 0, seen: false, met: false, following: false, returning: false, held:false,
  }));
  private active = -1;
  private relatives: {body:Beaver, actor:World, phase:number}[] = [];
  private lift = 0;
  private callIn = 1;
  private heldAt = new THREE.Vector3();
  private pickup = new THREE.Vector3();
  private pickupYaw=0;
  get carrying(){ return !!this.families[this.active]?.held; }
  constructor(scene: THREE.Scene, geo: (n:string) => THREE.BufferGeometry, node: (n:string) => THREE.Object3D,
    tex: ReturnType<typeof makeTextures>, private world: World, private player: Beaver) {
    this.actor = new World(7, world, true);
    this.actor.roam = this.actor.free = true;
    this.kit = new Beaver(geo, node, tex, {fur: 1.16});
    for(const scale of [.91,.70]){
      const body=new Beaver(geo,node,tex,{fur:scale+.09});
      body.root.scale.setScalar(scale); body.root.visible=false; body.setLayers(3);
      scene.add(body.root);
      const actor=new World(7,world,true);
      actor.free=actor.roam=true;
      this.relatives.push({body,actor,phase:0});
    }
    this.kit.setKit();this.kit.root.scale.setScalar(.435); this.kit.root.visible = false; scene.add(this.kit.root);
    const pole = new THREE.CylinderGeometry(.63, 1, 1, 6);
    const bark = new THREE.MeshStandardMaterial({roughness:.79});
    const mud = new THREE.MeshStandardMaterial({color:0x493725, roughness:.97, bumpMap:tex.grain, bumpScale:.06});
    territories.forEach((home, i) => {
      const group = lodge(971 + i, pole, bark, mud);
      group.position.set(home.x, 0, home.z); this.lodges.push(group); scene.add(group);
    });
    this.load(undefined);
  }
  save() { return { seed: this.seed, families: this.families.map(f => ({...f})) }; }
  mirror(on:boolean){
    if(this.kit.root.visible)this.kit.mirror(on);
    for(const {body} of this.relatives)if(body.root.visible)body.mirror(on);
  }
  get swimmers() {
    const active=this.relatives.filter(r=>r.body.root.visible).map(r=>r.actor);
    if(this.kit.root.visible&&!this.carrying)active.unshift(this.actor);
    return this.world.roam?active:[];
  }
  load(data?: ReturnType<Habitat['save']>) {
    this.seed = data?.seed ?? Math.floor(Math.random() * 0x7fffffff);
    const rand = rng(this.seed); this.active = -1;
    this.lift=this.player.cradle=0; this.callIn=1;
    this.families = territories.map(({x,z,side}, i) => {
      const saved = data?.families?.[i];
      if (saved && Number.isFinite(saved.x + saved.z + saved.phase + saved.yaw)) return {...saved};
      return {x:x-side*(2.2+rand()), z:z+rand()*2-1, yaw:-side*1.57, phase:rand()*15,
        seen:false, met:false, following:false, returning:false, held:false};
    });
  }
  markers() {
    const points: (Point & {kind:'lodge'|'kit'})[] = [];
    this.families.forEach((f,i) => {
      if (f.seen) points.push({...territories[i],kind:'lodge'});
      if (f.met && distance(f,this.world)<26) points.push({x:f.x,z:f.z,kind:'kit'});
    });
    return points;
  }
  action() {
    const f = this.families[this.active], w = this.world;
    if (!w.roam || !f || w.carry || w.under) return '';
    if(f.held)return 'Set kit down';
    if(w.mode==='walk' && distance(f,w)<1.45 && distance(w,territories[this.active])<19.9)return 'Lift kit';
    if (f.following) return 'Let kit return';
    if (distance(f,w)>2.25 || w.dash>0 || Math.abs(w.rel)>1.65) return '';
    return 'Guide kit';
  }
  use() {
    if (!this.action()) return;
    const f = this.families[this.active];
    this.world.events.push({type:'kit',power:.85}); this.callIn=4;
    if(f.held){f.held=false;f.following=false;f.returning=true;return}
    if(this.action()==='Lift kit'){
      this.pickup.set(f.x,this.actor.y,f.z);this.pickupYaw=f.yaw;
      f.held=true;f.following=false;f.returning=false;return}
    f.following = !f.following; f.returning = !f.following;
  }

  step() {
    const w = this.world;
    if (!w.roam) return;
    const i = territories.findIndex(home => distance(w,home)<38);
    if(this.carrying&&this.active!==i){
      const f=this.families[this.active]; f.held=false; f.returning=true;this.lift=this.player.cradle=0;
    }
    if (i<0) { this.active = -1; return; }
    const home = territories[i], f = this.families[i], a = this.actor;
    const radius=1.36*this.lodges[i].scale.x;
    const d = distance(w,home), near = distance(w,f), at = distance(f,home);
    if (d<24) f.seen = true;
    if (near<7) f.met = true;
    if (d<radius+.22 && w.y>-.51) {
      const nx = d ? (w.x-home.x)/d : -home.side, nz = d ? (w.z-home.z)/d : 0;
      const closing = Math.min(0,nx*w.vx+nz*w.vz);
      w.x = home.x+nx*(radius+.22); w.z = home.z+nz*(radius+.22);
      w.vx -= closing*nx; w.vz -= closing*nz;
    }
    if (i!==this.active) {
      for(const [j,r] of this.relatives.entries()){
        r.phase=this.seed%31+j*Math.PI;
        r.actor.x=home.x-home.side*(radius+1+j);r.actor.z=home.z+(j?2:-2);
        r.actor.y=0;r.actor.yaw=0;
      }
      if(f.held)this.lift=this.player.cradle=1;
      this.active = i; a.rel = a.phase = a.yawRate = 0;
      a.y = Math.max(0,ground(f.x,f.z)+.084);
    }
    this.familyStep(home,radius);
    if(near<9&&!w.under&&(this.callIn-=DT)<=0){
      this.callIn=6+Math.random()*8;
      w.events.push({type:Math.random()<.75?'kit':'churr',power:1-near/10});
    }
    if(f.held&&(w.mode==='swim'||w.carry||d>20||near>3)){
      f.held=false;f.following=d<=18&&!w.carry;f.returning=!f.following;
    }
    this.lift=clamp(this.lift+(f.held?1:-1)*DT*1.85,0,1);
    this.player.cradle=this.lift*this.lift*(3-2*this.lift);
    if(f.held){
      // Walk slowly and brace the hind legs while the forepaws are occupied.
      w.vx*=.85;w.vz*=.85;w.yawRate*=.91;
      f.x=w.x+.51*Math.sin(w.yaw);f.z=w.z-.51*Math.cos(w.yaw);
      f.yaw=w.yaw;
      a.x=f.x;a.z=f.z;a.yaw=f.yaw;a.time+=DT;a.mode='walk';
      a.rel=a.effort=a.yawRate=0;a.y=w.y-.10;
      return;
    }
    if (f.following && (near>5.5 || d>18 || w.under || w.dash>0 || w.carry)) {
      f.following = false; f.returning = true;
    }
    if (f.returning && at<2.8) f.returning = false;
    f.phase += DT;
    // A sheltered circuit alternating between shallows and the water's edge.
    const u = f.phase*.32;
    let x = home.x-home.side*(1.55+1.24*Math.cos(u)), z = home.z+2.6*Math.sin(u);
    let speed = Math.sin(f.phase*.67)>.65 ? 0 : .58;
    if (f.following) {
      x = w.x; z = w.z;
      speed = clamp((near-.84)*2.1,0,1.88);
    } else if (f.returning || w.dash>0 && near<3) {
      x = home.x-home.side*2; z = home.z; speed = .94;
    } else if (near<1.75) {
      x = w.x; z = w.z; speed = 0;
    }
    const len = Math.hypot(x-f.x,z-f.z) || 1;
    let dx = (x-f.x)/len, dz = (z-f.z)/len;
    speed = Math.min(speed,len*1.7);
    // Project any overlap out first. Add a tangential bias to navigate
    // around a blocker rather than repeatedly turning straight into it.
    const avoid = (px:number,pz:number,r:number) => {
      const m = Math.hypot(f.x-px,f.z-pz);
      if (m>r+.46) return;
      const nx = m ? (f.x-px)/m : 1, nz = m ? (f.z-pz)/m : 0;
      if (m<r) { f.x += nx*(r-m); f.z += nz*(r-m); }
      const into = Math.max(0,-dx*nx-dz*nz), k = clamp((r+.46-m)/.46,0,1)*into;
      const side = dz*nx-dx*nz>=0 ? 1 : -1;
      dx += k*(nx*1.26-nz*side); dz += k*(nz*1.26+nx*side);
    };
    avoid(home.x,home.z,radius+.17);
    if (!w.under && near<.54) avoid(w.x,w.z,.53);
    for (const rock of w.rocks) if (Math.abs(f.z-rock.z)<2) avoid(rock.x,rock.z,rock.r+.15);
    for (const t of trunksNear(w.treeBins,f.x,f.z)) avoid(t.x,t.z,t.trunk+.15);
    const avoidWood = (l: Point & {yaw:number;len:number;r:number}) => {
      if (Math.abs(f.z-l.z)>l.len*.5+l.r+.65) return;
      const ax = Math.cos(l.yaw)*l.len*.5, az = -Math.sin(l.yaw)*l.len*.5;
      const p = segDist(f.x,f.z,l.x-ax,l.z-az,l.x+ax,l.z+az);
      avoid(p.cx,p.cz,l.r+.15);
    };
    w.logs.forEach(avoidWood);
    w.branches.forEach(avoidWood);
    const angle = Math.atan2(dx,-dz)-f.yaw, turn = Math.atan2(Math.sin(angle),Math.cos(angle));
    a.yawRate = clamp(turn*5,-3,3); f.yaw += DT*a.yawRate;
    a.rel += (speed*Math.max(0,Math.cos(turn))-a.rel)*.1;
    f.x += Math.sin(f.yaw)*a.rel*DT; f.z -= Math.cos(f.yaw)*a.rel*DT;
    a.x = f.x; a.z = f.z; a.yaw = f.yaw;
    const g = ground(f.x,f.z), water = w.waterRise(f.x,f.z);
    a.mode = g>water-(a.mode==='walk'?.13:.09) ? 'walk' : 'swim';
    a.time += DT;
    a.effort = Math.min(1,a.rel*1.2);
    a.phase += DT*6.28*(a.mode==='walk' ? 3.8*a.rel : .38+1.46*a.effort);
    a.soak = a.mode==='swim'?1:Math.max(0,a.soak-DT*.05);
    const target = Math.max(g+.084,water+.005*Math.sin(f.phase*2.7));
    a.y += (target-a.y)*.32;
  }
  private familyStep(home:typeof territories[number],radius:number){
    const w=this.world;
    for(const [i,r] of this.relatives.entries()){
      const a=r.actor;
      r.phase+=DT*(i?.27:.16);
      const tx=home.x-home.side*(radius+1.4+.88*Math.cos(r.phase)), tz=home.z+(i?3.3:5.2)*Math.sin(r.phase);
      const angle=Math.atan2(tx-a.x,a.z-tz)-a.yaw;
      a.yawRate=clamp(Math.atan2(Math.sin(angle),Math.cos(angle))*3,-2,2);
      a.yaw+=a.yawRate*DT;
      a.rel=Math.min(.91,Math.hypot(tx-a.x,tz-a.z))*(.55+.45*Math.cos(angle));
      a.x+=Math.sin(a.yaw)*a.rel*DT;a.z-=Math.cos(a.yaw)*a.rel*DT;
      const avoid=(p:Point,span:number)=>{
        const d=distance(a,p);
        if(d>0&&d<span){a.x+=(a.x-p.x)*(span/d-1);a.z+=(a.z-p.z)*(span/d-1)}
      };
      avoid(home,radius+.28);avoid(this.actor,.62);
      if(!w.under)avoid(w,.87);
      if(i)avoid(this.relatives[0].actor,.78);
      for(const rock of w.rocks)if(Math.abs(a.z-rock.z)<3)avoid(rock,rock.r+.24);
      a.effort=a.rel;a.time+=DT;a.phase+=DT*(3+4*a.rel);
      a.y=w.waterRise(a.x,a.z)+.007*Math.sin(a.phase*.63);
    }
  }

  update(dt:number) {
    const w = this.world;
    this.lodges.forEach((group,i) => { group.visible = w.roam && distance(w,territories[i])<75; });
    const f = this.families[this.active];
    const visible = w.roam && !!f && distance(w,f)<26;
    for(const {body,actor} of this.relatives){
      body.root.visible=w.roam&&this.active>=0&&distance(actor,w)<23;
      if(body.root.visible){
        body.setLayers(distance(w,actor)<5 ? 4 : 2);
        body.update(actor,this.pos.set(actor.x,actor.y,actor.z),actor.yaw,dt,actor.yawRate*.25);
      }
    }
    this.kit.root.visible = visible;
    if (!visible) return;
    this.kit.setLayers(distance(w,f)<5 ? 7 : 2);
    this.pos.set(f.x,this.actor.y,f.z);
    const k=this.player.cradle;
    let yaw=f.yaw;
    if(this.carrying&&k<1){
      this.pos.copy(this.pickup);
      const delta=this.pickupYaw-yaw;
      yaw+=(1-k)*Math.atan2(Math.sin(delta),Math.cos(delta));
    }
    if(k>0){
      this.player.cradlePoint(this.heldAt);
      this.pos.lerp(this.heldAt,k);
    }
    this.kit.nestled=k;
    this.kit.update(this.actor,this.pos,yaw,dt,clamp(this.actor.yawRate*.32,-1,1));
  }
}
