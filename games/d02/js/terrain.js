import * as THREE from 'three';
import { HF, BOX, NEST } from './config.js';
import { makeSandMaterial } from './shaders.js';

const { W, D, s } = HF;
const N = W * D;

export const H = new Float32Array(N);          // 高さ（m）
const S = new Uint8Array(N * 4);               // R:ぬれ G:アリの道 B:巣穴の暗さ A:未使用
const wetF = new Float32Array(N);              // ぬれ具合（連続値）
const trailF = new Float32Array(N);            // アリの道（連続値）

let hDirty = true, sDirty = true;
let sTimer = 0;

export const uHeight = { value: null };
export const uSurf = { value: null };

const hTex = new THREE.DataTexture(H, W, D, THREE.RedFormat, THREE.FloatType);
hTex.minFilter = hTex.magFilter = THREE.NearestFilter;
hTex.generateMipmaps = false;
hTex.needsUpdate = true;
uHeight.value = hTex;

const sTex = new THREE.DataTexture(S, W, D, THREE.RGBAFormat, THREE.UnsignedByteType);
sTex.minFilter = sTex.magFilter = THREE.LinearFilter;
sTex.generateMipmaps = false;
sTex.wrapS = sTex.wrapT = THREE.ClampToEdgeWrapping;
sTex.needsUpdate = true;
uSurf.value = sTex;

// ---------- 便利関数 ----------
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y) {
  return vnoise(x, y) * 0.5 + vnoise(x * 2.1 + 3.1, y * 2.1 + 1.7) * 0.3 + vnoise(x * 4.3 + 7, y * 4.3 + 2) * 0.2 - 0.5;
}

// 領域の端では 0 に戻す
function borderFade(x, z) {
  const m = 0.035;
  return smooth(0, m, x - HF.x0) * smooth(0, m, HF.x1 - x) * smooth(0, m, z - HF.z0) * smooth(0, m, HF.z1 - z);
}

// 外側（高さマップ以外）の地面の高さ
export function outerHeight(x, z) {
  const dx = Math.max(HF.x0 - x, x - HF.x1, 0);
  const dz = Math.max(HF.z0 - z, z - HF.z1, 0);
  const dOut = Math.hypot(dx, dz);
  const f = smooth(0.0, 0.08, dOut);
  let h = 0.006 * fbm(x * 5, z * 5) * f;
  // 壁ぎわに砂が寄っている
  const dw = Math.min(x - BOX.x0, BOX.x1 - x, z - BOX.z0, BOX.z1 - z);
  h += 0.022 * Math.pow(1 - smooth(0.0, 0.12, dw), 2) * f;
  return h;
}

export const idx = (i, j) => j * W + i;
const toI = (x) => (x - HF.x0) / s;
const toJ = (z) => (z - HF.z0) / s;
export const inRegion = (x, z) => x > HF.x0 && x < HF.x1 && z > HF.z0 && z < HF.z1;

