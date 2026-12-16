// しみる かくざとう — おうちの おやつ机で 角砂糖に 色を しみこませて あそぶ
'use strict';
(() => {
// ====================================================================
// 定数・ユーティリティ
// ====================================================================
const VW = 1200, VH = 840;           // 仮想画面（この中に主要なものを置く）
const SN = 0.55, CS = 0.835;          // カメラの見下ろし角 sin/cos（机の円は 0.55 につぶれる）
const TABLE_TOP = 150;                // 壁と机の境目
const qs = new URLSearchParams(location.search);
let SPEED = Math.min(30, Math.max(0.1, parseFloat(qs.get('speed')) || 1));
const N = 8, NV = N * N * N;          // 角砂糖の中のしみこみ格子
const CUBE = 46, HALF = CUBE / 2, IMM = 6;
const LIGHT = (() => { const v = [-0.45, -0.55, 0.72]; const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; })();
const SUGAR = [250, 248, 242];

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const rgb = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// なめらかノイズ（表引き）
const NT = new Float32Array(65536);
(() => { let s = 20261216; for (let i = 0; i < 65536; i++) { s = (Math.imul(s, 1103515245) + 12345) | 0; NT[i] = ((s >>> 8) & 0xffff) / 65535; } })();
function tn(x, y) {
  const fx0 = Math.floor(x), fy0 = Math.floor(y);
  const fx = x - fx0, fy = y - fy0;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const x0 = fx0 & 255, x1 = (fx0 + 1) & 255, y0 = (fy0 & 255) << 8, y1 = ((fy0 + 1) & 255) << 8;
  const a = NT[y0 | x0], b = NT[y0 | x1], c = NT[y1 | x0], d = NT[y1 | x1];
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

// クォータニオン [w,x,y,z]
function qmul(a, b) {
  return [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
          a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
          a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
          a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
}
function qaxis(x, y, z, ang) { const s = Math.sin(ang / 2); return [Math.cos(ang / 2), x * s, y * s, z * s]; }
function qnorm(q) { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; }
function qslerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  let bb = b;
  if (d < 0) { d = -d; bb = [-b[0], -b[1], -b[2], -b[3]]; }
  if (d > 0.9995) return qnorm([lerp(a[0], bb[0], t), lerp(a[1], bb[1], t), lerp(a[2], bb[2], t), lerp(a[3], bb[3], t)]);
  const th = Math.acos(d), s = Math.sin(th);
  const wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
  return [a[0] * wa + bb[0] * wb, a[1] * wa + bb[1] * wb, a[2] * wa + bb[2] * wb, a[3] * wa + bb[3] * wb];
}
function qFromTo(u, v) {
  const d = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  if (d < -0.99999) {
    let ax = [0, -u[2], u[1]];
    if (Math.hypot(ax[0], ax[1], ax[2]) < 1e-3) ax = [u[2], 0, -u[0]];
    const l = Math.hypot(ax[0], ax[1], ax[2]);
    return qaxis(ax[0] / l, ax[1] / l, ax[2] / l, Math.PI);
  }
  const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  return qnorm([1 + d, c[0], c[1], c[2]]);
}
function qmat(q, R) {
  const [w, x, y, z] = q;
  R = R || new Float32Array(9);
  R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y - w * z); R[2] = 2 * (x * z + w * y);
  R[3] = 2 * (x * y + w * z); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z - w * x);
  R[6] = 2 * (x * z - w * y); R[7] = 2 * (y * z + w * x); R[8] = 1 - 2 * (x * x + y * y);
  return R;
}

// 立方体の24とおりの向き
const SYM = (() => {
  const out = [], seen = new Set(), queue = [[1, 0, 0, 0]];
  const gens = [qaxis(1, 0, 0, Math.PI / 2), qaxis(0, 1, 0, Math.PI / 2), qaxis(0, 0, 1, Math.PI / 2)];
  while (queue.length) {
    const q = queue.shift(); const key = Array.from(qmat(q)).map(v => Math.round(v)).join(',');
    if (seen.has(key)) continue; seen.add(key); out.push(q);
    for (const g of gens) queue.push(qnorm(qmul(g, q)));
  }
  return out;
})();
// 角を下にした「ひし形」の持ちかた（面をこちらに向けて45度まわす）
const DIAMOND = qnorm(qmul(qaxis(0, 0, 1, 0.3), qmul(qaxis(1, 0, 0, 0.1), qaxis(0, 1, 0, Math.PI / 4))));

// ====================================================================
// キャンバス
// ====================================================================
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
let W = 0, H = 0, DPR = 1, SC = 1, OX = 0, OY = 0, K = 1, BX = 0, BY = 0;
let VX0 = 0, VX1 = VW, VY0 = 0, VY1 = VH;
let bg = null, bgx = null, tr = null, trx = null;
let simT = 0;

function baseTransform(g) { g.setTransform(K, 0, 0, K, BX, BY); }
function toV(e) { return { x: (e.clientX - OX) / SC, y: (e.clientY - OY) / SC }; }

function makeSprite(x0, y0, w, h, fn) {
  // 端の画素をメイン画面の画素格子にそろえる
  const dx = Math.floor(x0 * K + BX), dy = Math.floor(y0 * K + BY);
  const sx = (dx - BX) / K, sy = (dy - BY) / K;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil((w + (x0 - sx)) * K) + 2);
  c.height = Math.max(1, Math.ceil((h + (y0 - sy)) * K) + 2);
  const g = c.getContext('2d');
  g.setTransform(K, 0, 0, K, -sx * K, -sy * K);
  fn(g);
  return { c, x: sx, y: sy, w: c.width / K, h: c.height / K };
}
function drawSprite(g, sp) { g.drawImage(sp.c, sp.x, sp.y, sp.w, sp.h); }

// ====================================================================
// 音（最初のタップで初期化・やさしい音量）
// ====================================================================
const AU = { ctx: null, master: null, noise: null, last: {} };
function audioInit() {
  if (AU.ctx) { if (AU.ctx.state === 'suspended') AU.ctx.resume(); return; }
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return;
  try {
    const ac = new Ctor();
    const master = ac.createGain(); master.gain.value = 0.55;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -26; comp.ratio.value = 3; comp.attack.value = 0.005; comp.release.value = 0.2;
    master.connect(comp); comp.connect(ac.destination);
    const nb = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const ch = nb.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    const s = ac.createBufferSource(); s.buffer = ac.createBuffer(1, 1, 22050); s.connect(ac.destination); s.start(0);
    AU.ctx = ac; AU.master = master; AU.noise = nb;
    if (ac.state === 'suspended') ac.resume();
  } catch (err) { AU.ctx = null; }
}
function canPlay(name, gap) {
  if (!AU.ctx || AU.ctx.state !== 'running') return false;
  const t = AU.ctx.currentTime;
  if ((AU.last[name] || -9) + gap > t) return false;
  AU.last[name] = t; return true;
}
function sTone(f0, f1, dur, vol, type, delay) {
  const ac = AU.ctx; const t = ac.currentTime + (delay || 0);
  const o = ac.createOscillator(); o.type = type || 'sine';
  o.frequency.setValueAtTime(f0, t);
  if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.7);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(AU.master); o.start(t); o.stop(t + dur + 0.05);
}
function sNoise(dur, vol, ftype, freq, q, delay, attack) {
  const ac = AU.ctx; const t = ac.currentTime + (delay || 0);
  const s = ac.createBufferSource(); s.buffer = AU.noise;
  const f = ac.createBiquadFilter(); f.type = ftype; f.frequency.value = freq; f.Q.value = q;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + (attack || 0.005));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(AU.master);
  s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}
const NOTES = [1046.5, 1174.7, 1318.5, 1568.0, 1760.0, 2093.0];
const SFX = {
  pick() { if (!canPlay('pick', 0.08)) return; sNoise(0.05, 0.10, 'highpass', 2600, 0.7); sTone(1700, 1500, 0.07, 0.025); },
  dip() { if (!canPlay('dip', 0.15)) return; sTone(760, 360, 0.16, 0.13); },
  clink() { if (!canPlay('clink', 0.25)) return; sTone(2350, 2330, 0.45, 0.035); sTone(3720, 3700, 0.3, 0.015); },
  land() { if (!canPlay('land', 0.12)) return; sNoise(0.07, 0.09, 'bandpass', 1700, 1.1); },
  crumble() {
    if (!canPlay('crumble', 0.5)) return;
    for (let i = 0; i < 7; i++) sNoise(0.09 + Math.random() * 0.08, 0.035 + Math.random() * 0.03, 'bandpass', 2600 + Math.random() * 1800, 0.9, i * 0.06 + Math.random() * 0.03);
  },
  bloop() { if (!canPlay('bloop', 0.3)) return; sTone(330, 150, 0.32, 0.15); },
  chime() { if (!canPlay('chime', 0.8)) return; const f = pick(NOTES); sTone(f, f, 1.6, 0.035); sTone(f * 2.76, f * 2.76, 0.6, 0.008); },
  drip() { if (!canPlay('drip', 0.18)) return; sTone(1500, 900, 0.07, 0.03); },
  stir() { if (!canPlay('stir', 0.2)) return; sTone(620, 420, 0.18, 0.08); },
};

// ====================================================================
// Lyria 4 生成音源（追加レイヤー。既存の合成音は変更しない）
// ====================================================================
const BGM = (() => {
  const LOOP_START = 15.20, LOOP_END = 71.30, XFADE = 1.2;
  const bufs = {};
  let nodes = null, wantStart = false, started = false;
  let startCtxT = 0, lastInputCtxT = 0, cur = null, timer = null;
  let nucCount = 0, soakCount = 0, lastSoakT = -99, lastPondT = -99, duckGen = 0;
  const layers = [];
  let sceneStartCtxT = 0;
  const NPT = 33;
  const cosCurve = new Float32Array(NPT), sinCurve = new Float32Array(NPT);
  for (let i = 0; i < NPT; i++) { const p = (i / (NPT - 1)) * Math.PI / 2; cosCurve[i] = Math.cos(p); sinCurve[i] = Math.sin(p); }

  function ensure() {
    if (nodes || !AU.ctx) return nodes;
    const ac = AU.ctx;
    const bgmBus = ac.createGain(); bgmBus.gain.value = 0.20; bgmBus.connect(AU.master);
    const duck = ac.createGain(); duck.gain.value = 1.0; duck.connect(bgmBus);
    const sceneBus = ac.createGain(); sceneBus.gain.value = 0.16; sceneBus.connect(AU.master);
    const sfxBus = ac.createGain(); sfxBus.gain.value = 0.90; sfxBus.connect(AU.master);
    nodes = { bgmBus, duck, sceneBus, sfxBus };
    const load = (name, url) => {
      fetch(url).then((r) => r.arrayBuffer()).then((ab) => ac.decodeAudioData(ab))
        .then((b) => { bufs[name] = b; if (name === 'bgm' && wantStart) startLoop(); }).catch(() => {});
    };
    load('bgm', 'audio/d04_bgm.mp3'); load('scene', 'audio/d04_scene.mp3');
    load('sfx1', 'audio/d04_sfx1.mp3'); load('sfx2', 'audio/d04_sfx2.mp3');
    return nodes;
  }
  function playSegment(offset, when) {
    const ac = AU.ctx;
    const s = ac.createBufferSource(); s.buffer = bufs.bgm;
    const g = ac.createGain(); g.gain.value = 0.0001;
    s.connect(g); g.connect(nodes.duck);
    s.start(when, offset, (LOOP_END - offset) + 0.1);
    return { src: s, gain: g, endCtxT: when + (LOOP_END - offset) };
  }
  function startLoop() {
    if (started || !bufs.bgm || !nodes) return;
    started = true;
    const t = AU.ctx.currentTime;
    startCtxT = t; lastInputCtxT = t;
    cur = playSegment(0, t);
    cur.gain.gain.setValueAtTime(0.0001, t);
    cur.gain.gain.exponentialRampToValueAtTime(1.0, t + XFADE);
    if (!timer) timer = setInterval(tick, 200);
  }
  function tick() {
    if (!started || !cur || !AU.ctx) return;
    const t = AU.ctx.currentTime;
    if (t - lastInputCtxT > 45 || t - startCtxT > 1800) { stopAll(); return; }
    if (cur.endCtxT - t <= XFADE + 0.1) {
      const x = cur.endCtxT - XFADE;
      const nxt = playSegment(LOOP_START, x);
      nxt.gain.gain.setValueCurveAtTime(sinCurve, x, XFADE);
      cur.gain.gain.cancelScheduledValues(x);
      cur.gain.gain.setValueCurveAtTime(cosCurve, x, XFADE);
      try { cur.src.stop(cur.endCtxT + 0.2); } catch (e) { /* noop */ }
      cur = nxt;
    }
  }
  function stopAll() {
    if (!nodes || !AU.ctx) return;
    const t = AU.ctx.currentTime;
    for (const bus of [nodes.bgmBus, nodes.sceneBus]) {
      bus.gain.cancelScheduledValues(t);
      bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), t);
      bus.gain.linearRampToValueAtTime(0.0001, t + 6);
    }
    const oldCur = cur, oldLayers = layers.slice();
    cur = null; layers.length = 0; started = false; wantStart = false;
    nucCount = 0; soakCount = 0; sceneStartCtxT = 0;
    if (timer) { clearInterval(timer); timer = null; }
    setTimeout(() => {
      if (oldCur) try { oldCur.src.stop(); } catch (e) { /* noop */ }
      for (const L of oldLayers) try { L.src.stop(); } catch (e) { /* noop */ }
      if (nodes) { nodes.bgmBus.gain.value = 0.20; nodes.sceneBus.gain.value = 0.16; }
    }, 6500);
  }
  function duckTo(level, attack, hold, release) {
    if (!nodes || !AU.ctx) return;
    const g = nodes.duck.gain, t = AU.ctx.currentTime, gen = ++duckGen;
    g.cancelScheduledValues(t);
    g.setValueAtTime(Math.max(0.0001, g.value), t);
    g.exponentialRampToValueAtTime(Math.max(0.0001, level), t + attack);
    if (hold != null) setTimeout(() => {
      if (gen !== duckGen || !nodes) return;
      const t2 = AU.ctx.currentTime;
      g.cancelScheduledValues(t2);
      g.setValueAtTime(Math.max(0.0001, g.value), t2);
      g.exponentialRampToValueAtTime(1.0, t2 + (release || 1.0));
    }, (attack + hold) * 1000);
  }
  function startLayer(gainVal) {
    if (!bufs.scene || !nodes) return;
    const ac = AU.ctx;
    const s = ac.createBufferSource(); s.buffer = bufs.scene; s.loop = true;
    const g = ac.createGain(); g.gain.value = gainVal;
    s.connect(g); g.connect(nodes.sceneBus);
    if (!layers.length) { sceneStartCtxT = ac.currentTime; s.start(0, 0); }
    else s.start(0, (ac.currentTime - sceneStartCtxT) % bufs.scene.duration);
    layers.push({ src: s, gain: g });
  }
  return {
    start() {
      ensure();
      wantStart = true;
      if (bufs.bgm && nodes) startLoop();
      else if (started && !timer) timer = setInterval(tick, 200);
    },
    noteInput() { if (AU.ctx) lastInputCtxT = AU.ctx.currentTime; },
    setHidden(h) {
      if (!AU.ctx) return;
      if (h) { if (AU.ctx.state === 'running') AU.ctx.suspend(); }
      else if (AU.ctx.state === 'suspended') AU.ctx.resume();
    },
    onSoak(c) {
      if (!nodes || !bufs.sfx2 || !AU.ctx) return;
      const t = AU.ctx.currentTime;
      if (c.soundCooled) return;
      if (t - lastSoakT < 6) return;
      c.soundCooled = true; lastSoakT = t; soakCount++;
      const play = (buf, off, dur) => {
        const s = AU.ctx.createBufferSource(); s.buffer = buf;
        s.connect(nodes.sfxBus); s.start(t, off, dur);
      };
      if (soakCount === 1) play(bufs.sfx2, 0, 1.90);
      else if (soakCount === 2) play(bufs.sfx2, 0, 4.57);
      else { play(bufs.sfx2, 0, 4.57); if (bufs.sfx1) play(bufs.sfx1, 0, 3.60); }
      duckTo(0.55, 0.25, 2.8, 1.4);
    },
    pondSplash() {
      if (!nodes || !bufs.sfx2 || !AU.ctx) return;
      const t = AU.ctx.currentTime;
      if (t - lastPondT < 2.5) return;
      lastPondT = t;
      const s = AU.ctx.createBufferSource(); s.buffer = bufs.sfx2;
      const g = AU.ctx.createGain(); g.gain.value = 0.8;
      s.connect(g); g.connect(nodes.sfxBus);
      s.start(t, 1.97, 2.60);
      duckTo(0.60, 0.15, 1.6, 1.0);
    },
    nucleate() {
      if (!nodes) return;
      nucCount++;
      if (nucCount === 3) startLayer(0.30);
      else if (nucCount === 5) startLayer(0.55);
      else if (nucCount === 8) startLayer(1.00);
    },
  };
})();

// ====================================================================
// 世界の配置
// ====================================================================
const DRINKS = [
  { name: 'milk', kind: 'glass', x: 212, y: 372, rimR: 50, baseR: 43, H: 150, level: 116,
    stain: [0.96, 0.55, 0.68], surf: [247, 184, 200], surfEdge: [236, 156, 178], col: [245, 176, 194], colEdge: [218, 128, 158], colA: 0.97,
    land: [232, 468], opaque: true },
  { name: 'tea', kind: 'cup', x: 470, y: 345, rimR: 68, baseR: 34, H: 60, level: 48,
    stain: [0.80, 0.47, 0.17], surf: [198, 116, 42], surfEdge: [120, 58, 16], land: [528, 548], opaque: false },
  { name: 'soda', kind: 'glass', x: 742, y: 338, rimR: 47, baseR: 39, H: 188, level: 150,
    stain: [0.38, 0.80, 0.30], surf: [126, 214, 96], surfEdge: [66, 166, 56], col: [112, 208, 84], colEdge: [48, 146, 46], colA: 0.82,
    land: [690, 548], opaque: false, bubbles: true },
  { name: 'grape', kind: 'glass', x: 990, y: 378, rimR: 52, baseR: 46, H: 108, level: 84,
    stain: [0.56, 0.27, 0.64], surf: [128, 54, 128], surfEdge: [76, 24, 82], col: [122, 46, 122], colEdge: [68, 18, 72], colA: 0.93,
    land: [985, 478], opaque: false },
];
function radiusAt(d, z) {
  const t = clamp(z / d.H, 0, 1);
  return d.kind === 'cup' ? d.baseR + (d.rimR - d.baseR) * Math.pow(t, 0.45) : d.baseR + (d.rimR - d.baseR) * t;
}
DRINKS.forEach((d, i) => {
  d.i = i;
  d.rimY = d.y - d.H * CS;
  d.surfY = d.y - d.level * CS;
  d.rs = radiusAt(d, d.level) - (d.kind === 'cup' ? 2 : 3);
  d.streaks = []; d.ripples = []; d.omega = 0.26; d.boost = 0; d.perch = null;
  d.acc = { n: 0, r: 0, g: 0, b: 0 };
  d.blockR = d.kind === 'cup' ? 106 : d.rimR * 1.12;
  d.surfCol = d.surf;
  d.bub = [];
  d.ice = [];
  d.lastTint = 0;
  d.chroma = Math.max(...d.stain) - Math.min(...d.stain);
});
const MILK = DRINKS[0], TEA = DRINKS[1], SODA = DRINKS[2], GRAPE = DRINKS[3];

