import * as THREE from 'three';
import { beach, centre, ground, halfWidth, noise2, rng, smooth } from '../sim/river.ts';
import type { World } from '../sim/world.ts';
import { SUN, type Quality, PRESET } from './common.ts';

type Tex = { water: THREE.Texture; grain: THREE.Texture; needles: THREE.Texture };
type Geo = (n: string) => THREE.BufferGeometry;
const inject = (m: THREE.Material, key: string, f: (s: THREE.WebGLProgramParametersWithUniforms) => void) => { m.onBeforeCompile = f; m.customProgramCacheKey = () => key; return m; };

/** Triplanar grain for rock and bark, plus moss on top and a dark wet band at the waterline. */
function solid(tex: Tex, key: string, scale: number, moss: number, rough = .92) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough });
  return inject(m, key, s => {
    s.uniforms.grain = { value: tex.grain };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;varying vec3 vWN;').replace('#include <fog_vertex>', `#include <fog_vertex>
      vec4 wp4=vec4(transformed,1.);mat3 nm3=mat3(modelMatrix);\n#ifdef USE_INSTANCING\nwp4=instanceMatrix*wp4;nm3=nm3*mat3(instanceMatrix);\n#endif\nvW=(modelMatrix*wp4).xyz;vWN=normalize(nm3*objectNormal);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;varying vec3 vWN;uniform sampler2D grain;vec3 gT;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 bw=pow(abs(vWN),vec3(4.));bw/=bw.x+bw.y+bw.z;vec3 gp=vW*${scale.toFixed(2)};
      vec3 gx=texture2D(grain,gp.zy).rgb,gy=texture2D(grain,gp.xz).rgb,gz=texture2D(grain,gp.xy).rgb;gT=gx*bw.x+gy*bw.y+gz*bw.z;
      float big=texture2D(grain,vW.xz*.31+vW.y*.2).b;diffuseColor.rgb*=.45+1.15*gT.b;
      float ms=smoothstep(.45,.8,vWN.y*.75+big*.5+gT.b*.2-.12)*${moss.toFixed(2)}*smoothstep(.12,.32,vW.y);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.060,.082,.018)*(.5+gT.b),ms);
      float wet=1.-smoothstep(.03,.15+.10*big,vW.y);diffuseColor.rgb*=mix(1.,.38,wet);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.22,wet);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      vec3 bp=vec3(0.,gx.g*2.-1.,gx.r*2.-1.)*bw.x+vec3(gy.r*2.-1.,0.,gy.g*2.-1.)*bw.y+vec3(gz.r*2.-1.,gz.g*2.-1.,0.)*bw.z;normal=normalize(normal+mat3(viewMatrix)*bp*.8);`);
  }) as THREE.MeshStandardMaterial;
}

export class Environment {
  group = new THREE.Group(); inMirrorOff: THREE.Object3D[] = []; private chunks: { z: number; near: THREE.Object3D[]; far: THREE.Object3D[]; small: THREE.Object3D[]; weed: THREE.Object3D | null }[] = [];
  private logMeshes: THREE.Mesh[] = []; private wind = { value: 0 }; mist: THREE.Object3D; private leaves; private leafData: { x: number; z: number; r: number; sp: number }[] = [];
  constructor(geo: Geo, tex: Tex, private world: World) {
    this.terrain(tex); const R = rng(99), rockM = solid(tex, 'rock', .9, 1), barkM = solid(tex, 'bark', 1.9, .55), dummy = new THREE.Object3D();
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, list: THREE.Matrix4[], cast = true, colors?: THREE.Color[]) => { const i = new THREE.InstancedMesh(g, m, list.length); list.forEach((x, k) => i.setMatrixAt(k, x)); colors?.forEach((c, k) => i.setColorAt(k, c)); i.castShadow = cast; i.receiveShadow = true; i.computeBoundingSphere(); this.group.add(i); return i; };
    // rocks: gameplay boulders, then stones along the banks
    const rk: THREE.Matrix4[][] = [[], [], [], []], st: THREE.Matrix4[][] = [[], [], [], []];
    for (const o of world.rocks) { dummy.position.set(o.x, o.h - o.r * .78, o.z); dummy.rotation.set(0, o.rot, 0); dummy.scale.set(o.r, o.r * 1.15, o.r); dummy.updateMatrix(); rk[o.kind].push(dummy.matrix.clone()); }
    for (let i = 0; i < 1500; i++) {
      const s = -20 + R() * 420, side = R() < .5 ? -1 : 1, hw = halfWidth(s), b = beach(s, side), t = side * (hw + (R() * R() * (b > .3 ? 5 : 2.2) - .75)), x = centre(s) + t, g = ground(x, -s), r = .05 + Math.pow(R(), 4) * (.55 - .3 * b); if (g > .7 || g < -.45) continue;
      dummy.position.set(x, g + r * .12, -s); dummy.rotation.set(R() * .5, R() * 6.28, R() * .5); dummy.scale.set(r, r * .85, r * (.8 + R() * .5)); dummy.updateMatrix(); st[i % 4].push(dummy.matrix.clone());
    }
    rk.forEach((l, i) => l.length && inst(geo('rock' + i), rockM, l)); st.forEach((l, i) => { const m = inst(geo('stone' + i), rockM, l, false); this.inMirrorOff.push(m); });
    for (const l of world.logs) { const m = new THREE.Mesh(geo('log' + l.kind), barkM); m.scale.set(l.len / 3, l.r / .165, l.r / .165); m.castShadow = m.receiveShadow = true; this.group.add(m); this.logMeshes.push(m); }
    for (const k of world.trunks) { const m = new THREE.Mesh(geo('fallen'), barkM); m.position.set(k.x, .10, k.z); m.rotation.y = Math.atan2(-k.dz, k.dx); m.rotation.z = -.012; m.scale.setScalar(k.len / 7 * 1.02); m.scale.y *= 1.2; m.scale.z *= 1.2; m.castShadow = m.receiveShadow = true; this.group.add(m); }

    // foliage, in 40 m chunks so distant ones can drop detail
    const needle = this.foliage(new THREE.MeshStandardMaterial({ map: tex.needles, vertexColors: true, alphaTest: .30, side: THREE.DoubleSide, roughness: .85 }), 'needle', .012, .75, true);
    const blade = this.foliage(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .7 }), 'blade', .09, 1.0, false), trunkM = solid(tex, 'trunk', 1.2, .3);
    for (let c = -1; c < 13; c++) {
      const s0 = c * 40, trees: THREE.Matrix4[][] = [[], [], []], tint: THREE.Color[][] = [[], [], []], reeds: THREE.Matrix4[] = [], grass: THREE.Matrix4[] = [], weed: THREE.Matrix4[] = [];
      for (let i = 0; i < 190; i++) {
        const s = s0 + R() * 40, side = R() < .5 ? -1 : 1, e = 1.6 + Math.pow(R(), 1.35) * 52, t = side * (halfWidth(s) + e), b = beach(s, side); if (e < 5 && (b > .2 || R() < .35)) continue;
        if (noise2(s * .09 + side * 40, e * .12) < .30) continue;
        const x = centre(s) + t, h = (e < 7 ? 5 + R() * 11 : 10 + R() * 13) * (R() < .15 ? .45 : 1), k = Math.floor(R() * 3); dummy.position.set(x, ground(x, -s) - .1, -s); dummy.rotation.set((R() - .5) * .05, R() * 6.28, (R() - .5) * .05); dummy.scale.set(h * (.85 + R() * .3), h, h * (.85 + R() * .3)); dummy.updateMatrix(); trees[k].push(dummy.matrix.clone());
        tint[k].push(new THREE.Color().setHSL(.21 + R() * .07, .25 + R() * .2, .62 + R() * .25));
      }
      for (let i = 0; i < 420; i++) {
        const s = s0 + R() * 40, side = R() < .5 ? -1 : 1, hw = halfWidth(s), patch = noise2(s * .13, side * 7 + 20), calm = smooth(205, 222, s) * (1 - smooth(252, 262, s)), b = beach(s, side);
        if (patch + calm * .45 > .60 && b < .3) { const x = centre(s) + side * (hw - .95 + R() * 1.35), g = ground(x, -s); if (g > -.42 && g < .25) { dummy.position.set(x, g, -s); dummy.rotation.set(0, R() * 6.28, 0); dummy.scale.setScalar(.75 + R() * .5); dummy.updateMatrix(); reeds.push(dummy.matrix.clone()); } }
        const x = centre(s) + side * (hw + .35 + Math.pow(R(), 1.6) * 9), g = ground(x, -s); if (g > .16 && b < .6) { dummy.position.set(x, g - .02, -s); dummy.rotation.set(0, R() * 6.28, 0); dummy.scale.setScalar(.7 + R() * 1.1); dummy.updateMatrix(); grass.push(dummy.matrix.clone()); }
      }
      for (let i = 0; i < 230; i++) { const s = s0 + R() * 40, t = (R() * 2 - 1) * halfWidth(s) * .9, x = centre(s) + t, g = ground(x, -s); if (g > -.45 || noise2(s * .3, t * .5 + 60) < .5) continue; const h = Math.min(1.5, (-g - .22) * 1.3); dummy.position.set(x, g - .02, -s); dummy.rotation.set(-.35 - R() * .3, R() * .8 - .4, 0); dummy.scale.set(.9, h * (.6 + R() * .6), .9); dummy.updateMatrix(); weed.push(dummy.matrix.clone()); }
      const ch = { z: -(s0 + 20), near: [] as THREE.Object3D[], far: [] as THREE.Object3D[], small: [] as THREE.Object3D[], weed: null as THREE.Object3D | null };
      trees.forEach((l, k) => { if (!l.length) return; ch.near.push(inst(geo('spruce' + k), needle, l, true, tint[k])); const f = inst(geo('spruceFar' + k), needle, l, false, tint[k]); ch.far.push(f); inst(geo('trunk'), trunkM, l, false); });
      if (reeds.length) ch.small.push(inst(geo('reeds'), blade, reeds, true)); if (grass.length) { const m = inst(geo('grass'), blade, grass, false); ch.small.push(m); this.inMirrorOff.push(m); } if (weed.length) { const m = inst(geo('grass'), blade, weed, false); ch.weed = m; this.inMirrorOff.push(m); } this.chunks.push(ch);
    }
    this.mist = this.makeMist(R); this.group.add(this.mist);
    // drifting autumn leaves
    const lg = new THREE.BufferGeometry(), P: number[] = [], I: number[] = []; P.push(0, .004, 0); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, r = .6 + .4 * Math.cos(a) * Math.cos(a) + (i % 2) * .14; P.push(Math.cos(a) * r * 1.2, .06 * Math.sin(a * 2), Math.sin(a) * r * .75); I.push(0, 1 + (i + 1) % 10, 1 + i); } lg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); lg.setIndex(I); lg.computeVertexNormals();
    this.leaves = new THREE.InstancedMesh(lg, new THREE.MeshStandardMaterial({ roughness: .5, side: THREE.DoubleSide }), 90); this.leaves.frustumCulled = false; this.leaves.renderOrder = 6;
    for (let i = 0; i < 90; i++) { this.leafData.push({ x: (R() - .5) * 1.5, z: R() * 60, r: R() * 6.28, sp: .022 + R() * .022 }); this.leaves.setColorAt(i, new THREE.Color().setHSL(.05 + R() * .08, .75, .14 + R() * .16)); } this.group.add(this.leaves);
  }
  private foliage(m: THREE.MeshStandardMaterial, key: string, sway: number, glow: number, tree: boolean) {
    return inject(m, key, s => {
      s.uniforms.wind = this.wind; s.uniforms.sunV = { value: SUN };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float wind;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 ip=vec3(instanceMatrix[3]);float wk=${tree ? 'position.y*position.y+length(position.xz)*.6' : 'position.y*position.y'};transformed.x+=${sway.toFixed(3)}*wk*(sin(wind*1.1+ip.x*.5+ip.z*.3)+.4*sin(wind*2.7+ip.z+position.y*9.));transformed.z+=${(sway * .6).toFixed(3)}*wk*sin(wind*.9+ip.x+position.x*8.);`);
      // light glowing through thin leaves when they stand between us and the sun
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 sunV;').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {vec3 sv=normalize(mat3(viewMatrix)*sunV);float th=pow(max(dot(normalize(vViewPosition),-sv),0.),3.);float shd=1.;\n#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0\nshd=receiveShadow?getShadow(directionalShadowMap[0],directionalLightShadows[0].shadowMapSize,directionalLightShadows[0].shadowIntensity,directionalLightShadows[0].shadowBias,directionalLightShadows[0].shadowRadius,vDirectionalShadowCoord[0]):1.;\n#endif\nreflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.25,.98,.42)*(th*2.2+.22)*${glow.toFixed(2)}*mix(.25,1.,shd);}`);
      if (tree) s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', '{vec2 tz=vMapUv*vec2(512.,256.);float ml=max(0.,.5*log2(max(dot(dFdx(tz),dFdx(tz)),dot(dFdy(tz),dFdy(tz)))));diffuseColor.a*=1.+ml*.42;}\n#include <alphatest_fragment>').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);');
    }) as THREE.MeshStandardMaterial;
  }
  private terrain(tex: Tex) {
    const off: number[] = []; for (let i = -46; i <= 46; i++) { const u = i / 46; off.push(Math.sign(u) * (Math.abs(u) * 13 + Math.pow(Math.abs(u), 4) * 62)); }
    const m = new THREE.MeshStandardMaterial({ roughness: .95 }); inject(m, 'ground', s => {
      s.uniforms.grain = { value: tex.grain }; s.uniforms.wv = this.wind; s.uniforms.wn = { value: tex.water };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;varying vec3 vWN;attribute float beach;varying float vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;vWN=normal;vB=beach;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;varying vec3 vWN;varying float vB;uniform sampler2D grain,wn;uniform float wv;vec3 g1,g2;float peb;')
        .replace('#include <color_fragment>', `vec2 vq=vW.xz+vW.y*vec2(.8,.55);g1=texture2D(grain,vq*.9).rgb;g2=texture2D(grain,vW.xz*.11).rgb;vec3 g3=texture2D(grain,vq.yx*3.3).rgb;
        float up=smoothstep(.10,.55,vW.y+g2.b*.35-.15)*(1.-vB*.9);vec3 stone=mix(vec3(.085,.070,.050),vec3(.21,.185,.145),g1.b*.6+g3.b*.5-.05);stone*=.55+.9*g3.b;
        vec3 soil=mix(vec3(.050,.034,.020),vec3(.115,.078,.042),g1.b);vec3 mossC=mix(vec3(.030,.042,.010),vec3(.095,.105,.028),g1.b*g3.b*2.);float mo=smoothstep(.40,.62,g2.b+g1.b*.25-.06);
        vec3 col=mix(stone,mix(soil,mossC,mo),up);float wet=1.-smoothstep(.02,.20,vW.y+g1.b*.06);col*=mix(1.,.42,wet);
        if(vW.y<0.&&fogDensity<.5){float ca=texture2D(wn,vW.xz*.42+wv*vec2(.03,.05)).b*texture2D(wn,vW.zx*.36-wv*vec2(.04,.02)).b;col*=.75+smoothstep(.22,.55,ca)*1.3*exp(vW.y*1.6);}
        diffuseColor.rgb=col;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=fogDensity>.5?.95:mix(.95,.32,wet);')
        .replace('#include <normal_fragment_maps>', `vec3 dn=vec3((g1.r*2.-1.)+(g3.r*2.-1.)*.7,0.,(g1.g*2.-1.)+(g3.g*2.-1.)*.7);normal=normalize(normal+mat3(viewMatrix)*dn*.75);`);
    });
    for (let c = 0; c < 9; c++) {
      const s0 = -50 + c * 64, rows = 80, pos: number[] = [], be: number[] = [], idx: number[] = [], nor: number[] = [];
      for (let j = 0; j <= rows; j++) for (let i = 0; i < off.length; i++) { const s = s0 + j * .8, x = centre(s) + off[i] * (Math.abs(off[i]) < 13 ? (halfWidth(s) + 3) / 11 : 1 + ((halfWidth(s) + 3) / 11 - 1) * 13 / Math.abs(off[i])), z = -s, e = .25; pos.push(x, ground(x, z), z); be.push(beach(s, off[i])); const nx = ground(x - e, z) - ground(x + e, z), nz = ground(x, z - e) - ground(x, z + e), l = Math.hypot(nx, 2 * e, nz); nor.push(nx / l, 2 * e / l, nz / l); if (i < off.length - 1 && j < rows) { const a = j * off.length + i; idx.push(a, a + 1, a + off.length, a + 1, a + off.length + 1, a + off.length); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('beach', new THREE.Float32BufferAttribute(be, 1)); g.setIndex(idx); const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; this.group.add(mesh);
    }
  }
  private makeMist(R: () => number) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!; for (let i = 0; i < 60; i++) { const a = R() * 6.28, d = R() * 34, g = x.createRadialGradient(64 + Math.cos(a) * d, 64 + Math.sin(a) * d * .8, 0, 64 + Math.cos(a) * d, 64 + Math.sin(a) * d * .8, 26); g.addColorStop(0, 'rgba(255,255,255,.055)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }
    const t = new THREE.CanvasTexture(c), G = new THREE.Group(); G.renderOrder = 8;
    for (let i = 0; i < 26; i++) { const s = 34 + i * 17 + R() * 8, m = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, color: new THREE.Color(1.0, .80, .60), opacity: .5 })); m.position.set(centre(s) + (R() - .5) * 8, .55 + R() * .4, -s); m.scale.set(13 + R() * 9, 1.7 + R() * 1.3, 1); m.renderOrder = 8; m.userData.x = m.position.x; G.add(m); } return G;
  }
  /** The water mirror uses the light version of every tree. */
  mirror(on: boolean) { for (const c of this.chunks) if (c.near.length) { if (on) { c.near[0].userData.v = c.near[0].visible; c.near[0].userData.f = c.far[0].visible; } const v = on ? false : c.near[0].userData.v, f = on ? v || c.near[0].userData.v || c.near[0].userData.f : c.near[0].userData.f; c.near.forEach(o => o.visible = v); c.far.forEach(o => o.visible = f); } }
  setQuality(q: Quality) { for (const c of this.chunks) for (const o of c.small) { const i = o as THREE.InstancedMesh; i.userData.n ??= i.count; i.count = Math.ceil(i.userData.n * PRESET[q].grass); } }
  update(cam: THREE.Vector3, dt: number, q: Quality) {
    this.wind.value += dt; const w = this.world;
    for (const c of this.chunks) { const d = Math.abs(c.z - cam.z), n = d < PRESET[q].treeNear, behind = c.z - cam.z > 34; c.near.forEach(o => o.visible = n && !behind); c.far.forEach(o => o.visible = !n && !behind); c.small.forEach(o => o.visible = d < 95 && !behind); if (c.weed) c.weed.visible = d < 42 && !behind; }
    w.logs.forEach((l, i) => { const m = this.logMeshes[i]; m.position.set(l.x, .015 + Math.sin(w.time * 1.3 + i * 2) * .012, l.z); m.rotation.set(Math.sin(w.time * .7 + i) * .09, l.yaw, Math.sin(w.time * 1.1 + i) * .012); });
    for (const s of this.mist.children as THREE.Sprite[]) { const d = cam.distanceTo(s.position); s.material.opacity = .42 * smooth(9, 26, d) * (1 - smooth(110, 150, d)) * (cam.z > s.position.z ? 1 : 0); s.position.x = s.userData.x + Math.sin(this.wind.value * .06 + s.position.z) * 1.5; }
    const D = new THREE.Object3D(); this.leafData.forEach((l, i) => { l.z -= dt * .42; const base = cam.z + 6; let z = l.z; while (z > base) z -= 60; while (z < base - 60) z += 60; l.z = z; const s = -z, x = centre(s) + l.x * halfWidth(s) * .8 + Math.sin(this.wind.value * .3 + i) * .15; D.position.set(x, .008, z); D.rotation.set(0, l.r + this.wind.value * .12 * (i % 2 ? 1 : -1), 0); D.scale.setScalar(ground(x, z) < -.05 ? l.sp : 0); D.updateMatrix(); this.leaves.setMatrixAt(i, D.matrix); }); this.leaves.instanceMatrix.needsUpdate = true;
  }
}