export function heightAt(x, z) {
  if (!inRegion(x, z)) return outerHeight(x, z);
  const fi = toI(x), fj = toJ(z);
  const i = Math.min(W - 2, Math.max(0, Math.floor(fi)));
  const j = Math.min(D - 2, Math.max(0, Math.floor(fj)));
  const u = fi - i, v = fj - j;
  const a = H[idx(i, j)], b = H[idx(i + 1, j)], c = H[idx(i, j + 1)], d = H[idx(i + 1, j + 1)];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function slopeAt(x, z) {
  const e = 0.003;
  return [(heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e), (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e)];
}

export function wetAt(x, z) {
  if (!inRegion(x, z)) return 0;
  return wetF[idx(Math.round(toI(x)), Math.round(toJ(z)))];
}

// 範囲を回すヘルパー（端の2セルは触らない）
function forCells(x, z, r, fn) {
  const i0 = Math.max(2, Math.floor(toI(x - r))), i1 = Math.min(W - 3, Math.ceil(toI(x + r)));
  const j0 = Math.max(2, Math.floor(toJ(z - r))), j1 = Math.min(D - 3, Math.ceil(toJ(z + r)));
  for (let j = j0; j <= j1; j++) {
    const cz = HF.z0 + j * s;
    for (let i = i0; i <= i1; i++) {
      const cx = HF.x0 + i * s;
      fn(idx(i, j), cx - x, cz - z, cx, cz);
    }
  }
}

function setWet(k, v) { if (v > wetF[k]) wetF[k] = Math.min(1, v); }

// ---------- 砂が崩れる（安息角） ----------
const active = []; // {i0,i1,j0,j1,ttl}
function activate(x, z, r) {
  const i0 = Math.max(1, Math.floor(toI(x - r))), i1 = Math.min(W - 2, Math.ceil(toI(x + r)));
  const j0 = Math.max(1, Math.floor(toJ(z - r))), j1 = Math.min(D - 2, Math.ceil(toJ(z + r)));
  if (i1 <= i0 || j1 <= j0) return;
  for (const a of active) {
    if (i0 >= a.i0 - 4 && i1 <= a.i1 + 4 && j0 >= a.j0 - 4 && j1 <= a.j1 + 4) {
      a.i0 = Math.min(a.i0, i0); a.i1 = Math.max(a.i1, i1); a.j0 = Math.min(a.j0, j0); a.j1 = Math.max(a.j1, j1);
      a.ttl = 90; return;
    }
  }
  if (active.length > 24) active.shift();
  active.push({ i0, i1, j0, j1, ttl: 90 });
}

function relaxRect(a) {
  let moved = 0;
  const thrDry = s * 0.68, thrWet = s * 1.6;
  for (let j = a.j0; j <= a.j1; j++) {
    for (let i = a.i0; i <= a.i1; i++) {
      const k = j * W + i;
      const h = H[k];
      const thr = wetF[k] > 0.35 ? thrWet : thrDry;
      // 4近傍
      const nb = [k - 1, k + 1, k - W, k + W];
      for (let q = 0; q < 4; q++) {
        const n = nb[q];
        const d = H[k] - H[n];
        if (d > thr) {
          const m = (d - thr) * 0.22;
          H[k] -= m; H[n] += m; moved += m;
        }
      }
      void h;
    }
  }
  return moved;
}

// ---------- 地形の操作 ----------

// 粒が落ちて積もる
export function deposit(x, z, amount, radius = 0.0022) {
  if (!inRegion(x, z)) return;
  const r2 = radius * radius;
  forCells(x, z, radius * 2.2, (k, dx, dz) => {
    const w = Math.exp(-(dx * dx + dz * dz) / r2);
    H[k] += amount * w;
  });
  activate(x, z, radius * 3);
  hDirty = true;
}

// 指でつつく
export function poke(x, z) {
  const R = 0.0045;
  forCells(x, z, R * 2.4, (k, dx, dz) => {
    const r = Math.hypot(dx, dz);
    H[k] += -0.0032 * Math.exp(-(r * r) / (R * R)) + 0.0009 * Math.exp(-((r - R * 1.45) ** 2) / (R * R * 0.18));
    setWet(k, 0.45 * Math.exp(-(r * r) / (R * R * 1.4)));
  });
  activate(x, z, R * 3);
  hDirty = true; sDirty = true;
}

// 容器を押しつける：中を平らに、外に砂が盛り上がる。基準の高さを返す
export function press(x, z, R) {
  let sum = 0, cnt = 0;
  forCells(x, z, R, (k, dx, dz) => {
    if (dx * dx + dz * dz < R * R) { sum += H[k]; cnt++; }
  });
  const level = (cnt ? sum / cnt : heightAt(x, z)) - 0.0012;
  forCells(x, z, R + 0.012, (k, dx, dz) => {
    const r = Math.hypot(dx, dz);
    const inside = 1 - smooth(R - 0.002, R + 0.0015, r);
    H[k] = H[k] + (level - H[k]) * inside;
    const ring = Math.exp(-((r - R - 0.0035) ** 2) / (0.0032 ** 2));
    H[k] += 0.0016 * ring;
    setWet(k, 0.88 * (1 - smooth(R, R + 0.006, r)) + 0.35 * ring);
  });
  hDirty = true; sDirty = true;
  return level;
}

// 建物が崩れて山になる
export function mound(x, z, R, height) {
  forCells(x, z, R * 1.6, (k, dx, dz) => {
    const r = Math.hypot(dx, dz) / R;
    const w = r < 1.5 ? Math.pow(Math.max(0, 1 - (r / 1.5) ** 2), 1.6) : 0;
    H[k] += height * w;
    setWet(k, 0.25 * w);
  });
  activate(x, z, R * 1.8);
  hDirty = true; sDirty = true;
}

// ---- フォーク（4本の歯）で引いた溝 ----
const strokeF = new Float32Array(N);
const strokeB = new Float32Array(N);
let touched = [];
export function beginStroke() {
  for (const k of touched) { strokeF[k] = 0; strokeB[k] = 0; }
  touched = [];
}
function carveLine(ax, az, bx, bz, hw, depth) {
  const vx = bx - ax, vz = bz - az;
  const L2 = vx * vx + vz * vz || 1e-12;
  const R = hw * 2.5;
  const minx = Math.min(ax, bx) - R, maxx = Math.max(ax, bx) + R;
  const minz = Math.min(az, bz) - R, maxz = Math.max(az, bz) + R;
  const i0 = Math.max(2, Math.floor(toI(minx))), i1 = Math.min(W - 3, Math.ceil(toI(maxx)));
  const j0 = Math.max(2, Math.floor(toJ(minz))), j1 = Math.min(D - 3, Math.ceil(toJ(maxz)));
  for (let j = j0; j <= j1; j++) {
    const cz = HF.z0 + j * s;
    for (let i = i0; i <= i1; i++) {
      const cx = HF.x0 + i * s;
      let t = ((cx - ax) * vx + (cz - az) * vz) / L2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = cx - (ax + vx * t), dz = cz - (az + vz * t);
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d > R) continue;
      const k = j * W + i;
      const f = d < hw ? 0.5 + 0.5 * Math.cos(Math.PI * d / hw) : 0;
      const bq = (d - hw * 0.9) / (hw * 1.6);
      const b = bq > 0 && bq < 1 ? Math.sin(Math.PI * bq) : 0;
      if (strokeF[k] === 0 && strokeB[k] === 0) touched.push(k);
      if (f > strokeF[k]) {
        H[k] -= depth * (f - strokeF[k]);
        strokeF[k] = f;
        setWet(k, 0.75 * f);
      }
      if (b > strokeB[k]) {
        H[k] += depth * 0.3 * (b - strokeB[k]);
        strokeB[k] = b;
      }
    }
  }
}
export const TINES = [-0.0081, -0.0027, 0.0027, 0.0081];
export function forkSegment(ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az;
  const L = Math.hypot(vx, vz);
  if (L < 1e-5) return;
  const px = -vz / L, pz = vx / L;
  for (const o of TINES) {
    carveLine(ax + px * o, az + pz * o, bx + px * o, bz + pz * o, 0.0013, 0.0025);
  }
  hDirty = true; sDirty = true;
}

