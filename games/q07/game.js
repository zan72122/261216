'use strict';
// q07 ビニール傘の雨遊び
// 透明なビニール傘を内側から見上げた画面。文字は一切使わない。
// 操作：ドラッグで傘を傾ける／タップで裏から弾く。失敗なし。放置しても天気がめぐる。
(() => {
  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const approach = (c, t, rate, dt) => c + (t - c) * (1 - Math.exp(-rate * dt));
  const mk = (w, h) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  };
  // 見た目を毎回同じにするための乱数（枝・雲の形）
  let seedS = 1;
  const srand = (s) => { seedS = (s >>> 0) || 1; };
  const rnd = () => {
    seedS ^= seedS << 13; seedS >>>= 0;
    seedS ^= seedS >>> 17;
    seedS ^= seedS << 5; seedS >>>= 0;
    return seedS / 4294967296;
  };
  const rr = (a, b) => a + rnd() * (b - a);

  const cv = document.getElementById('c');
  const mainCtx = cv.getContext('2d');
  let ctx = mainCtx;
  // 空（やわらかい物）は低解像度のキャッシュに描いて拡大する
  const SKYQ = 0.5;
  let skyCv = null, skyCtx = null, vigCv = null;

  // ---------------------------------------------------------------- 定数
  const RIBS = 8, SEG = TAU / RIBS, SAG = 0.045;
  const RIM_N = 1440;
  const rimTab = new Float32Array(RIM_N);
  const MAX_DROPS = 900;
  const RMAX = 34;     // 水滴の最大半径
  const RC = 13;       // これ(半径×傾き)を超えると滑り出す
  const ACC = 1000;    // 滑るときの加速
  const S1 = 1.9;      // 傾きの効き
  const LQ = 1.25;     // 濡れ跡レイヤーの解像度
  const CELL = 40;
  const PET = 15;      // 花びらの大きさ

  (function buildRim() {
    for (let k = 0; k < RIM_N; k++) {
      const phi = (k / RIM_N) * TAU;
      const a = phi % SEG;
      const t = a / SEG;
      const chord = Math.cos(SEG / 2) / Math.cos(a - SEG / 2);
      rimTab[k] = chord * (1 - SAG * Math.sin(Math.PI * t));
    }
  })();

  // ---------------------------------------------------------------- 画面配置
  let W = 0, H = 0, DPR = 1, R = 400, RL = 440, CX = 0, CY = 0;
  let SUNX = 0, SUNY = 0, HANDX = 0, HANDY = 0;
  let OX = 0, OY = 0, AX = 0, AY = 0, VPX = 0, VPY = 0;
  let T = 0;
  let paused = false;

  function rimAt(x, y) {
    let p = Math.atan2(y, x);
    if (p < 0) p += TAU;
    let k = ((p / TAU) * RIM_N) | 0;
    if (k >= RIM_N) k = RIM_N - 1;
    return rimTab[k] * R;
  }

  // 濡れ跡（すぐ乾く）と乾き跡（長く残る）のレイヤー：傘のローカル座標
  let wetCv = null, wetCtx = null, stainCv = null, stainCtx = null;
  function makeLayers() {
    const px = Math.ceil(2 * RL * LQ);
    if (wetCv && wetCv.width === px) return;
    const nw = mk(px, px), ns = mk(px, px);
    const nwc = nw.getContext('2d'), nsc = ns.getContext('2d');
    if (wetCv) {
      nwc.drawImage(wetCv, 0, 0, px, px);
      nsc.drawImage(stainCv, 0, 0, px, px);
    }
    wetCv = nw; wetCtx = nwc; stainCv = ns; stainCtx = nsc;
    wetCtx.lineCap = 'round'; stainCtx.lineCap = 'round';
  }

  // 空間グリッド（合体判定）
  let gridW = 1, gridH = 1, gridHead = new Int32Array(1), gridNext = new Int32Array(2048);
  function setupGrid() {
    gridW = Math.ceil((2 * RL) / CELL) + 1;
    gridH = gridW;
    gridHead = new Int32Array(gridW * gridH);
  }

  function layout() {
    const oldR = R;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    if (W >= H) R = Math.min(W * 0.46, H * 0.7);
    else R = Math.min(W * 0.62, H * 0.42);
    RL = R * 1.1;
    CX = W * 0.5; CY = H * 0.48;
    SUNX = W * 0.74; SUNY = H * 0.2;
    HANDX = W * 0.6; HANDY = H + 70;
    if (oldR > 0 && drops.length && Math.abs(oldR - R) > 1) {
      const k = R / oldR;
      for (const d of drops) { d.x *= k; d.y *= k; d.lx = d.x; d.ly = d.y; }
      for (const p of petals) { p.x *= k; p.y *= k; }
    }
    makeLayers();
    setupGrid();
    buildBranches();
    skyCv = mk(W * SKYQ, H * SKYQ); skyCtx = skyCv.getContext('2d');
    vigCv = makeVignette();
    OX = CX; OY = CY; VPX = CX; VPY = CY;
  }

  // ---------------------------------------------------------------- スプライト
  const SPR = {};
  function makeDropSprite() {
    const S = 128, c = mk(S, S), g = c.getContext('2d');
    const cx = S / 2, rd = S / 2 / 1.18;
    const gr = g.createRadialGradient(cx - rd * 0.18, cx - rd * 0.22, rd * 0.05, cx, cx, rd);
    gr.addColorStop(0, 'rgba(255,255,255,0.20)');
    gr.addColorStop(0.55, 'rgba(225,236,248,0.10)');
    gr.addColorStop(0.82, 'rgba(80,100,128,0.26)');
    gr.addColorStop(1, 'rgba(36,52,74,0.62)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(cx, cx, rd, 0, TAU); g.fill();
    // 下側に明るい屈折の三日月
    g.save();
    g.beginPath(); g.arc(cx, cx, rd, 0, TAU); g.clip();
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = rd * 0.2; g.lineCap = 'round';
    g.beginPath(); g.arc(cx + rd * 0.1, cx + rd * 0.1, rd * 0.68, 0.15 * Math.PI, 0.7 * Math.PI); g.stroke();
    g.restore();
    // ふち
    g.strokeStyle = 'rgba(30,44,64,0.35)'; g.lineWidth = 2;
    g.beginPath(); g.arc(cx, cx, rd - 1, 0, TAU); g.stroke();
    // ハイライト
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.beginPath(); g.ellipse(cx - rd * 0.36, cx - rd * 0.4, rd * 0.22, rd * 0.13, -0.7, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.6)';
    g.beginPath(); g.arc(cx + rd * 0.36, cx + rd * 0.38, rd * 0.07, 0, TAU); g.fill();
    return c;
  }
  function makeDropSmall() {
    const S = 32, c = mk(S, S), g = c.getContext('2d');
    const cx = S / 2, rd = S / 2 / 1.18;
    const gr = g.createRadialGradient(cx - rd * 0.3, cx - rd * 0.3, 0, cx, cx, rd);
    gr.addColorStop(0, 'rgba(255,255,255,0.85)');
    gr.addColorStop(0.35, 'rgba(240,246,252,0.35)');
    gr.addColorStop(0.75, 'rgba(90,110,135,0.3)');
    gr.addColorStop(1, 'rgba(40,56,78,0.5)');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cx, rd, 0, TAU); g.fill();
    return c;
  }
  // 水滴の中にできる小さな虹（三日月）
  function makeRainbowArc() {
    const S = 128, c = mk(S, S), g = c.getContext('2d'), cx = S / 2;
    const unit = S / 2.5; // 水滴の半径
    const cols = ['#ff4646', '#ff9a2e', '#ffe23d', '#46dc6e', '#36b8ff', '#5a5cff', '#c050ff'];
    g.lineCap = 'butt';
    for (let k = 0; k < cols.length; k++) {
      const rad = unit * (0.95 - k * 0.07);
      g.strokeStyle = cols[k];
      g.lineWidth = unit * 0.078;
      for (let s = -12; s < 12; s++) {
        const a0 = (s / 12) * 1.25, a1 = ((s + 1.15) / 12) * 1.25;
        const w = Math.cos(((s + 0.5) / 12) * (Math.PI / 2));
        g.globalAlpha = Math.max(0, w) * 0.95;
        g.beginPath(); g.arc(cx, cx, rad, a0, a1); g.stroke();
      }
    }
    g.globalAlpha = 1;
    return c;
  }
  function makeStar(hue) {
    const S = 64, c = mk(S, S), g = c.getContext('2d'), cx = S / 2;
    const col = hue < 0 ? '255,255,255' : hslRgb(hue, 1, 0.72).join(',');
    let gr = g.createRadialGradient(cx, cx, 0, cx, cx, cx * 0.55);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, `rgba(${col},0.8)`);
    gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    const spike = (ang, len, wd) => {
      g.save(); g.translate(cx, cx); g.rotate(ang);
      const lg = g.createLinearGradient(-len, 0, len, 0);
      lg.addColorStop(0, `rgba(${col},0)`);
      lg.addColorStop(0.5, 'rgba(255,255,255,1)');
      lg.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = lg;
      g.beginPath(); g.moveTo(-len, 0); g.lineTo(0, -wd); g.lineTo(len, 0); g.lineTo(0, wd); g.closePath(); g.fill();
      g.restore();
    };
    spike(0, cx * 0.98, 2.4); spike(Math.PI / 2, cx * 0.98, 2.4);
    spike(Math.PI / 4, cx * 0.5, 1.6); spike(-Math.PI / 4, cx * 0.5, 1.6);
    return c;
  }
  function hslRgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = (t) => {
      if (t < 0) t += 1; if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return [Math.round(f(h + 1 / 3) * 255), Math.round(f(h) * 255), Math.round(f(h - 1 / 3) * 255)];
  }
  function makeGlow(col, a) {
    const S = 64, c = mk(S, S), g = c.getContext('2d'), cx = S / 2;
    const gr = g.createRadialGradient(cx, cx, 0, cx, cx, cx);
    gr.addColorStop(0, `rgba(${col},${a})`);
    gr.addColorStop(0.4, `rgba(${col},${a * 0.45})`);
    gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    return c;
  }
  function makeVignette() {
    const w = 320, h = Math.max(2, Math.round((320 * H) / Math.max(1, W)));
    const c = mk(w, h), g = c.getContext('2d');
    const k = w / W;
    const v = g.createRadialGradient(CX * k, CY * k, Math.min(W, H) * 0.45 * k, CX * k, CY * k, Math.hypot(W, H) * 0.62 * k);
    v.addColorStop(0, 'rgba(20,30,52,0)');
    v.addColorStop(1, 'rgba(20,30,52,1)');
    g.fillStyle = v; g.fillRect(0, 0, w, h);
    return c;
  }
  function makePetal(c1, c2, edge) {
    const S = 64, c = mk(S, S), g = c.getContext('2d');
    g.translate(32, 33);
    g.beginPath();
    g.moveTo(0, 27);
    g.bezierCurveTo(-21, 12, -18, -18, -6, -26);
    g.lineTo(0, -19);
    g.lineTo(6, -26);
    g.bezierCurveTo(18, -18, 21, 12, 0, 27);
    g.closePath();
    const lg = g.createLinearGradient(0, 27, 0, -26);
    lg.addColorStop(0, c2); lg.addColorStop(0.55, c1); lg.addColorStop(1, c1);
    g.fillStyle = lg; g.fill();
    g.strokeStyle = edge; g.lineWidth = 1.5; g.stroke();
    g.strokeStyle = 'rgba(230,140,170,0.35)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, 22); g.quadraticCurveTo(-2, 0, 0, -16); g.stroke();
    return c;
  }
  function makeRays() {
    const S = 512, c = mk(S, S), g = c.getContext('2d'), cx = S / 2;
    srand(77);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + rr(-0.08, 0.08);
      const hw = rr(0.025, 0.07);
      const gr = g.createRadialGradient(cx, cx, 0, cx, cx, cx);
      gr.addColorStop(0, 'rgba(255,250,225,0.7)');
      gr.addColorStop(0.5, 'rgba(255,248,220,0.22)');
      gr.addColorStop(1, 'rgba(255,248,220,0)');
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(cx, cx); g.arc(cx, cx, cx, a - hw, a + hw); g.closePath(); g.fill();
    }
    return c;
  }
  function makeCloud(seed, col, shade) {
    const w = 320, h = 200, c = mk(w, h), g = c.getContext('2d');
    srand(seed);
    for (let i = 0; i < 16; i++) {
      const x = rr(70, 250), y = rr(80, 135) - Math.sin(((x - 70) / 180) * Math.PI) * rr(10, 40);
      const rad = rr(36, 70);
      const gr = g.createRadialGradient(x, y - rad * 0.2, 0, x, y, rad);
      gr.addColorStop(0, `rgba(${col},0.95)`);
      gr.addColorStop(0.6, `rgba(${col},0.6)`);
      gr.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
    }
    if (shade) {
      g.globalCompositeOperation = 'source-atop';
      const lg = g.createLinearGradient(0, 40, 0, 190);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(1, `rgba(${shade},0.5)`);
      g.fillStyle = lg; g.fillRect(0, 0, w, h);
    }
    return c;
  }
  function buildSprites() {
    SPR.drop = makeDropSprite();
    SPR.dropSmall = makeDropSmall();
    SPR.ring = makeRainbowArc();
    SPR.stars = [0, 32, 55, 130, 195, 245, 295].map(makeStar);
    SPR.starW = makeStar(-1);
    SPR.glow = makeGlow('255,255,255', 0.9);
    SPR.warm = makeGlow('255,246,214', 0.9);
    SPR.steam = makeGlow('255,255,255', 0.5);
    SPR.petals = [
      makePetal('#ffdbe7', '#f394b4', 'rgba(214,104,142,0.6)'),
      makePetal('#ffe9f0', '#f7aec6', 'rgba(218,122,156,0.55)'),
      makePetal('#ffc9da', '#e8789f', 'rgba(198,88,130,0.6)'),
    ];
    SPR.rays = makeRays();
    SPR.cloudG = [11, 23, 37].map((s) => makeCloud(s, '176,187,201', '120,134,152'));
    SPR.cloudW = [11, 23, 37].map((s) => makeCloud(s, '255,255,255', '214,228,242'));
  }

  // ---------------------------------------------------------------- 桜の枝
  const branches = [];
  function genBranch(seed, len, ang) {
    srand(seed);
    const segs = [], flowers = [], clusters = [], buds = [];
    const cluster = (x, y, big) => {
      clusters.push([x, y]);
      const k = (big ? 5 : 3) + ((rnd() * 4) | 0);
      for (let j = 0; j < k; j++) {
        const a = rnd() * TAU, d = rr(0, big ? 26 : 18);
        flowers.push([x + Math.cos(a) * d, y + Math.sin(a) * d, rr(10, 15) * (len / 520), rnd() * TAU, (rnd() * 3) | 0]);
      }
      if (rnd() < 0.6) buds.push([x + rr(-22, 22), y + rr(-22, 22), rnd() * TAU]);
    };
    const limb = (x, y, a, L, w, depth) => {
      const n = 7;
      let px = x, py = y;
      for (let i = 0; i < n; i++) {
        a += rr(-0.24, 0.24);
        const nx = px + (Math.cos(a) * L) / n, ny = py + (Math.sin(a) * L) / n;
        const ww = w * (1 - (i / n) * 0.55);
        segs.push([px, py, nx, ny, ww]);
        if (depth < 3 && i >= 1 && i < n - 1 && rnd() < 0.45) {
          limb(nx, ny, a + (rnd() < 0.5 ? -1 : 1) * rr(0.45, 1.0), L * rr(0.36, 0.56), ww * 0.62, depth + 1);
        }
        if (depth >= 1 && i >= 2 && rnd() < 0.4) cluster(nx, ny, false);
        px = nx; py = ny;
      }
      cluster(px, py, true);
    };
    limb(0, 0, ang, len, len * 0.045, 0);
    // 描画範囲
    let x0 = 0, y0 = 0, x1 = 0, y1 = 0;
    const ext = (x, y, m) => { x0 = Math.min(x0, x - m); y0 = Math.min(y0, y - m); x1 = Math.max(x1, x + m); y1 = Math.max(y1, y + m); };
    segs.forEach((s) => { ext(s[0], s[1], s[4]); ext(s[2], s[3], s[4]); });
    flowers.forEach((f) => ext(f[0], f[1], f[2] * 1.4));
    const sc = Math.min(DPR, 1.5);
    const c = mk((x1 - x0) * sc, (y1 - y0) * sc), g = c.getContext('2d');
    g.scale(sc, sc); g.translate(-x0, -y0);
    g.lineCap = 'round';
    segs.forEach((s) => {
      g.strokeStyle = '#4c3933'; g.lineWidth = s[4];
      g.beginPath(); g.moveTo(s[0], s[1]); g.lineTo(s[2], s[3]); g.stroke();
    });
    segs.forEach((s) => {
      g.strokeStyle = 'rgba(140,110,98,0.55)'; g.lineWidth = s[4] * 0.3;
      g.beginPath(); g.moveTo(s[0] - s[4] * 0.2, s[1] - s[4] * 0.2); g.lineTo(s[2] - s[4] * 0.2, s[3] - s[4] * 0.2); g.stroke();
    });
    buds.forEach((b) => {
      g.save(); g.translate(b[0], b[1]); g.rotate(b[2]);
      g.fillStyle = '#e46f93'; g.beginPath(); g.ellipse(0, 0, 4, 6.5, 0, 0, TAU); g.fill();
      g.restore();
    });
    const pcol = [['#ffe3ec', '#f7b6c9'], ['#fff3f7', '#fbcadb'], ['#ffd2df', '#f3a0bb']];
    flowers.forEach((f) => {
      const [x, y, r, rot, ci] = f;
      const [ca, cb] = pcol[ci];
      for (let k = 0; k < 5; k++) {
        const a = rot + (k * TAU) / 5;
        g.save(); g.translate(x + Math.cos(a) * r * 0.52, y + Math.sin(a) * r * 0.52); g.rotate(a);
        const lg = g.createLinearGradient(-r * 0.5, 0, r * 0.55, 0);
        lg.addColorStop(0, cb); lg.addColorStop(1, ca);
        g.fillStyle = lg;
        g.beginPath(); g.ellipse(0, 0, r * 0.56, r * 0.42, 0, 0, TAU); g.fill();
        // 花びら先の切れ込み
        g.fillStyle = 'rgba(255,255,255,0.0)';
        g.restore();
      }
      g.fillStyle = '#e8789c'; g.beginPath(); g.arc(x, y, r * 0.2, 0, TAU); g.fill();
      g.fillStyle = '#fff6b0';
      for (let k = 0; k < 6; k++) { const a = rot + (k * TAU) / 6; g.beginPath(); g.arc(x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.3, r * 0.055 + 0.6, 0, TAU); g.fill(); }
    });
    return { cv: c, ox: -x0, oy: -y0, w: x1 - x0, h: y1 - y0, clusters };
  }
  function buildBranches() {
    branches.length = 0;
    const L = Math.max(W, H);
    const a = genBranch(4242, L * 0.44, 0.16);
    branches.push(Object.assign(a, { rx: -24, ry: H * 0.14, sway: 0, sv: 0, ph: 0.3 }));
    const b = genBranch(9091, L * 0.4, Math.PI + 0.28);
    branches.push(Object.assign(b, { rx: W + 24, ry: H * 0.82, sway: 0, sv: 0, ph: 2.1 }));
  }
  function branchAngle(b) { return b.sway + Math.sin(T * 0.7 + b.ph) * 0.012 + wx.wind * 0.025; }
  function clusterScreen(b, c) {
    const a = branchAngle(b), cs = Math.cos(a), sn = Math.sin(a);
    return [b.rx + c[0] * cs - c[1] * sn, b.ry + c[0] * sn + c[1] * cs];
  }

  // ---------------------------------------------------------------- 天気
  const PHASES = {
    drizzle: { rain: 14, sun: 0, cover: 1, next: 'downpour' },
    downpour: { rain: 60, sun: 0, cover: 1, next: 'clearing' },
    clearing: { rain: 0, sun: 1, cover: 0, next: 'sunny' },
    sunny: { rain: 0, sun: 1, cover: 0, next: 'shower' },
    shower: { rain: 20, sun: 0.85, cover: 0.18, next: 'clouding' },
    clouding: { rain: 9, sun: 0, cover: 1, next: 'drizzle' },
  };
  const wx = {
    phase: 'drizzle', t: 0, dur: 6, cycle: 0, rainNow: 12, rainMul: 1,
    sun: 0, cover: 1, rainbow: 0, wind: 0, windTarget: 0.1, windTimer: 3,
    gustTimer: 3, dripTimer: 9, petalAcc: 0.5, flash: 0, rainAcc: 0, sunTime: 0,
  };
  function phaseDur(name) {
    const first = wx.cycle === 0;
    switch (name) {
      case 'drizzle': return first ? 6 : rand(5, 8);
      case 'downpour': return first ? 15 : rand(18, 26);
      case 'clearing': return 3.5;
      case 'sunny': return first ? 26 : rand(22, 28);
      case 'shower': return rand(6, 9);
      case 'clouding': return 4.5;
      default: return 10;
    }
  }
  function setPhase(name) {
    if (name === 'drizzle' && wx.phase !== 'drizzle') { wx.cycle++; wx.rainMul = rand(0.85, 1.2); }
    wx.phase = name; wx.t = 0; wx.dur = phaseDur(name);
    if (name === 'clearing') sunburst();
    if (name === 'downpour') gust();
  }
  function updateWeather(dt) {
    wx.t += dt;
    if (wx.t >= wx.dur) setPhase(PHASES[wx.phase].next);
    const P = PHASES[wx.phase];
    const target = P.rain * wx.rainMul;
    wx.rainNow = approach(wx.rainNow, target, target > wx.rainNow ? 0.7 : 1.4, dt);
    wx.sun = approach(wx.sun, P.sun, wx.phase === 'clearing' ? 1.2 : 0.6, dt);
    wx.cover = approach(wx.cover, P.cover, wx.phase === 'clearing' ? 0.9 : 0.55, dt);
    const rbOn = (wx.phase === 'clearing' || wx.phase === 'sunny' || wx.phase === 'shower') && wx.sun > 0.4;
    wx.rainbow = approach(wx.rainbow, rbOn ? 1 : 0, rbOn ? 0.35 : 0.5, dt);
    wx.windTimer -= dt;
    if (wx.windTimer <= 0) {
      wx.windTarget = rand(-0.45, 0.45) * (P.rain > 0 ? 1 : 0.4);
      wx.windTimer = rand(4, 9);
    }
    wx.wind = approach(wx.wind, wx.windTarget, 0.9, dt);
    if (wx.phase === 'downpour') {
      wx.gustTimer -= dt;
      if (wx.gustTimer <= 0) { gust(); wx.gustTimer = rand(7, 11); }
    }
    if (P.rain > 0) {
      wx.dripTimer -= dt;
      if (wx.dripTimer <= 0) { branchDrip(null); wx.dripTimer = rand(4, 8); }
    }
    wx.petalAcc += dt * (P.rain > 0 ? 0.5 : 0.35);
    while (wx.petalAcc >= 1) { wx.petalAcc -= 1; spawnAmbientPetal(); }
    wx.flash = Math.max(0, wx.flash - dt * 0.8);
    if (wx.sun > 0.5 && wx.rainNow < 4) wx.sunTime += dt; else wx.sunTime = Math.max(0, wx.sunTime - dt * 3);
  }
  function gust() {
    wx.windTarget = (Math.random() < 0.5 ? -1 : 1) * rand(0.7, 1);
    wx.windTimer = rand(2.5, 4);
    for (let i = 0; i < 9; i++) spawnAmbientPetal(true);
    for (const b of branches) b.sv += wx.windTarget * 0.25;
  }
  function sunburst() {
    wx.flash = 1;
    Sound.chime();
    for (let i = 0; i < 40; i++) {
      const a = rand(0, TAU), d = Math.sqrt(Math.random()) * R * 0.95;
      addSpark(OX + Math.cos(a) * d, OY + Math.sin(a) * d, rand(14, 30), rand(0.6, 1.4), true);
    }
  }

  // ---------------------------------------------------------------- 傾き・ゆれ
  const tilt = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, shake: 0 };
  const wob = { x: 0, y: 0, vx: 0, vy: 0 };
  let dragId = null;
  function updateTilt(dt) {
    if (dragId === null) {
      tilt.tx = wx.wind * 0.3 + Math.sin(T * 0.37) * 0.06;
      tilt.ty = Math.sin(T * 0.29 + 1.0) * 0.06;
    }
    const K = 55, D = 8.5;
    tilt.vx += ((tilt.tx - tilt.x) * K - tilt.vx * D) * dt;
    tilt.vy += ((tilt.ty - tilt.y) * K - tilt.vy * D) * dt;
    tilt.x += tilt.vx * dt; tilt.y += tilt.vy * dt;
    const sp = Math.hypot(tilt.vx, tilt.vy);
    tilt.shake = Math.max(tilt.shake - dt * 1.6, clamp((sp - 0.6) * 0.35, 0, 1));
    const K2 = 320, D2 = 10;
    wob.vx += (-wob.x * K2 - wob.vx * D2) * dt;
    wob.vy += (-wob.y * K2 - wob.vy * D2) * dt;
    wob.x += wob.vx * dt; wob.y += wob.vy * dt;
    for (const b of branches) {
      b.sv += (-b.sway * 30 - b.sv * 3.5) * dt;
      b.sway += b.sv * dt;
    }
    OX = CX + tilt.x * R * 0.1 + wob.x;
    OY = CY + tilt.y * R * 0.1 + wob.y;
    AX = tilt.x * R * 0.17 + wob.x * 0.6;
    AY = tilt.y * R * 0.17 + wob.y * 0.6;
    VPX = CX - wx.wind * W * 0.16;
    VPY = CY - H * 0.04;
  }

  // ---------------------------------------------------------------- 水滴
  const drops = [];
  function addDrop(x, y, r, o) {
    if (drops.length >= MAX_DROPS) return null;
    const d = {
      x, y, r, vx: 0, vy: 0, pinR: r, pinned: true, unpin: 0, hop: 0, hopDur: 0.3, land: 0,
      petal: null, seed: Math.random() * 1000, lx: x, ly: y, trail: 0, dead: false, evap: rand(0.8, 1.25),
    };
    if (o) Object.assign(d, o);
    drops.push(d);
    return d;
  }
  function merge(a, b) {
    let big = a, sm = b;
    if (b.r > a.r) { big = b; sm = a; }
    const A = big.r * big.r, B = sm.r * sm.r, S = A + B;
    big.x = (big.x * A + sm.x * B) / S;
    big.y = (big.y * A + sm.y * B) / S;
    big.vx = (big.vx * A + sm.vx * B) / S;
    big.vy = (big.vy * A + sm.vy * B) / S;
    big.r = Math.min(Math.sqrt(S) * (sm.r > 1.5 ? 1.03 : 1), RMAX);
    big.pinR = Math.max(big.pinR, big.r);
    if (sm.r > 1.2) big.land = Math.max(big.land, 0.16);
    if (sm.unpin > big.unpin) big.unpin = sm.unpin;
    if (sm.petal) {
      if (!big.petal) { big.petal = sm.petal; sm.petal.drop = big; } else sm.petal.drop = null;
      sm.petal = null;
    }
    sm.dead = true;
    return big;
  }
  function buildGrid() {
    gridHead.fill(-1);
    if (gridNext.length < drops.length) gridNext = new Int32Array(drops.length * 2);
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      gridNext[i] = -1;
      if (d.dead || d.hop > 0) continue;
      const gx = clamp(((d.x + RL) / CELL) | 0, 0, gridW - 1);
      const gy = clamp(((d.y + RL) / CELL) | 0, 0, gridH - 1);
      const idx = gy * gridW + gx;
      gridNext[i] = gridHead[idx];
      gridHead[idx] = i;
    }
  }
  function mergePass() {
    buildGrid();
    for (let i = 0; i < drops.length; i++) {
      let d = drops[i];
      if (d.dead || d.hop > 0) continue;
      const gx = clamp(((d.x + RL) / CELL) | 0, 0, gridW - 1);
      const gy = clamp(((d.y + RL) / CELL) | 0, 0, gridH - 1);
      let gone = false;
      for (let oy = -1; oy <= 1 && !gone; oy++) {
        const y = gy + oy;
        if (y < 0 || y >= gridH) continue;
        for (let ox = -1; ox <= 1 && !gone; ox++) {
          const x = gx + ox;
          if (x < 0 || x >= gridW) continue;
          let j = gridHead[y * gridW + x];
          while (j !== -1) {
            if (j !== i) {
              const e = drops[j];
              if (!e.dead && e.hop === 0) {
                const dx = e.x - d.x, dy = e.y - d.y, rad = (d.r + e.r) * (d.land > 0.05 || e.land > 0.05 ? 1.35 : 0.8);
                if (dx * dx + dy * dy < rad * rad) {
                  const s = merge(d, e);
                  if (s !== d) { gone = true; break; }
                }
              }
            }
            j = gridNext[j];
          }
        }
      }
    }
  }

  function wetStroke(x0, y0, x1, y1, r) {
    const q = LQ, o = RL;
    wetCtx.strokeStyle = 'rgba(232,242,255,0.2)';
    wetCtx.lineWidth = r * 1.5 * q;
    wetCtx.beginPath(); wetCtx.moveTo((x0 + o) * q, (y0 + o) * q); wetCtx.lineTo((x1 + o) * q, (y1 + o) * q); wetCtx.stroke();
    // 流れた所は乾き跡を洗い流す
    stainCtx.globalCompositeOperation = 'destination-out';
    stainCtx.strokeStyle = 'rgba(0,0,0,0.2)';
    stainCtx.lineWidth = r * 1.7 * q;
    stainCtx.beginPath(); stainCtx.moveTo((x0 + o) * q, (y0 + o) * q); stainCtx.lineTo((x1 + o) * q, (y1 + o) * q); stainCtx.stroke();
    stainCtx.globalCompositeOperation = 'source-over';
  }
  function wetSpeck(x, y, r) {
    const q = LQ, o = RL;
    wetCtx.fillStyle = 'rgba(236,245,255,0.08)';
    wetCtx.beginPath(); wetCtx.arc((x + o) * q, (y + o) * q, r * q, 0, TAU); wetCtx.fill();
  }
  // 乾き跡（水滴のふちの輪っか）
  function stampRing(x, y, rad) {
    const q = LQ, cx = (x + RL) * q, cy = (y + RL) * q, g = stainCtx;
    if (rad < 3) {
      g.fillStyle = 'rgba(255,255,255,0.4)';
      g.beginPath(); g.arc(cx, cy, Math.max(1.1, rad * 0.8) * q, 0, TAU); g.fill();
      return;
    }
    const n = 20, r0 = rad * 0.97 * q, ph = Math.random() * TAU;
    const path = (k) => {
      g.beginPath();
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * TAU;
        const w = k * (1 + 0.05 * Math.sin(a * 3 + ph) + 0.03 * Math.sin(a * 5 + ph * 2));
        const px = cx + Math.cos(a) * r0 * w, py = cy + Math.sin(a) * r0 * w;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath();
    };
    path(1.0);
    g.fillStyle = 'rgba(255,255,255,0.1)'; g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = Math.max(1.5, rad * 0.13) * q; g.stroke();
    path(1.08);
    g.strokeStyle = 'rgba(80,96,120,0.28)'; g.lineWidth = 1.1 * q; g.stroke();
    if (rad > 10) {
      path(0.6);
      g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1 * q; g.stroke();
    }
  }

  function exitRim(d) {
    d.dead = true;
    const sx = OX + d.x, sy = OY + d.y;
    if (d.r > 1.6) addDrip(sx, sy, d.r);
    if (d.petal) {
      const p = d.petal;
      p.gone = true; d.petal = null;
      parts.push({ type: 'petalOff', x: OX + p.x, y: OY + p.y, t: 0, life: 0.8, rot: p.rot, tint: p.tint, size: p.size, ...outward(OX + p.x, OY + p.y) });
    }
    if (sx > -20 && sx < W + 20 && sy > -20 && sy < H + 20 && d.r > 2.5) Sound.drip((sx / W) * 2 - 1);
  }
  function outward(sx, sy) {
    const dx = sx - VPX, dy = sy - VPY, l = Math.hypot(dx, dy) || 1;
    return { dx: dx / l, dy: dy / l };
  }
  function evaporate(d) {
    d.dead = true;
    stampRing(d.x, d.y, d.pinR);
    if (d.petal) { d.petal.drop = null; d.petal = null; }
    if (d.pinR > 4) {
      const sx = OX + d.x, sy = OY + d.y;
      addSpark(sx, sy, d.pinR * 2.4 + 6, rand(0.4, 0.8), false);
      if (Math.random() < 0.45) parts.push({ type: 'steam', x: sx, y: sy, t: 0, life: rand(1.2, 2), size: d.pinR * 3 + 10 });
      if (d.pinR > 6) Sound.ping((sx / W) * 2 - 1);
      if (d.pinR > 10) Sound.evapRing();
    }
  }

  function updateDrops(dt) {
    const S = wx.sun;
    const raining = wx.rainNow > 4;
    const crit = RC * (1 - 0.62 * tilt.shake);
    const tX = tilt.x * S1 + wx.wind * 0.3, tY = tilt.y * S1;
    const n = drops.length;
    for (let i = 0; i < n; i++) {
      const d = drops[i];
      if (d.dead) continue;
      if (d.land > 0) d.land = Math.max(0, d.land - dt);
      if (d.hop > 0) {
        d.hop += dt / d.hopDur;
        d.x += d.vx * dt; d.y += d.vy * dt;
        if (d.hop >= 1) {
          d.hop = 0; d.vx *= 0.15; d.vy *= 0.15; d.land = 0.22; d.pinR = d.r; d.lx = d.x; d.ly = d.y;
          d.pinned = d.r < RC * 0.75;
          if (d.pinned) { d.vx = 0; d.vy = 0; }
          wetSpeck(d.x, d.y, d.r * 1.3);
          if (d.r > 2.2) rings.push({ x: d.x, y: d.y, t: 0, r: d.r * 2.2 });
          if (Math.hypot(d.x, d.y) > rimAt(d.x, d.y) - d.r * 0.3) exitRim(d);
        }
        continue;
      }
      if (d.unpin > 0) d.unpin -= dt;
      // 日なたで蒸発
      if (S > 0.02) {
        d.r -= S * (0.12 + 0.03 * d.r) * (1 + wx.sunTime / 6.5) * d.evap * dt * (raining ? 0.3 : 1);
        if (d.r < 0.7) { evaporate(d); continue; }
      }
      // 傘の斜面に沿った重力
      let rx = d.x - AX, ry = d.y - AY;
      const dist = Math.hypot(rx, ry) || 1;
      rx /= dist; ry /= dist;
      const slope = 0.35 + 0.85 * Math.min(1, dist / R);
      const gx = rx * slope + tX, gy = ry * slope + tY;
      const gm = Math.hypot(gx, gy) + 1e-6;
      const drive = d.r * gm;
      if (d.pinned) {
        const c = d.unpin > 0 ? crit * 0.35 : crit;
        if (drive > c) { d.pinned = false; d.lx = d.x; d.ly = d.y; }
        else continue;
      }
      // すべる
      const drag = 2.4 + 22 / d.r;
      let sp = Math.hypot(d.vx, d.vy);
      let mx = 0, my = 0;
      if (sp > 5) {
        const nz = Math.sin(T * 2.3 + d.seed) + Math.sin(T * 3.7 + d.seed * 1.7) * 0.6;
        mx = (-d.vy / sp) * nz * 50; my = (d.vx / sp) * nz * 50;
      }
      d.vx = (d.vx + (gx * ACC * 0.42 + mx) * dt) / (1 + drag * dt);
      d.vy = (d.vy + (gy * ACC * 0.42 + my) * dt) / (1 + drag * dt);
      d.x += d.vx * dt; d.y += d.vy * dt;
      sp = Math.hypot(d.vx, d.vy);
      if (d.unpin <= 0 && drive < crit * 0.8 && sp < 18) {
        d.pinned = true; d.vx = 0; d.vy = 0; d.pinR = d.r;
        continue;
      }
      // 濡れた筋
      const ddx = d.x - d.lx, ddy = d.y - d.ly;
      if (ddx * ddx + ddy * ddy > 9) {
        wetStroke(d.lx, d.ly, d.x, d.y, d.r);
        d.lx = d.x; d.ly = d.y;
      }
      d.trail += sp * dt;
      if (d.trail > 20) {
        d.trail = 0;
        if (d.r > 6 && Math.random() < 0.6) {
          const r0 = rand(1.2, 2.8);
          if (r0 * r0 < d.r * d.r * 0.25) {
            d.r = Math.sqrt(d.r * d.r - r0 * r0);
            const ux = d.vx / (sp || 1), uy = d.vy / (sp || 1);
            const off = rand(-0.45, 0.45) * d.r;
            addDrop(d.x - ux * d.r * 1.25 - uy * off, d.y - uy * d.r * 1.25 + ux * off, r0);
          }
        }
      }
      // 花びらを拾う
      if (!d.petal && d.r > 8) {
        for (let k = 0; k < petals.length; k++) {
          const p = petals[k];
          if (p.drop || p.gone || p.out) continue;
          const px = p.x - d.x, py = p.y - d.y, rad = d.r * 1.1 + 3;
          if (px * px + py * py < rad * rad) { d.petal = p; p.drop = d; p.ox = px * 0.6; p.oy = py * 0.6; break; }
        }
      }
      // ふちから落ちる
      const rim = rimAt(d.x, d.y), dc = Math.hypot(d.x, d.y);
      if (dc > rim - d.r * 0.4) {
        if (d.r < 3.6) {
          const k = (rim - d.r * 0.4) / dc;
          d.x *= k; d.y *= k; d.pinned = true; d.vx = 0; d.vy = 0; d.pinR = d.r;
        } else exitRim(d);
      }
    }
    mergePass();
    let j = 0;
    for (let i = 0; i < drops.length; i++) { const d = drops[i]; if (!d.dead) drops[j++] = d; }
    drops.length = j;
  }

  // ---------------------------------------------------------------- 雨
  const streaks = [];
  const rings = [];
  const ripples = [];
  function spawnStreak() {
    // 大きい水滴ほど雨を受けやすい（3つ選んで一番大きいもの）
    if (drops.length > 40 && Math.random() < 0.42) {
      let best = null;
      for (let k = 0; k < 3; k++) {
        const d = drops[(Math.random() * drops.length) | 0];
        if (!d.dead && d.hop === 0 && (!best || d.r > best.r)) best = d;
      }
      if (best) {
        streaks.push({ lx: best.x, ly: best.y, t: 0, dur: rand(0.26, 0.38), big: false, done: false, target: best });
        return;
      }
    }
    const sx = rand(-40, W + 40), sy = rand(-40, H + 40);
    streaks.push({ lx: sx - OX, ly: sy - OY, t: 0, dur: rand(0.26, 0.38), big: Math.random() < 0.08, done: false, target: null });
  }
  function rainImpact(lx, ly, big) {
    const r = rand(3.0, 5.8) * (big ? 1.5 : 1);
    if (drops.length >= MAX_DROPS - 5) {
      // いっぱいのときは近くの水滴を太らせる
      let best = null, bd = 1e9;
      for (const d of drops) {
        if (d.dead || d.hop > 0) continue;
        const dd = (d.x - lx) * (d.x - lx) + (d.y - ly) * (d.y - ly);
        if (dd < bd) { bd = dd; best = d; }
      }
      if (best) { best.r = Math.min(RMAX, Math.sqrt(best.r * best.r + r * r)); best.pinR = Math.max(best.pinR, best.r); best.land = 0.14; }
    } else addDrop(lx, ly, r, { land: 0.12 });
    if (rings.length < 70) rings.push({ x: lx, y: ly, t: 0, r: r * 2.6 });
    wetSpeck(lx, ly, r * 1.7);
    Sound.patter(clamp(r / 7, 0, 1), ((OX + lx) / W) * 2 - 1);
    if (wx.sun > 0.4 && Math.random() < 0.3) addSpark(OX + lx, OY + ly, rand(10, 18), 0.4, true);
  }
  function updateRain(dt) {
    wx.rainAcc += wx.rainNow * 1.3 * dt;
    while (wx.rainAcc >= 1) { wx.rainAcc -= 1; spawnStreak(); }
    for (let i = streaks.length - 1; i >= 0; i--) {
      const s = streaks[i];
      s.t += dt;
      let remove = false;
      if (s.t >= s.dur && !s.done) {
        s.done = true;
        const tg = s.target;
        if (tg && !tg.dead && tg.hop === 0) {
          const r = rand(2.6, 4.6);
          tg.r = Math.min(RMAX, Math.sqrt(tg.r * tg.r + r * r));
          tg.pinR = Math.max(tg.pinR, tg.r); tg.land = 0.16;
          if (rings.length < 70) rings.push({ x: tg.x, y: tg.y, t: 0, r: tg.r * 1.6 });
          Sound.patter(clamp(tg.r / 10, 0, 1), ((OX + tg.x) / W) * 2 - 1);
          remove = true;
        } else if (Math.hypot(s.lx, s.ly) < rimAt(s.lx, s.ly) * 0.985) { rainImpact(s.lx, s.ly, s.big); remove = true; }
      }
      if (s.t >= s.dur * 1.2) remove = true;
      if (remove) { streaks[i] = streaks[streaks.length - 1]; streaks.pop(); }
    }
  }

  // 枝からの大つぶ
  const falls = [];
  function pickClusterInside(k) {
    const all = [];
    for (const b of branches) for (const c of b.clusters) all.push([b, c]);
    for (let tries = 0; tries < 14; tries++) {
      const [b, c] = all[(Math.random() * all.length) | 0];
      const [sx, sy] = clusterScreen(b, c);
      const lx = VPX + (sx - VPX) * k - OX, ly = VPY + (sy - VPY) * k - OY;
      if (Math.hypot(lx, ly) < rimAt(lx, ly) * 0.9) return [sx, sy];
    }
    return null;
  }
  function branchDrip(src) {
    const k = rand(1.15, 1.4);
    const p = src || pickClusterInside(k);
    if (!p) return;
    falls.push({ x0: p[0] - VPX, y0: p[1] - VPY, k, t: 0, dur: 0.5, r: rand(14, 19) });
  }
  function bigImpact(lx, ly, r) {
    const d = addDrop(lx, ly, r, { land: 0.3, pinned: false, unpin: 0.4 });
    ripples.push({ x: lx, y: ly, t: 0, s: 0.7 });
    wetSpeck(lx, ly, r * 2);
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-0.3, 0.3);
      const nd = addDrop(lx + Math.cos(a) * r, ly + Math.sin(a) * r, rand(1.6, 3.6));
      if (nd) hopDrop(nd, a, rand(120, 240));
    }
    for (const e of drops) {
      if (e === d || e.dead || e.hop > 0) continue;
      const dx = e.x - lx, dy = e.y - ly;
      if (dx * dx + dy * dy < 120 * 120) e.unpin = Math.max(e.unpin, 0.35);
    }
    const sx = OX + lx;
    Sound.plop((sx / W) * 2 - 1);
    sprayAt(OX + lx, OY + ly, 10, 1.2);
  }
  function updateFalls(dt) {
    for (let i = falls.length - 1; i >= 0; i--) {
      const f = falls[i];
      f.t += dt;
      const u = f.t / f.dur;
      if (u >= 1) {
        const sx = VPX + f.x0 * f.k, sy = VPY + f.y0 * f.k;
        const lx = sx - OX, ly = sy - OY;
        if (Math.hypot(lx, ly) < rimAt(lx, ly) * 0.97) bigImpact(lx, ly, f.r);
        else addDrip(sx, sy, f.r * 0.8);
        falls.splice(i, 1);
      }
    }
  }

  // ---------------------------------------------------------------- 花びら
  const petalsFall = [];
  const petals = [];
  function spawnPetal(sx, sy, fast) {
    if (petalsFall.length > 40) return;
    petalsFall.push({
      x0: sx - VPX, y0: sy - VPY, k: rand(1.2, 1.75), t: 0, dur: rand(2.6, 4.2) * (fast ? 0.6 : 1),
      rot: rand(0, TAU), rs: rand(-2.5, 2.5), ph: rand(0, TAU), amp: rand(10, 26),
      tint: (Math.random() * 3) | 0, size: rand(0.85, 1.2), missed: false,
    });
  }
  function spawnAmbientPetal(fast) {
    if (Math.random() < 0.45 && branches.length) {
      const b = branches[(Math.random() * branches.length) | 0];
      const c = b.clusters[(Math.random() * b.clusters.length) | 0];
      const [sx, sy] = clusterScreen(b, c);
      spawnPetal(sx + rand(-15, 15), sy + rand(-15, 15), fast);
    } else {
      const a = rand(0, TAU), d = Math.sqrt(Math.random()) * R * 0.55;
      spawnPetal(VPX + Math.cos(a) * d, VPY + Math.sin(a) * d, fast);
    }
  }
  function petalFallPos(p) {
    const u = p.t / p.dur;
    const f = 1 + (p.k - 1) * u * u;
    const l = Math.hypot(p.x0, p.y0) || 1;
    const px = -p.y0 / l, py = p.x0 / l;
    const sw = Math.sin(p.ph + p.t * 2.4) * p.amp * Math.min(1, u * 2);
    return [VPX + p.x0 * f + px * sw, VPY + p.y0 * f + py * sw, u];
  }
  function updatePetals(dt) {
    for (let i = petalsFall.length - 1; i >= 0; i--) {
      const p = petalsFall[i];
      p.t += dt; p.rot += p.rs * dt; p.x0 += wx.wind * 30 * dt;
      const [sx, sy, u] = petalFallPos(p);
      if (u >= 1 && !p.missed) {
        const lx = sx - OX, ly = sy - OY;
        if (Math.hypot(lx, ly) < rimAt(lx, ly) * 0.95) {
          petals.push({ x: lx, y: ly, rot: p.rot, size: p.size, tint: p.tint, drop: null, ox: 0, oy: 0, fade: 1, age: 0, out: false, gone: false });
          wetSpeck(lx, ly, 6);
          petalsFall.splice(i, 1);
          continue;
        }
        p.missed = true;
      }
      if (u >= 1.7) petalsFall.splice(i, 1);
    }
    let attachedOut = 0;
    for (const p of petals) {
      p.age += dt;
      if (p.drop) {
        const d = p.drop;
        if (d.dead) p.drop = null;
        else {
          p.ox *= 1 - Math.min(1, dt * 0.8); p.oy *= 1 - Math.min(1, dt * 0.8);
          p.x = d.x + p.ox; p.y = d.y + p.oy;
          if (!d.pinned) p.rot += dt * clamp(Math.hypot(d.vx, d.vy) / 120, 0, 1.5) * (d.seed > 500 ? 1 : -1);
        }
      }
      if (p.out) p.fade -= dt * 0.5;
      if (p.fade <= 0) p.gone = true;
      if (p.drop) attachedOut++;
    }
    // 増えすぎたら古いものからそっと消す
    let live = 0;
    for (const p of petals) if (!p.out && !p.gone) live++;
    if (live > 70) {
      for (const p of petals) if (!p.out && !p.gone && !p.drop) { p.out = true; break; }
    }
    let j = 0;
    for (let i = 0; i < petals.length; i++) if (!petals[i].gone) petals[j++] = petals[i];
    petals.length = j;
  }

  // ---------------------------------------------------------------- 粒子
  const parts = [];
  function addSpark(x, y, size, life, colored) {
    if (parts.length > 400) return;
    parts.push({ type: 'spark', x, y, t: 0, life, size, hue: colored ? (Math.random() * 7) | 0 : -1 });
  }
  function addDrip(sx, sy, r) {
    if (parts.length > 400) return;
    const o = outward(sx, sy);
    parts.push({ type: 'drip', x: sx, y: sy, t: 0, life: 0.55, r: Math.max(2.5, r), sp: rand(60, 140), dx: o.dx, dy: o.dy });
  }
  function sprayAt(sx, sy, n, s) {
    for (let i = 0; i < n; i++) {
      if (parts.length > 400) return;
      const a = rand(0, TAU), v = rand(120, 360) * s;
      parts.push({ type: 'spray', x: sx, y: sy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: rand(0.25, 0.45), size: rand(1.5, 3.2) });
    }
  }
  function updateParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.t += dt;
      if (p.t >= p.life) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
      if (p.type === 'drip' || p.type === 'petalOff') {
        p.sp += 900 * dt;
        p.x += p.dx * p.sp * dt; p.y += p.dy * p.sp * dt;
        if (p.type === 'petalOff') p.rot += dt * 3;
      } else if (p.type === 'spray') {
        p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - dt * 3; p.vy *= 1 - dt * 3;
      } else if (p.type === 'steam') {
        p.x += (VPX - p.x) * dt * 0.25; p.y += (VPY - p.y) * dt * 0.25;
      }
    }
    for (let i = rings.length - 1; i >= 0; i--) { rings[i].t += dt; if (rings[i].t > 0.28) rings.splice(i, 1); }
    for (let i = ripples.length - 1; i >= 0; i--) { ripples[i].t += dt; if (ripples[i].t > 0.7) ripples.splice(i, 1); }
  }

  // ---------------------------------------------------------------- レイヤーの乾き
  let wetTimer = 0, stainTimer = 0;
  function fadeLayer(g, a) {
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = `rgba(0,0,0,${a})`;
    g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    g.globalCompositeOperation = 'source-over';
  }
  function updateLayers(dt) {
    wetTimer += dt;
    if (wetTimer >= 0.25) {
      wetTimer = 0;
      const S = wx.sun;
      if (S > 0.3) {
        // 濡れた筋が乾くと、うっすら筋の跡が残る
        stainCtx.globalAlpha = 0.03 * S;
        stainCtx.drawImage(wetCv, 0, 0);
        stainCtx.globalAlpha = 1;
      }
      fadeLayer(wetCtx, 0.022 + 0.07 * S * (wx.rainNow > 4 ? 0.4 : 1));
    }
    stainTimer += dt;
    if (stainTimer >= 2) {
      stainTimer = 0;
      fadeLayer(stainCtx, wx.rainNow > 30 ? 0.05 : 0.018);
    }
  }

  // ---------------------------------------------------------------- 入力
  const pointers = new Map();
  const DR = () => R * 0.55;
  function hopDrop(d, a, sp) {
    d.hop = 0.001; d.hopDur = rand(0.22, 0.42);
    d.vx = Math.cos(a) * sp; d.vy = Math.sin(a) * sp; d.pinned = false;
  }
  function splitDrop(d, f) {
    const n = Math.min(7, 3 + ((d.r / 4) | 0));
    const area = d.r * d.r;
    const ws = []; let sum = 0;
    for (let k = 0; k < n; k++) { const w = rand(0.6, 1.4); ws.push(w); sum += w; }
    d.dead = true;
    if (d.petal) { d.petal.drop = null; d.petal = null; }
    for (let k = 0; k < n; k++) {
      const rk = Math.sqrt((area * ws[k]) / sum);
      const a = (k / n) * TAU + rand(-0.3, 0.3);
      const nd = addDrop(d.x + Math.cos(a) * d.r * 0.4, d.y + Math.sin(a) * d.r * 0.4, rk);
      if (nd) hopDrop(nd, a, rand(110, 250) * (0.6 + f * 0.6));
    }
  }
  function nearestCluster(sx, sy, maxD) {
    let best = null, bd = maxD * maxD;
    for (const b of branches) {
      for (const c of b.clusters) {
        const [x, y] = clusterScreen(b, c);
        const dd = (x - sx) * (x - sx) + (y - sy) * (y - sy);
        if (dd < bd) { bd = dd; best = { b, x, y }; }
      }
    }
    return best;
  }
  function flick(sx, sy) {
    const lx = sx - OX, ly = sy - OY;
    const inside = Math.hypot(lx, ly) < rimAt(lx, ly) * 1.02;
    const pan = (sx / W) * 2 - 1;
    const bc = nearestCluster(sx, sy, 110);
    if (bc) {
      bc.b.sv += (Math.random() < 0.5 ? -1 : 1) * 0.35;
      for (let k = 0; k < 6; k++) spawnPetal(bc.x + rand(-28, 28), bc.y + rand(-28, 28), true);
      if ((wx.cover > 0.3 || wx.rainNow > 3) && Math.random() < 0.7) branchDrip([bc.x, bc.y]);
      Sound.rustle(pan);
    }
    if (wx.sun > 0.3) {
      for (let k = 0; k < 14; k++) {
        const a = rand(0, TAU), d = rand(10, 130);
        addSpark(sx + Math.cos(a) * d, sy + Math.sin(a) * d, rand(14, 30), rand(0.4, 0.9), true);
      }
      Sound.sparkle(pan);
    }
    if (!inside) {
      sprayAt(sx, sy, 8, 0.7);
      if (!bc && wx.sun <= 0.3) Sound.drip(pan);
      return;
    }
    ripples.push({ x: lx, y: ly, t: 0, s: 1 });
    const l = Math.hypot(lx, ly) || 1;
    wob.vx += (lx / l) * -70 + rand(-30, 30);
    wob.vy += (ly / l) * -70 + rand(-30, 30);
    const RF = R * 0.36;
    const n0 = drops.length;
    for (let i = 0; i < n0; i++) {
      const d = drops[i];
      if (d.dead || d.hop > 0) continue;
      const dx = d.x - lx, dy = d.y - ly, dist = Math.hypot(dx, dy);
      if (dist > RF * 1.6) continue;
      if (dist > RF) { d.unpin = Math.max(d.unpin, 0.35); continue; }
      const f = 1 - dist / RF;
      const a = dist > 0.5 ? Math.atan2(dy, dx) : rand(0, TAU);
      if (d.r > 9 && dist < RF * 0.7) { splitDrop(d, f); continue; }
      if (d.r < 7.5) { hopDrop(d, a + rand(-0.5, 0.5), (60 + 180 * f) * rand(0.7, 1.15)); continue; }
      d.pinned = false; d.unpin = 0.9;
      d.vx += Math.cos(a) * 240 * f; d.vy += Math.sin(a) * 240 * f;
    }
    sprayAt(sx, sy, 14, 1);
    Sound.flick(pan);
  }

  let lastInputT = -999;
  cv.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    Sound.init();
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* 無視 */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, bx: 0, by: 0 });
    flick(e.clientX, e.clientY);
    lastInputT = T;
  }, { passive: false });
  cv.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    p.x = e.clientX; p.y = e.clientY;
    if (!p.moved && Math.hypot(p.x - p.sx, p.y - p.sy) > 12) {
      p.moved = true;
      if (dragId === null) {
        dragId = e.pointerId;
        p.bx = p.sx; p.by = p.sy;
      }
    }
    if (dragId === e.pointerId) {
      let tx = (p.x - p.bx) / DR(), ty = (p.y - p.by) / DR();
      const m = Math.hypot(tx, ty);
      if (m > 1) { tx /= m; ty /= m; }
      tilt.tx = tx; tilt.ty = ty;
      lastInputT = T;
    }
  }, { passive: false });
  const endPointer = (e) => {
    if (dragId === e.pointerId) dragId = null;
    pointers.delete(e.pointerId);
  };
  cv.addEventListener('pointerup', endPointer);
  cv.addEventListener('pointercancel', endPointer);
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('dblclick', (e) => e.preventDefault());
  document.addEventListener('visibilitychange', () => { if (document.hidden) Sound.suspend(); else Sound.resume(); });
  window.addEventListener('resize', () => { layout(); });

  // ---------------------------------------------------------------- 更新
  let soundTimer = 0;
  function update(dt) {
    T += dt;
    updateWeather(dt);
    updateTilt(dt);
    updateRain(dt);
    updateFalls(dt);
    updatePetals(dt);
    updateDrops(dt);
    updateLayers(dt);
    updateParts(dt);
    soundTimer += dt;
    if (soundTimer > 0.2) {
      soundTimer = 0;
      Sound.update(clamp(wx.rainNow / 60, 0, 1), clamp(Math.abs(wx.wind), 0, 1), wx.phase, wx.sun, wx.sunTime);
    }
  }

  // ---------------------------------------------------------------- 描画
  const SKY = {
    oc: [198, 210, 230], oe: [134, 152, 184],
    sc: [70, 158, 236], se: [168, 218, 252],
  };
  const mix = (a, b, t) => `rgb(${(a[0] + (b[0] - a[0]) * t) | 0},${(a[1] + (b[1] - a[1]) * t) | 0},${(a[2] + (b[2] - a[2]) * t) | 0})`;

  function drawSky() {
    const t = wx.sun;
    const g = ctx.createRadialGradient(CX, CY, 0, CX, CY, Math.hypot(W, H) * 0.62);
    g.addColorStop(0, mix(SKY.oc, SKY.sc, t));
    g.addColorStop(1, mix(SKY.oe, SKY.se, t));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  function drawSun() {
    const S = wx.sun;
    if (S < 0.01) return;
    const g = ctx.createRadialGradient(SUNX, SUNY, 0, SUNX, SUNY, H * 0.8);
    g.addColorStop(0, `rgba(255,253,235,${0.8 * S})`);
    g.addColorStop(0.12, `rgba(255,246,210,${0.36 * S})`);
    g.addColorStop(0.45, `rgba(255,240,200,${0.12 * S})`);
    g.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = `rgba(255,255,246,${S})`;
    ctx.beginPath(); ctx.arc(SUNX, SUNY, H * 0.055, 0, TAU); ctx.fill();
  }
  function drawRainbow() {
    const a = wx.rainbow;
    if (a < 0.01) return;
    const cx = W * 0.2, cy = H * 1.22, r1 = H * 1.08, r0 = r1 - H * 0.11;
    const g = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
    g.addColorStop(0, 'rgba(160,80,255,0)');
    g.addColorStop(0.12, 'rgba(150,90,255,0.75)');
    g.addColorStop(0.28, 'rgba(70,120,255,0.8)');
    g.addColorStop(0.43, 'rgba(60,210,120,0.8)');
    g.addColorStop(0.58, 'rgba(255,230,60,0.85)');
    g.addColorStop(0.73, 'rgba(255,150,40,0.85)');
    g.addColorStop(0.88, 'rgba(255,60,60,0.8)');
    g.addColorStop(1, 'rgba(255,60,60,0)');
    ctx.globalAlpha = 0.55 * a;
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, r1, 0, TAU); ctx.arc(cx, cy, r0, 0, TAU, true); ctx.fill();
    ctx.globalAlpha = 1;
  }
  const clouds = [];
  (function makeClouds() {
    for (let i = 0; i < 16; i++) {
      clouds.push({ a: (i / 16) * TAU + rand(-0.2, 0.2), d: rand(0.05, 0.8), s: rand(0.9, 1.55), v: i % 3, drift: rand(-1, 1) });
    }
  })();
  function drawClouds() {
    const D = Math.hypot(W, H) * 0.5;
    const cov = wx.cover;
    const sc = Math.max(W, H) / 1194;
    for (const c of clouds) {
      const dist = lerp(D * (1.0 + c.d * 0.45), c.d * D * 0.9, cov);
      const a = c.a + T * 0.006 * c.drift;
      const x = CX + Math.cos(a) * dist * 1.15, y = CY + Math.sin(a) * dist * 0.85;
      const w = 440 * c.s * sc, h = w * 0.625;
      if (cov > 0.01) {
        ctx.globalAlpha = cov * 0.85;
        ctx.drawImage(SPR.cloudG[c.v], x - w / 2, y - h / 2, w, h);
      }
      if (cov < 0.99) {
        ctx.globalAlpha = (1 - cov) * 0.95;
        ctx.drawImage(SPR.cloudW[c.v], x - w / 2, y - h / 2, w, h);
      }
    }
    ctx.globalAlpha = 1;
  }
  function drawBranches() {
    for (const b of branches) {
      const a = branchAngle(b);
      ctx.save();
      ctx.translate(b.rx, b.ry); ctx.rotate(a);
      ctx.drawImage(b.cv, -b.ox, -b.oy, b.w, b.h);
      ctx.restore();
    }
  }
  function drawStreaks() {
    if (!streaks.length) return;
    const sunny = wx.sun > 0.3;
    ctx.strokeStyle = sunny ? 'rgba(255,250,225,0.75)' : 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1.8; ctx.lineCap = 'round';
    ctx.beginPath();
    for (const s of streaks) {
      const u = Math.min(s.t / s.dur, 1.2);
      const f1 = 1 / (5 - 4 * u), f0 = 1 / (5 - 4 * Math.max(0, u - 0.06));
      const dx = OX + s.lx - VPX, dy = OY + s.ly - VPY;
      ctx.moveTo(VPX + dx * f0, VPY + dy * f0);
      ctx.lineTo(VPX + dx * f1, VPY + dy * f1);
    }
    ctx.stroke();
  }
  function drawFallingPetals() {
    for (const p of petalsFall) {
      const [x, y, u] = petalFallPos(p);
      const s = PET * p.size * lerp(0.3, 1, Math.min(u, 1)) * (u > 1 ? 1 + (u - 1) * 1.5 : 1);
      const al = Math.min(1, u * 4) * (u > 1 ? Math.max(0, 1 - (u - 1) / 0.7) : 1);
      if (al <= 0) continue;
      const c = Math.cos(p.rot), sn = Math.sin(p.rot);
      const sq = 0.55 + 0.45 * Math.abs(Math.sin(p.t * 3 + p.ph));
      ctx.globalAlpha = al;
      ctx.setTransform(DPR * c, DPR * sn, -DPR * sn * sq, DPR * c * sq, DPR * x, DPR * y);
      ctx.drawImage(SPR.petals[p.tint], -s, -s, 2 * s, 2 * s);
    }
    ctx.globalAlpha = 1;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  function drawFalls() {
    for (const f of falls) {
      const u = Math.min(1, f.t / f.dur);
      const k = 1 + (f.k - 1) * u * u;
      const x = VPX + f.x0 * k, y = VPY + f.y0 * k;
      const r = f.r * lerp(0.35, 1.05, u) * 1.18;
      ctx.drawImage(SPR.drop, x - r, y - r, 2 * r, 2 * r);
    }
  }

  function canopyPath(g) {
    g.beginPath();
    const rc = R * Math.cos(SEG / 2) * (1 - 2 * SAG);
    for (let i = 0; i <= RIBS; i++) {
      const a = i * SEG;
      const x = OX + Math.cos(a) * R, y = OY + Math.sin(a) * R;
      if (i === 0) g.moveTo(x, y);
      else {
        const am = a - SEG / 2;
        g.quadraticCurveTo(OX + Math.cos(am) * rc, OY + Math.sin(am) * rc, x, y);
      }
    }
    g.closePath();
  }
  function ribGeom(i) {
    const a = i * SEG, c = Math.cos(a), s = Math.sin(a);
    const tx = OX + c * R, ty = OY + s * R;
    const ax = OX + AX, ay = OY + AY;
    return [ax, ay, (ax + tx) / 2 + c * R * 0.07, (ay + ty) / 2 + s * R * 0.07, tx, ty];
  }
  const qpt = (g, t) => {
    const u = 1 - t;
    return [u * u * g[0] + 2 * u * t * g[2] + t * t * g[4], u * u * g[1] + 2 * u * t * g[3] + t * t * g[5]];
  };
  function drawCanopyBack() {
    const ax = OX + AX, ay = OY + AY;
    canopyPath(ctx);
    const g = ctx.createRadialGradient(ax, ay, 0, OX, OY, R);
    g.addColorStop(0, 'rgba(255,255,255,0.07)');
    g.addColorStop(0.75, 'rgba(255,255,255,0.13)');
    g.addColorStop(1, 'rgba(255,255,255,0.26)');
    ctx.fillStyle = g;
    ctx.fill();
    // 面ごとの明るさの違い（立体感）
    const rc = R * Math.cos(SEG / 2) * (1 - 2 * SAG);
    for (let i = 0; i < RIBS; i++) {
      const g0 = ribGeom(i), g1 = ribGeom(i + 1);
      const am = (i + 0.5) * SEG;
      const l = 0.5 + 0.5 * Math.cos(am + 2.3);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo(g0[2], g0[3], g0[4], g0[5]);
      ctx.quadraticCurveTo(OX + Math.cos(am) * rc, OY + Math.sin(am) * rc, g1[4], g1[5]);
      ctx.quadraticCurveTo(g1[2], g1[3], ax, ay);
      ctx.closePath();
      ctx.fillStyle = l > 0.5 ? `rgba(255,255,255,${(l - 0.5) * 0.12})` : `rgba(40,60,90,${(0.5 - l) * 0.08})`;
      ctx.fill();
    }
    // 日差しのてかり
    const S = wx.sun;
    if (S > 0.01) {
      ctx.save();
      canopyPath(ctx); ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      const gl = ctx.createRadialGradient(SUNX, SUNY, 0, SUNX, SUNY, R * 0.9);
      gl.addColorStop(0, `rgba(255,252,235,${0.35 * S})`);
      gl.addColorStop(0.3, `rgba(255,250,230,${0.12 * S})`);
      gl.addColorStop(1, 'rgba(255,250,230,0)');
      ctx.fillStyle = gl;
      ctx.fillRect(SUNX - R * 0.9, SUNY - R * 0.9, R * 1.8, R * 1.8);
      ctx.restore();
    }
  }

  function drawLayers() {
    ctx.setTransform(DPR, 0, 0, DPR, DPR * OX, DPR * OY);
    // 画面に見えている部分だけを描く
    const x0 = Math.max(-RL, -OX), y0 = Math.max(-RL, -OY);
    const x1 = Math.min(RL, W - OX), y1 = Math.min(RL, H - OY);
    if (x1 <= x0 || y1 <= y0) return;
    const sx = (x0 + RL) * LQ, sy = (y0 + RL) * LQ, sw = (x1 - x0) * LQ, sh = (y1 - y0) * LQ;
    ctx.drawImage(stainCv, sx, sy, sw, sh, x0, y0, x1 - x0, y1 - y0);
    ctx.drawImage(wetCv, sx, sy, sw, sh, x0, y0, x1 - x0, y1 - y0);
  }
  function drawStuckPetals() {
    if (!petals.length) return;
    const S = wx.sun;
    for (let pass = 0; pass < (S > 0.05 ? 2 : 1); pass++) {
      if (pass === 1) ctx.globalCompositeOperation = 'lighter';
      for (const p of petals) {
        const s = PET * p.size, c = Math.cos(p.rot), sn = Math.sin(p.rot);
        ctx.globalAlpha = Math.max(0, p.fade) * (pass === 1 ? 0.07 * S : 1);
        ctx.setTransform(DPR * c, DPR * sn, -DPR * sn, DPR * c, DPR * (OX + p.x), DPR * (OY + p.y));
        ctx.drawImage(SPR.petals[p.tint], -s, -s, 2 * s, 2 * s);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.setTransform(DPR, 0, 0, DPR, DPR * OX, DPR * OY);
  }
  function drawDrops() {
    ctx.setTransform(DPR, 0, 0, DPR, DPR * OX, DPR * OY);
    // 乾きかけの輪っか（ここに跡が残る）
    const S = wx.sun;
    if (S > 0.05) {
      ctx.beginPath();
      let any = false;
      for (const d of drops) {
        if (d.pinR > 3.2 && d.pinR - d.r > 1) { ctx.moveTo(d.x + d.pinR * 0.96, d.y); ctx.arc(d.x, d.y, d.pinR * 0.96, 0, TAU); any = true; }
      }
      if (any) { ctx.strokeStyle = `rgba(255,255,255,${0.28 * S})`; ctx.lineWidth = 1.2; ctx.stroke(); }
    }
    for (const d of drops) {
      let sc = 1, al = 1;
      if (d.hop > 0) { const h = Math.sin(Math.PI * d.hop); sc = 1 + 0.35 * h; al = 1 - 0.15 * h; }
      if (d.land > 0) sc *= 1 + 0.3 * Math.sin((d.land / 0.25) * Math.PI);
      const r = d.r * sc;
      if (r < 0.35) continue;
      const spr = r < 2.6 ? SPR.dropSmall : SPR.drop;
      const k = r * 1.18;
      if (al !== 1) ctx.globalAlpha = al;
      const sp = d.pinned || d.hop > 0 ? 0 : Math.hypot(d.vx, d.vy);
      if (sp > 25) {
        const st = 1 + Math.min(sp / 260, 0.75), sq = 1 / Math.sqrt(st);
        const c = d.vx / sp, s = d.vy / sp;
        ctx.setTransform(DPR * c * st, DPR * s * st, -DPR * s * sq, DPR * c * sq, DPR * (OX + d.x), DPR * (OY + d.y));
        ctx.drawImage(spr, -k, -k, 2 * k, 2 * k);
        ctx.setTransform(DPR, 0, 0, DPR, DPR * OX, DPR * OY);
      } else {
        ctx.drawImage(spr, d.x - k, d.y - k, 2 * k, 2 * k);
      }
      if (al !== 1) ctx.globalAlpha = 1;
    }
    // 日が差すと虹色に光る
    if (S > 0.02) {
      const sx = SUNX - OX, sy = SUNY - OY;
      ctx.globalAlpha = Math.min(1, S * 0.95);
      for (const d of drops) {
        if (d.r < 2.4 || d.hop > 0) continue;
        const a = Math.atan2(d.y - sy, d.x - sx) + Math.sin(T * 1.4 + d.seed) * 0.5;
        const k = d.r * 1.3 + 3.5, c = Math.cos(a), s = Math.sin(a);
        ctx.setTransform(DPR * c, DPR * s, -DPR * s, DPR * c, DPR * (OX + d.x), DPR * (OY + d.y));
        ctx.drawImage(SPR.ring, -k, -k, 2 * k, 2 * k);
      }
      ctx.setTransform(DPR, 0, 0, DPR, DPR * OX, DPR * OY);
      ctx.globalCompositeOperation = 'lighter';
      for (const d of drops) {
        if (d.r < 2.6 || d.hop > 0) continue;
        const g = d.r * 1.3;
        ctx.globalAlpha = 0.5 * S;
        ctx.drawImage(SPR.warm, d.x - d.r * 0.35 - g, d.y - d.r * 0.4 - g, 2 * g, 2 * g);
        if (d.r > 3.5) {
          const tw = Math.sin(T * 1.9 + d.seed * 3.1);
          if (tw > 0.62) {
            const f = (tw - 0.62) / 0.38;
            const hi = (((d.seed * 7) | 0) + ((T * 0.8) | 0)) % 7;
            const s = d.r * (1.8 + 2.2 * f) + 6;
            ctx.globalAlpha = S * f;
            ctx.drawImage(SPR.stars[hi], d.x - d.r * 0.35 - s, d.y - d.r * 0.4 - s, 2 * s, 2 * s);
          }
        }
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
  }
  function drawRingsAndRipples() {
    ctx.setTransform(DPR, 0, 0, DPR, DPR * OX, DPR * OY);
    if (rings.length) {
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (const r of rings) {
        const u = r.t / 0.28, rad = r.r * (0.3 + u);
        ctx.moveTo(r.x + rad, r.y); ctx.arc(r.x, r.y, rad, 0, TAU);
      }
      ctx.stroke();
    }
    for (const p of ripples) {
      const u = p.t / 0.7;
      const base = R * 0.4 * p.s;
      for (let k = 0; k < 3; k++) {
        const uu = u - k * 0.12;
        if (uu <= 0) continue;
        const rad = base * (1 - Math.pow(1 - uu, 2.2));
        ctx.strokeStyle = `rgba(255,255,255,${(1 - uu) * 0.45})`;
        ctx.lineWidth = 3.5 - k;
        ctx.beginPath(); ctx.arc(p.x, p.y, rad, 0, TAU); ctx.stroke();
      }
      if (u < 0.4) {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, base * 0.45);
        g.addColorStop(0, `rgba(255,255,255,${(0.4 - u) * 0.6})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, base * 0.45, 0, TAU); ctx.fill();
      }
    }
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  function drawFrame() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const geo = [];
    for (let i = 0; i < RIBS; i++) geo.push(ribGeom(i));
    // ビニールの継ぎ目
    ctx.beginPath();
    for (const g of geo) { ctx.moveTo(g[0], g[1]); ctx.quadraticCurveTo(g[2], g[3], g[4], g[5]); }
    ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 9; ctx.stroke();
    // ふちの縁取り
    canopyPath(ctx);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 9; ctx.stroke();
    ctx.strokeStyle = 'rgba(110,126,148,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
    // 親骨
    ctx.beginPath();
    for (const g of geo) { ctx.moveTo(g[0], g[1]); ctx.quadraticCurveTo(g[2], g[3], g[4], g[5]); }
    ctx.strokeStyle = '#47505d'; ctx.lineWidth = 4.2; ctx.stroke();
    ctx.strokeStyle = 'rgba(190,200,212,0.9)'; ctx.lineWidth = 1.3; ctx.stroke();
    // 受け骨
    const ax = OX + AX, ay = OY + AY;
    const rnx = lerp(ax, HANDX, 0.27), rny = lerp(ay, HANDY, 0.27);
    ctx.beginPath();
    for (const g of geo) { const p = qpt(g, 0.42); ctx.moveTo(rnx, rny); ctx.lineTo(p[0], p[1]); }
    ctx.strokeStyle = '#4b5562'; ctx.lineWidth = 3.2; ctx.stroke();
    ctx.strokeStyle = 'rgba(190,200,212,0.75)'; ctx.lineWidth = 1; ctx.stroke();
    for (const g of geo) {
      const p = qpt(g, 0.42);
      ctx.fillStyle = '#5a6472'; ctx.beginPath(); ctx.arc(p[0], p[1], 4, 0, TAU); ctx.fill();
    }
    // てっぺん
    ctx.fillStyle = '#eef1f5'; ctx.strokeStyle = '#7b8693'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ax, ay, 16, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#c3cbd5'; ctx.beginPath(); ctx.arc(ax, ay, 7, 0, TAU); ctx.fill();
    // 中棒
    const dx = HANDX - ax, dy = HANDY - ay, L = Math.hypot(dx, dy) || 1;
    const nx = -dy / L, ny = dx / L;
    const quad = (w0, w1, off0, off1) => {
      ctx.beginPath();
      ctx.moveTo(ax + nx * (w0 + off0), ay + ny * (w0 + off0));
      ctx.lineTo(HANDX + nx * (w1 + off1), HANDY + ny * (w1 + off1));
      ctx.lineTo(HANDX + nx * (-w1 + off1), HANDY + ny * (-w1 + off1));
      ctx.lineTo(ax + nx * (-w0 + off0), ay + ny * (-w0 + off0));
      ctx.closePath(); ctx.fill();
    };
    ctx.fillStyle = '#4e5866'; quad(5, 17, 0, 0);
    ctx.fillStyle = 'rgba(205,213,224,0.9)'; quad(1.6, 5, 1.8, 6);
    // ろくろ（受け骨の付け根）
    const rw = lerp(5, 17, 0.27) + 7;
    ctx.save();
    ctx.translate(rnx, rny); ctx.rotate(Math.atan2(dy, dx));
    ctx.fillStyle = '#f3f5f8'; ctx.strokeStyle = '#7b8693'; ctx.lineWidth = 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-24, -rw, 48, rw * 2, 9); else ctx.rect(-24, -rw, 48, rw * 2);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(160,172,186,0.6)'; ctx.fillRect(-24, -rw * 0.25, 48, rw * 0.5);
    ctx.restore();
    // 骨の先っぽ
    for (const g of geo) {
      ctx.fillStyle = '#fbfcfd'; ctx.strokeStyle = 'rgba(90,102,118,0.75)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(g[4], g[5], 7.5, 0, TAU); ctx.fill(); ctx.stroke();
    }
  }

  function drawParts() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    // しずく・花びらが手前に落ちる
    for (const p of parts) {
      if (p.type === 'drip') {
        // 手前に落ちてくるしずく：進む向きに細長く
        const u = p.t / p.life, r = p.r * (1 + u * 1.4) * 1.18;
        const st = 1 + Math.min(1.4, p.sp / 500), sq = 1 / Math.sqrt(st);
        ctx.globalAlpha = (1 - u) * 0.9;
        ctx.setTransform(DPR * p.dx * st, DPR * p.dy * st, -DPR * p.dy * sq, DPR * p.dx * sq, DPR * p.x, DPR * p.y);
        ctx.drawImage(SPR.drop, -r, -r, 2 * r, 2 * r);
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      } else if (p.type === 'petalOff') {
        const u = p.t / p.life, s = PET * p.size * (1 + u * 2.5), c = Math.cos(p.rot), sn = Math.sin(p.rot);
        ctx.globalAlpha = 1 - u;
        ctx.setTransform(DPR * c, DPR * sn, -DPR * sn, DPR * c, DPR * p.x, DPR * p.y);
        ctx.drawImage(SPR.petals[p.tint], -s, -s, 2 * s, 2 * s);
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      } else if (p.type === 'spray') {
        const u = p.t / p.life;
        ctx.globalAlpha = (1 - u) * 0.85;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 - u * 0.5), 0, TAU); ctx.fill();
      } else if (p.type === 'steam') {
        const u = p.t / p.life, s = p.size * (1 + u * 1.5);
        ctx.globalAlpha = Math.sin(u * Math.PI) * 0.35;
        ctx.drawImage(SPR.steam, p.x - s, p.y - s, 2 * s, 2 * s);
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const p of parts) {
      if (p.type !== 'spark') continue;
      const u = p.t / p.life, s = p.size * Math.sin(u * Math.PI);
      ctx.globalAlpha = Math.sin(u * Math.PI);
      ctx.drawImage(p.hue < 0 ? SPR.starW : SPR.stars[p.hue], p.x - s, p.y - s, 2 * s, 2 * s);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
  function drawRays() {
    const S = wx.sun;
    if (S < 0.01) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.2 * S;
    ctx.translate(SUNX, SUNY); ctx.rotate(T * 0.04);
    const s = Math.max(W, H) * 0.95;
    ctx.drawImage(SPR.rays, -s, -s, 2 * s, 2 * s);
    ctx.restore();
  }
  function drawLight() {
    const S = wx.sun;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (wx.flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,242,205,${wx.flash * 0.42})`;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 0.3 * (1 - 0.6 * S);
    ctx.drawImage(vigCv, 0, 0, W, H);
    ctx.globalAlpha = 1;
  }
  // 空（低解像度キャッシュ）
  function drawSkyAll() {
    ctx = skyCtx;
    ctx.setTransform(SKYQ, 0, 0, SKYQ, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    drawSky(); drawSun(); drawRainbow(); drawClouds(); drawRays();
    ctx = mainCtx;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.drawImage(skyCv, 0, 0, W, H);
  }

  const STEPS = [drawSkyAll, drawBranches, drawStreaks, drawFallingPetals, drawFalls,
    drawCanopyBack, drawLayers, drawStuckPetals, drawDrops, drawRingsAndRipples, drawFrame, drawParts, drawLight];
  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    for (let k = 0; k < STEPS.length; k++) STEPS[k]();
  }

  // ---------------------------------------------------------------- 開始
  function seedWorld() {
    for (let i = 0; i < 300; i++) {
      const a = rand(0, TAU), d = Math.sqrt(Math.random()) * R * 0.97;
      const x = Math.cos(a) * d, y = Math.sin(a) * d;
      if (Math.hypot(x, y) > rimAt(x, y) * 0.96) continue;
      addDrop(x, y, rand(2.0, 6.0));
    }
    for (let i = 0; i < 16; i++) {
      const a = rand(0, TAU), d = Math.sqrt(Math.random()) * R * 0.85;
      addDrop(Math.cos(a) * d, Math.sin(a) * d, rand(7, 12));
    }
    for (let i = 0; i < 6; i++) {
      const a = rand(0, TAU), d = rand(0.2, 0.85) * R;
      petals.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, rot: rand(0, TAU), size: rand(0.9, 1.15), tint: (Math.random() * 3) | 0, drop: null, ox: 0, oy: 0, fade: 1, age: 0, out: false, gone: false });
    }
    mergePass();
    let j = 0;
    for (let i = 0; i < drops.length; i++) if (!drops[i].dead) drops[j++] = drops[i];
    drops.length = j;
  }

  buildSprites();
  layout();
  seedWorld();
  wx.dur = phaseDur('drizzle');

  let last = performance.now();
  function loop(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (!(dt > 0)) dt = 1 / 60;
    if (dt > 0.05) dt = 0.05;
    if (!paused) update(dt);
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // 撮影・確認用（画面には何も出さない）
  window.__q07 = {
    sim(sec) { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) update(1 / 60); render(); },
    phase(name) { setPhase(name); },
    flick(x, y) { flick(x, y); },
    tilt(x, y) { tilt.tx = x; tilt.ty = y; dragId = x === 0 && y === 0 ? null : -1; },
    pause(b) { paused = !!b; },
    prof(n) {
      let tu = 0, tr = 0;
      for (let i = 0; i < n; i++) {
        const a = performance.now(); update(1 / 60); const b = performance.now(); render(); const c = performance.now();
        tu += b - a; tr += c - b;
      }
      return { update: tu / n, render: tr / n };
    },
    info() {
      return { t: T, phase: wx.phase, drops: drops.length, sliding: drops.filter((d) => !d.pinned).length, petals: petals.length, sun: wx.sun, rain: wx.rainNow, parts: parts.length };
    },
  };
})();
