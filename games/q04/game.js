/* q04 — 冬の池すべり（文字なし・失敗なし）
 * ・ペンギンやうさぎをドラッグで押し出すと氷の上をツルッと滑る
 * ・池のふちの雪クッションにぶつかって止まる（池から落ちることはない）
 * ・滑った軌跡は白い筋になり、太陽で溶けて水たまり → 広がって乾き、染みが残る
 * ・夜になると水たまりは凍り、朝にまた溶ける
 * ・滑るたびに雪だるまの部品や飾りが集まり、雪だるまが完成すると動き出す
 */
(() => {
'use strict';

// ---------------------------------------------------------------- constants
const VW = 1400, VH = 1000, HORIZON = 250;
const P = { cx: 700, cy: 668, rx: 505, ry: 278 };
const CYCLE = 200;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- utils
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const easeOutBack = t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const easeInOut = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
function E(c, x, y, rx, ry, rot) { c.beginPath(); c.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot || 0, 0, TAU); }
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function star4(c, x, y, s) {
  c.beginPath();
  c.moveTo(x, y - s); c.quadraticCurveTo(x, y, x + s, y);
  c.quadraticCurveTo(x, y, x, y + s); c.quadraticCurveTo(x, y, x - s, y);
  c.quadraticCurveTo(x, y, x, y - s); c.closePath();
}
function star5(c, x, y, r, rot) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot - Math.PI / 2 + i * Math.PI / 5;
    const rr = i % 2 ? r * 0.46 : r;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    i ? c.lineTo(px, py) : c.moveTo(px, py);
  }
  c.closePath();
}

// ---------------------------------------------------------------- canvas
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
let CW = 1, CH = 1, DPR = 1, S = 1, OX = 0, OY = 0, dprCap = 2;
let VL = 0, VR = VW, VT = 0, VB = VH;
const bgCv = document.createElement('canvas');
const bgCtx = bgCv.getContext('2d');
const moundCv = document.createElement('canvas');
let skyClip = null;
function vTransform(c) { c.setTransform(DPR * S, 0, 0, DPR * S, DPR * OX, DPR * OY); }

// ---------------------------------------------------------------- state
let T = 0;                 // seconds since start
let dayT = 3;              // position in day cycle (starts at dawn)
let boostT = 0;            // sun tapped → stronger melt
let sunPop = 0;
let rainbowT = -100;
let lastInput = -100;
let everTouched = false;
let hintT = 1.2, hint = null;
let autoT = 2.2;
let safetyDone = false;
let birdT = 8;
let dripT = 0;
const env = { top: [0, 0, 0], bot: [0, 0, 0], dark: 0, stars: 0, sunX: 0, sunY: 999, sunE: -1, light: 0, freeze: 0, moonX: 0, moonY: 999, moonA: 0, aurora: 0 };

const critters = [], trails = [], frosts = [], chunks = [], parts = [], ripples = [], flyers = [], events = [];
const mounds = [], snowmen = [], trees = [], flakes = [], clouds = [], birds = [], fish = [], stars = [], shooting = [], skyGifts = [];

// ---------------------------------------------------------------- environment / day cycle
const SKYK = [
  [0,   [40, 52, 118],  [226, 160, 190], 0.36, 0.35],
  [12,  [104, 140, 212], [255, 204, 178], 0.12, 0.0],
  [26,  [86, 170, 236], [206, 236, 255], 0.0, 0],
  [128, [80, 160, 232], [212, 238, 255], 0.0, 0],
  [148, [92, 104, 190], [255, 170, 120], 0.08, 0],
  [160, [44, 48, 110],  [176, 104, 156], 0.32, 0.4],
  [172, [14, 20, 64],   [38, 58, 122],   0.55, 1],
  [190, [16, 24, 72],   [46, 70, 140],   0.55, 1],
  [200, [40, 52, 118],  [226, 160, 190], 0.36, 0.35],
];
function computeEnv() {
  const t = dayT;
  for (let k = 0; k < SKYK.length - 1; k++) {
    const a = SKYK[k], b = SKYK[k + 1];
    if (t >= a[0] && t <= b[0]) {
      const f = sstep(0, 1, (t - a[0]) / (b[0] - a[0]));
      env.top = mix(a[1], b[1], f); env.bot = mix(a[2], b[2], f);
      env.dark = lerp(a[3], b[3], f); env.stars = lerp(a[4], b[4], f);
      break;
    }
  }
  const p = (t - 4) / 150;
  if (p > -0.08 && p < 1.08) {
    const e = Math.sin(clamp(p, 0, 1) * Math.PI) - (p < 0 ? -p : p > 1 ? p - 1 : 0);
    env.sunE = e; env.sunX = 230 + p * 940; env.sunY = HORIZON + 55 - e * 245;
  } else { env.sunE = -1; env.sunY = HORIZON + 300; }
  env.light = clamp((env.sunE - 0.2) / 0.35, 0, 1);
  env.freeze = sstep(0.1, 0.35, env.dark);
  const mt = (t - 150 + CYCLE) % CYCLE;
  if (mt < 60) {
    const q = mt / 60;
    env.moonX = 1200 - q * 960; env.moonY = HORIZON + 40 - Math.sin(q * Math.PI) * 190;
    env.moonA = sstep(0, 8, mt) * sstep(60, 52, mt);
  } else env.moonA = 0;
  env.aurora = sstep(0.4, 0.54, env.dark);
}

// ---------------------------------------------------------------- landscape shape
const PEAKS = [[-120, 125, 220], [560, 128, 190], [800, 80, 150], [1030, 55, 130], [1210, 138, 200], [1540, 105, 220]];
function farY(x) {
  let y = 246;
  for (const p of PEAKS) { const d = (x - p[0]) / p[2]; y -= p[1] * Math.exp(-d * d); }
  return y + Math.sin(x * 0.05) * 2 + Math.sin(x * 0.13) * 1.2;
}
function nearY(x) { return 270 + Math.sin(x / 160 + 0.5) * 13 + Math.sin(x / 71 + 2) * 6; }

// ---------------------------------------------------------------- pond helpers
function pondQ(x, y, ax, ay) { const dx = (x - P.cx) / ax, dy = (y - P.cy) / ay; return dx * dx + dy * dy; }
function inPond(x, y) { return pondQ(x, y, P.rx - 10, P.ry - 6) < 1; }
function clampToPond(o, fr) {
  const ax = P.rx - 24 - fr, ay = P.ry - 16 - fr * 0.45;
  const dx = o.x - P.cx, dy = o.y - P.cy;
  const q = dx * dx / (ax * ax) + dy * dy / (ay * ay);
  if (q > 1) { const s = 1 / Math.sqrt(q); o.x = P.cx + dx * s; o.y = P.cy + dy * s; return true; }
  return false;
}
function randomPondPoint(m) {
  for (let i = 0; i < 50; i++) {
    const x = P.cx + rand(-1, 1) * (P.rx - m), y = P.cy + rand(-1, 1) * (P.ry - m * 0.6);
    if (pondQ(x, y, P.rx - m, P.ry - m * 0.6) < 1) return { x, y };
  }
  return { x: P.cx, y: P.cy };
}

// ---------------------------------------------------------------- water grid (puddles + stains)
const CELL = 6, GW = Math.ceil(VW / CELL), GH = Math.ceil(VH / CELL);
const water = new Float32Array(GW * GH), dw = new Float32Array(GW * GH), stain = new Float32Array(GW * GH), mask = new Uint8Array(GW * GH);
let gx0 = GW, gx1 = 0, gy0 = GH, gy1 = 0;
for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
  const x = (gx + 0.5) * CELL, y = (gy + 0.5) * CELL;
  if (pondQ(x, y, P.rx - 12, P.ry - 8) < 1) {
    mask[gy * GW + gx] = 1;
    gx0 = Math.min(gx0, gx); gx1 = Math.max(gx1, gx); gy0 = Math.min(gy0, gy); gy1 = Math.max(gy1, gy);
  }
}
const WK = 2;
const wCv = document.createElement('canvas'); wCv.width = GW * WK; wCv.height = GH * WK;
const wCtx = wCv.getContext('2d');
const wImg = wCtx.createImageData(GW * WK, GH * WK);
const FILM = 0.1;
let wetCells = [];
let waterAcc = 0, waterDirty = true;

function cellIdx(x, y) {
  const gx = Math.floor(x / CELL), gy = Math.floor(y / CELL);
  if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) return -1;
  return gy * GW + gx;
}
function waterAt(x, y) { const i = cellIdx(x, y); return i < 0 ? 0 : water[i]; }
const _wi = [], _ww = [];
function addWater(x, y, amt, rad) {
  if (!(amt > 0)) return;
  const cx = x / CELL - 0.5, cy = y / CELL - 0.5;
  const R = Math.ceil(rad), gxc = Math.round(cx), gyc = Math.round(cy);
  let tot = 0; _wi.length = 0; _ww.length = 0;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const gx = gxc + dx, gy = gyc + dy;
    if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) continue;
    const i = gy * GW + gx;
    if (!mask[i]) continue;
    const d2 = (gx - cx) * (gx - cx) + (gy - cy) * (gy - cy);
    if (d2 > (rad + 0.5) * (rad + 0.5)) continue;
    const w = 1 / (1 + d2);
    _wi.push(i); _ww.push(w); tot += w;
  }
  if (!tot) return;
  for (let k = 0; k < _wi.length; k++) water[_wi[k]] = Math.min(2, water[_wi[k]] + amt * _ww[k] / tot);
}
function takeWater(x, y, rad, frac) {
  const gxc = Math.round(x / CELL - 0.5), gyc = Math.round(y / CELL - 0.5), R = Math.ceil(rad);
  let got = 0;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const gx = gxc + dx, gy = gyc + dy;
    if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) continue;
    const i = gy * GW + gx;
    if (!mask[i] || water[i] <= 0) continue;
    const m = water[i] * frac; water[i] -= m; got += m;
  }
  return got;
}
function simWater(dt) {
  const liq = 1 - env.freeze;
  if (liq > 0.02) {
    const D = 0.2 * liq;
    for (let gy = gy0; gy <= gy1; gy++) {
      const row = gy * GW;
      for (let gx = gx0; gx <= gx1; gx++) dw[row + gx] = 0;
    }
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const i = gy * GW + gx;
        if (!mask[i]) continue;
        const hi = water[i] - FILM;
        let j = i + 1;
        if (mask[j]) {
          const hj = water[j] - FILM;
          if (hi > 0 || hj > 0) { const f = D * (Math.max(0, hi) - Math.max(0, hj)); dw[i] -= f; dw[j] += f; }
        }
        j = i + GW;
        if (mask[j]) {
          const hj = water[j] - FILM;
          if (hi > 0 || hj > 0) { const f = D * (Math.max(0, hi) - Math.max(0, hj)); dw[i] -= f; dw[j] += f; }
        }
      }
    }
    for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) { const i = gy * GW + gx; if (mask[i]) water[i] += dw[i]; }
  }
  const ev = (0.006 + 0.028 * env.light * (boostT > 0 ? 1.8 : 1)) * dt * liq;
  const sub = 0.0012 * dt * liq;
  const sd = 0.0017 * dt;
  wetCells = [];
  for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
    const i = gy * GW + gx;
    if (!mask[i]) continue;
    let w = water[i];
    if (w > 0) {
      w = w * (1 - ev) - sub; if (w < 0) w = 0; water[i] = w;
      if (w > 0.03) {
        stain[i] = Math.min(0.5, stain[i] + w * 0.05 * dt);
        if (w > 0.06 && wetCells.length < 700 && Math.random() < 0.3) wetCells.push(i);
      }
    }
    if (stain[i] > 0) stain[i] = Math.max(0, stain[i] - sd);
  }
}
const dispW = new Float32Array(GW * GH), dispS = new Float32Array(GW * GH), dispH = new Float32Array(GW * GH), tmpB = new Float32Array(GW * GH);
function blur2(src, dst) {
  // two passes of a separable [1 2 1] kernel → soft, round puddle edges
  const ax = Math.max(1, gx0 - 3), bx = Math.min(GW - 2, gx1 + 3), ay = Math.max(1, gy0 - 3), by = Math.min(GH - 2, gy1 + 3);
  let a = src;
  for (let pass = 0; pass < 2; pass++) {
    for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) { const i = y * GW + x; tmpB[i] = (a[i - 1] + 2 * a[i] + a[i + 1]) * 0.25; }
    for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) { const i = y * GW + x; dst[i] = (tmpB[i - GW] + 2 * tmpB[i] + tmpB[i + GW]) * 0.25; }
    a = dst;
  }
}
function renderWater() {
  blur2(water, dispW); blur2(stain, dispS);
  const ax = Math.max(2, gx0 - 3), bx = Math.min(GW - 3, gx1 + 3), ay = Math.max(2, gy0 - 3), by = Math.min(GH - 3, gy1 + 3);
  for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) { const i = y * GW + x; dispH[i] = clamp((dispW[i - GW - 1] - dispW[i + GW + 1]) * 7, -1, 1); }
  const d = wImg.data, fz = env.freeze, W2 = GW * WK;
  const sky = mix(env.top, env.bot, 0.5);
  for (let hy = ay * WK; hy < (by + 1) * WK; hy++) {
    const gyf = (hy + 0.5) / WK - 0.5, gy = Math.floor(gyf), fy = gyf - gy;
    for (let hx = ax * WK; hx < (bx + 1) * WK; hx++) {
      const gxf = (hx + 0.5) / WK - 0.5, gx = Math.floor(gxf), fx = gxf - gx;
      const i = gy * GW + gx, o = (hy * W2 + hx) * 4;
      const w00 = dispW[i], w10 = dispW[i + 1], w01 = dispW[i + GW], w11 = dispW[i + GW + 1];
      const s00 = dispS[i], s10 = dispS[i + 1], s01 = dispS[i + GW], s11 = dispS[i + GW + 1];
      if (w00 + w10 + w01 + w11 < 0.04 && s00 + s10 + s01 + s11 < 0.016) { d[o + 3] = 0; continue; }
      const w = (w00 * (1 - fx) + w10 * fx) * (1 - fy) + (w01 * (1 - fx) + w11 * fx) * fy;
      const s = (s00 * (1 - fx) + s10 * fx) * (1 - fy) + (s01 * (1 - fx) + s11 * fx) * fy;
      let r = 0, g = 0, b = 0, al = 0;
      const a = w <= 0.02 ? 0 : sstep(0.027, 0.042, w);
      const sa = Math.min(0.3, s * 0.55);
      if (a > 0) {
        const hl = (dispH[i] * (1 - fx) + dispH[i + 1] * fx) * (1 - fy) + (dispH[i + GW] * (1 - fx) + dispH[i + GW + 1] * fx) * fy;
        const deep = clamp((w - 0.08) / 0.45, 0, 1);
        const rim = 1 - sstep(0.045, 0.085, w);
        let lr = lerp(lerp(132, 70, deep), 78, rim * 0.7), lg = lerp(lerp(204, 148, deep), 150, rim * 0.7), lb = lerp(lerp(244, 226, deep), 222, rim * 0.7);
        lr = lerp(lr, sky[0], 0.18); lg = lerp(lg, sky[1], 0.18); lb = lerp(lb, sky[2], 0.18);
        if (hl > 0) { lr = lerp(lr, 255, hl * 0.85); lg = lerp(lg, 255, hl * 0.85); lb = lerp(lb, 255, hl * 0.85); }
        else { lr = lerp(lr, 50, -hl * 0.5); lg = lerp(lg, 110, -hl * 0.5); lb = lerp(lb, 190, -hl * 0.5); }
        let fr = lerp(236, 214, deep), fg = lerp(248, 238, deep), fb = 255;
        fr = lerp(fr, 128, rim * 0.75); fg = lerp(fg, 178, rim * 0.75); fb = lerp(fb, 228, rim * 0.75);
        if (hl > 0) { fr = lerp(fr, 255, hl); fg = lerp(fg, 255, hl); fb = 255; } else { fr = lerp(fr, 120, -hl * 0.6); fg = lerp(fg, 175, -hl * 0.6); }
        r = lerp(lr, fr, fz); g = lerp(lg, fg, fz); b = lerp(lb, fb, fz);
        al = a * lerp(0.84, 0.86, fz);
        if (sa > al) { r = lerp(r, 138, 0.5); g = lerp(g, 176, 0.5); b = lerp(b, 208, 0.5); al = sa; }
      } else if (sa > 0.004) {
        r = 138; g = 176; b = 208; al = sa;
      }
      d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = al * 255;
    }
  }
  wCtx.putImageData(wImg, 0, 0);
}
function wake(x, y, vx, vy) {
  const sp = Math.hypot(vx, vy);
  if (sp < 80) return;
  const moved = takeWater(x, y, 2, 0.22);
  if (moved <= 0.0005) return;
  const px = -vy / sp, py = vx / sp;
  addWater(x + px * 24 - vx / sp * 6, y + py * 16, moved * 0.5, 1.5);
  addWater(x - px * 24 - vx / sp * 6, y - py * 16, moved * 0.5, 1.5);
}

