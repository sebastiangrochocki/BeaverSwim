import * as THREE from 'three';
import { clamp, ground } from '../sim/river.ts';
import type { World } from '../sim/world.ts';

type Geo = (n: string) => THREE.BufferGeometry;
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

/** The beaver: model parts from tools/build_models.py, posed every frame from the simulation. */
export class Beaver {
  root = new THREE.Group(); private pose = new THREE.Group(); private p: Record<string, THREE.Group> = {}; private shells: THREE.InstancedMesh[] = [];
  private u = { layers: { value: 18 }, lean: { value: new THREE.Vector3() }, soak: { value: 0 }, clk: { value: 0 }, yw: { value: new THREE.Vector2(1, 0) } }; private tail = { b: { value: new THREE.Vector2() } };
  private roll = 0; private look = 0; private nod = 0; private pomV = new THREE.Vector2(); private pomP = new THREE.Vector2(); private nextBlink = 3; private glance = 0; private walkK = 0; private divK = 0; private lastV = 0; private tb = new THREE.Vector2();
  constructor(geo: Geo, node: (n: string) => THREE.Object3D, private tex: { grain: THREE.Texture }, private look_: { hat?: number[]; fur?: number } = {}) {
    this.root.add(this.pose); const at = (n: string, parent: THREE.Object3D, rel?: THREE.Vector3) => { const g = new THREE.Group(); g.position.copy(node(n).position); if (rel) g.position.sub(rel); parent.add(g); return this.p[n] = g; };
    const HP = node('head').position; const body = at('body', this.pose), head = at('head', this.pose);
    this.fur(geo('body'), body, .019, 350); this.fur(geo('head'), head, .011, 430);
    const add = (n: string, parent: THREE.Object3D, m: THREE.Material) => { const k = new THREE.Mesh(geo(n), m); k.castShadow = k.receiveShadow = true; parent.add(k); return k; };
    add('face', head, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .18 }));
    const hat = new THREE.Group(); head.add(hat); this.p.hat = hat; add('hat', hat, this.cloth()); const pom = at('pom', hat, HP); add('pom', pom, this.cloth());
    add('tail', at('tail', this.pose), this.tailMat());
    for (const n of ['hindL', 'hindR', 'foreL', 'foreR']) add(n, at(n, this.pose), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5 }));
  }
  private fur(g: THREE.BufferGeometry, parent: THREE.Object3D, len: number, dens: number) {
    // skin
    const base = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }); base.color.setScalar(.30 * (this.look_.fur ?? 1)); const skin = new THREE.Mesh(g, base); skin.castShadow = true; skin.receiveShadow = true; parent.add(skin);
    // shells: the same surface pushed out in thin layers, each keeping only the hairs that reach that high
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, side: THREE.FrontSide }); m.color.setScalar(this.look_.fur ?? 1);
    m.onBeforeCompile = s => { Object.assign(s.uniforms, this.u); s.uniforms.grain = { value: this.tex.grain };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float layers,soak,clk;uniform vec3 lean;varying vec3 vP;varying float vL;varying vec3 vWp;').replace('#include <begin_vertex>', `#include <begin_vertex>
        float L=(float(gl_InstanceID)+1.)/layers;vL=L;vP=position;float py=(modelMatrix*vec4(position,1.)).y;float wl=.07+.26*soak;float wt=(1.-smoothstep(wl-.05,wl+.05,py))*smoothstep(-.05,.01,py);float sub=1.-smoothstep(-.04,.0,py);
        vec3 comb=vec3(0.,-.35,1.);comb=normalize(comb-normal*dot(comb,normal)+vec3(1e-4));float cl=sin(position.x*61.+position.z*23.)*sin(position.z*47.-position.y*39.);
        transformed+=normal*L*${len.toFixed(4)}*mix(1.,.60,wt)*(1.+.28*cl)+(comb*(.95+.5*cl)+lean)*L*L*${len.toFixed(4)}*1.15;transformed+=sub*L*L*.010*vec3(sin(clk*3.1+position.z*22.),sin(clk*2.3+position.x*30.),.6);vWp=(modelMatrix*vec4(transformed,1.)).xyz;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vP;varying float vL;varying vec3 vWp;uniform sampler2D grain;uniform float soak;uniform vec2 yw;vec3 tuft;
        vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 wob=texture2D(grain,vP.xz*7.+vP.y*5.).rgb-.5;float cl0=texture2D(grain,vP.xz*vec2(5.5,2.6)+vP.y*3.).b;
        float wl=.070+.26*soak+(cl0-.5)*.075;float wetK=1.-smoothstep(wl-.045,wl+.045,vWp.y);float air=smoothstep(-.03,.005,vWp.y);
        // wet hairs stick together: every layer higher up is pulled further towards the middle of its tuft
        vec3 cp=vP*vec3(62.,62.,40.),cc=floor(cp)+.5+(h33(floor(cp)+50.)-.5)*.95,dv=cp-cc;float kk=.52*wetK*air*vL;vec3 rp=dv/(1.-kk);if(kk>.03&&length(rp)>1.02)discard;
        tuft=dv*wetK*air;vec3 q=(vP+wob*.016+(rp-dv)/vec3(62.,62.,40.))*vec3(1.,1.,.62)*${dens.toFixed(1)};vec3 ce=floor(q),fr=fract(q)-.5;vec3 r=h33(ce+200.);float hgt=.35+.65*r.x;float rad=length(fr-(r-.5)*.35);
        float clump=cl0;hgt*=mix(.72+.5*clump,.80+.35*clump,wetK);
        if(vL>hgt||rad>mix(.60,.20,vL/hgt))discard;
        diffuseColor.rgb*=(.30+1.05*pow(vL,.8))*(.72+.62*r.y)*(.70+.65*clump);diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(2.1,1.75,1.35),step(.80,r.z)*vL*.8);diffuseColor.rgb*=mix(vec3(1.),vec3(.40,.35,.33),wetK*air)*mix(1.,.62,1.-air);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.92,.26,wetK*air*(.5+.5*vL));')
      .replace('#include <normal_fragment_maps>', '{vec3 tw=vec3(tuft.x*yw.x-tuft.z*yw.y,tuft.y*.4,tuft.x*yw.y+tuft.z*yw.x);normal=normalize(normal+mat3(viewMatrix)*tw*.75);}')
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
  mirror(on: boolean) { this.shells.forEach(s => s.visible = !on); }
  setLayers(n: number) { this.u.layers.value = n; this.shells.forEach(s => s.count = n); }

  update(w: World, pos: THREE.Vector3, yaw: number, dt: number, steer: number) {
    const swim = w.mode === 'swim', P = this.p, ph = w.phase; this.u.soak.value = w.soak; this.u.clk.value = w.time; this.u.yw.value.set(Math.cos(yaw), Math.sin(yaw)); this.divK = damp(this.divK, w.under || w.diving ? 1 : 0, 5, dt); const dv = this.divK, burst = w.dash > 0 ? 1 : 0; this.walkK = damp(this.walkK, swim ? 0 : 1, 5, dt); const k = this.walkK, s = 1 - k, eff = clamp(w.effort + burst * .5, 0, 1.4);
    this.root.position.copy(pos); this.root.rotation.set(0, -yaw, 0);
    // on land, follow the slope of the ground from nose to tail
    const fx = Math.sin(yaw), fz = -Math.cos(yaw), hf = ground(pos.x + fx * .22, pos.z + fz * .22), hb = ground(pos.x - fx * .22, pos.z - fz * .22), pitchG = Math.atan2(hf - hb, .44);
    this.roll = damp(this.roll, -w.yawRate * .20 * s + Math.sin(ph) * .030 * eff * s + Math.sin(ph) * .055 * k * (w.rel > .1 ? 1 : 0) + w.bump * .12 * Math.sin(w.time * 18), 9, dt);
    this.pose.rotation.set((.02 + .022 * Math.min(w.rel, 2)) * s * (1 - dv) + clamp(w.vy * .55, -.6, .6) * s * Math.max(dv, .3) + pitchG * k + Math.sin(ph * 2) * .012 * eff * s, 0, this.roll);
    this.pose.position.z = -Math.sin(ph * 2 - .6) * .008 * eff * s; this.pose.position.y = .012 * s + k * Math.abs(Math.sin(ph)) * .012;
    // head: looks into the turn first, glances around when calm
    if (w.time > this.nextBlink) { this.nextBlink = w.time + 2.5 + Math.random() * 5; this.glance = Math.random() < .55 ? (Math.random() - .5) * .8 * (1 - eff * .7) : 0; }
    this.look = damp(this.look, steer * .42 + this.glance, 4, dt); this.nod = damp(this.nod, .05 + .05 * Math.sin(w.time * .8) - .06 * eff + w.bump * .3, 5, dt);
    P.head.rotation.set(-this.pose.rotation.x * .8 + this.nod * .6, -this.look, -this.roll * .7 - this.look * .12);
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
