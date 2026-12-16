// sim.js — 砂浜の世界（高さグリッド上の砂・水・風・波・飾り）
export const NX = 208, NZ = 152, C = 0.1;
export const X0 = -(NX - 1) * C / 2;
export const N = NX * NZ;
export const BEND_D = 11.0;

// 砂の色（ふつう・ピンク・むらさき）
export const SAND_COLORS = [
  [0.96, 0.86, 0.67],
  [1.00, 0.64, 0.75],
  [0.74, 0.66, 0.99],
];

// 粒の種類
export const K_SAND = 0, K_WATER = 1, K_SLIDE = 2, K_WIND = 3, K_SPARK = 4, K_SPRAY = 5;

// 飾り（アトラス番号）
export const SHELLS = [0, 1, 2, 3, 4, 5, 6, 7];
export const FLOWERS = [8, 9, 10, 11, 12];
export const CRAB_A = 13, CRAB_B = 14, BLOB = 15;
const DECO_SIZE = [0.84, 0.8, 0.78, 0.8, 0.98, 0.92, 0.6, 0.7, 1.2, 1.15, 1.15, 1.18, 1.2];

const TALUS = 0.95;   // 静止角（1セルあたり C*TALUS の段差まで）
const TRIG = 0.86;    // 崩れはじめる傾き
const TDYN = 0.70;    // 崩れて落ち着く傾き
const WETK = 0.85;    // ぬれた砂は急でも崩れにくい
const LAYER = 0.035;  // 表面の色が入れかわる厚み
const SUN_TAN = 1.1;  // 太陽の高さ（影の長さ）

