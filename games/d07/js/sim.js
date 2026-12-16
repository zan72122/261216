'use strict';
/*
  砂浜シミュレーション（格子）
  sand  : 白砂の高さ（溝・尾根・砂紋）
  scat  : 砂に散らばった砂鉄の濃さ（磁石で集められる）
  pile  : 集めた砂鉄の山の厚み（高さに足される）
  wet   : 濡れ具合 0..1（ゆっくり乾く）
  water : 水の深さ（海と、寄せる薄い波）
  foam  : 泡
  flow  : 水の流れ（縦方向の速さ px/s）
  shadow: 山や尾根の影
  画面の上が海、下が陸。単位: 高さ1 ≒ 10px
*/
class Beach {
  constructor(vw, vh, seed) {
    this.vw = vw; this.vh = vh;
    const cell = Math.max(4, Math.ceil(Math.sqrt(vw * vh / 66000)));
    this.cell = cell;
    this.W = Math.ceil(vw / cell) + 1;
    this.H = Math.ceil(vh / cell) + 1;
    const N = this.N = this.W * this.H;
    const F = () => new Float32Array(N);
    this.sand = F(); this.scat = F(); this.pile = F(); this.wet = F(); this.water = F();
    this.foam = F(); this.flow = F(); this.shadow = F();
    this.dryMul = F(); this.warp = F(); this.scatT = F(); this.tmp = F(); this.dP = F();
    this.seaE = new Float32Array(this.W);
    this.frontY = new Float32Array(this.W);
    this.frontV = new Float32Array(this.W);
    this.colN = new Float32Array(this.W);
    this.mk = new Float32Array(8);
    this.t = 0;
    this.rng = U.mulberry32(seed || 20261216);
    this.waves = [];
    // 最初の1分間の波（[開始秒, 到達位置(画面の高さ比), 大波]）
    this.script = [
      [-0.8, 0.20], [5.5, 0.22], [12, 0.25], [18.5, 0.28], [25, 0.32],
      [31, 0.40], [36, 0.52], [40.5, 0.99, 1], [47.5, 0.74], [53.5, 0.68], [59.5, 0.64]
    ];
    this.si = 0; this.nextDyn = 0;
    this.rip = { a: Math.PI / 2 + 0.15, k: 2 * Math.PI / 26, ph: 0 };
    this.shells = [];
    this.pours = [];
    this.frame = 0;
    this.landEvt = 0;     // 波が砕けて寄せはじめた強さ（音用）
    this.swashAct = 0;    // 波の動きの量（音用）
    this.init();
  }

  tideAt(t) {
    const S = U.smooth;
    if (t < 28) return 0.05 + 0.10 * (t / 28);
    if (t < 46) return 0.15 + 0.85 * S((t - 28) / 18);
    if (t < 64) return 1.0 - 0.12 * ((t - 46) / 18);
    if (t < 112) return 0.88 - 0.73 * S((t - 64) / 48);
    const c = (t - 112) % 140;
    if (c < 22) return 0.15;
    if (c < 58) return 0.15 + 0.72 * S((c - 22) / 36);
    if (c < 80) return 0.87;
    return 0.87 - 0.72 * S((c - 80) / 60);
  }
  seaFrac(t) { return 0.085 + 0.115 * this.tideAt(t); }

  isDryingPhase() {
    return this.t >= 68 && this.tideAt(this.t) < 0.72 && this.tideAt(this.t + 1) <= this.tideAt(this.t) + 1e-4;
  }

  idx(px, py) {
    let x = Math.floor(px / this.cell), y = Math.floor(py / this.cell);
    if (x < 0) x = 0; else if (x >= this.W) x = this.W - 1;
    if (y < 0) y = 0; else if (y >= this.H) y = this.H - 1;
    return y * this.W + x;
  }

