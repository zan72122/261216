// main.js — 入力・ループ・道具・ヒント
import { World, NX, NZ, C, X0 } from './sim.js';
import { Renderer } from './render.js';
import { Sound } from './audio.js';
import { makeAtlas, TOOL_ICONS, HAND_SVG } from './art.js';

const params = new URLSearchParams(location.search);
const TEST = params.has('test');
const STEP = 1 / 60;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

const canvas = document.getElementById('gl');
let world, renderer;
try {
  world = new World(TEST ? 1234 : ((Date.now() ^ (Math.random() * 1e9)) | 0));
  renderer = new Renderer(canvas, makeAtlas(), { preserve: TEST });
} catch (e) {
  console.error(e);
  document.getElementById('fail').style.display = 'block';
  throw e;
}
const sound = new Sound();

let scale = Math.min(window.devicePixelRatio || 1, 2);
if (params.has('scale')) scale = parseFloat(params.get('scale'));

// ---------- 道具 ----------
const TOOLS = [
  { kind: 'sand', color: 0 }, { kind: 'sand', color: 1 }, { kind: 'sand', color: 2 },
  { kind: 'water' }, { kind: 'shell' }, { kind: 'flower' },
];
let tool = 0;
const toolsEl = document.getElementById('tools');
const btns = TOOLS.map((t, i) => {
  const b = document.createElement('div');
  b.className = 'tool' + (i === tool ? ' on' : '');
  b.innerHTML = TOOL_ICONS[i];
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    sound.unlock();
    selectTool(i);
    b.classList.add('press');
    setTimeout(() => b.classList.remove('press'), 140);
  });
  toolsEl.appendChild(b);
  return b;
});
function selectTool(i) {
  tool = i;
  btns.forEach((b, k) => b.classList.toggle('on', k === i));
  const pent = [659.25, 783.99, 880, 1046.5, 1174.7, 1318.5];
  sound.tone(pent[i], 0.12, 0.08, 'triangle');
  sound.tone(pent[i] * 1.5, 0.16, 0.05, 'sine', 0.05);
}

const hintEl = document.getElementById('hint');
hintEl.querySelector('.hand').innerHTML = HAND_SVG;

function layoutUI() {
  const h = window.innerHeight;
  const sz = Math.round(clamp((h - 40) / TOOLS.length - 22, 58, 100));
  toolsEl.style.setProperty('--sz', sz + 'px');
  toolsEl.style.setProperty('--gap', Math.round(sz * 0.14) + 'px');
}

function resize() {
  renderer.resize(window.innerWidth, window.innerHeight, scale);
  world.bendK = renderer.bendK;
  layoutUI();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));
resize();

// ---------- 入力 ----------
const pointers = new Map();
let lastInput = -1e9;      // 最後にさわった時刻（world.time）
let touched = false;

function hitAt(sx, sy) {
  const r = renderer.ray(sx, sy);
  const h = world.raycast(r.o, r.d);
  return h ? { h, r } : null;
}

// 砂は指の下（さわった時に見えていた地面）に落ちる。
// 山が育っても落ちる場所がずれないよう、さわり始めの地形でレイを当てる。
function pourAt(id, sx, sy, t, keepMin, snap) {
  const r = renderer.ray(sx, sy);
  const h = world.raycast(r.o, r.d, snap);
  if (!h) return false;
  const maxD = world.ds + 1.3;
  const gi = clamp(h.gi, 5, NX - 6), gj = clamp(h.gj, 12, maxD / C);
  const sxw = X0 + gi * C, szw = -gj * C;
  const syw = world.hGrid(gi, gj) + 1.15;
  const old = world.pours.get(id);
  const p = old || { kind: t.kind, color: t.color || 0, until: Infinity, minUntil: world.time + (keepMin || 0.35), rate: 12 };
  p.sx = sxw; p.sy = syw; p.sz = szw;
  if (!old) world.setPour(id, p);
  return true;
}

function placeAt(p, force) {
  const hr = hitAt(p.x, p.y);
  if (!hr) return;
  const { h } = hr;
  if (h.gj * C > world.ds + 1.5) return;
  const wx = X0 + h.gi * C, wd = h.gj * C;
  if (!force && p.lastPlace) {
    const dd = Math.hypot(wx - p.lastPlace[0], wd - p.lastPlace[1]);
    if (dd < 0.85) return;
  }
  p.lastPlace = [wx, wd];
  world.placeDeco(p.tool.kind, h.gi, h.gj);
}