const POND = { cx: 600, cy: 556, rx: 292, ry: 124, orx: 306, ory: 132, ocy: 560, lift: 4 };
const PLATE = { x: 118, y: 704, rx: 86, ry: 47, topZ: 66 };
const PYR = 42; // お皿の角砂糖の大きさ

function inPond(x, Y, s) { s = s || 1; const u = (x - POND.cx) / (POND.rx * s), v = (Y - POND.cy) / (POND.ry * s); return u * u + v * v < 1; }
function inEll(x, Y, cx, cy, rx, ry) { const u = (x - cx) / rx, v = (Y - cy) / ry; return u * u + v * v < 1; }
function inMouth(d, x, Y) { return inEll(x, Y, d.x, d.y, d.rimR * 0.98, d.rimR * 0.98 * SN); }
function inBlock(d, x, Y) { return inEll(x, Y, d.x, d.y, d.blockR, d.blockR * SN); }
function inPlate(x, Y) { return inEll(x, Y, PLATE.x, PLATE.y, PLATE.rx, PLATE.ry); }

// ====================================================================
// 机の高さマップ（くずれた砂糖の山）
// ====================================================================
const CELL = 5, LAYER = 3.2;
const GX0 = -320, GW = 370, GY0 = TABLE_TOP / SN, GH = Math.ceil(((VH + 260) / SN - TABLE_TOP / SN) / CELL);
const HM = new Uint16Array(GW * GH);
const CT = new Uint8Array(GW * GH); // 0:机 1:池 2:立入禁止
function cellIdx(x, Y) {
  const i = Math.floor((x - GX0) / CELL), j = Math.floor((Y / SN - GY0) / CELL);
  if (i < 0 || j < 0 || i >= GW || j >= GH) return -1;
  return j * GW + i;
}
function cellX(c) { return GX0 + ((c % GW) + 0.5) * CELL; }
function cellY(c) { return (GY0 + (((c / GW) | 0) + 0.5) * CELL) * SN; }
(() => {
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const c = j * GW + i, x = cellX(c), Y = cellY(c);
    let t = 0;
    if (Y < TABLE_TOP + 10) t = 2;
    else if (inEll(x, Y, POND.cx, POND.ocy, POND.orx, POND.ory)) t = 1;
    else if (inPlate(x, Y)) t = 2;
    else for (const d of DRINKS) if (inBlock(d, x, Y)) t = 2;
    CT[c] = t;
  }
})();

// 痕跡（画面サイズが変わっても描きなおせるよう記録）
const TR = { grains: [], stains: [] };

// ====================================================================
// 角砂糖
// ====================================================================
const LX = new Float32Array(NV), LY = new Float32Array(NV), LZ = new Float32Array(NV);
for (let i = 0; i < NV; i++) {
  const x = i % N, y = ((i / N) | 0) % N, z = (i / (N * N)) | 0;
  LX[i] = ((x + 0.5) / N * 2 - 1); LY[i] = ((y + 0.5) / N * 2 - 1); LZ[i] = ((z + 0.5) / N * 2 - 1);
}
const PAIRS = [0, 1, 2].map(ax => {
  const st = ax === 0 ? 1 : ax === 1 ? N : N * N; const arr = [];
  for (let i = 0; i < NV; i++) {
    const a = ax === 0 ? i % N : ax === 1 ? ((i / N) | 0) % N : (i / (N * N)) | 0;
    if (a < N - 1) arr.push(i);
  }
  return { st, idx: Int16Array.from(arr) };
});
const FACEV = [];
for (let f = 0; f < 6; f++) {
  const k = f >> 1, s = f & 1 ? 1 : -1, u = (k + 1) % 3, v = (k + 2) % 3;
  const arr = new Int16Array(N * N);
  for (let pv = 0; pv < N; pv++) for (let pu = 0; pu < N; pu++) {
    const co = [0, 0, 0]; co[k] = s > 0 ? N - 1 : 0; co[u] = pu; co[v] = pv;
    arr[pv * N + pu] = co[0] + co[1] * N + co[2] * N * N;
  }
  FACEV.push(arr);
}
const CORNERV = [];
for (let vt = 0; vt < 8; vt++) {
  const xs = vt & 1 ? [N - 2, N - 1] : [0, 1], ys = vt & 2 ? [N - 2, N - 1] : [0, 1], zs = vt & 4 ? [N - 2, N - 1] : [0, 1];
  const arr = [];
  for (const x of xs) for (const y of ys) for (const z of zs) arr.push(x + y * N + z * N * N);
  CORNERV.push(arr);
}

const cubes = [];
let cubeSerial = 0;
class Cube {
  constructor(X, Y, Z, q) {
    this.id = ++cubeSerial;
    this.X = X; this.Y = Y; this.Z = Z;
    this.q = q || [1, 0, 0, 0]; this.qt = null; this.R = qmat(this.q);
    // w: ぬれぐあい / cr,cg,cb: しみた色（濃度） / cc: 色のあざやかさ
    this.w = new Float32Array(NV); this.cr = new Float32Array(NV).fill(1); this.cg = new Float32Array(NV).fill(1); this.cb = new Float32Array(NV).fill(1); this.cc = new Float32Array(NV);
    this.src = [];
    this.state = 'rest'; this.size = CUBE; this.W = 0; this.vz = 0; this.vx = 0; this.vy = 0;
    this.atlas = document.createElement('canvas'); this.atlas.width = N + 2; this.atlas.height = 6 * (N + 2);
    this.actx = this.atlas.getContext('2d'); this.img = this.actx.createImageData(N + 2, 6 * (N + 2));
    this.dirty = true; this.soft = 0; this.dipD = null; this.drink = null; this.pointer = null;
    this.born = simT; this.slumpAt = 0; this.lastDrip = 0; this.frame = (Math.random() * 4) | 0;
    this.tipSY = 0; this.tipX = 0; this.lastStreak = 0; this.bounced = false; this.alpha = 1;
    this.soundCooled = false;
    this.updateAtlas();
  }
  setQ(q) { this.q = q; qmat(q, this.R); }
  // しみた色（まざっても にごりすぎないよう あざやかさを保つ）
  stainOf(i, out) {
    let r = this.cr[i], g = this.cg[i], b = this.cb[i];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), ch = mx - mn, want = this.cc[i];
    if (ch > 0.015 && ch < want) {
      const l = (r + g + b) / 3, k = Math.min(want / ch, 3);
      r = l + (r - l) * k; g = l + (g - l) * k; b = l + (b - l) * k;
      const over = Math.max(r, g, b) - 1, under = -Math.min(r, g, b);
      if (over > 0) { r -= over; g -= over; b -= over; }
      if (under > 0) { r += under; g += under; b += under; }
      r = clamp(r, 0, 1); g = clamp(g, 0, 1); b = clamp(b, 0, 1);
    }
    out[0] = r; out[1] = g; out[2] = b;
    return out;
  }
  voxColor(i, out) {
    const w = this.w[i];
    if (w < 0.004) { out[0] = SUGAR[0]; out[1] = SUGAR[1]; out[2] = SUGAR[2]; return out; }
    this.stainOf(i, out);
    const a = sstep(0.03, 0.45, w) * 0.94;
    const dk = 1 - 0.09 * a;
    out[0] = (SUGAR[0] * (1 - a) + out[0] * 255 * a) * dk;
    out[1] = (SUGAR[1] * (1 - a) + out[1] * 255 * a) * dk;
    out[2] = (SUGAR[2] * (1 - a) + out[2] * 255 * a) * dk;
    return out;
  }
  updateAtlas() {
    const d = this.img.data, RW = N + 2, col = [0, 0, 0];
    for (let f = 0; f < 6; f++) {
      const fv = FACEV[f], oy = f * RW;
      for (let pv = 0; pv < N; pv++) for (let pu = 0; pu < N; pu++) {
        this.voxColor(fv[pv * N + pu], col);
        const o = ((oy + pv + 1) * RW + pu + 1) * 4;
        d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255;
      }
      // ふちを複製（なめらか補間のにじみ止め）
      for (let pv = 0; pv < N + 2; pv++) {
        const sv = clamp(pv, 1, N);
        for (const pu of [0, N + 1]) {
          const su = clamp(pu, 1, N);
          const o = ((oy + pv) * RW + pu) * 4, s = ((oy + sv) * RW + su) * 4;
          d[o] = d[s]; d[o + 1] = d[s + 1]; d[o + 2] = d[s + 2]; d[o + 3] = 255;
        }
      }
      for (let pu = 1; pu <= N; pu++) {
        for (const pv of [0, N + 1]) {
          const sv = clamp(pv, 1, N);
          const o = ((oy + pv) * RW + pu) * 4, s = ((oy + sv) * RW + pu) * 4;
          d[o] = d[s]; d[o + 1] = d[s + 1]; d[o + 2] = d[s + 2]; d[o + 3] = 255;
        }
      }
    }
    this.actx.putImageData(this.img, 0, 0);
    this.dirty = false;
  }
  computeW() { let s = 0; const w = this.w; for (let i = 0; i < NV; i++) s += w[i]; this.W = s / NV; return this.W; }
  vertexWet(vt) { let s = 0; for (const i of CORNERV[vt]) s += this.w[i]; return s / 8; }
  lowestVertex() {
    const R = this.R; let best = 0, bz = 1e9;
    for (let vt = 0; vt < 8; vt++) {
      const sx = vt & 1 ? 1 : -1, sy = vt & 2 ? 1 : -1, sz = vt & 4 ? 1 : -1;
      const z = R[6] * sx + R[7] * sy + R[8] * sz;
      if (z < bz) { bz = z; best = vt; }
    }
    return best;
  }
  vertexOffset(vt) {
    const R = this.R, h = this.size / 2;
    const sx = vt & 1 ? 1 : -1, sy = vt & 2 ? 1 : -1, sz = vt & 4 ? 1 : -1;
    return [(R[0] * sx + R[1] * sy + R[2] * sz) * h, (R[3] * sx + R[4] * sy + R[5] * sz) * h, (R[6] * sx + R[7] * sy + R[8] * sz) * h];
  }
  // いちばん乾いている角（下のふち）が 液にふれる向きをえらぶ
  chooseDipQ() {
    let best = this.q, bs = 1e9; const R = new Float32Array(9);
    for (const G of SYM) {
      const q = qnorm(qmul(DIAMOND, G)); qmat(q, R);
      let minz = 1e9;
      for (let i = 0; i < NV; i++) { const z = R[6] * LX[i] + R[7] * LY[i] + R[8] * LZ[i]; if (z < minz) minz = z; }
      let sw = 0, n = 0; const lim = minz + 3 / N;
      for (let i = 0; i < NV; i++) { const z = R[6] * LX[i] + R[7] * LY[i] + R[8] * LZ[i]; if (z < lim) { sw += this.w[i]; n++; } }
      const d = Math.abs(q[0] * this.q[0] + q[1] * this.q[1] + q[2] * this.q[2] + q[3] * this.q[3]);
      const ang = 2 * Math.acos(Math.min(1, d));
      const sc = (sw / n) * 10 + ang * 0.12;
      if (sc < bs) { bs = sc; best = q; }
    }
    return best;
  }
  flatQ() {
    const R = this.R; let k = 0, bz = 0;
    for (let a = 0; a < 3; a++) if (Math.abs(R[6 + a]) > Math.abs(bz)) { bz = R[6 + a]; k = a; }
    const s = bz > 0 ? 1 : -1;
    return qnorm(qmul(qFromTo([R[k] * s, R[3 + k] * s, R[6 + k] * s], [0, 0, 1]), this.q));
  }
  restZ() { const R = this.R; return (Math.abs(R[6]) + Math.abs(R[7]) + Math.abs(R[8])) * this.size / 2; }
}

// 毛細管しみこみ（1サブステップ）
// 液は よくぬれた ところからだけ 進む（くっきりした しみこみの前線）。
// 色は はじめて ぬれたときに 砂糖に しみつき、あとから来た液では 少ししか 変わらない。
function soakRecv(c, i, j, F, wi) {
  const k = wi < 0.25 ? F / (wi + F) : 0.12 * F / (wi + F);
  c.cr[i] += (c.cr[j] - c.cr[i]) * k; c.cg[i] += (c.cg[j] - c.cg[i]) * k; c.cb[i] += (c.cb[j] - c.cb[i]) * k; c.cc[i] += (c.cc[j] - c.cc[i]) * k;
}
function soakStep(c, grav) {
  const w = c.w, cr = c.cr, cg = c.cg, cb = c.cb, cc = c.cc, R = c.R;
  const KK = 0.3, TH = 0.15, KD = 0.0012;
  for (const s of c.src) {
    const i = s.i, col = s.c;
    if (w[i] < 0.25) { cr[i] = col[0]; cg[i] = col[1]; cb[i] = col[2]; cc[i] = s.ch; }
    w[i] = 1;
    cr[i] += (col[0] - cr[i]) * 0.25; cg[i] += (col[1] - cg[i]) * 0.25; cb[i] += (col[2] - cb[i]) * 0.25; cc[i] += (s.ch - cc[i]) * 0.25;
  }
  for (let ax = 0; ax < 3; ax++) {
    const P = PAIRS[ax], st = P.st, idx = P.idx, gz = R[6 + ax] * grav;
    for (let n = 0; n < idx.length; n++) {
      const i = idx[n], j = i + st;
      const wi = w[i], wj = w[j];
      if (wi < 1e-5 && wj < 1e-5) continue;
      const m = (wi + wj) * 0.5;
      const e = m > TH ? (m - TH) / (1 - TH) : 0;
      let F = KK * e * e * (wj - wi) + gz * e * e;
      if (F > 0) {
        if (F > wj * 0.3) F = wj * 0.3;
        if (wi + F > 1) F = 1 - wi > 0 ? 1 - wi : 0;
        if (F > 0) { soakRecv(c, i, j, F, wi); w[i] += F; w[j] -= F; }
      } else if (F < 0) {
        F = -F;
        if (F > wi * 0.3) F = wi * 0.3;
        if (wj + F > 1) F = 1 - wj > 0 ? 1 - wj : 0;
        if (F > 0) { soakRecv(c, j, i, F, wj); w[j] += F; w[i] -= F; }
      }
      // となりどうし 少しだけ まざる → グラデーション
      if (w[i] > 0.2 && w[j] > 0.2) {
        let d = (cr[j] - cr[i]) * KD; cr[i] += d; cr[j] -= d;
        d = (cg[j] - cg[i]) * KD; cg[i] += d; cg[j] -= d;
        d = (cb[j] - cb[i]) * KD; cb[i] += d; cb[j] -= d;
        d = (cc[j] - cc[i]) * KD; cc[i] += d; cc[j] -= d;
      }
    }
  }
}
function findSources(c, d) {
  const prevLen = c.src.length;
  c.src.length = 0;
  if (!d) return;
  const R = c.R, h = c.size / 2, lim = d.level;
  const cand = [];
  for (let i = 0; i < NV; i++) {
    const z = c.Z + (R[6] * LX[i] + R[7] * LY[i] + R[8] * LZ[i]) * h;
    if (z < lim) cand.push([z, i]);
  }
  cand.sort((a, b) => a[0] - b[0]);
  for (let k = 0; k < Math.min(6, cand.length); k++) c.src.push({ i: cand[k][1], c: d.stain, ch: d.chroma });
  if (prevLen === 0 && c.src.length > 0) BGM.onSoak(c);
}
function voxWorld(c, i) {
  const R = c.R, h = c.size / 2;
  const sxy = 1 + 0.06 * c.soft, sz = 1 - 0.1 * c.soft;
  const lx = LX[i] * h, ly = LY[i] * h, lz = LZ[i] * h;
  return [c.X + (R[0] * lx + R[1] * ly + R[2] * lz) * sxy, c.Y + (R[3] * lx + R[4] * ly + R[5] * lz) * sxy * SN, c.Z + (R[6] * lx + R[7] * ly + R[8] * lz) * sz];
}

// ====================================================================
// 粒（くずれた色砂糖）・しずく
// ====================================================================
const grains = [];
const drops = [];
const heaps = [];
function spawnGrain(x, Y, z, vx, vy, vz, col, stain, wet) {
  grains.push({ x, Y, z, vx, vy, vz, col, cs: rgb(col), stain, wet, st: 0, t: 0, life: 0, tx: 0, tY: 0, tz: 0, sx: 0, sY: 0, sz: 0, cell: -1, dur: 0 });
}
function crumbleCube(c, where) {
  const col = [0, 0, 0];
  const R = c.R; let sr = 0, sg = 0, sb = 0, sw = 0;
  for (let i = 0; i < NV; i++) {
    const p = voxWorld(c, i);
    c.voxColor(i, col);
    const w = c.w[i];
    const st = w > 0.004 ? c.stainOf(i, [0, 0, 0]) : [1, 1, 1];
    // 中心から外へ少し広がる
    const ox = p[0] - c.X, oy = (p[1] - c.Y) / SN;
    const sp = where === 'pond' ? 2.6 : 1.0;
    spawnGrain(p[0], p[1], Math.max(0.5, p[2]), ox * rand(0.6, 1.6) * sp + rand(-12, 12) + c.vx * 0.3,
      oy * rand(0.6, 1.6) * sp + rand(-12, 12) + c.vy * 0.3, rand(-20, 60), [col[0], col[1], col[2]], st, w);
    sr += col[0] * w; sg += col[1] * w; sb += col[2] * w; sw += w;
  }
  if (where === 'pond') {
    const avgSt = [0, 0, 0]; let tw = 0;
    const tmp = [0, 0, 0];
    for (let i = 0; i < NV; i += 2) { const w = c.w[i]; if (w > 0.02) { c.stainOf(i, tmp); avgSt[0] += tmp[0] * w; avgSt[1] += tmp[1] * w; avgSt[2] += tmp[2] * w; tw += w; } }
    const col = tw > 5 ? avgSt.map(v => v / tw) : null;
    seeds.push({ x: c.X, y: c.Y, r: 85, n: 3 + Math.round(c.W * 4), t: 1.2, col });
  }
  if (where === 'table' && sw > 15) {
    const avg = [sr / sw, sg / sw, sb / sw];
    addStain({ type: 'halo', x: c.X + 6, y: c.Y + 4, r: 44 + c.W * 26, c: avg, a: 0.10 + c.W * 0.12 });
    addStain({ type: 'halo', x: c.X + 10, y: c.Y + 6, r: 40, c: [120, 90, 60], a: 0.16 });
    heaps.push({ x: c.X, Y: c.Y, col: avg, t0: simT, n: 0 });
  }
  SFX.crumble();
  if (where === 'pond') BGM.pondSplash();
  c.state = 'gone';
  const k = cubes.indexOf(c); if (k >= 0) cubes.splice(k, 1);
  if (c.drink && c.drink.perch === c) c.drink.perch = null;
}