  init() {
    const { W, H, cell, vw, vh } = this;
    const r = this.rng;
    // 砂鉄の帯（昔の波打ち際の跡）
    const bands = [];
    const bandY = [0.27, 0.36, 0.47, 0.58, 0.71, 0.84];
    for (let k = 0; k < bandY.length; k++) {
      bands.push({
        y: bandY[k] * vh + (r() - 0.5) * 20,
        amp: 10 + r() * 22, kx: 2 * Math.PI / (vw * (0.35 + r() * 0.5)), ph: r() * 6.28,
        w: 3.5 + r() * 7, I: 0.45 + r() * 0.45, s: r() * 100
      });
    }
    const windA = 0.5 + r() * 0.3;
    const wca = Math.cos(windA) * 2 * Math.PI / 17, wsa = Math.sin(windA) * 2 * Math.PI / 17;
    for (let y = 0; y < H; y++) {
      const py = (y + 0.5) * cell;
      const fy = py / vh;
      for (let x = 0; x < W; x++) {
        const i = y * W + x, px = (x + 0.5) * cell;
        this.dryMul[i] = 0.7 + 0.6 * U.fbm(px * 0.012, py * 0.012, 3);
        const wp = (U.fbm(px * 0.018 + 3.1, py * 0.028 - 1.7, 3) - 0.5) * 3.2;
        this.warp[i] = wp;
        // 砂の高さ：海寄りは波の砂紋、陸寄りはうっすら風紋
        const ph = py * (2 * Math.PI / 26) + wp * 2.4;
        const swashR = 0.05 * (Math.sin(ph) + 0.28 * Math.sin(2 * ph + 0.9));
        const wph = px * wca + py * wsa + wp * 3.2;
        const windR = 0.006 * Math.sin(wph) * U.smoothstep(0.35, 0.75, U.fbm(px * 0.008 + 5, py * 0.008, 2)) + (U.fbm(px * 0.03, py * 0.03 + 11, 2) - 0.5) * 0.03;
        const m = U.smoothstep(0.30, 0.42, fy);
        this.sand[i] = swashR * (1 - m) + windR * m + (U.fbm(px * 0.005, py * 0.005, 2) - 0.5) * 0.08;
        // 散らばった砂鉄
        let s = 0.07 + 0.11 * U.fbm(px * 0.011, py * 0.013, 3);
        for (const b of bands) {
          const by = b.y + b.amp * Math.sin(px * b.kx + b.ph) + (U.vnoise(px * 0.02, b.s) - 0.5) * 14;
          const d = (py - by) / b.w;
          if (d > -4 && d < 4) {
            const patch = U.smoothstep(0.3, 0.65, U.fbm(px * 0.012, b.s + py * 0.01, 2));
            s += b.I * Math.exp(-d * d) * (0.25 + 0.75 * patch);
          }
        }
        this.scat[i] = Math.min(1, s);
        this.scatT[i] = Math.min(1, 0.06 + 0.14 * U.fbm(px * 0.01 + 50, py * 0.016, 3) +
          0.25 * Math.pow(U.fbm(px * 0.006, py * 0.03 + 9, 2), 3));
        // 海の近くは最初から濡れている
        this.wet[i] = 1 - U.smoothstep(0.17, 0.30, fy + (U.fbm(px * 0.01, 7, 2) - 0.5) * 0.06);
      }
    }
    // 桜貝
    const n = 11;
    let tries = 0;
    while (this.shells.length < n && tries++ < 400) {
      const x = 50 + r() * (vw - 100), y = (0.28 + r() * 0.66) * vh;
      if (Math.abs(x - vw * 0.5) < 130 && Math.abs(y - vh * 0.62) < 120) continue;
      let ok = true;
      for (const s of this.shells) if (Math.hypot(s.x - x, s.y - y) < 70) { ok = false; break; }
      if (!ok) continue;
      this.shells.push({ x, y, ang: r() * 6.283, size: 23 + r() * 6, tone: r(), wet: 0, spin: r() < 0.5 ? -1 : 1 });
    }
    this.updateShells(0);
    this.computeShadow();
  }