// ---------------------------------------------------------------- trails (white streaks)
function startTrail(c) {
  const t = { pts: [], w: c.tw, style: c.style, born: T, melt: 0, dmAcc: 0, done: false, seeds: [], acc: 0, next: rand(20, 45), cache: null, cacheN: 0 };
  trails.push(t);
  if (trails.length > 70) { // too many: hurry the oldest ones
    for (let i = 0; i < 6; i++) trails[i].melt = Math.max(trails[i].melt, 0.75);
  }
  return t;
}
function addTrailPoint(t, x, y) {
  const pts = t.pts;
  if (pts.length) {
    const l = pts[pts.length - 1];
    const dx = x - l.x, dy = y - l.y, d = Math.hypot(dx, dy);
    if (d < 8) return;
    const nx = -dy / d, ny = dx / d;
    if (pts.length === 1) { l.nx = nx; l.ny = ny; }
    pts.push({ x, y, nx, ny });
    t.acc += d;
    if (t.acc >= t.next) { t.seeds.push({ x, y, a: rand(2.7, 5.2) * t.w / 30 }); t.acc = 0; t.next = rand(45, 85); }
  } else pts.push({ x, y, nx: 0, ny: 1 });
}
function endTrail(t) { if (t) t.done = true; }
function trailPaths(t) {
  if (t.cache && t.cacheN === t.pts.length) return t.cache;
  const pts = t.pts;
  const main = new Path2D();
  main.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) main.lineTo(pts[i].x, pts[i].y);
  let L = null, R = null;
  if (t.style === 'double') {
    const o = t.w * 0.34;
    L = new Path2D(); R = new Path2D();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (i) { L.lineTo(p.x + p.nx * o, p.y + p.ny * o * 0.7); R.lineTo(p.x - p.nx * o, p.y - p.ny * o * 0.7); }
      else { L.moveTo(p.x + p.nx * o, p.y + p.ny * o * 0.7); R.moveTo(p.x - p.nx * o, p.y - p.ny * o * 0.7); }
    }
  }
  t.cache = { main, L, R }; t.cacheN = pts.length;
  return t.cache;
}
function updateTrails(dt) {
  const meltRate = env.light * (boostT > 0 ? 4 : 1) / 24;
  const crowd = trails.length > 34 ? (trails.length - 34) / 30 : 0;
  for (let i = trails.length - 1; i >= 0; i--) {
    const t = trails[i];
    const age = T - t.born;
    if (age > 3.5 && (t.done || age > 10)) {
      const extra = i < 10 ? crowd / 30 : 0;
      const dm = Math.min(1 - t.melt, (meltRate + extra) * dt);
      t.melt += dm; t.dmAcc += dm;
      if (env.light > 0.3 && t.pts.length > 2 && Math.random() < 0.035 * (boostT > 0 ? 3 : 1)) {
        const p = pick(t.pts);
        addP({ t: 'spark', x: p.x + rand(-6, 6), y: p.y, vx: 0, vy: -rand(15, 35), life: 0.9, max: 0.9, s: rand(3, 6), col: '255,255,255' });
      }
    }
    if (t.melt >= 1 && t.dmAcc <= 0) trails.splice(i, 1);
  }
  for (let i = frosts.length - 1; i >= 0; i--) {
    const f = frosts[i];
    if (T - f.born > 3) { const dm = Math.min(1 - f.melt, meltRate * 1.2 * dt); f.melt += dm; f.dmAcc += dm; }
    if (f.melt >= 1 && f.dmAcc <= 0) frosts.splice(i, 1);
  }
}
function flushTrailWater() {
  for (const t of trails) {
    if (t.dmAcc <= 0) continue;
    const dm = t.dmAcc; t.dmAcc = 0;
    for (const s of t.seeds) addWater(s.x, s.y, s.a * dm, 2.2);
    const lineAmt = 0.22 * t.w / 30 * dm;
    for (let k = 0; k < t.pts.length; k += 3) addWater(t.pts[k].x, t.pts[k].y, lineAmt, 1);
  }
  for (const f of frosts) {
    if (f.dmAcc <= 0) continue;
    addWater(f.x, f.y, 5 * f.dmAcc, 2.5); f.dmAcc = 0;
  }
}
function drawTrails() {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const t of trails) {
    if (t.pts.length < 2) continue;
    const m = t.melt;
    const a = Math.pow(1 - m, 0.8) * Math.min(1, (T - t.born) * 5);
    if (a < 0.01) continue;
    const pth = trailPaths(t);
    const wk = 1 - 0.45 * m;
    // groove shadow
    ctx.save(); ctx.translate(0, 2.5);
    ctx.strokeStyle = `rgba(110,160,210,${0.26 * a})`;
    if (t.style === 'double') { ctx.lineWidth = t.w * 0.2 * wk; ctx.stroke(pth.L); ctx.stroke(pth.R); }
    else { ctx.lineWidth = t.w * 0.42 * wk; ctx.stroke(pth.main); }
    ctx.restore();
    // soft wide frost
    ctx.strokeStyle = `rgba(255,255,255,${0.38 * a})`;
    ctx.lineWidth = t.w * wk;
    ctx.stroke(pth.main);
    // bright core (breaks into pieces while melting)
    if (m > 0.02) ctx.setLineDash([Math.max(2, 44 * (1 - m)), 3 + 34 * m]);
    ctx.strokeStyle = `rgba(255,255,255,${0.92 * a})`;
    if (t.style === 'double') { ctx.lineWidth = t.w * 0.17 * wk; ctx.stroke(pth.L); ctx.stroke(pth.R); }
    else { ctx.lineWidth = t.w * 0.3 * wk; ctx.stroke(pth.main); }
    ctx.setLineDash([]);
  }
  // frost flowers from taps
  for (const f of frosts) {
    const a = Math.pow(1 - f.melt, 0.8) * Math.min(1, (T - f.born) * 4);
    if (a < 0.01) continue;
    const grow = easeOutBack(clamp((T - f.born) / 0.5, 0, 1));
    ctx.save(); ctx.translate(f.x, f.y); ctx.scale(grow, grow * 0.62); ctx.rotate(f.rot);
    ctx.strokeStyle = `rgba(255,255,255,${0.9 * a})`; ctx.lineWidth = 4 * (1 - 0.4 * f.melt);
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const an = k * TAU / 6, cs = Math.cos(an), sn = Math.sin(an), r = f.r;
      ctx.moveTo(0, 0); ctx.lineTo(cs * r, sn * r);
      const bx = cs * r * 0.55, by = sn * r * 0.55;
      ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(an + 0.7) * r * 0.3, by + Math.sin(an + 0.7) * r * 0.3);
      ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(an - 0.7) * r * 0.3, by + Math.sin(an - 0.7) * r * 0.3);
    }
    ctx.stroke();
    ctx.restore();
  }
}

// ---------------------------------------------------------------- particles
function addP(o) { if (parts.length > 800) parts.splice(0, 50); parts.push(o); }
function burstSnow(x, y, n, spd, up) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), s = rand(0.3, 1) * spd;
    addP({ t: 'snow', x: x + rand(-10, 10), y: y + rand(-8, 8), vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6 - rand(0.4, 1) * (up || spd * 0.8), g: 900, gy: y + rand(10, 50), life: rand(0.8, 1.6), max: 1.6, s: rand(3, 7.5) });
  }
}
function burstSpark(x, y, n, col, spd) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), s = rand(0.3, 1) * (spd || 220);
    addP({ t: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, drag: 3, life: rand(0.5, 1.1), max: 1.1, s: rand(5, 11), col: col || '255,255,255' });
  }
}
const CONF = ['255,90,110', '255,210,60', '90,180,255', '200,125,255', '80,220,140', '255,150,70', '255,140,200'];
function burstConfetti(x, y, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(-Math.PI * 0.95, -Math.PI * 0.05), s = rand(250, 720);
    addP({ t: 'conf', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: 520, drag: 1.2, life: rand(1.8, 3), max: 3, s: rand(6, 11), rot: rand(0, TAU), vr: rand(-10, 10), col: pick(CONF) });
  }
}
function drops(x, y, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(-Math.PI * 0.9, -Math.PI * 0.1), s = rand(80, 260);
    addP({ t: 'drop', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: 1000, gy: y + rand(-4, 10), life: 0.8, max: 0.8, s: rand(2.5, 5) });
  }
}
function ripple(x, y, max, w) { if (ripples.length > 120) ripples.shift(); ripples.push({ x, y, r: 4, max: max || 40, life: 1, w: w || 2.2 }); }
function updateParticles(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt;
    if (p.life <= 0) { parts.splice(i, 1); continue; }
    if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; }
    if (p.g) p.vy += p.g * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.gy !== undefined && p.y > p.gy && p.vy > 0) {
      p.y = p.gy; p.vy = 0; p.vx *= 0.5;
      if (p.t === 'drop') { p.life = Math.min(p.life, 0.12); }
    }
    if (p.rot !== undefined) p.rot += p.vr * dt;
  }
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i];
    r.life -= dt * 1.2; r.r += (r.max - r.r) * Math.min(1, dt * 3.2);
    if (r.life <= 0) ripples.splice(i, 1);
  }
}
function drawRipples() {
  for (const r of ripples) {
    ctx.strokeStyle = `rgba(255,255,255,${0.75 * r.life})`;
    ctx.lineWidth = r.w;
    E(ctx, r.x, r.y, r.r, r.r * 0.45); ctx.stroke();
  }
}
function drawParticles() {
  for (const p of parts) {
    const a = clamp(p.life / p.max * 1.6, 0, 1);
    switch (p.t) {
      case 'snow':
        ctx.fillStyle = `rgba(255,255,255,${a})`; E(ctx, p.x, p.y, p.s, p.s); ctx.fill();
        break;
      case 'spark':
        ctx.fillStyle = `rgba(${p.col},${a})`; star4(ctx, p.x, p.y, p.s * (0.4 + 0.6 * a)); ctx.fill();
        break;
      case 'drop':
        ctx.fillStyle = `rgba(150,205,245,${a})`; E(ctx, p.x, p.y, p.s, p.s * 1.2); ctx.fill();
        break;
      case 'conf':
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = `rgba(${p.col},${a})`;
        if (p.s > 8.5) { star5(ctx, 0, 0, p.s, 0); ctx.fill(); } else ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        ctx.restore();
        break;
      case 'ring':
        ctx.strokeStyle = `rgba(${p.col},${a * 0.8})`; ctx.lineWidth = 5 * a;
        E(ctx, p.x, p.y, p.s * (1.2 - p.life / p.max) * 2, p.s * (1.2 - p.life / p.max) * 2 * (p.flat || 1)); ctx.stroke();
        break;
      case 'heart':
        ctx.fillStyle = `rgba(${p.col},${a})`; heart(ctx, p.x, p.y, p.s); ctx.fill();
        break;
    }
  }
}
function heart(c, x, y, s) {
  c.beginPath();
  c.moveTo(x, y + s * 0.9);
  c.bezierCurveTo(x - s * 1.4, y - s * 0.1, x - s * 0.7, y - s * 1.2, x, y - s * 0.45);
  c.bezierCurveTo(x + s * 0.7, y - s * 1.2, x + s * 1.4, y - s * 0.1, x, y + s * 0.9);
  c.closePath();
}

// ---------------------------------------------------------------- audio (synthesized, no files)
let AC = null, MG = null, NB = null;
let COMP = null; // Lyria 追加音源用に comp への参照を保持（DESIGN_q04）
function unlockAudio() {
  try {
    if (!AC) {
      const A = window.AudioContext || window.webkitAudioContext;
      if (!A) return;
      AC = new A();
      const comp = AC.createDynamicsCompressor();
      COMP = comp;
      MG = AC.createGain(); MG.gain.value = 0.6;
      MG.connect(comp); comp.connect(AC.destination);
      NB = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
      const d = NB.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const b = AC.createBufferSource(); b.buffer = AC.createBuffer(1, 1, 22050); b.connect(AC.destination); b.start(0);
      initMusic();
    }
    if (AC.state === 'suspended') AC.resume();
  } catch (e) { /* no audio */ }
}
// ---------------------------------------------------------------- Lyria 4 追加音源（DESIGN_q04）
// 既存の MG / sfx には触れず、追加バスを MG と並列に COMP へ合流させる。
const MUS = { ready: false, buf: {}, ev: [], sfx1Start: -1e9, sceneOn: false };
function mGain(v) { const g = AC.createGain(); g.gain.value = v; return g; }
function initMusic() {
  if (MUS.ready || !AC || !COMP) return;
  MUS.ready = true;
  MUS.duck = mGain(1); MUS.duck.connect(COMP);
  MUS.slideGain = mGain(1); MUS.slideGain.connect(MUS.duck);
  MUS.bgmGain = mGain(0); MUS.bgmGain.connect(MUS.slideGain);
  MUS.sceneGain = mGain(0); MUS.sceneGain.connect(MUS.slideGain);
  MUS.stinger = mGain(1); MUS.stinger.connect(COMP);
  MUS.sfx1Gain = mGain(0.11); MUS.sfx1Gain.connect(MUS.stinger);
  MUS.sfx2Gain = mGain(0.10); MUS.sfx2Gain.connect(MUS.stinger);
  const files = { bgm: 'audio/q04_bgm.mp3', scene: 'audio/q04_scene.mp3', sfx1: 'audio/q04_sfx1.mp3', sfx2: 'audio/q04_sfx2.mp3' };
  for (const k in files) {
    fetch(files[k]).then(r => r.arrayBuffer()).then(ab => AC.decodeAudioData(ab)).then(buf => {
      MUS.buf[k] = buf;
      if (k === 'bgm') startBgmLoop();
    }).catch(() => {});
  }
}
function startBgmLoop() {
  if (MUS.bgmSrc || !MUS.buf.bgm) return;
  const s = AC.createBufferSource();
  s.buffer = MUS.buf.bgm; s.loop = true; s.connect(MUS.bgmGain); s.start();
  MUS.bgmSrc = s;
}
function musDuck(val, att, hold, rel) {
  if (!MUS.ready) return;
  MUS.ev.push({ val, until: AC.currentTime + hold, rel, att });
  applyMusDuck();
  setTimeout(applyMusDuck, (hold + rel * 4 + 0.1) * 1000);
}
function applyMusDuck() {
  if (!MUS.duck) return;
  const now = AC.currentTime;
  MUS.ev = MUS.ev.filter(e => now < e.until + e.rel * 4);
  let target = 1, tau = 0.23;
  for (const e of MUS.ev) if (now < e.until && e.val < target) { target = e.val; tau = Math.max(0.01, e.att / 3); }
  if (target === 1) { let rel = 0.7; for (const e of MUS.ev) rel = Math.max(rel, e.rel); tau = rel / 3; }
  MUS.duck.gain.setTargetAtTime(target, now, tau);
}
function playSfx1() {
  if (!MUS.ready || !MUS.buf.sfx1) return;
  const now = AC.currentTime;
  if (MUS.sfx2Src && MUS.sfx2Fade) { // 再生中の sfx2 は 0.2秒で引っ込めて本音を優先
    const fg = MUS.sfx2Fade, os = MUS.sfx2Src;
    fg.gain.cancelScheduledValues(now);
    fg.gain.setTargetAtTime(0, now, 0.07);
    try { os.stop(now + 0.3); } catch (e) {}
    MUS.sfx2Src = null;
  }
  const s = AC.createBufferSource();
  s.buffer = MUS.buf.sfx1; s.connect(MUS.sfx1Gain); s.start(now);
  MUS.sfx1Src = s; MUS.sfx1Start = now;
  musDuck(0.12, 0.05, 7.5, 1.4);
}
function playSfx2() {
  if (!MUS.ready || !MUS.buf.sfx2) return;
  const now = AC.currentTime;
  if (now - MUS.sfx1Start < 5.0) return; // 雪だるま完成のご褒美を守る
  musDuck(0.15, 0.04, 7.2, 1.2);
  const fg = mGain(1); fg.connect(MUS.sfx2Gain);
  const s = AC.createBufferSource();
  s.buffer = MUS.buf.sfx2; s.connect(fg);
  s.start(now + 0.35); // 既存 sfx.sun()（V）を先に聴かせ、C（I）へ解決
  MUS.sfx2Src = s; MUS.sfx2Fade = fg;
}
function updateMusic() {
  if (!MUS.ready) return;
  const nightMix = sstep(0.28, 0.48, env.dark);
  const t = AC.currentTime;
  MUS.bgmGain.gain.setTargetAtTime(0.055 * (1 - nightMix), t, 0.1);
  MUS.sceneGain.gain.setTargetAtTime(0.065 * nightMix, t, 0.1);
  if (nightMix > 0.01 && !MUS.sceneOn && MUS.buf.scene) {
    const s = AC.createBufferSource();
    s.buffer = MUS.buf.scene; s.loop = true; s.connect(MUS.sceneGain); s.start();
    MUS.sceneSrc = s; MUS.sceneOn = true;
  } else if (nightMix <= 0.001 && MUS.sceneOn) {
    try { MUS.sceneSrc.stop(); } catch (e) {}
    MUS.sceneSrc = null; MUS.sceneOn = false;
  }
  let sliding = false;
  for (const c of critters) {
    const sp = c.grab ? Math.hypot(c.gvx, c.gvy) : c.speed;
    if (sp > 120) { sliding = true; break; }
  }
  const target = sliding ? 0.65 : 1;
  if (target !== MUS._slideT) {
    MUS._slideT = target;
    MUS.slideGain.gain.setTargetAtTime(target, t, sliding ? 0.027 : 0.15);
  }
}

