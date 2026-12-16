'use strict';
// 霜柱の地面シミュレーション
// 高さ = 土台(base) + 霜柱(pil)×(ひび割れ補正) + 砕けた氷の粒(grain)、その上に水(water)
(function () {
  const D5 = window.D5;
  const { clamp, smoothstep, fbm, rng, hash2 } = D5;

  // ---------- 長靴の底 ----------
  // u: つま先方向(m), v: 横方向(m, +が内側)
  function ellSDF(u, v, a, b) {
    const k = Math.sqrt((u / a) * (u / a) + (v / b) * (v / b));
    return (k - 1) * Math.min(a, b);
  }
  function smin(a, b, k) {
    const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
    return b + (a - b) * h - k * h * (1 - h);
  }
  D5.soleSDF = function (u, v) {
    const f = ellSDF(u - 0.03, v - 0.004, 0.056, 0.033);
    const h = ellSDF(u + 0.05, v + 0.002, 0.037, 0.027);
    return smin(f, h, 0.022);
  };
  D5.soleCov = function (sdf) {
    return clamp(0.5 - sdf / 0.007, 0, 1);
  };
  // 靴底の凹凸（1=深い）
  D5.soleTread = function (u, v, sdf) {
    let val = 0.5;
    if (sdf > -0.005) val = 0.88; // ふち
    const t = (u + Math.abs(v) * 0.55) / 0.0125;
    const fr = t - Math.floor(t);
    const lug = smoothstep(0.3, 0.42, fr) - smoothstep(0.8, 0.92, fr);
    val = Math.max(val, 0.42 + 0.58 * lug);
    if (u > -0.022 && u < -0.004) val *= 0.55; // 土踏まず
    // かかとの丸いマーク
    const hd = Math.hypot(u + 0.052, v);
    if (hd < 0.012 && hd > 0.007) val = 0.95;
    return val;
  };

  const HO = -0.04, HR = 0.14; // 高さのエンコード範囲
  D5.HO = HO; D5.HR = HR;

  class Sim {
    constructor(cfg) {
      const S = this;
      S.NX = cfg.NX; S.NZ = cfg.NZ; S.dx = cfg.dx; S.x0 = cfg.x0; S.z0 = cfg.z0;
      S.W = S.NX * S.dx; S.D = S.NZ * S.dx;
      const N = (S.N = S.NX * S.NZ);
      const F = () => new Float32Array(N);
      S.base = F(); S.base0 = F(); S.pil = F(); S.pilMax = F(); S.grain = F(); S.wet = F(); S.water = F();
      S.frost = F(); S.comp = F(); S.crack = F(); S.bare = F(); S.frz = F(); S.crust = F(); S.H = F(); S.Hs = F(); S.pilE = F(); S.vis = F(); S.ao = F();
      S.nx = F(); S.nz = F(); S.top = F(); S.pilD = F(); S.tree = F(); S.edgeN = F(); S.sun = F(); S.lastT = F();
      S.tmp = F(); S.tmp2 = F(); S.tmp3 = F(); S.tmp4 = F();
      S.lastT.fill(-100);
      S.vis.fill(1); S.ao.fill(1);
      S.time = 0;
      S.frame = 0;
      S.events = [];
      S.queue = [];
      S.anims = [];
      S.slowAcc = 0;
      S.melts = [];
      S.texA = new Uint8Array(N * 4);
      S.texB = new Uint8Array(N * 4);
      S.texC = new Uint8Array(N * 4);
      S.texD = new Uint8Array(N * 4);
      S.R = rng(cfg.seed || 7);
      S.buildPlates();
      S.buildTerrain(cfg.hollows || []);
      S.derive();
      S.computeAO();
    }

    idx(i, j) { return j * this.NX + i; }
    cx(i) { return this.x0 + (i + 0.5) * this.dx; }
    cz(j) { return this.z0 + (j + 0.5) * this.dx; }

    // ---------- ボロノイの板（持ち上がった土の板） ----------
    buildPlates() {
      const S = this, { NX, NZ, dx } = S, R = S.R;
      const sp = 7;
      const GX = Math.ceil(NX / sp) + 2, GZ = Math.ceil(NZ / sp) + 2;
      const seeds = new Float32Array(GX * GZ * 2);
      for (let gj = 0; gj < GZ; gj++)
        for (let gi = 0; gi < GX; gi++) {
          const s = (gj * GX + gi) * 2;
          seeds[s] = (gi - 1 + 0.04 + 0.92 * R()) * sp;
          seeds[s + 1] = (gj - 1 + 0.04 + 0.92 * R()) * sp;
        }
      const NP = (S.NP = GX * GZ);
      const plate = (S.plate = new Int32Array(S.N));
      const plate2 = (S.plate2 = new Int32Array(S.N));
      const pb = (S.pb = new Float32Array(S.N));
      const nbSets = Array.from({ length: NP }, () => new Set());
      for (let j = 0; j < NZ; j++)
        for (let i = 0; i < NX; i++) {
          const ci = i + 0.5, cj = j + 0.5;
          const gi = Math.floor(ci / sp) + 1, gj = Math.floor(cj / sp) + 1;
          let d1 = 1e9, d2 = 1e9, id1 = 0, id2 = 0;
          for (let dj = -1; dj <= 1; dj++)
            for (let di = -1; di <= 1; di++) {
              const id = (gj + dj) * GX + (gi + di);
              const ddx = seeds[id * 2] - ci, ddz = seeds[id * 2 + 1] - cj;
              const d = ddx * ddx + ddz * ddz;
              if (d < d1) { d2 = d1; id2 = id1; d1 = d; id1 = id; }
              else if (d < d2) { d2 = d; id2 = id; }
            }
          const k = j * NX + i;
          plate[k] = id1;
          plate2[k] = id2;
          const sx = seeds[id2 * 2] - seeds[id1 * 2], sz = seeds[id2 * 2 + 1] - seeds[id1 * 2 + 1];
          const edge = (d2 - d1) / (2 * Math.hypot(sx, sz) + 1e-6);
          // 境目は隣の板となめらかにつなぐ（段差のギザギザ防止）
          pb[k] = 0.5 * (1 - smoothstep(0, 0.85, edge));
          const a = Math.min(id1, id2), b = Math.max(id1, id2);
          const hs = hash2(a, b, 3);
          const strength = hs < 0.3 ? 0.65 + 0.35 * (hs / 0.3) : 0.3 * hash2(a, b, 5);
          S.crack[k] = (1 - smoothstep(0.2, 1.0, edge)) * strength;
          S.bare[k] = strength > 0.6 ? (1 - smoothstep(0.8, 1.7, edge)) * smoothstep(0.55, 0.8, fbm(i * 0.21, j * 0.21, 2, 0, 0, 71)) * 0.55 : 0;
        }
      // 隣接
      for (let j = 0; j < NZ; j++)
        for (let i = 0; i < NX; i++) {
          const k = j * NX + i, p = plate[k];
          if (i < NX - 1 && plate[k + 1] !== p) { nbSets[p].add(plate[k + 1]); nbSets[plate[k + 1]].add(p); }
          if (j < NZ - 1 && plate[k + NX] !== p) { nbSets[p].add(plate[k + NX]); nbSets[plate[k + NX]].add(p); }
        }
      S.plateNb = nbSets.map((s) => Array.from(s));
      // セル一覧
      const cnt = new Int32Array(NP);
      for (let k = 0; k < S.N; k++) cnt[plate[k]]++;
      const start = new Int32Array(NP + 1);
      for (let p = 0; p < NP; p++) start[p + 1] = start[p] + cnt[p];
      const fill = new Int32Array(NP);
      const cells = new Int32Array(S.N);
      for (let k = 0; k < S.N; k++) { const p = plate[k]; cells[start[p] + fill[p]++] = k; }
      S.plateStart = start; S.plateCells = cells;
      S.plateCx = new Float32Array(NP); S.plateCz = new Float32Array(NP);
      for (let p = 0; p < NP; p++) {
        let sx = 0, sz = 0;
        const n = start[p + 1] - start[p];
        for (let c = start[p]; c < start[p + 1]; c++) {
          const k = cells[c];
          sx += S.cx(k % NX); sz += S.cz((k / NX) | 0);
        }
        S.plateCx[p] = n ? sx / n : 0; S.plateCz[p] = n ? sz / n : 0;
      }
      // ところどころ土がはがれて霜柱の頭が見えている板
      for (let p = 0; p < NP; p++) {
        if (R() < 0.022) {
          for (let c = start[p]; c < start[p + 1]; c++) {
            const k = cells[c];
            S.bare[k] = Math.max(S.bare[k], 0.55 + 0.4 * fbm((k % NX) * 0.3, ((k / NX) | 0) * 0.3, 2, 0, 0, 73));
          }
        }
      }
      S.plateBusy = new Float32Array(NP).fill(-10);
      S.plateF = new Float32Array(NP).fill(1);
      S.plateTilt = new Float32Array(NP);
      S.plateDx = new Float32Array(NP);
      S.plateDz = new Float32Array(NP);
      S.plateLast = new Float32Array(NP).fill(-100);
      S.cellX = new Float32Array(S.N); S.cellZ = new Float32Array(S.N);
      for (let k = 0; k < S.N; k++) { S.cellX[k] = S.cx(k % NX); S.cellZ[k] = S.cz((k / NX) | 0); }
      S.plateLift = new Float32Array(NP);
      S.plateTx = new Float32Array(NP); S.plateTz = new Float32Array(NP);
      for (let p = 0; p < NP; p++) {
        S.plateLift[p] = 0.046 + 0.01 * R();
        S.plateTx[p] = (R() - 0.5) * 0.09;
        S.plateTz[p] = (R() - 0.5) * 0.09;
      }
    }

    buildTerrain(hollows) {
      const S = this, { NX, NZ } = S;
      for (let j = 0; j < NZ; j++)
        for (let i = 0; i < NX; i++) {
          const k = j * NX + i, x = S.cx(i), z = S.cz(j);
          const p = S.plate[k], p2 = S.plate2[k], wb = S.pb[k];
          let b = 0.012 * (fbm(x * 1.6 + 3, z * 1.6 + 1, 3, 0, 0, 41) - 0.5) + 0.004 * (fbm(x * 9, z * 9, 2, 0, 0, 43) - 0.5);
          const mod = 0.7 + 0.55 * fbm(x * 1.1 + 7, z * 1.1 + 2, 3, 0, 0, 47);
          const l1 = S.plateLift[p] + S.plateTx[p] * (x - S.plateCx[p]) + S.plateTz[p] * (z - S.plateCz[p]);
          const l2 = S.plateLift[p2] + S.plateTx[p2] * (x - S.plateCx[p2]) + S.plateTz[p2] * (z - S.plateCz[p2]);
          let pm = (l1 + (l2 - l1) * wb) * mod;
          pm += 0.007 * (fbm(x * 30, z * 30, 3, 0, 0, 53) - 0.5);
          let gr = 0, wt = 0, wa = 0, fr = 0.72 + 0.28 * fbm(x * 4, z * 4, 3, 0, 0, 59);
          for (const h of hollows) {
            const d2 = ((x - h[0]) ** 2 + (z - h[1]) ** 2) / (h[2] * h[2]);
            const g = Math.exp(-d2 * 1.6);
            b -= 0.016 * g;
            pm *= 1 - 0.92 * smoothstep(0.25, 0.75, g);
            gr += 0.0007 * smoothstep(0.35, 0.85, g) * (0.3 + 1.4 * fbm(x * 20, z * 20, 2, 0, 0, 61));
            S.bare[k] *= 1 - smoothstep(0.1, 0.4, g);
            wt = Math.max(wt, 0.85 * g);
            fr *= 1 - 0.4 * g;
            wa += 0.0035 * smoothstep(0.35, 0.8, g);
          }
          S.base[k] = b; S.base0[k] = b;
          S.pilMax[k] = Math.max(0.003, pm);
          S.pil[k] = S.pilMax[k];
          S.grain[k] = gr;
          S.wet[k] = wt;
          S.frost[k] = fr;
          if (wa > 0.0002) { S.water[k] = wa; S.frz[k] = 1; }
        }
    }

    setTreeMask(mask) {
      // mask: {data(RGBA), w, h}  — 世界座標でパッチ全体を覆う
      this.treeMask = mask;
      this.sampleTree(0, 0);
      const S = this, { NX, NZ } = S, m = mask;
      for (let j = 0; j < NZ; j++)
        for (let i = 0; i < NX; i++) {
          const tx = Math.min(m.w - 1, ((i + 0.5) / NX * m.w) | 0), tz = Math.min(m.h - 1, ((j + 0.5) / NZ * m.h) | 0);
          S.edgeN[j * NX + i] = m.data[(tz * m.w + tx) * 4 + 1] / 255;
        }
    }
    sampleTree(ox, oz) {
      const S = this, m = S.treeMask, { NX, NZ } = S;
      if (!m) return;
      for (let j = 0; j < NZ; j++) {
        const v = (j + 0.5) / NZ - oz / S.D;
        let tz = Math.floor(v * m.h);
        for (let i = 0; i < NX; i++) {
          const u = (i + 0.5) / NX - ox / S.W;
          const tx = Math.floor(u * m.w);
          let val = 0;
          if (tx >= 0 && tx < m.w && tz >= 0 && tz < m.h) val = m.data[(tz * m.w + tx) * 4] / 255;
          S.tree[j * NX + i] = val;
        }
      }
    }

    cellAt(x, z) {
      const i = Math.floor((x - this.x0) / this.dx), j = Math.floor((z - this.z0) / this.dx);
      if (i < 0 || j < 0 || i >= this.NX || j >= this.NZ) return -1;
      return j * this.NX + i;
    }
    sampleArr(arr, x, z) {
      const S = this;
      let fi = (x - S.x0) / S.dx - 0.5, fj = (z - S.z0) / S.dx - 0.5;
      fi = clamp(fi, 0, S.NX - 1.001); fj = clamp(fj, 0, S.NZ - 1.001);
      const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j;
      const k = j * S.NX + i;
      return (arr[k] * (1 - u) + arr[k + 1] * u) * (1 - v) + (arr[k + S.NX] * (1 - u) + arr[k + S.NX + 1] * u) * v;
    }
    heightAt(x, z) { return this.sampleArr(this.H, x, z); }
    surfAt(x, z) { return this.sampleArr(this.H, x, z) + this.sampleArr(this.water, x, z); }

    // ---------- 踏む ----------
    stamp(px, pz, ang, side) {
      const S = this, { NX, NZ, dx } = S;
      const fx = Math.sin(ang), fz = Math.cos(ang);
      const rx = fz, rz = -fx;
      const Rr = 0.115;
      const i0 = Math.max(0, Math.floor((px - Rr - S.x0) / dx)), i1 = Math.min(NX - 1, Math.ceil((px + Rr - S.x0) / dx));
      const j0 = Math.max(0, Math.floor((pz - Rr - S.z0) / dx)), j1 = Math.min(NZ - 1, Math.ceil((pz + Rr - S.z0) / dx));
      let crushed = 0, pressed = 0, splashW = 0, wetSum = 0, cells = 0, ringN = 0, iceBroken = 0;
      const hits = new Map();
      const ring = [];
      const t = S.time;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const k = j * NX + i;
          const wx = S.cx(i) - px, wz = S.cz(j) - pz;
          const u = wx * fx + wz * fz, v = (wx * rx + wz * rz) * -side;
          const sdf = D5.soleSDF(u, v);
          if (sdf > 0.004 && sdf < 0.03) { ring.push(k, Math.exp(-(sdf - 0.004) / 0.008)); continue; }
          const w = D5.soleCov(sdf);
          if (w <= 0.01) continue;
          cells += w;
          const lost = S.pil[k] * w;
          S.pil[k] -= lost;
          crushed += lost;
          const gOld = S.grain[k];
          const gPress = gOld * 0.62 * w;
          S.grain[k] = gOld - gPress + lost * 0.02;
          pressed += gPress;
          S.wet[k] = Math.min(1, S.wet[k] + w * (0.12 + gPress * 70 + lost * 5));
          wetSum += S.wet[k] * w;
          const dep = w * (0.0058 * (1 - S.comp[k]) + 0.0012);
          S.base[k] = Math.max(S.base0[k] - 0.024, S.base[k] - dep);
          S.comp[k] = Math.min(1, S.comp[k] + w * 0.32);
          S.frost[k] *= 1 - 0.93 * w;
          S.bare[k] *= 1 - w;
          S.lastT[k] = t;
          if (S.frz[k] > 0.05 && S.water[k] > 0.0002) {
            const br = S.frz[k] * w;
            iceBroken += br * S.water[k];
            S.grain[k] += S.water[k] * br * 0.25;
            S.frz[k] -= br;
          }
          if (S.water[k] > 0.0003 && S.frz[k] < 0.5) {
            const mv = S.water[k] * w * 0.75;
            S.water[k] -= mv;
            splashW += mv;
          }
          const p = S.plate[k];
          hits.set(p, (hits.get(p) || 0) + w);
        }
      // 靴のふちに押し出される氷と水
      let ringW = 0;
      for (let r = 0; r < ring.length; r += 2) ringW += ring[r + 1];
      if (ringW > 0) {
        const gAdd = crushed * 0.022 / ringW, wAdd = splashW / ringW;
        for (let r = 0; r < ring.length; r += 2) {
          const k = ring[r], w = ring[r + 1];
          S.grain[k] += gAdd * w;
          S.water[k] += wAdd * w;
          S.frost[k] *= 1 - 0.25 * w;
          S.lastT[k] = Math.max(S.lastT[k], t - 3);
        }
        ringN = ring.length / 2;
      }
      // 板の崩落を誘発（連鎖）
      const fxw = px, fzw = pz;
      hits.forEach((w, p) => {
        if (w > 3.2) S.schedule(p, t + S.R() * 0.03, 0, fxw, fzw);
        else if (w > 0.8) S.schedule(p, t + 0.03 + S.R() * 0.05, 1, fxw, fzw);
      });
      return { crushed, pressed, splash: splashW, ice: iceBroken, wet: cells > 0 ? wetSum / cells : 0, cells };
    }

    schedule(p, at, gen, fx, fz) {
      if (this.time - this.plateBusy[p] < 0.35) return;
      this.plateBusy[p] = this.time;
      this.queue.push({ p, at, gen, fx, fz });
    }

    startCollapse(ev) {
      const S = this, R = S.R;
      const p = ev.p;
      const s0 = S.plateStart[p], s1 = S.plateStart[p + 1];
      const n = s1 - s0;
      if (n === 0) return;
      const fNow = S.plateF[p];
      let mean = 0;
      for (let c = s0; c < s1; c++) mean += S.pilE[S.plateCells[c]];
      mean /= n;
      if (mean < 0.007) return;
      const frac = ev.gen === 0 ? 0.08 + 0.1 * R() : ev.gen === 1 ? 0.3 + 0.25 * R() : 0.55 + 0.22 * R();
      let ddx = S.plateCx[p] - ev.fx, ddz = S.plateCz[p] - ev.fz;
      const dl = Math.hypot(ddx, ddz) + 1e-5;
      ddx /= dl; ddz /= dl;
      const fTo = fNow * frac;
      const tiltTo = ev.gen === 0 ? 0 : Math.min(fTo - 0.02, 1 - fTo) * 0.9;
      // 砕けた氷の粒（ひびの近くに多め）と、むき出しになる霜柱
      let lostSum = 0;
      for (let c = s0; c < s1; c++) {
        const k = S.plateCells[c];
        const proj = clamp(((S.cellX[k] - S.plateCx[p]) * ddx + (S.cellZ[k] - S.plateCz[p]) * ddz) / 0.045, -1, 1);
        const after = clamp(fTo + tiltTo * proj, 0.02, 1);
        const lost = S.pil[k] * Math.max(0, fNow - after);
        lostSum += lost;
        S.grain[k] += lost * (0.02 + 0.05 * S.crack[k]);
        S.frost[k] *= ev.gen === 0 ? 0.55 : 0.82;
        if (ev.gen > 0 && proj < -0.2) S.bare[k] = Math.max(S.bare[k], Math.min(0.8, (-proj - 0.2) * 1.2) * (0.5 + 0.5 * hash2(k, 3, 11)));
        S.lastT[k] = S.time;
      }
      S.plateDx[p] = ddx; S.plateDz[p] = ddz;
      S.plateLast[p] = S.time;
      const dur = 0.09 + 0.05 * R();
      S.anims.push({ p, t0: S.time, dur, f0: fNow, f1: fTo, a0: S.plateTilt[p], a1: tiltTo });
      S.events.push({ type: 'collapse', gen: ev.gen, p, x: S.plateCx[p], z: S.plateCz[p], lost: n ? lostSum / n : 0, n, fx: ev.fx, fz: ev.fz });
      if (ev.gen < 2) {
        const prob = ev.gen === 0 ? 0.62 : 0.32;
        for (const q of S.plateNb[p]) {
          if (R() < prob) S.schedule(q, S.time + 0.05 + 0.07 * R(), ev.gen + 1, ev.fx, ev.fz);
        }
      }
    }

    // ---------- 1フレームの更新 ----------
    update(dt, env) {
      const S = this;
      S.time += dt;
      S.frame++;
      // 予定された崩落
      if (S.queue.length) {
        const rest = [];
        for (const ev of S.queue) (ev.at <= S.time ? S.startCollapse(ev) : rest.push(ev));
        S.queue = rest;
      }
      // 崩落アニメ
      if (S.anims.length) {
        const keep = [];
        for (const a of S.anims) {
          const t = clamp((S.time - a.t0) / a.dur, 0, 1);
          const e = t * t;
          S.plateF[a.p] = a.f0 + (a.f1 - a.f0) * e;
          S.plateTilt[a.p] = a.a0 + (a.a1 - a.a0) * e;
          if (t < 1) keep.push(a);
        }
        S.anims = keep;
      }
      S.grainFlow();
      S.waterFlow();
      if (S.frame & 1) S.waterFlow();
      S.slowAcc += dt;
      if (S.slowAcc >= 0.1) {
        S.slow(S.slowAcc, env);
        S.slowAcc = 0;
      }
      S.derive();
      if (S.frame % 2 === 0) S.shadows(env);
      if (S.frame % 6 === 0) S.computeAO();
      S.pack();
    }

    deriveCrust() {
      const S = this, N = S.N;
      const F = S.plateF, T = S.plateTilt, DX = S.plateDx, DZ = S.plateDz, CX = S.plateCx, CZ = S.plateCz;
      for (let k = 0; k < N; k++) {
        const p1 = S.plate[k], p2 = S.plate2[k];
        let f1 = F[p1], f2 = F[p2];
        if (T[p1] !== 0) {
          let pr = ((S.cellX[k] - CX[p1]) * DX[p1] + (S.cellZ[k] - CZ[p1]) * DZ[p1]) / 0.045;
          pr = pr < -1 ? -1 : pr > 1 ? 1 : pr;
          f1 = f1 + T[p1] * pr; f1 = f1 < 0.02 ? 0.02 : f1 > 1 ? 1 : f1;
        }
        if (T[p2] !== 0) {
          let pr = ((S.cellX[k] - CX[p2]) * DX[p2] + (S.cellZ[k] - CZ[p2]) * DZ[p2]) / 0.045;
          pr = pr < -1 ? -1 : pr > 1 ? 1 : pr;
          f2 = f2 + T[p2] * pr; f2 = f2 < 0.02 ? 0.02 : f2 > 1 ? 1 : f2;
        }
        const pe = S.pil[k] * (f1 + (f2 - f1) * S.pb[k]);
        S.pilE[k] = pe;
        S.crust[k] = S.base[k] + pe * (1 - S.crack[k] * 0.9 * (1 - S.comp[k]));
      }
    }

    grainFlow() {
      const S = this, { NX, NZ } = S;
      const thr = 0.0085;
      const crust = S.crust, grain = S.grain;
      const flip = S.frame & 1;
      for (let jj = 1; jj < NZ - 1; jj++) {
        const j = flip ? jj : NZ - 1 - jj;
        for (let ii = 1; ii < NX - 1; ii++) {
          const i = flip ? ii : NX - 1 - ii;
          const k = j * NX + i;
          const g = grain[k];
          if (g < 2e-5) continue;
          const h = crust[k] + g;
          let best = -1, bh = h - thr;
          let hn = crust[k - 1] + grain[k - 1]; if (hn < bh) { bh = hn; best = k - 1; }
          hn = crust[k + 1] + grain[k + 1]; if (hn < bh) { bh = hn; best = k + 1; }
          hn = crust[k - NX] + grain[k - NX]; if (hn < bh) { bh = hn; best = k - NX; }
          hn = crust[k + NX] + grain[k + NX]; if (hn < bh) { bh = hn; best = k + NX; }
          if (best >= 0) {
            const m = Math.min(g, (h - bh - thr) * 0.4);
            grain[k] -= m;
            grain[best] += m;
          }
        }
      }
    }

    waterFlow() {
      const S = this, { NX, NZ } = S;
      const w = S.water, crust = S.crust, grain = S.grain, fz = S.frz;
      const flip = (S.frame + (S._wf = (S._wf | 0) + 1)) & 1;
      const f = 0.22;
      // 横方向
      for (let j = 0; j < NZ; j++) {
        const row = j * NX;
        for (let ii = 0; ii < NX - 1; ii++) {
          const i = flip ? ii : NX - 2 - ii;
          const a = row + i, b = a + 1;
          const wa = w[a], wb = w[b];
          if (wa < 1e-6 && wb < 1e-6) continue;
          const d = crust[a] + grain[a] * 0.5 + wa - (crust[b] + grain[b] * 0.5 + wb);
          let m = d * f * (1 - (fz[a] > fz[b] ? fz[a] : fz[b]));
          if (m > 0) m = Math.min(m, wa * 0.5); else m = Math.max(m, -wb * 0.5);
          w[a] -= m; w[b] += m;
        }
      }
      // 奥行き方向
      for (let jj = 0; jj < NZ - 1; jj++) {
        const j = flip ? jj : NZ - 2 - jj;
        const row = j * NX;
        for (let i = 0; i < NX; i++) {
          const a = row + i, b = a + NX;
          const wa = w[a], wb = w[b];
          if (wa < 1e-6 && wb < 1e-6) continue;
          const d = crust[a] + grain[a] * 0.5 + wa - (crust[b] + grain[b] * 0.5 + wb);
          let m = d * f * (1 - (fz[a] > fz[b] ? fz[a] : fz[b]));
          if (m > 0) m = Math.min(m, wa * 0.5); else m = Math.max(m, -wb * 0.5);
          w[a] -= m; w[b] += m;
        }
      }
    }

    // ---------- ゆっくりした変化（10Hz） ----------
    slow(dt, env) {
      const S = this, N = S.N, { NX } = S;
      const t = S.time;
      const melts = (S.melts = []);
      const Lx = env.Lh[0], Lz = env.Lh[1];
      const R = S.R;
      for (let k = 0; k < N; k++) {
        let front = 1;
        if (env.frontOn) {
          const x = S.x0 + ((k % NX) + 0.5) * S.dx, z = S.z0 + (((k / NX) | 0) + 0.5) * S.dx;
          const q = x * Lx + z * Lz + (S.edgeN[k] - 0.5) * 0.35;
          front = smoothstep(-0.1, 0.1, q - env.qFront);
        }
        const sun = env.sunI * S.vis[k] * (1 - 0.88 * S.tree[k]) * front;
        S.sun[k] = sun;
        const cold = clamp(1 - sun * 1.8, 0, 1);
        // 霜柱がふたたび育つ
        if (S.water[k] < 0.0008 && cold > 0) {
          const cap = S.pilMax[k] * (1 - 0.74 * S.comp[k]);
          const ramp = smoothstep(5, 11, t - S.lastT[k]);
          if (S.pil[k] < cap && ramp > 0) S.pil[k] = Math.min(cap, S.pil[k] + dt * env.grow * cold * ramp);
          if (S.frost[k] < 1 - 0.6 * S.comp[k]) S.frost[k] = Math.min(1, S.frost[k] + dt * 0.012 * cold * ramp * (1 - S.wet[k] * 0.5));
        }
        if (sun > 0.04) {
          // 日なたの氷はとけて水に
          const g = S.grain[k];
          if (g > 0) {
            const m = Math.min(g, dt * 0.000022 * sun);
            S.grain[k] = g - m;
            S.water[k] += m * 0.5;
            S.wet[k] = Math.min(1, S.wet[k] + m * 25);
            if (m > 0.000004 && R() < 0.0045) melts.push(k);
          }
          const fr = S.frost[k];
          if (fr > 0) {
            const m = Math.min(fr, dt * 0.026 * sun);
            S.frost[k] = fr - m;
            S.water[k] += m * 0.0001;
            if (S.wet[k] < 0.45) S.wet[k] = Math.min(0.45, S.wet[k] + m * 0.3);
            if (m > 0.0015 && R() < 0.0006) melts.push(k);
          }
          if (S.pil[k] > 0.002) {
            const m = dt * 0.00005 * sun;
            S.pil[k] -= m;
            S.water[k] += m * 0.03;
          }
          if (S.water[k] > 0) S.water[k] = Math.max(0, S.water[k] - dt * 0.0000025 * sun);
        }
        if (S.water[k] > 0) S.water[k] = Math.max(0, S.water[k] - dt * (S.water[k] < 0.0012 ? 0.000012 : 0.000004) * (1 - S.frz[k]));
        // 水たまりの氷：日なたでとけ、くもると薄く張る
        if (S.water[k] > 0.0003) {
          if (sun > 0.05) { if (S.frz[k] > 0) S.frz[k] = Math.max(0, S.frz[k] - dt * 0.07 * sun); }
          else if (env.freeze > 0 && S.frz[k] < 0.85) S.frz[k] = Math.min(0.85, S.frz[k] + dt * 0.012 * env.freeze);
        } else if (S.frz[k] > 0 && S.water[k] < 0.0001) S.frz[k] = 0;
      }
      // くずれた板も、日かげではまた持ち上がる
      const NP = S.NP;
      const rate = env.grow / 0.017;
      for (let p = 0; p < NP; p++) {
        if (S.plateF[p] >= 1 && S.plateTilt[p] === 0) continue;
        const ramp = smoothstep(6, 12, t - S.plateLast[p]);
        if (ramp <= 0) continue;
        const kc = S.cellAt(S.plateCx[p], S.plateCz[p]);
        const sun = kc >= 0 ? S.sun[kc] : 0;
        const cold = clamp(1 - sun * 1.8, 0, 1);
        if (cold <= 0) continue;
        const g = dt * rate * cold * ramp;
        S.plateF[p] = Math.min(1, S.plateF[p] + g * (1.05 - S.plateF[p]));
        S.plateTilt[p] *= Math.max(0, 1 - g * 1.5);
        if (Math.abs(S.plateTilt[p]) < 0.002) S.plateTilt[p] = 0;
      }
    }

    // ---------- 派生量 ----------
    derive() {
      const S = this, { NX, NZ, dx, N } = S;
      const H = S.H;
      S.deriveCrust();
      for (let k = 0; k < N; k++) H[k] = S.crust[k] + S.grain[k];
      // 描画用になめらかにした高さ（壁のギザギザをおさえる）
      const Hs = S.Hs, tq = S.tmp;
      for (let j = 0; j < NZ; j++) {
        const row = j * NX;
        tq[row] = H[row]; tq[row + NX - 1] = H[row + NX - 1];
        for (let i = 1; i < NX - 1; i++) tq[row + i] = (H[row + i - 1] + 6 * H[row + i] + H[row + i + 1]) * 0.125;
      }
      for (let i = 0; i < NX; i++) { Hs[i] = tq[i]; Hs[(NZ - 1) * NX + i] = tq[(NZ - 1) * NX + i]; }
      for (let j = 1; j < NZ - 1; j++) {
        const row = j * NX;
        for (let i = 0; i < NX; i++) Hs[row + i] = (tq[row + i - NX] + 6 * tq[row + i] + tq[row + i + NX]) * 0.125;
      }
      const inv = 1 / (2 * dx);
      for (let j = 0; j < NZ; j++)
        for (let i = 0; i < NX; i++) {
          const k = j * NX + i;
          const hl = Hs[i > 0 ? k - 1 : k], hr = Hs[i < NX - 1 ? k + 1 : k];
          const hd = Hs[j > 0 ? k - NX : k], hu = Hs[j < NZ - 1 ? k + NX : k];
          const gx = (hr - hl) * inv, gz = (hu - hd) * inv;
          const l = 1 / Math.sqrt(gx * gx + gz * gz + 1);
          S.nx[k] = -gx * l;
          S.nz[k] = -gz * l;
        }
      // 5x5 の最大（壁の上端と、霜柱の有無）— 3フレームおき
      if (S.frame % 3 !== 0 && S.frame > 2) return;
      const t1 = S.tmp, t2 = S.tmp2, PE = S.pilE;
      for (let j = 0; j < NZ; j++) {
        const row = j * NX;
        for (let i = 0; i < NX; i++) {
          const a = row + (i < 2 ? 0 : i - 2), b = row + (i > NX - 3 ? NX - 1 : i + 2);
          let m1 = H[a], m2 = PE[a];
          for (let k = a + 1; k <= b; k++) {
            const h = H[k]; if (h > m1) m1 = h;
            const q = PE[k]; if (q > m2) m2 = q;
          }
          t1[row + i] = m1; t2[row + i] = m2;
        }
      }
      for (let j = 0; j < NZ; j++) {
        const a = (j < 2 ? 0 : j - 2) * NX, b = (j > NZ - 3 ? NZ - 1 : j + 2) * NX;
        const row = j * NX;
        for (let i = 0; i < NX; i++) {
          let m1 = t1[a + i], m2 = t2[a + i];
          for (let k = a + i + NX; k <= b + i; k += NX) {
            const h = t1[k]; if (h > m1) m1 = h;
            const q = t2[k]; if (q > m2) m2 = q;
          }
          S.top[row + i] = m1; S.pilD[row + i] = m2;
        }
      }
    }

    // 低い朝日の影（太陽の方向に沿って掃引）
    shadows(env) {
      const S = this, { NX, NZ, dx } = S;
      const H = S.H, vis = S.vis, sh = S.tmp3;
      let ax = -env.Lh[0], az = -env.Lh[1];
      const hl = Math.hypot(ax, az); ax /= hl; az /= hl;
      const shift = az / ax;
      const drop = (dx / ax) * Math.tan(env.elev) * 1.7;
      for (let j = 0; j < NZ; j++) { sh[j * NX] = H[j * NX]; vis[j * NX] = 1; }
      for (let i = 1; i < NX; i++) {
        for (let j = 0; j < NZ; j++) {
          const k = j * NX + i;
          const sj = j - shift;
          const h = H[k];
          let occ = -1;
          if (sj >= 0 && sj <= NZ - 1) {
            const j0 = Math.floor(sj), f = sj - j0, j1 = Math.min(NZ - 1, j0 + 1);
            occ = sh[j0 * NX + i - 1] * (1 - f) + sh[j1 * NX + i - 1] * f - drop;
          }
          if (occ > h) {
            sh[k] = occ;
            const e = (occ - h) / 0.011;
            vis[k] = e >= 1 ? 0 : 1 - e * e * (3 - 2 * e);
          } else {
            sh[k] = h;
            vis[k] = 1;
          }
        }
      }
    }

    computeAO() {
      const S = this, { NX, NZ, N } = S, H = S.H, t = S.tmp4, b = S.tmp2;
      const r = 3;
      for (let j = 0; j < NZ; j++) {
        const row = j * NX;
        let s = 0, n = 0;
        for (let i = 0; i < Math.min(NX, r); i++) { s += H[row + i]; n++; }
        for (let i = 0; i < NX; i++) {
          if (i + r < NX) { s += H[row + i + r]; n++; }
          if (i - r - 1 >= 0) { s -= H[row + i - r - 1]; n--; }
          t[row + i] = s / n;
        }
      }
      for (let i = 0; i < NX; i++) {
        let s = 0, n = 0;
        for (let j = 0; j < Math.min(NZ, r); j++) { s += t[j * NX + i]; n++; }
        for (let j = 0; j < NZ; j++) {
          if (j + r < NZ) { s += t[(j + r) * NX + i]; n++; }
          if (j - r - 1 >= 0) { s -= t[(j - r - 1) * NX + i]; n--; }
          b[j * NX + i] = s / n;
        }
      }
      for (let k = 0; k < N; k++) {
        const d = b[k] - H[k];
        S.ao[k] = d > 0 ? Math.max(0.3, 1 - d * 19) : Math.min(1, 1 - d * 2);
      }
    }

    pack() {
      const S = this, N = S.N, A = S.texA, B = S.texB, C = S.texC;
      const ih = 255 / HR;
      for (let k = 0; k < N; k++) {
        const o = k * 4;
        let v = (S.Hs[k] - HO) * ih; A[o] = v < 0 ? 0 : v > 255 ? 255 : v;
        v = (S.top[k] - HO) * ih; A[o + 1] = v < 0 ? 0 : v > 255 ? 255 : v;
        v = S.pilD[k] * (255 / 0.08); A[o + 2] = v > 255 ? 255 : v;
        v = S.grain[k] * (255 / 0.012); A[o + 3] = v > 255 ? 255 : v;
        B[o] = S.wet[k] * 255;
        v = S.water[k] * (255 / 0.03); B[o + 1] = v > 255 ? 255 : v;
        B[o + 2] = (S.nx[k] * 0.5 + 0.5) * 255;
        B[o + 3] = (S.nz[k] * 0.5 + 0.5) * 255;
        C[o] = S.vis[k] * 255;
        C[o + 1] = S.ao[k] * 255;
        C[o + 2] = (S.frost[k] > 1 ? 1 : S.frost[k]) * 255;
        const cp = S.pilE[k];
        C[o + 3] = S.bare[k] * (cp > 0.015 ? 1 : cp / 0.015) * 255;
        S.texD[o] = S.frz[k] * 255;
      }
    }
  }
  D5.Sim = Sim;
})();
