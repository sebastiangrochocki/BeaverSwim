import * as THREE from 'three';

export const SUN = new THREE.Vector3(.40, .33, -1).normalize(); // low, ahead and to the right: warm rim light, glitter on the water
export const SUN_COLOR = new THREE.Color(1, .70, .42);
export const HAZE = new THREE.Color(.50, .47, .43), SUN_HAZE = new THREE.Color(1.35, .80, .42);
const v3 = (v: { x?: number; y?: number; z?: number; r?: number; g?: number; b?: number }) => v instanceof THREE.Color ? `vec3(${v.r.toFixed(4)},${v.g.toFixed(4)},${v.b.toFixed(4)})` : `vec3(${v.x!.toFixed(4)},${v.y!.toFixed(4)},${v.z!.toFixed(4)})`;
export const GLSL_SUN = `const vec3 SUN=${v3(SUN)};const vec3 SUNC=${v3(SUN_COLOR)};const vec3 HAZE=${v3(HAZE)};const vec3 SUNHAZE=${v3(SUN_HAZE)};
vec3 hazeCol(vec3 d){float a=max(dot(normalize(d),SUN),0.);return mix(HAZE,SUNHAZE,pow(a,5.)*.75);}
float hazeAmt(float dist,float y){return 1.-exp(-dist*.0072*(.45+.9*exp(-max(y,0.)*.16)));}`;

/** Under water: colour is absorbed with distance (red first) and replaced by glowing green-brown murk. */
export const GLSL_UNDER = `
vec3 murkCol(vec3 d){d=normalize(d);float u=d.y*.5+.5,s=max(dot(d,SUN),0.);return mix(vec3(.014,.030,.018),vec3(.13,.185,.085),pow(u,1.7))+vec3(.42,.36,.13)*pow(s,5.)*.6;}
vec3 murk(vec3 c,vec3 d,float cy){float l=length(d);if(d.y+cy>0.)l*=clamp(-cy/max(d.y,1e-3),0.,1.);vec3 T=exp(-l*vec3(.36,.215,.31));return mix(murkCol(d),c,T);}
vec2 ch2(vec2 p){return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453);}
float cell(vec2 p,float t){vec2 g=floor(p),f=fract(p);float a=9.,b=9.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 o=vec2(x,y),h=ch2(g+o);h=.5+.42*sin(t+6.2831*h);float d=length(o+h-f);if(d<a){b=a;a=d;}else b=min(b,d);}return b-a;}
float caustic(vec2 p,float t){t=(t-1.)*1.6;p+=.16*vec2(sin(p.y*2.3+t),cos(p.x*2.1-t));float e=min(cell(p*1.9,t),cell(p*2.7+4.,-t*.8)*1.15);return pow(1.-smoothstep(0.,.42,e),3.)*1.5;}`;

// Every built-in material gets haze that glows towards the sun and settles near the water.
THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG\nvarying vec3 vFogW;\n#endif`;
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG\nvFogW=transpose(mat3(viewMatrix))*mvPosition.xyz;\n#endif`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\nuniform vec3 fogColor;uniform float fogDensity;varying vec3 vFogW;\n${GLSL_SUN}${GLSL_UNDER}\n#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG\nif(fogDensity>.5){vec3 fw=vFogW+cameraPosition;gl_FragColor.rgb=murk(gl_FragColor.rgb*(fw.y<0.?.55+caustic(fw.xz-SUN.xz/SUN.y*fw.y,fogDensity)*.85*exp(fw.y*.55):1.),vFogW,cameraPosition.y);}else gl_FragColor.rgb=mix(gl_FragColor.rgb,hazeCol(vFogW),hazeAmt(length(vFogW),vFogW.y+cameraPosition.y));\n#endif`;

export type Quality = 'high' | 'medium' | 'low';
export const PRESET = {
  high: { shells: 18, reflect: .5, shadow: 2048, ratio: 2, ripple: 256, treeNear: 34, grass: 1 },
  medium: { shells: 11, reflect: .3, shadow: 1024, ratio: 1.5, ripple: 256, treeNear: 24, grass: .6 },
  low: { shells: 6, reflect: 0, shadow: 512, ratio: 1.1, ripple: 128, treeNear: 14, grass: .3 },
} as const;

