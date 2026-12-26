import {MeshStandardMaterial,type Texture,type Bone} from 'three';
import {clamp} from '../sim/river.ts';

// Locate the first two tail joints in the sagittal plane, then convert
// to their parents' frames. The pelvis rolls under the chest in a carry
// while the tail still rests on the bank. All lengths are in metres.
export function posePaddle(bones:Record<string,Bone>,walk:number,surface:number,carry:number,
  kit:number,pitch:number,waterline:number,phase:number,effort:number,turn:number) {
  const {Pelvis:hip,Caudal:root,Blade0:base,Blade1:mid,Blade2:tip}=bones;
  const land=walk*(1-carry)*(1-kit);
  const x=-.30+.01*carry-.014*surface;
  const z=-.03-.018*carry-.038*land+.069*surface;
  const angle=.595*carry+.31*land-.36*surface-.24*kit;
  const s=Math.sin(hip.rotation.x),c=Math.cos(hip.rotation.x);
  const dy=x-hip.position.y,dz=z-hip.position.z;
  root.position.set(0,c*dy+s*dz,c*dz-s*dy);
  root.rotation.x=angle-hip.rotation.x;

  // Anchor the wide base near the waterline. The distal segments sweep
  // through it, with the downstroke timed to the simulated slap and wake.
  const beat=Math.cos(phase), drive=clamp(effort*1.7,0,1);
  const lift=drive*(Math.max(0,beat)**1.5-.38*Math.max(0,-beat));
  const trim=clamp(pitch,-.09,.20);
  const baseHeight=.079+.45*Math.sin(trim)-clamp(waterline,-.02,.04);
  const by=-.45-.01*carry-x;
  const bz=-.064-.091*carry-.067*land+surface*(.064+baseHeight)-z;
  const ca=Math.cos(angle),sa=Math.sin(angle);
  base.position.set(0,by*ca+bz*sa,bz*ca-by*sa);
  const a=.095*carry+.29*land-.62*kit+surface*(-trim-.095-.13*lift);
  const b=.09*carry+.155*land-.78*kit+surface*(-trim+.049-.29*lift);
  const d=.075*carry-.035*land-.92*kit+surface*(-trim+.108-.40*lift-.04*drive*Math.cos(phase-.4));
  const steer=clamp(turn*.084,-.13,.13);
  // The blade chain faces -Y in Blender, opposite the root's local Y.
  base.rotation.set(a-angle,0,Math.PI+steer);
  mid.rotation.set(a-b,0,steer);
  tip.rotation.set(b-d,0,steer);
}

// Colour and relief are both evaluated in bind space. Low-frequency
// variation bends the scale rows while the smaller noise breaks up glints.
export function paddleSkin(grain:Texture){
  const m=new MeshStandardMaterial({vertexColors:true});
  m.onBeforeCompile=s=>{
    s.uniforms.grain={value:grain};
    s.vertexShader='varying vec3 rest;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nrest=position;');
    s.fragmentShader='varying vec3 rest;uniform sampler2D grain;\n'+s.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 uvTail=rest.xz;
        vec3 broad=texture2D(grain,uvTail*1.65).rgb-.5;
        vec3 fleck=texture2D(grain,uvTail*6.61).rgb-.5;
        float skin=smoothstep(.417,.50,rest.z+.026*broad.b);
        vec2 p=uvTail*vec2(119.,97.)+broad.rg*.56+fleck.rg*.17;
        p.y+=4.5*rest.x*rest.x+sin(rest.z*18.)*.25;
        vec2 tile=vec2(1.,1.732);
        vec2 h1=mod(p,tile)-.5*tile,h2=mod(p+.5*tile,tile)-.5*tile;
        vec2 cell=dot(h1,h1)<dot(h2,h2)?h1:h2;
        float edge=max(abs(cell.x),dot(abs(cell),vec2(.5,.866)));
        float ridge=smoothstep(.36,.51,edge+fleck.b*.086);
        float relief=skin*(1.-smoothstep(.38,1.3,length(fwidth(p))));
        diffuseColor.rgb*=1.+skin*(broad.b*.42+fleck.b*.31)+relief*(.19-.53*ridge);`)
      .replace('#include <roughnessmap_fragment>',
        'float roughnessFactor=mix(roughness,.46+.11*fleck.b+.12*ridge,skin);')
      .replace('#include <normal_fragment_maps>',`
        vec2 slope=(cell*(.23+.36*ridge)+.20*fleck.rg)*relief;
        vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition);
        vec2 tx=dFdx(uvTail),ty=dFdy(uvTail);
        vec3 tangent=dx*ty.y-dy*tx.y, bitangent=dy*tx.x-dx*ty.x;
        float norm=max(1e-10,max(length(tangent),length(bitangent)));
        normal=normalize(normal+(tangent*slope.x+bitangent*slope.y)*sign(tx.y*ty.x-tx.x*ty.y)/norm);`);
  };
  return m;
}
