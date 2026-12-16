import * as THREE from 'three';
import { G } from './shaders.js';
import * as T from './terrain.js';
import * as B from './buildings.js';
import * as PT from './particles.js';
import * as C from './containers.js';
import * as CAM from './camera.js';
import * as A from './audio.js';
import * as IT from './items.js';
import * as AN from './ants.js';
import { makeSky, makeFrame, makeLights, makeEnvMap } from './env.js';
import { SUN_DIR, BOX, BUILD } from './config.js';

const qs = new URLSearchParams(location.search);
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const maxDPR = Math.min(window.devicePixelRatio || 1, 2);
let dpr = Math.min(maxDPR, +(qs.get('dpr') || 1.5));
renderer.setPixelRatio(dpr);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1.43, 0.01, 60);
scene.environment = makeEnvMap(renderer);
scene.environmentIntensity = 0.6;
const fogCol = new THREE.Color(0xdce8f0);
scene.fog = new THREE.FogExp2(fogCol, 0.0);

const sky = makeSky();
scene.add(sky);
const { hemi, sun } = makeLights(scene);
makeFrame(scene, renderer);
T.initTerrain();
T.buildGround(scene);

// ---- 音・演出のフック ----
const D = { t: 0, lastInput: -100, firstInput: false, lastAutoT: 0, autoCount: 0, lastDoneT: -100, sinceAscend: 0, built: 0, descents: 0, lowT: 0, userPulls: 0 };
const hooks = {};

B.init(scene, {
  crumble: () => { if (Math.random() < 0.6) A.trickle(); },
  collapse: () => A.collapsePhrase(),
});
PT.init(scene, B.colliders);
C.init(scene, {
  lift: () => A.lift(),
  thunk: (c) => { A.thunk(c.type === 'bucket' ? 1.3 : 1); CAM.state.shake = CAM.state.lowness > 0.5 ? 1 : 0.0; },
  pullStart: () => {},
  pulling: (c, speed) => A.pullLevel(speed),
  complete: (c) => { A.pullLevel(0); A.pop(); setTimeout(() => A.chime(c.type), 120); D.built++; D.sinceAscend++; D.lastDoneT = D.t; },
  home: () => {},
});
CAM.init(camera);
IT.init(scene);
let lastPlaceSnd = 0;
AN.init(scene, {
  drop: () => { if (D.t - lastPlaceSnd > 5 && CAM.state.lowness > 0.5) { A.place(); lastPlaceSnd = D.t; } },
  flag: () => { if (D.t - lastPlaceSnd > 2) { A.place(); lastPlaceSnd = D.t; } A.flagChime(CAM.state.lowness, D.built); },
});
hooks.tapAnt = (x, y) => {
  const a = AN.pick(camera, x, y, window.innerWidth, window.innerHeight, CAM.state.lowness > 0.5 ? 90 : 38);
  if (a) { A.pip(); return true; }
  return false;
};

