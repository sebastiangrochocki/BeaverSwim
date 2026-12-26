import * as THREE from 'three';
import { clamp, ground } from '../sim/river.ts';

/** Follow camera: close behind the animal and low over the water, on damped springs. */
export class CameraRig {
  cam = new THREE.PerspectiveCamera(46, 1, .08, 900); yaw = 0; private pos = new THREE.Vector3(); private tgt = new THREE.Vector3(); private lead = 0; private ready = false;
  orbit = 0; pitch = 0; zoom = 1; private o = 0; private p = 0; private idle = 9; cinematic = false; private t = 0; private side=0;private land=0;private cradle=0; sub = 0; get under() { return this.cam.position.y < 0; }
  drag(dx: number, dy: number) { this.orbit = clamp(this.orbit - dx * .005, -2.9, 2.9); this.pitch = clamp(this.pitch + dy * .003, -.3, .75); this.idle = 0; }
  snap() { this.ready = false; this.orbit = this.pitch = 0; }
  update(p: THREE.Vector3, yaw: number, yawRate: number, speed: number, dt: number, diving = false, roam=false, gnaw=false,land=false,holding=false) {
    this.t += dt; const k = (r: number) => 1 - Math.exp(-r * dt); this.idle += dt; if (this.idle > 2.5) { this.orbit *= 1 - k(1.4); this.pitch *= 1 - k(1.4); }
    if (!this.ready) this.yaw = yaw; this.yaw += (yaw - this.yaw) * k(2.4); this.lead += (clamp(yawRate, -1, 1) * .22 - this.lead) * k(1.8);
    this.o += (this.orbit - this.o) * k(9); this.p += (this.pitch - this.p) * k(9);
    this.land+=((land?1:0)-this.land)*k(4);
    this.cradle+=((holding?1:0)-this.cradle)*k(4);
    this.side+=((holding?2.45-.52*clamp(speed*3,0,1):gnaw?1.15:0)-this.side)*k(3.8);
    const tall = this.cam.aspect < 1 ? 1.28 : 1, a = this.yaw + this.side + this.o + (this.cinematic ? Math.sin(this.t * .11) * 1.15 : 0), d = ((roam?1.78-.48*this.cradle:1.14) + .11 * speed) * this.zoom * tall, h = ((roam?1.06-.30*this.land-.33*this.cradle:.55) + this.p * 1.5) * this.zoom * tall * (this.cinematic ? .62 : 1);
    const want = new THREE.Vector3(p.x - Math.sin(a) * d, Math.max(p.y, -.05) + h, p.z + Math.cos(a) * d); const bed = ground(want.x, want.z); this.sub += ((diving && bed < -.55 ? 1 : 0) - this.sub) * k(diving ? 7 : 6); const below = diving && bed < -.55;
    if (below) { want.x += Math.sin(a) * d * .10; want.z -= Math.cos(a) * d * .10; want.y = clamp(p.y + .13 + this.p * .5, bed + .17, -.17); } else want.y = Math.max(want.y, bed + .35, .16);
    const ahead = (roam?.18:1) * Math.cos(this.o+this.side)*(1-this.cradle)+.06*this.cradle, look = new THREE.Vector3(p.x + Math.sin(this.yaw + this.lead) * ahead, (below ? p.y + .16 : Math.max(p.y, -.12) + .20+.115*this.land-.175*this.cradle) - this.p * .1, p.z - Math.cos(this.yaw + this.lead) * ahead);
    if (!this.ready) { this.pos.copy(want); this.tgt.copy(look); this.ready = true; } this.pos.lerp(want, k(7)); this.tgt.lerp(look, k(9));
    this.cam.position.copy(this.pos); this.cam.lookAt(this.tgt); const fov = (this.cam.aspect < 1 ? 58 : 46) + Math.min(speed, 2) * 2 + Math.max(0, speed - 2) * 7 + this.sub * 9; if (Math.abs(this.cam.fov - fov) > .02) { this.cam.fov += (fov - this.cam.fov) * k(2); this.cam.updateProjectionMatrix(); }
  }
}