  makeWave(t0, reach, big) {
    const r = this.rng, vh = this.vh, vw = this.vw;
    const sf = this.seaFrac(t0 + 1.3);
    const R = Math.max(0.06, reach - sf) * vh;
    const rf = R / vh;
    const L = [
      [0.045 + 0.03 * r(), 2 * Math.PI / (vw * (0.75 + 0.5 * r())), r() * 6.283],
      [0.03 + 0.02 * r(), 2 * Math.PI / (vw * (0.28 + 0.14 * r())), r() * 6.283],
      [0.016 + 0.012 * r(), 2 * Math.PI / (vw * (0.10 + 0.05 * r())), r() * 6.283]
    ];
    return {
      t0, R, big: !!big, Tbr: 1.3, Tu: 1.25 + rf * 2.7, Th: 0.45 + rf * 0.5, Tb: 1.9 + rf * 3.4,
      d0: big ? 0.44 : 0.28 + 0.14 * this.tideAt(t0),
      L, F: null, Fp: null, dep: false, landed: false, st: null, fresh: true, taper: 30, thk: 0
    };
  }

  lobe(w, px) {
    const L = w.L;
    return L[0][0] * Math.sin(px * L[0][1] + L[0][2]) +
      L[1][0] * Math.sin(px * L[1][1] + L[1][2]) +
      L[2][0] * Math.sin(px * L[2][1] + L[2][2]);
  }

  waveState(w, t) {
    const a = t - w.t0;
    if (a < 0) return null;
    if (a < w.Tbr) return { ph: 0, b: a / w.Tbr };
    let tau = a - w.Tbr;
    if (tau < w.Tu) { const s = tau / w.Tu; return { ph: 1, u: 1 - Math.pow(1 - s, 2.2), thk: w.d0 }; }
    tau -= w.Tu;
    if (tau < w.Th) return { ph: 2, u: 1, thk: w.d0 * 0.92 };
    tau -= w.Th;
    if (tau < w.Tb) { const b = tau / w.Tb; return { ph: 3, u: 1 - Math.pow(b, 1.5), thk: w.d0 * (0.92 - 0.62 * b), b }; }
    return { ph: 4 };
  }

  scheduleWaves() {
    const t = this.t;
    while (this.si < this.script.length && this.script[this.si][0] <= t) {
      const s = this.script[this.si++];
      this.waves.push(this.makeWave(s[0], s[1], s[2]));
      this.nextDyn = s[0] + 6.0;
    }
    if (this.si >= this.script.length && t >= this.nextDyn) {
      const r = this.rng;
      const tide = this.tideAt(t + 3);
      const sf = this.seaFrac(t + 3);
      let reach = sf + (0.08 + 0.44 * tide) * (0.8 + 0.4 * r());
      if (reach > 0.93) reach = 0.93;
      this.waves.push(this.makeWave(t, reach, false));
      this.nextDyn = t + 5.4 + r() * 2.6;
    }
  }

