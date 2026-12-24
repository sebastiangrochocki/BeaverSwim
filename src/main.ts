import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import modelUrl from './assets/models.glb?inline';
import { World, DT } from './sim/world.ts';
import { LENGTH, centre, clamp, current } from './sim/river.ts';
import { HAZE, PRESET, SUN, SUN_COLOR, makeSky, makeTextures, type Quality } from './view/common.ts';
import { Water } from './view/water.ts';
import { Environment } from './view/environment.ts';
import { Beaver } from './view/beaver.ts';
import { CameraRig } from './view/camera.ts';
import { Sound } from './audio/audio.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const store = { get: (k: string) => { try { return localStorage.getItem('riverbound.' + k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem('riverbound.' + k, v); } catch { /* private mode */ } } };
const SEED = 7, touch = matchMedia('(pointer: coarse)').matches;

async function boot() {
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>('view'), antialias: true, powerPreference: 'high-performance' }); } catch { fail('This browser could not start WebGL 2, which the game needs.'); return; }
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.04; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
  const bin = Uint8Array.from(atob(modelUrl.slice(modelUrl.indexOf(',') + 1)), c => c.charCodeAt(0)), gltf = await new GLTFLoader().parseAsync(bin.buffer, ''), node = (n: string) => gltf.scene.getObjectByName(n)!, geo = (n: string) => (node(n) as THREE.Mesh).geometry;

  const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(HAZE, .01); const tex = makeTextures(), sky = makeSky();
  const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(); const skyE = makeSky(); (skyE.material as THREE.ShaderMaterial).uniforms.uEnv.value = 1; skyE.scale.setScalar(5); es.add(skyE); scene.environment = pm.fromScene(es, .03, .1, 20).texture; scene.environmentIntensity = .82; scene.add(sky);
  const sun = new THREE.DirectionalLight(SUN_COLOR, 4.2); sun.castShadow = true; const sc = sun.shadow.camera; sc.left = sc.bottom = -19; sc.right = sc.top = 19; sc.near = 1; sc.far = 90; sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; sun.shadow.radius = 2.5; scene.add(sun, sun.target);
  // sky bounce from behind the camera keeps the back of the animal readable against the light
  const fill = new THREE.DirectionalLight(new THREE.Color(.62, .72, .95), .85); fill.position.set(-.5, 1.1, 1); scene.add(fill);

  let world = new World(SEED), input = { effort: 0, steer: 0 }, state: 'menu' | 'play' | 'pause' | 'end' = 'menu';
  const water = new Water(tex, null, world.rocks), env = new Environment(geo, tex, world), beaver = new Beaver(geo, node, tex), rig = new CameraRig(), sound = new Sound(); scene.add(water.mesh, env.group, beaver.root);
  const logs0 = world.logs.map(l => ({ ...l }));

  // ---- quality ----
  let q: Quality = 'high', auto = true, ratio = 1, base = 1;
  const setQ = (n: Quality) => { q = n; const p = PRESET[n]; water.configure(p.reflect, p.ripple); beaver.setLayers(p.shells); env.setQuality(n); sun.shadow.mapSize.set(p.shadow, p.shadow); sun.shadow.map?.dispose(); (sun.shadow as any).map = null; base = Math.min(devicePixelRatio || 1, p.ratio); ratio = base; resize(); };
  const resize = () => { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); rig.cam.aspect = w / Math.max(h, 1); rig.cam.updateProjectionMatrix(); }; addEventListener('resize', resize);
  const saved = store.get('quality') as Quality | 'auto' | null; const pick = (v: string) => { auto = v === 'auto'; setQ(auto ? (touch ? 'low' : 'high') : v as Quality); store.set('quality', v); document.querySelectorAll<HTMLButtonElement>('[data-q]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.q === v))); }; pick(saved && (saved === 'auto' || saved in PRESET) ? saved : 'auto');
  document.querySelectorAll<HTMLButtonElement>('[data-q]').forEach(b => b.onclick = () => pick(b.dataset.q!));
  const mute = (m: boolean) => { sound.mute(m); store.set('mute', m ? '1' : ''); $('sound').setAttribute('aria-pressed', String(!m)); $('sound').textContent = m ? 'Sound off' : 'Sound on'; }; $('sound').onclick = () => mute(!sound.muted); mute(!!store.get('mute'));

  const music = (on: boolean) => { sound.setMusic(on); store.set('nomusic', on ? '' : '1'); document.querySelectorAll('.music').forEach(b => { b.textContent = on ? 'Music on' : 'Music off'; b.setAttribute('aria-pressed', String(on)); }); }; document.querySelectorAll<HTMLButtonElement>('.music').forEach(b => b.onclick = () => music(!sound.music)); music(!store.get('nomusic'));

  // ---- input ----
  const keys = new Set<string>(); const K: Record<string, string> = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r' };
  addEventListener('keydown', e => { if (K[e.code] && state === 'play') { keys.add(K[e.code]); e.preventDefault(); hintDone(); } if (e.code === 'Escape' || e.code === 'KeyP') { if (state === 'play') show('pause'); else if (state === 'pause') show('play'); } if (e.code === 'KeyC' && state === 'play') rig.cinematic = !rig.cinematic; if (e.code === 'KeyR' && (state === 'play' || state === 'end')) begin(world.free); if (e.code === 'KeyM') mute(!sound.muted); });
  addEventListener('keyup', e => keys.delete(K[e.code])); addEventListener('blur', () => { keys.clear(); if (state === 'play') show('pause'); }); document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') show('pause'); });
  const view = $('view'), stick = { id: -1, x: 0, y: 0, dx: 0, dy: 0 }; let mouse = -1, mx = 0, my = 0;
  view.addEventListener('pointerdown', e => { if (state !== 'play') return; view.setPointerCapture(e.pointerId); if (e.pointerType === 'mouse') { mouse = e.pointerId; mx = e.clientX; my = e.clientY; } else if (stick.id < 0) { Object.assign(stick, { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }); const j = $('stick'); j.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; j.hidden = false; hintDone(); } });
  view.addEventListener('pointermove', e => { if (e.pointerId === mouse) { rig.drag(e.clientX - mx, e.clientY - my); mx = e.clientX; my = e.clientY; } else if (e.pointerId === stick.id) { stick.dx = clamp((e.clientX - stick.x) / 62, -1, 1); stick.dy = clamp((e.clientY - stick.y) / 62, -1, 1); $('knob').style.transform = `translate(${stick.dx * 34}px,${stick.dy * 34}px)`; } });
  const up = (e: PointerEvent) => { if (e.pointerId === mouse) mouse = -1; if (e.pointerId === stick.id) { stick.id = -1; stick.dx = stick.dy = 0; $('stick').hidden = true; $('knob').style.transform = ''; } }; view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
  view.addEventListener('wheel', e => { rig.zoom = clamp(rig.zoom * (1 + e.deltaY * .001), .7, 2.6); e.preventDefault(); }, { passive: false });
  let st = 0; const read = (dt: number) => {
    const t = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0) + stick.dx; st += (clamp(t, -1, 1) - st) * (1 - Math.exp(-dt * 7)); input.steer = st;
    input.effort = world.mode === 'walk' ? (keys.has('u') || stick.dy < -.2 || Math.abs(stick.dx) > .3 ? .7 : 0) : keys.has('u') ? 1 : keys.has('d') ? .02 : clamp(.45 - stick.dy * .6, .02, 1);
  };

  // ---- screens ----
  const show = (s: typeof state) => { state = s; document.body.dataset.state = s; if (s === 'play') { sound.start(); sound.pause(false); view.focus(); } if (s === 'pause') { sound.pause(true); keys.clear(); $('resume').focus(); } if (s === 'end') $('again').focus(); };
  const begin = (free: boolean) => { const w = new World(SEED); w.free = free; world.logs.forEach((l, i) => Object.assign(l, logs0[i])); w.rocks = world.rocks; w.logs = world.logs; w.trunks = world.trunks; Object.assign(world, w); (world as any).seen = new Set(); (world as any).touched = new Set(); prev = snap(); rig.snap(); rig.cinematic = false; $('hud').hidden = false; $('score').hidden = free; $('hint').hidden = false; hintT = 9; show('play'); };
  let menuK = 1; let hintT = 0; const hintDone = () => { hintT = Math.min(hintT, 2.5); }; $('hint').textContent = touch ? 'Drag anywhere to steer. Push up to swim harder.' : 'A and D steer. W swims harder, S drifts.';
  $('start').onclick = () => begin(false); $('free').onclick = () => begin(true); $('resume').onclick = () => show('play'); $('restart').onclick = () => begin(world.free); $('menu').onclick = () => { $('hud').hidden = true; show('menu'); }; $('again').onclick = () => begin(false); $('on').onclick = () => { world.free = true; $('score').hidden = true; show('play'); }; $('pauseB').onclick = () => show('pause');

  // ---- loop: fixed 60 Hz simulation, interpolated drawing ----
  const snap = () => ({ x: world.x, y: world.y, z: world.z, yaw: world.yaw }); let prev = snap(), acc = 0, last = performance.now(), slow = 0, fast = 0, avg = 16, frames = 0; const pos = new THREE.Vector3();
  const frame = (dt: number, draw = true) => {
    if (state !== 'pause') {
      if (state === 'menu') { input.effort = .22; input.steer = clamp((centre(world.s + 5) - world.x) * .12 - world.yaw * .8, -1, 1); if (world.s > 38) Object.assign(world, new World(SEED), { rocks: world.rocks, logs: world.logs, trunks: world.trunks }), prev = snap(), rig.snap(); } else if (state === 'end') { input.effort = .3; input.steer = clamp((centre(world.s + 5) - world.x) * .12 - world.yaw * .8, -1, 1); } else read(dt);
      acc = Math.min(acc + dt, .1); while (acc >= DT) { prev = snap(); world.step(input); acc -= DT; for (const e of world.events) { if (state !== 'menu') sound.event(e.type, e.power); if (e.type === 'rescue') { prev = snap(); rig.snap(); $('fade').animate([{ opacity: 1 }, { opacity: 0 }], 900); } if (e.type === 'finish' && !world.free && state === 'play') finish(); } world.events.length = 0; }
      if (world.s > 455) { world.finished = true; const f = world.free; begin(f); }
    }
    const a = acc / DT, L = (p: number, n: number) => p + (n - p) * a; pos.set(L(prev.x, world.x), L(prev.y, world.y), L(prev.z, world.z)); const yaw = L(prev.yaw, world.yaw), vd = state === 'pause' ? 0 : dt;
    beaver.update(world, pos, yaw, Math.max(vd, .0001), input.steer); rig.update(pos, yaw, world.yawRate, Math.abs(world.rel), Math.max(vd, .0001)); menuK += ((state === 'menu' ? 1 : 0) - menuK) * (state === 'menu' && frames < 3 ? 1 : 1 - Math.exp(-dt * 2.2)); if (menuK > .002 && innerWidth > innerHeight) { rig.cam.setViewOffset(innerWidth, innerHeight, -innerWidth * .2 * menuK, 0, innerWidth, innerHeight); } else if (rig.cam.view) rig.cam.clearViewOffset(); env.update(rig.cam.position, vd, q); sky.position.copy(rig.cam.position);
    const tx = 38 / PRESET[q].shadow, sx = Math.round(pos.x / tx) * tx, sz = Math.round((pos.z - 9) / tx) * tx; sun.target.position.set(sx, 0, sz); sun.position.set(sx, 0, sz).addScaledVector(SUN, 45);
    sound.update(vd, current(world.x, world.z).speed, Math.abs(world.rel));
    if (hintT > 0 && state === 'play') { hintT -= dt; $('hint').style.opacity = String(clamp(hintT, 0, 1)); }
    if (frames++ % 6 === 0) { $('dist').textContent = `${Math.max(0, Math.floor(world.s))} m`; $('score').textContent = `${Math.floor(world.score)} points`; }
    if (!draw) return; renderer.info.reset(); water.update(renderer, scene, rig.cam, world, vd, [env.mist, ...env.inMirrorOff], on => { env.mirror(on); beaver.mirror(on); }); renderer.render(scene, rig.cam);
  };
  const finish = () => { const best = Math.max(+(store.get('best') || 0), Math.floor(world.score)); store.set('best', String(best)); $('result').textContent = `${Math.floor(world.score)} points, ${world.bumps === 0 ? 'without a single bump' : world.bumps === 1 ? 'with 1 bump' : `with ${world.bumps} bumps`}. Your best is ${best}.`; show('end'); };
  const adapt = (ms: number) => { avg += (ms - avg) * .04; if (!auto || document.hidden) return; if (avg > 21) { slow++; fast = 0; } else if (avg < 17.6) { fast++; slow = 0; } else slow = fast = 0;
    if (slow > 80) { slow = 0; avg = 16; if (ratio > base * .66) { ratio = Math.max(ratio * .86, .6); resize(); } else if (q !== 'low') { setQ(q === 'high' ? 'medium' : 'low'); } } if (fast > 900 && ratio < base) { fast = 0; ratio = Math.min(base, ratio * 1.08); resize(); } };
  const loop = (now: number) => { requestAnimationFrame(loop); const ms = now - last; last = now; if (ms < 1000) adapt(ms); frame(Math.min(ms / 1000, .1)); if (perf) perf.textContent = `${(1000 / avg).toFixed(0)} fps  ${q} x${ratio.toFixed(2)}  ${renderer.info.render.calls} draws  ${(renderer.info.render.triangles / 1e6).toFixed(2)} M tris`; };
  const perf = location.hash === '#perf' ? $('perf') : null; if (perf) perf.hidden = false;
  if ((window as any).__TEST) { (window as any).game = { sound,  world, rig, frame, begin, renderer, pick, keys, scene, show, input, get prev() { return prev; }, place(s: number, u = 0) { world.z = -s; world.x = centre(s) + u; world.yaw = 0; prev = snap(); rig.snap(); } }; frame(1 / 60, false); show('menu'); $('load').remove(); (window as any).ready = true; return; }
  frame(1 / 60); show('menu'); $('load').classList.add('gone'); setTimeout(() => $('load').remove(), 1500); $('start').focus({ preventScroll: true }); last = performance.now(); requestAnimationFrame(loop);
}
const fail = (m: string) => { $('loadT').textContent = m; };
setTimeout(() => boot().catch(e => { console.error(e); fail('The game could not start: ' + (e?.message ?? e)); }), 30);
