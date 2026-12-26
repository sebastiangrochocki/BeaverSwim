import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import modelUrl from './assets/models.glb?inline';
import { World, DT } from './sim/world.ts';
import { LENGTH, centre, clamp, ground } from './sim/river.ts';
import { HAZE, PRESET, SUN, SUN_COLOR, makeSky, makeTextures, type Quality } from './view/common.ts';
import { Water } from './view/water.ts';
import { Environment } from './view/environment.ts';
import { Diagnostics } from './view/diagnostics.ts';
import { Roam } from './view/roam.ts';
import { Habitat } from './view/habitat.ts';
import { CarryView } from './view/carry.ts';
import { Beaver, loadWildlife } from './view/beaver.ts';
import { CameraRig } from './view/camera.ts';
import { Lens, Particles } from './view/effects.ts';
import { RIVALS, Race } from './sim/race.ts';
import { Sound } from './audio/audio.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const store = { get: (k: string) => { try { return localStorage.getItem('riverbound.' + k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem('riverbound.' + k, v); } catch { /* private mode */ } } };
const SEED = 7, touch = matchMedia('(pointer: coarse)').matches;

async function boot() {
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>('view'), antialias: true, powerPreference: 'high-performance' }); } catch { fail('This browser could not start WebGL 2, which the game needs.'); return; }
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.04; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
  const bin = Uint8Array.from(atob(modelUrl.slice(modelUrl.indexOf(',') + 1)), c => c.charCodeAt(0)), gltf = await new GLTFLoader().parseAsync(bin.buffer, ''), node = (n: string) => gltf.scene.getObjectByName(n)!, geo = (n: string) => (node(n) as THREE.Mesh).geometry;

  const scene = new THREE.Scene(); const airFog = new THREE.FogExp2(HAZE, .013), murkFog = new THREE.FogExp2(HAZE, 1); let murkT = 0; scene.fog = airFog; const tex = makeTextures(), sky = makeSky();
  const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(); const skyE = makeSky(); (skyE.material as THREE.ShaderMaterial).uniforms.uEnv.value = 1; skyE.scale.setScalar(5); es.add(skyE); scene.environment = pm.fromScene(es, .03, .1, 20).texture; scene.environmentIntensity = .82; scene.add(sky);
  const sun = new THREE.DirectionalLight(SUN_COLOR, 4.2); sun.castShadow = true; const sc = sun.shadow.camera; sc.left = sc.bottom = -19; sc.right = sc.top = 19; sc.near = 1; sc.far = 90; sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; sun.shadow.radius = 2.5; scene.add(sun, sun.target);
  // sky bounce from behind the camera keeps the back of the animal readable against the light
  const fill = new THREE.DirectionalLight(new THREE.Color(.62, .72, .95), .85); fill.position.set(-.5, 1.1, 1); scene.add(fill);

  type Kind = 'run' | 'race' | 'free'; let kind: Kind = 'run', race: Race | null = null, count = 0, beeped = 9;
  let world = new World(SEED), input = { effort: 0, steer: 0, dash: false, dive: false }, state: 'menu' | 'play' | 'pause' | 'end' = 'menu';
  await loadWildlife();
  const water = new Water(tex, null, world.rocks), env = new Environment(geo, tex, world), beaver = new Beaver(geo, node, tex), rig = new CameraRig(), sound = new Sound(); const fx = new Particles(), lens = new Lens(tex.grain); scene.add(water.mesh, env.group, beaver.root, fx.points, fx.motes);
  const carry=new CarryView(geo('log0'),beaver.mouth), habitat=new Habitat(scene,geo,node,tex,world,beaver), roam=new Roam(world,env,habitat,tex.grain,new Beaver(geo,node,tex));
  scene.add(carry.group);
  const foes = RIVALS.map(r => { const b = new Beaver(geo, node, tex, { hat: r.hat, fur: r.fur }); b.root.visible = false; scene.add(b.root); return b; });
  const logs0 = world.logs.map(l => ({ ...l }));

  // ---- quality ----
  let q: Quality = 'high', auto = true, ratio = 1, base = 1;
  const setQ = (n: Quality) => { q = n; airFog.density=n==='low'?.023:n==='medium'?.016:.013;const p = PRESET[n]; water.configure(p.reflect, p.ripple); beaver.setLayers(p.shells); env.setQuality(n); sun.shadow.mapSize.set(p.shadow, p.shadow); sun.shadow.map?.dispose(); (sun.shadow as any).map = null; base = Math.min(devicePixelRatio || 1, p.ratio); ratio = base; resize(); };
  const resize = () => { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); rig.cam.aspect = w / Math.max(h, 1); rig.cam.updateProjectionMatrix(); }; addEventListener('resize', resize);
  const saved = store.get('quality') as Quality | 'auto' | null; const pick = (v: string) => { auto = v === 'auto'; setQ(auto ? (touch ? 'low' : 'high') : v as Quality); store.set('quality', v); document.querySelectorAll<HTMLButtonElement>('[data-q]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.q === v))); }; pick(saved && (saved === 'auto' || saved in PRESET) ? saved : 'auto');
  document.querySelectorAll<HTMLButtonElement>('[data-q]').forEach(b => b.onclick = () => pick(b.dataset.q!));
  const mute = (m: boolean) => { sound.mute(m); store.set('mute', m ? '1' : ''); $('sound').setAttribute('aria-pressed', String(!m)); $('sound').textContent = m ? 'Sound off' : 'Sound on'; }; $('sound').onclick = () => mute(!sound.muted); mute(!!store.get('mute'));

  const music = (on: boolean) => { sound.setMusic(on); store.set('nomusic', on ? '' : '1'); document.querySelectorAll('.music').forEach(b => { b.textContent = on ? 'Music on' : 'Music off'; b.setAttribute('aria-pressed', String(on)); }); }; document.querySelectorAll<HTMLButtonElement>('.music').forEach(b => b.onclick = () => music(!sound.music)); music(!store.get('nomusic'));

  // ---- input ----
  const keys = new Set<string>(); const K: Record<string, string> = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', Space: 'dash', ShiftLeft: 'dive', ShiftRight: 'dive2' };
  addEventListener('keydown', e => { if (K[e.code] && state === 'play') { keys.add(K[e.code]); e.preventDefault(); if (e.code[0] !== 'S' || e.code === 'KeyS') hintDone(); if (e.code === 'Space' && !e.repeat) input.dash = true; } if (e.code === 'Escape' || e.code === 'KeyP') { if (state === 'play') show('pause'); else if (state === 'pause') show('play'); } if (e.code === 'KeyC' && state === 'play') rig.cinematic = !rig.cinematic; if (e.code === 'KeyR' && (state === 'play' || state === 'end')) restart(); if(e.code==='F3'){e.preventDefault();perf=perf?null:$('perf');$('perf').hidden=!perf;beaver.debugBones(!!perf)} if (e.code === 'KeyM') mute(!sound.muted); });
  addEventListener('keyup', e => keys.delete(K[e.code])); addEventListener('blur', () => { keys.clear(); if (state === 'play') show('pause'); }); document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') show('pause'); });
  const view = $('view'), stick = { id: -1, x: 0, y: 0, dx: 0, dy: 0 }; let mouse = -1, mx = 0, my = 0;
  view.addEventListener('pointerdown', e => { if (state !== 'play') return; view.setPointerCapture(e.pointerId); if (e.pointerType === 'mouse') { mouse = e.pointerId; mx = e.clientX; my = e.clientY; } else if (stick.id < 0) { Object.assign(stick, { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }); const j = $('stick'); j.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; j.hidden = false; hintDone(); } });
  view.addEventListener('pointermove', e => { if (e.pointerId === mouse) { rig.drag(e.clientX - mx, e.clientY - my); mx = e.clientX; my = e.clientY; } else if (e.pointerId === stick.id) { stick.dx = clamp((e.clientX - stick.x) / 62, -1, 1); stick.dy = clamp((e.clientY - stick.y) / 62, -1, 1); $('knob').style.transform = `translate(${stick.dx * 34}px,${stick.dy * 34}px)`; } });
  const up = (e: PointerEvent) => { if (e.pointerId === mouse) mouse = -1; if (e.pointerId === stick.id) { stick.id = -1; stick.dx = stick.dy = 0; $('stick').hidden = true; $('knob').style.transform = ''; } }; view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
  view.addEventListener('wheel', e => { rig.zoom = clamp(rig.zoom * (1 + e.deltaY * .001), .7, 2.6); e.preventDefault(); }, { passive: false });
  $('dash').onpointerdown = e => { e.preventDefault(); if (state === 'play') input.dash = true; }; const dv = $('dive'); dv.onpointerdown = e => { e.preventDefault(); dv.setPointerCapture(e.pointerId); keys.add('dive'); }; dv.onpointerup = dv.onpointercancel = () => keys.delete('dive'); dv.hidden = !touch; $('dashT').textContent = touch ? 'Dash' : 'Space to dash';
  let st = 0; const read = (dt: number) => {
    const t = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0) + stick.dx; st += (clamp(t, -1, 1) - st) * (1 - Math.exp(-dt * 7)); input.steer = st; input.dive = keys.has('dive') || keys.has('dive2');
    input.effort = world.mode === 'walk' ? (keys.has('u') || stick.dy < -.2 || Math.abs(stick.dx) > .3 ? (world.roam&&keys.has('dash')?1:.7) : 0) : keys.has('u') ? 1 : keys.has('d') ? .02 : clamp(.45 - stick.dy * .6, .02, 1);
  };

  // ---- screens ----
  const show = (s: typeof state) => { if(state==='play'&&s!=='play')roam.save(); state = s; document.body.dataset.state = s; if (s === 'play') { sound.start(); sound.pause(false); view.focus(); } if (s === 'pause') { sound.pause(true); keys.clear(); $('resume').focus(); } if (s === 'end') $('again').focus(); };
  const begin = (k: Kind) => { roam.save(); kind = k; const free = k !== 'run', w = new World(SEED, world); w.free = free; world.logs.forEach((l, i) => Object.assign(l, logs0[i])); w.rocks = world.rocks; w.logs = world.logs; w.trunks = world.trunks; Object.assign(world, w); roam.begin(k==='free');
    $('hint').textContent=world.roam?(touch?'Tap an action nearby · Hold to gnaw a gold-marked tree':'W to walk · E to interact · Hold E at a gold-marked tree'):normalHint;
     (world as any).seen = new Set(); (world as any).touched = new Set(); input.dash = false; race = k === 'race' ? new Race(world) : null; count = race ? 3.6 : 0; beeped = 9; foes.forEach((f, i) => { f.root.visible = !!race; if (race) prevF[i] = snapOf(race.rivals[i]); }); $('place').hidden = $('clock').hidden = !race; prev = snap(); rig.snap(); rig.cinematic = false; $('hud').hidden = false; $('score').hidden = free; $('count').style.opacity = '0'; $('hint').hidden = false; hintT = 9; show('play'); };
  let menuK = 1; let hintT = 0; const hintDone = () => { hintT = Math.min(hintT, 2.5); }; $('hint').textContent = touch ? 'Drag anywhere to steer. Push up to swim harder.' : 'A and D steer, W swims harder. Hold Shift to dive under fallen trees.';
  const restart=()=>{if(world.roam){roam.returnToEntrance();prev=snap();rig.snap();show('play')}else begin(kind)};
  const normalHint=$('hint').textContent; $('start').onclick = () => begin('run'); $('race').onclick = () => begin('race'); $('free').onclick = () => begin('free'); $('resume').onclick = () => show('play'); $('restart').onclick = restart; const toMenu = () => { if(world.roam){roam.save();roam.begin(false);Object.assign(world,new World(SEED,world));prev=snap();rig.snap();} $('count').style.opacity = '0'; $('hud').hidden = true; race = null; count = 0; foes.forEach(f => f.root.visible = false); input.dive = input.dash = false; show('menu'); }; $('menu').onclick = $('menu2').onclick = toMenu; $('again').onclick = () => begin(kind); $('on').onclick = () => { kind = 'free'; world.free = true; roam.begin(true); prev=snap();rig.snap(); $('score').hidden = true; show('play'); }; $('pauseB').onclick = () => show('pause');

  // ---- loop: fixed 60 Hz simulation, interpolated drawing ----
  const snapOf = (w: World) => ({ x: w.x, y: w.y, z: w.z, yaw: w.yaw }), snap = () => snapOf(world), prevF = [snap(), snap(), snap()], fpos = new THREE.Vector3(); let prev = snap(), acc = 0, last = performance.now(), slow = 0, fast = 0, avg = 16, frames = 0; const pos = new THREE.Vector3();
  const frame = (dt: number, draw = true) => {
    if (state !== 'pause') {
      if (state === 'menu') { input.dive = input.dash = false; input.effort = .22; input.steer = clamp((centre(world.s + 5) - world.x) * .12 - world.yaw * .8, -1, 1); if (world.s > 30) Object.assign(world, new World(SEED, world)), prev = snap(), rig.snap(); } else if (state === 'end') { input.dive = input.dash = false; input.effort = .3; input.steer = clamp((centre(world.s + 5) - world.x) * .12 - world.yaw * .8, -1, 1); } else read(dt);
      acc = Math.min(acc + dt, .1); while (acc >= DT) { prev = snap(); race?.rivals.forEach((r, i) => { prevF[i] = snapOf(r); }); acc -= DT;
        if (count > 0) { count -= DT; for (const w of [world, ...(race?.rivals ?? [])]) { w.time += DT; w.phase += DT * .9; w.effort = .1; } const n = Math.ceil(count - .6); if (n !== beeped) { beeped = n; if (n >= 0) sound.beep(n === 0); $('count').textContent = n > 0 ? String(n) : 'Swim!'; } $('count').style.opacity = String(clamp(count * 2, 0, 1)); if (count > .6) { input.dash = false; continue; } }
        if(world.roam){
          const inside=world.inside;roam.step(input);
          if(inside!==world.inside){prev=snap();rig.snap();$('fade').animate([{opacity:1},{opacity:0}],550)}
        }else world.step(input); input.dash = false; if (race) { race.step(); race.rivals.forEach(r => { const near = Math.hypot(r.x - world.x, r.z - world.z); for (const e of r.events) { if (near < 7) { sound.event(e.type, e.power * .4 * (1 - near / 7)); drops(r, e.type, .7); } } r.events.length = 0; }); }
        for (const w of race ? [world, ...race.rivals] : [world]) if (w.under && Math.abs(w.z - world.z) < 6 && Math.random() < .16 + w.rel * .10) { const f = Math.random() < .3 ? .5 : -.1 - Math.random() * .4, sx = Math.sin(w.yaw), sz = -Math.cos(w.yaw), o = (Math.random() - .5) * .26; fx.emit(w.x + sx * f - sz * o, w.y + .05 + Math.random() * .08, w.z + sz * f + sx * o, w.vx * .5, .1, w.vz * .5, .005 + Math.random() * Math.random() * .022, 3, true); }
        if (world.dash > 0 && !world.under && Math.random() < .7) fx.splash(world.x - Math.sin(world.yaw) * .35, world.z + Math.cos(world.yaw) * .35, world.vx * .35, world.vz * .35, 2, .9);
        for (const e of world.events) { drops(world, e.type, 1); if (state !== 'menu') sound.event(e.type, e.power); if (e.type === 'rescue') { prev = snap(); rig.snap(); $('fade').animate([{ opacity: 1 }, { opacity: 0 }], 900); } if (e.type === 'finish' && kind !== 'free' && state === 'play') finish(); } world.events.length = 0; }
      if (!world.roam && world.s > 455) { world.finished = true; begin(kind); }
    }
    const a = acc / DT, L = (p: number, n: number) => p + (n - p) * a; pos.set(L(prev.x, world.x), L(prev.y, world.y), L(prev.z, world.z)); const yaw = L(prev.yaw, world.yaw), vd = state === 'pause' ? 0 : dt;
    beaver.update(world, pos, yaw, Math.max(vd, .0001), input.steer); foes.forEach((f, i) => { const r = race?.rivals[i]; if (!r) return; const o = prevF[i]; fpos.set(L(o.x, r.x), L(o.y, r.y), L(o.z, r.z)); const far = rig.cam.position.distanceTo(fpos), S = PRESET[q].shells; f.root.visible = far < 70 && (fpos.z < rig.cam.position.z + 2 || Math.abs(rig.orbit) > .8); if (f.root.visible) { f.setLayers(Math.max(3, Math.round(S * (far < 3 ? .75 : far < 7 ? .5 : .22)))); f.update(r, fpos, L(o.yaw, r.yaw), Math.max(vd, .0001), clamp(r.yawRate, -1, 1)); } });
    rig.update(pos, yaw, world.yawRate, Math.abs(world.rel), Math.max(vd, .0001), world.under || (world.diving && world.y < -.1),world.roam,world.gnawing,world.roam&&world.mode==="walk",habitat.carrying); carry.update(world,world.time);roam.update(vd,frames,rig.cam);const under = !world.inside&&rig.under; scene.fog = under ? murkFog : airFog; murkFog.density = 1 + (murkT += vd); sound.submerge(under);
    fx.update(vd, rig.cam.position, under, renderer.domElement.height / (2 * Math.tan(rig.cam.fov * Math.PI / 360))); menuK += ((state === 'menu' || state === 'end' ? 1 : 0) - menuK) * (state === 'menu' && frames < 3 ? 1 : 1 - Math.exp(-dt * 2.2)); if (menuK > .002) { const wide = innerWidth > 860 && innerWidth > innerHeight * 1.1; rig.cam.setViewOffset(innerWidth, innerHeight, wide ? -innerWidth * .2 * menuK : 0, wide ? 0 : -innerHeight * .22 * menuK, innerWidth, innerHeight); } else if (rig.cam.view) rig.cam.clearViewOffset(); env.update(rig.cam.position, vd, q, beaver.cradle); sky.position.copy(rig.cam.position);
    if(world.roam){
      fill.position.subVectors(rig.cam.position,pos).normalize();
      fill.position.y+=.32;
      fill.color.setRGB(.96,.87,.78);fill.intensity=1.02+.72*beaver.cradle;
    }else{
      fill.position.set(-.5,1.1,1);
      fill.color.setRGB(.62,.72,.95);fill.intensity=.85;
    }
    const tx = 38 / PRESET[q].shadow, sx = Math.round(pos.x / tx) * tx, sz = Math.round((pos.z - 9) / tx) * tx; sun.target.position.set(sx, 0, sz); sun.position.set(sx, 0, sz).addScaledVector(SUN, 45);
    sound.update(vd, world.mode==="walk"?0:world.flowAt(world.x,world.z).speed, world.mode==="walk"?0:Math.abs(world.rel));
    if(world.roam&&state==='play'){
      const near=!world.inside&&roam.lodge.nearby()>=0&&!world.under&&!world.carry&&!habitat.carrying;
      $('hint').textContent=near?(touch?'Dive beside the lodge to enter':'Hold Shift beside the lodge to dive in'):world.inside?'Family lodge':(touch?'Tap a nearby action · Hold to gnaw':'W to walk · E to interact · Hold E at a gold-marked tree');
      $('hint').style.opacity=near||world.inside?'1':String(clamp(hintT,0,1));hintT-=dt;
    }else if (hintT > 0 && state === 'play') { hintT -= dt; $('hint').style.opacity = String(clamp(hintT, 0, 1)); }
    if (frames++ % 6 === 0) {
      $('dashT').textContent=world.roam&&world.mode==='walk'?(touch?'Walk':'Hold Space to hurry'):(touch?'Dash':'Space to dash');
      $('dash').hidden=world.roam&&(world.inside||!!world.carry||touch&&world.mode==='walk');
      if(touch)$('dive').hidden=world.roam&&(world.mode==='walk'||!!world.carry); $('dist').textContent = `${Math.max(0, Math.floor(world.s))} m`; $('score').textContent = `${Math.floor(world.score)} points`; if (race) { $('place').textContent = `${ORD[race.place]} of 4`; $('clock').textContent = mmss(world.clock); if (state === 'end') podium(); } }
    $('fill').style.transform = `scaleX(${world.dash > 0 ? world.dash / 1.1 : world.energy})`; $('dash').classList.toggle('ready', world.energy >= 1 && world.dash <= 0);
    if (!draw) return; stats?.draw(world,beaver.mouth,!!perf);renderer.info.reset(); if(world.inside){roam.lodge.render(renderer,beaver,vd);return} env.mist.visible = !under; water.update(renderer, scene, rig.cam, world, race?.rivals ?? habitat.swimmers, under, vd, [env.mist, ...env.inMirrorOff], on => { env.mirror(on); beaver.mirror(on); habitat.mirror(on); foes.forEach(f => f.mirror(on)); }); lens.render(renderer, scene, rig.cam, under, vd, q === 'low' ? 0 : 4);
  };
  const drops = (w: World, type: string, k: number) => { const bx = w.x - Math.sin(w.yaw) * .62, bz = w.z + Math.cos(w.yaw) * .62; if (w.under && type !== 'dive') return; if (type === 'flap') fx.splash(bx, bz, w.vx * .4, w.vz * .4, Math.round((w.roam?8+9*w.effort:4) * k), w.roam?.8:.55); if (type === 'dash' || type === 'surface' || type === 'dive' || type === 'enter') fx.splash(w.x, w.z, w.vx * .5, w.vz * .5, Math.round(26 * k), 1); if (type === 'bump') fx.splash(w.x + Math.sin(w.yaw) * .4, w.z - Math.cos(w.yaw) * .4, 0, 0, 12, .8); if (type === 'dive') for (let i = 0; i < 26 * k; i++) fx.emit(w.x + (Math.random() - .5) * .4, w.y - Math.random() * .15, w.z + (Math.random() - .5) * .7, w.vx * .7, -.2, w.vz * .7, .006 + Math.random() * .02, 3, true); };
  const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}.${Math.floor(t * 10 % 10)}`, ORD = ['', '1st', '2nd', '3rd', '4th'];
  const podium = () => { $('board').replaceChildren(...race!.results().map((r, i) => { const li = document.createElement('li'); li.className = r.me ? 'me' : ''; for (const x of [ORD[i + 1], r.name, r.time ? mmss(r.time) : 'still swimming']) { const s = document.createElement('span'); s.textContent = x; li.append(s); } return li; })); };
  const finish = () => { $('count').style.opacity = '0'; input.dive = input.dash = false; $('board').hidden = !race; $('on').hidden = !!race; $('again').textContent = race ? 'Race again' : 'Swim it again';
    if (race) { const p = race.place, b = +(store.get('race') || 1e9), n = Math.min(b, world.clock); store.set('race', String(n)); $('endT').textContent = p === 1 ? 'You won!' : `You came ${ORD[p]}`; $('result').textContent = world.clock < b ? 'That is your fastest race yet.' : `Your fastest race is ${mmss(n)}.`; podium(); show('end'); return; } $('endT').textContent = 'Open water'; const best = Math.max(+(store.get('best') || 0), Math.floor(world.score)); store.set('best', String(best)); $('result').textContent = `${Math.floor(world.score)} points, ${world.bumps === 0 ? 'without a single bump' : world.bumps === 1 ? 'with 1 bump' : `with ${world.bumps} bumps`}. Your best is ${best}.`; show('end'); };
  const adapt = (ms: number) => { avg += (ms - avg) * .04; if (!auto || document.hidden) return; if (avg > (touch?37:21)) { slow++; fast = 0; } else if (avg < (touch?29:17.6)) { fast++; slow = 0; } else slow = fast = 0;
    if (slow > 80) { slow = 0; avg = 16; if (ratio > base * .66) { ratio = Math.max(ratio * .86, .6); resize(); } else if (q !== 'low') { setQ(q === 'high' ? 'medium' : 'low'); } } if (fast > 900) { fast = 0; if(ratio<base){ratio = Math.min(base, ratio * 1.08); resize();}else if(q!=='high'&&!touch)setQ(q==='low'?'medium':'high'); } };
  const loop = (now: number) => { requestAnimationFrame(loop); const ms = now - last; last = now; if (ms < 1000) adapt(ms); if(perf){
      stats??=new Diagnostics(renderer.getContext() as WebGL2RenderingContext,scene);
      stats.begin();beaver.debugBones(world.roam);
    }
    const start=performance.now();frame(Math.min(ms / 1000, .1)); if (perf) perf.textContent = `${(1000 / avg).toFixed(0)} fps  ${q} x${ratio.toFixed(2)}  ${renderer.info.render.calls} draws  ${(renderer.info.render.triangles / 1e6).toFixed(2)} M tris