// ====================================================================
// 池（浅いシロップ）
// ====================================================================
const PW = 80, PH = 36;
const P = {
  bx: POND.cx - POND.rx, by: POND.cy - POND.ry - POND.lift, bw: POND.rx * 2, bh: POND.ry * 2,
  a: new Float32Array(PW * PH), r: new Float32Array(PW * PH), g: new Float32Array(PW * PH), b: new Float32Array(PW * PH), s: new Float32Array(PW * PH),
  a2: new Float32Array(PW * PH), r2: new Float32Array(PW * PH), g2: new Float32Array(PW * PH), b2: new Float32Array(PW * PH), s2: new Float32Array(PW * PH),
  mask: new Uint8Array(PW * PH), near: new Int32Array(PW * PH),
  cv: null, cx2: null, img: null, sugarIn: 0, frame: 0,
};
(() => {
  for (let j = 0; j < PH; j++) for (let i = 0; i < PW; i++) {
    const u = (i + 0.5) / PW * 2 - 1, v = (j + 0.5) / PH * 2 - 1;
    P.mask[j * PW + i] = u * u + v * v < 1 ? 1 : 0;
  }
  for (let j = 0; j < PH; j++) for (let i = 0; i < PW; i++) {
    const idx = j * PW + i;
    if (P.mask[idx]) { P.near[idx] = idx; continue; }
    const u = (i + 0.5) / PW * 2 - 1, v = (j + 0.5) / PH * 2 - 1, l = Math.hypot(u, v) || 1;
    let ii = Math.round(((u / l) * 0.97 + 1) / 2 * PW - 0.5), jj = Math.round(((v / l) * 0.97 + 1) / 2 * PH - 0.5);
    ii = clamp(ii, 0, PW - 1); jj = clamp(jj, 0, PH - 1);
    let n = jj * PW + ii;
    if (!P.mask[n]) { // 近くの内側を探す
      let best = -1, bd = 1e9;
      for (let k = 0; k < PW * PH; k++) if (P.mask[k]) { const di = (k % PW) - i, dj = ((k / PW) | 0) - j; const dd = di * di + dj * dj * 4; if (dd < bd) { bd = dd; best = k; } }
      n = best;
    }
    P.near[idx] = n;
  }
  for (let k = 0; k < PW * PH; k++) if (P.mask[k]) P.s[k] = 0.02;
  P.cv = document.createElement('canvas'); P.cv.width = PW; P.cv.height = PH;
  P.cx2 = P.cv.getContext('2d'); P.img = P.cx2.createImageData(PW, PH);
})();
function pondCell(x, Y) {
  const i = Math.floor((x - P.bx) / P.bw * PW), j = Math.floor((Y - (POND.cy - POND.ry)) / P.bh * PH);
  return [i, j];
}
function addPond(x, Y, col, amt, sugar) {
  const fi = (x - P.bx) / P.bw * PW - 0.5, fj = (Y - (POND.cy - POND.ry)) / P.bh * PH - 0.5;
  const i0 = Math.round(fi), j0 = Math.round(fj);
  let tw = 0; const ws = [];
  for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
    const i = i0 + di, j = j0 + dj;
    if (i < 0 || j < 0 || i >= PW || j >= PH || !P.mask[j * PW + i]) continue;
    const dx = i - fi, dy = (j - fj) * 2;
    const wgt = Math.exp(-(dx * dx + dy * dy) / 2.2);
    ws.push([j * PW + i, wgt]); tw += wgt;
  }
  if (tw <= 0) return;
  for (const [k, wgt] of ws) {
    const f = wgt / tw;
    if (amt > 0) { P.a[k] += amt * f; P.r[k] += amt * f * col[0]; P.g[k] += amt * f * col[1]; P.b[k] += amt * f * col[2]; }
    P.s[k] += sugar * f;
  }
  P.sugarIn += sugar;
}
function samplePond(x, Y) {
  const fi = clamp((x - P.bx) / P.bw * PW - 0.5, 0, PW - 1), fj = clamp((Y - (POND.cy - POND.ry)) / P.bh * PH - 0.5, 0, PH - 1);
  const k = P.near[Math.round(fj) * PW + Math.round(fi)];
  const a = P.a[k];
  return { a, s: P.s[k], k, c: a > 1e-4 ? [P.r[k] / a, P.g[k] / a, P.b[k] / a] : [1, 1, 1] };
}
function pondUpdate(dt) {
  const t = simT, A = P.a, Rr = P.r, G = P.g, B = P.b, S = P.s;
  const A2 = P.a2, R2 = P.r2, G2 = P.g2, B2 = P.b2, S2 = P.s2;
  const OM = 0.08;
  for (let j = 0; j < PH; j++) for (let i = 0; i < PW; i++) {
    const idx = j * PW + i;
    if (!P.mask[idx]) { A2[idx] = R2[idx] = G2[idx] = B2[idx] = S2[idx] = 0; continue; }
    const u = (i + 0.5) / PW * 2 - 1, v = (j + 0.5) / PH * 2 - 1;
    const r = Math.sqrt(u * u + v * v);
    const fall = clamp((1 - r) * 5, 0, 1);
    let vu = -v * OM, vv = u * OM;
    vu += 0.04 * Math.sin(t * 0.21 + v * 4.1 + 1.3 * Math.sin(u * 3.2 + t * 0.13));
    vv += 0.04 * Math.cos(t * 0.17 + u * 3.7 + 1.1 * Math.sin(v * 2.9 - t * 0.11));
    vu *= fall; vv *= fall;
    let si = i - vu * dt * PW / 2, sj = j - vv * dt * PH / 2;
    si = clamp(si, 0, PW - 1.001); sj = clamp(sj, 0, PH - 1.001);
    const i0 = si | 0, j0 = sj | 0, fx = si - i0, fy = sj - j0;
    const k00 = j0 * PW + i0, k10 = k00 + 1, k01 = k00 + PW, k11 = k01 + 1;
    const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
    A2[idx] = A[k00] * w00 + A[k10] * w10 + A[k01] * w01 + A[k11] * w11;
    R2[idx] = Rr[k00] * w00 + Rr[k10] * w10 + Rr[k01] * w01 + Rr[k11] * w11;
    G2[idx] = G[k00] * w00 + G[k10] * w10 + G[k01] * w01 + G[k11] * w11;
    B2[idx] = B[k00] * w00 + B[k10] * w10 + B[k01] * w01 + B[k11] * w11;
    S2[idx] = S[k00] * w00 + S[k10] * w10 + S[k01] * w01 + S[k11] * w11;
  }
  // 入れ替え
  P.a = A2; P.a2 = A; P.r = R2; P.r2 = Rr; P.g = G2; P.g2 = G; P.b = B2; P.b2 = B; P.s = S2; P.s2 = S;
  // ゆっくり拡散・うすまる
  P.frame++;
  const dec = Math.exp(-dt / 160);
  if (P.frame % 4 === 0) {
    const a = P.a, r = P.r, g = P.g, b = P.b, s = P.s;
    for (let j = 1; j < PH - 1; j++) for (let i = 1; i < PW - 1; i++) {
      const k = j * PW + i; if (!P.mask[k]) continue;
      const nb = [k - 1, k + 1, k - PW, k + PW];
      let ca = 0, cr = 0, cg = 0, cb = 0, cs = 0, n = 0;
      for (const q of nb) if (P.mask[q]) { ca += a[q]; cr += r[q]; cg += g[q]; cb += b[q]; cs += s[q]; n++; }
      if (!n) continue;
      const f = 0.06;
      a[k] += (ca / n - a[k]) * f; r[k] += (cr / n - r[k]) * f; g[k] += (cg / n - g[k]) * f; b[k] += (cb / n - b[k]) * f; s[k] += (cs / n - s[k]) * f;
    }
  }
  const a = P.a, r = P.r, g = P.g, b = P.b, s = P.s;
  const sdec = Math.exp(-dt / 400);
  for (let k = 0; k < PW * PH; k++) {
    if (!P.mask[k]) continue;
    a[k] *= dec; r[k] *= dec; g[k] *= dec; b[k] *= dec;
    s[k] = 0.02 + (s[k] - 0.02) * sdec;
  }
}
function pondRender() {
  const d = P.img.data;
  for (let k = 0; k < PW * PH; k++) {
    const q = P.near[k];
    const a = P.a[q];
    const dA = 1 - Math.exp(-a * 2.2);
    let r = 255, g = 222, b = 160;
    if (a > 1e-4) {
      const ia = 1 / a;
      r = r * (1 - dA) + P.r[q] * ia * 235 * dA;
      g = g * (1 - dA) + P.g[q] * ia * 235 * dA;
      b = b * (1 - dA) + P.b[q] * ia * 235 * dA;
    }
    const o = k * 4;
    d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = (0.42 + 0.5 * dA) * 255;
  }
  P.cx2.putImageData(P.img, 0, 0);
}

// ====================================================================
// 氷砂糖の結晶
// ====================================================================
const crystals = [];      // 池
const tcrystals = [];     // 机の砂糖山
const MAXC = 80, MAXTC = 40;
function makeCrystal(x, y, smax, col, small) {
  const n = 4 + ((Math.random() * 3) | 0);
  const rot = rand(0, Math.PI * 2), st = rand(1.0, 1.45), sa = rand(0, Math.PI);
  const p = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2 + rand(-0.25, 0.25) / n * 3;
    let px = Math.cos(a) * rand(0.85, 1.1), py = Math.sin(a) * rand(0.85, 1.1);
    // 一方向にのばす
    const ca = Math.cos(sa), sa2 = Math.sin(sa);
    const pu = px * ca + py * sa2, pv = -px * sa2 + py * ca;
    px = pu * st * ca - pv * sa2; py = pu * st * sa2 + pv * ca;
    p.push(px, py);
  }
  // 凸包の順（角度順）に並べ直し
  const pts = []; for (let i = 0; i < n; i++) pts.push([p[2 * i], p[2 * i + 1]]);
  pts.sort((A, B) => Math.atan2(A[1], A[0]) - Math.atan2(B[1], B[0]));
  const pp = []; pts.forEach(q => pp.push(q[0], q[1]));
  const nrm = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ex = pp[2 * j] - pp[2 * i], ey = pp[2 * j + 1] - pp[2 * i + 1];
    let nx = ey, ny = -ex; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    const mx = (pp[2 * i] + pp[2 * j]) / 2, my = (pp[2 * i + 1] + pp[2 * j + 1]) / 2;
    if (nx * mx + ny * my < 0) { nx = -nx; ny = -ny; }
    nrm.push(nx, ny);
  }
  const cr = {
    x, y, s: small ? 0.6 : 1.2, smax, n, p: pp, nrm, h: small ? rand(0.8, 1.25) : rand(0.75, 1.35), tp: rand(0.72, 0.9),
    lx: rand(-0.3, 0.3), ly: rand(-0.25, 0.15), core: col.slice(), rim: col.slice(), styles: null, sprite: null, done: false,
    born: simT, small: !!small, colT: 0,
  };
  makeCrystalStyles(cr);
  return cr;
}
function crystalTint(c) {
  // 透きとおった色に（白っぽく明るく）
  return [lerp(255, c[0], 0.9), lerp(255, c[1], 0.9), lerp(255, c[2], 0.9)];
}
function makeCrystalStyles(cr) {
  const rim = cr.rim, core = cr.core, n = cr.n, side = [];
  for (let i = 0; i < n; i++) {
    const nx = cr.nrm[2 * i], ny = cr.nrm[2 * i + 1];
    const lit = clamp(0.55 - nx * 0.45 - ny * 0.18, 0, 1);
    const sh = 0.72 + 0.32 * lit;
    side.push(rgba([rim[0] * sh, rim[1] * sh, rim[2] * sh], 0.5));
  }
  cr.styles = {
    side,
    top: rgba([Math.min(255, rim[0] * 1.06 + 12), Math.min(255, rim[1] * 1.06 + 12), Math.min(255, rim[2] * 1.06 + 12)], 0.42),
    core: rgba([core[0] * 0.92, core[1] * 0.92, core[2] * 0.92], 0.62),
    coreTop: rgba([Math.min(255, core[0] + 10), Math.min(255, core[1] + 10), Math.min(255, core[2] + 10)], 0.55),
  };
}
const CBX = new Float32Array(8), CBY = new Float32Array(8), CTX = new Float32Array(8), CTY = new Float32Array(8);
function crystalPrism(cr, s, scale) {
  const n = cr.n, p = cr.p, sc = s * scale;
  for (let i = 0; i < n; i++) {
    CBX[i] = cr.x + p[2 * i] * sc; CBY[i] = cr.y + p[2 * i + 1] * sc * SN;
    CTX[i] = cr.x + (p[2 * i] * cr.tp + cr.lx) * sc; CTY[i] = cr.y + (p[2 * i + 1] * cr.tp + cr.ly) * sc * SN - cr.h * sc * CS;
  }
}
function drawCrystal(g, cr, s) {
  const n = cr.n, st = cr.styles;
  // 外側の面
  crystalPrism(cr, s, 1);
  for (let i = 0; i < n; i++) {
    if (cr.nrm[2 * i + 1] < -0.08) continue;
    const j = (i + 1) % n;
    g.fillStyle = st.side[i];
    g.beginPath(); g.moveTo(CBX[i], CBY[i]); g.lineTo(CBX[j], CBY[j]); g.lineTo(CTX[j], CTY[j]); g.lineTo(CTX[i], CTY[i]); g.closePath(); g.fill();
  }
  const tx = Array.from(CTX.subarray(0, n)), ty = Array.from(CTY.subarray(0, n));
  const vis = [];
  for (let i = 0; i < n; i++) if (cr.nrm[2 * i + 1] >= -0.08) vis.push(i);
  // 芯（はじめの色）
  crystalPrism(cr, s, 0.55);
  g.fillStyle = st.core;
  for (const i of vis) {
    const j = (i + 1) % n;
    g.beginPath(); g.moveTo(CBX[i], CBY[i]); g.lineTo(CBX[j], CBY[j]); g.lineTo(CTX[j], CTY[j]); g.lineTo(CTX[i], CTY[i]); g.closePath(); g.fill();
  }
  g.fillStyle = st.coreTop;
  g.beginPath(); for (let i = 0; i < n; i++) i ? g.lineTo(CTX[i], CTY[i]) : g.moveTo(CTX[i], CTY[i]); g.closePath(); g.fill();
  // 上の面
  g.fillStyle = st.top;
  g.beginPath(); for (let i = 0; i < n; i++) i ? g.lineTo(tx[i], ty[i]) : g.moveTo(tx[i], ty[i]); g.closePath(); g.fill();
  // ふちの光
  crystalPrism(cr, s, 1);
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = Math.max(0.6, Math.min(1.3, s * 0.06));
  g.beginPath(); for (let i = 0; i < n; i++) i ? g.lineTo(tx[i], ty[i]) : g.moveTo(tx[i], ty[i]); g.closePath(); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.38)'; g.lineWidth = Math.max(0.5, Math.min(1.0, s * 0.05));
  g.beginPath();
  for (const i of vis) { g.moveTo(CBX[i], CBY[i]); g.lineTo(CTX[i], CTY[i]); const j = (i + 1) % n; g.moveTo(CBX[j], CBY[j]); g.lineTo(CTX[j], CTY[j]); }
  g.stroke();
  // 左上のきらり
  let li = 0, lv = 1e9; for (let i = 0; i < n; i++) { const v = tx[i] + ty[i] * 0.6; if (v < lv) { lv = v; li = i; } }
  const lj = (li + 1) % n;
  g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = Math.max(0.8, Math.min(1.8, s * 0.08));
  g.beginPath(); g.moveTo(tx[li], ty[li]); g.lineTo(lerp(tx[li], tx[lj], 0.6), lerp(ty[li], ty[lj], 0.6)); g.stroke();
}
function crystalBBox(cr, s) {
  const r = s * 1.6 + 4;
  return [cr.x - r - Math.abs(cr.lx) * s, cr.y - cr.h * s * CS - r * SN - 6, 2 * r + Math.abs(cr.lx) * s * 2, cr.h * s * CS + 2 * r * SN + 10];
}
function bakeCrystal(cr) {
  const bb = crystalBBox(cr, cr.s);
  cr.sprite = makeSprite(bb[0], bb[1], bb[2], bb[3], g => drawCrystal(g, cr, cr.s));
}
function insertSorted(arr, cr) {
  let i = arr.length; while (i > 0 && arr[i - 1].y > cr.y) i--; arr.splice(i, 0, cr);
}
let lastNuc = 0, firstCrystalT = -1;
const seeds = [];
function nucleate(force, at) {
  if (crystals.length >= MAXC) return;
  for (let tries = 0; tries < (at ? 10 : 4); tries++) {
    let x, y;
    if (at) {
      const a = rand(0, Math.PI * 2), r = Math.sqrt(Math.random()) * at.r;
      x = at.x + Math.cos(a) * r; y = at.y + Math.sin(a) * r * SN;
    } else if (crystals.length && Math.random() < 0.45) {
      const o = pick(crystals); const a = rand(0, Math.PI * 2), dd = rand(14, 30) + o.smax * 0.5;
      x = o.x + Math.cos(a) * dd; y = o.y + Math.sin(a) * dd * SN;
    } else {
      // 砂糖のこいところを えらぶ
      let bs = -1;
      for (let k = 0; k < 8; k++) {
        const a = rand(0, Math.PI * 2), r = Math.sqrt(Math.random()) * 0.8;
        const xx = POND.cx + Math.cos(a) * r * POND.rx, yy = POND.cy + Math.sin(a) * r * POND.ry;
        const sv = samplePond(xx, yy).s;
        if (sv > bs) { bs = sv; x = xx; y = yy; }
      }
    }
    if (!inPond(x, y, 0.8)) continue;
    const sp = samplePond(x, y);
    const thr = 0.075;
    if (!force && sp.s < thr) continue;
    let ok = true;
    const md = at ? 22 : 18;
    for (const o of crystals) { const dx = o.x - x, dy = (o.y - y) / SN; if (dx * dx + dy * dy < md * md) { ok = false; break; } }
    if (!ok) continue;
    if (!force && Math.random() > (sp.s - thr) * 8) continue;
    const col = crystalTint(mix3([1, 1, 1], at && at.col ? at.col : sp.c, crystalColorAmt(sp.a, at)).map(v => v * 255));
    const fill = 1 - 0.5 * crystals.length / MAXC;
    const smax = (at ? (at.small ? rand(10, 19) : rand(17, 31)) : clamp(13 + sp.s * 55 + rand(-3, 6), 12, 34)) * fill;
    const cr = makeCrystal(x, y, smax, col, false);
    insertSorted(crystals, cr);
    if (firstCrystalT < 0) firstCrystalT = simT;
    SFX.chime();
    if (!force) BGM.nucleate();
    return true;
  }
  return false;
}
function crystalColorAmt(a, at) { return at && at.col ? 0.85 : (a > 0.02 ? Math.min(0.95, 0.3 + (1 - Math.exp(-a * 2.2)) * 0.9) : 0); }
function crystalsUpdate(dt) {
  for (let i = seeds.length - 1; i >= 0; i--) {
    const sd = seeds[i];
    sd.t -= dt;
    if (sd.t <= 0) { sd.t = rand(0.35, 0.6); nucleate(true, sd); if (--sd.n <= 0) seeds.splice(i, 1); }
  }
  // 核ができる
  if (simT - lastNuc > 0.22) { lastNuc = simT; nucleate(false); }
  for (const cr of crystals) {
    const sp = samplePond(cr.x, cr.y);
    // あたらしい砂糖がきたら また そだつ
    if (cr.done && sp.s > 0.12 && cr.smax < 46) { cr.smax = Math.min(46, cr.smax + 8); cr.done = false; cr.sprite = null; }
    if (cr.done) continue;
    const rate = 0.5 + 34 * Math.max(0, sp.s - 0.035);
    const ds = Math.min(rate * dt, cr.smax - cr.s);
    cr.s += ds;
    if (sp.k >= 0) P.s[sp.k] = Math.max(0.0, P.s[sp.k] - ds * 0.0022);
    // 外側の色はいまの池の色
    cr.colT += dt;
    if (cr.colT > 0.6) {
      cr.colT = 0;
      const target = crystalTint(mix3([1, 1, 1], sp.c, crystalColorAmt(sp.a)).map(v => v * 255));
      cr.rim = mix3(cr.rim, target, 0.25);
      if (sp.k >= 0 && sp.a > 0.02) { const take = Math.min(P.a[sp.k] * 0.04, 0.02); const f = 1 - take / P.a[sp.k]; P.a[sp.k] *= f; P.r[sp.k] *= f; P.g[sp.k] *= f; P.b[sp.k] *= f; }
      makeCrystalStyles(cr);
    }
    if (cr.s >= cr.smax - 0.01) { cr.done = true; bakeCrystal(cr); }
  }
  // 机の砂糖山にも 小さな結晶
  if (heaps.length && tcrystals.length < MAXTC && Math.random() < dt * 0.35) {
    const h = pick(heaps);
    if (simT - h.t0 > 12 && h.n < 4) {
      // 山のてっぺん付近
      let best = -1, bh = 0;
      for (let k = 0; k < 12; k++) {
        const c = cellIdx(h.x + rand(-26, 26), h.Y + rand(-14, 14));
        if (c >= 0 && CT[c] === 0 && HM[c] > bh) { bh = HM[c]; best = c; }
      }
      if (best >= 0 && bh >= 2) {
        const col = crystalTint(h.col.map(v => lerp(v, 255, 0.15)));
        const cr = makeCrystal(cellX(best), cellY(best) - bh * LAYER * CS, rand(4.5, 8.5), col, true);
        cr.cell = best;
        insertSorted(tcrystals, cr); h.n++;
      }
    }
  }
  for (const cr of tcrystals) {
    if (cr.done) continue;
    cr.s = Math.min(cr.smax, cr.s + dt * 0.35);
    if (cr.s >= cr.smax - 0.01) { cr.done = true; bakeCrystal(cr); }
  }
}

