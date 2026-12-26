// All sound is synthesised at run time, so there are no audio files or licences to track.
export class Sound {
  c: AudioContext | null = null; master!: GainNode; private lid!: BiquadFilterNode; private rush!: GainNode; private body!: GainNode; private noise!: AudioBuffer; private bird = 2; private pecker = 9; private owl = 16; private gust!: GainNode; private bus!: GainNode; private wet!: GainNode; private bar = 0; private nextBar = 0; muted = false; music = true;
  start() {
    if (this.c) { this.c.resume(); return; } try { this.c = new AudioContext(); } catch { return; } const c = this.c; this.master = c.createGain(); this.master.gain.value = 0; this.lid = c.createBiquadFilter(); this.lid.type = 'lowpass'; this.lid.frequency.value = 20000; this.master.connect(this.lid).connect(c.destination); this.master.gain.linearRampToValueAtTime(this.muted ? 0 : .8, c.currentTime + 2);
    this.noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate); const d = this.noise.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = b * .94 + (Math.random() * 2 - 1) * .06; d[i] = b * 3.5; } const F = 4000; for (let i = 0; i < F; i++) d[i] = d[i] * (i / F) + d[d.length - F + i] * (1 - i / F);
    const loop = (type: BiquadFilterType, f: number, g: number, rate: number) => { const s = c.createBufferSource(), q = c.createBiquadFilter(), a = c.createGain(); s.buffer = this.noise; s.loop = true; s.loopEnd = (d.length - F) / c.sampleRate; s.playbackRate.value = rate; q.type = type; q.frequency.value = f; q.Q.value = .6; a.gain.value = g; s.connect(q).connect(a).connect(this.master); s.start(); return a; };
    loop('lowpass', 420, .15, .7); this.rush = loop('bandpass', 1300, .1, 1); this.body = loop('bandpass', 620, 0, 1.3); this.gust = loop('highpass', 2600, .03, .5); this.forest(); this.band();
  }
  /** Crickets: two soft high tones, chopped into chirps. */
  private forest() {
    const c = this.c!; for (const [f, rate, pan] of [[4300, 14, -.7], [4750, 17, .75]]) { const o = c.createOscillator(), a = c.createGain(), l = c.createOscillator(), lg = c.createGain(), sl = c.createOscillator(), sg = c.createGain(), out = c.createGain(), p = c.createStereoPanner(); o.frequency.value = f; l.frequency.value = rate; lg.gain.value = .5; a.gain.value = .5; l.connect(lg).connect(a.gain); sl.frequency.value = .23 + rate * .01; sg.gain.value = .0028; out.gain.value = .0028; sl.connect(sg).connect(out.gain); p.pan.value = pan; o.connect(a).connect(out).connect(p).connect(this.master); o.start(); l.start(); sl.start(); }
  }
  /** Music bus with a long, soft synthetic reverb. */
  private band() {
    const c = this.c!; this.bus = c.createGain(); this.bus.gain.value = this.music ? 1.5 : 0; this.bus.connect(this.master); const n = c.sampleRate * 4, ir = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { lp += ((Math.random() * 2 - 1) - lp) * .35; d[i] = lp * Math.pow(1 - i / n, 3); } }
    const r = c.createConvolver(); r.buffer = ir; this.wet = c.createGain(); this.wet.gain.value = .8; this.wet.connect(r).connect(this.bus); this.nextBar = c.currentTime + 2.5;
  }
  /** Everything goes dull and close when the camera is under water. */
  submerge(on: boolean) { if (this.c && on !== this.sunk) { this.sunk = on; this.lid.frequency.setTargetAtTime(on ? 420 : 20000, this.c.currentTime, on ? .06 : .12); } }
  private sunk = false;
  beep(high: boolean) { if (this.c?.state === 'running') this.note(high ? 81 : 69, this.c.currentTime, high ? 1.2 : .5, .16, false); }
  setMusic(on: boolean) { this.music = on; if (this.c) this.bus.gain.setTargetAtTime(on ? 1.5 : 0, this.c.currentTime, .4); }
  private note(m: number, t: number, len: number, g: number, soft: boolean) {
    const c = this.c!, f = 440 * Math.pow(2, (m - 69) / 12), a = c.createGain(), q = c.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = soft ? 700 : 2400; a.gain.setValueAtTime(0, t);
    if (soft) { a.gain.linearRampToValueAtTime(g, t + len * .4); a.gain.linearRampToValueAtTime(0, t + len); } else { a.gain.linearRampToValueAtTime(g, t + .012); a.gain.exponentialRampToValueAtTime(.0004, t + len); }
    q.connect(a); a.connect(this.wet); a.connect(this.bus); for (const [k, v, dt] of soft ? [[1, .5, -5], [1, .5, 5], [2, .12, 0]] : [[1, .8, 0], [2, .22, 2], [3.01, .07, 0]]) { const o = c.createOscillator(), og = c.createGain(); o.type = soft ? 'triangle' : 'sine'; o.frequency.value = f * k; o.detune.value = dt; og.gain.value = v; o.connect(og).connect(q); o.start(t); o.stop(t + len + .05); }
  }
  /** Slow original piece: warm chords, with a few pentatonic notes that never repeat the same way. */
  private play() {
    const c = this.c!; if (c.state !== 'running') return; if (this.nextBar < c.currentTime) this.nextBar = c.currentTime + .1; if (this.nextBar > c.currentTime + 1) return;
    const B = 7.2, chord = [[50, 57, 62, 66, 69], [47, 54, 62, 66, 69], [43, 50, 59, 62, 69], [45, 52, 61, 64, 71]][this.bar % 4], t = this.nextBar; chord.forEach((m, i) => this.note(m, t + i * .12, B * 1.35, i ? .035 : .06, true));
    const scale = [62, 64, 66, 69, 71, 74, 76, 78]; let k = 2 + Math.floor(Math.random() * 4); if (this.bar % 8 !== 7) for (let i = 0; i < 8; i++) { if (i === 0 || Math.random() < .5) { k = Math.max(0, Math.min(7, k + Math.floor(Math.random() * 5) - 2)); this.note(i === 0 ? chord[3] + 12 : scale[k] + (Math.random() < .15 ? 12 : 0), t + i * B / 8 + Math.random() * .04, 3.2, .045 + Math.random() * .03, false); } }
    this.bar++; this.nextBar += B;
  }
  mute(m: boolean) { this.muted = m; if (this.c) this.master.gain.setTargetAtTime(m ? 0 : .8, this.c.currentTime, .1); }
  private burst(f: number, g: number, len: number, q = 1) { const c = this.c; if (!c || c.state !== 'running') return; const s = c.createBufferSource(), b = c.createBiquadFilter(), a = c.createGain(), t = c.currentTime; s.buffer = this.noise; b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f * 1.5, t); b.frequency.exponentialRampToValueAtTime(f * .5, t + len); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + len * .15); a.gain.exponentialRampToValueAtTime(.001, t + len); s.connect(b).connect(a).connect(this.master); s.start(t, Math.random() * 3, len + .05); }
  // Short, breathy nasal whines. A pair of formants, jitter and a soft
  // attack keep these distinct from the forest birds' pure whistles.
  private call(young:boolean,power:number) {
    const c=this.c;
    if(!c||c.state!=='running')return;
    let t=c.currentTime;
    const count=young?(Math.random()<.45?3:2):1;
    for(let i=0;i<count;i++){
      const voice=c.createOscillator(),breath=c.createBufferSource(),noise=c.createGain();
      const tract=c.createBiquadFilter(),nose=c.createBiquadFilter(),envelope=c.createGain();
      const duration=(young?.22:.35)+Math.random()*.14, f=(young?480:228)*(1+Math.random()*.34);
      voice.type='sawtooth';breath.buffer=this.noise;noise.gain.value=.18;
      tract.type='lowpass';tract.frequency.value=young?2600:1350;
      nose.type='peaking';nose.frequency.value=young?1280:680;nose.gain.value=6;nose.Q.value=2;
      for(let j=0;j<=16;j++){
        const u=j/16, contour=.84+.29*Math.sin(Math.PI*u)-.14*u+.023*Math.sin(u*19)+.05*(Math.random()-.5);
        voice.frequency.linearRampToValueAtTime(f*contour,t+duration*u);
      }
      envelope.gain.setValueAtTime(0,t);
      envelope.gain.linearRampToValueAtTime(power*.09,t+.052);
      envelope.gain.exponentialRampToValueAtTime(.0001,t+duration);
      breath.connect(noise).connect(tract);voice.connect(tract).connect(nose).connect(envelope).connect(this.master);
      voice.start(t);voice.stop(t+duration);breath.start(t,Math.random()*2,duration);
      t+=duration+.05+Math.random()*.14;
    }
  }
  event(type: string, p: number) {
    if(type==='kit'||type==='churr')this.call(type==='kit',p);
    if(type==='gnaw'){this.burst(1450+Math.random()*800,.29,.12,1.8);this.burst(410,.17,.08)}
    if(type==='crack'){this.burst(950,.5,.32);this.burst(225,.45,.45)}
    if(type==='timber'){this.burst(95,.9,.77);this.burst(2200,.2,1.1,.5)}
    if(['lay','take','clack'].includes(type))this.burst(460+Math.random()*130,.32*p,.15,3);
    if(type==='drop')this.burst(730,.35,.32);
    if(type==='step')this.burst(330+Math.random()*320,.16,.13,.45);
     if (type === 'stroke') this.burst(480 + Math.random() * 260, .10 + .22 * p, .32); if (type === 'flap') { this.burst(1500 + Math.random() * 500, .05 + .12 * p, .16, .7); this.burst(260, .10 + .16 * p, .14, 1.2); } if (type === 'dash') { this.burst(1100, .75 * p, .7, .6); this.burst(300, .5 * p, .5); } if (type === 'dive' || type === 'surface') { this.burst(520, .8 * p, .55, .6); this.burst(1700, .35 * p, .4, .7); } if (type === 'enter') this.burst(900, .55, .6, .6); if (type === 'bump') { this.burst(130, 1.2 * p + .2, .25, 2); this.burst(900, .4 * p, .4); } }
  update(dt: number, flow: number, speed: number) {
    const c = this.c; if (!c) return; this.rush.gain.setTargetAtTime(.035 + flow * .22, c.currentTime, .5); this.body.gain.setTargetAtTime(Math.min(.2, speed * .07), c.currentTime, .3);
    this.play(); this.gust.gain.setTargetAtTime(.022 + .03 * Math.pow(.5 + .5 * Math.sin(c.currentTime * .21) * Math.sin(c.currentTime * .083 + 1), 2), c.currentTime, .6);
    this.pecker -= dt; if (this.pecker < 0 && c.state === 'running') { this.pecker = 22 + Math.random() * 30; const n = 9 + Math.floor(Math.random() * 6); for (let i = 0; i < n; i++) { const o = c.createOscillator(), a = c.createGain(), t = c.currentTime + i * .055; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(420, t + .03); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(.03 * (1 - i / n * .6), t + .003); a.gain.exponentialRampToValueAtTime(.0003, t + .05); o.connect(a); a.connect(this.wet); a.connect(this.master); o.start(t); o.stop(t + .06); } }
    this.owl -= dt; if (this.owl < 0 && c.state === 'running') { this.owl = 40 + Math.random() * 45; [0, .55, .8, 1.35].forEach((d, i) => { const o = c.createOscillator(), a = c.createGain(), t = c.currentTime + d, l = i % 2 ? .18 : .42; o.frequency.setValueAtTime(345, t); o.frequency.linearRampToValueAtTime(318, t + l); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(.028, t + .07); a.gain.linearRampToValueAtTime(0, t + l); o.connect(a); a.connect(this.wet); a.connect(this.master); o.start(t); o.stop(t + l); }); }
    this.bird -= dt; if (this.bird < 0 && c.state === 'running') { this.bird = 2 + Math.random() * 6; const pan = c.createStereoPanner(), a = c.createGain(); pan.pan.value = Math.random() * 1.8 - .9; a.connect(pan).connect(this.master); const n = 2 + Math.floor(Math.random() * 5), f = 2300 + Math.random() * 1900, v = .015 + Math.random() * .028; let t = c.currentTime; a.gain.value = 0;
      for (let i = 0; i < n; i++) { const o = c.createOscillator(), l = .06 + Math.random() * .13; o.frequency.setValueAtTime(f * (1 + Math.random() * .2), t); o.frequency.exponentialRampToValueAtTime(f * (.75 + Math.random() * .5), t + l); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(v, t + .015); a.gain.linearRampToValueAtTime(0, t + l); o.connect(a); o.start(t); o.stop(t + l); t += l + .03 + Math.random() * .1; } }
  }
  pause(p: boolean) { if (p) this.c?.suspend(); else this.c?.resume(); }
}