// アリが歩いたところ：少しずつ踏み固められて道になる
export function trailStamp(x, z, amt) {
  if (!inRegion(x, z)) return;
  const R = 0.0026;
  forCells(x, z, R * 1.8, (k, dx, dz) => {
    const w = Math.exp(-(dx * dx + dz * dz) / (R * R));
    const add = amt * w;
    if (trailF[k] < 1) {
      trailF[k] = Math.min(1, trailF[k] + add);
      if (H[k] > -0.02) H[k] -= add * 0.00035;
    }
  });
  hDirty = true; sDirty = true;
}

// ---------- 初期の砂場 ----------
function shoePrint(cx, cz, ang) {
  // 子どもの靴あと（浅い）。中に横すじ
  const ca = Math.cos(ang), sa = Math.sin(ang);
  forCells(cx, cz, 0.11, (k, dx, dz) => {
    const u = dx * ca + dz * sa;   // 長さ方向
    const v = -dx * sa + dz * ca;  // 幅方向
    const halfL = 0.085;
    const tt = u / halfL; // -1..1 （+1 がつま先）
    if (Math.abs(tt) > 1.15) return;
    const halfW = 0.026 + 0.010 * Math.max(0, tt) - 0.004 * Math.max(0, -tt) - 0.006 * Math.exp(-((tt + 0.1) ** 2) / 0.05);
    const e = Math.max(Math.abs(tt) - 1, 0) * 8 + Math.max(Math.abs(v) - halfW, 0) / 0.004;
    const m = Math.exp(-e * e);
    const tread = 0.5 + 0.5 * Math.cos(u * 2 * Math.PI / 0.0075);
    H[k] += -0.0022 * m + 0.0006 * m * tread * (Math.abs(tt) < 0.92 ? 1 : 0);
  });
}

