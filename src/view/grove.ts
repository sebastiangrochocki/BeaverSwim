import * as T from 'three';
import {rng, ground, centre, halfWidth, noise2} from '../sim/river.ts';
import {SUN} from './common.ts';

// Each bent frond carries a hand-shaped blade mask. A single shared atlas
// keeps the hundreds of individual leaflets out of the triangle budget.
function pinnae(){
  const c=document.createElement('canvas'),r=rng(843);
  c.width=256;c.height=768;
  const g=c.getContext('2d')!;
  g.fillStyle='#80913b';g.fillRect(125,12,6,756);
  for(let j=0;j<27;j++)for(const side of [-1,1]){
    const f=j/27,y=710-650*f+r()*8,l=115*(1-.82*f)*(.83+r()*.22);
    g.save();g.translate(128,y);g.scale(side,1);g.rotate(-.27-.44*f);
    const color=g.createLinearGradient(0,0,l,0);
    color.addColorStop(0,'#415520');color.addColorStop(.55,'#789330');
    color.addColorStop(1,r()<.25?'#c2af48':'#9db943');
    g.fillStyle=color;g.beginPath();g.moveTo(-2,3);
    for(let i=0;i<12;i++)g.lineTo(l*i/12,-(8+5*r())*(1-i/15));
    g.quadraticCurveTo(l,-1,l,-6);
    g.bezierCurveTo(l*.7,6,l*.25,16,-2,6);g.fill();
    g.strokeStyle='#cbd56090';g.beginPath();g.moveTo(0,1);g.lineTo(l*.86,-2);g.stroke();
    g.restore();
  }
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;return texture;
}

export function fern(){
  const p:number[]=[],uv:number[]=[],indices:number[]=[],colors:number[]=[],r=rng(8190);
  for(let j=0;j<9;j++){
    const a=2.4*j,len=.23+r()*.32,h=.18+r()*.22;
    for(let i=0;i<=5;i++){
      const u=i/5,d=u*u*len,y=h*Math.sin(u*(2.84-len*1.6)),b=p.length/3;
      for(const s of [-1,1]){
        const w=s*len*.21;
        p.push(Math.cos(a)*d-Math.sin(a)*w,y+.15*w,Math.sin(a)*d+Math.cos(a)*w);
        uv.push((s+1)*.5,u);
        const light=.15+u*.88; colors.push(light,light,light);
      }
      if(i)indices.push(b-2,b,b+1,b-2,b+1,b-1);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(indices);g.computeVertexNormals();
  return {geometry:g,texture:pinnae()};
}

// Fixed world-space shafts through gaps. Project the cross-section toward
// the eye while retaining the same solar axis and ground contact as we orbit.
// Depth testing lets trunks and foliage interrupt the scattered light.
export function shafts(grain:T.Texture,time:{value:number}){
  const r=rng(4331),pos:number[]=[],corner:number[]=[],seed:number[]=[],idx:number[]=[];
  for(let i=0;i<3500;i++){
    const z=42-r()*570,side=r()<.5?-1:1;
    const x=centre(-z)+side*(halfWidth(-z)+1+59*r()**1.4);
    if(noise2(x*.12,z*.13)<.27)continue;
    const h=ground(x,z)-.35,phase=r(),b=pos.length/3;
    for(const t of [0,1])for(const s of [-1,1]){
      pos.push(x,h,z);corner.push(s,t);seed.push(phase);
    }
    idx.push(b,b+1,b+3,b,b+3,b+2);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('corner',new T.Float32BufferAttribute(corner,2));
  g.setAttribute('seed',new T.Float32BufferAttribute(seed,1));g.setIndex(idx);
  const m=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,forceSinglePass:true,
    uniforms:{time,grain:{value:grain},sun:{value:SUN},reach:{value:37}},
    vertexShader:`
    uniform vec3 sun;uniform float reach;
    attribute vec2 corner;attribute float seed;
    varying vec2 coord;varying float strength;varying float shift;varying vec3 worldPos;
    void main(){
      vec3 delta=position-cameraPosition;
      float farFade=1.-smoothstep(reach*.62,reach,length(delta));
      if(farFade<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
      vec3 crossAxis=normalize(cross(delta,sun)+vec3(.00001));
      float u=corner.y;
      worldPos=position+sun*u*(13.+seed*9.)+crossAxis*corner.x*mix(1.7,.56,u)*(.5+seed);
      coord=corner;shift=seed;
      float phase=max(dot(normalize(delta),sun),0.);
      strength=farFade*(.25+.75*phase*phase)*(.65+.45*seed);
      gl_Position=projectionMatrix*viewMatrix*vec4(worldPos,1.);
    }`,
    fragmentShader:`
    uniform sampler2D grain;uniform float time;
    varying vec2 coord;varying float strength;varying float shift;varying vec3 worldPos;
    void main(){
      float d=distance(worldPos,cameraPosition);
      float fade=smoothstep(.0,.105,coord.y)*(1.-smoothstep(.6,1.,coord.y))*smoothstep(1.5,6.,d);
      float soft=1.-smoothstep(.04,1.,abs(coord.x));
      vec2 uv=vec2(coord.x*.38+shift,shift*6.+time*.011);
      float holes=texture2D(grain,uv).b;
      float streak=texture2D(grain,uv*vec2(4.,2.)).b;
      float light=(.10+smoothstep(.38,.72,holes)*(.22+.68*streak))*soft;
      gl_FragColor=vec4(1.,.79,.45,light*strength*fade*.49);
    }`
  });
  const mesh=new T.Mesh(g,m);mesh.frustumCulled=false;mesh.renderOrder=7;
  return mesh;
}

export function scatterGrove(){
  const r=rng(881),d=new T.Object3D(),fronds:T.Matrix4[]=[],stones:T.Matrix4[]=[];
  for(let i=0;i<6900;i++){
    const z=40-r()*560,e=1+r()**1.26*58;
    const x=centre(-z)+(r()<.5?1:-1)*(halfWidth(-z)+e);
    if(noise2(x*.21,z*.21)<.34||Math.abs(e-15-3*Math.sin(-z*.11))<.9)continue;
    if(r()<.17){
      const size=.08+r()**1.8*.46;
      d.position.set(x,ground(x,z)-.04,z);d.rotation.set(r()*.25,r()*6.28,r()*.28);
      d.scale.set(size,size*.56,size*.88);d.updateMatrix();stones.push(d.matrix.clone());
    }
    for(let j=0;j<3;j++){
      const a=x+r()*1.7,b=z+r()*1.7;
      d.position.set(a,ground(a,b)-.055,b);
      if(d.position.y<.14)continue;
      d.rotation.set((r()-.5)*.24,r()*6.28,(r()-.5)*.23);
      d.scale.setScalar(.46+r()*.89);d.updateMatrix();fronds.push(d.matrix.clone());
    }
  }
  return {fronds,stones};
}
