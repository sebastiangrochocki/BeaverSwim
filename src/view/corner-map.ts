// A small world-locked chart for free swim. The river stays in frame so the woods cannot hide the way back.
import { FOREST_REACH } from "../sim/forest.ts";
import { centre, clamp, halfWidth } from '../sim/river.ts';
import type { TreeSpot } from '../sim/forest.ts';
import type { World } from '../sim/world.ts';

export class CornerMap {
  private trail: { x: number; z: number }[] = [];
  private tick = 0;
  private close=false;
  constructor(private canvas: HTMLCanvasElement) {
    canvas.addEventListener('click',()=>this.close=!this.close);
  }
  clear() { this.trail.length = 0; this.tick = 0; }

  update(w: World, trees: TreeSpot[], x: number, z: number, yaw: number, markers:{x:number,z:number,kind:string}[], cuts:import('./cutting.ts').Cutting,visited:Set<string>) {
    const css = this.canvas.clientWidth || 168, dpr = Math.min(devicePixelRatio || 1, 2), px = Math.max(64, Math.round(css * dpr));
    if (this.canvas.width !== px) this.canvas.width = this.canvas.height = px;
    const g = this.canvas.getContext('2d'); if (!g) return;
    if (this.tick++ % 3 === 0) this.trail.push({ x, z }); if (this.trail.length > 36) this.trail.shift();
    const away = Math.abs(x - centre(-z));
    const span = this.close?34:clamp(Math.max(84, away * 2.15 + 28), 84, 200), k = px / span;
    const X = (wx: number) => px / 2 + (wx - x) * k, Y = (wz: number) => px / 2 + (wz - z) * k;
    g.clearRect(0, 0, px, px);
    g.fillStyle='#84946a33';
    for(let i=Math.floor((x-span/2)/10);i<=(x+span/2)/10;i++)
      for(let j=Math.floor((z-span/2)/10);j<=(z+span/2)/10;j++)
        if(visited.has(i+','+j))g.fillRect(X(i*10),Y(j*10),10*k,10*k);
    g.save(); g.beginPath(); g.roundRect(1, 1, px - 2, px - 2, px * .09); g.clip();
    const s0 = -z - span, s1 = -z + span;
    g.beginPath();
    for(const side of [-1,1]){
      g.moveTo(X(centre(s0)+side*(halfWidth(s0)+FOREST_REACH)),Y(-s0));
      for(let s=s0;s<=s1;s+=4)g.lineTo(X(centre(s)+side*(halfWidth(s)+FOREST_REACH)),Y(-s));
    }
    for(const edge of [36,-510]){g.moveTo(0,Y(edge));g.lineTo(px,Y(edge))}
    g.setLineDash([4*dpr,4*dpr]);g.strokeStyle='#e3cda577';g.stroke();g.setLineDash([]);
    g.beginPath();
    for (let s = s0, first = true; s <= s1; s += 2) { const wx = centre(s) - halfWidth(s) * .92; if (first) { g.moveTo(X(wx), Y(-s)); first = false; } else g.lineTo(X(wx), Y(-s)); }
    for (let s = s1; s >= s0; s -= 2) g.lineTo(X(centre(s) + halfWidth(s) * .92), Y(-s));
    g.closePath(); g.fillStyle = 'rgba(62, 92, 78, .88)'; g.fill();
    g.strokeStyle = 'rgba(236, 214, 176, .45)'; g.lineWidth = Math.max(1, dpr); g.stroke();
    g.fillStyle = 'rgba(186, 196, 170, .55)';
    g.fillStyle='#aaaca2';
    for(const r of w.rocks){
      if(Math.abs(r.z-z)>span*.55)continue;
      g.beginPath();g.arc(X(r.x),Y(r.z),r.r*k,0,Math.PI*2);g.fill();
    }
    for (const t of trees) {
      if (Math.abs(t.x - x) > span * .55 || Math.abs(t.z - z) > span * .55) continue;
      const small=cuts.eligible(t);
      g.fillStyle=small?'#efbd6a':'#a2b39765';
      const r=small?1.4*dpr:1;
      g.fillRect(X(t.x) - r, Y(t.z) - r, r * 2, r * 2);
    }
    g.strokeStyle = 'rgba(196, 142, 74, .95)'; g.lineWidth = Math.max(1.5, 1.6 * dpr); g.lineCap = 'round';
    for (const b of w.branches) {
      if (Math.abs(b.x - x) > span * .55 || Math.abs(b.z - z) > span * .55) continue;
      const dx = Math.cos(b.yaw) * b.len * .5, dz = -Math.sin(b.yaw) * b.len * .5;
      g.beginPath(); g.moveTo(X(b.x - dx), Y(b.z - dz)); g.lineTo(X(b.x + dx), Y(b.z + dz)); g.stroke();
    }
    g.strokeStyle = 'rgba(243, 226, 196, .45)'; g.lineWidth = Math.max(1, dpr); g.beginPath();
    this.trail.forEach((p, i) => { const sx = X(p.x), sy = Y(p.z); if (i) g.lineTo(sx, sy); else g.moveTo(sx, sy); }); g.stroke();
    for(const p of [...markers,...w.dams.map(d=>({...d,kind:'dam'}))]){
      g.fillStyle=p.kind==='lodge'?'#86def8':p.kind==='kit'?'#fff1c8':'#da7540';
      g.beginPath();g.arc(X(p.x),Y(p.z),3*dpr,0,Math.PI*2);g.fill();
    }
    const fx = Math.sin(yaw), fz = -Math.cos(yaw), tip = 7.2 * dpr, wide = 4.4 * dpr;
    g.translate(px / 2, px / 2); g.fillStyle = w.carry ? '#e2b15a' : '#f6e6cc';
    g.beginPath(); g.moveTo(fx * tip, fz * tip); g.lineTo(-fz * wide - fx * wide * .35, -fx * wide - fz * wide * .35); g.lineTo(fz * wide - fx * wide * .35, fx * wide - fz * wide * .35); g.closePath(); g.fill();
    g.restore();
  }
}