// ====================================================================
// 飲みものの うず・波紋・泡
// ====================================================================
function addStreak(d, col, a, r0, th, w) {
  if (d.streaks.length > 22) d.streaks.shift();
  const r1 = clamp(r0 + rand(-0.25, 0.25), 0.12, 0.92);
  d.streaks.push({ r0: clamp(r0, 0.1, 0.92), r1, rt: rand(0.2, 0.85), th, span: rand(0.3, 0.7), w: w || rand(1.2, 3.2), cs: rgb(col), a, af: rand(0.07, 0.13) });
}
function streakColor(d, col) {
  // 溶けた砂糖は 少し明るい すじ に見える
  const base = d.surf;
  return mix3(mix3(base, [255, 250, 240], d.opaque ? 0.35 : 0.42), col, 0.45);
}
function addRipple(list, x, y, max, a) {
  if (list.length > 8) list.shift();
  list.push({ x, y, r: 2, max: max || 30, a: a || 0.5, t: 0 });
}
function drinkAt(x, Yscreen) {
  for (const d of DRINKS) if (inMouth(d, x, Yscreen)) return d;
  return null;
}
function absorbIntoDrink(d, col, x, Y, big) {
  const a = d.acc;
  a.n++; a.r += col[0]; a.g += col[1]; a.b += col[2];
  if (a.n >= (big ? 1 : 14)) {
    const c = [a.r / a.n, a.g / a.n, a.b / a.n];
    const dx = (x - d.x) / d.rs, dy = (Y - d.y) / (d.rs * SN);
    addStreak(d, streakColor(d, c), 0.42, Math.hypot(dx, dy), Math.atan2(dy, dx));
    a.n = 0; a.r = a.g = a.b = 0;
    d.boost = Math.min(1.2, d.boost + 0.12);
  }
  if (Math.random() < 0.25) addRipple(d.ripples, x, Y - d.level * CS, 16, 0.35);
}
function drinksUpdate(dt) {
  for (const d of DRINKS) {
    d.boost *= Math.exp(-dt / 6);
    const om = d.omega + d.boost;
    for (const st of d.streaks) {
      const rm = (st.r0 + st.r1) * 0.5;
      st.th += dt * om * (0.55 + 0.9 * (1 - rm));
      st.span = Math.min(2.8, st.span + dt * 0.03 * (1 - rm));
      st.r0 += (st.rt - st.r0) * dt * 0.02; st.r1 += (st.rt - st.r1) * dt * 0.015;
      if (Math.abs(st.rt - st.r0) < 0.03) st.rt = rand(0.15, 0.88);
      st.a = st.af + (st.a - st.af) * Math.exp(-dt / 28);
    }
    for (const r of d.ripples) { r.t += dt; r.r += dt * 34; }
    d.ripples = d.ripples.filter(r => r.r < r.max);
    if (d.bubbles) {
      while (d.bub.length < 14) d.bub.push({ u: rand(-0.78, 0.78), z: rand(10, d.level), v: rand(18, 40), s: rand(0.8, 2.1), ph: rand(0, 6) });
      for (const b of d.bub) {
        b.z += b.v * dt; b.ph += dt * 3;
        if (b.z > d.level - 2) { if (Math.random() < 0.3) addRipple(d.ripples, d.x + b.u * d.rs * 0.8, d.surfY + rand(-3, 6), 7, 0.25); b.z = rand(9, 20); b.u = rand(-0.78, 0.78); }
      }
    }
  }
}

