'use strict';
// パン生地のシミュレーション（高さ場）
// 生地ローカル座標 (u,v) ∈ [-1,1]²。高さ H は「焼く前の生地単位」。
// 押し込み = 弾性 E（ばねでゆっくり戻る）＋ 塑性 P（えくぼとして残る）
const KIND = { BLUE: 0, RASP: 1, ALMOND: 2, WALNUT: 3, BUTTER: 4, FLOWER: 5 };
const KIND_INFO = [
  { size: 0.068, embed: 0.26, top: 0.9, bot: 0.9 },    // ブルーベリー
  { size: 0.074, embed: 0.26, top: 1.08, bot: 1.08 },  // ラズベリー
  { size: 0.1, embed: 0.3, top: 0.4, bot: 0.4 },       // アーモンド
  { size: 0.092, embed: 0.24, top: 0.62, bot: 0.22 },  // くるみ
  { size: 0.105, embed: 0.22, top: 0.42, bot: 0.42 },  // バター
  { size: 0.125, embed: 0.06, top: 0.2, bot: 0.03 },   // 花
];
const SIM_N = 160;
const LOAF_WS = 1.22; // 生地ローカル→ワールドの基本倍率

const g3 = q => Math.exp(-q * q * q * 1.2);
const ringF = q => { const x = (q - 1.3) / 0.42; return Math.exp(-x * x); };
const ringP = q => { const x = (q - 1.35) / 0.45; return Math.exp(-x * x); };

class Loaf {
  constructor(gl, seed) {
    this.gl = gl;
    const N = (this.N = SIM_N);
    const n = N * N;
    this.seed = seed;
    const r = (this.rand = U.rng(seed));
    const F = () => new Float32Array(n);
    this.base = F(); this.P = F(); this.E = F(); this.V = F(); this.ETn = F(); this.ETp = F(); this.H = F();
    this.Bu = F(); this.fx = F(); this.fz = F(); this.Sh = F(); this.JuB = F(); this.JuR = F(); this.Fl = F();
    this.Cav = F(); this.tmp = F(); this.tmp2 = F();
    this.BuS = F(); this.BuT = F(); // 描画用になめらかにしたバター
    this.crackH = null; this.crackC = null; this.crackPath = null;
    this.crackOpen = 0;
    this.tex1Data = new Float32Array(n * 4);
    this.tex2Data = new Uint8Array(n * 4);
    this.presses = [];
    this.toppings = [];
    this.events = [];
    this.drips = [];
    this.dripAcc = new Float32Array(n);
    this.frame = 0;
    this.bake = 0;
    this.seep = false;
    this.mode = 'plastic';
    this.butterActive = false;
    this.juiceActive = false;

    // 形（少しいびつな楕円のドーム）
    this.rx = 0.74 + r() * 0.05;
    this.rz = 0.62 + r() * 0.05;
    this.H0 = 0.32;
    const s1 = (seed * 7) | 0;
    let bmax = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const u = -1 + (i + 0.5) * 2 / N, v = -1 + (j + 0.5) * 2 / N;
      const a = Math.atan2(v, u);
      let e = Math.sqrt((u / this.rx) ** 2 + (v / this.rz) ** 2);
      e *= 1 + 0.07 * (U.fbm(Math.cos(a) * 1.3 + 4, Math.sin(a) * 1.3 + 4, s1, 3) - 0.5);
      const k = j * N + i;
      if (e < 1) {
        const lump = 1 + 0.12 * (U.fbm(u * 2.2 + 9, v * 2.2 + 3, s1 + 1, 3) - 0.5);
        this.base[k] = this.H0 * Math.pow(1 - e * e, 0.7) * lump * U.smoothstep(1.0, 0.9, e);
        bmax = Math.max(bmax, this.base[k]);
        const fl = U.clamp((U.fbm(u * 2.6 + 1, v * 2.6 + 7, s1 + 2, 4) - 0.46) * 3.4, 0, 1);
        this.Fl[k] = fl * 0.9;
      }
    }
    this.bmax = bmax;

    // 変換
    this.cx = 0; this.cy = 0; this.cz = 0; this.rot = (r() - 0.5) * 0.25;
    this.sh = 1; this.sv = 1;
    this.model = U.m4.create();
    this.inv = U.m4.create();
    this.computeModel();

