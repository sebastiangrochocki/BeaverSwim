import * as T from 'three';
import { rng } from '../sim/river.ts';

// Two periodic sediment beds, generated once. A texel is ~3 mm in the near
// layer. Everything wraps, including erosion and overlapping stone footprints.
const N = 512, M = N-1;
const at = (x:number,y:number) => (x&M) + ((y&M)*N);
const field = () => new Float32Array(N*N);

function substrate(random:()=>number) {
  const height = field();
  for(let n=4;n<=N;n*=2){
    const v=new Float32Array(n*n);
    const amplitude=1.6*Math.pow(32/n,.68);
    for(let i=0;i<v.length;i++) v[i]=(random()-.5)*amplitude;
    for(let y=0;y<N;y++){
      const fy=y*n/N, a=Math.floor(fy)*n, b=(a+n)%v.length;
      let t=fy%1;
      t*=t*(3-2*t);
      for(let x=0;x<N;x++){
        const fx=x*n/N, i=Math.floor(fx), j=(i+1)%n;
        let s=fx%1;
        s*=s*(3-2*s);
        height[y*N+x]+=(v[a+i]*(1-s)+v[a+j]*s)*(1-t)+(v[b+i]*(1-s)+v[b+j]*s)*t;
      }
    }
  }
  // Short downhill runs lift material on steeper grades and settle it where
  // velocity drops. This carves the *material*, keeping player contacts intact.
  for(let i=0;i<8000;i++){
    let x=Math.floor(random()*N),y=Math.floor(random()*N),load=0;
    for(let step=0;step<34;step++){
      const here=at(x,y);
      let drop=0, tx=x, ty=y;
      for(let j=0;j<8;j++){
        const dx=cx[j],dy=cy[j];
        const slope=height[here]-height[at(x+dx,y+dy)];
        if(slope>drop){drop=slope;tx=x+dx;ty=y+dy}
      }
      if(drop===0||step===33){height[here]+=load;break}
      const change=.34*(drop*.72-load);
      height[here]-=change;load+=change;
      x=tx;y=ty;
    }
  }
  return height;
}

const cx=[1,0,-1,0,1,1,-1,-1],cy=[0,1,0,-1,1,-1,-1,1];
export function sediment(gravel:boolean) {
  const R=rng(gravel?817:101), bed=substrate(R), height=bed.slice(), tint=field();
  for(let j=0;j<height.length;j++) tint[j]=.19+.016*bed[j]+(R()-.5)*.11;

  // Rounded gravel and fluvial grit. Write the upper envelope so grains
  // partially bury one another instead of reading as isolated spots.
  for(let i=0;i<(gravel?18500:3400);i++){
    const x=Math.floor(R()*N), y=Math.floor(R()*N);
    const r=1+R()**6*(gravel?16:5), w=r*(.45+.53*R());
    const base=bed[at(x,y)]-.19*r, rise=r*(.44+R()*.38);
    const a=R()*Math.PI,c=Math.cos(a),s=Math.sin(a);
    const tone=.42+R()*.39, edge=R()*.35;
    for(let v=-Math.ceil(r);v<=r;v++)for(let u=-Math.ceil(r);u<=r;u++){
      const p=at(x+u,y+v);
      const dx=(c*u+s*v)/r, dy=(c*v-s*u)/w;
      const d=dx*dx+dy*dy*(1+edge*dx)+.09*(bed[p]-bed[at(x,y)]);
      if(d>1)continue;
      const h=base+rise*Math.sqrt(1-d);
      if(h<=height[p])continue;
      height[p]=h; tint[p]=tone+(R()-.5)*.04;
    }
  }
  if(!gravel){
    // Fallen needles, curled slivers of bark, and short root fibres.
    for(let i=0;i<2280;i++){
      const x=R()*N,y=R()*N,len=4+R()**3*29,a=R()*6.283;
      const c=Math.cos(a),s=Math.sin(a),curve=R()*6-3,width=.54+R()**4*1.7,tone=.84+.16*R();
      for(let j=0;j<len;j++){
        const f=j/len,bend=curve*f*f;
        for(let side=-width;side<width;side++){
          const p=at(Math.floor(x+c*j-s*(bend+side)),Math.floor(y+s*j+c*(bend+side)));
          if(tint[p]>.4)continue;
          height[p]+=.46+width*.29;tint[p]=tone;
        }
      }
    }
    // Tapered, folded leaf litter. The occlusion bake sees each curled edge.
    for(let i=0;i<45;i++){
      const x=R()*N,y=R()*N,len=7+R()*16,a=R()*6.283;
      const c=Math.cos(a),s=Math.sin(a),width=(.22+R()*.33)*len,tone=.87+.115*R();
      for(let j=0;j<len;j++){
        const f=j/len,bend=Math.sin(f*Math.PI);
        for(let side=-width*bend;side<width*bend;side++){
          const p=at(Math.floor(x+c*j-s*side),Math.floor(y+s*j+c*side));
          height[p]+=.9+Math.abs(side/width)*1.5;
          tint[p]=tone-.02*Math.abs(side/width);
        }
      }
    }
  }

  // Pack X/Z normal, local horizon visibility and material tone in one sample.
  const data = new Uint8ClampedArray(N*N*4);
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const i=at(x,y), h=height[i];
    const nx=(height[at(x-1,y)]-height[at(x+1,y)])*.7;
    const nz=(height[at(x,y-1)]-height[at(x,y+1)])*.7;
    const k=127 / Math.sqrt(1+nx*nx+nz*nz);
    let occlusion=0;
    for(let j=0;j<8;j++){
      const dx=cx[j],dy=cy[j];
      const slope=Math.max(0,
        (height[at(x+dx*2,y+dy*2)]-h)*.50,
        (height[at(x+dx*6,y+dy*6)]-h)*.167,
        (height[at(x+dx*16,y+dy*16)]-h)*.0625);
      occlusion+=Math.min(.85,slope);
    }
    data[4*i]=128+k*nx;
    data[4*i+1]=128+k*nz;
    data[4*i+2]=255-occlusion*31;
    data[4*i+3]=255*tint[i];
  }
  const map=new T.DataTexture(new Uint8Array(data.buffer),N,N);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.generateMipmaps=true;map.anisotropy=4;
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