const lastS = {};
function can(name, gap) { const n = performance.now() / 1000; if ((lastS[name] || 0) + gap > n) return false; lastS[name] = n; return true; }
function tone(f, d, o) {
  if (!AC || AC.state !== 'running') return;
  o = o || {};
  const t = AC.currentTime + (o.at || 0);
  const osc = AC.createOscillator(), g = AC.createGain();
  osc.type = o.type || 'sine';
  osc.frequency.setValueAtTime(f, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + d);
  const v = o.v || 0.2, at = o.attack || 0.006;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + at);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  osc.connect(g); g.connect(MG);
  osc.start(t); osc.stop(t + d + 0.05);
}
function noise(d, o) {
  if (!AC || AC.state !== 'running') return;
  o = o || {};
  const t = AC.currentTime + (o.at || 0);
  const src = AC.createBufferSource(); src.buffer = NB; src.loop = true;
  const flt = AC.createBiquadFilter(); flt.type = o.type || 'bandpass'; flt.Q.value = o.q || 1;
  flt.frequency.setValueAtTime(o.f || 1000, t);
  if (o.to) flt.frequency.exponentialRampToValueAtTime(o.to, t + d);
  const g = AC.createGain();
  const v = o.v || 0.2, at = o.attack || 0.01;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + at);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  src.connect(flt); flt.connect(g); g.connect(MG);
  src.start(t, Math.random() * 0.5); src.stop(t + d + 0.05);
}
const NOTES = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.7, 1318.5];
const sfx = {
  slide(sp) { if (!can('slide', 0.08)) return; const k = clamp(sp / 1400, 0.2, 1); noise(0.55 + k * 0.6, { type: 'bandpass', f: 2600, to: 700, q: 0.7, v: 0.07 + k * 0.1, attack: 0.03 }); tone(420 + k * 300, 0.22, { v: 0.06, to: 900 + k * 500 }); },
  poof(k) { if (!can('poof', 0.06)) return; noise(0.32, { type: 'lowpass', f: 1300, to: 180, v: 0.12 + 0.18 * clamp(k, 0, 1), attack: 0.005 }); tone(180, 0.18, { v: 0.06 * clamp(k, 0.3, 1), to: 90 }); },
  bonk() { if (!can('bonk', 0.08)) return; tone(330, 0.16, { type: 'triangle', v: 0.16, to: 220 }); tone(660, 0.12, { v: 0.05 }); },
  pick() { if (!can('pick', 0.05)) return; tone(620, 0.14, { v: 0.14, to: 980 }); },
  pop() { if (!can('pop', 0.04)) return; tone(760, 0.13, { v: 0.14, to: 1400 }); },
  chime(i) { const f = NOTES[((i % 8) + 8) % 8]; tone(f, 0.9, { v: 0.16 }); tone(f * 2, 0.6, { v: 0.05 }); tone(f * 3.01, 0.3, { v: 0.025 }); },
  fanfare() { [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) => { tone(f, 0.8, { type: 'triangle', v: 0.13, at: i * 0.11 }); tone(f * 2, 0.5, { v: 0.04, at: i * 0.11 }); }); },
  splash() { if (!can('splash', 0.12)) return; noise(0.28, { type: 'highpass', f: 1800, v: 0.11 }); tone(280, 0.1, { v: 0.06, to: 700 }); },
  sun() { [783.99, 987.77, 1174.7, 1567.98, 1975.5].forEach((f, i) => tone(f, 0.7, { v: 0.09, at: i * 0.06 })); },
  jingle() { if (!can('jingle', 0.15)) return; [1568, 1760, 2093, 1760].forEach((f, i) => tone(f, 0.35, { v: 0.06, at: i * 0.05 })); },
  drip() { if (!can('drip', 0.5)) return; tone(rand(1100, 1600), 0.09, { v: 0.035, to: rand(1800, 2400) }); },
  ting() { if (!can('ting', 0.08)) return; tone(rand(1800, 2400), 0.5, { v: 0.07 }); },
  hello() { tone(500, 0.18, { type: 'triangle', v: 0.12, to: 800 }); tone(800, 0.25, { type: 'triangle', v: 0.12, at: 0.16, to: 1100 }); },
};

// ---------------------------------------------------------------- critters
const TYPES = {
  penguin: { r: 46, fr: 38, mass: 1.2, tw: 30, style: 'single', cap: 2.03 },
  rabbit:  { r: 42, fr: 34, mass: 0.9, tw: 26, style: 'double', cap: 2.02 },
  chick:   { r: 34, fr: 29, mass: 0.7, tw: 22, style: 'single', cap: 2.05 },
  bear:    { r: 48, fr: 40, mass: 1.5, tw: 30, style: 'double', cap: 2.12 },
  seal:    { r: 46, fr: 40, mass: 1.2, tw: 40, style: 'single', cap: 1.32 },
};
const NEW_FRIENDS = ['chick', 'bear', 'seal'];
function makeCritter(type, x, y) {
  const d = TYPES[type];
  return {
    type, x, y, vx: 0, vy: 0, r: d.r, fr: d.fr, mass: d.mass, tw: d.tw, style: d.style, capY: d.cap,
    face: Math.random() < 0.5 ? -1 : 1, grab: null, gvx: 0, gvy: 0, windup: 0, pv: null,
    pushed: false, dist: 0, trail: null, cap: 0, sq: 0, sqv: 0, hop: 0, hopV: 0, lean: 0, belly: 0,
    blink: rand(1, 4), blinkT: 0, walk: false, walkT: rand(1, 3), wdx: 0, wdy: 0, anim: rand(0, 10),
    joy: 0, spawnT: T, splashT: 0, speed: 0,
  };
}
function launch(c, vx, vy, auto) {
  c.auto = !!auto;
  c.vx = vx; c.vy = vy; c.pushed = true; c.walk = false; c.windup = 0; c.joy = 1;
  if (Math.abs(vx) > 20) c.face = Math.sign(vx);
  c.sqv += 2.2;
  const sp = Math.hypot(vx, vy);
  sfx.slide(sp);
  burstSnow(c.x - vx / sp * 20, c.y, 6, 160, 120);
}
function updateCritter(c, dt) {
  c.anim += dt;
  c.blink -= dt; if (c.blink < 0) { c.blinkT = 0.13; c.blink = rand(2, 5); }
  if (c.blinkT > 0) c.blinkT -= dt;
  if (c.hop > 0 || c.hopV > 0) {
    c.hopV -= 2100 * dt; c.hop += c.hopV * dt;
    if (c.hop <= 0) { c.hop = 0; if (c.hopV < -150) c.sqv -= Math.min(3, -c.hopV * 0.004); c.hopV = 0; }
  }
  c.sqv += (-c.sq * 300 - c.sqv * 15) * dt; c.sq += c.sqv * dt;
  c.joy = Math.max(0, c.joy - dt * 0.45);
  if (c.cap > 0) c.cap = Math.max(0, c.cap - dt * 0.05);

  if (c.grab) {
    const g = c.grab;
    g.ox *= Math.exp(-dt * 5); g.oy *= Math.exp(-dt * 5);
    const o = { x: g.px + g.ox, y: g.py + g.oy };
    clampToPond(o, c.fr);
    const k = Math.min(1, dt * 22);
    const nx = c.x + (o.x - c.x) * k, ny = c.y + (o.y - c.y) * k;
    c.gvx = (nx - c.x) / dt; c.gvy = (ny - c.y) / dt;
    c.x = nx; c.y = ny; c.vx = 0; c.vy = 0;
    if (Math.abs(c.gvx) > 40) c.face = Math.sign(c.gvx);
    c.lean = lerp(c.lean, clamp(c.gvx / 2600, -0.3, 0.3), Math.min(1, dt * 10));
    c.belly = lerp(c.belly, 0, Math.min(1, dt * 8));
    c.speed = Math.hypot(c.gvx, c.gvy);
    if (c.cap > 0.05) { burstSnow(c.x, c.y - c.r * c.capY, Math.round(c.cap * 10), 150, 200); c.cap = 0; }
    return;
  }
  if (c.windup > 0) {
    c.windup -= dt;
    c.sq = lerp(c.sq, -0.15, Math.min(1, dt * 12)); c.sqv = 0;
    c.lean = Math.sin(c.anim * 40) * 0.05;
    if (c.windup <= 0 && c.pv) { launch(c, c.pv.x, c.pv.y, c.pv.auto); c.pv = null; }
    return;
  }
  const sp = Math.hypot(c.vx, c.vy);
  if (sp > 0) {
    const w = waterAt(c.x, c.y);
    let k = 0.3;
    if (w > 0.04) k = env.freeze > 0.5 ? 0.14 : 0.95;
    let ns = sp * Math.exp(-k * dt) - 20 * dt;
    if (ns < 0) ns = 0;
    c.vx *= ns / sp; c.vy *= ns / sp;
  }
  c.x += c.vx * dt; c.y += c.vy * dt;
  const sp2 = Math.hypot(c.vx, c.vy);
  c.speed = sp2;
  if (sp2 > 40) { if (c.vx > 15) c.face = 1; else if (c.vx < -15) c.face = -1; c.walk = false; }
  const bellyType = c.type === 'penguin' || c.type === 'chick';
  c.belly = lerp(c.belly, bellyType && sp2 > 260 ? 1 : 0, Math.min(1, dt * 6));
  c.lean = lerp(c.lean, sp2 > 140 ? c.face * clamp(sp2 / 2200, 0, 0.28) : 0, Math.min(1, dt * 8));
  if (sp2 < 20) {
    c.walkT -= dt;
    if (c.walkT <= 0) {
      if (c.walk) { c.walk = false; c.walkT = rand(1.2, 3.5); }
      else {
        const a = rand(0, TAU);
        c.wdx = Math.cos(a); c.wdy = Math.sin(a) * 0.75; c.walk = true; c.walkT = rand(0.8, 1.8);
        if (Math.abs(c.wdx) > 0.2) c.face = Math.sign(c.wdx);
      }
    }
    if (c.walk) { c.x += c.wdx * 38 * dt; c.y += c.wdy * 38 * dt; }
  }
}
function rimCollide(c) {
  const ax = P.rx - 24 - c.fr, ay = P.ry - 16 - c.fr * 0.45;
  const dx = c.x - P.cx, dy = c.y - P.cy;
  const q = dx * dx / (ax * ax) + dy * dy / (ay * ay);
  if (q <= 1) return;
  const s = 1 / Math.sqrt(q);
  c.x = P.cx + dx * s; c.y = P.cy + dy * s;
  let nx = dx / (ax * ax), ny = dy / (ay * ay);
  const nl = Math.hypot(nx, ny); nx /= nl; ny /= nl;
  c.walk = false;
  if (c.grab) return;
  const vn = c.vx * nx + c.vy * ny;
  if (vn <= 0) return;
  const tx = -ny, ty = nx, vt = c.vx * tx + c.vy * ty;
  const nvn = -vn * 0.15, nvt = vt * 0.3;
  c.vx = nvn * nx + nvt * tx; c.vy = nvn * ny + nvt * ty;
  if (vn > 50) cushionHit(c, c.x + nx * c.fr, c.y + ny * c.fr * 0.5, nx, ny, vn);
}
function cushionHit(c, x, y, nx, ny, vn) {
  const pow = clamp(vn / 900, 0.1, 1.4);
  let best = null, bd = 1e9;
  for (const m of mounds) { const d = (m.x - x) * (m.x - x) + (m.y - y) * (m.y - y); if (d < bd) { bd = d; best = m; } }
  if (best) {
    best.sqv += pow * 6; best.dent = Math.min(1, best.dent + pow * 0.4);
    for (const m of mounds) {
      if (m === best) continue;
      const d = Math.hypot(m.x - best.x, m.y - best.y);
      if (d < 120) { m.sqv += pow * 2.5 * (1 - d / 120); m.dent = Math.min(1, m.dent + pow * 0.12 * (1 - d / 120)); }
    }
  }
  c.cap = Math.min(1, c.cap + pow * 0.75);
  c.sqv -= pow * 4; c.joy = 1;
  burstSnow(x, y - 25, Math.round(10 + pow * 24), 200 + pow * 200, 250 + pow * 250);
  if (pow > 0.35) {
    const n = randi(1, pow > 0.8 ? 4 : 2);
    for (let i = 0; i < n; i++) spawnChunk(x - nx * 26, y - ny * 14, -nx * rand(90, 280) + rand(-80, 80), -ny * rand(60, 200) + rand(-60, 60), rand(6, 11.5));
  }
  sfx.poof(pow);
}
function collideAll() {
  for (let it = 0; it < 2; it++) {
    for (let i = 0; i < critters.length; i++) for (let j = i + 1; j < critters.length; j++) {
      const a = critters[i], b = critters[j];
      let dx = b.x - a.x, dy = b.y - a.y;
      const min = a.fr + b.fr;
      if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
      let d = Math.hypot(dx, dy);
      if (d >= min) continue;
      if (d < 0.01) { dx = rand(-1, 1); dy = rand(-1, 1); d = Math.hypot(dx, dy); }
      const nx = dx / d, ny = dy / d;
      const ia = a.grab ? 0 : 1 / a.mass, ib = b.grab ? 0 : 1 / b.mass, isum = ia + ib;
      if (isum === 0) continue;
      const ov = min - d;
      a.x -= nx * ov * ia / isum; a.y -= ny * ov * ia / isum;
      b.x += nx * ov * ib / isum; b.y += ny * ov * ib / isum;
      if (it > 0) continue;
      const avx = a.grab ? a.gvx : a.vx, avy = a.grab ? a.gvy : a.vy;
      const bvx = b.grab ? b.gvx : b.vx, bvy = b.grab ? b.gvy : b.vy;
      const rv = (bvx - avx) * nx + (bvy - avy) * ny;
      if (rv < 0) {
        const jimp = -1.85 * rv / isum;
        if (!a.grab) { a.vx -= jimp * nx * ia; a.vy -= jimp * ny * ia; }
        if (!b.grab) { b.vx += jimp * nx * ib; b.vy += jimp * ny * ib; }
        if (-rv > 110) bonk(a, b, (a.x + b.x) / 2, (a.y + b.y) / 2 - Math.max(a.r, b.r) * 1.1);
      }
    }
  }
}
function bonk(a, b, x, y) {
  for (const c of [a, b]) {
    if (c.grab) continue;
    c.pushed = true; c.walk = false; c.windup = 0; c.joy = 1; c.sqv -= 2.5;
    c.hopV = Math.max(c.hopV, 220);
  }
  burstSpark(x, y, 8, '255,240,150', 260);
  sfx.bonk();
}
function afterPhysics(c, dt) {
  rimCollide(c);
  const moving = c.grab ? Math.hypot(c.gvx, c.gvy) : c.speed;
  if (moving > 75) {
    if (!c.trail) c.trail = startTrail(c);
    addTrailPoint(c.trail, c.x, c.y + 1);
    if (c.trail.pts.length > 240) { endTrail(c.trail); c.trail = startTrail(c); addTrailPoint(c.trail, c.x, c.y + 1); }
    c.dist += moving * dt;
  } else if (c.trail) { endTrail(c.trail); c.trail = null; }
  // puddles: splash + wake
  if (moving > 90 && env.freeze < 0.5) {
    const w = waterAt(c.x, c.y);
    if (w > 0.03) {
      wake(c.x, c.y, c.grab ? c.gvx : c.vx, c.grab ? c.gvy : c.vy);
      c.splashT -= dt;
      if (c.splashT <= 0) { c.splashT = 0.08; ripple(c.x + rand(-10, 10), c.y + 3, rand(24, 38)); drops(c.x, c.y - 4, 3); sfx.splash(); }
    }
  }
  // push snow chunks
  for (const k of chunks) {
    const dx = k.x - c.x, dy = k.y - c.y, d = Math.hypot(dx, dy), m = c.fr * 0.85 + k.r;
    if (d < m && d > 0.01) {
      const nx = dx / d, ny = dy / d;
      k.x = c.x + nx * m; k.y = c.y + ny * m;
      const vx = c.grab ? c.gvx : c.vx, vy = c.grab ? c.gvy : c.vy;
      const push = Math.max(60, (vx * nx + vy * ny) * 1.3);
      k.vx = nx * push; k.vy = ny * push;
    }
  }
  if (c.pushed && !c.grab && c.windup <= 0 && c.speed < 25) {
    c.pushed = false;
    if (c.dist > 70 && !(c.auto && prog.done >= 1 && Math.random() < 0.6)) giveReward(c);
    c.auto = false;
    c.dist = 0; c.hopV = 430; c.joy = 1;
  }
}

