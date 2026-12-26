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

// Seed tapered guard hairs by surface area, once per asset. The three
// corners of each tuft follow the same interpolated skin weights. This
// gives the silhouette a broken edge even in a deep bend of the neck.
export function guardHairs(surface:T.BufferGeometry){
  const r=rng(4951),idx=surface.index!;
  const {position,normal,color,skinIndex,skinWeight}=surface.attributes;
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  const at=new T.Vector3(),n=new T.Vector3(),flow=new T.Vector3(),across=new T.Vector3();
  const positions:number[]=[],normals:number[]=[],colors:number[]=[],bones:number[]=[],weights:number[]=[];
  const uv:number[]=[];
  const influence=new Map<number,number>();
  for(let i=0;i<idx.count;i+=3){
    const tri=[idx.getX(i),idx.getX(i+1),idx.getX(i+2)];
    a.fromBufferAttribute(position,tri[0]);
    b.fromBufferAttribute(position,tri[1]);
    c.fromBufferAttribute(position,tri[2]);
    if(a.z>.45||a.z<-.46||a.y<-.153)continue;
    const count=Math.floor(b.sub(a).cross(c.sub(a)).length()*8700+r());
    for(let k=0;k<count;k++){
      const u=Math.sqrt(r()),v=u*r(),mix=[1-u,u-v,v];
      const sample=(attr:typeof position)=>a.fromBufferAttribute(attr,tri[0]).multiplyScalar(mix[0])
        .addScaledVector(b.fromBufferAttribute(attr,tri[1]),mix[1])
        .addScaledVector(c.fromBufferAttribute(attr,tri[2]),mix[2]);
      at.copy(sample(position));
      n.copy(sample(normal)).normalize();
      const face=at.z<-.28;
      if(face && (at.y>.108 || Math.abs(at.x)<.073))continue;
      influence.clear();
      for(let j=0;j<3;j++)for(let q=0;q<4;q++){
        const w=skinWeight.getComponent(tri[j],q)*mix[j];
        const bone=skinIndex.getComponent(tri[j],q);
        if(w)influence.set(bone,(influence.get(bone)??0)+w);
      }
      const joints=[...influence].sort((a,b)=>b[1]-a[1]).slice(0,4);
      const total=joints.reduce((s,j)=>s+j[1],0);
      const wave=Math.sin(at.x*48+at.z*23+Math.sin(at.y*52));
      flow.set(wave*.20+.42*(r()-.5),-.46+.22*wave+.34*(r()-.5),1);
      flow.addScaledVector(n,-flow.dot(n)).normalize();
      across.crossVectors(flow,n).normalize();
      const length=(face?.014:.032)*(.68+.74*r());
      const height=(face?.011:.018)*(.70+.54*r()+.16*wave);
      const width=.0005+.0013*r();
      const hue=sample(color).multiplyScalar(.50+2.25*r()**2);
      for(const side of [-1,1,0]){
        const end=side===0;
        const p=b.copy(at).addScaledVector(across,width*side).addScaledVector(flow,end?length:0);
        positions.push(p.x,p.y,p.z);
        normals.push(n.x,n.y,n.z);
        uv.push(end?height:.003,end?1:0);
        const shade=end?1.54:.49;
        colors.push(hue.x*shade,hue.y*shade,hue.z*shade);
        for(let l=0;l<4;l++){
          bones.push(joints[l]?.[0]??0);
          weights.push((joints[l]?.[1]??0)/total);
        }
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute(bones,4));
  g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  return g;
}

export function tips(soak:{value:number},kit:boolean){
  const m=new T.MeshStandardMaterial({vertexColors:true,roughness:.72,side:T.DoubleSide});
  m.color.setScalar(kit?1.6:1);
  m.onBeforeCompile=s=>{
    s.uniforms.soak=soak;
    s.vertexShader='uniform float soak;\n'+s.vertexShader.replace('#include <begin_vertex>',
      'vec3 transformed=position+normal*uv.x*(1.-.44*soak);');
    s.fragmentShader='uniform float soak;\n'+s.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        float wet=max(soak,1.-smoothstep(-.02,.04,cameraPosition.y-(transpose(mat3(viewMatrix))*vViewPosition).y));
        diffuseColor.rgb*=mix(vec3(1.),vec3(.39,.34,.30),wet);`)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=mix(.75,.42,wet);')
      .replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal=normalize(vNormal);');
  };
  return m;
}