export const PLAZA = { P: 0.009, x: 0.19, zb: -0.22, zt: 0.105, steps: 6, depth: 0.0118, sx: 0.10 };
function plazaMask(x, z) {
  return (1 - smooth(PLAZA.x - 0.02, PLAZA.x + 0.03, Math.abs(x))) * smooth(PLAZA.zb - 0.04, PLAZA.zb + 0.01, z) * (1 - smooth(PLAZA.zt, PLAZA.zt + PLAZA.steps * PLAZA.depth + 0.01, z));
}
// 階段の高さ（フォークで刻んだ段）
function stairsH(z) {
  const s = clamp((z - PLAZA.zt) / (PLAZA.steps * PLAZA.depth), 0, 1) * PLAZA.steps;
  const n = Math.floor(s), f = s - n;
  return PLAZA.P * (1 - Math.min(PLAZA.steps, n + smooth(0.62, 0.98, f)) / PLAZA.steps);
}
function plazaH(x, z) {
  const ax = Math.abs(x);
  const side = 1 - smooth(PLAZA.x - 0.03, PLAZA.x + 0.03, ax);
  const back = smooth(PLAZA.zb - 0.05, PLAZA.zb + 0.01, z);
  let front;
  if (z <= PLAZA.zt) front = 1;
  else {
    const ramp = 1 - smooth(PLAZA.zt, PLAZA.zt + 0.075, z);
    const st = stairsH(z) / PLAZA.P;
    const m = 1 - smooth(PLAZA.sx, PLAZA.sx + 0.012, ax);
    front = st * m + ramp * (1 - m);
  }
  return PLAZA.P * side * back * front;
}

export function initTerrain() {
  for (let j = 0; j < D; j++) {
    const z = HF.z0 + j * s;
    for (let i = 0; i < W; i++) {
      const x = HF.x0 + i * s;
      let h = 0.0028 * fbm(x * 6 + 10, z * 6 + 3) + 0.0007 * fbm(x * 35, z * 35);
      // 平らにならした広場（町の場所）と、手前の階段
      h = h * (1 - 0.8 * plazaMask(x, z)) + plazaH(x, z);
      // 昔だれかが掘った穴と、横の砂山
      const r1 = Math.hypot(x + 0.29, z - 0.17);
      h += -0.011 * Math.exp(-(r1 * r1) / (0.045 * 0.045));
      const r2 = Math.hypot(x + 0.22, z - 0.23);
      h += 0.009 * Math.exp(-(r2 * r2) / (0.04 * 0.04));
      // アリの巣
      const rn = Math.hypot(x - NEST.x, z - NEST.z);
      h += 0.0042 * Math.exp(-((rn - 0.011) ** 2) / (0.0075 ** 2)) - 0.0055 * Math.exp(-(rn * rn) / (0.0042 ** 2));
      H[idx(i, j)] = h * borderFade(x, z);
      const k = idx(i, j);
      S[k * 4 + 2] = Math.round(255 * Math.exp(-(rn * rn) / (0.0036 ** 2)));
      S[k * 4 + 3] = 255;
      wetF[k] = 0.18 * Math.exp(-(r1 * r1) / (0.03 * 0.03));
    }
  }
  // 前に誰かがフォークで刻んだ階段（低い目線で見ると大階段になる）
  for (let q = 0; q < PLAZA.steps; q++) {
    const zr = PLAZA.zt + (q + 0.80) * PLAZA.depth;
    beginStroke();
    carveLine(-PLAZA.sx + 0.004, zr, PLAZA.sx - 0.004, zr, 0.0012, 0.0012);
    beginStroke();
    carveLine(-PLAZA.sx + 0.006, zr - 0.0054, PLAZA.sx - 0.006, zr - 0.0054, 0.0011, 0.0006);
  }
  beginStroke();
  // 少し古いので乾いている
  for (let k = 0; k < N; k++) wetF[k] *= 0.55;
  for (let k = 0; k < N; k++) {
    const x = (k % W), z = Math.floor(k / W);
    if (x < 2 || x > W - 3 || z < 2 || z > D - 3) H[k] = 0;
  }
  hDirty = true; sDirty = true;
}