${ms.toFixed(1)} ms · GPU ${stats?.end()} · JS ${(performance.now()-start).toFixed(1)} ms · ${world.gnawing?'gnaw':world.diving?'dive':world.carry?.drag?'drag':world.carry?'carry':world.mode} ${world.x.toFixed(1)}, ${world.z.toFixed(1)}
${world.branches.filter(b=>b.afloat&&!b.anchored).length} drifting / ${world.branches.length} wood · ${habitat.swimmers.length} family · ${world.flowAt(world.x,world.z).speed.toFixed(2)} m/s
${env.activeTiles} tiles · current ${Math.round(Math.atan2(world.flowAt(world.x,world.z).x,-world.flowAt(world.x,world.z).z)*180/Math.PI)}° · depth ${Math.max(0,world.waterRise(world.x,world.z)-ground(world.x,world.z)).toFixed(2)} m`; };
  let stats:Diagnostics|undefined;let perf = location.hash === '#perf' ? $('perf') : null; if (perf) perf.hidden = false;
  if ((window as any).__TEST) { (window as any).game = { get race() { return race; }, get count() { return count; }, set count(v) { count = v; }, roam, habitat, beaver, fx, lens,  sound,  world, rig, frame, begin, renderer, pick, keys, scene, show, input, get prev() { return prev; }, place(s: number, u = 0) { world.z = -s; world.x = centre(s) + u; world.yaw = 0; prev = snap(); rig.snap(); } }; frame(1 / 60, false); show('menu'); $('load').remove(); (window as any).ready = true; return; }
  frame(1 / 60); show('menu'); $('load').classList.add('gone'); setTimeout(() => $('load').remove(), 1500); $('start').focus({ preventScroll: true }); last = performance.now(); requestAnimationFrame(loop);
}
const fail = (m: string) => { $('loadT').textContent = m; };
setTimeout(() => boot().catch(e => { console.error(e); fail('The game could not start: ' + (e?.message ?? e)); }), 30);
