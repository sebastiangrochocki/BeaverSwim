import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import castorUrl from '../assets/castor.glb?inline';

import { paddleSkin, posePaddle } from './paddle.ts';
import { Forelimb } from './cradle.ts';
import { guardHairs, makeCoat, tips } from './coat.ts';
let coat:THREE.DataTexture;
let castor: THREE.Group;
let guards:THREE.BufferGeometry;
let shellGeometry:THREE.BufferGeometry;
export async function loadWildlife() {
  coat=makeCoat();
  const bytes = Uint8Array.from(atob(castorUrl.split(',')[1]), c=>c.charCodeAt(0));
  castor = (await new GLTFLoader().parseAsync(bytes.buffer,'')).scene;
  const skin=(castor.getObjectByName('Pelt') as THREE.SkinnedMesh).geometry;
  guards=guardHairs(skin);
  // Share the vertex buffers but skip the bare paddle in every fur draw.
  shellGeometry=new THREE.BufferGeometry();
  for(const [name,attr] of Object.entries(skin.attributes))shellGeometry.setAttribute(name,attr);
  const index=skin.index!, fur:number[]=[];
  for(let i=0;i<index.count;i+=3){
    const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
    if(Math.min(skin.attributes.position.getZ(a),skin.attributes.position.getZ(b),skin.attributes.position.getZ(c))<.494)fur.push(a,b,c);
  }
  shellGeometry.setIndex(fur);
}
import * as THREE from 'three';
import { clamp, ground } from '../sim/river.ts';
import type { World } from '../sim/world.ts';

type Geo = (n: string) => THREE.BufferGeometry;
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