// --- drawing critters
function drawEyes(cx, cy, sp, sz, ex) {
  if (ex.happy) {
    ctx.strokeStyle = '#1d2233'; ctx.lineWidth = sz * 0.55; ctx.lineCap = 'round';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + s * sp, cy + sz * 0.45, sz * 0.8, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
  } else if (ex.blink) {
    ctx.strokeStyle = '#1d2233'; ctx.lineWidth = sz * 0.5; ctx.lineCap = 'round';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + s * sp - sz * 0.7, cy); ctx.lineTo(cx + s * sp + sz * 0.7, cy); ctx.stroke(); }
  } else {
    ctx.fillStyle = '#1d2233';
    for (const s of [-1, 1]) { E(ctx, cx + s * sp, cy, sz * 0.82, sz); ctx.fill(); }
    ctx.fillStyle = '#fff';
    for (const s of [-1, 1]) { E(ctx, cx + s * sp + sz * 0.25, cy - sz * 0.38, sz * 0.32, sz * 0.32); ctx.fill(); }
  }
}
function cheeks(cx, cy, sp, r) {
  ctx.fillStyle = 'rgba(255,128,160,0.5)';
  E(ctx, cx - sp, cy, r, r * 0.62); ctx.fill(); E(ctx, cx + sp, cy, r, r * 0.62); ctx.fill();
}
function scarfBand(y, w, col, r, f, sp) {
  ctx.fillStyle = col;
  E(ctx, 0, y, w, r * 0.13); ctx.fill();
  ctx.save(); ctx.translate(-f * w * 0.55, y + r * 0.05);
  ctx.rotate(-f * (0.25 + clamp(sp / 900, 0, 1) * 1.0) + Math.sin(T * 9) * 0.08 * clamp(sp / 600, 0, 1));
  ctx.fillRect(-r * 0.09, 0, r * 0.18, r * 0.42);
  ctx.restore();
}
function drawPenguin(c, r, ex) {
  const f = c.face, k = ex.flap;
  ctx.fillStyle = '#ff9b2f';
  E(ctx, -r * 0.3, -r * 0.05, r * 0.26, r * 0.12); ctx.fill(); E(ctx, r * 0.3, -r * 0.05, r * 0.26, r * 0.12); ctx.fill();
  ctx.fillStyle = '#252d48';
  for (const s of [-1, 1]) {
    ctx.save(); ctx.translate(s * r * 0.78, -r * 1.05);
    ctx.rotate(s * (0.3 + k * 0.5 + k * Math.sin(c.anim * 16 + s) * 0.35));
    E(ctx, 0, r * 0.33, r * 0.17, r * 0.42); ctx.fill(); ctx.restore();
  }
  ctx.fillStyle = '#2c3554'; E(ctx, 0, -r * 1.02, r * 0.88, r * 1.04); ctx.fill();
  const bx = f * r * 0.07;
  ctx.fillStyle = '#ffffff';
  E(ctx, bx, -r * 0.8, r * 0.64, r * 0.76); ctx.fill();
  E(ctx, bx - r * 0.2, -r * 1.42, r * 0.3, r * 0.3); ctx.fill();
  E(ctx, bx + r * 0.2, -r * 1.42, r * 0.3, r * 0.3); ctx.fill();
  // tuft
  ctx.strokeStyle = '#2c3554'; ctx.lineWidth = r * 0.08; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -r * 2.0); ctx.quadraticCurveTo(r * 0.12, -r * 2.25, r * 0.22, -r * 2.15); ctx.stroke();
  drawEyes(bx, -r * 1.45, r * 0.2, r * 0.1, ex);
  ctx.fillStyle = '#ffa630'; E(ctx, bx + f * r * 0.03, -r * 1.26, r * 0.15, r * 0.085); ctx.fill();
  if (ex.happy) { ctx.fillStyle = '#e8822a'; E(ctx, bx + f * r * 0.03, -r * 1.19, r * 0.1, r * 0.05); ctx.fill(); }
  cheeks(bx, -r * 1.26, r * 0.42, r * 0.1);
}
function drawChick(c, r, ex) {
  const f = c.face, k = ex.flap;
  ctx.fillStyle = '#ff9b2f';
  E(ctx, -r * 0.3, -r * 0.05, r * 0.25, r * 0.12); ctx.fill(); E(ctx, r * 0.3, -r * 0.05, r * 0.25, r * 0.12); ctx.fill();
  ctx.fillStyle = '#9aa3b6';
  for (const s of [-1, 1]) {
    ctx.save(); ctx.translate(s * r * 0.8, -r * 0.95);
    ctx.rotate(s * (0.4 + k * 0.6 + k * Math.sin(c.anim * 18 + s) * 0.4));
    E(ctx, 0, r * 0.25, r * 0.16, r * 0.34); ctx.fill(); ctx.restore();
  }
  ctx.fillStyle = '#b4bccc';
  E(ctx, 0, -r * 0.92, r * 0.92, r * 0.92); ctx.fill();
  for (let i = 0; i < 9; i++) { const a = Math.PI * 0.15 + i * Math.PI * 0.09; E(ctx, Math.cos(a) * r * 0.88, -r * 0.92 + Math.sin(a) * r * 0.85, r * 0.13, r * 0.13); ctx.fill(); }
  const bx = f * r * 0.06;
  ctx.fillStyle = '#2a2e3d'; E(ctx, bx * 0.5, -r * 1.55, r * 0.66, r * 0.55); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-r * 0.05, -r * 2.02); ctx.quadraticCurveTo(r * 0.1, -r * 2.35, r * 0.25, -r * 2.15); ctx.lineWidth = r * 0.1; ctx.strokeStyle = '#2a2e3d'; ctx.stroke();
  ctx.fillStyle = '#ffffff';
  E(ctx, bx - r * 0.2, -r * 1.48, r * 0.27, r * 0.28); ctx.fill();
  E(ctx, bx + r * 0.2, -r * 1.48, r * 0.27, r * 0.28); ctx.fill();
  E(ctx, bx, -r * 1.36, r * 0.3, r * 0.18); ctx.fill();
  drawEyes(bx, -r * 1.52, r * 0.2, r * 0.105, ex);
  ctx.fillStyle = '#3a3d4a'; E(ctx, bx + f * r * 0.03, -r * 1.34, r * 0.1, r * 0.06); ctx.fill();
  cheeks(bx, -r * 1.33, r * 0.36, r * 0.1);
}
function drawRabbit(c, r, ex) {
  const f = c.face, fur = '#f4dbb6', inner = '#f8a7ba', belly = '#fff6ea', ol = '#caa77c';
  ctx.lineWidth = r * 0.05; ctx.strokeStyle = ol;
  ctx.fillStyle = belly;
  E(ctx, -r * 0.34, -r * 0.06, r * 0.3, r * 0.13); ctx.fill(); ctx.stroke();
  E(ctx, r * 0.34, -r * 0.06, r * 0.3, r * 0.13); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffffff'; E(ctx, -f * r * 0.7, -r * 0.5, r * 0.2, r * 0.2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = fur; E(ctx, 0, -r * 0.72, r * 0.74, r * 0.72); ctx.fill(); ctx.stroke();
  ctx.fillStyle = belly; E(ctx, f * r * 0.06, -r * 0.62, r * 0.46, r * 0.5); ctx.fill();
  for (const s of [-1, 1]) {
    ctx.save(); ctx.translate(s * r * 0.25, -r * 1.92);
    ctx.rotate(s * 0.16 + ex.earBlow + Math.sin(c.anim * 3 + s) * 0.05);
    ctx.fillStyle = fur; E(ctx, 0, -r * 0.55, r * 0.2, r * 0.6); ctx.fill(); ctx.stroke();
    ctx.fillStyle = inner; E(ctx, 0, -r * 0.5, r * 0.1, r * 0.45); ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = fur; E(ctx, 0, -r * 1.55, r * 0.62, r * 0.54); ctx.fill(); ctx.stroke();
  scarfBand(-r * 1.07, r * 0.52, '#ff5b6e', r, f, c.speed);
  const bx = f * r * 0.08;
  drawEyes(bx, -r * 1.6, r * 0.24, r * 0.1, ex);
  ctx.fillStyle = '#ff8aa5'; E(ctx, bx + f * r * 0.02, -r * 1.45, r * 0.075, r * 0.055); ctx.fill();
  ctx.strokeStyle = '#8a6a4a'; ctx.lineWidth = r * 0.035; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(bx - r * 0.06, -r * 1.4, r * 0.06, 0.1, Math.PI - 0.1); ctx.arc(bx + r * 0.06, -r * 1.4, r * 0.06, 0.1, Math.PI - 0.1); ctx.stroke();
  cheeks(bx, -r * 1.42, r * 0.38, r * 0.1);
}
function drawBear(c, r, ex) {
  const f = c.face, fur = '#b98256', light = '#efd3ab', dark = '#8a5c3a';
  ctx.fillStyle = dark;
  E(ctx, -r * 0.32, -r * 0.06, r * 0.28, r * 0.14); ctx.fill(); E(ctx, r * 0.32, -r * 0.06, r * 0.28, r * 0.14); ctx.fill();
  ctx.fillStyle = fur;
  for (const s of [-1, 1]) {
    ctx.save(); ctx.translate(s * r * 0.68, -r * 0.95); ctx.rotate(s * (0.4 + ex.flap * 0.6 + ex.flap * Math.sin(c.anim * 14 + s) * 0.3));
    E(ctx, 0, r * 0.25, r * 0.2, r * 0.33); ctx.fill(); ctx.restore();
  }
  E(ctx, 0, -r * 0.78, r * 0.82, r * 0.78); ctx.fill();
  const bx = f * r * 0.07;
  ctx.fillStyle = light; E(ctx, bx, -r * 0.66, r * 0.5, r * 0.5); ctx.fill();
  ctx.fillStyle = fur;
  E(ctx, -r * 0.46, -r * 2.0, r * 0.2, r * 0.2); ctx.fill(); E(ctx, r * 0.46, -r * 2.0, r * 0.2, r * 0.2); ctx.fill();
  ctx.fillStyle = light;
  E(ctx, -r * 0.46, -r * 2.0, r * 0.1, r * 0.1); ctx.fill(); E(ctx, r * 0.46, -r * 2.0, r * 0.1, r * 0.1); ctx.fill();
  ctx.fillStyle = fur; E(ctx, 0, -r * 1.58, r * 0.66, r * 0.58); ctx.fill();
  scarfBand(-r * 1.06, r * 0.58, '#36b56f', r, f, c.speed);
  ctx.fillStyle = light; E(ctx, bx + f * r * 0.04, -r * 1.42, r * 0.3, r * 0.22); ctx.fill();
  ctx.fillStyle = '#3a2a20'; E(ctx, bx + f * r * 0.04, -r * 1.5, r * 0.11, r * 0.08); ctx.fill();
  ctx.strokeStyle = '#3a2a20'; ctx.lineWidth = r * 0.04; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(bx + f * r * 0.04, -r * 1.44); ctx.lineTo(bx + f * r * 0.04, -r * 1.36); ctx.stroke();
  ctx.beginPath(); ctx.arc(bx + f * r * 0.04, -r * 1.4, r * 0.1, 0.4, Math.PI - 0.4); ctx.stroke();
  drawEyes(bx, -r * 1.68, r * 0.27, r * 0.1, ex);
  cheeks(bx, -r * 1.45, r * 0.42, r * 0.1);
}
function drawSeal(c, r, ex) {
  const f = c.face, body = '#eef3f8', ol = '#8ea4c0';
  ctx.lineWidth = r * 0.065; ctx.strokeStyle = ol;
  ctx.fillStyle = '#dbe4ee';
  for (const s of [-1, 1]) {
    ctx.save(); ctx.translate(-f * r * 1.15, -r * 0.25); ctx.rotate(s * 0.55 + Math.sin(c.anim * 6) * 0.1 * ex.flap);
    E(ctx, -f * r * 0.18, 0, r * 0.26, r * 0.12); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  ctx.fillStyle = body; E(ctx, -f * r * 0.15, -r * 0.46, r * 1.12, r * 0.48); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#e2e9f1'; E(ctx, -f * r * 0.1, -r * 0.3, r * 0.8, r * 0.22); ctx.fill();
  ctx.save(); ctx.translate(f * r * 0.2, -r * 0.18); ctx.rotate(f * (0.5 + Math.sin(c.anim * 10) * 0.3 * ex.flap));
  ctx.fillStyle = '#dbe4ee'; E(ctx, f * r * 0.15, 0, r * 0.24, r * 0.1); ctx.fill(); ctx.stroke(); ctx.restore();
  const hx = f * r * 0.68;
  ctx.fillStyle = body; E(ctx, hx, -r * 0.82, r * 0.54, r * 0.5); ctx.fill(); ctx.stroke();
  drawEyes(hx, -r * 0.9, r * 0.22, r * 0.14, ex);
  ctx.fillStyle = '#ffffff'; E(ctx, hx - r * 0.09, -r * 0.66, r * 0.12, r * 0.09); ctx.fill(); E(ctx, hx + r * 0.09, -r * 0.66, r * 0.12, r * 0.09); ctx.fill();
  ctx.fillStyle = '#4b5263'; E(ctx, hx, -r * 0.74, r * 0.08, r * 0.055); ctx.fill();
  ctx.fillStyle = '#9aa5b5';
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { E(ctx, hx + s * r * (0.07 + i * 0.05), -r * 0.65 + (i % 2) * r * 0.04, r * 0.015, r * 0.015); ctx.fill(); }
  cheeks(hx, -r * 0.7, r * 0.34, r * 0.09);
}
const DRAWERS = { penguin: drawPenguin, chick: drawChick, rabbit: drawRabbit, bear: drawBear, seal: drawSeal };
function drawCritterShadow(c) {
  const k = 1 - Math.min(0.5, c.hop / 300);
  const wide = c.type === 'seal' ? 1.4 : 1 + c.belly * 0.5;
  ctx.fillStyle = 'rgba(70,115,170,0.22)';
  E(ctx, c.x + c.belly * c.face * c.r * 0.3, c.y + 2, c.fr * 1.05 * wide * k, c.fr * 0.3 * k); ctx.fill();
}
function drawCritter(c) {
  const r = c.r;
  const happy = !!c.grab || c.speed > 150 || c.joy > 0.4 || c.windup > 0;
  const ex = {
    happy, blink: c.blinkT > 0 && !happy,
    flap: clamp(c.speed / 600, 0, 1) + (c.grab ? 0.6 : 0) + c.joy * 0.4,
    earBlow: -c.face * clamp(c.speed / 800, 0, 1) * 0.95 + (c.grab ? Math.sin(c.anim * 14) * 0.15 : 0),
  };
  ctx.save();
  ctx.translate(c.x, c.y - c.hop);
  const b = c.belly;
  if (b > 0.01) { ctx.translate(0, -r * (1 - b * 0.1)); ctx.rotate(c.face * b * 1.25); ctx.translate(0, r); }
  let rot = c.lean;
  if (c.walk && c.speed < 20) rot += Math.sin(c.anim * 12) * 0.09;
  ctx.rotate(rot);
  const sq = c.sq;
  const gk = c.grab ? 1.1 : 1;
  ctx.scale((1 - sq * 0.5) * gk, (1 + sq) * gk);
  DRAWERS[c.type](c, r, ex);
  if (c.cap > 0.03) {
    const k = c.cap;
    const hx = c.type === 'seal' ? c.face * r * 0.68 : 0;
    const hy = -r * c.capY + r * 0.06;
    ctx.fillStyle = '#ffffff';
    E(ctx, hx, hy, r * 0.42 * k + 3, r * 0.17 * k + 2); ctx.fill();
    E(ctx, hx - r * 0.12 * k, hy - r * 0.1 * k, r * 0.2 * k, r * 0.15 * k); ctx.fill();
    E(ctx, hx + r * 0.14 * k, hy - r * 0.08 * k, r * 0.17 * k, r * 0.13 * k); ctx.fill();
    ctx.fillStyle = 'rgba(170,200,230,0.5)';
    E(ctx, hx, hy + r * 0.08 * k, r * 0.38 * k, r * 0.05 * k); ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- snow chunks on the ice
function spawnChunk(x, y, vx, vy, r) {
  if (chunks.length > 140) chunks.shift();
  const o = { x, y, vx, vy, r, rot: rand(0, TAU), acc: 0 };
  clampToPond(o, r);
  chunks.push(o);
}
function updateChunks(dt) {
  const melt = 0.2 * env.light * (boostT > 0 ? 3 : 1);
  for (let i = chunks.length - 1; i >= 0; i--) {
    const k = chunks[i];
    const f = Math.exp(-1.6 * dt);
    k.vx *= f; k.vy *= f;
    k.x += k.vx * dt; k.y += k.vy * dt;
    if (clampToPond(k, k.r - 20)) { k.vx *= -0.3; k.vy *= -0.3; }
    if (melt > 0) {
      const dr = melt * dt;
      k.r -= dr; k.acc += dr;
      if (k.acc > 0.4) { addWater(k.x, k.y, k.acc * 1.4, 1.5); k.acc = 0; }
    }
    if (k.r < 2.5) { addWater(k.x, k.y, 0.8, 1.5); chunks.splice(i, 1); }
  }
}
function drawChunks() {
  for (const k of chunks) {
    ctx.fillStyle = 'rgba(90,140,195,0.22)'; E(ctx, k.x + 1, k.y + 2, k.r * 1.15, k.r * 0.45); ctx.fill();
    ctx.fillStyle = '#f9fcff'; E(ctx, k.x, k.y - k.r * 0.35, k.r, k.r * 0.72); ctx.fill();
    E(ctx, k.x + k.r * 0.45, k.y - k.r * 0.2, k.r * 0.6, k.r * 0.5); ctx.fill();
    ctx.fillStyle = 'rgba(180,210,240,0.7)'; E(ctx, k.x + k.r * 0.2, k.y - k.r * 0.05, k.r * 0.8, k.r * 0.22); ctx.fill();
  }
}

// ---------------------------------------------------------------- snow cushions around the pond
function buildMounds() {
  const N = 44;
  for (let i = 0; i < N; i++) {
    const th = i / N * TAU + 0.03;
    const sn = Math.sin(th);
    const r = lerp(37, 54, (sn + 1) / 2) * rand(0.92, 1.08);
    mounds.push({ th, x: P.cx + (P.rx + 16) * Math.cos(th), y: P.cy + (P.ry + 14) * sn + (sn > 0 ? 6 : 0), r, sq: 0, sqv: 0, dent: 0, ph: rand(0, TAU) });
  }
}
function updateMounds(dt) {
  for (const m of mounds) {
    m.sqv += (-m.sq * 220 - m.sqv * 9) * dt; m.sq += m.sqv * dt;
    m.sq = clamp(m.sq, -0.5, 0.5);
    if (m.dent > 0) m.dent = Math.max(0, m.dent - dt * 0.03);
  }
}
function drawMound(m) {
  const k = m.r / 50;
  const h = (1 - 0.42 * m.dent) * (1 - m.sq * 0.8);
  const w = (1 + m.sq * 0.6) * (1 + 0.12 * m.dent);
  ctx.save(); ctx.translate(m.x, m.y); ctx.scale(k * w, k * h);
  ctx.drawImage(moundCv, -70, -84, 140, 110);
  if (m.dent > 0.05) {
    ctx.fillStyle = `rgba(160,195,230,${0.35 * m.dent})`;
    E(ctx, 0, -34, 26, 12); ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- snowmen & trees (collection)
const PARTS = ['base', 'mid', 'head', 'face', 'arms', 'scarf', 'hat'];
const PART_Y = { base: -40, mid: -106, head: -158, face: -160, arms: -112, scarf: -134, hat: -186 };
const SPOTS = [
  { x: 292, y: 400, s: 0.95 }, { x: 1108, y: 400, s: 0.95 },
  { x: 520, y: 336, s: 0.8 }, { x: 880, y: 336, s: 0.8 },
  { x: 76, y: 760, s: 0.98 }, { x: 1324, y: 760, s: 0.98 },
];
const HATS = ['top', 'beanie', 'crown', 'bucket', 'muff', 'flower'];
const SCARVES = ['#e8434b', '#3d86e6', '#ff8cc6', '#2fb36d', '#f5b82e', '#9b6bdc'];
const prog = { phase: 'sm', deco: 0, treeTurn: 0, done: 0 };
function makeSnowman(i) {
  const sp = SPOTS[i];
  return { x: sp.x, y: sp.y, s: sp.s, hat: HATS[i % HATS.length], scarf: SCARVES[i % SCARVES.length], parts: {}, assigned: 0, count: 0, doneT: 0, tapT: -10, bornT: T, idx: i, blink: rand(1, 4), blinkT: 0 };
}
const TREE_SEQ = ['o', 'o', 's', 'o', 'o', 'o', 'o', 'o', 'o'];
const TREE_SLOTS = [[-34, -40], [30, -50], [-14, -92], [22, -104], [-20, -140], [16, -150], [-6, -180], [8, -200]];
const ORN_COLORS = ['#ff5a6e', '#ffd23d', '#5ab4ff', '#c77dff', '#ff9f43', '#4cd98a'];
function makeTree(x, y, s) { return { x, y, s, assigned: 0, orns: [], star: 0, shake: 0, nslot: 0 }; }
function treeHasRoom(tr) { return tr.assigned < TREE_SEQ.length; }
function nextDeco() {
  for (let k = 0; k < trees.length; k++) {
    const tr = trees[(prog.treeTurn + k) % trees.length];
    if (!treeHasRoom(tr)) continue;
    prog.treeTurn++;
    const kind = TREE_SEQ[tr.assigned++];
    if (kind === 's') return { kind: 'star', tree: tr };
    return { kind: 'orn', tree: tr, slot: tr.nslot++, color: ORN_COLORS[(tr.nslot + (tr.x > 700 ? 3 : 0)) % ORN_COLORS.length] };
  }
  return null;
}
function advanceProg() {
  if (snowmen.length < SPOTS.length) { snowmen.push(makeSnowman(snowmen.length)); prog.phase = 'sm'; }
  else if (trees.some(treeHasRoom)) { prog.phase = 'deco'; prog.deco = 999; }
  else prog.phase = 'gift';
}
function nextReward() {
  for (let guard = 0; guard < 5; guard++) {
    if (prog.phase === 'sm') {
      const sm = snowmen[snowmen.length - 1];
      if (sm.assigned < PARTS.length) {
        const part = PARTS[sm.assigned++];
        if (sm.assigned >= PARTS.length) { prog.phase = 'deco'; prog.deco = 3; }
        return { kind: 'part', part, sm };
      }
      prog.phase = 'deco'; prog.deco = 3; continue;
    }
    if (prog.phase === 'deco') {
      if (prog.deco > 0) {
        const r = nextDeco();
        if (r) { prog.deco--; if (prog.deco <= 0) advanceProg(); return r; }
      }
      advanceProg(); continue;
    }
    return makeGift();
  }
  return makeGift();
}
const FLAG_COLS = ['#ff5a6e', '#ffd23d', '#5ab4ff', '#4cd98a', '#c77dff', '#ff9f43'];
const GARLAND = [[0, 2], [2, 3], [3, 1]]; // snowman index pairs (left, right) along the back bank
const FLAGS_PER = 7;
const flags = [];
let flagAssigned = 0;
function garlandSeg(k) {
  const a = snowmen[GARLAND[k][0]], b = snowmen[GARLAND[k][1]];
  if (!a || !b) return null;
  return { x1: a.x + 64 * a.s, y1: a.y - 128 * a.s, x2: b.x - 64 * b.s, y2: b.y - 128 * b.s };
}
function garlandPoint(k, t) {
  const g = garlandSeg(k);
  const x = lerp(g.x1, g.x2, t), y = lerp(g.y1, g.y2, t) + Math.sin(t * Math.PI) * 46;
  return { x, y };
}
function makeGift() {
  const col = pick(CONF);
  if (flagAssigned < GARLAND.length * FLAGS_PER && snowmen.length >= 4) {
    const n = flagAssigned++;
    const k = n % GARLAND.length, j = Math.floor(n / GARLAND.length);
    const order = [3, 2, 4, 1, 5, 0, 6][j];
    return { kind: 'flag', seg: k, t: (order + 0.5) / FLAGS_PER, col: FLAG_COLS[n % FLAG_COLS.length] };
  }
  return { kind: 'gift', col };
}
function drawGarlands() {
  if (!flags.length) return;
  for (let k = 0; k < GARLAND.length; k++) {
    if (!flags.some(f => f.seg === k)) continue;
    const g = garlandSeg(k);
    if (!g) continue;
    ctx.strokeStyle = '#8a6a4a'; ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) { const p = garlandPoint(k, i / 20); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }
    ctx.stroke();
  }
  for (const f of flags) {
    const p = garlandPoint(f.seg, f.t), q = easeOutBack(clamp((T - f.at) / 0.45, 0, 1));
    const sw = Math.sin(T * 2.4 + f.t * 9) * 0.12;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(sw); ctx.scale(q, q);
    ctx.fillStyle = f.col;
    ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(13, 0); ctx.lineTo(0, 26); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; E(ctx, 0, 8, 3.2, 3.2); ctx.fill();
    ctx.restore();
  }
}
function rewardTarget(r) {
  if (r.kind === 'part') return { x: r.sm.x, y: r.sm.y + PART_Y[r.part] * r.sm.s };
  if (r.kind === 'orn') { const sl = TREE_SLOTS[r.slot % TREE_SLOTS.length]; return { x: r.tree.x + sl[0] * r.tree.s, y: r.tree.y + sl[1] * r.tree.s }; }
  if (r.kind === 'star') return { x: r.tree.x, y: r.tree.y - 232 * r.tree.s };
  if (r.kind === 'flag') { const p = garlandPoint(r.seg, r.t); return { x: p.x, y: p.y + 10 }; }
  return { x: rand(250, 1150), y: rand(70, 190) };
}
function giveReward(c) { spawnFlyer(nextReward(), c.x, c.y - c.r * 2.3); }
function spawnFlyer(r, x, y) {
  const tg = rewardTarget(r);
  flyers.push({ r, x0: x, y0: y, x, y, tx: tg.x, ty: tg.y, t: 0, dur: rand(0.95, 1.2), sc: 0.3 });
  burstSpark(x, y, 6, '255,250,210', 160);
  sfx.pop();
}
function updateFlyers(dt) {
  for (let i = flyers.length - 1; i >= 0; i--) {
    const f = flyers[i];
    f.t += dt;
    if (f.t < 0.42) {
      const q = f.t / 0.42;
      f.x = f.x0; f.y = f.y0 - easeOutBack(q) * 55; f.sc = 0.3 + 0.9 * easeOutBack(q);
    } else {
      const q = clamp((f.t - 0.42) / f.dur, 0, 1), e = easeInOut(q);
      const sx = f.x0, sy = f.y0 - 55;
      const cx = (sx + f.tx) / 2, cy = Math.min(sy, f.ty) - 240;
      f.x = (1 - e) * (1 - e) * sx + 2 * (1 - e) * e * cx + e * e * f.tx;
      f.y = (1 - e) * (1 - e) * sy + 2 * (1 - e) * e * cy + e * e * f.ty;
      f.sc = 1.2 - 0.35 * e;
      if (Math.random() < 0.7) addP({ t: 'spark', x: f.x + rand(-8, 8), y: f.y + rand(-8, 8), vx: rand(-20, 20), vy: rand(-20, 20), life: 0.6, max: 0.6, s: rand(3, 7), col: '255,245,190' });
      if (q >= 1) { flyers.splice(i, 1); arrive(f.r, f.tx, f.ty); }
    }
  }
}
function arrive(r, x, y) {
  if (r.kind === 'part') {
    const sm = r.sm;
    sm.parts[r.part] = T; sm.count++;
    sfx.chime(sm.count + sm.idx);
    burstSpark(x, y, 12, '255,255,255', 240);
    if (r.part === 'base' || r.part === 'mid' || r.part === 'head') burstSnow(x, y, 10, 200, 150);
    if (sm.count >= PARTS.length) completeSnowman(sm);
  } else if (r.kind === 'orn') {
    r.tree.orns.push({ slot: r.slot, color: r.color, t: T });
    r.tree.shake = Math.max(r.tree.shake, 0.4);
    sfx.jingle(); sfx.chime(r.slot + 2);
    burstSpark(x, y, 10, '255,240,180', 200);
  } else if (r.kind === 'star') {
    r.tree.star = T; r.tree.shake = 0.6;
    sfx.fanfare();
    musDuck(0.25, 0.04, 1.2, 0.7);
    burstSpark(x, y, 26, '255,230,90', 320);
    addP({ t: 'ring', x, y, s: 40, life: 0.9, max: 0.9, col: '255,230,120' });
  } else if (r.kind === 'flag') {
    flags.push({ seg: r.seg, t: r.t, col: r.col, at: T });
    burstSpark(x, y, 12, '255,240,200', 220);
    sfx.chime(flags.length); sfx.jingle();
    if (flags.length === GARLAND.length * FLAGS_PER) { rainbowT = T; burstConfetti(700, 260, 90); sfx.fanfare(); musDuck(0.25, 0.04, 1.2, 0.7); }
  } else {
    burstConfetti(x, y, 26);
    burstSpark(x, y, 16, r.col, 300);
    skyGifts.push({ x, y, col: r.col, t: T, ph: rand(0, TAU) });
    if (skyGifts.length > 40) skyGifts.shift();
    sfx.sun();
  }
}
function completeSnowman(sm) {
  sm.doneT = T; prog.done++;
  rainbowT = T;
  burstConfetti(sm.x, sm.y - 120 * sm.s, 70);
  burstSpark(sm.x, sm.y - 120 * sm.s, 30, '255,250,200', 380);
  addP({ t: 'ring', x: sm.x, y: sm.y - 110 * sm.s, s: 80, life: 1.1, max: 1.1, col: '255,255,255' });
  sfx.fanfare();
  playSfx1();
  critters.forEach((c, i) => events.push({ t: T + 0.15 + i * 0.12, fn: () => { if (!c.grab) { c.hopV = 650; c.joy = 1; } } }));
  const nf = NEW_FRIENDS[prog.done - 1];
  if (nf && critters.length < 5) events.push({ t: T + 1.6, fn: () => spawnFriend(nf, sm) });
}
function spawnFriend(type, sm) {
  // pops out of the snow cushion nearest to the finished snowman
  let best = mounds[0], bd = 1e9;
  for (const m of mounds) { const d = Math.hypot(m.x - sm.x, m.y - sm.y); if (d < bd) { bd = d; best = m; } }
  const o = { x: lerp(best.x, P.cx, 0.15), y: lerp(best.y, P.cy, 0.15) };
  clampToPond(o, TYPES[type].fr);
  const c = makeCritter(type, o.x, o.y);
  c.hopV = 700; c.joy = 1; c.cap = 1; c.spawnT = T;
  critters.push(c);
  best.sqv += 6; best.dent = 1;
  burstSnow(best.x, best.y - 30, 40, 380, 450);
  burstSpark(o.x, o.y - 60, 16, '255,255,255', 300);
  sfx.poof(1); sfx.hello();
  events.push({ t: T + 1.0, fn: () => {
    if (c.grab) return;
    const tg = { x: P.cx + rand(-150, 150), y: P.cy + rand(-60, 60) };
    const dx = tg.x - c.x, dy = tg.y - c.y, d = Math.hypot(dx, dy) || 1;
    c.windup = 0.45; c.pv = { x: dx / d * 750, y: dy / d * 750 };
  } });
}
function updateSnowmen(dt) {
  for (const sm of snowmen) {
    sm.blink -= dt; if (sm.blink < 0) { sm.blinkT = 0.14; sm.blink = rand(2, 6); }
    if (sm.blinkT > 0) sm.blinkT -= dt;
  }
  for (const tr of trees) tr.shake = Math.max(0, tr.shake - dt * 0.9);
}
function snowBall(y, r, k) {
  if (k <= 0) return;
  ctx.save(); ctx.translate(0, y); ctx.scale(k, k);
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.42, r * 0.1, 0, 0, r * 1.05);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#f0f6fd'); g.addColorStop(1, '#c6d9ee');
  ctx.fillStyle = g; E(ctx, 0, 0, r, r * 0.97); ctx.fill();
  ctx.restore();
}
function drawHat(type, x, y, k) {
  if (k <= 0) return;
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  switch (type) {
    case 'top':
      ctx.rotate(-0.12);
      ctx.fillStyle = '#2b2b3a'; ctx.fillRect(-16, -38, 32, 36);
      E(ctx, 0, -2, 29, 6.5); ctx.fill(); E(ctx, 0, -38, 16, 4); ctx.fill();
      ctx.fillStyle = '#e8434b'; ctx.fillRect(-16, -13, 32, 7);
      break;
    case 'bucket':
      ctx.rotate(0.15);
      ctx.fillStyle = '#e85a4f';
      ctx.beginPath(); ctx.moveTo(-22, 2); ctx.lineTo(22, 2); ctx.lineTo(16, -34); ctx.lineTo(-16, -34); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c4433a'; E(ctx, 0, -34, 16, 4); ctx.fill();
      ctx.fillStyle = '#ff8a7a'; ctx.fillRect(-19, -12, 38, 5);
      ctx.strokeStyle = '#999'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, -20, 22, Math.PI * 0.95, Math.PI * 0.05, true); ctx.stroke();
      break;
    case 'beanie':
      ctx.rotate(-0.1);
      ctx.fillStyle = '#4aa3e8'; ctx.beginPath(); ctx.arc(0, 4, 25, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#ffffff';
      for (let i = -2; i <= 2; i++) { ctx.fillRect(i * 9 - 2, -16, 4, 14); }
      ctx.fillStyle = '#2f7fc8'; ctx.fillRect(-27, -4, 54, 11);
      ctx.fillStyle = '#ffffff'; E(ctx, 0, -24, 9, 9); ctx.fill();
      break;
    case 'crown':
      ctx.fillStyle = '#ffcf3d'; ctx.strokeStyle = '#e0a800'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-19, 2); ctx.lineTo(19, 2); ctx.lineTo(21, -26); ctx.lineTo(10, -13); ctx.lineTo(0, -30); ctx.lineTo(-10, -13); ctx.lineTo(-21, -26); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ff4f7a'; E(ctx, 0, -8, 4, 4); ctx.fill();
      ctx.fillStyle = '#5ab4ff'; E(ctx, -12, -6, 3, 3); ctx.fill(); E(ctx, 12, -6, 3, 3); ctx.fill();
      ctx.fillStyle = '#fff'; E(ctx, 0, -30, 3, 3); ctx.fill(); E(ctx, -21, -26, 2.5, 2.5); ctx.fill(); E(ctx, 21, -26, 2.5, 2.5); ctx.fill();
      break;
    case 'muff':
      ctx.strokeStyle = '#ff7fb6'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(0, 24, 26, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
      for (const s of [-1, 1]) {
        ctx.fillStyle = '#ff9ec7'; E(ctx, s * 25, 22, 11, 12); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.7)'; E(ctx, s * 25 - 3, 18, 4, 4); ctx.fill();
      }
      break;
    case 'flower': {
      const cols = ['#ff6f91', '#ffd23d', '#c77dff', '#5ab4ff', '#ff9f43'];
      ctx.fillStyle = '#4cbf6a';
      for (let i = 0; i < 6; i++) { const a = -Math.PI * 0.85 + i * Math.PI * 0.14; E(ctx, Math.cos(a) * 24, 25 + Math.sin(a) * 24, 6, 3, a); ctx.fill(); }
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI * 0.8 + i * Math.PI * 0.15, fx = Math.cos(a) * 24, fy = 25 + Math.sin(a) * 24;
        ctx.fillStyle = cols[i];
        for (let p = 0; p < 5; p++) { const pa = p * TAU / 5; E(ctx, fx + Math.cos(pa) * 4.5, fy + Math.sin(pa) * 4.5, 3.6, 3.6); ctx.fill(); }
        ctx.fillStyle = '#fff3a0'; E(ctx, fx, fy, 2.8, 2.8); ctx.fill();
      }
      break;
    }
  }
  ctx.restore();
}
function drawScarf(col, k) {
  if (k <= 0) return;
  ctx.save(); ctx.translate(0, -134); ctx.scale(k, k);
  ctx.save(); ctx.translate(13, 3); ctx.rotate(0.22 + Math.sin(T * 2.6) * 0.07);
  ctx.fillStyle = col; ctx.fillRect(-7, 0, 14, 36);
  ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(-7, 10, 14, 5); ctx.fillRect(-7, 22, 14, 5);
  ctx.strokeStyle = col; ctx.lineWidth = 2;
  for (let i = -5; i <= 5; i += 3.3) { ctx.beginPath(); ctx.moveTo(i, 36); ctx.lineTo(i, 42); ctx.stroke(); }
  ctx.restore();
  ctx.fillStyle = col; E(ctx, 0, 0, 28, 9); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  for (const x of [-16, -3, 10]) { ctx.fillRect(x, -7, 5, 14); }
  ctx.restore();
}
function drawArms(k, wave) {
  if (k <= 0) return;
  ctx.strokeStyle = '#7a5234'; ctx.lineCap = 'round';
  for (const s of [-1, 1]) {
    ctx.save(); ctx.translate(s * 27, -114);
    ctx.rotate(s === 1 ? -wave : wave * 0.6);
    ctx.scale(k * s, k);
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(42, -16); ctx.stroke();
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(32, -12); ctx.lineTo(42, -27); ctx.moveTo(34, -13); ctx.lineTo(50, -10); ctx.stroke();
    ctx.restore();
  }
}
function drawSMFace(k, happy, blink) {
  if (k <= 0) return;
  ctx.save(); ctx.translate(0, -158); ctx.scale(k, k);
  ctx.fillStyle = '#2a2a33';
  if (happy) {
    ctx.strokeStyle = '#2a2a33'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * 8.5, -5, 4, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }
  } else if (blink) {
    ctx.strokeStyle = '#2a2a33'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 8.5 - 3.5, -7); ctx.lineTo(s * 8.5 + 3.5, -7); ctx.stroke(); }
  } else {
    for (const s of [-1, 1]) { E(ctx, s * 8.5, -7, 3.6, 3.8); ctx.fill(); }
    ctx.fillStyle = '#fff'; for (const s of [-1, 1]) { E(ctx, s * 8.5 + 1.2, -8.4, 1.1, 1.1); ctx.fill(); }
  }
  ctx.fillStyle = '#ff8a2a';
  ctx.beginPath(); ctx.moveTo(-1, -3); ctx.lineTo(22, 0); ctx.lineTo(-1, 3.5); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(200,90,20,0.6)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(7, -2); ctx.lineTo(8, 2); ctx.moveTo(13, -1); ctx.lineTo(14, 1.5); ctx.stroke();
  ctx.fillStyle = '#2a2a33';
  for (let i = -2; i <= 2; i++) { E(ctx, i * 5, 7 + (4 - i * i) * 0.7 + (happy ? 1 : 0), 1.8, 1.8); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,130,160,0.45)'; E(ctx, -15, 3, 4.5, 3); ctx.fill(); E(ctx, 15, 3, 4.5, 3); ctx.fill();
  ctx.restore();
}
function drawSnowman(sm) {
  const has = k => sm.parts[k] !== undefined;
  const pk = k => (has(k) ? easeOutBack(clamp((T - sm.parts[k]) / 0.45, 0, 1)) : 0);
  let hopY = 0, wave = 0, happy = false, sway = 0;
  if (sm.doneT) {
    const a = T - sm.doneT;
    sway = Math.sin(T * 1.3 + sm.x) * 0.03;
    wave = Math.sin(T * 1.7 + sm.x) * 0.12;
    if (a < 4.5) { hopY = Math.abs(Math.sin(a * 7)) * 24 * (1 - a / 4.5); wave = Math.sin(a * 14) * 0.6; happy = true; }
  }
  const ta = T - sm.tapT;
  if (ta < 1.3) { hopY = Math.max(hopY, Math.abs(Math.sin(ta * 9)) * 16 * (1 - ta / 1.3)); wave = Math.sin(ta * 16) * 0.55; happy = true; }
  ctx.save(); ctx.translate(sm.x, sm.y); ctx.scale(sm.s, sm.s);
  ctx.fillStyle = 'rgba(100,145,200,0.25)'; E(ctx, 0, 2, 52 - hopY * 0.4, 12); ctx.fill();
  ctx.translate(0, -hopY); ctx.rotate(sway);
  if (!sm.doneT) drawGhost(sm, has);
  snowBall(-40, 42, pk('base'));
  snowBall(-106, 32, pk('mid'));
  if (has('mid')) {
    const k = pk('mid');
    ctx.fillStyle = '#2a2a33';
    for (const y of [-120, -104, -88]) { E(ctx, 0, y * 1 + (1 - k) * 0, 3.4 * k, 3.4 * k); ctx.fill(); }
  }
  drawArms(pk('arms'), wave);
  drawScarf(sm.scarf, pk('scarf'));
  snowBall(-158, 25, pk('head'));
  drawSMFace(pk('face'), happy, sm.blinkT > 0);
  drawHat(sm.hat, 0, -181, pk('hat'));
  ctx.restore();
}
function drawGhost(sm, has) {
  const nextPart = PARTS.find(p => !has(p));
  const pulse = 0.5 + 0.5 * Math.sin(T * 4.5);
  ctx.save();
  ctx.setLineDash([8, 7]); ctx.lineDashOffset = -T * 14; ctx.lineWidth = 3.2;
  for (const [p, y, r] of [['base', -40, 42], ['mid', -106, 32], ['head', -158, 25]]) {
    if (has(p)) continue;
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    E(ctx, 0, y, r, r * 0.97); ctx.fill();
    ctx.strokeStyle = `rgba(110,165,225,${0.55 + (p === nextPart ? 0.4 * pulse : 0)})`;
    ctx.stroke();
  }
  ctx.setLineDash([]);
  if (nextPart) {
    const y = PART_Y[nextPart];
    const g = ctx.createRadialGradient(0, y, 2, 0, y, 46);
    g.addColorStop(0, `rgba(255,250,200,${0.55 * pulse})`); g.addColorStop(1, 'rgba(255,250,200,0)');
    ctx.fillStyle = g; E(ctx, 0, y, 46, 46); ctx.fill();
  }
  ctx.restore();
}
function drawTree(tr) {
  ctx.save(); ctx.translate(tr.x, tr.y); ctx.scale(tr.s, tr.s);
  ctx.fillStyle = 'rgba(100,145,200,0.25)'; E(ctx, 0, 2, 70, 14); ctx.fill();
  ctx.rotate(Math.sin(T * 26) * tr.shake * 0.05);
  ctx.fillStyle = '#8a5a3c'; ctx.fillRect(-11, -30, 22, 32);
  const L = [[-24, 72, 92], [-70, 58, 82], [-116, 44, 78], [-158, 31, 72]];
  for (const [by, hw, h] of L) {
    ctx.fillStyle = '#2f8a63';
    ctx.beginPath(); ctx.moveTo(-hw, by); ctx.lineTo(hw, by); ctx.lineTo(0, by - h); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#26734f';
    ctx.beginPath(); ctx.moveTo(0, by); ctx.lineTo(hw, by); ctx.lineTo(0, by - h); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff';
    const n = Math.max(3, Math.round(hw / 14));
    for (let i = 0; i < n; i++) { const x = -hw + (i + 0.5) * (2 * hw / n); E(ctx, x, by - 2, hw / n + 1, 7); ctx.fill(); }
    ctx.beginPath(); ctx.moveTo(-hw * 0.32, by - h * 0.68); ctx.quadraticCurveTo(0, by - h * 0.78, hw * 0.32, by - h * 0.68); ctx.lineTo(0, by - h - 2); ctx.closePath(); ctx.fill();
  }
  for (const o of tr.orns) {
    const sl = TREE_SLOTS[o.slot % TREE_SLOTS.length];
    const k = easeOutBack(clamp((T - o.t) / 0.4, 0, 1));
    ctx.strokeStyle = '#d9b44a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(sl[0], sl[1] - 10 * k); ctx.lineTo(sl[0], sl[1] - 7 * k); ctx.stroke();
    ctx.fillStyle = o.color; E(ctx, sl[0], sl[1], 9 * k, 9 * k); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; E(ctx, sl[0] - 3 * k, sl[1] - 3 * k, 2.8 * k, 2.8 * k); ctx.fill();
  }
  if (tr.star) {
    const k = easeOutBack(clamp((T - tr.star) / 0.5, 0, 1));
    ctx.fillStyle = '#ffd23d'; ctx.strokeStyle = '#f0a800'; ctx.lineWidth = 2.5;
    star5(ctx, 0, -232, 22 * k, Math.sin(T * 2) * 0.1); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
function drawIcon(r, x, y, k) {
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 40);
  g.addColorStop(0, 'rgba(255,255,230,0.75)'); g.addColorStop(1, 'rgba(255,255,230,0)');
  ctx.fillStyle = g; E(ctx, 0, 0, 40, 40); ctx.fill();
  switch (r.kind) {
    case 'part': {
      const sm = r.sm;
      if (r.part === 'base' || r.part === 'mid' || r.part === 'head') {
        const rr = r.part === 'base' ? 24 : r.part === 'mid' ? 20 : 17;
        snowBall(0, rr, 1);
      } else if (r.part === 'face') {
        ctx.fillStyle = '#ff8a2a'; ctx.beginPath(); ctx.moveTo(-10, -5); ctx.lineTo(18, 0); ctx.lineTo(-10, 6); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#2a2a33'; E(ctx, -14, -12, 4.5, 4.5); ctx.fill(); E(ctx, 2, -14, 4.5, 4.5); ctx.fill();
      } else if (r.part === 'arms') {
        ctx.strokeStyle = '#7a5234'; ctx.lineCap = 'round'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(-22, 12); ctx.lineTo(20, -14); ctx.moveTo(-22, -12); ctx.lineTo(20, 12); ctx.stroke();
        ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(12, -9); ctx.lineTo(16, -22); ctx.moveTo(12, 7); ctx.lineTo(16, 20); ctx.stroke();
      } else if (r.part === 'scarf') {
        ctx.translate(0, 134 * 0.9); ctx.scale(0.9, 0.9); drawScarf(sm.scarf, 1);
      } else if (r.part === 'hat') {
        drawHat(sm.hat, 0, 14, 1);
      }
      break;
    }
    case 'orn':
      ctx.fillStyle = r.color; E(ctx, 0, 0, 13, 13); ctx.fill();
      ctx.fillStyle = '#d9b44a'; ctx.fillRect(-4, -17, 8, 5);
      ctx.fillStyle = 'rgba(255,255,255,0.75)'; E(ctx, -4, -4, 4, 4); ctx.fill();
      break;
    case 'star':
      ctx.fillStyle = '#ffd23d'; ctx.strokeStyle = '#f0a800'; ctx.lineWidth = 2.5;
      star5(ctx, 0, 0, 22, T * 3); ctx.fill(); ctx.stroke();
      break;
    case 'flag':
      ctx.fillStyle = r.col;
      ctx.beginPath(); ctx.moveTo(-16, -14); ctx.lineTo(16, -14); ctx.lineTo(0, 18); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; E(ctx, 0, -4, 4, 4); ctx.fill();
      break;
    default:
      ctx.fillStyle = `rgb(${r.col})`; heart(ctx, 0, 0, 16); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)'; E(ctx, -6, -6, 3.5, 3.5); ctx.fill();
  }
  ctx.restore();
}
function drawFlyers() { for (const f of flyers) drawIcon(f.r, f.x, f.y, f.sc); }