/** Tileable detail textures, made once at start-up. */
export function makeTextures() {
  const N = 256, tex = (data: Uint8Array, srgb = false, n = N) => { const t = new THREE.DataTexture(data as any, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  const field = (fn: (h: Float32Array) => void) => { const h = new Float32Array(N * N); fn(h); return h; };
  const pack = (h: Float32Array, k: number) => { // rg: slope, b: height, a: 1
    let lo = 1e9, hi = -1e9; for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); } const d = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, sx = h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N], sy = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x];
      d[i * 4] = Math.max(0, Math.min(255, 127.5 - sx * k)); d[i * 4 + 1] = Math.max(0, Math.min(255, 127.5 - sy * k)); d[i * 4 + 2] = (h[i] - lo) / (hi - lo) * 255; d[i * 4 + 3] = 255; } return tex(d); };
  let seed = 3; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const water = field(h => { for (let w = 0; w < 44; w++) { const a = (R() - .5) * 2.9, m = 2 + Math.pow(R(), 1.4) * 17, kx = Math.round(Math.sin(a) * m), ky = Math.round(Math.cos(a) * m), p = R() * 6.28, amp = 1 / Math.pow(Math.hypot(kx, ky) + 1, 1.15);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const s = Math.sin((kx * x + ky * y) / N * 6.2832 + p); h[y * N + x] += amp * (s + .25 * s * s); } } });
  const grain = field(h => { for (let o = 0; o < 6; o++) { const n = 5 << o, g = Array.from({ length: n * n }, R), a = Math.pow(.58, o);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N * n, v = y / N * n, i = u | 0, j = v | 0; let p = u - i, q = v - j; p = p * p * (3 - 2 * p); q = q * q * (3 - 2 * q); const G = (a: number, b: number) => g[(b % n) * n + a % n];
      h[y * N + x] += a * ((G(i, j) * (1 - p) + G(i + 1, j) * p) * (1 - q) + (G(i, j + 1) * (1 - p) + G(i + 1, j + 1) * p) * q); } } });
  return { water: pack(water, 330), grain: pack(grain, 420), needles: needles() };
}
function needles() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d')!; let s = 9; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  g.fillStyle = 'rgba(38,54,24,0)'; g.fillRect(0, 0, 512, 256); g.lineCap = 'round';
  const twig = (x: number, y: number, a: number, L: number, dep: number) => {
    const ex = x + Math.cos(a) * L, ey = y + Math.sin(a) * L; g.strokeStyle = '#3a2a1c'; g.lineWidth = dep ? 2 : 4; g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
    const n = L / 1.8; for (let i = 0; i < n; i++) { const u = i / n, px = x + (ex - x) * u, py = y + (ey - y) * u; for (const side of [-1, 1]) { const b = a + side * (.65 + R() * .5), l = (9 + R() * 8) * (1 - u * .35), t = R(); g.strokeStyle = `rgb(${40 + t * 44},${62 + t * 48},${26 + t * 18})`; g.lineWidth = 2.7; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * l, py + Math.sin(b) * l); g.stroke(); } }
    if (!dep) for (let i = 1; i < 17; i++) { const u = i / 17, side = i % 2 ? 1 : -1; twig(x + (ex - x) * u, y, a + side * (.72 + R() * .25), (118 - 78 * u) * (.75 + R() * .3), 1); }
  };
  twig(0, 128, 0, 494, 0);
  // solid colour under transparent texels stops pale fringes at distance
  const im = g.getImageData(0, 0, 512, 256), d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = 48; d[i + 1] = 66; d[i + 2] = 30; }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), 512, 256, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}

export function makeSky() {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uEnv: { value: 0 } },
    vertexShader: `varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}`,
    fragmentShader: `varying vec3 d;uniform float uEnv;${GLSL_SUN}
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float f4(vec2 p){float a=.5,r=0.;for(int i=0;i<5;i++){r+=a*n(p);p=p*2.07+3.1;a*=.5;}return r;}
void main(){vec3 v=normalize(d);float y=max(v.y,0.),s=max(dot(v,SUN),0.);
 vec3 c=mix(vec3(.62,.56,.50),vec3(.15,.32,.58),smoothstep(0.,.5,y));
 c=mix(c,vec3(1.25,.74,.36),pow(s,4.)*.62*(1.-y));
 vec2 q=v.xz/(v.y+.16);float cl=smoothstep(.52,.86,f4(q*vec2(.75,1.5)+4.));
 c=mix(c,mix(vec3(.66,.55,.52),vec3(1.7,1.02,.60),pow(s,3.)),cl*.72*smoothstep(.02,.22,v.y));
 c+=SUNC*(pow(s,48.)*.9+pow(s,900.)*mix(14.,3.,uEnv));
 float az=atan(v.x,-v.z);
 for(int i=0;i<3;i++){float k=float(i);float r=mix(.155,.075,k/2.)*(.45+.95*f4(vec2(az*(3.2+k*2.4)+k*9.,k)))+.010*(2.-k)*0.+.012*n(vec2(az*(60.+50.*k),k))*k;
  float e=smoothstep(r+.0025,r-.0025,v.y);vec3 rc=mix(mix(vec3(.36,.40,.46),vec3(.10,.135,.10),k/2.),hazeCol(v),.62-.17*k);c=mix(c,rc,e);}
 if(v.y<0.)c=mix(hazeCol(v),vec3(.06,.07,.04),uEnv);
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}` });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m); mesh.frustumCulled = false; mesh.renderOrder = -10; return mesh;
}