function onDown(e) {
  e.preventDefault();
  sound.unlock();
  try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  touched = true; lastInput = world.time;
  hideHint();
  const T = TOOLS[tool];
  const p = { id: e.pointerId, x: e.clientX, y: e.clientY, tool: T, lastPlace: null, snap: null };
  pointers.set(e.pointerId, p);
  const hr = hitAt(p.x, p.y);
  if (hr) world.pokeCrab(hr.h.gi, hr.h.gj);
  if (T.kind === 'sand' || T.kind === 'water') { p.snap = Float32Array.from(world.H); pourAt(e.pointerId, p.x, p.y, T, 0.35, p.snap); }
  else placeAt(p, true);
}
function onMove(e) {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  e.preventDefault();
  p.x = e.clientX; p.y = e.clientY;
  lastInput = world.time;
  if (p.tool.kind === 'shell' || p.tool.kind === 'flower') placeAt(p, false);
}
function onUp(e) {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  pointers.delete(e.pointerId);
  world.releasePour(e.pointerId, 0.1);
  sound.unlock();
}
canvas.addEventListener('pointerdown', onDown);
canvas.addEventListener('pointermove', onMove);
canvas.addEventListener('pointerup', onUp);
canvas.addEventListener('pointercancel', onUp);
canvas.addEventListener('lostpointercapture', onUp);
// iOS のズーム・スクロール・長押しメニューを止める
for (const ev of ['touchstart', 'touchmove', 'touchend']) {
  document.addEventListener(ev, (e) => { if (ev !== 'touchend' || e.target === canvas) e.preventDefault(); if (ev === 'touchend') sound.unlock(); }, { passive: false });
}
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- ヒント（手のアニメーションと お手本） ----------
let hintUntil = 0, hintShown = false, demoCount = 0, nextDemo = 1.0, idleHintAt = 0;
function hintPos() {
  const p = renderer.project([1.2, world.hWorld(1.2, -4.6), -4.6], renderer.bendK);
  return p;
}
function showHint(sec) {
  const p = hintPos();
  hintEl.style.left = (p[0] - 34) + 'px';
  hintEl.style.top = (p[1] - 6) + 'px';
  hintEl.classList.add('show');
  hintShown = true;
  hintUntil = world.time + sec;
}
function hideHint() { hintEl.classList.remove('show'); hintShown = false; }
function updateHint() {
  const t = world.time;
  if (!touched && t >= nextDemo && demoCount < 3) {
    demoCount++;
    nextDemo = t + 11;
    showHint(4.5);
    const p = hintPos();
    const id = 'demo' + demoCount;
    pourAt(id, p[0], p[1], TOOLS[0], demoCount === 1 ? 2.2 : 1.2);
    world.releasePour(id, 0);
  }
  if (hintShown && t > hintUntil) hideHint();
  if (touched && !hintShown && t - lastInput > 50 && t > idleHintAt) {
    idleHintAt = t + 50;
    showHint(4);
  }
}

// ---------- ループ ----------
let last = performance.now(), acc = 0, running = !TEST;
let perfAcc = 0, perfN = 0;
function updatePointerPours() {
  for (const p of pointers.values()) {
    if (p.tool.kind === 'sand' || p.tool.kind === 'water') pourAt(p.id, p.x, p.y, p.tool, 0.35, p.snap);
  }
}
function handleEvents() {
  for (const e of world.events) sound.event(e, world);
  world.events.length = 0;
}
function tick(dtReal) {
  acc += dtReal;
  let steps = 0;
  updatePointerPours();
  while (acc >= STEP && steps < 3) { world.step(STEP); acc -= STEP; steps++; }
  if (steps >= 3) acc = 0;
  handleEvents();
  sound.update(world);
  // 参照生成BGM 場面切替: 大きな砂山（内側 max ≥ 0.65 で入り、< 0.50 で浜辺に戻る。0.5秒周期で判定、大波の間は入らない）
  if (touched && sound.musicReady && world.frame % 30 === 0) {
    let mx = 0;
    for (let j = 8; j <= NZ - 25; j++) for (let i = 8; i <= NX - 9; i++) {
      const v = world.H[j * NX + i] - world.B[j];
      if (v > mx) mx = v;
    }
    if (sound.sceneName !== 'mountain' && mx >= 0.65 && !world.waves.some(wv => wv.big)) sound.setScene('mountain');
    else if (sound.sceneName === 'mountain' && mx < 0.50) sound.setScene('beach');
  }
  updateHint();
  renderer.draw(world);
}
function frame(now) {
  if (!running) return;
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.1) dt = 0.1;
  if (dt <= 0) return;
  tick(dt);
  // 重い端末では解像度を少し下げる
  perfAcc += dt; perfN++;
  if (perfN >= 90) {
    const avg = perfAcc / perfN;
    if (avg > 0.026 && scale > 1.25) { scale = Math.max(1.25, scale - 0.25); resize(); }
    perfAcc = 0; perfN = 0;
  }
}
document.addEventListener('visibilitychange', () => { last = performance.now(); });
if (running) requestAnimationFrame((t) => { last = t; frame(t); });

// ---------- テスト用 ----------
window.Q = {
  world, renderer, sound, TOOLS,
  step(n) { for (let k = 0; k < n; k++) { updatePointerPours(); world.step(STEP); } handleEvents(); updateHint(); },
  render() { renderer.draw(world); },
  play() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); } },
  pause() { running = false; },
  setTool(i) { selectTool(i); },
  down(id, x, y) { onDown({ pointerId: id, clientX: x, clientY: y, preventDefault() {} }); },
  move(id, x, y) { onMove({ pointerId: id, clientX: x, clientY: y, preventDefault() {} }); },
  up(id) { onUp({ pointerId: id }); },
  project(p) { return renderer.project(p, renderer.bendK); },
};