// ---------------------------------------------------------------- sky things
function buildSkyBits() {
  const R = mulberry32(77);
  for (let i = 0; i < 110; i++) stars.push({ x: -300 + R() * 2000, y: -200 + R() * 420, s: 1 + R() * 2.4, ph: R() * TAU });
  for (let i = 0; i < 5; i++) clouds.push({ x: R() * 1600 - 100, y: 50 + R() * 140, s: 0.6 + R() * 0.6, v: 6 + R() * 8 });
  for (let i = 0; i < 80; i++) flakes.push({ x: R() * 1800 - 200, y: R() * 1300 - 200, v: 25 + R() * 45, s: 1.5 + R() * 3, ph: R() * TAU, w: 10 + R() * 25 });
  for (let i = 0; i < 3; i++) { const p = randomPondPoint(130); fish.push({ x: p.x, y: p.y, a: rand(0, TAU), v: rand(18, 32), turn: rand(1, 4), s: rand(0.8, 1.2) }); }
}
function updateSky(dt) {
  for (const c of clouds) { c.x += c.v * dt; if (c.x > VR + 250) c.x = VL - 250; }
  for (const f of flakes) {
    f.y += f.v * dt; f.x += Math.sin(T * 0.7 + f.ph) * f.w * dt;
    if (f.y > VB + 20) { f.y = VT - 20; f.x = rand(VL - 50, VR + 50); }
  }
  for (const f of fish) {
    f.turn -= dt;
    if (f.turn <= 0) { f.turn = rand(1.5, 4); f.ta = f.a + rand(-1.3, 1.3); }
    if (f.ta !== undefined) f.a += clamp(f.ta - f.a, -1, 1) * dt * 1.2;
    const nx = f.x + Math.cos(f.a) * f.v * dt, ny = f.y + Math.sin(f.a) * f.v * dt * 0.6;
    if (pondQ(nx, ny, P.rx - 110, P.ry - 70) < 1) { f.x = nx; f.y = ny; }
    else { f.ta = Math.atan2(P.cy - f.y, P.cx - f.x) + rand(-0.5, 0.5); f.a += 2.5 * dt; }
  }
  birdT -= dt;
  if (birdT <= 0 && env.light > 0.3) {
    birdT = rand(16, 30);
    const dir = Math.random() < 0.5 ? 1 : -1, y = rand(70, 200), n = randi(2, 4);
    for (let i = 0; i < n; i++) birds.push({ x: dir > 0 ? VL - 60 - i * 50 : VR + 60 + i * 50, y: y + rand(-25, 25), v: dir * rand(80, 110), ph: rand(0, TAU) });
  } else if (birdT <= 0) birdT = 5;
  for (let i = birds.length - 1; i >= 0; i--) { const b = birds[i]; b.x += b.v * dt; b.y += Math.sin(T * 2 + b.ph) * 8 * dt; if (b.x < VL - 300 || b.x > VR + 300) birds.splice(i, 1); }
  for (let i = shooting.length - 1; i >= 0; i--) { const s = shooting[i]; s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt; if (s.life <= 0) shooting.splice(i, 1); }
}
function drawFish() {
  ctx.save();
  E(ctx, P.cx, P.cy, P.rx - 6, P.ry - 4); ctx.clip();
  for (const f of fish) {
    ctx.save(); ctx.translate(f.x, f.y); ctx.scale(f.s, f.s * 0.62); ctx.rotate(f.a);
    const wig = Math.sin(T * 6 + f.ph) * 0.3;
    ctx.fillStyle = 'rgba(55,105,160,0.13)';
    E(ctx, 0, 0, 24, 10); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(-34, -9 + wig * 6); ctx.lineTo(-34, 9 + wig * 6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
function drawSun() {
  if (env.sunE < -0.05) return;
  const x = env.sunX, y = env.sunY;
  const boost = boostT > 0 ? Math.min(1, boostT) : 0;
  const pop = 1 + sunPop * 0.35;
  const warm = clamp(env.sunE * 2.2, 0, 1);
  const glowR = 150 * (1 + boost * 0.8) * pop;
  const g = ctx.createRadialGradient(x, y, 20, x, y, glowR);
  g.addColorStop(0, `rgba(255,245,190,${0.75})`); g.addColorStop(0.4, `rgba(255,225,150,${0.3 + boost * 0.2})`); g.addColorStop(1, 'rgba(255,220,150,0)');
  ctx.fillStyle = g; E(ctx, x, y, glowR, glowR); ctx.fill();
  ctx.save(); ctx.translate(x, y); ctx.rotate(T * 0.25);
  ctx.fillStyle = `rgba(255,214,90,${0.55 + boost * 0.3})`;
  const rl = (80 + boost * 40) * pop;
  for (let i = 0; i < 12; i++) {
    ctx.rotate(TAU / 12);
    ctx.beginPath(); ctx.moveTo(-9, -56 * pop); ctx.lineTo(0, -rl - (i % 2) * 14); ctx.lineTo(9, -56 * pop); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  const R = 48 * pop;
  const dg = ctx.createRadialGradient(x - R * 0.3, y - R * 0.3, 4, x, y, R);
  dg.addColorStop(0, '#fffbe0'); dg.addColorStop(1, rgba(mix([255, 150, 90], [255, 205, 60], warm)));
  ctx.fillStyle = dg; E(ctx, x, y, R, R); ctx.fill();
  // friendly face
  ctx.strokeStyle = '#c06a18'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(x + s * R * 0.34, y - R * 0.08, R * 0.13, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
  ctx.beginPath();
  if (boost > 0 || sunPop > 0.1) { ctx.fillStyle = '#c0501a'; E(ctx, x, y + R * 0.28, R * 0.2, R * 0.16); ctx.fill(); }
  else { ctx.arc(x, y + R * 0.12, R * 0.26, 0.25 * Math.PI, 0.75 * Math.PI); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,120,110,0.45)'; E(ctx, x - R * 0.58, y + R * 0.18, R * 0.15, R * 0.09); ctx.fill(); E(ctx, x + R * 0.58, y + R * 0.18, R * 0.15, R * 0.09); ctx.fill();
}
function drawMoon() {
  if (env.moonA < 0.01) return;
  const x = env.moonX, y = env.moonY, a = env.moonA;
  const g = ctx.createRadialGradient(x, y, 10, x, y, 130);
  g.addColorStop(0, `rgba(230,240,255,${0.45 * a})`); g.addColorStop(1, 'rgba(230,240,255,0)');
  ctx.fillStyle = g; E(ctx, x, y, 130, 130); ctx.fill();
  ctx.fillStyle = `rgba(255,251,225,${a})`; E(ctx, x, y, 40, 40); ctx.fill();
  ctx.fillStyle = `rgba(230,220,180,${0.6 * a})`; E(ctx, x + 12, y - 14, 7, 6); ctx.fill(); E(ctx, x - 16, y + 12, 5, 5); ctx.fill();
  ctx.strokeStyle = `rgba(150,130,90,${a})`; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(x + s * 13, y - 2, 6, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke(); }
  ctx.beginPath(); ctx.arc(x, y + 10, 7, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
}
function drawStars() {
  const a0 = env.stars;
  if (a0 < 0.01) return;
  for (const s of stars) {
    const a = a0 * (0.55 + 0.45 * Math.sin(T * 2.2 + s.ph));
    ctx.fillStyle = `rgba(255,255,240,${a})`;
    if (s.s > 2.6) { star4(ctx, s.x, s.y, s.s * 2.2); ctx.fill(); }
    else { E(ctx, s.x, s.y, s.s * 0.8, s.s * 0.8); ctx.fill(); }
  }
  for (const gft of skyGifts) {
    const a = a0 * (0.6 + 0.4 * Math.sin(T * 3 + gft.ph));
    ctx.fillStyle = `rgba(${gft.col},${a})`; star5(ctx, gft.x, gft.y, 9, 0); ctx.fill();
  }
  for (const s of shooting) {
    const a = clamp(s.life, 0, 1);
    const g = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * 0.25, s.y - s.vy * 0.25);
    g.addColorStop(0, `rgba(255,255,230,${a})`); g.addColorStop(1, 'rgba(255,255,230,0)');
    ctx.strokeStyle = g; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * 0.25, s.y - s.vy * 0.25); ctx.stroke();
    ctx.fillStyle = `rgba(255,255,240,${a})`; star4(ctx, s.x, s.y, 10); ctx.fill();
  }
}
function drawAurora() {
  const A = env.aurora;
  if (A < 0.01) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const cols = [[90, 255, 170], [80, 210, 255], [190, 120, 255]];
  for (let k = 0; k < 3; k++) {
    const base = 60 + k * 32;
    ctx.beginPath();
    const top = [];
    for (let x = VL - 20; x <= VR + 20; x += 24) {
      const y = base + Math.sin(x * 0.006 + T * 0.35 + k * 1.7) * 32 + Math.sin(x * 0.014 - T * 0.25 + k) * 14;
      top.push([x, y]);
    }
    ctx.moveTo(top[0][0], top[0][1]);
    for (const p of top) ctx.lineTo(p[0], p[1]);
    for (let i = top.length - 1; i >= 0; i--) ctx.lineTo(top[i][0], top[i][1] + 85 + Math.sin(top[i][0] * 0.02 + T) * 12);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, base - 40, 0, base + 130);
    g.addColorStop(0, rgba(cols[k], 0));
    g.addColorStop(0.4, rgba(cols[k], 0.3 * A));
    g.addColorStop(1, rgba(cols[k], 0));
    ctx.fillStyle = g; ctx.fill();
  }
  ctx.restore();
}
function drawRainbow() {
  const a = T - rainbowT;
  if (a < 0 || a > 14) return;
  const al = sstep(0, 1.5, a) * sstep(14, 10, a) * 0.55;
  const cols = [[255, 90, 90], [255, 165, 70], [255, 230, 90], [110, 215, 120], [90, 170, 255], [170, 120, 240]];
  ctx.save(); ctx.lineWidth = 13;
  cols.forEach((c, i) => {
    ctx.strokeStyle = rgba(c, al);
    ctx.beginPath(); ctx.arc(700, HORIZON + 200, 560 - i * 12, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  });
  ctx.restore();
}
function drawClouds() {
  const tint = mix(mix([255, 255, 255], env.bot, 0.28), [70, 80, 130], env.dark * 1.1);
  for (const c of clouds) {
    ctx.fillStyle = rgba(tint, 0.88);
    const s = c.s;
    E(ctx, c.x, c.y, 60 * s, 26 * s); ctx.fill();
    E(ctx, c.x - 40 * s, c.y + 6 * s, 38 * s, 20 * s); ctx.fill();
    E(ctx, c.x + 42 * s, c.y + 5 * s, 40 * s, 21 * s); ctx.fill();
    E(ctx, c.x - 8 * s, c.y - 18 * s, 34 * s, 26 * s); ctx.fill();
    E(ctx, c.x + 24 * s, c.y - 10 * s, 28 * s, 22 * s); ctx.fill();
  }
}
function drawBirds() {
  for (const b of birds) {
    const d = Math.sign(b.v);
    const fl = Math.sin(T * 14 + b.ph);
    ctx.save(); ctx.translate(b.x, b.y); ctx.scale(d, 1);
    ctx.fillStyle = '#6b5a7a'; E(ctx, 0, 0, 11, 8); ctx.fill();
    ctx.fillStyle = '#ff8a6a'; E(ctx, 4, 2, 6, 5); ctx.fill();
    ctx.fillStyle = '#6b5a7a'; E(ctx, 10, -4, 6, 6); ctx.fill();
    ctx.fillStyle = '#ffb347'; ctx.beginPath(); ctx.moveTo(15, -4); ctx.lineTo(20, -3); ctx.lineTo(15, -1); ctx.fill();
    ctx.fillStyle = '#4e405e'; E(ctx, -2, -3 - fl * 6, 9, 3.5 + Math.abs(fl) * 2, -0.3 - fl * 0.5); ctx.fill();
    ctx.restore();
  }
}
function drawFlakes() {
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const f of flakes) { E(ctx, f.x, f.y, f.s, f.s); ctx.fill(); }
}

// ---------------------------------------------------------------- background (pre-rendered)
function buildBG() {
  bgCv.width = cv.width; bgCv.height = cv.height;
  const c = bgCtx;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, bgCv.width, bgCv.height);
  vTransform(c);
  const R = mulberry32(1234);
  const xl = VL - 20, xr = VR + 20;
  // far mountains
  c.beginPath(); c.moveTo(xl, 420);
  for (let x = xl; x <= xr; x += 6) c.lineTo(x, farY(x));
  c.lineTo(xr, 420); c.closePath();
  let g = c.createLinearGradient(0, 100, 0, 290);
  g.addColorStop(0, '#fbfdff'); g.addColorStop(0.3, '#dce6f6'); g.addColorStop(1, '#a9bfe2');
  c.fillStyle = g; c.fill();
  // ridge shading
  c.save(); c.clip();
  c.fillStyle = 'rgba(140,165,210,0.25)';
  for (const p of PEAKS) {
    c.beginPath(); c.moveTo(p[0], 246 - p[1] + 4); c.lineTo(p[0] + p[2] * 0.9, 300); c.lineTo(p[0] + p[2] * 0.2, 300); c.closePath(); c.fill();
  }
  c.restore();
  // distant pines
  for (let x = xl; x <= xr; x += 13 + R() * 10) {
    const h = 16 + R() * 22, y = nearY(x) + 3 + R() * 4, w = h * 0.36;
    c.fillStyle = '#7f9fc6';
    c.beginPath(); c.moveTo(x - w, y); c.lineTo(x + w, y); c.lineTo(x, y - h); c.closePath(); c.fill();
    c.fillStyle = '#eef4fc';
    c.beginPath(); c.moveTo(x - w * 0.35, y - h * 0.62); c.lineTo(x + w * 0.35, y - h * 0.62); c.lineTo(x, y - h); c.closePath(); c.fill();
  }
  // snow field
  c.beginPath(); c.moveTo(xl, VB + 20);
  for (let x = xl; x <= xr; x += 6) c.lineTo(x, nearY(x));
  c.lineTo(xr, VB + 20); c.closePath();
  g = c.createLinearGradient(0, 255, 0, VB);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, '#f2f7fd'); g.addColorStop(1, '#dfeaf7');
  c.fillStyle = g; c.fill();
  // snow drifts
  for (let i = 0; i < 26; i++) {
    const x = xl + R() * (xr - xl), y = 300 + R() * (VB - 300);
    if (pondQ(x, y, P.rx + 90, P.ry + 70) < 1) continue;
    const w = 60 + R() * 120;
    c.fillStyle = 'rgba(190,212,238,0.35)'; E(c, x, y + 6, w, w * 0.16); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.9)'; E(c, x - w * 0.1, y, w * 0.9, w * 0.14); c.fill();
  }
  // pond rim shadow + ice
  c.fillStyle = 'rgba(140,180,222,0.45)'; E(c, P.cx, P.cy + 10, P.rx + 34, P.ry + 26); c.fill();
  g = c.createRadialGradient(P.cx - 140, P.cy - 90, 30, P.cx, P.cy, P.rx * 1.02);
  g.addColorStop(0, '#e9f8ff'); g.addColorStop(0.5, '#c4e6f8'); g.addColorStop(1, '#94c6ea');
  c.fillStyle = g; E(c, P.cx, P.cy, P.rx + 8, P.ry + 8); c.fill();
  c.save(); E(c, P.cx, P.cy, P.rx + 8, P.ry + 8); c.clip();
  // deep tint ring
  g = c.createRadialGradient(P.cx, P.cy + 30, P.ry * 0.3, P.cx, P.cy, P.rx);
  g.addColorStop(0, 'rgba(120,180,225,0.0)'); g.addColorStop(1, 'rgba(110,165,215,0.25)');
  c.fillStyle = g; c.fillRect(P.cx - P.rx - 10, P.cy - P.ry - 10, P.rx * 2 + 20, P.ry * 2 + 20);
  // reflections
  c.globalAlpha = 0.35; c.fillStyle = '#ffffff';
  for (let i = 0; i < 7; i++) {
    const x = P.cx - 380 + i * 130 + R() * 40, y = P.cy - 120 + R() * 220;
    E(c, x, y, 90 + R() * 70, 7 + R() * 6, -0.35); c.fill();
  }
  c.globalAlpha = 1;
  // fine cracks
  c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 1.4;
  for (let i = 0; i < 14; i++) {
    let x = P.cx + (R() - 0.5) * P.rx * 1.6, y = P.cy + (R() - 0.5) * P.ry * 1.5;
    c.beginPath(); c.moveTo(x, y);
    let a = R() * TAU;
    for (let k = 0; k < 4; k++) { a += (R() - 0.5) * 1.2; x += Math.cos(a) * (14 + R() * 20); y += Math.sin(a) * (8 + R() * 12); c.lineTo(x, y); }
    c.stroke();
  }
  c.restore();
  // sky clip path (above both mountain lines)
  skyClip = new Path2D();
  skyClip.moveTo(xl, VT - 600); skyClip.lineTo(xr, VT - 600);
  for (let x = xr; x >= xl; x -= 6) skyClip.lineTo(x, Math.min(farY(x), nearY(x) - 2));
  skyClip.closePath();
}
function buildSprites() {
  const k = S * DPR;
  moundCv.width = Math.ceil(140 * k); moundCv.height = Math.ceil(110 * k);
  const c = moundCv.getContext('2d');
  c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, 140, 110);
  c.translate(70, 84);
  c.fillStyle = 'rgba(110,155,205,0.28)'; E(c, 0, 4, 64, 15); c.fill();
  const g = c.createRadialGradient(-18, -50, 6, 0, -22, 66);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#f3f8ff'); g.addColorStop(1, '#c2d8ef');
  c.fillStyle = g;
  E(c, -30, -14, 32, 22); c.fill();
  E(c, 32, -12, 30, 21); c.fill();
  E(c, 0, -26, 54, 40); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.9)'; E(c, -14, -50, 16, 8, -0.3); c.fill();
}
function resize() {
  CW = window.innerWidth; CH = window.innerHeight;
  DPR = Math.min(dprCap, window.devicePixelRatio || 1);
  cv.width = Math.round(CW * DPR); cv.height = Math.round(CH * DPR);
  cv.style.width = CW + 'px'; cv.style.height = CH + 'px';
  S = Math.min(CW / VW, CH / VH);
  OX = (CW - VW * S) / 2; OY = (CH - VH * S) / 2;
  VL = -OX / S; VR = (CW - OX) / S; VT = -OY / S; VB = (CH - OY) / S;
  buildBG(); buildSprites();
}

