import * as THREE from 'three';
import { centre, clamp, current, ground, halfWidth, type Obstacle } from '../sim/river.ts';
import type { World } from '../sim/world.ts';
import { GLSL_SUN, GLSL_UNDER } from './common.ts';

const SPAN = 10; // metres covered by the interactive ripple patch

const clampK = (x: number) => Math.min(1, Math.max(0, x));
/** Small wave simulation on the GPU. It lives in water space, so ripples drift with the current. */
class Ripples {
  a; b; mat; quad; cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); scene = new THREE.Scene();
  center = new THREE.Vector2(); private drift = new THREE.Vector2(); private cell = new THREE.Vector2(1e9, 0); private acc = 0;
  constructor(private n: number) {
    const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter } as const;
    this.a = new THREE.WebGLRenderTarget(n, n, o); this.b = new THREE.WebGLRenderTarget(n, n, o);
    this.mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, px: { value: 1 / n }, shift: { value: new THREE.Vector2() }, src: { value: Array.from({ length: 7 }, () => new THREE.Vector4(0,0,.1,0)) } },
      vertexShader: `varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `varying vec2 u;uniform sampler2D t;uniform float px;uniform vec2 shift;uniform vec4 src[7];
void main(){vec2 p=u+shift;vec2 h=texture2D(t,p).xy;float s=texture2D(t,p+vec2(px,0)).x+texture2D(t,p-vec2(px,0)).x+texture2D(t,p+vec2(0,px)).x+texture2D(t,p-vec2(0,px)).x;
 float v=h.y+(s*.25-h.x)*.81;v*=.981;float x=(h.x+v)*.996;
 for(int i=0;i<7;i++){vec2 q=(u-.5)*${SPAN.toFixed(1)}-src[i].xy;x+=src[i].w*exp(-dot(q,q)/(src[i].z*src[i].z));}
 vec2 e=min(p,1.-p);float m=smoothstep(0.,.08,min(e.x,e.y));gl_FragColor=vec4(clamp(x,-1.,1.)*m,v*m,0.,1.);}` });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  update(r: THREE.WebGLRenderer, w: World, dt: number, rivals: World[]) {
    const f = w.flowAt(w.x, w.z), px = SPAN / this.n; this.drift.x += f.x * dt; this.drift.y += f.z * dt;
    const cx = Math.round((w.x - this.drift.x) / px), cy = Math.round((w.z - this.drift.y) / px), first = Math.abs(cx - this.cell.x) > this.n;
    this.acc = Math.min(this.acc + dt, 1 / 20); const u = this.mat.uniforms; let shift = new THREE.Vector2(first ? 9 : (cx - this.cell.x) / this.n, first ? 9 : (cy - this.cell.y) / this.n), n = 0;
    if (this.acc < 1 / 60) return; this.cell.set(cx, cy); this.center.set(cx * px + this.drift.x, cy * px + this.drift.y);
    const old = r.getRenderTarget();
    while (this.acc >= 1 / 60) {
      this.acc -= 1 / 60; const swim = w.mode === 'swim' || ground(w.x, w.z) < -.03 ? clampK(1 + (w.y - w.waterRise(w.x,w.z) + .08) * 4) : 0, sx = Math.sin(w.yaw), sz = -Math.cos(w.yaw), v = Math.abs(w.rel), S = u.src.value as THREE.Vector4[];
      const put = (i: number, fwd: number, side: number, rad: number, amp: number) => S[i].set(w.x + sx * fwd - sz * side - this.center.x, w.z + sz * fwd + sx * side - this.center.y, rad, amp * swim);
      put(0, .39, 0, .105, .006 * v + .0012 * Math.sin(w.time * 7)); put(1, -.13, 0, .19, -.0026 * v); const L = Math.sin(w.phase) > 0 ? 1 : -1; put(2, -.42, L * .13, .07, .009 * w.stroke * w.effort * Math.sin(w.time * 31)); if (w.bump > .05) put(3, 0, 0, .25, w.bump * .02 * Math.sin(w.time * 25)); else if(w.roam)put(3,-.67,0,.115,-.026*w.effort*Math.pow(Math.max(0,Math.sin(w.phase)),12)); else put(3, -.62, 0, .085, -.0085 * Math.max(0, -Math.cos(w.phase)) * (.3 + w.effort) * (w.mode === 'swim' ? 1 : 0));
      for (let i = 0; i < 3; i++) { const o = rivals[i]; if (o) S[4 + i].set(o.x + Math.sin(o.yaw) * .2 - this.center.x, o.z - Math.cos(o.yaw) * .2 - this.center.y, .14, o.mode === 'swim' ? .0042 * Math.abs(o.rel) * clampK(1 + (o.y + .08) * 4) : 0); else S[4 + i].w = 0; }
      // Reuse idle swimmer slots for the moving ends of nearby driftwood.
      let slot = 4 + rivals.length;
      for (const list of [w.branches, w.logs]) for (const piece of list) {
        if (slot >= S.length) break;
        if ('afloat' in piece && (!piece.afloat || piece.anchored)) continue;
        const x = piece.x - this.center.x, z = piece.z - this.center.y;
        if (Math.abs(x)>5 || Math.abs(z)>5) continue;
        const strength = Math.min(1, Math.hypot(piece.vx, piece.vz) + Math.abs(piece.w)*.4);
        for (const sign of [-1,1]) {
          if (slot >= S.length) break;
          const arm = sign * piece.len * .39;
          S[slot++].set(x + Math.cos(piece.yaw)*arm, z - Math.sin(piece.yaw)*arm, .075 + piece.r*.4,
            strength * .004 * Math.sin(w.time * 8 + sign));
        }
      }
      u.t.value = this.a.texture; u.shift.value.copy(n++ ? new THREE.Vector2() : shift); r.setRenderTarget(this.b); r.render(this.scene, this.cam); [this.a, this.b] = [this.b, this.a];
    }
    r.setRenderTarget(old);
  }
  dispose() { this.a.dispose(); this.b.dispose(); }
}

export class Water {
  mesh; mat; ripples!: Ripples; private rt: THREE.WebGLRenderTarget | null = null; private vcam = new THREE.PerspectiveCamera(); private scale = 0;
  private lastDams: World['dams'] = [];
  private baseDepth: number[];
  private baseFlow: number[];
  private plane = [new THREE.Plane(new THREE.Vector3(0, 1, 0), .02)];
  constructor(tex: { water: THREE.Texture; grain: THREE.Texture }, env: THREE.Texture | null, private rocks: Obstacle[]) {
    const cols = 40, S0 = -50, S1 = 530, ds = 1.25, rows = Math.round((S1 - S0) / ds), pos: number[] = [], flow: number[] = [], dep: number[] = [], idx: number[] = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const s = S0 + j * ds, u = (i / cols) * 2 - 1, x = centre(s) + Math.sign(u) * Math.pow(Math.abs(u), .85) * (halfWidth(s) + 1.1), f = current(x, -s, rocks);
      pos.push(x, 0, -s); flow.push(f.x, f.z); dep.push(-ground(x, -s)); if (i < cols && j < rows) { const a = j * (cols + 1) + i; idx.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1); }
    }
    this.baseDepth = dep; this.baseFlow = flow;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 2)); g.setAttribute('dep', new THREE.Float32BufferAttribute(dep, 1)); g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, premultipliedAlpha: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { wild: { value:0 }, time: { value: 0 }, nrm: { value: tex.water }, grain: { value: tex.grain }, refl: { value: null }, reflM: { value: new THREE.Matrix4() }, useRefl: { value: 0 }, rip: { value: null }, ripC: { value: new THREE.Vector2() }, ripPx: { value: 1 / 256 }, rocks: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 999, 0, 0)) }, bv: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 999, 0, -1)) }, by: { value: [0, 0, 0, 0] }, curve: { value: [0, 0, 0, 0] }, under: { value: 0 } },
      vertexShader: `attribute vec2 flow;attribute float dep;varying vec3 w;varying vec2 fl;varying float dp;uniform sampler2D rip;uniform vec2 ripC;