// ---- 画面サイズ ----
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---- 入力 ----
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let gesture = null;
function setRay(x, y) {
  ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
}
// 地形との交点（レイマーチ）
function groundPoint(x, y) {
  setRay(x, y);
  const o = ray.ray.origin, d = ray.ray.direction;
  let t = 0, step = Math.max(0.0004, (o.y - T.heightAt(o.x, o.z)) * 0.04);
  let prevT = 0;
  for (let i = 0; i < 1500; i++) {
    t += step;
    const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t;
    if (py < T.heightAt(px, pz)) {
      let a = prevT, b = t;
      for (let k = 0; k < 12; k++) {
        const m = (a + b) / 2;
        if (o.y + d.y * m < T.heightAt(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m;
      }
      const tt = (a + b) / 2;
      return new THREE.Vector3(o.x + d.x * tt, o.y + d.y * tt, o.z + d.z * tt);
    }
    prevT = t;
    step = Math.min(step * 1.03, 0.008);
    if (t > 3 || (d.y > 0 && py > 0.6)) break;
  }
  return null;
}
const inSand = (p) => p && p.x > BOX.x0 && p.x < BOX.x1 && p.z > BOX.z0 && p.z < BOX.z1;
const inBuild = (p) => p && p.x > BUILD.x0 - 0.03 && p.x < BUILD.x1 + 0.03 && p.z > BUILD.z0 - 0.03 && p.z < BUILD.z1 + 0.03;

const v3 = new THREE.Vector3();
function screenOf(p) {
  v3.copy(p).project(camera);
  return { x: (v3.x + 1) / 2 * window.innerWidth, y: (1 - v3.y) / 2 * window.innerHeight, z: v3.z };
}
function pickPullable(x, y) {
  let best = null, bd = 1e9;
  for (const c of C.list) {
    if (!c.pullable) continue;
    const top = c.root.position.clone(); top.y += c.sh.H * 0.6;
    const s = screenOf(top);
    if (s.z > 1) continue;
    const edge = screenOf(top.clone().add(new THREE.Vector3(c.sh.R0, 0, 0)));
    const rad = Math.max(95, Math.abs(edge.x - s.x) * 1.6);
    const d = Math.hypot(s.x - x, s.y - y);
    if (d < rad && d < bd) { bd = d; best = c; }
  }
  return best;
}
function pickBuilding(x, y) {
  setRay(x, y);
  const hits = ray.intersectObjects(B.list.map((b) => b.mesh), false);
  return hits.length ? { b: B.pickBuilding(hits[0].object), p: hits[0].point } : null;
}

function onDown(e) {
  if (e.preventDefault) e.preventDefault();
  A.unlock();
  A.setViewMode(CAM.state.mode);
  D.lastInput = D.t; D.firstInput = true;
  if (gesture) return;
  const x = e.clientX, y = e.clientY;
  const mode = CAM.state.mode;
  if (mode === 'toLow' || mode === 'toHigh') return;
  const base = { id: e.pointerId, x0: x, y0: y, x, y, path: 0, moved: false, t0: D.t };
  const pc = pickPullable(x, y);
  if (pc) { gesture = { ...base, kind: 'pull', c: pc }; pc.beginPull(); D.userPulls++; return; }
  if (mode === 'high') {
    setRay(x, y);
    const hits = ray.intersectObjects(C.hitProxies(), false);
    if (hits.length) {
      const o = hits[0].object;
      if (o.userData.cont) { if (o.userData.cont.available) gesture = { ...base, kind: 'tray', c: o.userData.cont }; return; }
      if (o.userData.fork) { gesture = { ...base, kind: 'sand', fromFork: true }; return; }
    }
  }
  const gp = groundPoint(x, y);
  if (mode === 'low') {
    const far = !gp || gp.distanceTo(camera.position) > 1.2;
    gesture = { ...base, kind: far ? 'sky' : 'lowTap', gp };
    return;
  }
  if (gp && inSand(gp)) gesture = { ...base, kind: 'sand', gp, last: null };
}

function onMove(e) {
  if (!gesture || e.pointerId !== gesture.id) return;
  if (e.preventDefault) e.preventDefault();
  D.lastInput = D.t;
  const x = e.clientX, y = e.clientY;
  const dx = x - gesture.x, dy = y - gesture.y;
  gesture.path += Math.hypot(dx, dy);
  gesture.x = x; gesture.y = y;
  if (!gesture.moved && Math.hypot(x - gesture.x0, y - gesture.y0) > 12) gesture.moved = true;
  const H = window.innerHeight;
  switch (gesture.kind) {
    case 'pull': {
      const up = gesture.y0 - y;
      const p = Math.max(up, gesture.path * 0.45) / (H * 0.3);
      gesture.c.pullTo(p);
      break;
    }
    case 'tray': if (gesture.moved) { gesture.kind = 'carry'; gesture.c.startCarry(); } break;
    case 'carry': {
      const gp = groundPoint(x, y);
      if (gp && inSand(gp)) gesture.c.carry(gp.x, gp.z); else gesture.c.carryTo = null;
      break;
    }
    case 'sand': {
      if (!gesture.moved) break;
      const gp = groundPoint(x, y);
      if (!gp || !T.inRegion(gp.x, gp.z)) break;
      if (!gesture.last) { T.beginStroke(); gesture.last = gp; C.fork.use(gp.x, gp.z); break; }
      const L = Math.hypot(gp.x - gesture.last.x, gp.z - gesture.last.z);
      if (L > 0.002) {
        const n = Math.ceil(L / 0.004);
        const lx = gesture.last.x, lz = gesture.last.z;
        for (let k = 0; k < n; k++) {
          const a = k / n, b2 = (k + 1) / n;
          T.forkSegment(lx + (gp.x - lx) * a, lz + (gp.z - lz) * a, lx + (gp.x - lx) * b2, lz + (gp.z - lz) * b2);
        }
        C.fork.use(gp.x, gp.z, gp.x - lx, gp.z - lz);
        A.scratch(L * 40);
        gesture.last = gp;
      }
      break;
    }
    case 'lowTap': case 'sky': case 'orbit': {
      if (gesture.moved) {
        gesture.kind = 'orbit';
        CAM.userDrag(dx / window.innerWidth, dy / window.innerHeight);
      }
      break;
    }
  }
}

function onUp(e) {
  if (!gesture || e.pointerId !== gesture.id) return;
  if (e.preventDefault) e.preventDefault();
  A.unlock();
  const g = gesture; gesture = null;
  D.lastInput = D.t;
  switch (g.kind) {
    case 'pull': g.c.endPull(); A.pullLevel(0); break;
    case 'tray': {
      if (B.list.length >= 11) B.collapseOldest();
      g.c.hint = 0;
      if (!g.c.autoPlace()) B.collapseOldest();
      break;
    }
    case 'carry': {
      const gp = groundPoint(g.x, g.y);
      g.c.endCarry(!!(gp && inBuild(gp)));
      break;
    }
    case 'sand': {
      A.scratch(0);
      if (g.moved) { C.fork.release(); break; }
      if (g.fromFork) break;
      const hb = pickBuilding(g.x, g.y);
      if (hb && hb.b) { B.crumbs(hb.b, 5, 0.3, 0.9, 0.5); A.trickle(); break; }
      if (hooks.tapAnt && hooks.tapAnt(g.x, g.y)) break;
      if (g.gp && T.inRegion(g.gp.x, g.gp.z)) {
        T.poke(g.gp.x, g.gp.z);
        PT.burstAround(g.gp.x, g.gp.y + 0.001, g.gp.z, 0.004, 4, 0.12);
        A.poke();
      }
      break;
    }
    case 'sky': if (CAM.ascend()) A.whoosh(false); break;
    case 'lowTap': {
      const hb = pickBuilding(g.x, g.y);
      if (hb && hb.b) { B.crumbs(hb.b, 6, 0.3, 0.9, 0.5); A.trickle(); break; }
      if (hooks.tapAnt && hooks.tapAnt(g.x, g.y)) break;
      if (g.gp) lowDrop(g.gp);
      break;
    }
  }
}

// 低い目線でタップ：空から容器が降ってくる
function lowDrop(gp) {
  const c = C.nextAvailable();
  if (!c) return;
  const cam = camera.position;
  const dx = gp.x - cam.x, dz = gp.z - cam.z;
  const d = Math.hypot(dx, dz);
  const minD = c.sh.R0 + 0.10;
  let x = gp.x, z = gp.z;
  if (d < minD) { x = cam.x + dx / (d || 1) * minD; z = cam.z + dz / (d || 1) * minD; }
  // 大階段の上には落とさない（階段が見えなくなるので）
  if (Math.abs(x) < 0.10 + c.sh.R0 && z > 0.10 - c.sh.R0) z = 0.10 - c.sh.R0;
  if (B.list.length >= 11) B.collapseOldest();
  const spot = B.nearestFree(x, z, c.sh.R0);
  if (!spot) { B.collapseOldest(); return; }
  if (Math.hypot(spot.x - cam.x, spot.z - cam.z) < c.sh.R0 + 0.03) return;
  c.skyDrop(spot.x, spot.z);
  c.autoAfter = 3.5;
}

canvas.addEventListener('pointerdown', onDown, { passive: false });
window.addEventListener('pointermove', onMove, { passive: false });
window.addEventListener('pointerup', onUp, { passive: false });
window.addEventListener('pointercancel', onUp, { passive: false });
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

// ---- ヒントの手 ----
const handEl = document.getElementById('hand');
function updateHand() {
  let show = null;
  if (D.userPulls < 2 && CAM.state.mode === 'high') {
    for (const c of C.list) if (c.state === 'wait' && c.t > 2.0 && c.t < (c.autoAfter || 7.5) - 0.3) show = c;
  }
  if (show) {
    const top = show.root.position.clone(); top.y += show.sh.H * 0.5;
    const s = screenOf(top);
    handEl.style.transform = `translate(${s.x - 30}px, ${s.y - 10}px)`;
    handEl.classList.add('show');
  } else handEl.classList.remove('show');
}

// ---- 演出の進行 ----
function director(dt) {
  D.t += dt;
  const idle = D.t - D.lastInput;
  const mode = CAM.state.mode;
  const anyActive = C.list.some((c) => ['carry', 'fly', 'drop', 'fall', 'pull', 'pullAuto'].includes(c.state));
  if (mode === 'high') {
    D.highT = (D.highT || 0) + dt;
    // トレイのプリンカップがぴょこんと誘う
    const pud = C.list[0];
    pud.hint = (!C.busy() && idle > 3.5 && D.built < 2) ? 1 : 0;
    // しばらく何もしなければ、容器がひとりでに砂の建物を作る
    const waiting = C.list.filter((c) => c.state === 'wait').length;
    const wantAuto = D.descents === 0 ? (D.built + waiting < 3 && idle > 8.5) : idle > 28;
    if (!anyActive && !gesture && waiting === 0 && D.t - D.lastAutoT > 12 && wantAuto && !CAM.isTransitioning()) {
      const c = C.nextAvailable(D.autoCount === 0 ? 'pudding' : null);
      if (c) {
        if (B.list.length >= 11) B.collapseOldest();
        if (c.autoPlace()) { c.autoAfter = 2.4; D.lastAutoT = D.t; D.autoCount++; }
      }
    }
    // 大きな変化：視点が砂つぶの高さへ
    const settled = !anyActive && !gesture && D.t - D.lastDoneT > 1.6 && !CAM.isTransitioning();
    if (B.list.length >= 1 && settled) {
      const first = D.descents === 0;
      if ((first && (D.sinceAscend >= 3 || D.t > 38)) || (!first && (D.sinceAscend >= 3 || (idle > 45 && D.highT > 22)))) {
        if (CAM.descend()) { A.whoosh(true); D.sinceAscend = 0; D.descents++; D.lowT = 0; D.highT = 0; hooks.onDescend && hooks.onDescend(); }
      }
    }
    if (D.descents === 0 && D.t > 50 && B.list.length >= 1 && !CAM.isTransitioning()) {
      for (const c of C.list) if (c.state === 'wait') c.autoPull();
    }
  } else if (mode === 'low') {
    D.lowT += dt;
    if (idle > 30 && D.lowT > 32 && !anyActive) { if (CAM.ascend()) A.whoosh(false); }
  }
}

// ---- 影・霧・光 ----
const sunDir = new THREE.Vector3(...SUN_DIR).normalize();
const warm = new THREE.Color(0xffe2bd), white = new THREE.Color(0xfff1dc);
function updateLight() {
  const L = CAM.state.lowness;
  const half = THREE.MathUtils.lerp(1.0, 0.3, L);
  const f = CAM.state.focus;
  const texel = (half * 2) / 2048;
  const fx = Math.round(f.x / texel) * texel, fz = Math.round(f.z / texel) * texel;
  sun.target.position.set(fx, 0, fz);
  sun.position.set(fx + sunDir.x * 2, sunDir.y * 2, fz + sunDir.z * 2);
  const cam = sun.shadow.camera;
  if (Math.abs(cam.right - half) > 1e-4) {
    cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half;
    cam.updateProjectionMatrix();
  }
  sun.shadow.bias = THREE.MathUtils.lerp(-0.00015, -0.00004, L);
  sun.shadow.normalBias = THREE.MathUtils.lerp(0.0006, 0.00012, L);
  scene.fog.density = L * L * 1.45;
  sun.color.copy(white).lerp(warm, L * 0.6);
  sun.intensity = 3.2 + 0.3 * L;
  hemi.intensity = 1.35 - 0.15 * L;
}

// ---- ループ ----
const extra = [];
function addUpdater(fn) { extra.push(fn); }

function step(dt) {
  G.uTime.value += dt;
  director(dt);
  C.update(dt, G.uTime.value);
  B.update(dt);
  PT.update(dt);
  AN.setEye(camera.position.x, camera.position.z, CAM.state.lowness > 0.6 ? 0.022 : 0);
  AN.update(dt, G.uTime.value, D);
  IT.update(dt, CAM.isTransitioning());
  for (const f of extra) f(dt, G.uTime.value, D);
  T.update(dt);
  CAM.update(dt, G.uTime.value);
  A.update(dt, CAM.isTransitioning());
}

let last = performance.now();
let acc = 0, frames = 0, slowT = 0, goodT = 0;
const fixedDt = qs.get('fixed') ? +qs.get('fixed') : 0;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000; last = now;
  const dt = fixedDt || Math.min(0.05, raw);
  if (!paused) step(dt);
  updateLight();
  sky.position.copy(camera.position);
  renderer.render(scene, camera);
  updateHand();
  acc += raw; frames++;
  if (acc > 1.0 && !fixedDt) {
    const avg = acc / frames;
    if (avg > 0.021 && dpr > 1.0) { slowT++; if (slowT >= 2) { dpr = Math.max(1.0, dpr - 0.15); renderer.setPixelRatio(dpr); slowT = 0; } }
    else slowT = 0;
    if (avg < 0.0175 && dpr < maxDPR) { goodT++; if (goodT > 8) { dpr = Math.min(maxDPR, dpr + 0.1); renderer.setPixelRatio(dpr); goodT = 0; } } else goodT = 0;
    acc = 0; frames = 0;
  }
}
requestAnimationFrame(frame);
setTimeout(() => document.getElementById('veil').classList.add('off'), 200);

// ---- 確認用（自動テスト） ----
let paused = false;
window.__g = {
  D, B, C, CAM, T, IT, AN, scene, camera,
  pause(v) { paused = v; },
  get gesture() { return gesture; },
  sim(sec, dt = 1 / 30) { for (let t = 0; t < sec; t += dt) step(dt); updateLight(); },
  place(type, x, z) { const c = C.list.find((k) => k.type === type); c.placeAt(x, z, 0.6); },
  pullAll() { for (const c of C.list) if (c.state === 'wait') c.autoPull(); },
  descend() { return CAM.descend(); },
  ascend() { return CAM.ascend(); },
  down: onDown, move: onMove, up: onUp,
};
window.__ready = true;
export { scene, camera, renderer, D, hooks, addUpdater };