// ---------------------------------------------------------------- input
const ptrs = new Map();
function toV(e) { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left - OX) / S, y: (e.clientY - r.top - OY) / S }; }
function velOf(g, ms) {
  const h = g.hist; if (h.length < 2) return { x: 0, y: 0 };
  const last = h[h.length - 1];
  let first = h[0];
  for (let i = h.length - 2; i >= 0; i--) { first = h[i]; if (last.t - h[i].t >= ms) break; }
  const dt = (last.t - first.t) / 1000;
  if (dt < 0.008) return { x: 0, y: 0 };
  return { x: (last.x - first.x) / dt, y: (last.y - first.y) / dt };
}
function critterAt(p) {
  let best = null, bd = 1e9;
  for (const c of critters) {
    if (c.grab) continue;
    const by = c.y - c.hop - c.r * (c.type === 'seal' ? 0.6 : 1.0);
    const d = Math.hypot(p.x - c.x, p.y - by);
    if (d < c.r + 78 && d < bd) { bd = d; best = c; }
  }
  return best;
}
function onDown(e) {
  e.preventDefault();
  unlockAudio();
  everTouched = true; lastInput = T; hint = null;
  try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  const p = toV(e);
  const g = { id: e.pointerId, type: 'none', x: p.x, y: p.y, sx: p.x, sy: p.y, t0: T, hist: [{ x: p.x, y: p.y, t: performance.now() }], touched: new Set(), moved: 0, c: null };
  ptrs.set(e.pointerId, g);
  if (env.sunE > 0.05 && Math.hypot(p.x - env.sunX, p.y - env.sunY) < 125) { g.type = 'sky'; sunTap(); return; }
  if (env.moonA > 0.3 && Math.hypot(p.x - env.moonX, p.y - env.moonY) < 110) { g.type = 'sky'; moonTap(); return; }
  const c = critterAt(p);
  if (c) {
    g.type = 'grab'; g.c = c;
    c.grab = { px: p.x, py: p.y, ox: c.x - p.x, oy: c.y - p.y };
    c.windup = 0; c.pv = null; c.walk = false; c.vx = 0; c.vy = 0; c.pushed = false; c.dist = 0;
    c.hopV = 280; c.joy = 1;
    sfx.pick();
    return;
  }
  for (const sm of snowmen) {
    if (Math.abs(p.x - sm.x) < 60 * sm.s && p.y < sm.y + 20 && p.y > sm.y - 220 * sm.s) { g.type = 'tap'; tapSnowman(sm); return; }
  }
  for (const tr of trees) {
    if (Math.abs(p.x - tr.x) < 85 * tr.s && p.y < tr.y + 15 && p.y > tr.y - 250 * tr.s) { g.type = 'tap'; tapTree(tr); return; }
  }
  if (inPond(p.x, p.y)) { g.type = 'swipe'; return; }
  g.type = 'bank'; bankTap(p);
}
function onMove(e) {
  const g = ptrs.get(e.pointerId);
  if (!g) return;
  e.preventDefault();
  lastInput = T;
  const p = toV(e);
  g.moved += Math.hypot(p.x - g.x, p.y - g.y);
  g.x = p.x; g.y = p.y;
  const now = performance.now();
  g.hist.push({ x: p.x, y: p.y, t: now });
  while (g.hist.length > 2 && now - g.hist[0].t > 160) g.hist.shift();
  if (g.type === 'grab' && g.c && g.c.grab) { g.c.grab.px = p.x; g.c.grab.py = p.y; }
  else if (g.type === 'swipe' || g.type === 'bank') {
    const v = velOf(g, 70), sp = Math.hypot(v.x, v.y);
    if (sp > 200) {
      if (Math.random() < 0.6) addP({ t: 'spark', x: p.x, y: p.y, vx: rand(-30, 30), vy: rand(-30, 30), life: 0.5, max: 0.5, s: rand(4, 8), col: '255,255,255' });
      for (const c of critters) {
        if (c.grab || g.touched.has(c)) continue;
        const by = c.y - c.r * 0.9;
        if (Math.hypot(p.x - c.x, p.y - by) < c.r + 72) {
          g.touched.add(c);
          const s = clamp(sp * 0.9, 420, 1300);
          launch(c, v.x / sp * s, v.y / sp * s);
        }
      }
    }
  }
}
function onUp(e) {
  const g = ptrs.get(e.pointerId);
  if (!g) return;
  ptrs.delete(e.pointerId);
  unlockAudio();
  lastInput = T;
  if (g.type === 'grab') release(g);
  else if (g.type === 'swipe' && g.moved < 28 && e.type !== 'pointercancel') pondTap(g.x, g.y);
}
function release(g) {
  const c = g.c;
  if (!c || !c.grab) return;
  c.grab = null;
  const v = velOf(g, 90);
  const sp = Math.hypot(v.x, v.y);
  let vx, vy;
  if (sp < 160) {
    const dx = g.x - g.sx, dy = g.y - g.sy, d = Math.hypot(dx, dy);
    if (d > 30) { const s = clamp(d * 3.5, 380, 1100); vx = dx / d * s; vy = dy / d * s; }
    else {
      let tg = randomPondPoint(120);
      for (let i = 0; i < 8 && Math.hypot(tg.x - c.x, tg.y - c.y) < 260; i++) tg = randomPondPoint(120);
      const ddx = tg.x - c.x, ddy = tg.y - c.y, dd = Math.hypot(ddx, ddy) || 1, s = rand(520, 720);
      vx = ddx / dd * s; vy = ddy / dd * s;
    }
  } else { const s = clamp(sp * 1.05, 420, 1500); vx = v.x / sp * s; vy = v.y / sp * s; }
  launch(c, vx, vy);
}
function sunTap() {
  boostT = 6; sunPop = 1;
  sfx.sun();
  playSfx2();
  burstSpark(env.sunX, env.sunY, 22, '255,230,120', 380);
  addP({ t: 'ring', x: env.sunX, y: env.sunY, s: 70, life: 0.9, max: 0.9, col: '255,230,140' });
  for (const t of trails) for (let i = 0; i < 3 && t.pts.length; i++) { const p = pick(t.pts); addP({ t: 'spark', x: p.x, y: p.y, vx: 0, vy: -rand(20, 50), life: 1, max: 1, s: rand(4, 7), col: '255,255,220' }); }
}
function moonTap() {
  const fromX = env.moonX + rand(-300, 300);
  shooting.push({ x: fromX, y: rand(20, 90), vx: rand(-1, 1) < 0 ? -620 : 620, vy: 230, life: 1.4 });
  burstSpark(env.moonX, env.moonY, 14, '255,255,220', 260);
  sfx.sun();
  musDuck(0.25, 0.04, 1.2, 0.7);
}
function tapSnowman(sm) {
  if (sm.doneT) { sm.tapT = T; sfx.chime(randi(0, 7)); sfx.hello(); burstSpark(sm.x, sm.y - 120 * sm.s, 14, '255,255,255', 260); }
  else { burstSpark(sm.x, sm.y - 100 * sm.s, 10, '255,250,200', 200); sfx.ting(); }
}
function tapTree(tr) {
  tr.shake = 1; sfx.jingle();
  for (let i = 0; i < 26; i++) addP({ t: 'snow', x: tr.x + rand(-70, 70) * tr.s, y: tr.y - rand(30, 230) * tr.s, vx: rand(-40, 40), vy: rand(-60, 20), g: 500, gy: tr.y + rand(-5, 15), life: rand(1, 1.8), max: 1.8, s: rand(3, 6) });
}
function bankTap(p) {
  let best = null, bd = 1e9;
  for (const m of mounds) { const d = Math.hypot(m.x - p.x, m.y - 25 - p.y); if (d < bd) { bd = d; best = m; } }
  if (best && bd < best.r + 40) { best.sqv += 4; burstSnow(best.x, best.y - 30, 16, 260, 300); sfx.poof(0.5); }
  else { burstSnow(p.x, p.y, 12, 220, 260); sfx.poof(0.35); }
}
function pondTap(x, y) {
  const w = waterAt(x, y);
  if (w > 0.04 && env.freeze < 0.5) {
    ripple(x, y, 50, 3); ripple(x, y, 80, 2); ripple(x, y, 26, 2);
    drops(x, y, 12);
    const got = takeWater(x, y, 3, 0.4);
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6; addWater(x + Math.cos(a) * 34, y + Math.sin(a) * 20, got / 6, 1.5); }
    sfx.splash();
  } else {
    frosts.push({ x, y, r: rand(26, 34), rot: rand(0, TAU), born: T, melt: 0, dmAcc: 0 });
    if (frosts.length > 40) frosts.shift();
    burstSpark(x, y, 10, '255,255,255', 200);
    addP({ t: 'ring', x, y, s: 30, life: 0.6, max: 0.6, col: '255,255,255', flat: 0.5 });
    sfx.ting();
  }
  // gentle nudge to nearby friends
  for (const c of critters) {
    if (c.grab) continue;
    const dx = c.x - x, dy = c.y - y, d = Math.hypot(dx, dy);
    if (d < 230 && d > 1 && c.speed < 200) launch(c, dx / d * rand(380, 520), dy / d * rand(380, 520));
  }
}
cv.addEventListener('pointerdown', onDown, { passive: false });
window.addEventListener('pointermove', onMove, { passive: false });
window.addEventListener('pointerup', onUp);
window.addEventListener('pointercancel', onUp);
document.addEventListener('touchend', unlockAudio, { passive: true });
for (const ev of ['touchmove', 'gesturestart', 'gesturechange', 'dblclick', 'contextmenu']) document.addEventListener(ev, e => e.preventDefault(), { passive: false });
window.addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => { lastFrame = performance.now(); });

