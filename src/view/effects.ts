import * as THREE from 'three';
import { GLSL_SUN, SUN } from './common.ts';

/** Splash drops, rising bubbles and the specks that hang in river water. One draw call each. */
export class Particles {
  points: THREE.Points; motes: THREE.Points; private n = 260; private i = 0; private p; private s; private v: Float32Array; private life: Float32Array; private bub: Uint8Array; private mm;
  constructor() {
    const n = this.n, g = new THREE.BufferGeometry(); this.p = new THREE.BufferAttribute(new Float32Array(n * 3).fill(-99), 3); this.s = new THREE.BufferAttribute(new Float32Array(n * 2), 2); g.setAttribute('position', this.p); g.setAttribute('s', this.s); this.v = new Float32Array(n * 3); this.life = new Float32Array(n); this.bub = new Uint8Array(n);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { h: { value: 800 } }, vertexShader: `attribute vec2 s;varying vec2 vs;uniform float h;void main(){vs=s;vec4 p=viewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(s.x*h/-p.z,0.,40.);}`,
      fragmentShader: `varying vec2 vs;void main(){vec2 q=gl_PointCoord*2.-1.;float r=length(q);if(r>1.||vs.x<=0.)discard;float b=step(1.5,vs.y),a=fract(vs.y);float rim=mix(.55*(1.-r*r)+.35*smoothstep(.5,.0,length(q-vec2(-.3,-.35))),.10+.75*pow(r,4.)+smoothstep(.35,.0,length(q-vec2(-.35,-.4))),b);gl_FragColor=vec4(mix(vec3(.95,.86,.74),vec3(.62,.72,.52),b),rim*a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = 9;
    const k = 420, mg = new THREE.BufferGeometry(), mp = new Float32Array(k * 3); for (let i = 0; i < k * 3; i++) mp[i] = Math.random(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    this.mm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, c: { value: new THREE.Vector3() }, h: { value: 800 } }, vertexShader: `uniform float t,h;uniform vec3 c;varying float a;void main(){vec3 b=vec3(6.,2.2,6.);vec3 q=position*b+vec3(sin(t*.3+position.y*40.)*.1,sin(t*.23+position.x*50.)*.06,-t*.10);q=mod(q-c+b*.5,b)-b*.5+c;vec4 p=viewMatrix*vec4(q,1.);gl_Position=projectionMatrix*p;float z=-p.z;gl_PointSize=clamp((.004+.007*fract(position.x*91.))*h/z,1.,14.);a=smoothstep(.15,.6,z)*exp(-z*.55)*step(q.y,-.02);}`, fragmentShader: `varying float a;void main(){float r=length(gl_PointCoord*2.-1.);gl_FragColor=vec4(vec3(.55,.52,.28)*a*smoothstep(1.,.1,r)*.6,1.);}` });
    this.motes = new THREE.Points(mg, this.mm); this.motes.frustumCulled = false; this.motes.renderOrder = 8; this.motes.visible = false;
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, bubble = false) { const i = this.i = (this.i + 1) % this.n; this.p.setXYZ(i, x, y, z); this.v.set([vx, vy, vz], i * 3); this.life[i] = life; this.bub[i] = bubble ? 1 : 0; this.s.setXY(i, size, bubble ? 2.99 : .9); }
  splash(x: number, z: number, vx: number, vz: number, n: number, up: number) { for (let k = 0; k < n; k++) { const a = Math.random() * 6.28, r = Math.random(); this.emit(x + Math.cos(a) * .12 * r, .02, z + Math.sin(a) * .12 * r, vx + Math.cos(a) * .8 * r * up, (.5 + Math.random() * 1.3) * up, vz + Math.sin(a) * .8 * r * up, .006 + Math.random() * .014, 1.2); } }
  update(dt: number, cam: THREE.Vector3, under: boolean, h: number) {
    for (let i = 0; i < this.n; i++) { if (this.life[i] <= 0) continue; this.life[i] -= dt; const b = this.bub[i], j = i * 3; let x = this.p.getX(i), y = this.p.getY(i), z = this.p.getZ(i);
      if (b) { this.v[j + 1] += (.42 - this.v[j + 1]) * dt * 4; this.v[j] *= 1 - dt * 2; this.v[j + 2] *= 1 - dt * 2; x += Math.sin(this.life[i] * 14 + i) * dt * .06; } else this.v[j + 1] -= 7.5 * dt;
      x += this.v[j] * dt; y += this.v[j + 1] * dt; z += this.v[j + 2] * dt; if ((b && y > -.012) || (!b && y < 0 && this.v[j + 1] < 0)) this.life[i] = 0; this.p.setXYZ(i, x, y, z); if (this.life[i] <= 0) this.s.setX(i, 0); }
    this.p.needsUpdate = this.s.needsUpdate = true; (this.points.material as THREE.ShaderMaterial).uniforms.h.value = h; this.motes.visible = under; this.mm.uniforms.t.value += dt; this.mm.uniforms.c.value.copy(cam); this.mm.uniforms.h.value = h;
  }
}

/** The lens under water: bent, wobbling picture with colour fringes, sun shafts, and drips after surfacing. */
export class Lens {
  private rt: THREE.WebGLRenderTarget | null = null; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private m; drip = 0; private was = false; private amt = 0;
  constructor(grain: THREE.Texture) {
    this.m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { src: { value: null }, grain: { value: grain }, t: { value: 0 }, amt: { value: 0 }, drip: { value: 0 }, asp: { value: 1 }, inv: { value: new THREE.Matrix4() }, cp: { value: new THREE.Vector3() } }, vertexShader: `varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `varying vec2 u;uniform sampler2D src,grain;uniform float t,amt,drip,asp;uniform mat4 inv;uniform vec3 cp;${GLSL_SUN}
void main(){vec2 c=u-.5,p=vec2(c.x*asp,c.y);float r2=dot(p,p);
 vec2 w=vec2(sin(p.y*9.+t*1.7)+.6*sin(p.y*17.-t*2.3+p.x*5.),cos(p.x*8.-t*1.4)+.6*cos(p.x*15.+t*2.1+p.y*6.))*.0052;
 w+=(texture2D(grain,p*.35+vec2(t*.02,-t*.03)).rg-.5)*.030;w*=amt*(.55+1.6*r2);
 vec2 d=vec2(0.);if(drip>0.){vec2 g=texture2D(grain,p*vec2(1.1,.42)+vec2(0.,(1.-drip)*.35)).rg-.5;float m=smoothstep(.40,.75,texture2D(grain,p*vec2(.8,.3)+vec2(.3,(1.-drip)*.3)).b);d=g*.16*drip*m;}
 vec2 q=.5+c*(1.-amt*(.05+.10*r2))+w/vec2(asp,1.)+d;q=clamp(q,.002,.998);float f=amt*(.0015+.010*r2);
 vec3 k=vec3(texture2D(src,q+c*f).r,texture2D(src,q).g,texture2D(src,q-c*f).b);
 if(amt>.01){vec2 e=1./vec2(900.*asp,900.)*(1.+5.*r2)*2.;k=mix(k,(texture2D(src,q+e).rgb+texture2D(src,q-e).rgb+texture2D(src,q+vec2(e.x,-e.y)).rgb+texture2D(src,q-vec2(e.x,-e.y)).rgb)*.25,.55*amt);
  // shafts: march the view ray and see which columns of sunlight it crosses
  vec4 a=inv*vec4(u*2.-1.,1.,1.);vec3 dir=normalize(a.xyz/a.w-cp);float s=0.;vec3 L=SUN/SUN.y;for(int i=0;i<9;i++){float l=.35+float(i)*.42;vec3 x=cp+dir*l;if(x.y>0.)break;vec2 h=x.xz-L.xz*x.y;float g=texture2D(grain,h*.23+vec2(t*.013,-t*.02)).b*texture2D(grain,h*.11-vec2(t*.011,0.)).b;s+=smoothstep(.24,.44,g)*exp(-l*.45)*exp(x.y*.7);}
  float fw=.35+.9*pow(max(dot(dir,normalize(SUN+vec3(0.,.4,0.))),0.),2.);k+=vec3(.40,.38,.17)*s*.17*fw*amt;k*=1.-amt*smoothstep(.10,.75,r2)*.55;}
 gl_FragColor=vec4(k,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}` }); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.m); q.frustumCulled = false; this.scene.add(q); void SUN;
  }
  /** Draws the scene, through the lens effect only while it is needed. */
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, under: boolean, dt: number, samples: number) {
    if (this.was && !under) this.drip = 1; if (under) this.drip = 0; this.was = under; this.drip = Math.max(0, this.drip - dt * .8); this.amt = under ? Math.min(1, this.amt + dt * 5) : 0;
    if (!under && this.drip <= 0) { r.render(scene, cam); return; }
    const s = r.getDrawingBufferSize(new THREE.Vector2()); if (!this.rt || this.rt.width !== s.x || this.rt.height !== s.y) { this.rt?.dispose(); this.rt = new THREE.WebGLRenderTarget(s.x, s.y, { type: THREE.HalfFloatType, samples }); }
    const u = this.m.uniforms; u.src.value = this.rt.texture; u.t.value += dt; u.amt.value = under ? .35 + .65 * this.amt : 0; u.drip.value = this.drip; u.asp.value = s.x / s.y; cam.updateMatrixWorld(); u.inv.value.copy(cam.matrixWorld).multiply(cam.projectionMatrixInverse); u.cp.value.copy(cam.position);
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, cam); r.setRenderTarget(null); r.render(this.scene, this.cam);
  }
}