    // GPU
    const g = gl;
    this.tex1 = GLU.texture(g, N, N, { internal: g.RGBA16F, format: g.RGBA, type: g.FLOAT, data: null });
    this.tex2 = GLU.texture(g, N, N, { internal: g.RGBA8, format: g.RGBA, type: g.UNSIGNED_BYTE, data: null });
    this.composeH();
    this.computeCavity();
    this.upload(true);
  }

  computeModel() {
    const c = Math.cos(this.rot), s = Math.sin(this.rot), m = this.model;
    const sh = this.sh * LOAF_WS, sv = this.sv * LOAF_WS;
    m[0] = c * sh; m[1] = 0; m[2] = -s * sh; m[3] = 0;
    m[4] = 0; m[5] = sv; m[6] = 0; m[7] = 0;
    m[8] = s * sh; m[9] = 0; m[10] = c * sh; m[11] = 0;
    m[12] = this.cx; m[13] = this.cy; m[14] = this.cz; m[15] = 1;
    U.m4.invert(this.inv, m);
  }

  // ---- サンプリング ----
  sample(arr, u, v) {
    const N = this.N;
    let fi = (u + 1) * N / 2 - 0.5, fj = (v + 1) * N / 2 - 0.5;
    if (fi < 0) fi = 0; if (fj < 0) fj = 0;
    if (fi > N - 1.001) fi = N - 1.001; if (fj > N - 1.001) fj = N - 1.001;
    const i = fi | 0, j = fj | 0, tx = fi - i, ty = fj - j, k = j * N + i;
    return (arr[k] * (1 - tx) + arr[k + 1] * tx) * (1 - ty) + (arr[k + N] * (1 - tx) + arr[k + N + 1] * tx) * ty;
  }
  heightAt(u, v) { return this.sample(this.H, u, v); }
  baseAt(u, v) { return this.sample(this.base, u, v); }
  ellipseE(u, v) { return Math.sqrt((u / this.rx) ** 2 + (v / this.rz) ** 2); }

  localToWorld(u, h, v) {
    const m = this.model;
    return [m[0] * u + m[4] * h + m[8] * v + m[12], m[1] * u + m[5] * h + m[9] * v + m[13], m[2] * u + m[6] * h + m[10] * v + m[14]];
  }
  worldNormal(u, v) {
    const e = 0.018;
    const hx = (this.heightAt(u + e, v) - this.heightAt(u - e, v)) / (2 * e);
    const hz = (this.heightAt(u, v + e) - this.heightAt(u, v - e)) / (2 * e);
    const k = this.sv / this.sh;
    const nx = -hx * k, nz = -hz * k;
    const c = Math.cos(this.rot), s = Math.sin(this.rot);
    return U.v3.norm([c * nx + s * nz, 1, -s * nx + c * nz]);
  }

  // ワールドの光線 → 生地ローカルの当たり位置
  intersect(o, d) {
    const iv = this.inv;
    const lo = U.m4.xform(iv, o[0], o[1], o[2], 1);
    const ld = U.m4.xform(iv, d[0], d[1], d[2], 0);
    if (ld[1] >= -1e-6) return null;
    const top = this.bmax * 1.6 + 0.05;
    const t0 = (top - lo[1]) / ld[1], t1 = (0 - lo[1]) / ld[1];
    const steps = 110;
    let prev = t0;
    for (let s = 0; s <= steps; s++) {
      const t = t0 + (t1 - t0) * (s / steps);
      const x = lo[0] + ld[0] * t, y = lo[1] + ld[1] * t, z = lo[2] + ld[2] * t;
      const inside = x > -1 && x < 1 && z > -1 && z < 1;
      const h = inside ? this.heightAt(x, z) + this.sample(this.Bu, x, z) : 0;
      if (y <= h) {
        let a = prev, b = t;
        for (let it = 0; it < 6; it++) {
          const m = (a + b) / 2;
          const mx = lo[0] + ld[0] * m, my = lo[1] + ld[1] * m, mz = lo[2] + ld[2] * m;
          const mh = (mx > -1 && mx < 1 && mz > -1 && mz < 1) ? this.heightAt(mx, mz) : 0;
          if (my <= mh) b = m; else a = m;
        }
        const x2 = lo[0] + ld[0] * b, z2 = lo[2] + ld[2] * b;
        return { u: x2, v: z2, onDough: this.baseAt(x2, z2) > 0.004 };
      }
      prev = t;
    }
    return { u: lo[0] + ld[0] * t1, v: lo[2] + ld[2] * t1, onDough: false };
  }

  // ---- 押す ----
  pressStart(id, u, v, kind, size) {
    const b = this.baseAt(u, v);
    const p = {
      id, kind: kind || 'finger', u, v, tu: u, tv: v, su: u, sv: v, tau: 0, A: 0, w: 1, t: 0,
      state: 'hold', r: 0.068, Amax: 0.03, mode: this.mode, deepSent: false, size: size || 0,
      ph: 0, pd: 0, pr: 0, permScale: 1,
    };
    if (p.kind === 'item') {
      p.r = size * 0.95;
      p.Amax = Math.min(Math.max(0.02, 0.6 * b), size * (kind === 'item' && this._flowerPress ? 0.3 : 0.8));
      p.autoRelease = 0.13;
    }
    this.presses.push(p);
    // 跡の記録が増えすぎたら古いものから片付ける
    while (this.presses.length > 100) {
      const i = this.presses.findIndex(q => q.state === 'linger');
      if (i < 0) break;
      this.presses.splice(i, 1);
    }
    return p;
  }
  pressMove(id, u, v) {
    for (const p of this.presses) if (p.id === id && p.state === 'hold') { p.tu = u; p.tv = v; }
  }
  pressEnd(id) {
    for (const p of this.presses) if (p.id === id && p.state === 'hold') this.release(p);
  }
  holding() {
    for (const p of this.presses) if (p.state === 'hold' && p.kind === 'finger') return true;
    return false;
  }

  release(p) {
    p.state = 'linger';
    p.t = 0;
    // ちょんと触っただけでも、ぷにっと沈んでから戻るように
    if (p.kind === 'finger' && p.A < 0.03) p.A = Math.min(0.03, Math.max(p.A, p.Amax * 0.35));
    if (p.mode === 'elastic' || p.kind === 'bubble') {
      p.ph = p.pd = p.pr = 0;
      p.pause = 0.12; p.dur = 0.9;
    } else {
      let s = U.smoothstep(0.03, 0.10, p.A);
      if (p.kind === 'item') s = 1;
      const sc = p.permScale;
      p.ph = 0.04 * (1 - s) * Math.min(1, p.A / 0.02) * sc;
      p.pd = (p.kind === 'item' ? 0.5 : 0.6) * p.A * s * sc;
      p.pr = (p.kind === 'item' ? 0.28 : 0.17) * p.A * s * sc;
      p.pause = p.kind === 'item' ? 0.06 : 0.32;
      p.dur = p.kind === 'item' ? 0.45 : 1.7;
      this.stampPerm(p);
    }
    if (p.kind === 'finger' && p.permScale >= 1) this.events.push({ type: 'spring', depth: U.smoothstep(0.03, 0.12, p.A) });
  }

  stampPerm(p) {
    const N = this.N, inv = 2 / N, R = p.r * 2.4;
    const i0 = Math.max(0, Math.floor((p.u - R + 1) / inv)), i1 = Math.min(N - 1, Math.ceil((p.u + R + 1) / inv));
    const j0 = Math.max(0, Math.floor((p.v - R + 1) / inv)), j1 = Math.min(N - 1, Math.ceil((p.v + R + 1) / inv));
    const P = this.P, E = this.E, base = this.base;
    for (let j = j0; j <= j1; j++) {
      const y = -1 + (j + 0.5) * inv - p.v;
      for (let i = i0; i <= i1; i++) {
        const k = j * N + i;
        if (base[k] <= 0) continue;
        const x = -1 + (i + 0.5) * inv - p.u;
        const q = Math.sqrt(x * x + y * y) / p.r;
        if (q > 2.4) continue;
        const pm = p.ph * Math.exp(-q * q * 0.8) - p.pd * g3(q) + p.pr * ringP(q);
        P[k] += pm; E[k] -= pm;
      }
    }
  }

  spawnBubble() {
    const r = this.rand;
    for (let tries = 0; tries < 20; tries++) {
      const u = (r() * 2 - 1) * this.rx * 0.7, v = (r() * 2 - 1) * this.rz * 0.7;
      if (this.baseAt(u, v) < this.bmax * 0.55) continue;
      let ok = true;
      for (const t of this.toppings) if (Math.hypot(t.u - u, t.v - v) < 0.12) { ok = false; break; }
      if (!ok) continue;
      this.presses.push({ id: -1, kind: 'bubble', u, v, r: 0.032 + r() * 0.014, t: 0, state: 'grow', w: 1 });
      return true;
    }
    return false;
  }

  addTopping(kind, variant, u, v) {
    const info = KIND_INFO[kind];
    const r = this.rand;
    const t = {
      kind, variant, u, v,
      size: info.size * (0.9 + 0.2 * r()),
      yaw: r() * Math.PI * 2,
      embed: info.embed, melt: 0, land: 0, seed: r() * 10,
    };
    this.toppings.push(t);
    this._flowerPress = kind === KIND.FLOWER;
    const p = this.pressStart(-2, u, v, 'item', t.size);
    this._flowerPress = false;
    if (this.mode === 'elastic') p.mode = 'elastic';
    return t;
  }

  // ---- 更新 ----
  update(dt) {
    if (this.frozen) return;
    this.frame++;
    const N = this.N, n = N * N, inv = 2 / N;
    const { base, P, E, V, ETn, ETp, H, Fl } = this;
    ETn.fill(0); ETp.fill(0);

    // 押し込み
    for (let pi = this.presses.length - 1; pi >= 0; pi--) {
      const p = this.presses[pi];
      if (p.kind === 'bubble') {
        p.t += dt;
        if (p.t >= 2.6) {
          p.pd = 0.016; p.pr = 0.005; p.ph = 0;
          this.stampPerm(p);
          for (let k = 0; k < 1; k++) this.events.push({ type: 'pop', u: p.u, v: p.v });
          this.presses.splice(pi, 1);
          continue;
        }
      } else if (p.state === 'hold') {
        p.tau += dt;
        const kf = Math.min(1, dt * 14);
        p.u += (p.tu - p.u) * kf; p.v += (p.tv - p.v) * kf;
        const b = this.baseAt(p.u, p.v);
        if (p.kind === 'finger') {
          p.Amax = Math.max(0.012, (p.mode === 'elastic' ? 0.38 : 0.74) * b);
          p.A = p.Amax * (1 - Math.exp(-p.tau / 0.55));
          p.r = 0.066 + 0.06 * U.clamp(p.A / 0.18, 0, 1);
          if (!p.deepSent && p.tau > 0.8 && p.A > 0.08) { p.deepSent = true; this.events.push({ type: 'deep' }); }
          // 指の跡：粉がぬぐわれる
          this.wipeFlour(p, dt);
          // 具を押し込む
          for (const t of this.toppings) {
            if (Math.hypot(t.u - p.u, t.v - p.v) < p.r * 1.1 + t.size * 0.5) t.embed = Math.min(0.72, t.embed + dt * 0.25);
          }
          // ドラッグ：一定距離ごとに跡を残して区切る
          if (Math.hypot(p.u - p.su, p.v - p.sv) > p.r * 0.55) {
            const np = Object.assign({}, p);
            p.permScale = 0.5;
            this.release(p);
            np.su = np.u; np.sv = np.v; np.permScale = 1;
            this.presses.push(np);
          }
        } else {
          p.A = p.Amax * (1 - Math.exp(-p.tau / 0.05));
          if (p.tau >= p.autoRelease) this.release(p);
        }
      } else {
        p.t += dt;
        const x = (p.t - p.pause) / p.dur;
        if (p.t < p.pause) p.w = 1;
        else if (x < 1) p.w = 1 - U.easeInOut(x);
        else if (x < 1.5) p.w = -0.12 * Math.sin(Math.PI * (x - 1) / 0.5);
        else { this.presses.splice(pi, 1); continue; }
      }
      this.accumulate(p);
    }

    // ばね（ぷるんと揺れて戻る）
    const K = 105, C = 11.5;
    const sub = dt > 1 / 45 ? 2 : 1;
    const h = dt / sub;
    for (let s = 0; s < sub; s++) {
      for (let k = 0; k < n; k++) {
        if (base[k] <= 0) continue;
        const a = K * (ETn[k] + ETp[k] - E[k]) - C * V[k];
        V[k] += a * h;
        E[k] += V[k] * h;
      }
    }
    this.composeH();

    // 具：バターが溶ける・果汁がにじむ
    this.butterActive = this.butterActive || this.seep;
    let juice = false;
    for (let ti = this.toppings.length - 1; ti >= 0; ti--) {
      const t = this.toppings[ti];
      t.land += dt;
      if (t.kind === KIND.BUTTER) {
        const rate = 0.075 + 0.14 * this.bake;
        const dm = Math.min(rate * dt, 1 - t.melt);
        t.melt += dm;
        this.emit(this.Bu, t.u, t.v, t.size * 0.9, dm * 3.0 * (t.size / 0.09) ** 2);
        this.butterActive = true;
        if (t.melt >= 0.999) this.toppings.splice(ti, 1);
      } else if ((t.kind === KIND.BLUE || t.kind === KIND.RASP) && this.bake > 0.42) {
        this.emit(t.kind === KIND.BLUE ? this.JuB : this.JuR, t.u, t.v, t.size * 1.15, dt * 0.9 * U.smoothstep(0.42, 0.8, this.bake), true);
        juice = true;
      }
    }
    if (juice) this.juiceActive = true;

    if (this.crackC && this.butterActive) {
      const cc = this.crackC, Bu = this.Bu, Sh = this.Sh, o = U.smoothstep(0, 0.8, this.crackOpen);
      for (let k = 0; k < n; k++) if (cc[k] > 0.05 && Bu[k] > 0) { Bu[k] *= 1 - Math.min(1, cc[k] * o * dt * 2.5); Sh[k] = Math.max(Sh[k], cc[k]); }
    }
    if (this.butterActive) this.updateButter(dt);
    if (this.juiceActive && (this.frame & 1)) { this.diffuse(this.JuB); this.diffuse(this.JuR); }
    const flk = 1 - (this.mode === 'plastic' ? 0.016 : 0.004) * dt;
    for (let k = 0; k < n; k++) if (Fl[k] > 0) Fl[k] *= flk;

    if (this.frame % 3 === 0) this.computeCavity();
    this.upload(this.frame % 2 === 0);
  }

  accumulate(p) {
    const N = this.N, inv = 2 / N;
    const R = p.r * 2.4;
    const i0 = Math.max(0, Math.floor((p.u - R + 1) / inv)), i1 = Math.min(N - 1, Math.ceil((p.u + R + 1) / inv));
    const j0 = Math.max(0, Math.floor((p.v - R + 1) / inv)), j1 = Math.min(N - 1, Math.ceil((p.v + R + 1) / inv));
    const { ETn, ETp, base } = this;
    let A = p.A, w = p.w;
    let bubbleAmp = 0;
    if (p.kind === 'bubble') bubbleAmp = 0.024 * U.smoothstep(0, 2.6, p.t);
    for (let j = j0; j <= j1; j++) {
      const y = -1 + (j + 0.5) * inv - p.v;
      for (let i = i0; i <= i1; i++) {
        const k = j * N + i;
        if (base[k] <= 0) continue;
        const x = -1 + (i + 0.5) * inv - p.u;
        const q = Math.sqrt(x * x + y * y) / p.r;
        if (q > 2.4) continue;
        let c;
        if (p.kind === 'bubble') c = bubbleAmp * Math.exp(-q * q * 2.2);
        else {
          const T = -A * g3(q) + 0.55 * A * ringF(q);
          if (p.state === 'hold') c = T;
          else c = w * (T - (p.ph * Math.exp(-q * q * 0.8) - p.pd * g3(q) + p.pr * ringP(q)));
        }
        if (c < 0) { if (c < ETn[k]) ETn[k] = c; } else if (c > ETp[k]) ETp[k] = c;
      }
    }
  }

  wipeFlour(p, dt) {
    const N = this.N, inv = 2 / N, R = p.r;
    const i0 = Math.max(0, Math.floor((p.u - R + 1) / inv)), i1 = Math.min(N - 1, Math.ceil((p.u + R + 1) / inv));
    const j0 = Math.max(0, Math.floor((p.v - R + 1) / inv)), j1 = Math.min(N - 1, Math.ceil((p.v + R + 1) / inv));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = -1 + (i + 0.5) * inv - p.u, y = -1 + (j + 0.5) * inv - p.v;
      const q = Math.sqrt(x * x + y * y) / (p.r * 0.85);
      if (q < 1.2) this.Fl[j * N + i] *= 1 - Math.min(1, dt * 6 * g3(q));
    }
  }

  // 円形にばらまく（amount の総量を重みで配分）
  emit(arr, u, v, rad, amount, ringOnly) {
    const N = this.N, inv = 2 / N;
    const i0 = Math.max(0, Math.floor((u - rad + 1) / inv)), i1 = Math.min(N - 1, Math.ceil((u + rad + 1) / inv));
    const j0 = Math.max(0, Math.floor((v - rad + 1) / inv)), j1 = Math.min(N - 1, Math.ceil((v + rad + 1) / inv));
    let wsum = 0;
    const tmp = this.tmp2;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * N + i;
      const x = -1 + (i + 0.5) * inv - u, y = -1 + (j + 0.5) * inv - v;
      const q = Math.sqrt(x * x + y * y) / rad;
      let w = 0;
      if (q < 1 && this.base[k] > 0) w = ringOnly ? Math.exp(-(((q - 0.85) / 0.25) ** 2)) : 1 - q * q;
      tmp[k] = w; wsum += w;
    }
    if (wsum <= 0) return;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * N + i;
      if (ringOnly) arr[k] = Math.min(1, arr[k] + tmp[k] * amount);
      else arr[k] += tmp[k] / wsum * amount;
      tmp[k] = 0;
    }
  }

  composeH() {
    const { base, P, E, H } = this;
    const n = this.N * this.N;
    const ch = this.crackH, cb = this.crackB, co = this.crackOpen, cw = Math.min(1, co * 1.4);
    for (let k = 0; k < n; k++) {
      const b = base[k];
      if (b <= 0) { H[k] = 0; continue; }
      const att = b < 0.05 ? b / 0.05 : 1;
      let h = b + (P[k] + E[k]) * att;
      if (ch && cb[k] > 0) {
        // 割れ目：くぼみを中身がふくらんで埋め、皮のふちが少しめくれる
        const target = b + E[k] * att + ch[k] * co;
        h += (target - h) * cb[k] * cw;
      }
      const fl = b * 0.15;
      H[k] = h < fl ? fl : h;
    }
  }

  // 溶けバター：高いところから低いところへゆっくり流れ、くぼみにたまる
  updateButter(dt) {
    const N = this.N, n = N * N;
    const { H, Bu, base, P, Sh, fx, fz } = this;
    if (this.seep) {
      for (let k = 0; k < n; k++) {
        const p = P[k];
        if (p < -0.03 && base[k] > 0) {
          const cap = -p * 0.7;
          if (Bu[k] < cap) Bu[k] += (-p - 0.03) * 0.08 * dt;
        }
      }
    }
    let total = 0;
    const steps = 2;
    const kf = Math.min(0.2, dt * 7);
    const thr = 0.0004;
    for (let s = 0; s < steps; s++) {
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const k = j * N + i;
        fx[k] = 0; fz[k] = 0;
        if (base[k] <= 0) continue;
        const S = H[k] + Bu[k];
        if (i < N - 1 && base[k + 1] > 0) {
          const d = S - H[k + 1] - Bu[k + 1];
          let f = 0;
          if (d > thr) f = Math.min(kf * (d - thr), Bu[k] * 0.24);
          else if (d < -thr) f = -Math.min(kf * (-d - thr), Bu[k + 1] * 0.24);
          fx[k] = f;
        }
        if (j < N - 1 && base[k + N] > 0) {
          const d = S - H[k + N] - Bu[k + N];
          let f = 0;
          if (d > thr) f = Math.min(kf * (d - thr), Bu[k] * 0.24);
          else if (d < -thr) f = -Math.min(kf * (-d - thr), Bu[k + N] * 0.24);
          fz[k] = f;
        }
      }
      for (let k = 0; k < n; k++) {
        const a = fx[k], b = fz[k];
        if (a !== 0) { Bu[k] -= a; Bu[k + 1] += a; }
        if (b !== 0) { Bu[k] -= b; Bu[k + N] += b; }
      }
    }
    const absorb = 1 - 0.012 * dt;
    const footB = this.bmax * 0.2;
    for (let k = 0; k < n; k++) {
      if (Bu[k] > 2e-4 && base[k] > 0 && base[k] < footB) {
        const m = Bu[k] * Math.min(1, dt * 1.5);
        Bu[k] -= m;
        this.dripAcc[k] = (this.dripAcc[k] || 0) + m;
        if (this.dripAcc[k] > 0.004) {
          const N2 = this.N, i = k % N2, j = (k / N2) | 0;
          this.drips.push({ u: -1 + (i + 0.5) * 2 / N2, v: -1 + (j + 0.5) * 2 / N2, amt: this.dripAcc[k] });
          this.dripAcc[k] = 0;
        }
      }
      const b = Bu[k];
      if (!this.poolSndDone && b > 0.024 && P[k] < -0.025) { this.poolSndDone = true; this.events.push({ type: 'butter' }); }
      if (b > 1e-5) {
        Bu[k] = b * absorb;
        const sh = Math.min(1, b * 70);
        if (sh > Sh[k]) Sh[k] = sh;
        total += b;
      } else if (b !== 0) Bu[k] = 0;
    }
    if (total < 1e-4 && !this.seep) this.butterActive = false;
  }

  diffuse(arr) {
    const N = this.N, tmp = this.tmp, base = this.base;
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const k = j * N + i;
      if (base[k] <= 0) { tmp[k] = 0; continue; }
      tmp[k] = arr[k] + 0.12 * (arr[k - 1] + arr[k + 1] + arr[k - N] + arr[k + N] - 4 * arr[k]);
    }
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; arr[k] = tmp[k]; }
  }

  // くぼみの陰（周囲の平均より低いところを暗く）
  computeCavity() {
    const N = this.N, H = this.H, A = this.tmp, B = this.Cav, R = 7;
    // 横方向ボックスぼかし
    for (let j = 0; j < N; j++) {
      let acc = 0, cnt = 0;
      const row = j * N;
      for (let i = -R; i < N + R; i++) {
        if (i + R < N) { acc += H[row + i + R]; cnt++; }
        if (i - R - 1 >= 0) { acc -= H[row + i - R - 1]; cnt--; }
        if (i >= 0 && i < N) A[row + i] = acc / cnt;
      }
    }
    const tmp2 = this.tmp2;
    for (let i = 0; i < N; i++) {
      let acc = 0, cnt = 0;
      for (let j = -R; j < N + R; j++) {
        if (j + R < N) { acc += A[(j + R) * N + i]; cnt++; }
        if (j - R - 1 >= 0) { acc -= A[(j - R - 1) * N + i]; cnt--; }
        if (j >= 0 && j < N) tmp2[j * N + i] = acc / cnt;
      }
    }
    const base = this.base;
    for (let k = 0; k < N * N; k++) {
      let c = (tmp2[k] - H[k]) * 7;
      if (c < 0) c = 0;
      if (base[k] > 0 && H[k] < 0.03) c += (1 - H[k] / 0.03) * 0.35;
      B[k] = c > 1 ? 1 : c;
      tmp2[k] = 0;
    }
    // 具のまわりの接地陰
    const inv = 2 / N;
    for (const t of this.toppings) {
      const rad = t.size * 1.9;
      const i0 = Math.max(0, Math.floor((t.u - rad + 1) / inv)), i1 = Math.min(N - 1, Math.ceil((t.u + rad + 1) / inv));
      const j0 = Math.max(0, Math.floor((t.v - rad + 1) / inv)), j1 = Math.min(N - 1, Math.ceil((t.v + rad + 1) / inv));
      const flat = t.kind === KIND.FLOWER ? 0.5 : 1;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = -1 + (i + 0.5) * inv - t.u, y = -1 + (j + 0.5) * inv - t.v;
        const q = Math.sqrt(x * x + y * y) / t.size;
        if (q < 1.9) {
          const k = j * N + i;
          B[k] = Math.min(1, B[k] + 0.45 * flat * Math.exp(-(((q - 0.95) / 0.45) ** 2)));
        }
      }
    }
  }

  upload(both) {
    const gl = this.gl, N = this.N, n = N * N;
    const d1 = this.tex1Data, { H, Cav } = this;
    const Bu = this.smoothButter();
    const cc = this.crackC;
    const cv = cc ? U.smoothstep(0.0, 0.7, this.crackOpen) : 0;
    for (let k = 0, o = 0; k < n; k++, o += 4) {
      d1[o] = H[k]; d1[o + 1] = Bu[k]; d1[o + 2] = cc ? cc[k] * cv : 0; d1[o + 3] = Cav[k];
    }
    gl.bindTexture(gl.TEXTURE_2D, this.tex1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.FLOAT, d1);
    if (both) {
      const d2 = this.tex2Data, { Sh, JuB, JuR, Fl } = this;
      for (let k = 0, o = 0; k < n; k++, o += 4) {
        d2[o] = Sh[k] * 255; d2[o + 1] = Math.min(1, JuB[k]) * 255; d2[o + 2] = Math.min(1, JuR[k]) * 255; d2[o + 3] = Fl[k] * 255;
      }
      gl.bindTexture(gl.TEXTURE_2D, this.tex2);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, d2);
    }
  }

  // バターの縁がセルの段々に見えないよう、描画用に [1,4,6,4,1] でぼかす
  smoothButter() {
    const N = this.N, src = this.Bu, T = this.BuT, D = this.BuS;
    for (let j = 0; j < N; j++) {
      const r = j * N;
      for (let i = 0; i < N; i++) {
        const a = src[r + Math.max(0, i - 2)], b = src[r + Math.max(0, i - 1)], c = src[r + i];
        const d = src[r + Math.min(N - 1, i + 1)], e = src[r + Math.min(N - 1, i + 2)];
        T[r + i] = (a + 4 * b + 6 * c + 4 * d + e) * 0.0625;
      }
    }
    for (let j = 0; j < N; j++) {
      const j0 = Math.max(0, j - 2) * N, j1 = Math.max(0, j - 1) * N, j2 = j * N;
      const j3 = Math.min(N - 1, j + 1) * N, j4 = Math.min(N - 1, j + 2) * N;
      for (let i = 0; i < N; i++) {
        D[j2 + i] = (T[j0 + i] + 4 * T[j1 + i] + 6 * T[j2 + i] + 4 * T[j3 + i] + T[j4 + i]) * 0.0625;
      }
    }
    return D;
  }

  // ---- 割れる ----
  deepestDimple() {
    const N = this.N, P = this.P, base = this.base, inv = 2 / N;
    let best = -1, bv = 1e9;
    for (let k = 0; k < N * N; k++) {
      if (base[k] < this.bmax * 0.45) continue;
      const i = k % N, j = (k / N) | 0;
      const u = -1 + (i + 0.5) * inv, v = -1 + (j + 0.5) * inv;
      const val = P[k] + 0.01 * (u * u + v * v);
      if (val < bv) { bv = val; best = k; }
    }
    if (best < 0) return null;
    const i = best % N, j = (best / N) | 0;
    return { u: -1 + (i + 0.5) * inv, v: -1 + (j + 0.5) * inv, depth: -this.P[best] };
  }

  startCrack() {
    const r = this.rand;
    const Ps = (u, v) => this.sample(this.P, u, v);
    const d0 = this.deepestDimple();
    let p0, dir;
    if (d0 && d0.depth > 0.032) {
      p0 = [d0.u, d0.v];
      let bestA = 0, bestS = 1e9;
      for (let a = 0; a < 24; a++) {
        const ang = a / 24 * Math.PI;
        const dx = Math.cos(ang), dz = Math.sin(ang);
        let s = 0;
        for (const [dd, w] of [[0.05, 1], [0.1, 0.9], [0.16, 0.8], [0.24, 0.6], [0.32, 0.4]]) {
          s += w * (Ps(p0[0] + dx * dd, p0[1] + dz * dd) + Ps(p0[0] - dx * dd, p0[1] - dz * dd));
        }
        s += 0.006 * Math.abs(Math.sin(ang));
        if (s < bestS) { bestS = s; bestA = ang; }
      }
      dir = [Math.cos(bestA), Math.sin(bestA)];
    } else {
      p0 = [(r() - 0.5) * 0.12, 0.03 + r() * 0.06];
      const ang = (r() - 0.5) * 0.5;
      dir = [Math.cos(ang), Math.sin(ang)];
    }
    const rot = (d, a) => [d[0] * Math.cos(a) - d[1] * Math.sin(a), d[0] * Math.sin(a) + d[1] * Math.cos(a)];
    const side = sg => {
      const pts = [];
      let p = p0.slice(), d = [dir[0] * sg, dir[1] * sg], len = 0;
      for (let i = 0; i < 40; i++) {
        let bA = 0, bC = 1e9;
        for (const a of [-0.32, -0.16, 0, 0.16, 0.32]) {
          const nd = rot(d, a);
          const q = [p[0] + nd[0] * 0.03, p[1] + nd[1] * 0.03];
          const c = Ps(q[0], q[1]) + 0.6 * Ps(q[0] + nd[0] * 0.05, q[1] + nd[1] * 0.05) + 0.005 * Math.abs(a);
          if (c < bC) { bC = c; bA = a; }
        }
        d = rot(d, bA * 0.7);
        p = [p[0] + d[0] * 0.03, p[1] + d[1] * 0.03];
        len += 0.03;
        if (this.baseAt(p[0], p[1]) < this.bmax * 0.42 || len > 0.62) break;
        pts.push(p);
      }
      return pts;
    };
    let path = side(-1).reverse().concat([p0], side(1));
    for (let it = 0; it < 2; it++) {
      const np = [path[0]];
      for (let i = 0; i < path.length - 1; i++) {
        const a = path[i], b = path[i + 1];
        np.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      np.push(path[path.length - 1]);
      path = np;
    }
    const cum = [0];
    for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    const L = cum[cum.length - 1] || 1;
    this.crackPath = path;
    this.crackLen = L;

    const N = this.N, inv = 2 / N, n = N * N;
    const ch = new Float32Array(n), cc = new Float32Array(n), cb = new Float32Array(n);
    const W = 0.105;
    let mnx = 9, mxx = -9, mnz = 9, mxz = -9;
    for (const p of path) { mnx = Math.min(mnx, p[0]); mxx = Math.max(mxx, p[0]); mnz = Math.min(mnz, p[1]); mxz = Math.max(mxz, p[1]); }
    const pad = W * 2.4;
    const i0 = Math.max(0, Math.floor((mnx - pad + 1) / inv)), i1 = Math.min(N - 1, Math.ceil((mxx + pad + 1) / inv));
    const j0 = Math.max(0, Math.floor((mnz - pad + 1) / inv)), j1 = Math.min(N - 1, Math.ceil((mxz + pad + 1) / inv));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * N + i;
      if (this.base[k] <= 0) continue;
      const x = -1 + (i + 0.5) * inv, z = -1 + (j + 0.5) * inv;
      let bd = 1e9, bs = 0;
      for (let s = 0; s < path.length - 1; s++) {
        const a = path[s], b = path[s + 1];
        const ex = b[0] - a[0], ez = b[1] - a[1];
        const l2 = ex * ex + ez * ez || 1e-9;
        let t = ((x - a[0]) * ex + (z - a[1]) * ez) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = x - (a[0] + ex * t), dz = z - (a[1] + ez * t);
        const d = dx * dx + dz * dz;
        if (d < bd) { bd = d; bs = (cum[s] + t * (cum[s + 1] - cum[s])) / L; }
      }
      const d = Math.sqrt(bd);
      const w = W * (0.22 + 0.78 * Math.pow(Math.sin(Math.PI * bs), 0.6));
      const att = U.smoothstep(0.12 * this.bmax, 0.4 * this.bmax, this.base[k]);
      const q = d / w;
      const bulge = q < 1 ? 0.042 * (1 - q * q) * (0.6 + 0.4 * Math.sin(Math.PI * bs)) : 0;
      const ear = 0.021 * Math.exp(-(((q - 1.0) / 0.42) ** 2));
      const seam = 0.006 * Math.exp(-((q / 0.18) ** 2));
      ch[k] = bulge + ear - seam;
      cb[k] = att * (1 - U.smoothstep(0.7, 1.6, q));
      cc[k] = att * (1 - U.smoothstep(0.62, 0.98, q));
    }
    this.crackH = ch; this.crackC = cc; this.crackB = cb;
    this.crackOpen = 0;
  }

  // 棚に移すときに軽くする
  freeze() {
    this.frozen = true;
    this.composeH();
    this.computeCavity();
    this.upload(true);
    this.presses = [];
    for (const k of ['P', 'E', 'V', 'ETn', 'ETp', 'fx', 'fz', 'Sh', 'JuB', 'JuR', 'Fl', 'Cav', 'tmp', 'tmp2', 'BuT', 'crackH', 'crackC', 'crackB']) this[k] = null;
    this.tex1Data = null; this.tex2Data = null;
  }

  dispose() {
    this.gl.deleteTexture(this.tex1);
    this.gl.deleteTexture(this.tex2);
  }
}