// ---------------------------------------------------------------- autonomous world
function autoPlay(dt) {
  const idleFor = T - lastInput;
  const need = T < 60 ? 1.8 : 5;
  if (idleFor < need || ptrs.size) { autoT = Math.max(autoT, 1.2); return; }
  autoT -= dt;
  if (autoT > 0) return;
  autoT = T < 60 ? rand(2.4, 3.4) : rand(3.5, 6.5);
  const cand = critters.filter(c => !c.grab && c.windup <= 0 && c.speed < 30 && T - c.spawnT > 1.5);
  if (!cand.length) return;
  const c = pick(cand);
  let tg = randomPondPoint(110);
  for (let i = 0; i < 10 && Math.hypot(tg.x - c.x, tg.y - c.y) < 300; i++) tg = randomPondPoint(110);
  const dx = tg.x - c.x, dy = tg.y - c.y, d = Math.hypot(dx, dy) || 1, s = rand(560, 950);
  c.windup = 0.55; c.pv = { x: dx / d * s, y: dy / d * s, auto: true };
  if (Math.abs(dx) > 10) c.face = Math.sign(dx);
}
function worldEvents(dt) {
  for (let i = events.length - 1; i >= 0; i--) if (T >= events[i].t) { const ev = events[i]; events.splice(i, 1); ev.fn(); }
  // guarantee the first snowman is completed within the first minute
  if (!safetyDone && T > 50) {
    safetyDone = true;
    const sm = snowmen[0];
    let k = 0;
    while (snowmen.length === 1 && sm.assigned < PARTS.length) {
      const r = nextReward();
      const c = critters[k % critters.length];
      events.push({ t: T + k * 0.4, fn: () => { c.hopV = 400; c.joy = 1; spawnFlyer(r, c.x, c.y - c.r * 2.3); } });
      k++;
    }
  }
  // sunshine sparkles on ice + drips in puddles
  if (env.light > 0.3 && Math.random() < dt * 5 * env.light) {
    const p = randomPondPoint(40);
    addP({ t: 'spark', x: p.x, y: p.y, vx: 0, vy: 0, life: 0.7, max: 0.7, s: rand(4, 8), col: '255,255,255' });
  }
  if (wetCells.length) {
    dripT -= dt;
    if (dripT <= 0) {
      dripT = env.freeze > 0.5 ? rand(0.3, 0.7) : rand(0.25, 0.6);
      const i = pick(wetCells), x = (i % GW + 0.5) * CELL, y = (Math.floor(i / GW) + 0.5) * CELL;
      if (water[i] > 0.05) {
        if (env.freeze > 0.5) addP({ t: 'spark', x, y, vx: 0, vy: 0, life: 0.9, max: 0.9, s: rand(5, 9), col: '220,245,255' });
        else { ripple(x, y, rand(18, 30), 1.6); if (env.light > 0.4 && Math.random() < 0.35) sfx.drip(); if (Math.random() < 0.5) addP({ t: 'spark', x: x + rand(-8, 8), y: y + rand(-4, 4), vx: 0, vy: 0, life: 0.6, max: 0.6, s: rand(4, 7), col: '255,255,255' }); }
      }
    }
  }
  // hint for the very first touch: show "push me" sparkle path
  if (!everTouched) {
    hintT -= dt;
    if (hintT <= 0) {
      hintT = 3.2;
      const c = pick(critters.filter(k => k.speed < 30 && k.windup <= 0)) || critters[0];
      const tg = { x: P.cx + (c.x < P.cx ? 260 : -260), y: c.y + rand(-50, 50) };
      hint = { c, t: T, tx: tg.x, ty: tg.y };
    }
  }
}
function drawHint() {
  if (!hint || everTouched) return;
  const a = T - hint.t;
  if (a > 2.6) return;
  const c = hint.c;
  const by = c.y - c.r * 1.0;
  for (let k = 0; k < 2; k++) {
    const q = (a * 0.9 + k * 0.5) % 1;
    ctx.strokeStyle = `rgba(255,255,255,${0.8 * (1 - q)})`; ctx.lineWidth = 5;
    E(ctx, c.x, by, c.r + 10 + q * 55, (c.r + 10 + q * 55) * 0.9); ctx.stroke();
  }
  // a little ghost finger showing a drag
  const q = clamp((a - 0.6) / 1.2, 0, 1), e = easeInOut(q);
  const fx = lerp(c.x, hint.tx, e * 0.6), fy = lerp(by, hint.ty - c.r, e * 0.6);
  const al = a < 0.6 ? a / 0.6 : a > 2.1 ? (2.6 - a) / 0.5 : 1;
  ctx.fillStyle = `rgba(255,255,255,${0.5 * al})`;
  for (let i = 1; i < 6; i++) { const t = e * i / 6; E(ctx, lerp(c.x, hint.tx, t * 0.6), lerp(by, hint.ty - c.r, t * 0.6), 5, 5); ctx.fill(); }
  drawHand(fx, fy, al);
}
function rrect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
}
function drawHand(x, y, al) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.35);
  ctx.fillStyle = `rgba(255,255,255,${0.95 * al})`; ctx.strokeStyle = `rgba(110,160,215,${0.95 * al})`; ctx.lineWidth = 3.5;
  rrect(ctx, -18, 22, 40, 38, 14); ctx.fill(); ctx.stroke();
  rrect(ctx, -9, -2, 17, 40, 8.5); ctx.fill(); ctx.stroke();
  ctx.fillStyle = `rgba(255,255,255,${0.95 * al})`; ctx.fillRect(-6.5, 24, 12, 10);
  ctx.strokeStyle = `rgba(255,255,255,${0.7 * al})`; ctx.lineWidth = 3;
  E(ctx, 0, 0, 16, 9); ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------- main update / render