void main(){w=position;fl=flow;dp=dep;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
      fragmentShader: `varying vec3 w;varying vec2 fl;varying float dp;uniform float wild,time,useRefl,ripPx,under;uniform float by[4],curve[4];uniform sampler2D nrm,grain,refl,rip;uniform mat4 reflM;uniform vec2 ripC;uniform vec4 rocks[12];uniform vec4 bv[4];${GLSL_SUN}${GLSL_UNDER}
float hitE(vec3 o,vec3 d,vec3 c,vec3 r){o=(o-c)/r;d/=r;float A=dot(d,d),B=dot(o,d),C=dot(o,o)-1.;if(C<0.)return 0.;float D=B*B-A*C;if(D<0.)return 99.;float t=(-B-sqrt(D))/A;return t<0.?99.:t;}
vec2 N(vec2 p,float k){return texture2D(nrm,p*k).rg*2.-1.;}
vec2 flowN(vec2 p,vec2 f,float k,float sp){float a=fract(time*sp),b=fract(a+.5);vec2 n1=N(p-f*(a-.5)/sp,k),n2=N(p-f*(b-.5)/sp+vec2(.37,.71)/k,k);return mix(n1,n2,abs(a*2.-1.));}
vec3 sky(vec3 r){float s=max(dot(r,SUN),0.),y=max(r.y,0.);vec3 c=mix(vec3(.62,.56,.50),vec3(.17,.30,.50),smoothstep(0.,.55,y));c=mix(c,vec3(1.25,.74,.36),pow(s,4.)*.62);return mix(vec3(.055,.065,.035)+hazeCol(r)*.25,c,smoothstep(.10,.34,y+.05*sin(atan(r.x,-r.z)*37.)));}
void main(){
 vec3 toC=cameraPosition-w;float dist=length(toC);vec3 V=toC/dist;float sp=length(fl);vec2 drift=vec2(0.,-.10);
 // Long gravity waves and two shorter capillary bands travel with the local current.
 vec2 crossWind=vec2(.057,.014);
 vec2 waveUV=w.xz+flowN(w.xz,fl+drift,.089,.147)*.14;
 vec2 broad=flowN(waveUV,fl*.76+crossWind,.19,.19);
 vec2 fine=flowN(waveUV*vec2(.75,1.),(fl-crossWind)*vec2(.75,1.),.66,.35);
 vec2 chop=flowN(waveUV.yx,(fl*1.1+crossWind).yx,1.81,.57).yx;
 vec2 n=(broad*.101+fine*.074+chop*.057)*(.64+.82*sp)*mix(.42,1.,exp(-dist*.033));
 n.y*=1.24;
 vec2 ru=(w.xz-ripC)/${SPAN.toFixed(1)}+.5;float hR=0.;
 if(ru.x>0.&&ru.x<1.&&ru.y>0.&&ru.y<1.){float l=texture2D(rip,ru-vec2(ripPx,0)).x,r=texture2D(rip,ru+vec2(ripPx,0)).x,d=texture2D(rip,ru-vec2(0,ripPx)).x,u=texture2D(rip,ru+vec2(0,ripPx)).x;hR=texture2D(rip,ru).x;n+=clamp(vec2(l-r,d-u)*6.5,-.31,.31);}
 float foam=0.,shade=1.;
 vec2 fw=w.xz*1.6;
 float bub=mix(texture2D(grain,fw-fl*1.6*(fract(time*.3)-.5)/.3).b,
               texture2D(grain,fw-fl*1.6*(fract(time*.3+.5)-.5)/.3).b,abs(fract(time*.3)*2.-1.));
 float flecks=texture2D(grain,w.xz*11.+chop*.3+vec2(time*.31,time*1.1)).b;
 for(int i=0;i<12;i++){
   vec2 q=w.xz-rocks[i].xy;float r=rocks[i].z;
   if(dot(q,q)>(r+2.5)*(r+2.5))continue;
   float d=length(q)-r;
   float ring=exp(-abs(d)*9.);
   float below=max(0.,-q.y);
   float trail=abs(q.x)-r*.76+(bub-.5)*.24;
   float tr=exp(-trail*trail*22.)*(1.-smoothstep(-.4,.3,q.y))*exp(-below*1.52);
   float power=smoothstep(.15,.83,rocks[i].w);
   foam+=(ring*.8+tr*.53)*power;
   vec2 rad=normalize(q+1e-4);
   n+=rad*sin(d*22.-time*5.+bub*1.8)*exp(-abs(d)*3.)*.076*(.38+power);
   n+=chop*tr*.19;
   shade*=1.-.56*ring;
 }
 // where water meets fur: the surface climbs the wet hair, light is blocked, and the flank shows through the first centimetres
 float bodyT=99.,cont=0.;vec3 rd=refract(-V,vec3(0.,1.,0.),.752);
 for(int i=0;i<4;i++){vec4 b=bv[i];if(b.w<0.)continue;vec2 q=w.xz-b.xy;if(dot(q,q)>9.)continue;vec2 fd=vec2(sin(b.z),-cos(b.z)),rt=vec2(-fd.y,fd.x);
  float lx=dot(q,rt),lz=-dot(q,fd),up=smoothstep(-.09,-.015,by[i]);vec3 o=vec3(lx,-by[i],lz),dl=vec3(dot(rd.xz,rt),rd.y,-dot(rd.xz,fd));
  if(wild<.5)bodyT=min(bodyT,min(hitE(o,dl,vec3(0.,-.035,.10),vec3(.178,.150,.34)),hitE(o,dl,vec3(0.,.02,-.30),vec3(.10,.11,.21))));
  float size=mix(1.,i==0?1.:i==1?.44:i==2?.91:.70,wild);
  vec2 hq=vec2(lx,lz)/size;
  if(wild>.5){
    // A soft transmission mask follows the submerged haunch and narrow tail root.
    float rump=length((hq-vec2(0.,.20))/vec2(.170,.225));
    float stem=length((hq-vec2(0.,.383))/vec2(.079,.156));
    float cover=1.-smoothstep(.64,1.14,min(rump,stem));
    bodyT=min(bodyT,mix(2.8,.075,pow(cover,.32)*up));
  }
  float radius=mix(.176,.138,wild);
  float e=(length(vec2(hq.x/radius,(hq.y-.07+.11*wild)/.40))-1.)*radius;
  float c=exp(-max(e,0.)*24.)*up;
  cont=max(cont,c);
  n-=normalize(rt*hq.x/.025-fd*(hq.y+.02)/.16+1e-4)*exp(-abs(e)*42.)*.21*up;
  // Pressure ridges diverge from the bow. Additional faint waves leave the hind paws.
  // Distances are in body lengths so the juvenile's wake stays proportional.
  float astern=hq.y+.43;
  float bow=smoothstep(-.05,.17,astern)*(1.-smoothstep(1.45,2.7,astern));
  float motion=up*bow*smoothstep(.03,1.2,b.w);
  // Bend the far wake towards the swimmer's previous track on a turn.
  float trailDist=max(0.,hq.y);
  float transverse=hq.x-curve[i]*trailDist*trailDist;
  float wander=(bub-.5)*.032+fine.x*.024;
  float ripple=abs(transverse)-.096-.35*astern+wander;
  float width=.108+.085*astern;
  float t=ripple/max(.07,width);
  float ridges=sin(t*5.)*exp(-t*t*.78);
  float bowLine=exp(-t*t*5.);
  float stern=abs(transverse)-.12-.30*(hq.y-.21)+wander;
  float narrow=sin(stern*37.-time*3.)*exp(-stern*stern*70.)*smoothstep(.22,.48,hq.y);
  vec2 axis=rt*sign(transverse)+fd*(.35+sign(transverse)*curve[i]*trailDist);
  n+=axis*(.14*ridges+.096*narrow)*motion*(1.+.64*chop.x);
  float line=exp(-abs(e-.014+(bub-.5)*.02)*80.);
  foam+=line*up*(.12+.48*b.w)+bowLine*motion*.18;
  float back=max(0.,hq.y-.3);
  float turbulence=transverse/(.12+back*.105);
  float white=smoothstep(0.,.28,back)*exp(-back*1.64-turbulence*turbulence);
  foam+=white*.29*b.w*up;
  n+=fine*white*.36*b.w*up;
 }
 foam+=smoothstep(.009,.051,hR)*.11*max(bv[0].w,0.);
 vec3 nn=normalize(vec3(n.x,1.,n.y));
 if(under>.5){ // looking up at the surface: a bright, bent window to the sky, and a mirror of the depths around it
  vec3 D=-V,ns2=normalize(vec3(n.x*2.6,1.,n.y*2.6));vec3 rr=refract(D,-ns2,1.33);float inside=step(1e-4,dot(rr,rr));float cosi=abs(dot(D,ns2));
  float win=smoothstep(.655,.74,cosi)*inside;vec3 m=murkCol(reflect(D,-ns2))*1.25;vec3 s=inside>.5?sky(normalize(rr))*1.15+SUNC*pow(max(dot(normalize(rr),SUN),0.),60.)*5.:m;
  vec3 c=mix(m,s,win)+vec3(.55,.55,.30)*pow(clamp(length(n)*1.5,0.,1.),2.)*.35*(1.-win*.5);float a=mix(1.,.72,win);c=murk(c,w-cameraPosition,cameraPosition.y)*a;gl_FragColor=vec4(c,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  return;}
 float d=max(dp,0.);
 foam+=(1.-smoothstep(.0,.11,d))*.31*(.25+sp)+smoothstep(.55,.95,sp)*.16*(1.-smoothstep(.5,1.4,d));
 foam=clamp(foam,0.,1.)*smoothstep(.49,.81,mix(bub,flecks,.54)+foam*.16);
 float nv=max(dot(nn,V),.02);
 float F=.022+.978*pow(1.-nv,5.);
 F=clamp(F+.031*(1.-nv),.025,.98)*(1.-.42*cont);
 vec3 R=reflect(-V,nn);R.y=abs(R.y);
 vec3 rf=sky(R);
 float sunVisible=1.;
 if(useRefl>.5){
    vec4 rp=reflM*vec4(w,1.);
    vec2 ruv=rp.xy/rp.w;
    // Rotate world-space slopes into the reflected camera, including on orbit.
    vec2 bend=(reflM*vec4(n.x,0.,n.y,0.)).xy;
    ruv+=bend*vec2(.27,.12)+vec2(0.,dot(n,V.xz)*.64);
    vec2 edge=min(ruv,1.-ruv);
    vec3 mirrored=min(texture2D(refl,clamp(ruv,.002,.998)).rgb,vec3(3.));
    float weight=smoothstep(-.024,.018,min(edge.x,edge.y));
    rf=mix(rf,mirrored,weight);
    sunVisible=mix(1.,smoothstep(.04,.77,mirrored.r),weight);
 }
 // Skylight is cooler than the direct gold reflection. Absorption in the
 // water column increases with optical path, preserving clear shallow banks.
 rf*=vec3(.86,.99,1.15)*(1.-.23*cont);
 float path=min(d/max(nv,.42),bodyT);
 float trans=exp(-1.26*path);
 float lit=.56+.44*smoothstep(0.,1.,dot(vec3(-SUN.x,0.,-SUN.z),V)*.5+.5);
 vec3 deep=mix(vec3(.033,.077,.063),vec3(.012,.046,.048),smoothstep(.3,2.1,path))*lit;
 deep*=shade;
 vec3 H=normalize(V+SUN);
 float ns=max(dot(nn,H),0.);
 float spec=(pow(ns,1810.)*7.+pow(ns,155.)*.10)*sunVisible;
 vec3 c=deep*(1.-trans)*(1.-F)+rf*F+SUNC*spec*smoothstep(0.,.08,d);
 float a=1.-trans*(1.-F);
 vec3 fc=vec3(.86,.91,.85);
 c=mix(c,fc,foam*.81);a=mix(a,1.,foam*.81);
 float hz=hazeAmt(dist,0.);
 c=mix(c,hazeCol(-V)*a,hz*.7);
 // Apply ACES and output encoding to straight radiance, then premultiply
 // in the destination color space. This avoids a pale fringe at low alpha.
 gl_FragColor=vec4(c/max(a,.001),a*smoothstep(-.015,.026,dp));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 gl_FragColor.rgb*=gl_FragColor.a;
}` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  configure(scale: number, ripple: number) { this.scale = scale; this.ripples?.dispose(); this.ripples = new Ripples(ripple); this.mat.uniforms.ripPx.value = 1 / ripple; this.mat.uniforms.useRefl.value = scale ? 1 : 0; this.rt?.dispose(); this.rt = null; }

  update(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, w: World, rivals: World[], under: boolean, dt: number, hide: THREE.Object3D[], mirror: (on: boolean) => void) {
    // The branch graph is replaced only on topology changes. Recompute just
    // the old and new pooling areas, keeping shader and physics in agreement.
    if (w.dams !== this.lastDams) {
      const changed = [...this.lastDams, ...w.dams];
      this.lastDams = w.dams;
      if (changed.length) {
        const { position, flow, dep } = this.mesh.geometry.attributes;
        for (let i=0; i<position.count; i++) {
          const x = position.getX(i), z = position.getZ(i);
          if (!changed.some(d => Math.abs(z-d.z) <= 10 && Math.abs(x-d.x) <= 4)) continue;
          const level = w.waterRise(x,z), f = w.dams.length ? w.flowAt(x,z) : null;
          position.setY(i,level);
          dep.setX(i,this.baseDepth[i]+level);
          flow.setXY(i,f?.x ?? this.baseFlow[i*2],f?.z ?? this.baseFlow[i*2+1]);
        }
        position.needsUpdate = dep.needsUpdate = flow.needsUpdate = true;
      }
    }
    const u = this.mat.uniforms; u.wild.value=w.roam?1:0;u.time.value += dt; this.ripples.update(r, w, dt, rivals); u.under.value = under ? 1 : 0; u.rip.value = this.ripples.a.texture; u.ripC.value.copy(this.ripples.center);
    [w, ...rivals].forEach((o, i) => { (u.bv.value as THREE.Vector4[])[i].set(o.x, o.z, o.yaw, o.mode === 'swim' ? clamp(o.rel / 1.7, 0, 1.5) : -1); u.by.value[i] = o.y - w.waterRise(o.x,o.z);
      const bend = clamp(.45*o.yawRate/Math.max(.7,Math.abs(o.rel)),-.34,.34);
      u.curve.value[i] += (bend-u.curve.value[i])*(1-Math.exp(-dt*3.4)); }); for (let i = rivals.length + 1; i < 4; i++) (u.bv.value as THREE.Vector4[])[i].w = -1;
    // Orbiting upstream should retain foam on rocks behind the swimmer too.
    const distance = (o:Obstacle) => (o.x-w.x)**2+(o.z-w.z)**2;
    const near = this.rocks.filter(o => Math.abs(o.z-w.z)<40).sort((a,b)=>distance(a)-distance(b)).slice(0,12); (u.rocks.value as THREE.Vector4[]).forEach((v, i) => near[i] ? v.set(near[i].x, near[i].z, near[i].r * .9, w.flowAt(near[i].x, near[i].z + near[i].r + .3).speed) : v.set(0, 999, 0, 0));
    if (!this.scale || under) return;
    const size = r.getDrawingBufferSize(new THREE.Vector2()).multiplyScalar(this.scale).floor();
    if (!this.rt || this.rt.width !== size.x || this.rt.height !== size.y) { this.rt?.dispose(); this.rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType }); u.refl.value = this.rt.texture; }
    const v = this.vcam, dir = cam.getWorldDirection(new THREE.Vector3()), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion); up.y *= -1; dir.y *= -1;
    v.position.set(cam.position.x, -cam.position.y, cam.position.z); v.up.copy(up); v.lookAt(v.position.clone().add(dir)); v.near = cam.near; v.far = cam.far; v.projectionMatrix.copy(cam.projectionMatrix); v.projectionMatrixInverse.copy(cam.projectionMatrixInverse); v.updateMatrixWorld();
    u.reflM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    this.mesh.visible = false; const had = hide.map(h => h.visible); hide.forEach(h => h.visible = false); mirror(true); const old = r.getRenderTarget(), sh = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; r.clippingPlanes = this.plane; r.setRenderTarget(this.rt); r.clear(); r.render(scene, v); r.setRenderTarget(old); r.clippingPlanes = []; r.shadowMap.autoUpdate = sh; hide.forEach((h, i) => h.visible = had[i]); mirror(false); this.mesh.visible = true;
  }
}