// ====================================================================
// 痕跡（机に焼きつける）
// ====================================================================
function addStain(s) { TR.stains.push(s); if (bg) drawStain(bgx, s); }
function drawStain(g, s) {
  baseTransform(g);
  if (s.type === 'halo') {
    g.save(); g.translate(s.x, s.y); g.scale(1, SN);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, s.r);
    gr.addColorStop(0, rgba(s.c, s.a)); gr.addColorStop(0.7, rgba(s.c, s.a * 0.55)); gr.addColorStop(0.9, rgba(s.c.map(v => v * 0.8), s.a * 0.5)); gr.addColorStop(1, rgba(s.c, 0));
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, s.r, 0, Math.PI * 2); g.fill(); g.restore();
  } else {
    // しずくのしみ（ふちが濃い）
    g.fillStyle = rgba(s.c, s.a * 0.55);
    g.beginPath(); g.ellipse(s.x, s.y, s.r, s.r * SN, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = rgba(s.c.map(v => v * 0.82), s.a * 0.8); g.lineWidth = 0.8;
    g.stroke();
  }
}
function bakeGrain(gr, x, y, shade, h) {
  const c = gr.col;
  const lift = 0.9 + Math.min(h, 8) * 0.018;
  const k = shade * lift;
  const rec = [x, y, Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k), Math.random() < 0.18 ? 1 : 0, gr.cell, c[0], c[1], c[2], gr.stain, gr.wet];
  TR.grains.push(rec);
  if (tr) drawGrainRec(trx, rec);
}
function drawGrainRec(g, r) {
  const x = r[0], y = r[1];
  g.fillStyle = `rgb(${r[2] * 0.8 | 0},${r[3] * 0.8 | 0},${r[4] * 0.8 | 0})`;
  g.fillRect(x - 2.1, y - 0.4, 4.2, 2.4);
  g.fillStyle = `rgb(${r[2] | 0},${r[3] | 0},${r[4] | 0})`;
  g.fillRect(x - 2.1, y - 2.4, 4.2, 2.3);
  g.fillStyle = r[5] ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.35)';
  g.fillRect(x - 1.6, y - 2.4, r[5] ? 1.4 : 2.0, 0.9);
}
// ====================================================================
// 背景（壁・窓・木の机・影）
// ====================================================================
const PLANK = 205;
function plankTone(p) { return (NT[(p * 97 + 13) & 65535] - 0.5) * 0.07; }
function sunAt(vx, vy) {
  const t = (vy - TABLE_TOP) / (VH - TABLE_TOP);
  const xl = lerp(140, 430, t), xr = lerp(640, 1180, t);
  let s = sstep(xl - 70, xl + 50, vx) * (1 - sstep(xr - 50, xr + 80, vx)) * sstep(TABLE_TOP - 5, TABLE_TOP + 50, vy);
  const xm = lerp(392, 810, t);
  s *= 1 - 0.32 * Math.exp(-((vx - xm) * (vx - xm)) / (2 * 15 * 15));
  s *= 1 - 0.28 * Math.exp(-((vy - 455) * (vy - 455)) / (2 * 11 * 11));
  return s;
}
function buildBackground() {
  const bw = canvas.width, bh = canvas.height;
  const cv = document.createElement('canvas'); cv.width = bw; cv.height = bh;
  const g = cv.getContext('2d');
  // 画素での質感（CSS 1倍の解像度で作って拡大）
  const lw = Math.max(1, Math.round(W)), lh = Math.max(1, Math.round(H));
  const lc = document.createElement('canvas'); lc.width = lw; lc.height = lh;
  const lg = lc.getContext('2d');
  const id = lg.createImageData(lw, lh), d = id.data;
  const inv = 1 / SC;
  for (let py = 0; py < lh; py++) {
    const vy = (py + 0.5 - OY) * inv;
    let o = py * lw * 4;
    if (vy < TABLE_TOP) {
      const tdown = clamp((vy - (TABLE_TOP - 60)) / 60, 0, 1);
      for (let px = 0; px < lw; px++, o += 4) {
        const vx = (px + 0.5 - OX) * inv;
        const n = (tn(vx * 0.06, vy * 0.06) - 0.5) * 0.02 + (tn(vx * 0.45 + 50, vy * 0.45) - 0.5) * 0.012;
        const wl = Math.exp(-((vx - 270) * (vx - 270)) / (2 * 420 * 420)) * 0.05;
        const f = 0.985 + n + wl - tdown * 0.05;
        d[o] = 246 * f; d[o + 1] = 238 * f; d[o + 2] = 226 * f; d[o + 3] = 255;
      }
    } else {
      const wy = (vy - TABLE_TOP) / SN;
      const plank = Math.floor((wy + 40) / PLANK); const lp = (wy + 40) - plank * PLANK;
      const po = plank * 37.31, tone = plankTone(plank);
      const seamD = lp * SN * SC; // 画素での距離
      const seam = seamD < 1.2 ? 0.72 + 0.28 * (seamD / 1.2) : (seamD < 2.4 ? 1.03 : 1);
      const ao = 1 - 0.2 * Math.exp(-(vy - TABLE_TOP) / 14) - 0.06 * Math.exp(-(vy - TABLE_TOP) / 70);
      for (let px = 0; px < lw; px++, o += 4) {
        const vx = (px + 0.5 - OX) * inv;
        const warp = tn(vx * 0.0032 + po, wy * 0.01 + po) * 2.6 + tn(vx * 0.009 + po * 1.7, wy * 0.03 + 3) * 0.35;
        const ring = wy * 0.045 + warp + po;
        const f = ring - Math.floor(ring);
        const li = 0.35 + 0.65 * tn(vx * 0.004 + po * 2.3, ring * 0.7);
        const line = Math.pow(1 - Math.abs(2 * f - 1), 10) * li + Math.pow(1 - Math.abs(2 * f - 1), 3) * 0.25;
        const fiber = (tn(vx * 0.035 + po * 3, wy * 0.75) - 0.5) + (tn(vx * 0.11 + po, wy * 1.7) - 0.5) * 0.5;
        const figure = tn(vx * 0.0025 + po * 5, wy * 0.006) - 0.5;
        const sun = sunAt(vx, vy);
        const vig = 1 - 0.07 * Math.pow(Math.abs((vx - 600) / 700), 2.2) - 0.05 * clamp((vy - 650) / 300, 0, 1);
        const k = (1 + tone + figure * 0.06) * (1 - line * 0.1 + fiber * 0.05) * seam * ao * vig * (0.95 + 0.13 * sun);
        d[o] = clamp(234 * k + sun * 5, 0, 255); d[o + 1] = clamp(202 * k + sun * 2, 0, 255); d[o + 2] = clamp(160 * k - sun * 2, 0, 255); d[o + 3] = 255;
      }
    }
  }
  lg.putImageData(id, 0, 0);
  g.imageSmoothingEnabled = true;
  g.drawImage(lc, 0, 0, bw, bh);
  baseTransform(g);
  drawWall(g);
  drawStaticShadows(g);
  drawSaucer(g, TEA);
  drawPlate(g);
  drawPondDish(g);
  bg = cv; bgx = g;
  // 痕跡を描きなおす
  for (const s of TR.stains) drawStain(g, s);
  tr = document.createElement('canvas'); tr.width = bw; tr.height = bh;
  trx = tr.getContext('2d');
  baseTransform(trx);
  for (const r of TR.grains) drawGrainRec(trx, r);
}
function softEll(g, x, y, rx, ry, col, a, mid) {
  g.save(); g.translate(x, y); g.scale(1, ry / rx);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  gr.addColorStop(0, rgba(col, a)); gr.addColorStop(mid || 0.55, rgba(col, a * 0.6)); gr.addColorStop(1, rgba(col, 0));
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, Math.PI * 2); g.fill(); g.restore();
}
function drawWall(g) {
  const top = Math.min(VY0, -10) - 10;
  // 窓
  const x0 = 70, x1 = 480, y1 = 118;
  g.fillStyle = '#f9f6f0'; g.fillRect(x0 - 16, top, x1 - x0 + 32, y1 - top + 14);
  const sky = g.createLinearGradient(0, top, 0, y1);
  sky.addColorStop(0, '#c6def0'); sky.addColorStop(0.6, '#dcebf3'); sky.addColorStop(1, '#eef3ea');
  g.fillStyle = sky; g.fillRect(x0, top, x1 - x0, y1 - top);
  g.save(); g.beginPath(); g.rect(x0, top, x1 - x0, y1 - top); g.clip();
  // 外のみどり（ぼかし）
  const blobs = [[110, 105, 70, [150, 196, 120]], [190, 120, 60, [126, 182, 104]], [300, 112, 80, [160, 204, 132]], [420, 100, 70, [138, 190, 116]], [460, 60, 50, [170, 210, 150]], [60, 50, 60, [176, 214, 156]]];
  for (const b of blobs) softEll(g, b[0], b[1], b[2], b[2] * 0.8, b[3], 0.55, 0.5);
  softEll(g, 300, 20, 200, 90, [255, 255, 250], 0.5, 0.4);
  g.restore();
  // 窓わく
  g.fillStyle = '#f6f2eb';
  g.fillRect((x0 + x1) / 2 - 5, top, 10, y1 - top);
  g.fillRect(x0, 34, x1 - x0, 8);
  g.strokeStyle = 'rgba(150,135,115,0.25)'; g.lineWidth = 1;
  g.strokeRect(x0, top, x1 - x0, y1 - top);
  // 窓台
  g.fillStyle = '#fcfaf6'; g.fillRect(x0 - 28, y1 + 6, x1 - x0 + 56, 9);
  g.fillStyle = 'rgba(120,100,80,0.14)'; g.fillRect(x0 - 28, y1 + 15, x1 - x0 + 56, 4);
  // レースのカーテン
  for (let i = 0; i < 7; i++) {
    const cx = 36 + i * 13;
    const gr = g.createLinearGradient(cx - 8, 0, cx + 8, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(cx - 8, top, 16, TABLE_TOP - top - 6);
  }
  // 壁と机のさかい
  g.fillStyle = 'rgba(110,85,60,0.18)'; g.fillRect(VX0 - 10, TABLE_TOP - 3, VX1 - VX0 + 20, 3);
  g.fillStyle = 'rgba(255,250,240,0.6)'; g.fillRect(VX0 - 10, TABLE_TOP, VX1 - VX0 + 20, 1.2);
}
const SHX = -LIGHT[0] / LIGHT[2], SHY = -LIGHT[1] / LIGHT[2] * SN; // 高さ1あたりの影のずれ（画面）
function softShadow(g, blur, color, build) {
  g.save();
  g.shadowColor = color; g.shadowBlur = blur * K;
  g.shadowOffsetX = 20000 * K; g.shadowOffsetY = 0;
  g.translate(-20000, 0);
  g.fillStyle = '#000';
  g.beginPath(); build(g); g.fill();
  g.restore();
}
function shadowOfSolid(g, x, y, H, rAt, steps) {
  for (let i = 0; i <= steps; i++) {
    const z = H * i / steps, r = rAt(z);
    g.moveTo(x + z * SHX + r, y + z * SHY);
    g.ellipse(x + z * SHX, y + z * SHY, r, r * SN, 0, 0, Math.PI * 2);
  }
}
function drawStaticShadows(g) {
  for (const d of DRINKS) {
    if (d.kind === 'cup') {
      softShadow(g, 10, 'rgba(90,62,34,0.24)', gg => shadowOfSolid(gg, d.x, d.y + 4, 4, () => 104, 2));
      softShadow(g, 6, 'rgba(90,62,34,0.18)', gg => shadowOfSolid(gg, d.x, d.y + 4, d.H, z => radiusAt(d, z), 10));
    } else {
      softShadow(g, 8, 'rgba(90,62,34,0.2)', gg => shadowOfSolid(gg, d.x, d.y, d.H, z => radiusAt(d, z), 14));
      // 液をとおった 色の光
      const zc = d.level * 0.55;
      softEll(g, d.x + zc * SHX + 6, d.y + zc * SHY + 2, d.baseR * 0.95, d.baseR * 0.95 * SN, d.col, 0.5, 0.45);
      softEll(g, d.x + zc * SHX * 0.8 + 4, d.y + zc * SHY * 0.8 + 2, d.baseR * 0.35, d.baseR * 0.3 * SN, [255, 255, 235], 0.35, 0.4);
      softShadow(g, 2.5, 'rgba(80,55,30,0.3)', gg => gg.ellipse(d.x + 1, d.y + 1, d.baseR, d.baseR * SN, 0, 0, Math.PI * 2));
    }
  }
  // 池の影
  softShadow(g, 9, 'rgba(96,66,34,0.16)', gg => shadowOfSolid(gg, POND.cx, POND.ocy, 12, () => POND.orx, 3));
  // お皿と角砂糖の影
  softShadow(g, 6, 'rgba(96,66,34,0.22)', gg => shadowOfSolid(gg, PLATE.x, PLATE.y, 5, () => PLATE.rx, 2));
  softShadow(g, 8, 'rgba(96,66,34,0.2)', gg => shadowOfSolid(gg, PLATE.x, PLATE.y, 84, z => z < 42 ? 44 : 24, 8));
}
function drawSaucer(g, d) {
  const x = d.x, y = d.y + 4, R = 104;
  g.fillStyle = 'rgba(120,100,80,0.25)';
  g.beginPath(); g.ellipse(x + 2, y + 5, R, R * SN, 0, 0, Math.PI * 2); g.fill();
  const gr = g.createLinearGradient(x - R, 0, x + R, 0);
  gr.addColorStop(0, '#fdfcf9'); gr.addColorStop(0.5, '#f6f3ee'); gr.addColorStop(1, '#dcd8d1');
  g.fillStyle = gr;
  g.beginPath(); g.ellipse(x, y, R, R * SN, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(200,165,90,0.85)'; g.lineWidth = 1.2;
  g.beginPath(); g.ellipse(x, y - 1, R - 3, (R - 3) * SN, 0, 0, Math.PI * 2); g.stroke();
  const gi = g.createRadialGradient(x - 10, y - 6, 4, x, y, 60);
  gi.addColorStop(0, '#f8f6f2'); gi.addColorStop(1, '#e6e1d9');
  g.fillStyle = gi;
  g.beginPath(); g.ellipse(x, y + 1, 60, 60 * SN, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(150,130,110,0.22)'; g.lineWidth = 1;
  g.beginPath(); g.ellipse(x, y + 1, 60, 60 * SN, 0, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 1.6;
  g.beginPath(); g.ellipse(x, y, R - 1, (R - 1) * SN, 0, Math.PI * 1.05, Math.PI * 1.7); g.stroke();
}
function drawPlate(g) {
  const { x, y, rx, ry } = PLATE;
  g.fillStyle = 'rgba(120,100,80,0.22)';
  g.beginPath(); g.ellipse(x + 2, y + 5, rx, ry, 0, 0, Math.PI * 2); g.fill();
  const gr = g.createLinearGradient(x - rx, 0, x + rx, 0);
  gr.addColorStop(0, '#fdfcfa'); gr.addColorStop(0.55, '#f5f2ed'); gr.addColorStop(1, '#d9d4cc');
  g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
  const gi = g.createRadialGradient(x - 12, y - 8, 4, x, y, rx * 0.7);
  gi.addColorStop(0, '#faf8f5'); gi.addColorStop(1, '#e8e3db');
  g.fillStyle = gi; g.beginPath(); g.ellipse(x, y + 2, rx * 0.68, ry * 0.68, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(140,120,100,0.2)'; g.lineWidth = 1; g.stroke();
  g.strokeStyle = 'rgba(110,150,205,0.7)'; g.lineWidth = 1.4;
  g.beginPath(); g.ellipse(x, y - 1, rx - 5, ry - 3, 0, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 1.6;
  g.beginPath(); g.ellipse(x, y, rx - 1, ry - 0.5, 0, Math.PI * 1.05, Math.PI * 1.65); g.stroke();
  // 角砂糖のピラミッド（下の4つ）
  const q0 = qaxis(0, 0, 1, 0.22);
  const list = [[-21.5, -21.5], [21.5, -21.5], [-21.5, 21.5], [21.5, 21.5]];
  for (const [ox, oy] of list) {
    const q = qmul(qaxis(0, 0, 1, rand(-0.08, 0.08)), q0);
    const c = { X: x + ox * 0.97, Y: y + oy * SN - 2, Z: PYR / 2 + 3, R: qmat(q), size: PYR, soft: 0 };
    drawCubeShadowSmall(g, c);
  }
  list.sort((a, b) => a[1] - b[1]);
  for (const [ox, oy] of list) {
    const q = qmul(qaxis(0, 0, 1, rand(-0.06, 0.06)), q0);
    drawCube(g, { X: x + ox * 0.97, Y: y + oy * SN - 2, Z: PYR / 2 + 3, R: qmat(q), size: PYR, soft: 0 }, dryAtlas, 1);
  }
  baseTransform(g);
}
function drawCubeShadowSmall(g, c) {
  softEll(g, c.X + 6, c.Y + 4, c.size * 0.75, c.size * 0.75 * SN, [90, 70, 50], 0.18, 0.6);
}
function drawPondDish(g) {
  const { cx, ocy, orx, ory, cy, rx, ry } = POND;
  // 前側のガラスの壁
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.beginPath(); g.ellipse(cx, ocy + 9, orx, ory, 0, 0, Math.PI); g.ellipse(cx, ocy, orx, ory, 0, Math.PI, 0, true); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.65)'; g.lineWidth = 1.4;
  g.beginPath(); g.ellipse(cx, ocy + 9, orx, ory, 0, 0.15, Math.PI - 0.15); g.stroke();
  // 底のガラス
  g.fillStyle = 'rgba(240,248,246,0.16)';
  g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.fill();
  // 光が集まったところ
  softEll(g, cx + 70, cy + 40, 170, 60, [255, 236, 170], 0.32, 0.4);
  softEll(g, cx + 120, cy + 52, 70, 22, [255, 250, 225], 0.3, 0.4);
  // ふち（ガラスの厚み）
  g.fillStyle = 'rgba(255,255,255,0.3)';
  g.beginPath(); g.ellipse(cx, ocy, orx, ory, 0, 0, Math.PI * 2); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2, true); g.fill('evenodd');
  g.strokeStyle = 'rgba(120,135,130,0.2)'; g.lineWidth = 5;
  g.beginPath(); g.ellipse(cx, cy + 2, rx - 3, ry - 2, 0, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1.3;
  g.beginPath(); g.ellipse(cx, ocy, orx, ory, 0, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1;
  g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 2.4;
  g.beginPath(); g.ellipse(cx, ocy, orx - 6, ory - 4, 0, Math.PI * 1.12, Math.PI * 1.42); g.stroke();
  g.beginPath(); g.ellipse(cx, ocy, orx - 6, ory - 4, 0, Math.PI * 1.75, Math.PI * 1.83); g.stroke();
}

// ====================================================================
// 飲みもの・池の 絵（あらかじめ描いておく）
// ====================================================================
let grainTex = null, dryAtlas = null, shadowTex = null, glintTex = null, pondHi = null;
function buildTextures() {
  grainTex = document.createElement('canvas'); grainTex.width = 64; grainTex.height = 64;
  const g = grainTex.getContext('2d');
  for (let i = 0; i < 520; i++) {
    const x = Math.random() * 64, y = Math.random() * 64, r = rand(0.5, 1.6);
    const t = Math.random();
    g.fillStyle = t < 0.55 ? `rgba(255,255,255,${rand(0.35, 0.9)})` : t < 0.9 ? `rgba(190,190,205,${rand(0.15, 0.4)})` : `rgba(120,110,120,${rand(0.08, 0.2)})`;
    g.fillRect(x, y, r * 1.4, r);
  }
  dryAtlas = document.createElement('canvas'); dryAtlas.width = N + 2; dryAtlas.height = 6 * (N + 2);
  const dg = dryAtlas.getContext('2d'); dg.fillStyle = rgb(SUGAR); dg.fillRect(0, 0, N + 2, 6 * (N + 2));
  shadowTex = document.createElement('canvas'); shadowTex.width = shadowTex.height = 64;
  const sg = shadowTex.getContext('2d');
  const gr = sg.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(80,55,30,0.5)'); gr.addColorStop(0.5, 'rgba(80,55,30,0.28)'); gr.addColorStop(1, 'rgba(80,55,30,0)');
  sg.fillStyle = gr; sg.fillRect(0, 0, 64, 64);
  glintTex = document.createElement('canvas'); glintTex.width = glintTex.height = 64;
  const gg = glintTex.getContext('2d');
  const g2 = gg.createRadialGradient(32, 32, 0, 32, 32, 12);
  g2.addColorStop(0, 'rgba(255,255,255,1)'); g2.addColorStop(1, 'rgba(255,255,255,0)');
  gg.fillStyle = g2; gg.fillRect(0, 0, 64, 64);
  gg.fillStyle = 'rgba(255,255,255,0.9)';
  gg.beginPath(); gg.moveTo(32, 2); gg.lineTo(34, 30); gg.lineTo(62, 32); gg.lineTo(34, 34); gg.lineTo(32, 62); gg.lineTo(30, 34); gg.lineTo(2, 32); gg.lineTo(30, 30); gg.closePath(); gg.fill();
}
function buildDrinkSprites(d) {
  const L = d.x - d.rimR - 40, T = d.rimY - d.rimR * SN - 8, Wd = d.rimR * 2 + 80, Hd = (d.y + d.rimR * SN + 12) - T;
  const rs = d.rs, x = d.x;
  if (d.kind === 'glass') {
    const zb = 9, rb = radiusAt(d, zb), yb = d.y - zb * CS;
    d.back = makeSprite(L, T, Wd, Hd, g => {
      g.beginPath();
      g.ellipse(x, d.rimY, d.rimR, d.rimR * SN, 0, Math.PI, Math.PI * 2, false);
      g.lineTo(x + rs, d.surfY);
      g.ellipse(x, d.surfY, rs, rs * SN, 0, Math.PI * 2, Math.PI, true);
      g.closePath();
      g.fillStyle = 'rgba(255,255,255,0.13)'; g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1.6;
      g.beginPath(); g.ellipse(x, d.rimY, d.rimR, d.rimR * SN, 0, Math.PI, Math.PI * 2); g.stroke();
      g.strokeStyle = 'rgba(120,120,120,0.16)'; g.lineWidth = 0.8;
      g.beginPath(); g.ellipse(x, d.rimY + 1.5, d.rimR - 1.5, (d.rimR - 1.5) * SN, 0, Math.PI, Math.PI * 2); g.stroke();
    });
    d.front = makeSprite(L, T, Wd, Hd, g => {
      // 液の柱
      const colPath = () => {
        g.beginPath();
        g.ellipse(x, d.surfY, rs, rs * SN, 0, Math.PI, 0, true);
        g.lineTo(x + rb - 1, yb);
        g.ellipse(x, yb, rb - 1, (rb - 1) * SN, 0, 0, Math.PI, false);
        g.closePath();
      };
      colPath();
      const gr = g.createLinearGradient(x - rs, 0, x + rs, 0);
      gr.addColorStop(0, rgba(d.colEdge, d.colA)); gr.addColorStop(0.3, rgba(d.col, d.colA)); gr.addColorStop(0.55, rgba(mix3(d.col, [255, 255, 255], 0.08), d.colA));
      gr.addColorStop(0.85, rgba(mix3(d.col, d.colEdge, 0.6), d.colA)); gr.addColorStop(1, rgba(mix3(d.colEdge, [0, 0, 0], 0.15), d.colA));
      g.fillStyle = gr; g.fill();
      colPath();
      const gv = g.createLinearGradient(0, d.surfY, 0, d.y);
      gv.addColorStop(0, 'rgba(255,255,255,0.10)'); gv.addColorStop(0.25, 'rgba(0,0,0,0)'); gv.addColorStop(1, 'rgba(40,20,10,0.12)');
      g.fillStyle = gv; g.fill();
      // 液より上のガラス
      g.beginPath();
      g.ellipse(x, d.rimY, d.rimR, d.rimR * SN, 0, Math.PI, 0, true);
      g.lineTo(x + rs, d.surfY);
      g.ellipse(x, d.surfY, rs, rs * SN, 0, 0, Math.PI, false);
      g.closePath();
      g.fillStyle = 'rgba(255,255,255,0.09)'; g.fill();
      // 厚い底
      g.beginPath();
      g.ellipse(x, yb, rb, rb * SN, 0, Math.PI, 0, true);
      g.lineTo(x + d.baseR, d.y);
      g.ellipse(x, d.y, d.baseR, d.baseR * SN, 0, 0, Math.PI, false);
      g.closePath();
      g.fillStyle = rgba(mix3(d.col, [255, 255, 255], 0.55), 0.55); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1.2;
      g.beginPath(); g.ellipse(x, d.y, d.baseR, d.baseR * SN, 0, 0.2, Math.PI - 0.2); g.stroke();
      // 側面のふち
      g.lineCap = 'round';
      g.strokeStyle = 'rgba(255,255,255,0.65)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x - d.rimR + 0.8, d.rimY); g.lineTo(x - d.baseR + 0.8, d.y); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.45)';
      g.beginPath(); g.moveTo(x + d.rimR - 0.8, d.rimY); g.lineTo(x + d.baseR - 0.8, d.y); g.stroke();
      g.strokeStyle = 'rgba(90,80,70,0.2)'; g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(x - d.rimR - 0.6, d.rimY); g.lineTo(x - d.baseR - 0.6, d.y); g.moveTo(x + d.rimR + 0.6, d.rimY); g.lineTo(x + d.baseR + 0.6, d.y); g.stroke();
      // 窓のうつりこみ
      const streak = (t0, t1, a0, a1) => {
        g.beginPath();
        g.moveTo(x - d.rimR + d.rimR * 2 * t0, d.rimY + d.rimR * SN * 0.7);
        g.lineTo(x - d.rimR + d.rimR * 2 * t1, d.rimY + d.rimR * SN * 0.7);
        g.lineTo(x - d.baseR + d.baseR * 2 * t1, d.y - 4);
        g.lineTo(x - d.baseR + d.baseR * 2 * t0, d.y - 4);
        g.closePath();
        const gs = g.createLinearGradient(0, d.rimY, 0, d.y);
        gs.addColorStop(0, `rgba(255,255,255,${a0})`); gs.addColorStop(1, `rgba(255,255,255,${a1})`);
        g.fillStyle = gs; g.fill();
      };
      streak(0.1, 0.2, 0.5, 0.18);
      streak(0.24, 0.27, 0.3, 0.08);
      streak(0.84, 0.88, 0.28, 0.1);
      // 前のふち
      g.strokeStyle = 'rgba(255,255,255,0.92)'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(x, d.rimY, d.rimR, d.rimR * SN, 0, Math.PI, 0, true); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1;
      g.beginPath(); g.ellipse(x, d.rimY + 2.2, d.rimR - 0.5, (d.rimR - 0.5) * SN, 0, Math.PI * 0.95, Math.PI * 0.05, true); g.stroke();
    });
  } else {
    // ティーカップ
    const foot = 6;
    const prof = (g) => {
      g.beginPath();
      g.ellipse(x, d.rimY, d.rimR, d.rimR * SN, 0, Math.PI, 0, true);
      g.bezierCurveTo(x + d.rimR + 1, d.rimY + d.H * CS * 0.5, x + d.baseR + 18, d.y - foot * CS - 2, x + d.baseR + 3, d.y - foot * CS);
      g.lineTo(x + d.baseR, d.y);
      g.ellipse(x, d.y, d.baseR, d.baseR * SN, 0, 0, Math.PI, false);
      g.lineTo(x - d.baseR - 3, d.y - foot * CS);
      g.bezierCurveTo(x - d.baseR - 18, d.y - foot * CS - 2, x - d.rimR - 1, d.rimY + d.H * CS * 0.5, x - d.rimR, d.rimY);
      g.closePath();
    };
    d.back = makeSprite(L, T, Wd + 30, Hd, g => {
      g.beginPath();
      g.ellipse(x, d.rimY, d.rimR, d.rimR * SN, 0, Math.PI, Math.PI * 2, false);
      g.lineTo(x + rs, d.surfY);
      g.ellipse(x, d.surfY, rs, rs * SN, 0, Math.PI * 2, Math.PI, true);
      g.closePath();
      const gr = g.createLinearGradient(0, d.rimY - d.rimR * SN, 0, d.surfY);
      gr.addColorStop(0, '#f3f0eb'); gr.addColorStop(1, '#d9d1c4');
      g.fillStyle = gr; g.fill();
      g.strokeStyle = '#fbfaf7'; g.lineWidth = 3.2;
      g.beginPath(); g.ellipse(x, d.rimY, d.rimR, d.rimR * SN, 0, Math.PI, Math.PI * 2); g.stroke();
      g.strokeStyle = 'rgba(200,160,80,0.9)'; g.lineWidth = 1;
      g.beginPath(); g.ellipse(x, d.rimY - 0.6, d.rimR + 1.2, (d.rimR + 1.2) * SN, 0, Math.PI, Math.PI * 2); g.stroke();
    });
    d.front = makeSprite(L, T, Wd + 30, Hd, g => {
      // 取っ手
      g.lineCap = 'round';
      g.strokeStyle = '#d8d3cb'; g.lineWidth = 9;
      g.beginPath(); g.ellipse(x + d.rimR + 6, d.rimY + 22, 16, 15, 0.25, -1.75, 1.6); g.stroke();
      g.strokeStyle = '#f4f1ec'; g.lineWidth = 5;
      g.beginPath(); g.ellipse(x + d.rimR + 5, d.rimY + 21, 16, 15, 0.25, -1.6, 1.3); g.stroke();
      prof(g);
      const gr = g.createLinearGradient(x - d.rimR, 0, x + d.rimR, 0);
      gr.addColorStop(0, '#fdfcfa'); gr.addColorStop(0.32, '#f7f5f1'); gr.addColorStop(0.75, '#e2ded7'); gr.addColorStop(1, '#c9c4bb');
      g.fillStyle = gr; g.fill();
      prof(g);
      const gv = g.createLinearGradient(0, d.rimY, 0, d.y);
      gv.addColorStop(0, 'rgba(255,255,255,0)'); gv.addColorStop(0.7, 'rgba(160,130,100,0.06)'); gv.addColorStop(1, 'rgba(200,150,100,0.18)');
      g.fillStyle = gv; g.fill();
      // もよう（青い線）
      const zb = d.H - 9, rb = radiusAt(d, zb) + 0.5;
      g.strokeStyle = 'rgba(105,145,200,0.65)'; g.lineWidth = 2.2;
      g.beginPath(); g.ellipse(x, d.y - zb * CS, rb, rb * SN, 0, Math.PI * 0.98, Math.PI * 0.02, true); g.stroke();
      // ふち
      g.strokeStyle = '#fdfcfa'; g.lineWidth = 3.4;
      g.beginPath(); g.ellipse(x, d.rimY, d.rimR, d.rimR * SN, 0, Math.PI, 0, true); g.stroke();
      g.strokeStyle = 'rgba(200,160,80,0.9)'; g.lineWidth = 1.1;
      g.beginPath(); g.ellipse(x, d.rimY - 0.4, d.rimR + 1.4, (d.rimR + 1.4) * SN, 0, Math.PI, 0, true); g.stroke();
      // 光
      g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(x - d.rimR * 0.7, d.rimY + 22); g.quadraticCurveTo(x - d.rimR * 0.62, d.rimY + 38, x - d.rimR * 0.42, d.y - 12); g.stroke();
    });
  }
  // 液面（ベース）
  d.surfBase = makeSprite(x - rs - 2, d.surfY - rs * SN - 2, rs * 2 + 4, rs * SN * 2 + 4, g => {
    g.save(); g.translate(x, d.surfY); g.scale(1, SN);
    const gr = g.createRadialGradient(-rs * 0.15, -rs * 0.2, rs * 0.1, 0, 0, rs);
    if (d.kind === 'cup') {
      gr.addColorStop(0, rgb(mix3(d.surf, [240, 170, 90], 0.25))); gr.addColorStop(0.6, rgb(d.surf)); gr.addColorStop(1, rgb(d.surfEdge));
    } else {
      gr.addColorStop(0, rgb(mix3(d.surf, [255, 255, 255], 0.12))); gr.addColorStop(0.7, rgb(d.surf)); gr.addColorStop(1, rgb(d.surfEdge));
    }
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rs, 0, Math.PI * 2); g.fill();
    g.restore();
  });
  d.surfHi = makeSprite(x - rs - 2, d.surfY - rs * SN - 2, rs * 2 + 4, rs * SN * 2 + 4, g => {
    g.save(); g.beginPath(); g.ellipse(x, d.surfY, rs, rs * SN, 0, 0, Math.PI * 2); g.clip();
    softEll(g, x - rs * 0.32, d.surfY - rs * SN * 0.5, rs * 0.55, rs * SN * 0.26, [255, 255, 255], 0.55, 0.45);
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 1.4;
    g.beginPath(); g.ellipse(x, d.surfY, rs - 0.6, (rs - 0.6) * SN, 0, 0, Math.PI * 2); g.stroke();
  });
}
function buildPondHi() {
  const { cx, cy, rx, ry, lift } = POND;
  pondHi = makeSprite(cx - rx - 4, cy - ry - lift - 4, rx * 2 + 8, ry * 2 + 8, g => {
    g.save(); g.beginPath(); g.ellipse(cx, cy - lift, rx, ry, 0, 0, Math.PI * 2); g.clip();
    softEll(g, cx - 120, cy - lift - 74, 190, 30, [255, 255, 255], 0.42, 0.45);
    softEll(g, cx - 150, cy - lift - 80, 90, 8, [255, 255, 255], 0.65, 0.4);
    softEll(g, cx + 150, cy - lift + 60, 120, 18, [255, 248, 225], 0.22, 0.5);
    g.restore();
    g.strokeStyle = 'rgba(255,250,235,0.55)'; g.lineWidth = 1.2;
    g.beginPath(); g.ellipse(cx, cy - lift, rx - 1, ry - 1, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
  });
}

// ====================================================================
// 角砂糖を描く
// ====================================================================
const AXS = new Float32Array(6), W3 = new Float32Array(9);
function cubeAxes(c) {
  const R = c.R, h = c.size / 2, soft = c.soft || 0;
  const sxy = 1 + 0.06 * soft, sz = 1 - 0.1 * soft;
  for (let k = 0; k < 3; k++) {
    const wx = R[k] * h * sxy, wy = R[3 + k] * h * sxy, wz = R[6 + k] * h * sz;
    W3[k * 3] = wx; W3[k * 3 + 1] = wy; W3[k * 3 + 2] = wz;
    AXS[k * 2] = wx; AXS[k * 2 + 1] = wy * SN - wz * CS;
  }
}
// 多角形を z >= lim で切る（3D, 相対座標）
function clipPolyZ(pts, lim) {
  const out = [];
  const n = pts.length / 3;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = pts[i * 3], ay = pts[i * 3 + 1], az = pts[i * 3 + 2];
    const bx = pts[j * 3], by = pts[j * 3 + 1], bz = pts[j * 3 + 2];
    const ain = az >= lim, bin = bz >= lim;
    if (ain) out.push(ax, ay, az);
    if (ain !== bin) { const t = (lim - az) / (bz - az); out.push(ax + (bx - ax) * t, ay + (by - ay) * t, lim); }
  }
  return out;
}
function drawCube(g, c, atlas, alpha, clipZ) {
  const R = c.R;
  cubeAxes(c);
  const cx = c.X, cy = c.Y - c.Z * CS;
  const useClip = clipZ !== undefined && clipZ !== null;
  const lim = useClip ? clipZ - c.Z : 0;
  g.globalAlpha = alpha;
  const outlines = [];
  for (let f = 0; f < 6; f++) {
    const k = f >> 1, s = f & 1 ? 1 : -1;
    const vis = s * (R[3 + k] * CS + R[6 + k] * SN);
    if (vis <= 0.015) continue;
    const u = (k + 1) % 3, v = (k + 2) % 3;
    // 面の4つの角（3D 相対）
    const kx = s * W3[k * 3], ky = s * W3[k * 3 + 1], kz = s * W3[k * 3 + 2];
    const ux3 = W3[u * 3], uy3 = W3[u * 3 + 1], uz3 = W3[u * 3 + 2], vx3 = W3[v * 3], vy3 = W3[v * 3 + 1], vz3 = W3[v * 3 + 2];
    let poly = [kx - ux3 - vx3, ky - uy3 - vy3, kz - uz3 - vz3, kx + ux3 - vx3, ky + uy3 - vy3, kz + uz3 - vz3,
                kx + ux3 + vx3, ky + uy3 + vy3, kz + uz3 + vz3, kx - ux3 + vx3, ky - uy3 + vy3, kz - uz3 + vz3];
    let clipped = false;
    if (useClip) {
      let mn = 1e9, mx = -1e9;
      for (let i = 2; i < 12; i += 3) { if (poly[i] < mn) mn = poly[i]; if (poly[i] > mx) mx = poly[i]; }
      if (mx <= lim) continue;
      if (mn < lim) { poly = clipPolyZ(poly, lim); clipped = true; if (poly.length < 9) continue; }
    }
    const sp = [];
    for (let i = 0; i < poly.length; i += 3) sp.push(cx + poly[i], cy + poly[i + 1] * SN - poly[i + 2] * CS);
    outlines.push(sp);
    const p0x = cx + s * AXS[k * 2] - AXS[u * 2] - AXS[v * 2], p0y = cy + s * AXS[k * 2 + 1] - AXS[u * 2 + 1] - AXS[v * 2 + 1];
    const ux = 2 * AXS[u * 2], uy = 2 * AXS[u * 2 + 1], vx = 2 * AXS[v * 2], vy = 2 * AXS[v * 2 + 1];
    if (clipped) {
      g.save();
      g.setTransform(K, 0, 0, K, BX, BY);
      g.beginPath(); g.moveTo(sp[0], sp[1]); for (let i = 2; i < sp.length; i += 2) g.lineTo(sp[i], sp[i + 1]); g.closePath(); g.clip();
    }
    g.setTransform(K * ux / N, K * uy / N, K * vx / N, K * vy / N, K * p0x + BX, K * p0y + BY);
    g.drawImage(atlas, 1, f * (N + 2) + 1, N, N, 0, 0, N, N);
    g.globalAlpha = alpha * 0.6;
    g.drawImage(grainTex, 0, 0, N, N);
    const nx = s * R[k], ny = s * R[3 + k], nz = s * R[6 + k];
    const lit = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];
    const sh = 0.03 + 0.22 * (1 - clamp(lit * 0.5 + 0.5, 0, 1));
    g.globalAlpha = alpha;
    g.fillStyle = `rgba(78,66,96,${sh.toFixed(3)})`;
    g.fillRect(0, 0, N, N);
    if (clipped) g.restore();
  }
  g.setTransform(K, 0, 0, K, BX, BY);
  // 角のふちの光
  const soft = c.soft || 0;
  g.lineJoin = 'round';
  g.strokeStyle = soft > 0.3 ? `rgba(255,255,255,${0.35 * alpha})` : `rgba(255,255,255,${0.55 * alpha})`;
  g.lineWidth = 1.0 + soft * 1.2;
  g.beginPath();
  for (const sp of outlines) { g.moveTo(sp[0], sp[1]); for (let i = 2; i < sp.length; i += 2) g.lineTo(sp[i], sp[i + 1]); g.closePath(); }
  g.stroke();
  g.globalAlpha = 1;
}
// 角砂糖と液面の交わり（みずぎわの線）
function cubeWaterline(c, zl) {
  cubeAxes(c);
  const lim = zl - c.Z, pts = [];
  const V = (sx, sy, sz) => [sx * W3[0] + sy * W3[3] + sz * W3[6], sx * W3[1] + sy * W3[4] + sz * W3[7], sx * W3[2] + sy * W3[5] + sz * W3[8]];
  const sg = [-1, 1];
  for (const a of sg) for (const b of sg) {
    const e = [[V(-1, a, b), V(1, a, b)], [V(a, -1, b), V(a, 1, b)], [V(a, b, -1), V(a, b, 1)]];
    for (const [p, q] of e) {
      if ((p[2] - lim) * (q[2] - lim) < 0) { const t = (lim - p[2]) / (q[2] - p[2]); pts.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
  }
  if (pts.length < 3) return null;
  let mx = 0, my = 0; for (const p of pts) { mx += p[0]; my += p[1]; } mx /= pts.length; my /= pts.length;
  pts.sort((A, B) => Math.atan2(A[1] - my, A[0] - mx) - Math.atan2(B[1] - my, B[0] - mx));
  const sy = c.Y - zl * CS;
  return pts.map(p => [c.X + p[0], sy + p[1] * SN]);
}
function drawCubeShadow(g, c) {
  const z = Math.max(0, c.Z - c.restZ() * 0.9);
  const sx = c.X + (z + c.size * 0.4) * SHX, sy = c.Y + (z + c.size * 0.4) * SHY;
  // 飲みものの上にはかげを落とさない
  for (const d of DRINKS) if (inBlock(d, sx, sy)) return;
  const r = c.size * (0.82 + z / 140);
  g.globalAlpha = clamp(1 - z / 200, 0.3, 1);
  g.drawImage(shadowTex, sx - r, sy - r * SN, r * 2, r * 2 * SN);
  g.globalAlpha = 1;
}

// ====================================================================
// 状態
// ====================================================================
const pointers = new Map();
let lastInput = -100, idleWiggle = 0;
const plateTop = { visible: true, t: 0, q: qaxis(0, 0, 1, 0.22), wig: 0, drop: 0 };
const glint = { cr: null, t: 0, next: 4 };
let pondRipples = [];
let demoDone = false;

function plateTopPos() { return { X: PLATE.x, Y: PLATE.y - 2, Z: PLATE.topZ }; }

function newCubeFromPlate() {
  const p = plateTopPos();
  const c = new Cube(p.X, p.Y, p.Z, plateTop.q.slice());
  cubes.push(c);
  plateTop.visible = false; plateTop.t = 1.1;
  // 多すぎたら いちばん古い 置きっぱなしの角砂糖が くずれる
  const loose = cubes.filter(k => k.state === 'rest');
  if (cubes.length > 14 && loose.length) { loose.sort((a, b) => a.born - b.born); crumbleCube(loose[0], 'table'); }
  return c;
}
function grabCube(c, p) {
  if (c.drink && c.drink.perch === c) c.drink.perch = null;
  c.drink = null; c.dipD = null; c.state = 'held'; c.pointer = p.id; c.slumpAt = 0; c.soft = Math.min(c.soft, 0.4);
  p.cube = c; p.pending = false;
  SFX.pick();
}
function releaseCube(c) {
  c.pointer = null;
  if (c.dipD) {
    const d = c.dipD;
    if (d.perch && d.perch !== c) startTumble(d.perch);
    d.perch = c; c.drink = d; c.state = 'perch'; c.dipD = null;
    c.qt = c.chooseDipQ();
    SFX.clink();
    return;
  }
  c.state = 'fall'; c.vz = 0; c.bounced = false;
  c.Y = clamp(c.Y, TABLE_TOP + 24, VY1 + 30);
  c.X = clamp(c.X, VX0 + 20, VX1 - 20);
  c.qt = c.flatQ();
}
function startTumble(c) {
  const d = c.drink;
  c.state = 'tumble'; c.tt = 0; c.t0 = { X: c.X, Y: c.Y, Z: c.Z, q: c.q.slice() };
  c.t1 = { X: d.land[0] + rand(-30, 30), Y: d.land[1] + rand(-10, 16) };
  c.qroll = qnorm(qmul(qaxis(1, 0, 0, -1.5), c.q));
  if (d.perch === c) d.perch = null;
  c.drink = null; c.src.length = 0;
  // 液に入っていたところは 飲みものに 溶ける
  absorbIntoDrink(d, d.stain.map(v => v * 255), c.X, c.Y, true);
  addRipple(d.ripples, c.tipX, c.tipSY, 22, 0.45);
}
// ほうっておくと 角砂糖が じぶんで ぴょんと 飲みものへ
function startHop(c, d) {
  if (c.drink && c.drink.perch === c) { addRipple(c.drink.ripples, c.tipX, c.tipSY, 18, 0.35); c.drink.perch = null; }
  c.drink = null; c.dipD = null; c.src.length = 0; c.slumpAt = 0;
  c.state = 'hop'; c.hd = d; c.tt = 0; c.idle = true;
  c.t0 = { X: c.X, Y: c.Y, Z: c.Z, q: c.q.slice() };
  c.setQ(c.chooseDipQ()); positionOnDrink(c, d, 0, 0.1); c.hq = c.q.slice();
  c.t1 = { X: c.pX, Y: c.pY, Z: c.pZ };
  c.setQ(c.t0.q); c.qt = null;
  SFX.pick();
}
const IDLE_ORDER = [];
let idleK = 0, idleHopT = 0;
function idleHop() {
  if (!IDLE_ORDER.length) IDLE_ORDER.push(SODA, GRAPE, TEA, MILK);
  let d = IDLE_ORDER[idleK++ % IDLE_ORDER.length];
  if (d.perch) d = DRINKS.find(k => !k.perch); if (!d) return;
  const white = cubes.filter(k => k.state === 'rest' && k.W < 0.05);
  const c = white.length && Math.random() < 0.5 ? white[0] : newCubeFromPlate();
  startHop(c, d);
}

// 砂糖の山から ひとつまみ すくう
const carried = [];
function heapAt(x, y) {
  // 画面の点の近くに 山（高さ2以上）があるか
  let best = -1, bh = 1;
  for (let dy = -4; dy <= 26; dy += 3) for (let dx = -12; dx <= 12; dx += 4) {
    const c = cellIdx(x + dx, y + dy);
    if (c < 0 || CT[c] !== 0) continue;
    const h = HM[c];
    const top = cellY(c) - h * LAYER * CS;
    if (h > bh && Math.abs(top - y) < 16) { bh = h; best = c; }
  }
  return best;
}
function scoopAt(x, y, p) {
  const list = TR.grains;
  const picked = [];
  for (let i = list.length - 1; i >= 0 && picked.length < 70; i--) {
    const r = list[i];
    const dx = r[0] - x, dy = (r[1] - y) * 1.4;
    if (dx * dx + dy * dy < 24 * 24) picked.push(i);
  }
  if (picked.length < 6) return false;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const keep = new Uint8Array(list.length).fill(1);
  for (const i of picked) {
    const r = list[i];
    keep[i] = 0;
    if (r[6] >= 0 && HM[r[6]] > 0) HM[r[6]]--;
    x0 = Math.min(x0, r[0]); y0 = Math.min(y0, r[1]); x1 = Math.max(x1, r[0]); y1 = Math.max(y1, r[1]);
    carried.push({ p: p.id, ox: rand(-14, 14), oy: rand(-8, 6), oz: rand(0, 12), col: [r[7], r[8], r[9]], cs: rgb([r[7], r[8], r[9]]), stain: r[10] || [1, 1, 1], wet: r[11] || 0, ph: rand(0, 6) });
  }
  TR.grains = list.filter((_, i) => keep[i]);
  // 山の上の小さな結晶も いっしょに さがる
  for (const cr of tcrystals) {
    if (cr.cell === undefined) continue;
    const ny = cellY(cr.cell) - HM[cr.cell] * LAYER * CS;
    if (ny > cr.y + 0.5) { cr.y = ny; if (cr.sprite) bakeCrystal(cr); }
  }
  // その場所だけ 描きなおす
  const pad = 4;
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  trx.save(); baseTransform(trx);
  trx.beginPath(); trx.rect(x0, y0, x1 - x0, y1 - y0); trx.clip();
  trx.clearRect(x0, y0, x1 - x0, y1 - y0);
  for (const r of TR.grains) if (r[0] > x0 - 4 && r[0] < x1 + 4 && r[1] > y0 - 4 && r[1] < y1 + 4) drawGrainRec(trx, r);
  trx.restore();
  p.scoop = true; p.pending = false;
  SFX.crumble();
  return true;
}
function dropCarried(pid, x, y) {
  // 池に入れたら そこから 結晶が はえる
  const mine = carried.filter(g => g.p === pid);
  if (mine.length > 10 && inPond(x, y + 4, 0.9)) {
    const col = [0, 0, 0]; let tw = 0;
    for (const g of mine) if (g.wet > 0.05) { col[0] += g.stain[0]; col[1] += g.stain[1]; col[2] += g.stain[2]; tw++; }
    seeds.push({ x, y: y + 4, r: 45, n: 2, t: 1.6, col: tw > 4 ? col.map(v => v / tw) : null });
  }
  for (let i = carried.length - 1; i >= 0; i--) {
    const g = carried[i]; if (g.p !== pid) continue;
    carried.splice(i, 1);
    const z = 46 + g.oz;
    spawnGrain(x + g.ox, y - 34 + g.oy + z * CS, z, rand(-25, 25), rand(-25, 25), rand(0, 40), g.col, g.stain, g.wet);
  }
}

// ====================================================================
// 更新
// ====================================================================
function updateCube(c, dt) {
  // 向きをなめらかに
  if (c.qt) { c.setQ(qslerp(c.q, c.qt, 1 - Math.exp(-dt * 9))); }
  let grav = 0.006, active = false;
  const half = c.size / 2;
  if (c.state === 'held') {
    const p = pointers.get(c.pointer);
    if (!p) { releaseCube(c); return; }
    const fx = p.x, fy = p.y - 42;
    if (c.dipD) {
      if (!insideDip(c.dipD, fx, fy, 1.3)) { c.dipD = null; c.src.length = 0; c.qt = null; }
    }
    if (!c.dipD) {
      for (const d of DRINKS) if (insideDip(d, fx, fy, 1.0)) {
        c.dipD = d; c.qt = c.chooseDipQ();
        if (d.perch && d.perch !== c) startTumble(d.perch);
        SFX.dip(); break;
      }
    }
    let Xt, Yt, Zt;
    if (c.dipD) {
      const d = c.dipD;
      const ox = clamp((fx - d.x) * 0.6, -0.42 * d.rs, 0.42 * d.rs);
      positionOnDrink(c, d, ox, -0.24);
      Xt = c.pX; Yt = c.pY; Zt = c.pZ;
      findSources(c, d); active = true;
      if (c.src.length && simT - c.lastStreak > 0.5) { c.lastStreak = simT; d.boost = Math.min(1, d.boost + 0.03); if (Math.random() < 0.5) addStreak(d, streakColor(d, d.surf), 0.3, Math.hypot(ox / d.rs, 0.24), Math.atan2(-0.24, ox / d.rs)); }
      if (!c.wasDip) { addRipple(d.ripples, c.tipX, c.tipSY, 22, 0.5); }
      c.wasDip = true;
    } else {
      c.wasDip = false; c.src.length = 0;
      Zt = 72; Xt = fx; Yt = fy + Zt * CS;
      grav = 0.012;
    }
    const k = 1 - Math.exp(-dt * 22);
    const nX = c.X + (Xt - c.X) * k, nY = c.Y + (Yt - c.Y) * k;
    c.vx = (nX - c.X) / Math.max(dt, 1e-3); c.vy = (nY - c.Y) / Math.max(dt, 1e-3) / SN;
    c.X = nX; c.Y = nY; c.Z += (Zt - c.Z) * k;
    if (c.dipD) { c.X = Xt * 0.5 + c.X * 0.5; c.Y = Yt * 0.5 + c.Y * 0.5; c.Z = Zt * 0.6 + c.Z * 0.4; }
    // しずく
    if (!c.dipD) maybeDrip(c);
  } else if (c.state === 'perch') {
    positionOnDrink(c, c.drink, 0, 0.1);
    c.X += (c.pX - c.X) * Math.min(1, dt * 10); c.Y += (c.pY - c.Y) * Math.min(1, dt * 10); c.Z += (c.pZ - c.Z) * Math.min(1, dt * 10);
    findSources(c, c.drink); active = true;
    if (c.src.length && simT - c.lastStreak > 1.4) { c.lastStreak = simT; const d = c.drink; addStreak(d, streakColor(d, d.surf), 0.22, rand(0.2, 0.6), rand(0, 6.28)); }
  } else if (c.state === 'hop') {
    c.tt += dt / 1.15;
    const t = Math.min(1, c.tt), e = t * t * (3 - 2 * t);
    c.X = lerp(c.t0.X, c.t1.X, e); c.Y = lerp(c.t0.Y, c.t1.Y, e);
    c.Z = lerp(c.t0.Z, c.t1.Z, e) + 95 * 4 * t * (1 - t);
    c.setQ(qslerp(c.t0.q, c.hq, e));
    if (t >= 1) {
      const d = c.hd; c.hd = null;
      if (d.perch && d.perch !== c) startTumble(d.perch);
      d.perch = c; c.drink = d; c.state = 'perch'; c.qt = c.hq;
      positionOnDrink(c, d, 0, 0.1);
      addRipple(d.ripples, c.tipX, c.tipSY, 22, 0.5);
      SFX.clink();
    }
  } else if (c.state === 'tumble') {
    c.tt += dt / 0.8;
    const t = Math.min(1, c.tt), e = t * t * (3 - 2 * t);
    c.X = lerp(c.t0.X, c.t1.X, e); c.Y = lerp(c.t0.Y, c.t1.Y, e);
    const zEnd = half + 2;
    c.Z = lerp(c.t0.Z, zEnd, t * t) + 30 * 4 * t * (1 - t);
    c.setQ(qslerp(c.t0.q, c.qroll, e)); c.qt = null;
    c.soft = Math.min(1, c.soft + dt);
    if (t >= 1) {
      if (inPond(c.X, c.Y)) { pondSplash(c.X, c.Y); crumbleCube(c, 'pond'); }
      else crumbleCube(c, 'table');
      return;
    }
  } else if (c.state === 'fall') {
    c.vz -= 1700 * dt; c.Z += c.vz * dt;
    grav = 0.012;
    const rz = c.restZ();
    const d = drinkAt(c.X, c.Y);
    if (d && c.Z < d.level + rz * 0.5) { sinkInDrink(c, d); return; }
    if (inPond(c.X, c.Y) && c.Z < rz + POND.lift) { pondSplash(c.X, c.Y); crumbleCube(c, 'pond'); return; }
    if (inPlate(c.X, c.Y) && c.Z < PLATE.topZ - 8) {
      if (c.W < 0.05) { c.state = 'gone'; cubes.splice(cubes.indexOf(c), 1); plateTop.visible = true; plateTop.t = 0; plateTop.drop = 1; SFX.land(); return; }
      // ぬれていたら お皿のよこへ
      const a = Math.atan2((c.Y - PLATE.y) / SN, c.X - PLATE.x) || 0.5;
      c.X = PLATE.x + Math.cos(a) * (PLATE.rx + 30); c.Y = PLATE.y + Math.sin(a) * (PLATE.rx + 30) * SN;
    }
    for (const dd of DRINKS) if (inBlock(dd, c.X, c.Y) && !inMouth(dd, c.X, c.Y) && c.Z < dd.H + 10) {
      const a = Math.atan2((c.Y - dd.y) / SN, c.X - dd.x) || 1.2;
      c.X = dd.x + Math.cos(a) * (dd.blockR + 26); c.Y = dd.y + Math.sin(a) * (dd.blockR + 26) * SN;
    }
    const cidx = cellIdx(c.X, c.Y);
    const ground = (cidx >= 0 ? HM[cidx] : 0) * LAYER * 0.7 + rz;
    if (c.Z <= ground) {
      c.Z = ground;
      if (!c.bounced && c.vz < -260) { c.vz = -c.vz * 0.22; c.bounced = true; SFX.land(); }
      else { c.vz = 0; c.state = 'rest'; c.qt = c.flatQ(); if (!c.bounced) SFX.land(); }
    }
  } else if (c.state === 'rest') {
    const cidx = cellIdx(c.X, c.Y);
    const ground = (cidx >= 0 ? HM[cidx] : 0) * LAYER * 0.7 + c.restZ();
    c.Z += (ground - c.Z) * Math.min(1, dt * 8);
    grav = 0.01;
    // ぬれた角砂糖は しばらくすると やわらかくなって くずれる
    if (c.W > 0.3 && !c.slumpAt) c.slumpAt = simT + rand(5, 9) * (1.3 - c.W * 0.5);
    if (c.slumpAt) {
      c.soft = clamp(1 - (c.slumpAt - simT) / 3, 0, 1);
      if (simT >= c.slumpAt) { crumbleCube(c, 'table'); return; }
    }
    // にじみ
    if (c.W > 0.08 && Math.random() < dt * 0.4) {
      const avg = [0, 0, 0]; let sw = 0; const col = [0, 0, 0];
      for (let i = 0; i < 64; i++) { c.voxColor(i, col); const w = c.w[i]; avg[0] += col[0] * w; avg[1] += col[1] * w; avg[2] += col[2] * w; sw += w; }
      if (sw > 1) addStain({ type: 'halo', x: c.X + 4, y: c.Y + 3, r: 26 + c.W * 18, c: avg.map(v => v / sw), a: 0.035 });
    }
  }
  // しみこみ
  const isWet = c.W > 0.0005 || c.src.length;
  if (isWet) {
    const nsub = clamp(Math.round(dt * 180), 1, 12);
    for (let s = 0; s < nsub; s++) soakStep(c, grav);
    c.computeW();
    c.frame++;
    if (c.frame % (active ? 2 : 4) === 0) c.dirty = true;
  }
  if (c.dirty) c.updateAtlas();
  // やわらかくなる・くずれる
  if (c.state === 'perch') {
    c.soft = clamp((c.W - 0.56) / 0.16, 0, 1);
    if (c.W > 0.72) startTumble(c);
    else if (c.idle && !c.visited && c.W > 0.36 && simT - lastInput > 10) {
      // ときどき となりの飲みものへ ひっこし（反対の角から べつの色）
      c.visited = true;
      const o = DRINKS.filter(k => k !== c.drink && !k.perch);
      if (o.length && Math.random() < 0.65) startHop(c, pick(o));
    }
  } else if (c.state === 'held') {
    c.soft = clamp((c.W - 0.66) / 0.16, 0, 1);
    if (c.W > 0.82) {
      const p = pointers.get(c.pointer); if (p) p.cube = null;
      if (c.dipD) { const d = c.dipD; for (let i = 0; i < 3; i++) absorbIntoDrink(d, d.stain.map(v => v * 255), c.X + rand(-10, 10), c.Y, true); }
      crumbleCube(c, 'hand');
    }
  }
}
function insideDip(d, x, y, sc) {
  const u = (x - d.x) / ((d.rs + 42) * sc), v = (y - (d.surfY - 16)) / ((d.rs * SN + 58) * sc);
  return u * u + v * v < 1;
}
function positionOnDrink(c, d, ox, oyFrac) {
  const vt = c.lowestVertex();
  const off = c.vertexOffset(vt);
  const tx = d.x + ox, tY = d.y + oyFrac * d.rs * SN;
  c.pX = tx - off[0]; c.pY = tY - off[1] * SN; c.pZ = d.level - IMM - off[2];
  c.tipX = tx; c.tipSY = tY - d.level * CS;
}
function maybeDrip(c) {
  if (c.W < 0.08 || simT - c.lastDrip < 0.22) return;
  // いちばん低いところのボクセル
  const R = c.R; let best = -1, bz = 1e9;
  for (let i = 0; i < NV; i++) { if (c.w[i] < 0.55) continue; const z = R[6] * LX[i] + R[7] * LY[i] + R[8] * LZ[i]; if (z < bz) { bz = z; best = i; } }
  if (best < 0) return;
  const lowZ = -(Math.abs(R[6]) + Math.abs(R[7]) + Math.abs(R[8]));
  if (bz > lowZ * 0.55) return; // 下のほうがぬれていない
  if (Math.random() > (c.w[best] - 0.5) * 1.4) return;
  c.lastDrip = simT;
  const w = c.w[best], take = Math.min(0.35, w * 0.5);
  const st = c.stainOf(best, [0, 0, 0]);
  c.w[best] -= take;
  const p = voxWorld(c, best);
  drops.push({ x: p[0], Y: p[1], z: p[2] - c.size / N * 0.6, vz: -30, col: st.map(v => v * 255), st, wet: take });
}
function sinkInDrink(c, d) {
  let sr = 0, sg = 0, sb = 0, sw = 0; const col = [0, 0, 0];
  for (let i = 0; i < NV; i += 3) { c.voxColor(i, col); sr += col[0]; sg += col[1]; sb += col[2]; sw++; }
  const avg = [sr / sw, sg / sw, sb / sw];
  for (let i = 0; i < 3; i++) addStreak(d, streakColor(d, avg), 0.5, rand(0.2, 0.7), rand(0, 6.28), rand(2, 4));
  addRipple(d.ripples, c.X, d.surfY + (c.Y - d.y), 30, 0.6);
  addRipple(d.ripples, c.X, d.surfY + (c.Y - d.y), 18, 0.5);
  d.boost = Math.min(1.4, d.boost + 0.5);
  SFX.bloop();
  c.state = 'gone'; cubes.splice(cubes.indexOf(c), 1);
}
function pondSplash(x, Y) {
  addRipple(pondRipples, x, Y - POND.lift, 60, 0.55);
  addRipple(pondRipples, x, Y - POND.lift, 36, 0.45);
  SFX.bloop();
}
function updateGrains(dt) {
  for (let n = grains.length - 1; n >= 0; n--) {
    const g = grains[n];
    if (g.st === 0) {
      g.vz -= 1500 * dt; g.vx *= 1 - dt * 0.8; g.vy *= 1 - dt * 0.8;
      g.x += g.vx * dt; g.Y += g.vy * dt * SN; g.z += g.vz * dt;
      // 飲みものに入る
      if (g.z < 200) {
        let absorbed = false;
        for (const d of DRINKS) {
          if (g.z < d.level && inMouth(d, g.x, g.Y)) { absorbIntoDrink(d, g.col, g.x, g.Y, false); absorbed = true; break; }
        }
        if (absorbed) { grains.splice(n, 1); continue; }
      }
      const c = cellIdx(g.x, g.Y);
      const t = c < 0 ? 0 : CT[c];
      if (t === 1) {
        if (g.z <= POND.lift) { if (inPond(g.x, g.Y)) { g.st = 2; g.t = 0; g.life = rand(1.4, 3.8); g.z = POND.lift; g.vx = g.vx * 0.5 + rand(-14, 14); g.vy = g.vy * 0.5 + rand(-14, 14); } else { g.x = lerp(g.x, POND.cx, 0.04); g.Y = lerp(g.Y, POND.cy, 0.04); } }
        continue;
      }
      const ground = c >= 0 ? HM[c] * LAYER : 0;
      if (g.z <= ground) {
        if (t === 2) {
          // 立入禁止（コップの足もと・お皿）→ 外へおしだす
          let moved = false;
          for (const d of DRINKS) if (inBlock(d, g.x, g.Y)) { const a = Math.atan2((g.Y - d.y) / SN, g.x - d.x); g.x = d.x + Math.cos(a) * d.blockR * 1.12; g.Y = d.y + Math.sin(a) * d.blockR * 1.12 * SN; moved = true; }
          if (!moved && inPlate(g.x, g.Y)) { const a = Math.atan2((g.Y - PLATE.y) / SN, g.x - PLATE.x); g.x = PLATE.x + Math.cos(a) * PLATE.rx * 1.1; g.Y = PLATE.y + Math.sin(a) * PLATE.rx * 1.1 * SN; moved = true; }
          if (!moved && g.Y < TABLE_TOP + 12) { g.Y = TABLE_TOP + 14; moved = true; }
          const c2 = cellIdx(g.x, g.Y);
          if (c2 < 0 || CT[c2] === 2) { grains.splice(n, 1); continue; }
          g.z = HM[c2] * LAYER + 1; g.vz = 0; g.vx *= 0.2; g.vy *= 0.2;
          continue;
        }
        if (c < 0) { grains.splice(n, 1); continue; }
        landGrain(g, c);
      }
    } else if (g.st === 1) {
      g.t += dt;
      const u = Math.min(1, g.t / g.dur);
      g.x = lerp(g.sx, g.tx, u); g.Y = lerp(g.sY, g.tY, u); g.z = lerp(g.sz, g.tz, u);
      if (u >= 1) {
        if (g.toPond) { g.st = 2; g.t = 0; g.life = rand(1.0, 2.4); g.z = POND.lift; g.vx = rand(-8, 8); g.vy = rand(-8, 8); continue; }
        const c = g.cell;
        let shade = 1;
        const front = c + GW, back = c - GW;
        if (front < HM.length && HM[c] > HM[front] + 0) shade *= 0.9;
        if (back >= 0 && HM[c] > HM[back]) shade *= 1.06;
        bakeGrain(g, g.tx + rand(-1.2, 1.2), g.tY - HM[c] * LAYER * CS + rand(-0.6, 0.6), shade, HM[c]);
        grains.splice(n, 1);
      }
    } else if (g.st === 2) {
      // シロップに溶ける
      const k = Math.min(dt / g.life, 1 - g.t / g.life);
      g.t += dt;
      g.x += g.vx * dt; g.Y += g.vy * dt * SN; g.vx *= 1 - dt * 0.6; g.vy *= 1 - dt * 0.6;
      if (!inPond(g.x, g.Y, 0.97)) { g.vx = (POND.cx - g.x) * 0.2; g.vy = (POND.cy - g.Y) * 0.2 / SN; }
      if (k > 0) addPond(g.x, g.Y, g.stain, 0.15 * g.wet * k * (g.wet > 0.05 ? 1 : 0), 0.05 * k);
      if (g.t >= g.life) grains.splice(n, 1);
    }
  }
  // しずく
  for (let n = drops.length - 1; n >= 0; n--) {
    const d = drops[n];
    d.vz -= 1400 * dt; d.z += d.vz * dt;
    let done = false;
    for (const dr of DRINKS) if (d.z < dr.level && inMouth(dr, d.x, d.Y)) { absorbIntoDrink(dr, d.col, d.x, d.Y, false); addRipple(dr.ripples, d.x, d.Y - dr.level * CS, 12, 0.4); done = true; break; }
    if (!done && inPond(d.x, d.Y) && d.z <= POND.lift) { addPond(d.x, d.Y, d.st, 0.5 * d.wet, 0.01); addRipple(pondRipples, d.x, d.Y - POND.lift, 16, 0.35); SFX.drip(); done = true; }
    if (!done && d.z <= 0) {
      const c = cellIdx(d.x, d.Y);
      if (c >= 0 && CT[c] === 0) { addStain({ type: 'drop', x: d.x, y: d.Y - HM[c] * LAYER * CS, r: rand(2.6, 4.6), c: d.col, a: 0.5 }); SFX.drip(); }
      done = true;
    }
    if (done) drops.splice(n, 1);
  }
}
function landGrain(g, c) {
  // 安息角までころがる
  let cur = c, steps = 0;
  let toPond = false;
  for (; steps < 30; steps++) {
    const i = cur % GW, j = (cur / GW) | 0;
    let best = -1, bh = HM[cur];
    const nbs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
    const off = (Math.random() * 8) | 0;
    for (let q = 0; q < 8; q++) {
      const [di, dj] = nbs[(q + off) & 7];
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue;
      const nc = jj * GW + ii;
      if (CT[nc] === 2) continue;
      const nh = CT[nc] === 1 ? -1 : HM[nc];
      if (nh < bh) { bh = nh; best = nc; }
    }
    if (best < 0 || HM[cur] - bh < 2) break;
    cur = best;
    if (CT[cur] === 1) { toPond = true; break; }
  }
  g.st = 1; g.t = 0; g.sx = g.x; g.sY = g.Y; g.sz = g.z;
  g.tx = cellX(cur); g.tY = cellY(cur);
  g.dur = 0.05 + steps * 0.045;
  g.cell = cur;
  if (toPond) { g.toPond = true; g.tz = POND.lift; }
  else { HM[cur]++; g.tz = HM[cur] * LAYER; }
}

let fallbackDone = false, lastSlowNuc = 0, slowNucGap = 10;
function update(dt) {
  simT += dt;
  for (let i = cubes.length - 1; i >= 0; i--) { const c = cubes[i]; if (c.state !== 'gone') updateCube(c, dt); }
  updateGrains(dt);
  drinksUpdate(dt);
  pondUpdate(dt);
  crystalsUpdate(dt);
  for (const r of pondRipples) { r.t += dt; r.r += dt * 40; }
  pondRipples = pondRipples.filter(r => r.r < r.max);
  // お皿の角砂糖がもどる
  if (!plateTop.visible) { plateTop.t -= dt; if (plateTop.t <= 0) { plateTop.visible = true; plateTop.drop = 1; } }
  plateTop.drop = Math.max(0, plateTop.drop - dt * 3);
  // しばらくさわらないと お皿の角砂糖が ちょっと ゆれる
  if (simT - lastInput > 8 && pointers.size === 0) {
    BGM.start();
    idleWiggle += dt;
    if (idleWiggle > 6) { idleWiggle = 0; plateTop.wig = 1; }
    const busy = cubes.some(c => c.state === 'perch' || c.state === 'hop' || c.state === 'tumble' || c.state === 'held');
    if (busy) idleHopT = 0;
    else if ((idleHopT += dt) > 4.5) { idleHopT = 0; idleHop(); }
  }
  plateTop.wig = Math.max(0, plateTop.wig - dt * 1.4);
  // ほうっておいても 結晶の庭は ゆっくり そだつ
  if (crystals.length && crystals.length < MAXC && simT - lastSlowNuc > slowNucGap) {
    lastSlowNuc = simT; slowNucGap = rand(7, 13);
    if (Math.random() < 0.5) { const o = pick(crystals); nucleate(true, { x: o.x, y: o.y, r: 60, col: null, small: true }); }
    else nucleate(true);
  }
  // 念のため：60秒以内に 池で結晶が はじまるように
  if (!fallbackDone && simT > 42 && crystals.length === 0) {
    fallbackDone = true;
    for (let i = 0; i < 3; i++) { const a = rand(0, 6.28), r = rand(0.1, 0.5); addPond(POND.cx + Math.cos(a) * r * POND.rx, POND.cy + Math.sin(a) * r * POND.ry, [1, 1, 1], 0, 2.2); }
  }
  // きらり（ひとつずつ）
  glint.next -= dt;
  if (glint.cr) { glint.t += dt; if (glint.t > 1.4) glint.cr = null; }
  else if (glint.next <= 0 && crystals.length) { glint.cr = pick(crystals); glint.t = 0; glint.next = rand(3, 6); }
}

// ====================================================================
// 描画
// ====================================================================
function drawDrink(d) {
  drawSprite(ctx, d.back);
  drawSprite(ctx, d.surfBase);
  // うず
  ctx.save();
  ctx.beginPath(); ctx.ellipse(d.x, d.surfY, d.rs, d.rs * SN, 0, 0, Math.PI * 2); ctx.clip();
  ctx.lineCap = 'round';
  for (const st of d.streaks) {
    ctx.strokeStyle = st.cs; ctx.globalAlpha = st.a; ctx.lineWidth = st.w;
    ctx.beginPath();
    for (let i = 0; i <= 12; i++) {
      const u = i / 12, a = st.th + st.span * u, r = (st.r0 + (st.r1 - st.r0) * u) * d.rs;
      const x = d.x + Math.cos(a) * r, y = d.surfY + Math.sin(a) * r * SN;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (d.name === 'soda') drawIce(d);
  for (const r of d.ripples) {
    ctx.strokeStyle = `rgba(255,255,255,${(r.a * (1 - r.r / r.max)).toFixed(3)})`; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r, r.r * SN, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
  drawSprite(ctx, d.surfHi);
  // 角をひたしている角砂糖
  for (const c of cubes) {
    if ((c.state === 'held' && c.dipD === d) || (c.state === 'perch' && c.drink === d)) drawDippedCube(c, d);
  }
  drawSprite(ctx, d.front);
  if (d.bubbles) {
    for (const b of d.bub) {
      const r = radiusAt(d, b.z) * 0.86;
      const x = d.x + (b.u + Math.sin(b.ph) * 0.03) * r, y = d.y - b.z * CS + r * SN * 0.35;
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.arc(x, y, b.s, 0, Math.PI * 2); ctx.stroke();
    }
  }
}
function drawIce(d) {
  const t = simT * (d.omega + d.boost) * 0.35;
  const ice = [[0.42, 0.2, 21, 0.3], [-0.38, -0.25, 18, 1.4]];
  for (const [r0, a0, s, rot] of ice) {
    const a = a0 * 6 + t;
    const x = d.x + Math.cos(a) * r0 * d.rs, y = d.surfY + Math.sin(a) * r0 * d.rs * SN + Math.sin(simT * 1.3 + rot) * 0.6;
    ctx.save(); ctx.translate(x, y); ctx.scale(1, SN); ctx.rotate(rot + t * 0.5);
    ctx.fillStyle = 'rgba(232,255,236,0.5)';
    ctx.beginPath(); rrect(ctx, -s / 2, -s / 2, s, s, 4); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); rrect(ctx, -s / 2 + 3, -s / 2 + 3, s * 0.45, s * 0.3, 2); ctx.fill();
    ctx.restore();
  }
}
function rrect(g, x, y, w, h, r) {
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r);
  g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
}
function drawDippedCube(c, d) {
  // 液の中の部分はうすく（すきとおった飲みもの）
  if (!d.opaque) drawCube(ctx, c, c.atlas, 0.3);
  const wl = cubeWaterline(c, d.level);
  if (wl) {
    // みずぎわのふくらみ
    const path = () => { ctx.beginPath(); ctx.moveTo(wl[0][0], wl[0][1]); for (let i = 1; i < wl.length; i++) ctx.lineTo(wl[i][0], wl[i][1]); ctx.closePath(); };
    ctx.lineJoin = 'round';
    path(); ctx.strokeStyle = rgba(mix3(d.surf, [255, 255, 255], 0.25), 0.9); ctx.lineWidth = 5; ctx.stroke();
    path(); ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.6; ctx.stroke();
  }
  drawCube(ctx, c, c.atlas, 1, d.level);
}
function drawPond() {
  pondRender();
  ctx.save();
  ctx.beginPath(); ctx.ellipse(POND.cx, POND.cy - POND.lift, POND.rx, POND.ry, 0, 0, Math.PI * 2); ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(P.cv, 0.5, 0.5, PW - 1, PH - 1, P.bx + P.bw / PW * 0.5, P.by + P.bh / PH * 0.5, P.bw * (PW - 1) / PW, P.bh * (PH - 1) / PH);
  ctx.strokeStyle = 'rgba(196,128,48,0.22)'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.ellipse(POND.cx, POND.cy - POND.lift, POND.rx - 2, POND.ry - 1, 0, 0, Math.PI * 2); ctx.stroke();
  for (const r of pondRipples) {
    ctx.strokeStyle = `rgba(255,255,245,${(r.a * (1 - r.r / r.max)).toFixed(3)})`; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r, r.r * SN, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
  drawSprite(ctx, pondHi);
  // 溶けていく粒
  for (const g of grains) {
    if (g.st !== 2) continue;
    const u = g.t / g.life, s = 4.4 * (1 - u * 0.8);
    ctx.globalAlpha = 1 - u;
    ctx.fillStyle = g.cs;
    ctx.fillRect(g.x - s / 2, g.Y - POND.lift - s / 2, s, s * 0.8);
  }
  ctx.globalAlpha = 1;
  for (const cr of crystals) {
    if (cr.sprite) drawSprite(ctx, cr.sprite); else drawCrystal(ctx, cr, cr.s);
  }
  if (glint.cr) {
    const cr = glint.cr, u = glint.t / 1.4, a = Math.sin(u * Math.PI);
    const x = cr.x + cr.lx * cr.s - cr.s * 0.3, y = cr.y - cr.h * cr.s * CS - cr.s * SN * 0.2;
    const r = 10 + cr.s * 0.35;
    ctx.globalAlpha = a * 0.85;
    ctx.drawImage(glintTex, x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }
}
function drawPlateTop() {
  if (!plateTop.visible) return;
  const p = plateTopPos();
  const wig = plateTop.wig > 0 ? Math.sin(plateTop.wig * 18) * 0.09 * plateTop.wig : 0;
  const q = qmul(qaxis(0, 1, 0, wig), plateTop.q);
  const c = { X: p.X, Y: p.Y, Z: p.Z + plateTop.drop * 14 + Math.abs(wig) * 20, R: qmat(q), size: PYR, soft: 0 };
  drawCube(ctx, c, dryAtlas, 1 - plateTop.drop * 0.6);
}
function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = true;
  if (bg) ctx.drawImage(bg, 0, 0);
  if (tr && TR.grains.length) ctx.drawImage(tr, 0, 0);
  baseTransform(ctx);
  // 机の砂糖山の結晶
  for (const cr of tcrystals) { if (cr.sprite) drawSprite(ctx, cr.sprite); else drawCrystal(ctx, cr, cr.s); }
  // 影
  for (const c of cubes) if (c.state === 'rest' || c.state === 'fall' || c.state === 'held' && !c.dipD || c.state === 'tumble' || c.state === 'hop') drawCubeShadow(ctx, c);
  // 奥から順に
  const list = [];
  for (const d of DRINKS) list.push({ y: d.y, f: () => drawDrink(d) });
  list.push({ y: POND.cy, f: drawPond });
  list.push({ y: PLATE.y, f: drawPlateTop });
  for (const c of cubes) if (c.state === 'rest') list.push({ y: c.Y, f: () => drawCube(ctx, c, c.atlas, 1) });
  list.sort((a, b) => a.y - b.y);
  for (const o of list) o.f();
  // 空中のもの
  const air = grains.filter(g => g.st < 2);
  air.sort((a, b) => (a.Y / SN * CS + a.z * SN) - (b.Y / SN * CS + b.z * SN));
  for (const g of air) {
    const y = g.Y - g.z * CS;
    ctx.fillStyle = g.cs; ctx.fillRect(g.x - 2.3, y - 2.2, 4.6, 4.2);
  }
  for (const d of drops) {
    const y = d.Y - d.z * CS;
    ctx.fillStyle = rgba(d.col, 0.85);
    ctx.beginPath(); ctx.ellipse(d.x, y, 2.4, 3.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(d.x - 1.2, y - 2, 1, 1);
  }
  for (const c of cubes) if (c.state === 'fall' || c.state === 'tumble' || c.state === 'hop') drawCube(ctx, c, c.atlas, 1);
  for (const c of cubes) if (c.state === 'held' && !c.dipD) drawCube(ctx, c, c.atlas, 1);
  for (const g of carried) {
    const p = pointers.get(g.p); if (!p) continue;
    const x = p.x + g.ox + Math.sin(simT * 3 + g.ph) * 0.8, y = p.y - 34 + g.oy - g.oz * 0.4;
    ctx.fillStyle = g.cs; ctx.fillRect(x - 2.5, y - 2.2, 5, 4.4);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x - 1.8, y - 2, 2, 1);
  }
}

// ====================================================================
// 入力
// ====================================================================
function onDown(e) {
  e.preventDefault();
  audioInit();
  BGM.start(); BGM.noteInput();
  lastInput = simT; idleWiggle = 0;
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
  const v = toV(e);
  const p = { id: e.pointerId, x: v.x, y: v.y, sx: v.x, sy: v.y, t0: performance.now(), cube: null, pending: true };
  pointers.set(e.pointerId, p);
  // 近くの角砂糖をつかむ
  let best = null, bd = 64 * 64;
  for (const c of cubes) {
    if (c.state === 'held' || c.state === 'tumble' || c.state === 'gone') continue;
    const sy = c.Y - c.Z * CS;
    const dx = c.X - v.x, dy = sy - v.y;
    const dd = dx * dx + dy * dy;
    if (dd < bd) { bd = dd; best = c; }
  }
  if (best) { grabCube(best, p); return; }
  // 色砂糖の山なら ひとつまみ すくう
  if (TR.grains.length && heapAt(v.x, v.y) >= 0 && scoopAt(v.x, v.y, p)) return;
  // お皿の角砂糖
  const tp = plateTopPos();
  const dx = v.x - tp.X, dy = v.y - (tp.Y - tp.Z * CS * 0.6);
  if (dx * dx + dy * dy < 95 * 95) {
    const c = newCubeFromPlate(); c.state = 'held'; c.pointer = p.id; p.cube = c; p.pending = false; SFX.pick();
  }
}
function onMove(e) {
  const p = pointers.get(e.pointerId); if (!p) return;
  e.preventDefault();
  const v = toV(e); p.x = v.x; p.y = v.y;
  lastInput = simT;
  BGM.noteInput();
  if (p.pending) {
    const dx = p.x - p.sx, dy = p.y - p.sy;
    if (dx * dx + dy * dy > 16 * 16) {
      // どこからドラッグしても お皿から 角砂糖が とんでくる
      const c = newCubeFromPlate(); c.state = 'held'; c.pointer = p.id; p.cube = c; p.pending = false; SFX.pick();
    }
  }
}
function onUp(e) {
  const p = pointers.get(e.pointerId); if (!p) return;
  e.preventDefault();
  pointers.delete(e.pointerId);
  lastInput = simT;
  if (AU.ctx && AU.ctx.state === 'suspended') AU.ctx.resume();
  if (p.scoop) dropCarried(p.id, p.x, p.y);
  else if (p.cube && p.cube.state === 'held' && p.cube.pointer === p.id) releaseCube(p.cube);
  else if (p.pending) tapAt(p.x, p.y);
}
function tapAt(x, y) {
  for (const d of DRINKS) if (insideDip(d, x, y, 0.9)) {
    const ox = clamp(x - d.x, -d.rs * 0.6, d.rs * 0.6);
    addRipple(d.ripples, d.x + ox, d.surfY + clamp(y - d.surfY, -d.rs * SN * 0.5, d.rs * SN * 0.5), 26, 0.55);
    d.boost = Math.min(1.4, d.boost + 0.45);
    addStreak(d, streakColor(d, d.surf), 0.3, rand(0.3, 0.7), rand(0, 6.28));
    SFX.stir();
    return;
  }
  if (inEll(x, y, POND.cx, POND.cy - POND.lift, POND.rx, POND.ry)) {
    addRipple(pondRipples, x, y, 40, 0.5);
    SFX.stir();
  }
}
canvas.addEventListener('pointerdown', onDown, { passive: false });
canvas.addEventListener('pointermove', onMove, { passive: false });
canvas.addEventListener('pointerup', onUp, { passive: false });
canvas.addEventListener('pointercancel', onUp, { passive: false });
canvas.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
document.addEventListener('dblclick', e => e.preventDefault());

// ====================================================================
// 起動
// ====================================================================
function resize() {
  W = window.innerWidth; H = window.innerHeight;
  DPR = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  SC = Math.min(W / VW, H / VH);
  OX = (W - VW * SC) / 2; OY = (H - VH * SC) / 2;
  K = DPR * SC; BX = OX * DPR; BY = OY * DPR;
  VX0 = -OX / SC; VX1 = (W - OX) / SC; VY0 = -OY / SC; VY1 = (H - OY) / SC;
  buildTextures();
  for (const d of DRINKS) buildDrinkSprites(d);
  buildPondHi();
  buildBackground();
  for (const cr of crystals) if (cr.done) bakeCrystal(cr);
  for (const cr of tcrystals) if (cr.done) bakeCrystal(cr);
}
function setupDemo() {
  // はじめから 紅茶のふちに 角砂糖がひとつ のっていて、しみはじめている
  const c = new Cube(TEA.x, TEA.y, 80, qaxis(0, 0, 1, 0.35));
  cubes.push(c);
  c.drink = TEA; TEA.perch = c; c.state = 'perch';
  c.setQ(c.chooseDipQ()); c.qt = c.q.slice();
  positionOnDrink(c, TEA, 0, 0.1); c.X = c.pX; c.Y = c.pY; c.Z = c.pZ;
  findSources(c, TEA);
  for (let i = 0; i < 330; i++) soakStep(c, 0.006);
  c.computeW(); c.updateAtlas();
  // 飲みものには もう 少し 砂糖がとけている
  for (const d of DRINKS) for (let i = 0; i < 4; i++) addStreak(d, streakColor(d, d.surf), rand(0.12, 0.2), rand(0.25, 0.8), rand(0, 6.28));
  // 置きっぱなしの 白い角砂糖をひとつ
  const c2 = new Cube(300, 640, HALF, qaxis(0, 0, 1, -0.3));
  c2.state = 'rest'; cubes.push(c2);
}
let resizeT = 0;
window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(resize, 120); });
window.addEventListener('orientationchange', () => { clearTimeout(resizeT); resizeT = setTimeout(resize, 200); });

resize();
setupDemo();
let last = performance.now(), fpsAcc = 0, fpsN = 0, fps = 60;
function frame(ts) {
  requestAnimationFrame(frame);
  let dt = (ts - last) / 1000; last = ts;
  if (!(dt > 0)) dt = 1 / 60;
  dt = Math.min(dt, 0.05);
  fpsAcc += dt; fpsN++; if (fpsAcc > 1) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  let rem = dt * SPEED;
  while (rem > 1e-6) { const h = Math.min(rem, 1 / 30); update(h); rem -= h; }
  render();
}
requestAnimationFrame(frame);
document.addEventListener('visibilitychange', () => { last = performance.now(); });
document.addEventListener('visibilitychange', () => BGM.setHidden(document.hidden));

// テスト用の のぞき窓
window.__d04 = {
  get t() { return simT; }, get fps() { return fps; },
  pondImg() { return P.cv.toDataURL(); },
  pondInfo() { let sa = 0, ma = 0, ss = 0, ms = 0; for (let k = 0; k < PW * PH; k++) { sa += P.a[k]; ma = Math.max(ma, P.a[k]); ss += P.s[k]; ms = Math.max(ms, P.s[k]); } return { sa, ma, ss, ms }; },
  heapTop() { let b = -1, bh = 0; for (let c = 0; c < HM.length; c++) if (CT[c] === 0 && HM[c] > bh) { bh = HM[c]; b = c; } return b < 0 ? null : { x: cellX(b), y: cellY(b) - bh * LAYER * CS, h: bh }; },
  carried: () => carried.length,
  setSpeed(v) { SPEED = v; },
  stats() { return { t: simT, cubes: cubes.map(c => ({ s: c.state, W: +c.W.toFixed(2), X: c.X | 0, Y: c.Y | 0, Z: c.Z | 0 })), grains: grains.length, crystals: crystals.length, tcrystals: tcrystals.length, firstCrystalT, sugarIn: P.sugarIn, traces: TR.grains.length, heaps: heaps.length }; },
  drinks: DRINKS.map(d => ({ name: d.name, x: d.x, surfY: d.surfY, rimY: d.rimY })),
  pond: POND, plate: PLATE,
};
})();