// ---------- メッシュ ----------
export function buildGround(scene) {
  // 高さマップの地面
  const pos = new Float32Array(N * 3);
  const nor = new Float32Array(N * 3);
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    const k = idx(i, j);
    pos[k * 3] = HF.x0 + i * s; pos[k * 3 + 1] = 0; pos[k * 3 + 2] = HF.z0 + j * s;
    nor[k * 3 + 1] = 1;
  }
  const index = new Uint32Array((W - 1) * (D - 1) * 6);
  let p = 0;
  for (let j = 0; j < D - 1; j++) for (let i = 0; i < W - 1; i++) {
    const a = idx(i, j), b = a + 1, c = a + W, d = c + 1;
    index[p++] = a; index[p++] = c; index[p++] = b;
    index[p++] = b; index[p++] = c; index[p++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, (HF.z0 + HF.z1) / 2), 0.7);
  const mat = makeSandMaterial({ heightfield: { uHeight, uSurf } });
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  scene.add(mesh);

  // 外側の地面（2cm 格子、領域の部分は穴）
  const step = 0.02;
  const nx = Math.round((BOX.x1 - BOX.x0) / step), nz = Math.round((BOX.z1 - BOX.z0) / step);
  const vp = [], vi = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = BOX.x0 + i * step, z = BOX.z0 + j * step;
    vp.push(x, outerHeight(x, z), z);
  }
  const vid = (i, j) => j * (nx + 1) + i;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const cx = BOX.x0 + (i + 0.5) * step, cz = BOX.z0 + (j + 0.5) * step;
    if (cx > HF.x0 && cx < HF.x1 && cz > HF.z0 && cz < HF.z1) continue;
    const a = vid(i, j), b = vid(i + 1, j), c = vid(i, j + 1), d = vid(i + 1, j + 1);
    vi.push(a, c, b, b, c, d);
  }
  const og = new THREE.BufferGeometry();
  og.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3));
  og.setIndex(vi);
  og.computeVertexNormals();
  const omesh = new THREE.Mesh(og, makeSandMaterial({ wet: 0.0 }));
  omesh.receiveShadow = true;
  scene.add(omesh);
  return { mesh, omesh };
}

// ---------- 毎フレーム ----------
let decayT = 0;
export function update(dt) {
  // 崩れ
  for (let q = active.length - 1; q >= 0; q--) {
    const a = active[q];
    let m = 0;
    for (let it = 0; it < 2; it++) m += relaxRect(a);
    if (m > 1e-7) { hDirty = true; a.ttl = Math.max(a.ttl, 20); }
    a.ttl--;
    if (a.ttl <= 0) active.splice(q, 1);
  }
  // 乾く・道は残る
  decayT += dt;
  if (decayT > 0.5) {
    const kw = Math.pow(0.9955, decayT / 0.5);
    for (let k = 0; k < N; k++) {
      if (wetF[k] > 0.004) { wetF[k] *= kw; }
    }
    decayT = 0;
    sDirty = true;
  }
  sTimer += dt;
  if (sDirty && sTimer > 0.1) {
    for (let k = 0; k < N; k++) {
      S[k * 4] = wetF[k] * 255;
      S[k * 4 + 1] = Math.min(255, trailF[k] * 255);
    }
    sTex.needsUpdate = true;
    sDirty = false; sTimer = 0;
  }
  if (hDirty) { hTex.needsUpdate = true; hDirty = false; }
}

export function markSurfaceDirty() { sDirty = true; }