  update(dt) {
    this.t += dt;
    this.frame++;
    const t = this.t;
    const { W, H, cell, vh } = this;
    this.scheduleWaves();

    // 砂紋の向きと位相（ゆっくり変わり続ける）
    const rip = this.rip;
    rip.ph += dt * 0.025;
    rip.a = Math.PI / 2 + 0.2 * Math.sin(t * 0.013) + 0.1 * Math.sin(t * 0.031 + 1.0);
    rip.k = 2 * Math.PI / (25 + 4 * Math.sin(t * 0.017));

    // 列ごと：海の縁と波の先端
    const seaBase = this.seaFrac(t) * vh;
    const seaE = this.seaE;
    for (let x = 0; x < W; x++) {
      const px = (x + 0.5) * cell;
      seaE[x] = seaBase + 5 * Math.sin(px * 0.011 + t * 0.35) + 3 * Math.sin(px * 0.037 - t * 0.6);
      this.colN[x] = 0.35 + 0.65 * U.vnoise(px * 0.025, t * 0.5) * (0.6 + 0.4 * U.vnoise(px * 0.08 + 31, t * 0.9));
    }
    const act = [], brk = [];
    const keep = [];
    for (const w of this.waves) {
      const st = this.waveState(w, t);
      w.st = st;
      if (!st || st.ph === 4) {
        if (st && st.ph === 4) {
          if (w.big) this.afterBigWaveEvt = true;
          else if (t >= 180) {
            const c = (t - 112) % 140;
            if (c >= 80 && c < 92 && w.R / this.vh > 0.42 && t - (this.lastIslandEvt || -1e9) > 90) { this.lastIslandEvt = t; this.afterBigWaveEvt = true; }
          }
        }
        continue;
      }
      keep.push(w);
      if (st.ph === 0) brk.push(w); else act.push(w);
    }
    this.waves = keep;

    let swash = 0;
    for (const w of act) {
      const st = w.st;
      if (!w.F) { w.F = new Float32Array(W); w.Fp = new Float32Array(W); w.fresh = true; }
      else { const tmp = w.Fp; w.Fp = w.F; w.F = tmp; }
      const ru = w.R * st.u;
      for (let x = 0; x < W; x++) {
        const px = (x + 0.5) * cell;
        w.F[x] = seaE[x] + ru * (1 + this.lobe(w, px));
      }
      w.taper = Math.max(22, 0.3 * ru);
      w.thk = st.thk;
      if (!w.landed) {
        w.landed = true;
        rip.ph += 0.35;
        this.landEvt = Math.max(this.landEvt, Math.min(1, 0.3 + 1.1 * w.R / vh));
      }
    }
    const frontY = this.frontY, frontV = this.frontV;
    for (let x = 0; x < W; x++) {
      let fy = seaE[x], fv = 0;
      for (let k = 0; k < act.length; k++) {
        const w = act[k];
        if (w.F[x] > fy) { fy = w.F[x]; fv = w.fresh ? 0 : (w.F[x] - w.Fp[x]) / dt; }
      }
      if (fv > 900) fv = 900; else if (fv < -900) fv = -900;
      frontY[x] = fy; frontV[x] = fv;
      swash += Math.abs(fv);
    }
    for (const w of act) w.fresh = false;
    // 列ごとの速さのばらつきをならす（泡がすじ状にならないように）
    {
      const fvS = this.fvS || (this.fvS = new Float32Array(W));
      for (let x = 0; x < W; x++) {
        let s2 = 0, n2 = 0;
        for (let o = -6; o <= 6; o++) { const xx = x + o; if (xx >= 0 && xx < W) { s2 += frontV[xx]; n2++; } }
        fvS[x] = s2 / n2;
      }
      frontV.set(fvS);
    }
    this.swashAct = Math.min(1, swash / W / 260);

    // ---- セルごとの更新：水・濡れ・砂紋・砂鉄の補給 ----
    const sand = this.sand, pile = this.pile, water = this.water, wet = this.wet,
      flow = this.flow, scat = this.scat, scatT = this.scatT, warp = this.warp, dryMul = this.dryMul;
    const rca = Math.cos(rip.a) * rip.k, rsa = Math.sin(rip.a) * rip.k, rph = rip.ph;
    const fillK = Math.min(1, dt * 14), drain = dt * 0.85, infil = dt * 0.03, dryK = dt / 44;
    const nA = act.length;
    for (let y = 0; y < H; y++) {
      const py = (y + 0.5) * cell;
      const row = y * W;
      for (let x = 0; x < W; x++) {
        const i = row + x;
        const terr = sand[i] + pile[i];
        const se = seaE[x];
        let target = 0, vy = 0, sea = false, lv = 0;
        if (py < se) {
          sea = true;
          target = 0.5 + (se - py) * 0.03 - terr;
        } else {
          const dy = py - se;
          let lev = dy < 26 ? 0.44 * (1 - dy / 26) : 0;
          for (let k = 0; k < nA; k++) {
            const w = act[k];
            const F = w.F[x];
            if (py < F) {
              let s = (F - py) / w.taper;
              s = s >= 1 ? 1 : s * s * (3 - 2 * s);
              const l = w.thk * s;
              if (l > lev) lev = l;
            }
          }
          if (lev > 0) target = lev - terr;
          lv = lev - pile[i];
          const fy = frontY[x];
          if (py < fy) {
            let f = (py - se) / Math.max(8, fy - se);
            f = f < 0 ? 0 : f > 1 ? 1 : f;
            vy = frontV[x] * f;
          }
        }
        if (target < 0) target = 0;
        let w0 = water[i];
        if (target >= w0) w0 += (target - w0) * fillK;
        else {
          const pool = -terr - 0.08;
          const fl = Math.max(target, Math.min(w0, pool > 0 ? pool * 0.9 : 0));
          w0 -= Math.min(w0 - fl, drain);
          if (w0 > target) { w0 -= infil; if (w0 < target) w0 = target; }
        }
        water[i] = w0;
        flow[i] = vy;
        if (w0 > 0.02 || sea || lv > 0.03) wet[i] = 1;
        else { const v = wet[i] - dryK * dryMul[i]; wet[i] = v < 0 ? 0 : v; }
        if (!sea && w0 > 0.03) {
          const av = vy < 0 ? -vy : vy;
          const a = Math.min(1, w0 * 2.5) * (0.25 + 0.75 * Math.min(1, av / 160));
          const l = (x > 0 ? sand[i - 1] : sand[i]) + (x < W - 1 ? sand[i + 1] : sand[i]) +
            (y > 0 ? sand[i - W] : sand[i]) + (y < H - 1 ? sand[i + W] : sand[i]);
          const ph = (x + 0.5) * cell * rca + py * rsa + warp[i] * 2.4 + rph;
          const rp = 0.11 * (Math.sin(ph) + 0.28 * Math.sin(2 * ph + 0.9));
          sand[i] += ((l * 0.25 - sand[i]) * 0.5 + (rp - sand[i]) * 0.35) * a * dt;
          scat[i] += (scatT[i] - scat[i]) * a * dt * 0.10;
          // 水の下の薄い砂鉄は、少しずつ砂にまざって筋になる
          const pp = pile[i];
          if (pp > 0) {
            const m = Math.min(pp, 0.014 * a * dt);
            pile[i] = pp - m;
            const sv = scat[i] + m * 1.5;
            scat[i] = sv > 1 ? 1 : sv;
          }
        }
      }
    }

    // ---- 泡：流れに運ばれ、はじけて消える ----
    this.advectFoam(dt);
    const foam = this.foam;
    const dS = Math.exp(-dt * 2.4), dW = Math.exp(-dt * 0.42), dD = Math.exp(-dt * 0.24);
    for (let y = 0; y < H; y++) {
      const py = (y + 0.5) * cell;
      const row = y * W;
      for (let x = 0; x < W; x++) {
        const i = row + x;
        const w = water[i];
        let f = foam[i];
        if (f > 0.0005) f *= py < seaE[x] ? dS : (w > 0.03 ? dW : dD); else f = 0;
        foam[i] = f;
      }
    }
    // 波の先端・砕ける白波に泡をつける
    for (const w of act) {
      const st = w.st;
      const band = st.ph === 3 ? 7 : 16;
      const amp = st.ph === 3 ? 0.42 : (st.ph === 2 ? 0.7 : 0.97);
      for (let x = 0; x < W; x++) {
        const F = w.F[x];
        const n = this.colN[x];
        const y0 = Math.max(0, Math.floor((F - band) / cell)), y1 = Math.min(H - 1, Math.floor(F / cell));
        for (let y = y0; y <= y1; y++) {
          const py = (y + 0.5) * cell;
          let s = 1 - Math.abs(F - band * 0.4 - py) / (band * 0.65);
          if (s <= 0) continue;
          const v = amp * n * s;
          const i = y * W + x;
          if (v > foam[i]) foam[i] = v;
        }
      }
      // 一番上まで来たところに、砂鉄の黒い線と泡の線を残す
      if (st.ph === 3 && !w.dep) {
        w.dep = true;
        for (let x = 0; x < W; x++) {
          const F = w.F[x];
          const nn = 0.35 + 0.65 * U.vnoise(x * 0.09, w.t0);
          const y0 = Math.max(0, Math.floor((F - 9) / cell)), y1 = Math.min(H - 1, Math.floor((F + 2) / cell));
          for (let y = y0; y <= y1; y++) {
            const py = (y + 0.5) * cell;
            const s = 1 - Math.abs(py - (F - 3)) / 7;
            if (s <= 0) continue;
            const i = y * W + x;
            scat[i] = Math.min(1, scat[i] + 0.22 * s * nn);
            if (0.7 * s > foam[i]) foam[i] = 0.7 * s;
          }
        }
      }
    }
    for (const w of brk) {
      const b = w.st.b;
      for (let x = 0; x < W; x++) {
        const px = (x + 0.5) * cell;
        const by = -0.04 * vh + (seaE[x] + 0.04 * vh) * Math.pow(b, 0.9) + 10 * this.lobe(w, px) * 3;
        const n = 0.72 + 0.28 * this.colN[x];
        const y0 = Math.max(0, Math.floor((by - 8) / cell)), y1 = Math.min(H - 1, Math.floor((by + 6) / cell));
        for (let y = y0; y <= y1; y++) {
          const py = (y + 0.5) * cell;
          if (py > seaE[x] + 4) break;
          const s = 1 - Math.abs(py - by) / 8;
          if (s <= 0) continue;
          const i = y * W + x;
          const v = 0.9 * s * n;
          if (v > foam[i]) foam[i] = v;
        }
      }
    }

    this.updatePours(dt);
    this.relax(dt);
    if ((this.frame & 1) === 0) this.computeShadow();
    this.updateShells(dt);
  }