export function baseAt(d) {
  const s = d - 7.0;
  const b = s >= 1 ? s : (s > -1 ? (s + 1) * (s + 1) * 0.25 : 0);
  return -0.07 * b - 0.008 * d;
}

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hashI(x, y, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hashI(xi, yi, s), b = hashI(xi + 1, yi, s), c = hashI(xi, yi + 1, s), d = hashI(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, s) {
  let t = 0, amp = 0.5;
  for (let k = 0; k < 4; k++) { t += amp * vnoise(x, y, s + k * 17); x *= 2.03; y *= 2.03; amp *= 0.5; }
  return t;
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

class Particles {
  constructor(cap) {
    this.cap = cap; this.n = 0;
    const F = () => new Float32Array(cap);
    this.x = F(); this.y = F(); this.z = F();
    this.vx = F(); this.vy = F(); this.vz = F();
    this.life = F(); this.max = F();
    this.r = F(); this.g = F(); this.b = F();
    this.s = F(); this.m = F();
    this.k = new Uint8Array(cap);
  }
  add(k, x, y, z, vx, vy, vz, life, r, g, b, s, m) {
    if (this.n >= this.cap) return -1;
    const i = this.n++;
    this.k[i] = k; this.x[i] = x; this.y[i] = y; this.z[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.life[i] = life; this.max[i] = life;
    this.r[i] = r; this.g[i] = g; this.b[i] = b; this.s[i] = s; this.m[i] = m;
    return i;
  }
  kill(i) {
    const j = --this.n;
    if (i === j) return;
    this.k[i] = this.k[j]; this.x[i] = this.x[j]; this.y[i] = this.y[j]; this.z[i] = this.z[j];
    this.vx[i] = this.vx[j]; this.vy[i] = this.vy[j]; this.vz[i] = this.vz[j];
    this.life[i] = this.life[j]; this.max[i] = this.max[j];
    this.r[i] = this.r[j]; this.g[i] = this.g[j]; this.b[i] = this.b[j];
    this.s[i] = this.s[j]; this.m[i] = this.m[j];
  }
}

export class World {
  constructor(seed = 20261216) {
    this.rand = mulberry32(seed);
    this.H = new Float32Array(N);
    this.B = new Float32Array(NZ);
    this.CR = new Float32Array(N); this.CG = new Float32Array(N); this.CB = new Float32Array(N);
    this.W = new Float32Array(N);   // ぬれ
    this.T = new Float32Array(N);   // 崩れの筋
    this.R = new Float32Array(N);   // 風もん
    this.F = new Float32Array(N);   // 泡のあと
    this.S = new Float32Array(N);   // 影
    this.thr = new Float32Array(N);
    this.talN = new Float32Array(N);
    this.dryN = new Float32Array(N);
    this.cov = new Uint8Array(N);
    this.front = new Float32Array(NX);
    this.time = 0; this.frame = 0;
    this.events = [];
    this.P = new Particles(9000);
    this.packets = [];
    this.avs = [];
    this.decos = [];
    this.waves = [];
    this.crests = [];
    this.pours = new Map();
    this.ds = 9.5; this.sea = baseAt(9.5);
    this.nextWave = 1.6; this.bigWaveAt = 30; this.bigCount = 0;
    this.gust = null; this.nextGust = 12; this.g = 0;
    this.windAng = -Math.PI / 2 + 0.75;
    this.nextAv = 0;
    this.crab = null; this.nextCrab = 46;
    this.bendK = 0;
    this.pourLevel = 0; this.waterLevel = 0;
    this.lastDecoIdx = -1;
    this.waveBig = 0;
    this.init();
  }

  init() {
    const r = this.rand;
    for (let j = 0; j < NZ; j++) this.B[j] = baseAt(j * C);
    const c0 = SAND_COLORS[0];
    for (let j = 0; j < NZ; j++) {
      const d = j * C;
      for (let i = 0; i < NX; i++) {
        const a = j * NX + i, x = X0 + i * C;
        const dune = Math.max(0, fbm(x * 0.2 + 3, d * 0.28, 3) - 0.45) * 0.45 * smooth(8.6, 6.0, d);
        this.H[a] = this.B[j] + dune + (fbm(x * 1.1, d * 1.1, 7) - 0.5) * 0.02 * smooth(9.5, 7, d);
        const cn = 0.96 + 0.07 * fbm(x * 0.5, d * 0.5, 11);
        this.CR[a] = c0[0] * cn; this.CG[a] = c0[1] * cn; this.CB[a] = c0[2] * (cn * 0.98);
        this.talN[a] = 0.86 + 0.16 * r() + 0.12 * (fbm(x * 2.2, d * 2.2, 5) - 0.5);
        this.dryN[a] = 0.45 + 1.1 * fbm(x * 0.8, d * 0.8, 21);
        this.W[a] = smooth(this.ds - 2.6, this.ds - 0.5, d);
        this.R[a] = d < this.ds - 2.8 ? clamp(0.25 + 0.8 * (fbm(x * 0.25, d * 0.25, 31) - 0.3), 0, 0.9) : 0;
      }
    }
    for (let i = 0; i < NX; i++) this.front[i] = this.ds + 0.3;
    this.updateThr();
    this.shadowSweep();
    // はじめから少しだけ貝と花
    const pre = [[-5.6, 6.2, 0], [4.8, 7.3, 4], [2.2, 3.4, 7], [-3.4, 1.9, 1]];
    for (const [x, d, k] of pre) this.addDeco(k, (x - X0) / C, d / C, { born: -10 });
    const fl = [[3.9, 1.85, 8], [4.35, 1.55, 9], [4.75, 2.0, 11], [-3.0, 1.9, 10]];
    for (const [x, d, k] of fl) this.addDeco(k, (x - X0) / C, d / C, { born: -10 });
  }

  // ---------- 参照 ----------
  hGrid(gi, gj, Hs) {
    if (gi < 0) gi = 0; if (gi > NX - 1.001) gi = NX - 1.001;
    if (gj < 0) gj = 0; if (gj > NZ - 1.001) gj = NZ - 1.001;
    const i = gi | 0, j = gj | 0, fx = gi - i, fz = gj - j;
    const a = j * NX + i, H = Hs || this.H;
    const h0 = H[a] + (H[a + 1] - H[a]) * fx;
    const h1 = H[a + NX] + (H[a + NX + 1] - H[a + NX]) * fx;
    return h0 + (h1 - h0) * fz;
  }
  hWorld(x, z) { return this.hGrid((x - X0) / C, -z / C); }
  bendAt(d) { const e = d - BEND_D; return e > 0 ? this.bendK * e * e : 0; }
  idx(gi, gj) {
    let i = Math.round(gi), j = Math.round(gj);
    if (i < 0) i = 0; if (i > NX - 1) i = NX - 1; if (j < 0) j = 0; if (j > NZ - 1) j = NZ - 1;
    return j * NX + i;
  }

  // レイ（ワールド座標）と地面の交点
  raycast(o, dir, Hs) {
    let t = 0.5, prevT = t;
    const maxT = 120;
    for (let n = 0; n < 900 && t < maxT; n++) {
      const px = o[0] + dir[0] * t, py = o[1] + dir[1] * t, pz = o[2] + dir[2] * t;
      const d = -pz, gi = (px - X0) / C, gj = d / C;
      const hb = (gj >= 0 && gj <= NZ - 1 && gi >= 0 && gi <= NX - 1)
        ? this.hGrid(gi, gj, Hs) + this.bendAt(d)
        : baseAt(d) + this.bendAt(d);
      if (py <= hb) {
        let lo = prevT, hi = t;
        for (let k = 0; k < 18; k++) {
          const m = (lo + hi) * 0.5;
          const qx = o[0] + dir[0] * m, qy = o[1] + dir[1] * m, qz = o[2] + dir[2] * m;
          const qd = -qz;
          const qh = this.hGrid((qx - X0) / C, qd / C, Hs) + this.bendAt(qd);
          if (qy <= qh) hi = m; else lo = m;
        }
        const x = o[0] + dir[0] * hi, y = o[1] + dir[1] * hi, z = o[2] + dir[2] * hi;
        return { x, y, z, gi: (x - X0) / C, gj: -z / C, t: hi };
      }
      prevT = t;
      t += Math.max(0.02, (py - hb) * 0.45);
    }
    return null;
  }

  // ---------- 注ぐ ----------
  setPour(id, p) { this.pours.set(id, p); }
  releasePour(id, extra) {
    const p = this.pours.get(id);
    if (!p) return;
    p.until = Math.max(this.time + extra, p.minUntil || 0);
  }
  updatePours(dt) {
    const P = this.P, r = this.rand;
    let pl = 0, wl = 0;
    for (const [id, p] of this.pours) {
      if (this.time > p.until) { this.pours.delete(id); continue; }
      if (p.kind === 'sand') {
        const col = SAND_COLORS[p.color];
        const n = p.rate || 12;
        for (let k = 0; k < n; k++) {
          const ang = r() * 6.283, rad = Math.sqrt(r()) * 0.07;
          const v = 0.97 + r() * 0.08;
          P.add(K_SAND, p.sx + Math.cos(ang) * rad, p.sy - r() * 0.15, p.sz + Math.sin(ang) * rad,
            (r() - 0.5) * 0.35, -0.4 - r() * 0.6, (r() - 0.5) * 0.35, 3,
            col[0] * v, col[1] * v, col[2] * v, 0.028 + r() * 0.02, 0.07);
        }
        pl += 1;
      } else {
        for (let k = 0; k < 6; k++) {
          const ang = r() * 6.283, rad = Math.sqrt(r()) * 0.16;
          P.add(K_WATER, p.sx + Math.cos(ang) * rad, p.sy - r() * 0.15, p.sz + Math.sin(ang) * rad,
            (r() - 0.5) * 0.5, -0.8 - r() * 0.8, (r() - 0.5) * 0.5, 3,
            0.55, 0.82, 1.0, 0.05 + r() * 0.03, 0);
        }
        wl += 1;
      }
    }
    this.pourLevel = pl; this.waterLevel = wl;
  }

  // ---------- 砂を積む ----------
  _dep(a, m, r, g, b) {
    if (m <= 0) return;
    this.H[a] += m;
    const f = m / LAYER > 1 ? 1 : m / LAYER;
    this.CR[a] += (r - this.CR[a]) * f;
    this.CG[a] += (g - this.CG[a]) * f;
    this.CB[a] += (b - this.CB[a]) * f;
    const k = 1 - m * 22;
    const kk = k < 0 ? 0 : k;
    this.W[a] *= kk; this.T[a] *= kk;
    const k2 = 1 - m * 40;
    this.R[a] *= k2 < 0 ? 0 : k2;
  }
  deposit(gi, gj, m, r, g, b) {
    let i = Math.floor(gi), j = Math.floor(gj);
    if (i < 1) i = 1; if (i > NX - 3) i = NX - 3;
    if (j < 1) j = 1; if (j > NZ - 3) j = NZ - 3;
    const fx = clamp(gi - i, 0, 1), fz = clamp(gj - j, 0, 1);
    const a = j * NX + i;
    this._dep(a, m * (1 - fx) * (1 - fz), r, g, b);
    this._dep(a + 1, m * fx * (1 - fz), r, g, b);
    this._dep(a + NX, m * (1 - fx) * fz, r, g, b);
    this._dep(a + NX + 1, m * fx * fz, r, g, b);
  }
  waterLand(x, z) {
    const gi = (x - X0) / C, gj = -z / C;
    const i0 = Math.round(gi), j0 = Math.round(gj);
    const R = 4;
    for (let j = j0 - R; j <= j0 + R; j++) {
      if (j < 1 || j > NZ - 2) continue;
      for (let i = i0 - R; i <= i0 + R; i++) {
        if (i < 1 || i > NX - 2) continue;
        const dd = Math.hypot(i - gi, j - gj) / R;
        if (dd > 1) continue;
        const a = j * NX + i;
        const w = 1 - dd * dd * 0.5;
        if (this.W[a] < w) this.W[a] = w;
        this.T[a] *= 0.97;
      }
    }
    const P = this.P, r = this.rand;
    if (r() < 0.5) {
      const y = this.hWorld(x, z) + 0.02;
      for (let k = 0; k < 2; k++) {
        P.add(K_SPRAY, x, y, z, (r() - 0.5) * 1.4, 1.0 + r() * 1.2, (r() - 0.5) * 1.4, 0.6, 0.75, 0.9, 1.0, 0.035, 0);
      }
    }
  }

  // ---------- 粒 ----------
  updateParticles(dt) {
    const P = this.P, r = this.rand;
    const G = 20;
    const wx = Math.cos(this.windAng), wd = Math.sin(this.windAng);
    for (let i = 0; i < P.n;) {
      const life = P.life[i] - dt;
      const k = P.k[i];
      if (life <= 0) {
        if (k === K_SAND) this.deposit((P.x[i] - X0) / C, -P.z[i] / C, P.m[i], P.r[i], P.g[i], P.b[i]);
        P.kill(i); continue;
      }
      P.life[i] = life;
      if (k === K_SAND || k === K_WATER) {
        P.vy[i] -= G * dt;
        P.x[i] += P.vx[i] * dt; P.y[i] += P.vy[i] * dt; P.z[i] += P.vz[i] * dt;
        const h = this.hWorld(P.x[i], P.z[i]);
        if (P.y[i] <= h) {
          if (k === K_SAND) this.deposit((P.x[i] - X0) / C, -P.z[i] / C, P.m[i], P.r[i], P.g[i], P.b[i]);
          else this.waterLand(P.x[i], P.z[i]);
          P.kill(i); continue;
        }
      } else if (k === K_SLIDE) {
        P.x[i] += P.vx[i] * dt; P.z[i] += P.vz[i] * dt;
        P.vx[i] *= 0.95; P.vz[i] *= 0.95;
        P.y[i] = this.hWorld(P.x[i], P.z[i]) + 0.025;
      } else if (k === K_WIND) {
        const sp = 2.2 + 2.6 * this.g;
        P.vx[i] += (wx * sp - P.vx[i]) * 2.5 * dt + (r() - 0.5) * 3 * dt;
        P.vz[i] += (-wd * sp - P.vz[i]) * 2.5 * dt + (r() - 0.5) * 3 * dt;
        P.vy[i] -= 2.4 * dt;
        P.x[i] += P.vx[i] * dt; P.y[i] += P.vy[i] * dt; P.z[i] += P.vz[i] * dt;
        const h = this.hWorld(P.x[i], P.z[i]);
        if (P.y[i] < h + 0.01) { P.y[i] = h + 0.01; P.vy[i] = Math.abs(P.vy[i]) * 0.3 + 0.25 + r() * 0.4; }
      } else if (k === K_SPRAY) {
        P.vy[i] -= G * 0.55 * dt;
        P.x[i] += P.vx[i] * dt; P.y[i] += P.vy[i] * dt; P.z[i] += P.vz[i] * dt;
        if (P.vy[i] < 0 && P.y[i] < this.hWorld(P.x[i], P.z[i])) { P.kill(i); continue; }
      } else if (k === K_SPARK) {
        P.y[i] += P.vy[i] * dt; P.vy[i] *= 0.96;
      }
      i++;
    }
  }

  // ---------- 安息角（しずかに崩れる） ----------
  updateThr() {
    const thr = this.thr, talN = this.talN, W = this.W;
    const base = C * TALUS;
    for (let a = 0; a < N; a++) thr[a] = base * talN[a] * (1 + WETK * W[a]);
  }
  _move(s, d, m) {
    const H = this.H;
    H[s] -= m; H[d] += m;
    const f = m / LAYER > 1 ? 1 : m / LAYER;
    this.CR[d] += (this.CR[s] - this.CR[d]) * f;
    this.CG[d] += (this.CG[s] - this.CG[d]) * f;
    this.CB[d] += (this.CB[s] - this.CB[d]) * f;
    this.W[d] += (this.W[s] - this.W[d]) * f;
  }
  relax(iters) {
    const H = this.H, thr = this.thr;
    const K = 0.21, SQ2 = Math.SQRT2;
    for (let it = 0; it < iters; it++) {
      const rev = ((this.frame + it) & 1) === 1;
      for (let jj = 0; jj < NZ - 1; jj++) {
        const j = rev ? NZ - 2 - jj : jj;
        const row = j * NX;
        for (let ii = 1; ii < NX - 1; ii++) {
          const i = rev ? NX - 1 - ii : ii;
          const a = row + i;
          const ha = H[a], ta = thr[a];
          // 右
          let b = a + 1, dh = ha - H[b], t = (ta + thr[b]) * 0.5;
          if (dh > t) this._move(a, b, (dh - t) * K); else if (-dh > t) this._move(b, a, (-dh - t) * K);
          // 奥
          b = a + NX; dh = H[a] - H[b]; t = (ta + thr[b]) * 0.5;
          if (dh > t) this._move(a, b, (dh - t) * K); else if (-dh > t) this._move(b, a, (-dh - t) * K);
          // 斜め
          b = a + NX + 1; dh = H[a] - H[b]; t = (ta + thr[b]) * 0.5 * SQ2;
          if (dh > t) this._move(a, b, (dh - t) * K * 0.7); else if (-dh > t) this._move(b, a, (-dh - t) * K * 0.7);
          b = a + NX - 1; dh = H[a] - H[b]; t = (ta + thr[b]) * 0.5 * SQ2;
          if (dh > t) this._move(a, b, (dh - t) * K * 0.7); else if (-dh > t) this._move(b, a, (-dh - t) * K * 0.7);
        }
      }
    }
  }

  // ---------- なだれ（頂上から崩れて筋を残す） ----------
  avalancheCheck() {
    if (this.time < this.nextAv || this.packets.length > 70 || this.avs.length > 2) return;
    const H = this.H, B = this.B, W = this.W, r = this.rand;
    let best = -1, bestScore = -1e9;
    for (let j = 3; j < NZ - 3; j += 2) {
      const bj = B[j];
      for (let i = 3 + (this.frame & 1); i < NX - 3; i += 2) {
        const a = j * NX + i;
        const rel = H[a] - bj;
        if (rel < 0.5) continue;
        const gx = (H[a + 1] - H[a - 1]) * 0.5, gz = (H[a + NX] - H[a - NX]) * 0.5;
        const s = Math.sqrt(gx * gx + gz * gz);
        const trig = C * TRIG * (1 + WETK * W[a]);
        if (s <= trig) continue;
        const score = rel + r() * 0.5 + (s - trig) * 12;
        if (score > bestScore) { bestScore = score; best = a; }
      }
    }
    if (best >= 0) {
      this.startAvalanche(best);
      this.nextAv = this.time + 0.7 + r() * 1.3;
    }
  }
  startAvalanche(a) {
    const H = this.H, r = this.rand;
    const i = a % NX, j = (a / NX) | 0;
    const gx = (H[a + 1] - H[a - 1]) * 0.5, gz = (H[a + NX] - H[a - NX]) * 0.5;
    const s = Math.hypot(gx, gz) || 1;
    const n = 7 + ((r() * 9) | 0);
    this.avs.push({ gi: i + 0.5, gj: j + 0.5, dx: -gx / s, dz: -gz / s, n, timer: 0, w: 0.25 + r() * 0.6 });
    this.events.push({ type: 'avalanche', size: n, x: X0 + i * C, d: j * C });
  }
  updateAvalanches() {
    const r = this.rand;
    for (let k = this.avs.length - 1; k >= 0; k--) {
      const av = this.avs[k];
      if (--av.timer > 0) continue;
      const px = -av.dz, pz = av.dx;
      const off = (r() - 0.5) * av.w * 2;
      this.packets.push({
        gi: av.gi + px * off - av.dx * 0.6, gj: av.gj + pz * off - av.dz * 0.6,
        vx: av.dx * 0.15, vz: av.dz * 0.15, m: 0, r: 0, g: 0, b: 0, age: 0, life: 260,
      });
      av.timer = 2 + ((r() * 3) | 0);
      if (--av.n <= 0) this.avs.splice(k, 1);
    }
  }
  _take(a, j, e, p) {
    const avail = this.H[a] - this.B[j] + 0.02;
    if (avail <= 0) return 0;
    const t = e < avail ? e : avail;
    this.H[a] -= t;
    const m = p.m + t;
    p.r = (p.r * p.m + this.CR[a] * t) / m;
    p.g = (p.g * p.m + this.CG[a] * t) / m;
    p.b = (p.b * p.m + this.CB[a] * t) / m;
    p.m = m;
    return t;
  }
  _give(a, m, p) {
    if (m <= 0) return;
    this.H[a] += m;
    const f = m / LAYER > 1 ? 1 : m / LAYER;
    this.CR[a] += (p.r - this.CR[a]) * f;
    this.CG[a] += (p.g - this.CG[a]) * f;
    this.CB[a] += (p.b - this.CB[a]) * f;
    this.W[a] *= 1 - f * 0.8;
  }
  updatePackets() {
    const H = this.H, W = this.W, T = this.T, P = this.P, r = this.rand;
    const decos = this.decos;
    for (let k = this.packets.length - 1; k >= 0; k--) {
      const p = this.packets[k];
      p.age++; p.life--;
      let i = p.gi | 0, j = p.gj | 0;
      if (i < 2 || i > NX - 3 || j < 2 || j > NZ - 3) {
        this._give(this.idx(clamp(p.gi, 2, NX - 3), clamp(p.gj, 2, NZ - 3)), p.m, p);
        this.packets.splice(k, 1); continue;
      }
      let a = j * NX + i;
      const gx = (H[a + 1] - H[a - 1]) * 0.5, gz = (H[a + NX] - H[a - NX]) * 0.5;
      const s = Math.sqrt(gx * gx + gz * gz);
      p.vx = p.vx * 0.86 - gx * 3.0;
      p.vz = p.vz * 0.86 - gz * 3.0;
      let sp = Math.hypot(p.vx, p.vz);
      const MAXV = 0.55;
      if (sp > MAXV) { p.vx *= MAXV / sp; p.vz *= MAXV / sp; sp = MAXV; }
      p.gi += p.vx; p.gj += p.vz;
      i = p.gi | 0; j = p.gj | 0;
      if (i < 2 || i > NX - 3 || j < 2 || j > NZ - 3) continue;
      a = j * NX + i;
      const nx = sp > 1e-4 ? -p.vz / sp : 0, nz = sp > 1e-4 ? p.vx / sp : 0;
      const side1 = this.idx(p.gi + nx * 1.2, p.gj + nz * 1.2);
      const side2 = this.idx(p.gi - nx * 1.2, p.gj - nz * 1.2);
      const tdyn = C * TDYN * (1 + WETK * W[a]);
      if (s > tdyn && sp > 0.04) {
        const e = Math.min(0.016, (s - tdyn) * 0.55);
        this._take(a, j, e, p);
        this._take(side1, (side1 / NX) | 0, e * 0.4, p);
        this._take(side2, (side2 / NX) | 0, e * 0.4, p);
      }
      if (s < C * 0.3 || sp < 0.1) {
        const dep = p.m * (sp < 0.1 ? 0.45 : 0.2);
        this._give(a, dep * 0.6, p);
        this._give(side1, dep * 0.2, p);
        this._give(side2, dep * 0.2, p);
        p.m -= dep;
      }
      const tm = Math.min(1, 0.45 + p.m * 10) * (s > C * 0.35 ? 1 : 0.45);
      if (T[a] < tm) T[a] = tm;
      const ts = tm * 0.45;
      if (T[side1] < ts) T[side1] = ts;
      if (T[side2] < ts) T[side2] = ts;
      // 見える粒
      if (p.m > 0.002) {
        const wx = X0 + p.gi * C, wz = -p.gj * C;
        const n = p.m > 0.02 ? 2 : 1;
        for (let q = 0; q < n; q++) {
          const v = 0.9 + r() * 0.15;
          P.add(K_SLIDE, wx + (r() - 0.5) * 0.12, 0, wz + (r() - 0.5) * 0.12,
            p.vx * C * 60 * (0.6 + r() * 0.5), 0, p.vz * C * 60 * (0.6 + r() * 0.5) * -1,
            0.25 + r() * 0.2, p.r * v, p.g * v, p.b * v, 0.035 + r() * 0.02, 0);
        }
      }
      // 貝がらは いっしょに すべる
      for (let q = 0; q < decos.length; q++) {
        const dc = decos[q];
        if (dc.upright || dc.a === CRAB_A) continue;
        const ddx = dc.gi - p.gi, ddz = dc.gj - p.gj;
        if (ddx * ddx + ddz * ddz < 2.2) { dc.vx += p.vx * 0.25; dc.vz += p.vz * 0.25; }
      }
      if ((p.m < 0.0006 && p.age > 8) || p.life <= 0) {
        this._give(a, p.m, p);
        this.packets.splice(k, 1);
      }
    }
  }

  // ---------- 風 ----------
  updateGust(dt) {
    const r = this.rand;
    if (!this.gust && this.time >= this.nextGust) {
      const side = r() < 0.5 ? -1 : 1;
      this.gust = { t: 0, dur: 5 + r() * 3, peak: 0.65 + r() * 0.35, ang: -Math.PI / 2 + side * (0.55 + r() * 0.5) };
      if (this.time < 20) this.gust.peak = 1;
      this.events.push({ type: 'gust', peak: this.gust.peak });
    }
    if (this.gust) {
      const G = this.gust;
      G.t += dt;
      this.windAng += (G.ang - this.windAng) * Math.min(1, dt * 0.6);
      const u = G.t / G.dur;
      this.g = u >= 1 ? 0 : G.peak * Math.pow(Math.sin(Math.PI * u), 0.8) * (0.85 + 0.15 * Math.sin(G.t * 7.0));
      if (u >= 1) { this.gust = null; this.nextGust = this.time + 14 + r() * 12; }
    } else this.g = 0;
  }
  windStep(dt) {
    const g = this.g;
    if (g < 0.04) return;
    const H = this.H, B = this.B, W = this.W, T = this.T, R = this.R, r = this.rand, P = this.P;
    const wx = Math.cos(this.windAng), wd = Math.sin(this.windAng);
    const ux = Math.round(-wx * 2), uz = Math.round(-wd * 2);
    const up = uz * NX + ux;
    const K = 0.0035 * g;
    const jMax = Math.min(NZ - 8, Math.floor((this.ds - 0.8) / C));
    const ripG = 0.035 * g * dt;
    for (let j = 8; j < jMax; j++) {
      const bj = B[j];
      for (let i = 8; i < NX - 8; i++) {
        const a = j * NX + i;
        const w = W[a];
        if (w > 0.35) continue;
        const e = H[a] - H[a + up];
        if (e < 0.012 && e > -0.012) { const rr = R[a] + ripG; R[a] = rr > 1 ? 1 : rr; }
        if (e < 0.01) continue;
        const rel = H[a] - bj;
        if (rel < 0.06) continue;
        let q = (e - 0.01) * K * (1 - w * 2.8);
        if (q > rel * 0.1) q = rel * 0.1;
        // 風下に なめらかに 落とす（3か所に分ける）
        for (let s2 = 0; s2 < 3; s2++) {
          const L = 2.5 + s2 * 1.6;
          const li = i + Math.round(wx * L), lj = j + Math.round(wd * L);
          if (li < 1 || li > NX - 2 || lj < 1 || lj > NZ - 2) continue;
          this._move(a, lj * NX + li, q / 3);
        }
        T[a] *= 1 - 0.25 * g * dt;
        if (q > 0.0002 && r() < q * 160) {
          const x = X0 + i * C, z = -j * C;
          P.add(K_WIND, x, H[a] + 0.03, z, wx * 2, 0.6 + r() * 1.2, -wd * 2, 0.8 + r() * 1.2,
            this.CR[a] * 1.1 + 0.06, this.CG[a] * 1.1 + 0.06, this.CB[a] * 1.1 + 0.06, 0.035 + r() * 0.025, 0);
        }
      }
    }
    // 地面をはう砂の帯（小さなかたまりで流れる）
    const n = Math.floor(g * 7 + r());
    for (let k = 0; k < n; k++) {
      const x = (r() - 0.5) * 17, d = 1.2 + r() * (this.ds - 2.5);
      const a = this.idx((x - X0) / C, d / C);
      if (W[a] > 0.4) continue;
      const m = 5 + ((r() * 6) | 0);
      for (let q2 = 0; q2 < m; q2++) {
        const ox = (r() - 0.5) * 0.7 * wx, od = (r() - 0.5) * 0.12 + (r() - 0.5) * 0.7 * wd;
        P.add(K_WIND, x + ox, H[a] + 0.02 + r() * 0.06, -d + od, wx * 3, 0.15 + r() * 0.35, -wd * 3, 0.8 + r() * 1.0,
          this.CR[a] * 0.6 + 0.42, this.CG[a] * 0.6 + 0.41, this.CB[a] * 0.6 + 0.4, 0.038 + r() * 0.025, 0);
      }
    }
  }

  // ---------- 波 ----------
  spawnWave(big) {
    const r = this.rand;
    const w = big
      ? { t: 0, big: true, A: 5.4, ta: 5.0, tu: 3.4, tb: 6.0, amp: 0.58, d0: 17 }
      : { t: 0, big: false, A: 0.8 + r() * 1.6, ta: 2.8, tu: 1.5 + r() * 0.5, tb: 2.6, amp: 0.14 + r() * 0.12, d0: 14.5 };
    w.p1 = r() * 6.28; w.p2 = r() * 6.28; w.crashed = false; w.stamped = false;
    this.waves.push(w);
    if (big) this.events.push({ type: 'bigcome' });
  }
  waveA(w, i) {
    const x = X0 + i * C;
    return w.A * (1 + 0.22 * Math.sin(x * 0.33 + w.p1) + 0.12 * Math.sin(x * 0.8 + w.p2));
  }
  updateWaves(dt) {
    const r = this.rand;
    if (this.time >= this.bigWaveAt) {
      // 大波（はじめは 30 秒で必ず来る。その後は 1分半〜2分ごと）
      this.bigWaveAt = this.time + 95 + r() * 40; this.bigCount++;
      this.spawnWave(true);
      this.nextWave = this.time + 11;
    } else if (this.time >= this.nextWave) {
      this.spawnWave(false);
      this.nextWave = this.time + 6 + r() * 3;
    }
    let draw = 0;
    for (const w of this.waves) {
      if (w.big && w.t < w.ta) { const u = w.t / w.ta; draw = Math.max(draw, smooth(0, 0.5, u) * (1 - smooth(0.8, 1.0, u)) * 1.3); }
    }
    this.ds = 9.5 + 0.35 * Math.sin(this.time * 6.2832 / 170) + draw;
    this.sea = baseAt(this.ds);
    const front = this.front, t = this.time;
    for (let i = 0; i < NX; i++) front[i] = this.ds + 0.22 + 0.12 * Math.sin(t * 1.3 + i * 0.07) + 0.06 * Math.sin(t * 2.1 - i * 0.13);
    this.crests.length = 0;
    this.waveBig = 0;
    for (let k = this.waves.length - 1; k >= 0; k--) {
      const w = this.waves[k];
      w.t += dt;
      if (w.t < w.ta) {
        const u = w.t / w.ta;
        const d = this.ds + (w.d0 - this.ds) * Math.pow(1 - u, 1.25);
        const amp = w.amp * smooth(0, 0.3, u) * (1 - smooth(0.82, 1.0, u) * 0.92);
        this.crests.push({ d, amp, foam: smooth(0.45, 0.85, u), p1: w.p1, p2: w.p2, big: w.big });
      } else if (w.t < w.ta + w.tu) {
        const u = (w.t - w.ta) / w.tu;
        const kk = 1 - Math.pow(1 - u, 2.6);
        for (let i = 0; i < NX; i++) { const f = this.ds - this.waveA(w, i) * kk; if (f < front[i]) front[i] = f; }
        if (!w.crashed) {
          w.crashed = true;
          this.events.push({ type: w.big ? 'bigcrash' : 'crash', A: w.A });
          this.spray(w);
        }
        if (w.big) this.waveBig = 1;
      } else if (w.t < w.ta + w.tu + w.tb) {
        if (!w.stamped) { w.stamped = true; this.stampFoam(w); }
        const u = (w.t - w.ta - w.tu) / w.tb;
        const kk = 1 - u * u * (3 - 2 * u);
        for (let i = 0; i < NX; i++) { const f = this.ds - this.waveA(w, i) * kk + 0.35 * u; if (f < front[i]) front[i] = f; }
        if (w.big) this.waveBig = Math.max(this.waveBig, 1 - u);
      } else {
        this.waves.splice(k, 1);
      }
    }
  }
  spray(w) {
    const P = this.P, r = this.rand;
    const n = w.big ? 420 : 70;
    for (let k = 0; k < n; k++) {
      const x = (r() - 0.5) * 20;
      const d = this.ds + 0.2 + r() * 0.6;
      const y = this.sea + 0.05;
      const up = w.big ? 2.5 + r() * 3.5 : 1.0 + r() * 1.6;
      P.add(K_SPRAY, x, y, -d, (r() - 0.5) * 1.2, up, (r() - 0.2) * (w.big ? 3 : 1.4), 1.2 + r() * 0.6,
        0.95, 0.98, 1.0, 0.04 + r() * 0.05, 0);
    }
  }
  stampFoam(w) {
    const F = this.F, r = this.rand;
    for (let i = 1; i < NX - 1; i++) {
      const f = this.ds - this.waveA(w, i);
      const j0 = Math.round(f / C);
      for (let j = j0 - 1; j <= j0 + 4; j++) {
        if (j < 1 || j > NZ - 2) continue;
        const a = j * NX + i;
        const v = 0.95 - Math.abs(j - j0 - 0.5) * 0.14 + r() * 0.1;
        if (v > F[a]) F[a] = v;
      }
    }
    // 波が貝を運んでくる
    const visible = (x) => Math.abs(x) < 7.5;
    if (w.big) {
      const n = 5 + ((r() * 3) | 0);
      for (let k = 0; k < n; k++) {
        const x = -7 + 14 * (k + r() * 0.8) / n;
        const i = Math.round((x - X0) / C);
        const d = this.ds - this.waveA(w, i) + 0.2 + r() * 0.5;
        const kind = SHELLS[(r() * SHELLS.length) | 0];
        const dc = this.addDeco(kind, i, d / C, { wave: true });
        dc.born = this.time + k * 0.15;
        const sx = X0 + dc.gi * C, sz = -dc.gj * C, sy = this.hGrid(dc.gi, dc.gj);
        for (let q = 0; q < 8; q++) {
          const ang = q / 8 * 6.283;
          this.P.add(K_SPARK, sx + Math.cos(ang) * 0.35, sy + 0.2 + r() * 0.3, sz + Math.sin(ang) * 0.25,
            0, 0.5 + r() * 0.5, 0, 1.0 + r() * 0.6, 1.0, 0.97, 0.7, 0.08 + r() * 0.05, 0);
        }
      }
      this.events.push({ type: 'gift' });
    } else if (r() < 0.3) {
      const x = (r() - 0.5) * 14;
      if (visible(x)) {
        const i = Math.round((x - X0) / C);
        const d = this.ds - this.waveA(w, i) + 0.2;
        const waveShells = this.decos.filter(d2 => d2.wave && !d2.die);
        if (waveShells.length >= 10) waveShells[0].die = true;
        this.addDeco(SHELLS[(r() * SHELLS.length) | 0], i, d / C, { wave: true });
      }
    }
  }
  swash(dt) {
    const H = this.H, B = this.B, W = this.W, T = this.T, R = this.R, cov = this.cov, front = this.front;
    const sea = this.sea;
    const k = (0.05 + 0.08 * this.waveBig) * dt * 30;
    const jStartAll = Math.max(1, Math.floor((this.ds - 6.5) / C));
    cov.fill(0, jStartAll * NX);
    for (let i = 1; i < NX - 1; i++) {
      const f = front[i];
      const j0 = Math.max(1, Math.floor(f / C));
      for (let j = j0; j < NZ - 1; j++) {
        const a = j * NX + i, d = j * C;
        let wY = sea;
        if (d > f) { const y2 = B[j] + 0.11 * smooth(0, 0.9, d - f); if (y2 > wY) wY = y2; }
        if (H[a] > wY + 0.02) continue;
        cov[a] = 1;
        W[a] = 1; T[a] *= 0.95; R[a] *= 0.97;
      }
    }
    // 水の下の砂はならされる（質量保存）
    for (let j = jStartAll; j < NZ - 1; j++) {
      const bj = B[j], bj1 = B[j + 1];
      for (let i = 1; i < NX - 1; i++) {
        const a = j * NX + i;
        if (!cov[a]) continue;
        const ra = H[a] - bj;
        let b = a + 1, m = (ra - (H[b] - bj)) * k;
        H[a] -= m; H[b] += m;
        b = a + NX; m = ((H[a] - bj) - (H[b] - bj1)) * k;
        H[a] -= m; H[b] += m;
        if (!cov[a - 1]) { b = a - 1; m = ((H[a] - bj) - (H[b] - bj)) * k; H[a] -= m; H[b] += m; }
        if (!cov[a - NX]) { b = a - NX; m = ((H[a] - bj) - (H[b] - B[j - 1])) * k; H[a] -= m; H[b] += m; }
      }
    }
  }

  // ---------- ぬれ・乾き・あとの消え方 ----------
  wetStep(dt) {
    const W = this.W, dryN = this.dryN, H = this.H, T = this.T, F = this.F;
    const dry = dt / 42;
    const sea = this.sea + 0.015;
    const tf = 1 - dt / 45;
    for (let j = 1; j < NZ - 1; j++) {
      for (let i = 1; i < NX - 1; i++) {
        const a = j * NX + i;
        let w = W[a];
        let m = W[a - 1]; if (W[a + 1] > m) m = W[a + 1]; if (W[a - NX] > m) m = W[a - NX]; if (W[a + NX] > m) m = W[a + NX];
        if (m > w + 0.05) w += (m - w) * 0.012 * dryN[a];
        w -= dry * dryN[a] * (1.3 - 0.6 * w);
        if (H[a] < sea) w = 1;
        W[a] = w < 0 ? 0 : w;
        T[a] *= tf;
        const fv = F[a];
        if (fv > 0) F[a] = fv - dt * (0.06 + 0.1 * dryN[a]) < 0 ? 0 : fv - dt * (0.06 + 0.1 * dryN[a]);
      }
    }
  }

  // ---------- 影（左から日がさす） ----------
  shadowSweep() {
    const H = this.H, S = this.S;
    const drop = C * SUN_TAN;
    for (let j = 0; j < NZ; j++) {
      let s = -1e9;
      const row = j * NX;
      for (let i = 0; i < NX; i++) {
        const a = row + i;
        s -= drop;
        const h = H[a];
        if (h >= s) { s = h; S[a] = 0; }
        else { const v = (s - h) / 0.05; S[a] = v > 1 ? 1 : v; }
      }
    }
  }

  // ---------- 飾り ----------
  addDeco(a, gi, gj, opts = {}) {
    const r = this.rand;
    const upright = a >= 8 && a <= 12;
    const dc = {
      a, gi: clamp(gi, 4, NX - 5), gj: clamp(gj, 11, NZ - 30), rot: r() * 6.283,
      size: (DECO_SIZE[a] || 0.6) * (0.9 + r() * 0.2), born: opts.born ?? this.time,
      vx: 0, vz: 0, upright, phase: r() * 6.283, wave: !!opts.wave, alpha: 1, die: false,
    };
    this.decos.push(dc);
    if (this.decos.length > 220) {
      const old = this.decos.find(d => !d.die && d.a !== CRAB_A);
      if (old) old.die = true;
    }
    return dc;
  }
  placeDeco(kind, gi, gj) {
    const r = this.rand;
    const list = kind === 'flower' ? FLOWERS : SHELLS;
    let a;
    do { a = list[(r() * list.length) | 0]; } while (a === this.lastDecoIdx && list.length > 1);
    this.lastDecoIdx = a;
    const maxJ = (this.ds - 0.4) / C;
    const dc = this.addDeco(a, gi, Math.min(gj, maxJ));
    // きらきら
    const x = X0 + dc.gi * C, z = -dc.gj * C, y = this.hGrid(dc.gi, dc.gj);
    for (let k = 0; k < 12; k++) {
      const ang = k / 12 * 6.283 + r() * 0.3;
      this.P.add(K_SPARK, x + Math.cos(ang) * (0.25 + r() * 0.25), y + 0.15 + r() * 0.4, z + Math.sin(ang) * (0.2 + r() * 0.2),
        0, 0.6 + r() * 0.6, 0, 0.7 + r() * 0.5, 1.0, 0.95, 0.6 + r() * 0.4, 0.07 + r() * 0.06, 0);
    }
    this.events.push({ type: kind === 'flower' ? 'flower' : 'shell' });
  }
  updateDecos(dt) {
    const front = this.front;
    for (let k = this.decos.length - 1; k >= 0; k--) {
      const dc = this.decos[k];
      if (dc.die) { dc.alpha -= dt * 0.6; if (dc.alpha <= 0) { this.decos.splice(k, 1); continue; } }
      if (dc.upright || dc.isCrab) continue;
      // 波でゆれる
      const i = Math.round(dc.gi);
      if (i > 0 && i < NX && dc.gj * C > front[i]) {
        const back = this.waves.some(w => w.t > w.ta + w.tu && w.t < w.ta + w.tu + w.tb);
        dc.vz += (back ? 0.004 : -0.006) * (0.5 + this.rand());
        dc.vx += (this.rand() - 0.5) * 0.004;
        if (dc.wave && dc.die === false && back && this.decos.filter(d => d.wave).length > 12 && this.rand() < 0.002) dc.die = true;
      }
      dc.gi += dc.vx; dc.gj += dc.vz;
      dc.vx *= 0.82; dc.vz *= 0.82;
      dc.gi = clamp(dc.gi, 4, NX - 5);
      dc.gj = clamp(dc.gj, 11, (this.ds - 0.3) / C);
      if (Math.abs(dc.vx) + Math.abs(dc.vz) > 0.01) dc.rot += (dc.vx - dc.vz) * 0.2;
    }
  }

  // ---------- かに（ときどき散歩して足あとを残す） ----------
  updateCrab(dt) {
    const r = this.rand;
    if (!this.crab && this.time >= this.nextCrab) {
      const dir = r() < 0.5 ? 1 : -1;
      const d = this.ds - 1.7 - r() * 1.0;
      const x0 = dir > 0 ? -8.6 : 8.6;
      this.crab = this.addDeco(CRAB_A, (x0 - X0) / C, d / C, {});
      this.crab.gi = (x0 - X0) / C;
      this.crab.size = 1.15; this.crab.rot = 0; this.crab.dir = dir; this.crab.walk = 0; this.crab.hop = 0;
      this.crab.speed = 0.7; this.crab.pause = 0; this.crab.isCrab = true; this.crab.stepAcc = 0;
      this.events.push({ type: 'crab' });
    }
    const cb = this.crab;
    if (!cb) return;
    if (cb.pause > 0) { cb.pause -= dt; }
    else {
      const sp = cb.speed * (cb.hop > 0 ? 3 : 1);
      cb.gi += cb.dir * sp * dt / C;
      cb.walk += dt * (cb.hop > 0 ? 30 : 12);
      const targetJ = (this.ds - 1.9) / C;
      cb.gj += (targetJ - cb.gj) * dt * 0.3 + Math.sin(this.time * 0.9) * 0.02;
      cb.stepAcc += sp * dt;
      if (cb.stepAcc > 0.12) {
        cb.stepAcc = 0;
        const side = (Math.floor(cb.walk) & 1) ? 1 : -1;
        const a = this.idx(cb.gi, cb.gj + side * 1.6);
        this.T[a] = Math.min(1, this.T[a] + 0.55);
      }
      if (r() < dt * 0.15) cb.pause = 0.6 + r() * 1.2;
    }
    if (cb.hop > 0) cb.hop -= dt;
    cb.a = (Math.floor(cb.walk) & 1) ? CRAB_B : CRAB_A;
    const cx = X0 + cb.gi * C;
    if ((cb.dir > 0 && cx > 9.0) || (cb.dir < 0 && cx < -9.0)) {
      const k = this.decos.indexOf(cb);
      if (k >= 0) this.decos.splice(k, 1);
      this.crab = null; this.nextCrab = this.time + 55 + r() * 35;
    }
  }
  pokeCrab(gi, gj) {
    const cb = this.crab;
    if (!cb) return false;
    if (Math.hypot(cb.gi - gi, cb.gj - gj) < 9) { cb.hop = 1.2; cb.pause = 0; this.events.push({ type: 'crabhop' }); return true; }
    return false;
  }

  // ---------- 1ステップ ----------
  step(dt) {
    this.time += dt;
    this.frame++;
    const f = this.frame;
    this.updateGust(dt);
    this.updatePours(dt);
    this.updateParticles(dt);
    this.updateAvalanches();
    this.updatePackets();
    if ((f & 1) === 0) this.updateThr();
    this.relax(2);
    this.updateWaves(dt);
    if ((f & 1) === 0) {
      this.swash(dt * 2);
      this.wetStep(dt * 2);
      this.windStep(dt * 2);
      this.shadowSweep();
    }
    if (f % 10 === 0) this.avalancheCheck();
    this.updateDecos(dt);
    this.updateCrab(dt);
  }
}