// One single-channel map for broad contact shading. Coordinates span the full
// valley at 16 cm per sample, independent of the vegetation detail distance.
export class GroundAO {
  private size=1024;
  private pixels=new Uint8Array(this.size*this.size*4).fill(255);
  texture=new T.DataTexture(this.pixels,this.size,this.size*4,T.RedFormat);
  constructor(){
    const t=this.texture;
    t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;
    t.magFilter=T.LinearFilter;t.needsUpdate=true;
  }
  shade(x:number,z:number,r:number,strength:number){
    const scale=this.size/160;
    const a=(x+80)*scale-.5,b=(z+560)*scale-.5;
    const radius=Math.max(1.35,r*scale),ir=1/(radius*radius);
    for(let j=Math.ceil(b-radius);j<=b+radius;j++)for(let i=Math.ceil(a-radius);i<=a+radius;i++){
      const f=1-((j-b)**2+(i-a)**2)*ir;
      if(f<=0||i<0||i>=this.size||j<0||j>=this.size*4)continue;
      const p=j*this.size+i;
      this.pixels[p]=Math.max(51,this.pixels[p]*(1-strength*f*f));
    }
  }
}

export const splat = `
  // Blend by height, slope, exposed beach and irregular sediment pockets.
  vec2 bedUV=vW.xz;
  vec3 macro=texture2D(grain,bedUV*.095).rgb;
  vec3 patchNoise=texture2D(grain,bedUV*.37+macro.rg*.011).rgb;
  float hill=1.-clamp(normalize(vWN).y,0.,1.);
  vec2 warped=bedUV+vec2(.12,.06)*vW.y+(patchNoise.rg-.5)*.021;
  mat2 rotateBank=mat2(.8,.6,-.6,.8);
  vec4 humus=texture2D(soilTile,warped*.611);
  vec4 rock=texture2D(shingleTile,rotateBank*warped*.446);
  vec4 speck=texture2D(soilTile,rotateBank*warped*1.783);
  float relief=humus.b-.70;
  float strand=vW.y+(patchNoise.b-.45)*.34+relief*.085;
  float shore=1.-smoothstep(-.16,.41,strand);
  float grit=clamp(.24*vB+.76*shore+.36*hill+.70*(macro.b-.45)+.4*(patchNoise.b-.5),0.,1.);
  float stones=smoothstep(.15,.83,grit+.18*(rock.b-.65));
  float forest=smoothstep(.08,.58,strand)*(1.-vB*.93);
  float moss=forest*smoothstep(.44,.68,macro.b+.46*(patchNoise.b-.47)+relief*.56+.28*(speck.b-.63)-.55*hill);
  // Water pools in the lower parts of concave, shaded patches. Stone
  // tops dry sooner than hollows along the same contour.
  float seep=(1.-smoothstep(.32,.68,patchNoise.b+relief*.31+.13*(macro.b-.5)))*mix(1.,.53,forest);
  float wet=max(1.-smoothstep(.0,.58,strand+relief*.25),.8*seep)*(1.-.85*moss);
  float film=max(1.-smoothstep(.0,.27,strand-.06+relief*.23),seep*seep*(1.-moss)*.71)*(1.-smoothstep(.42,.85,stones));
  float wood=smoothstep(.796,.87,humus.a);
  float chip=smoothstep(.36,.58,humus.a)*(1.-wood);
  vec3 clay=mix(vec3(.046,.025,.013),vec3(.195,.109,.049),clamp(humus.a*2.35+patchNoise.b*.5-.17,0.,1.));
  clay=mix(clay,vec3(.146,.093,.055)*(.45+humus.a),chip);
  float leafShade=clamp((humus.a-.83)*5.,0.,1.);
  vec3 needles=mix(vec3(.052,.031,.009),vec3(.295,.133,.030),leafShade);
  vec3 stone=mix(vec3(.071,.064,.058),vec3(.30,.274,.211),clamp((rock.a-.38)*2.1,0.,1.));
  stone*=mix(vec3(.7,.82,.96),vec3(1.23,.84,.61),smoothstep(.35,.66,macro.b*.48+rock.a*.52));
  vec3 velvet=mix(vec3(.022,.031,.009),vec3(.104,.124,.021),clamp((speck.b-.58)*1.46+macro.b*.58,0.,1.));
  vec3 col=mix(mix(clay,stone,stones),velvet,moss);
  col=mix(col,needles,wood*(1.-stones)*(.96-.22*moss));
  float microAO=mix(humus.b,rock.b,stones);
  float contact=texture2D(groundAO,(vW.xz+vec2(80.,560.))/vec2(160.,640.)).r;
  col*=contact*mix(.10,1.22,microAO)*mix(.48,1.24,speck.b)*(.64+.76*patchNoise.b);
  col*=mix(vec3(1.),vec3(.59,.53,.45),wet);
  // Shallow light focuses on protruding gravel. Avoid doubling the underwater pass.
  if(vW.y<0.&&fogDensity<.5){
    vec2 p=vW.xz-vW.y*vec2(1.21,-3.03);
    float ca=texture2D(wn,p*.42+wv*vec2(.03,.05)).b*texture2D(wn,p.yx*.36-wv*vec2(.04,.02)).b;
    col*=1.08+smoothstep(.24,.57,ca)*1.45*exp(vW.y*1.6);
  }
  vec2 proj=(vW.xz-vW.y*vec2(1.212,-3.03))*.055;
  float windowLight=smoothstep(.43,.64,texture2D(grain,proj).b);
  float shaft=texture2D(grain,proj*3.1+wv*.00072).b;
  col*=mix(vec3(1.),vec3(.89)+vec3(2.4,1.75,.7)*windowLight*shaft,forest);
  diffuseColor.rgb=col;
`;

export const soilRoughness = `
  float roughnessFactor=mix(.89,.28,wet);
  roughnessFactor=mix(roughnessFactor,.17,film);
  roughnessFactor=clamp(roughnessFactor+.16*(microAO-.52)+.08*(speck.b-.6),.14,.99);
  if(vW.y<-.01)roughnessFactor=.88;
`;

export const soilNormals = `
  vec2 nFine=transpose(rotateBank)*(speck.rg*2.-1.);
  vec2 nMud=humus.rg*2.-1.;
  vec2 nPebble=transpose(rotateBank)*(rock.rg*2.-1.);
  vec2 gradient=mix(nMud,nPebble,stones)+nFine*(.23+.40*moss);
  gradient+=.25*(patchNoise.rg-.5);
  vec3 delta=vec3(gradient.x,0.,gradient.y);
  delta-=normalize(vWN)*dot(normalize(vWN),delta);
  normal=normalize(normal+mat3(viewMatrix)*delta*mix(.83,.43,film));
`;