  advectFoam(dt) {
    const { W, H, cell, flow } = this;
    const foam = this.foam, tmp = this.tmp;
    const k = dt / cell;
    for (let x = 0; x < W; x++) {
      for (let y = 0; y < H; y++) {
        const i = y * W + x;
        const v = flow[i];
        if (v === 0) { tmp[i] = foam[i]; continue; }
        let sy = y - v * k;
        if (sy < 0) sy = 0; else if (sy > H - 1) sy = H - 1;
        const y0 = sy | 0, fr = sy - y0;
        const y1 = y0 < H - 1 ? y0 + 1 : y0;
        tmp[i] = foam[y0 * W + x] * (1 - fr) + foam[y1 * W + x] * fr;
      }
    }
    this.foam = tmp; this.tmp = foam;
  }

  // 砂鉄の山が崩れる（安息角）・水に削られる
  relax(dt) {
    const { W, H, sand, pile, water, flow, dP, mk } = this;
    dP.fill(0);
    const nb = [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1];
    const dl = [1, 1, 1, 1, 1.414, 1.414, 1.414, 1.414];
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        const p = pile[i];
        if (p < 1e-4) continue;
        const hi = sand[i] + p;
        const wt = water[i] > 0.04;
        const ms = wt ? 0.2 : 0.34, rate = wt ? 0.05 : 0.16;
        let tot = 0;
        for (let k = 0; k < 8; k++) {
          const j = i + nb[k];
          const diff = hi - sand[j] - pile[j];
          const lim = ms * dl[k];
          if (diff > lim) { const m = (diff - lim) * rate; mk[k] = m; tot += m; } else mk[k] = 0;
        }
        if (tot > 0) {
          const sc = tot > p * 0.5 ? p * 0.5 / tot : 1;
          dP[i] -= tot * sc;
          for (let k = 0; k < 8; k++) if (mk[k] > 0) dP[i + nb[k]] += mk[k] * sc;
        }
        if (wt) {
          const v = flow[i];
          if (v !== 0) {
            const m2 = p * Math.min(0.05, Math.abs(v) * dt * 0.00012);
            const j = v > 0 ? i + W : i - W;
            dP[i] -= m2; dP[j] += m2;
          }
        }
      }
    }
    const N = this.N;
    for (let i = 0; i < N; i++) {
      const d = dP[i];
      if (d !== 0) { const v = pile[i] + d; pile[i] = v < 0 ? 0 : v; }
    }
  }

  computeShadow() {
    const { W, H, sand, pile, shadow, cell } = this;
    const sx = -0.675, sy = -0.737, rise = 0.074;
    const offs = [];
    for (let k = 1; k <= 7; k++) {
      const dpx = k * cell * 1.2;
      const ox = Math.round(sx * dpx / cell), oy = Math.round(sy * dpx / cell);
      offs.push(ox, oy, Math.hypot(ox, oy) * cell * rise);
    }
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const h0 = sand[i] + pile[i];
        let s = 0;
        for (let k = 0; k < offs.length; k += 3) {
          const xx = x + offs[k], yy = y + offs[k + 1];
          if (xx < 0 || yy < 0) break;
          const j = yy * W + xx;
          const d = sand[j] + pile[j] - h0 - offs[k + 2];
          if (d > 0) { const v = d / 0.1; if (v > s) s = v > 1 ? 1 : v; }
        }
        shadow[i] = s;
      }
    }
  }

  // 磁石のまわりの散らばった砂鉄を吸い上げる
  collect(cx, cy, R, dt, cb) {
    const { W, H, cell, scat } = this;
    let tot = 0;
    const x0 = Math.max(0, Math.floor((cx - R) / cell)), x1 = Math.min(W - 1, Math.ceil((cx + R) / cell));
    const y0 = Math.max(0, Math.floor((cy - R) / cell)), y1 = Math.min(H - 1, Math.ceil((cy + R) / cell));
    const R2 = R * R, rate = 7;
    let spawned = 0;
    for (let y = y0; y <= y1; y++) {
      const py = (y + 0.5) * cell, dy = py - cy;
      for (let x = x0; x <= x1; x++) {
        const px = (x + 0.5) * cell, dx = px - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 > R2) continue;
        const i = y * W + x;
        const v = scat[i];
        if (v < 0.004) continue;
        const d = Math.sqrt(d2) / R;
        const s = (1 - d) * (1 - d);
        const tk = v * Math.min(1, s * rate * dt);
        scat[i] = v - tk;
        tot += tk;
        if (cb && spawned < 18 && tk > 0.003 && Math.random() < tk * 6) {
          spawned++;
          cb(px + (Math.random() - 0.5) * cell, py + (Math.random() - 0.5) * cell);
        }
      }
    }
    return tot;
  }

  // 磁石の先が砂をかいて溝と尾根をつくる
  plow(ax, ay, bx, by, rc, rr, shed, nx, ny) {
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 0.01) return 0;
    const n = Math.max(1, Math.ceil(len / 3));
    let used = 0;
    for (let k = 1; k <= n; k++) {
      const x = ax + (bx - ax) * k / n, y = ay + (by - ay) * k / n;
      used += this.stamp(x, y, rc, rr, shed, nx, ny);
    }
    return used;
  }

  // nx,ny: 砂鉄の尾根をつくる側（磁石の外側）
  stamp(cx, cy, rc, rr, shed, nx, ny) {
    const side = nx !== undefined;
    const { W, H, cell, sand, pile } = this;
    const x0 = Math.max(0, Math.floor((cx - rr) / cell)), x1 = Math.min(W - 1, Math.ceil((cx + rr) / cell));
    const y0 = Math.max(0, Math.floor((cy - rr) / cell)), y1 = Math.min(H - 1, Math.ceil((cy + rr) / cell));
    let pushed = 0, ringW = 0;
    for (let y = y0; y <= y1; y++) {
      const dy = (y + 0.5) * cell - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = (x + 0.5) * cell - cx;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d >= rr) continue;
        const i = y * W + x;
        if (d < rc) {
          sand[i] += (-0.30 - sand[i]) * 0.30;
          const pm = pile[i] * 0.3;
          pile[i] -= pm; pushed += pm;
        } else {
          ringW += 1 - (d - rc) / (rr - rc);
        }
      }
    }
    const per = ringW > 0 ? pushed / ringW : 0;
    let used = 0;
    for (let y = y0; y <= y1; y++) {
      const dy = (y + 0.5) * cell - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = (x + 0.5) * cell - cx;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d >= rr || d < rc) continue;
        const i = y * W + x;
        const w = 1 - (d - rc) / (rr - rc);
        const ns = sand[i] + 0.03 * w;
        sand[i] = ns > 0.3 ? 0.3 : ns;
        const q = (d - rc - 2.5) / 4.5;
        let sh = shed * Math.exp(-q * q);
        if (side && sh > 0) { const o = (dx * nx + dy * ny) / rc; sh *= o <= -0.2 ? 0 : o >= 0.5 ? 1 : (o + 0.2) / 0.7; }
        pile[i] += per * w + sh;
        used += sh;
      }
    }
    return used;
  }

  // 落とした砂鉄をその場に少しずつ積もらせる
  addPour(x, y, vol, dur, jit) {
    this.pours.push({ x, y, vol, rate: vol / Math.max(0.05, dur), jit: jit || 6 });
  }
  updatePours(dt) {
    if (!this.pours.length) return;
    const keep = [];
    for (const p of this.pours) {
      const amt = Math.min(p.vol, p.rate * dt);
      p.vol -= amt;
      const a = Math.random() * 6.283, r = Math.random() * p.jit;
      this.bump(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, amt, 1.5);
      if (p.vol > 1e-3) keep.push(p);
    }
    this.pours = keep;
  }
  bump(px, py, vol, sig) {
    const { W, H, cell, pile } = this;
    const cx = px / cell - 0.5, cy = py / cell - 0.5;
    const R = Math.ceil(sig * 2.5);
    const x0 = Math.max(0, Math.floor(cx) - R), x1 = Math.min(W - 1, Math.floor(cx) + R + 1);
    const y0 = Math.max(0, Math.floor(cy) - R), y1 = Math.min(H - 1, Math.floor(cy) + R + 1);
    let sum = 0;
    const s2 = 2 * sig * sig;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      sum += Math.exp(-d2 / s2);
    }
    if (sum <= 0) return;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      pile[y * W + x] += vol * Math.exp(-d2 / s2) / sum;
    }
  }

  updateShells(dt) {
    for (const s of this.shells) {
      const i = this.idx(s.x, s.y);
      s.wet = this.wet[i];
      const w = this.water[i], v = this.flow[i];
      if (dt > 0 && w > 0.12 && Math.abs(v) > 30) {
        s.y += v * dt * 0.03;
        s.ang += v * dt * 0.0007 * s.spin;
      }
      const x = Math.floor(s.x / this.cell);
      const se = this.seaE[Math.max(0, Math.min(this.W - 1, x))] || 0;
      if (s.y < se + 26) s.y += (se + 26 - s.y) * Math.min(1, dt * 2);
      if (s.y > this.vh - 14) s.y = this.vh - 14;
    }
  }
}