function update(dt) {
  T += dt;
  dayT = (dayT + dt) % CYCLE;
  computeEnv();
  updateMusic();
  if (boostT > 0) boostT -= dt;
  sunPop = Math.max(0, sunPop - dt * 1.5);
  for (const c of critters) updateCritter(c, dt);
  collideAll();
  for (const c of critters) afterPhysics(c, dt);
  updateChunks(dt);
  updateTrails(dt);
  updateParticles(dt);
  updateFlyers(dt);
  updateMounds(dt);
  updateSnowmen(dt);
  updateSky(dt);
  autoPlay(dt);
  worldEvents(dt);
  waterAcc += dt;
  while (waterAcc >= 1 / 15) { waterAcc -= 1 / 15; flushTrailWater(); simWater(1 / 15); waterDirty = true; }
}
function render() {
  if (waterDirty) { renderWater(); waterDirty = false; }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // sky
  const y0 = DPR * (OY + S * -40), y1 = DPR * (OY + S * (HORIZON + 30));
  const sg = ctx.createLinearGradient(0, y0, 0, y1);
  sg.addColorStop(0, rgba(env.top)); sg.addColorStop(1, rgba(env.bot));
  ctx.fillStyle = sg; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(bgCv, 0, 0);
  vTransform(ctx);
  // ice surface layers
  drawFish();
  drawTrails();
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(wCv, 0, 0, GW * WK, GH * WK, 0, 0, GW * CELL, GH * CELL);
  drawRipples();
  drawChunks();
  // depth-sorted things
  const list = [];
  for (const m of mounds) list.push([m.y, 0, m]);
  for (const s of snowmen) list.push([s.y, 1, s]);
  for (const t of trees) list.push([t.y, 2, t]);
  for (const c of critters) { list.push([c.y, 3, c]); }
  list.push([412, 4, null]);
  list.sort((a, b) => a[0] - b[0]);
  for (const c of critters) drawCritterShadow(c);
  for (const it of list) {
    if (it[1] === 0) drawMound(it[2]);
    else if (it[1] === 1) drawSnowman(it[2]);
    else if (it[1] === 2) drawTree(it[2]);
    else if (it[1] === 4) drawGarlands();
    else drawCritter(it[2]);
  }
  drawParticles();
  drawFlyers();
  drawHint();
  // night
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (env.dark > 0.005) { ctx.fillStyle = `rgba(14,22,72,${env.dark * 0.62})`; ctx.fillRect(0, 0, cv.width, cv.height); }
  if (boostT > 0) { ctx.fillStyle = `rgba(255,220,140,${0.1 * Math.min(1, boostT)})`; ctx.fillRect(0, 0, cv.width, cv.height); }
  vTransform(ctx);
  // sky layer (on top of the night tint, only where the sky shows)
  ctx.save(); ctx.clip(skyClip);
  drawStars(); drawAurora(); drawRainbow(); drawMoon(); drawSun(); drawClouds();
  ctx.restore();
  drawBirds();
  // night lights on trees
  if (env.dark > 0.05) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const tr of trees) {
      for (const o of tr.orns) {
        const sl = TREE_SLOTS[o.slot % TREE_SLOTS.length], x = tr.x + sl[0] * tr.s, y = tr.y + sl[1] * tr.s;
        const a = env.dark * (0.6 + 0.4 * Math.sin(T * 3 + o.slot));
        const g = ctx.createRadialGradient(x, y, 2, x, y, 26);
        g.addColorStop(0, `rgba(255,240,180,${a})`); g.addColorStop(1, 'rgba(255,240,180,0)');
        ctx.fillStyle = g; E(ctx, x, y, 26, 26); ctx.fill();
      }
      if (tr.star) {
        const x = tr.x, y = tr.y - 232 * tr.s;
        const g = ctx.createRadialGradient(x, y, 4, x, y, 70);
        g.addColorStop(0, `rgba(255,230,120,${env.dark})`); g.addColorStop(1, 'rgba(255,230,120,0)');
        ctx.fillStyle = g; E(ctx, x, y, 70, 70); ctx.fill();
      }
    }
    ctx.restore();
  }
  drawFlakes();
}

// ---------------------------------------------------------------- init
function init() {
  buildMounds();
  buildSkyBits();
  trees.push(makeTree(96, 448, 1.12), makeTree(1304, 448, 1.12));
  snowmen.push(makeSnowman(0));
  critters.push(makeCritter('penguin', 560, 650), makeCritter('rabbit', 850, 700));
  critters[0].face = 1; critters[1].face = -1;
  resize();
  computeEnv();
}
init();
let lastFrame = performance.now();
let perfAcc = 0, perfN = 0, perfT = 0;
function frame(now) {
  let dt = (now - lastFrame) / 1000; lastFrame = now;
  if (!(dt > 0)) dt = 0;
  if (dt > 0.1) dt = 0.1;
  if (dt > 0 && dt < 0.1 && !document.hidden) {
    perfAcc += dt; perfN++; perfT += dt;
    if (perfT > 4) {
      if (perfAcc / perfN > 0.027 && dprCap > 1.1 && (window.devicePixelRatio || 1) > 1.1) { dprCap = Math.max(1, dprCap - 0.35); resize(); }
      perfAcc = 0; perfN = 0; perfT = 0;
    }
  }
  const steps = Math.max(1, Math.ceil(dt / (1 / 60)));
  for (let i = 0; i < steps; i++) update(dt / steps);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// small hook for automated checks (no effect on play)
window.__q04 = {
  advance(sec) { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) update(1 / 60); render(); },
  push(i, vx, vy) { const c = critters[i]; if (c) { lastInput = T; launch(c, vx, vy); } },
  idle() { lastInput = -100; },
  get state() { return { T, dayT, critters: critters.length, trails: trails.length, snowmen: snowmen.map(s => s.count), done: prog.done, flyers: flyers.length, chunks: chunks.length, wet: wetCells.length, light: env.light, freeze: env.freeze }; },
  setDay(t) { dayT = t; computeEnv(); },
  sunPos() { return env.sunE > 0.05 ? { x: env.sunX, y: env.sunY } : null; },
};
})();
