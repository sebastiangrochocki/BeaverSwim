import * as T from 'three';
import { rng } from '../sim/river.ts';

/** Seeded guard hairs laid over broader locks. Continuous, wrapped strokes
 * avoid both a regular cell boundary and a seam down the animal's back. */
export function makeCoat(){
  const n=512, r=rng(2913), field=new Float32Array(n*n);
  for(const fine of [false,true]){
    const count=fine?36000:2100;
    for(let i=0;i<count;i++){
      const x=r()*n,y=r()*n,length=(fine?6:15)*(1+r()*2);
      const width=fine?.65+r()*.65:2+r()*4,curve=(r()-.5)*width;
      const slope=(r()-.5)*.24,amp=(r()-.5)*(fine?1.5:.68);
      for(let j=0;j<length;j++){
        const h=j/length,fade=Math.sin(h*Math.PI),cx=x+slope*j+curve*fade;
        const row=((Math.floor(y)+j)&511)*n;
        for(let k=Math.ceil(cx-width);k<=cx+width;k++){
          const a=(k-cx)/width;
          field[row+(k&511)]+=amp*fade*(1-a*a)**2;
        }
      }
    }
  }
  const bytes=new Uint8ClampedArray(n*n*4);
  for(let i=0;i<field.length;i++){
    const row=i&~511;
    bytes[i*4]=128+85*(field[row+((i+1)&511)]-field[row+((i-1)&511)]);
    bytes[i*4+1]=128+90*(field[(i+n)%field.length]-field[(i-n+field.length)%field.length]);
    bytes[i*4+2]=128+95*field[i];bytes[i*4+3]=255;
  }
  const tex=new T.DataTexture(new Uint8Array(bytes.buffer),n,n);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.generateMipmaps=true;
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.anisotropy=4;tex.needsUpdate=true;
  return tex;
}