/** The beaver: model parts from tools/build_models.py, posed every frame from the simulation. */
export class Beaver {
  root = new THREE.Group(); mouth = new THREE.Group(); private pose = new THREE.Group(); private p: Record<string, THREE.Group> = {}; private shells: THREE.InstancedMesh[] = [];
  private u = { layers: { value: 18 }, lean: { value: new THREE.Vector3() }, soak: { value: 0 }, clk: { value: 0 }, yw: { value: new THREE.Vector2(1, 0) } }; private tail = { b: { value: new THREE.Vector2() } };
  private roll = 0; private look = 0; private nod = 0; private pomV = new THREE.Vector2(); private pomP = new THREE.Vector2(); private nextBlink = 3; private glance = 0; private walkK = 0; private divK = 0; private lastV = 0; private tb = new THREE.Vector2();
  constructor(geo: Geo, node: (n: string) => THREE.Object3D, private tex: { grain: THREE.Texture }, private look_: { hat?: number[]; fur?: number } = {}) {
    this.root.add(this.pose); const at = (n: string, parent: THREE.Object3D, rel?: THREE.Vector3) => { const g = new THREE.Group(); g.position.copy(node(n).position); if (rel) g.position.sub(rel); parent.add(g); return this.p[n] = g; };
    const HP = node('head').position; const body = at('body', this.pose), head = at('head', this.pose);
    this.fur(geo('body'), body, .019, 350); this.fur(geo('head'), head, .011, 430);
    const add = (n: string, parent: THREE.Object3D, m: THREE.Material) => { const k = new THREE.Mesh(geo(n), m); k.castShadow = k.receiveShadow = true; parent.add(k); return k; };
    add('face', head, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .18 }));
    this.mouth = new THREE.Group(); this.mouth.position.set(0, -.06, -.22); head.add(this.mouth);
    const hat = new THREE.Group(); head.add(hat); this.p.hat = hat; add('hat', hat, this.cloth()); const pom = at('pom', hat, HP); add('pom', pom, this.cloth());
    add('tail', at('tail', this.pose), this.tailMat());
    for (const n of ['hindL', 'hindR', 'foreL', 'foreR']) add(n, at(n, this.pose), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5 }));
  }
  private wildlife?: THREE.Group;
  private hairs?:THREE.SkinnedMesh;
  private wildLayers: THREE.SkinnedMesh[] = [];
  private bones: Record<string, THREE.Bone> = {};
  private helper?: THREE.SkeletonHelper;
  private kit = false;
  private bite = 0;
  private stride = 0;
  private furWet = 0;
  cradle=0;
  nestled=0;
  private reach=new Forelimb();
  cradlePoint(out:THREE.Vector3){
    return this.bones.Brood?.getWorldPosition(out)??out.copy(this.root.position);
  }
  setKit() { this.kit = true; this.root.scale.setScalar(.55); }
  debugBones(on: boolean) {
    if (this.wildlife && on && !this.helper) {
      const h = this.helper = new THREE.SkeletonHelper(this.wildlife);
      (h.material as THREE.Material).depthTest = false;
      h.renderOrder = 500;
      // The helper already supplies the model's world transform.
      this.root.parent?.add(h);
    }
    if (this.helper) this.helper.visible = on;
  }
  private initWild() {
    const rig = this.wildlife = clone(castor) as THREE.Group;
    this.pose.add(rig);
    rig.traverse(o => {
      if (o instanceof THREE.Bone) this.bones[o.name] = o;
      if (o instanceof THREE.SkinnedMesh) o.castShadow = o.receiveShadow = true;
    });
    const feet = rig.getObjectByName('Feet') as THREE.SkinnedMesh;
    const leather = (feet.material as THREE.MeshStandardMaterial).clone();
    leather.color.setScalar(.85);
    leather.roughness=.76;
    feet.material=leather;
    const pelt = rig.getObjectByName('Pelt') as THREE.SkinnedMesh;
    // The paddle is part of the skin. Blend scale relief and roughness
    // across the same strip where the shell layers taper to zero length.
    pelt.material = paddleSkin(this.tex.grain);
    const hairs=this.hairs=pelt.clone(false);
    hairs.name='Guard hairs';
    hairs.geometry=guards;
    hairs.material=tips(this.u.soak,this.kit);
    hairs.frustumCulled=hairs.castShadow=false;
    pelt.parent!.add(hairs);
    // Reuse the game's fur function. Each layer shares geometry and bone matrices.
    const shells = this.shells[0].material as THREE.MeshStandardMaterial;
    for (let i=0;i<12;i++) {
      const layer = pelt.clone(false), m = layer.material = shells.clone();
      layer.geometry=shellGeometry;
      if(this.kit)m.color.set(0xffe6c9).multiplyScalar(1.75);
      layer.castShadow = false;
      layer.frustumCulled = false;
      m.onBeforeCompile = (shader, renderer) => {
        shells.onBeforeCompile(shader, renderer);
        shader.uniforms.guardIndex={value:i};
        shader.vertexShader = 'uniform float guardIndex;\n'+shader.vertexShader.replace('float(gl_InstanceID)', 'guardIndex')
          .replaceAll('0.0190','(0.0130*(1.-smoothstep(.392,.493,position.z)))');
        shader.fragmentShader=shader.fragmentShader.replace('if(vL>reach)discard;',
          'if(vL>reach*(1.-smoothstep(.415,.491,vP.z+warp.b*.025))) discard;');
      };
      m.customProgramCacheKey = () => 'guardHair';
      this.wildLayers.push(layer);
      pelt.parent!.add(layer);
    }
    this.bones.Grip.add(this.mouth);
    this.mouth.rotation.x = Math.PI/2;
    this.mouth.position.set(0,0,0);
    if (this.kit) {
      this.bones.Skull.scale.setScalar(1.24);
      this.bones.Blade0.scale.y = .79;
      this.bones.Pelvis.scale.y = .92;
    } else this.bones.Skull.scale.setScalar(1.055);
  }
  private animateWild(w:World, dt:number, yaw:number, walk:number, effort:number) {
    this.tail.b.value.set(0,0); const B=this.bones, swim=1-walk;
    // The simulation tracks the water surface. Settle the rump and lift the neck
    // independently so the nostrils and carried branch stay above the surface.
    const surface=swim*(1-this.divK);
    this.pose.position.y-=.091*surface;
    this.pose.rotation.x+=.076*surface;
    const c=this.cradle, baby=this.nestled;
    // Counter-rotate the head as the haunches roll under the chest.
    // Pitch the kit about its own belly rather than hanging it from the nose.
    this.pose.rotation.x=this.pose.rotation.x*(1-baby)*(1-.78*c)+1.38*baby;
    this.pose.rotation.z*=1-.8*Math.max(c,baby);
    this.pose.position.y*=1-baby;
    const gnaw = w.gnawing;
    this.bite=damp(this.bite,gnaw?1:0,10,dt);
    const bite=this.bite, chew=Math.sin(w.time*19), hold=w.carry?1:0;
    this.furWet=w.soak;
    this.u.soak.value=this.furWet;
    const layers=this.kit?Math.min(7,this.shells[0].count):Math.min(12,this.shells[0].count);
    this.u.layers.value=layers;
    this.hairs!.visible=layers>6;
    this.wildLayers.forEach((m,i)=>m.visible=i<layers);
    const skin = (this.wildlife!.getObjectByName('Pelt') as THREE.SkinnedMesh).material as THREE.MeshStandardMaterial;
    skin.color.setScalar((this.kit?1.12:.72)-.27*this.furWet);
    skin.roughness=.91-.34*this.furWet;
    const moving = clamp(Math.abs(w.rel)*4,0,1);
    this.stride+=dt*(this.kit?w.rel:Math.hypot(w.vx,w.vz))*walk*2*Math.PI/.36/this.root.scale.x;
    const breathing=.011*Math.sin(w.time*2.7);
    const groom=(1-baby)*(1-c)*walk*(1-moving)*(1-bite)*(1-hold)*clamp((Math.sin(w.time*.5)-.86)*10,0,1);
    B.Pelvis.rotation.x=.97*c-.08*baby;
    B.Pelvis.position.z=-.03+.033*c;
    B.Lumbar.rotation.x=.105*c;
    B.Back.rotation.x=-.06*c+breathing+.13*bite+.075*groom;
    B.Thorax.rotation.x=-.19*c;
    B.Thorax.position.y=.085-.015*c;
    B.Brood.position.set(0,.075,-.217);
    B.Neck.position.y=.055-.012*c-.012*baby;
    B.Neck.rotation.x=-.375*c-.66*baby+.115*surface+.1*bite+.10*hold*surface-.13*hold*walk-.19*groom;
    B.Skull.rotation.set(-.325*c-.65*baby+this.p.head.rotation.x*.74*(1-baby)*(1-c)-.14*surface+.20*hold*surface+bite*(chew*.084-.19)-.18*groom,
      this.roll*.5*(1-baby),this.look*(1-bite)*(1-hold*.8)*(1-c)*(1-baby)-.10*c+.58*baby);
    B.Jaw.rotation.x=-.04*hold-.16*(1+chew)*bite;
    for (const [side,sign] of [['L',-1],['R',1]] as const) {
      const phi=w.phase+(sign>0 ? Math.PI*(1-this.divK):0);
      const paddle=Math.sin(phi)*Math.min(1,effort*1.6);
      const hip=B['Hip'+side], heel=B['Heel'+side], arm=B['Shoulder'+side], paw=B['Wrist'+side];
      const step=Math.sin(this.stride)*moving*sign;
      const lift=Math.cos(this.stride)*moving*sign;
      // Local +Y points forward. Unfold the ankle during the backward power stroke.
      hip.rotation.x=(-1.18+paddle*.58)*swim+step*.67*walk-.97*c-.98*baby;
      heel.rotation.x=(-.84-.35*Math.cos(phi))*swim-step*.67*walk-.33*baby;
      heel.scale.x=1-.28*Math.max(0,Math.cos(phi))*swim;
      const elbow=B['Elbow'+side];
      arm.rotation.set(-1.05*swim-step*.72*walk+1.23*bite+groom*(1.55+.25*Math.sin(w.time*11))-.77*baby,0,0);
      elbow.rotation.set(-.12*swim-.45*baby,0,0);
      paw.rotation.set(step*.72*walk-.56*bite-.48*baby,0,0);
      const height=(f:number,r:number)=>w.inside?0:ground(w.x+Math.sin(yaw)*f+Math.cos(yaw)*r,w.z-Math.cos(yaw)*f+Math.sin(yaw)*r);
      const contact=(f:number,r:number)=>clamp(height(f,r)-w.y+.20*this.root.scale.x-f*this.pose.rotation.x-r*this.roll,-.044,.044);
      hip.position.x=sign*(.115-.031*swim+.024*c);
      const footZ=-.03-.033*c+walk*(1-baby)*(contact(-.16,sign*.16)+.043*Math.max(0,lift)-.035*step*step);
      const flex=.97*c, footY=-.005+.036*c;
      hip.position.y=footY*Math.cos(flex)+footZ*Math.sin(flex);
      hip.position.z=footZ*Math.cos(flex)-footY*Math.sin(flex);
      arm.position.set(sign*.124,.049,.008+(1-c)*(1-baby)*walk*(contact(.22,sign*.14)+.03*Math.max(0,-lift)-.035*step*step));
      if(c>0)this.reach.solve(arm,elbow,paw,B.Brood,sign,c);
    }
    posePaddle(B,walk,surface,c,baby,this.pose.rotation.x,w.y-w.waterRise(w.x,w.z),w.phase,effort,w.yawRate);
  }
  private fur(g: THREE.BufferGeometry, parent: THREE.Object3D, len: number, dens: number) {
    // skin
    const base = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }); base.color.setScalar(.30 * (this.look_.fur ?? 1)); const skin = new THREE.Mesh(g, base); skin.castShadow = true; skin.receiveShadow = true; parent.add(skin);
    // shells: the same surface pushed out in thin layers, each keeping only the hairs that reach that high
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, side: THREE.FrontSide }); m.color.setScalar(this.look_.fur ?? 1);
    m.onBeforeCompile = s => { Object.assign(s.uniforms, this.u); s.uniforms.coat={value:coat}; s.uniforms.grain = { value: this.tex.grain };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float layers,soak,clk;uniform vec3 lean;varying vec3 vP;varying float vL;varying vec3 vWp;').replace('#include <begin_vertex>', `#include <begin_vertex>
        float L=(float(gl_InstanceID)+1.)/layers;vL=L;vP=position;float py=(modelMatrix*vec4(position,1.)).y;float wl=.018;float wt=max(.77*soak,(1.-smoothstep(wl-.05,wl+.05,py))*smoothstep(-.05,.01,py));float sub=1.-smoothstep(-.04,.0,py);
        vec3 comb=vec3(0.,-.35,1.);comb=normalize(comb-normal*dot(comb,normal)+vec3(1e-4));float cl=sin(position.x*42.+position.z*9.+sin(position.y*26.+position.z*17.));
        transformed+=normal*L*${len.toFixed(4)}*mix(1.,.60,wt)*(1.+.28*cl)+(comb*(.95+.5*cl)+lean)*L*L*${len.toFixed(4)}*1.15;transformed+=sub*L*L*.010*vec3(sin(clk*3.1+position.z*22.),sin(clk*2.3+position.x*30.),.6);`);
      s.vertexShader=s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D coat;varying vec3 vP;varying float vL;varying vec3 vWp;uniform sampler2D grain;uniform float soak;uniform vec2 yw;vec3 tuft;
`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Comb in rest space so the grain follows the skin through every pose.
        float around=atan(vP.x,vP.y+.018)/6.2831853;
        vec2 uvF=vec2(around*1.,vP.z*.94);
        vec3 warp=texture2D(grain,uvF*.83).rgb-.5;
        uvF.x+=.014*warp.b+.003*sin(vP.z*31.+vP.x*15.);
        uvF.y+=.023*warp.r;
        vec3 locks=texture2D(coat,uvF).rgb;
        vec3 hair=texture2D(coat,uvF*vec2(3.,2.12)+vec2(.31,.18)).rgb;
        float air=smoothstep(-.045,.016,vWp.y);
        float wetK=max(soak,1.-smoothstep(.004,.033,vWp.y+warp.b*.034));
        float strand=mix(locks.b,hair.b,.61);
        float reach=.22+.52*strand+.46*hair.b+.15*warp.b;
        if(vL>reach)discard;
        tuft=vec3(locks.r-.5,.10*(hair.b-.5),locks.g-.5);
        diffuseColor.rgb*=(.37+1.12*pow(vL,.8))*(.28+1.17*strand+.50*warp.b);
        diffuseColor.rgb*=mix(vec3(1.),vec3(.42,.37,.31),wetK)*mix(.63,1.,air);
        diffuseColor.rgb*=mix(vec3(1.),vec3(1.45,1.22,1.06),smoothstep(.58,.93,hair.b));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.85,.51,wetK)+.18*(.5-strand);')
      .replace('#include <normal_fragment_maps>', '{vec3 tw=vec3(tuft.x*yw.x-tuft.z*yw.y,tuft.y,tuft.x*yw.y+tuft.z*yw.x);normal=normalize(normal+mat3(viewMatrix)*tw*(.46+.38*wetK));}')
      // warm light scattering through the hair tips at the outline
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {float rim=pow(1.-max(dot(normalize(vViewPosition),normal),0.),2.6);reflectedLight.directDiffuse+=(diffuseColor.rgb*2.2+vec3(.05,.026,.009))*vec3(1.,.70,.42)*rim*vL*1.5*smoothstep(-.25,.5,normal.y);}`); };
    m.customProgramCacheKey = () => 'fur' + dens; const im = new THREE.InstancedMesh(g, m, 24); const I = new THREE.Matrix4(); for (let i = 0; i < 24; i++) im.setMatrixAt(i, I); im.frustumCulled = false; im.receiveShadow = true; parent.add(im); this.shells.push(im);
  }
  private cloth() {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92 });
    m.onBeforeCompile = s => { s.uniforms.grain = { value: this.tex.grain }; s.uniforms.dye = { value: new THREE.Vector3(...(this.look_.hat ?? [.52, .012, .016])) }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;uniform sampler2D grain;uniform vec3 dye;')
        .replace('#include <color_fragment>', `#include <color_fragment>\nfloat wh=step(.3,diffuseColor.g);diffuseColor.rgb=mix(dye,diffuseColor.rgb,wh);float gg=texture2D(grain,vP.xy*9.+vP.z*7.).b;diffuseColor.rgb*=mix(.72+.5*gg,.62+.62*gg,wh);`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n{float rim=pow(1.-max(dot(normalize(vViewPosition),normal),0.),2.2);reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.,.74,.5)*rim*.9;}`); };
    m.customProgramCacheKey = () => 'cloth'; return m;
  }
  private tailMat() {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .38 });
    m.onBeforeCompile = s => { s.uniforms.bend = this.tail.b;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 bend;varying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;float k=max(position.z,0.);transformed.y+=bend.y*k*k*3.;transformed.x+=bend.x*k*k*3.;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;vec4 hx(vec2 p){vec2 s=vec2(1.,1.732);vec4 c=floor(vec4(p,p-vec2(.5,1.))/s.xyxy)+.5;vec4 h=vec4(p-c.xy*s,p-(c.zw+.5)*s);return dot(h.xy,h.xy)<dot(h.zw,h.zw)?vec4(h.xy,c.xy):vec4(h.zw,c.zw+.5);}')
        .replace('#include <color_fragment>', '#include <color_fragment>\nvec4 hq=hx(vP.xz*vec2(125.,95.));float hd=max(abs(hq.x),dot(abs(hq.xy),vec2(.5,.866)));float sc=smoothstep(.0,.05,vP.z);diffuseColor.rgb*=mix(1.,mix(1.35,.45,smoothstep(.36,.5,hd)*smoothstep(.3,.8,abs(vNormal.y)+.35)),sc);')
        .replace('#include <normal_fragment_maps>', 'normal=normalize(normal+mat3(viewMatrix)*vec3(hq.x,0.,hq.y)*.55*sc);'); };
    m.customProgramCacheKey = () => 'tail'; return m;
  }
  mirror(on: boolean) { if(this.hairs)this.hairs.visible=!on&&this.u.layers.value>6; this.shells.forEach(s => s.visible = !on); this.wildLayers.forEach((s,i)=>s.visible=!on && i<this.u.layers.value); }
  setLayers(n: number) { this.u.layers.value = n; this.shells.forEach(s => s.count = n); }

  update(w: World, pos: THREE.Vector3, yaw: number, dt: number, steer: number) {
    const swim = w.mode === 'swim', P = this.p, ph = w.phase; this.u.soak.value = w.soak; this.u.clk.value = w.time; this.u.yw.value.set(Math.cos(yaw), Math.sin(yaw)); this.divK = damp(this.divK, w.under || w.diving ? 1 : 0, 5, dt); const dv = this.divK, burst = w.dash > 0 ? 1 : 0; this.walkK = damp(this.walkK, swim ? 0 : 1, 5, dt); const k = this.walkK, s = 1 - k, eff = clamp(w.effort + burst * .5, 0, 1.4);
    this.root.position.copy(pos); this.root.rotation.set(0, -yaw, 0);
    // on land, follow the slope of the ground from nose to tail
    const fx = Math.sin(yaw), fz = -Math.cos(yaw), hf = ground(pos.x + fx * .22, pos.z + fz * .22), hb = ground(pos.x - fx * .22, pos.z - fz * .22), pitchG = w.inside?0:Math.atan2(hf - hb, .44);
    this.roll = damp(this.roll, -w.yawRate * .20 * s + Math.sin(ph) * .030 * eff * s + Math.sin(ph) * .055 * k * (w.rel > .1 ? 1 : 0) + w.bump * .12 * Math.sin(w.time * 18), 9, dt);
    this.pose.rotation.set((.02 + .022 * Math.min(w.rel, 2)) * s * (1 - dv) + clamp(w.vy * .55, -.6, .6) * s * Math.max(dv, .3) + pitchG * k + Math.sin(ph * 2) * .012 * eff * s, 0, this.roll);
    this.pose.position.z = -Math.sin(ph * 2 - .6) * .008 * eff * s; this.pose.position.y = .012 * s + k * Math.abs(Math.sin(ph)) * .012;
    // head: looks into the turn first, glances around when calm
    if (w.time > this.nextBlink) { this.nextBlink = w.time + 2.5 + Math.random() * 5; this.glance = Math.random() < .55 ? (Math.random() - .5) * .8 * (1 - eff * .7) : 0; }
    this.look = damp(this.look, steer * .42 + this.glance, 4, dt); this.nod = damp(this.nod, .05 + .05 * Math.sin(w.time * .8) - .06 * eff + w.bump * .3 - (w.carry ? .46 : 0), 5, dt);
    P.head.rotation.set(-this.pose.rotation.x * .8 + this.nod * .6, -this.look, -this.roll * .7 - this.look * .12);
    const wild = w.roam || this.kit;
    if (wild && !this.wildlife) this.initWild();
    if (!wild) this.u.layers.value=this.shells[0].count;
    if (this.wildlife) {
      for (const child of this.pose.children) child.visible = (child === this.wildlife) === wild;
      if (this.helper && !wild) this.helper.visible = false;
      if (wild) {
        this.animateWild(w,dt,yaw,k,eff);
        this.u.lean.value.set(clamp(-w.yawRate*.25,-.4,.4),0,.1*w.rel);
        return;
      }
    }
    // feet: quick push, slower recovery with the foot folded
    const foot = (n: 'hindL' | 'hindR', a: number) => { const c = ((a / 6.2832) % 1 + 1) % 1, push = c < .4, u = push ? c / .4 : (c - .4) / .6, e = u * u * (3 - 2 * u), sw = push ? .75 - 1.5 * e : -.75 + 1.5 * e;
      P[n].rotation.set((-.76 - .2 * dv + sw * .50 * Math.min(eff, 1.1)) * s + k * Math.sin(a) * .42 * (w.rel > .1 ? 1 : 0), 0, 0); P[n].scale.set(push ? 1 : 1 - .3 * Math.sin(u * Math.PI) * s, 1, 1); };
    foot('hindL', ph); foot('hindR', ph + Math.PI * (1 - dv)); // alternate at the surface, together under water
    const fw = w.rel > .1 ? Math.sin(ph) * .5 * k : 0; P.foreL.rotation.x = -fw + s * .85; P.foreR.rotation.x = fw + s * .85;
    // tail rides on the surface, steers, and flaps up and down with the strokes (art direction; see DESIGN.md)
    const acc = (w.rel - this.lastV) / Math.max(dt, .001); this.lastV = w.rel; this.tb.x = damp(this.tb.x, w.yawRate * .9 + Math.sin(ph) * .05 * eff, 3.2, dt); this.tb.y = damp(this.tb.y, (.08 + .08 * Math.sin(w.time * 1.1) - clamp(acc, -1, 1) * .12) * s * (1 - dv) - .55 * k, 3, dt);
    this.tail.b.value.copy(this.tb); this.tail.b.value.y += Math.sin(ph - 1.1) * (.12 + .24 * eff) * s; P.tail.position.y = -.012 + .44 * this.pose.rotation.x * s; const flap = Math.sin(ph) * (.07 + .11 * eff + .03 * dv) * s; P.tail.rotation.set((-.10 * (1 - dv) - this.pose.rotation.x * (1 - dv)) * s - .02 * k - flap, this.tb.x * .35, 0);
    // hat and pom-pom: a small spring so they lag behind the head
    const ax = -w.yawRate * .55 - this.look * .1 + Math.sin(ph) * .06 * eff, ay = clamp(acc, -1.5, 1.5) * .07 + Math.sin(ph * 2) * .05 * eff + w.bump * .5;
    this.pomV.x += ((ax - this.pomP.x) * 70 - this.pomV.x * 5) * dt; this.pomV.y += ((ay - this.pomP.y) * 70 - this.pomV.y * 5) * dt; this.pomP.addScaledVector(this.pomV, dt); this.pomP.clampScalar(-.6, .6);
    P.hat.rotation.set(this.pomP.y * .10, 0, this.pomP.x * .12); P.pom.rotation.set(this.pomP.y * .7, 0, this.pomP.x * .9);
    this.u.lean.value.set(clamp(-w.yawRate * .3, -.4, .4), 0, .1 * w.rel);
  }
}
