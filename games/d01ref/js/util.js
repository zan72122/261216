'use strict';
/* 共通ユーティリティ */
(function () {
  const G = (window.G = window.G || {});

  G.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  G.lerp = (a, b, t) => a + (b - a) * t;
  G.inv = (a, b, v) => G.clamp((v - a) / (b - a), 0, 1);
  G.smooth = (t) => {
    t = G.clamp(t, 0, 1);
    return t * t * (3 - 2 * t);
  };
  G.easeOutCubic = (t) => {
    t = G.clamp(t, 0, 1);
    return 1 - Math.pow(1 - t, 3);
  };
  G.easeInCubic = (t) => {
    t = G.clamp(t, 0, 1);
    return t * t * t;
  };
  G.easeInOutCubic = (t) => {
    t = G.clamp(t, 0, 1);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  };
  G.easeInOutSine = (t) => {
    t = G.clamp(t, 0, 1);
    return -(Math.cos(Math.PI * t) - 1) / 2;
  };
  G.easeOutBack = (t) => {
    t = G.clamp(t, 0, 1);
    const c1 = 1.5, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  };
  G.bump = (t) => {
    // 0→1→0 の山
    t = G.clamp(t, 0, 1);
    return Math.sin(Math.PI * t);
  };

  G.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  G.rr = (a, b) => a + Math.random() * (b - a);
  G.pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  // value noise
  const P = new Uint8Array(512);
  const VAL = new Float32Array(256);
  {
    const r = G.rng(1234);
    const p = [];
    for (let i = 0; i < 256; i++) p.push(i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const tmp = p[i]; p[i] = p[j]; p[j] = tmp;
    }
    for (let i = 0; i < 512; i++) P[i] = p[i & 255];
    const r2 = G.rng(99);
    for (let i = 0; i < 256; i++) VAL[i] = r2();
  }
  G.noise2 = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const X = xi & 255, Y = yi & 255;
    const a = VAL[P[P[X] + Y]], b = VAL[P[P[X + 1] + Y]];
    const c = VAL[P[P[X] + Y + 1]], d = VAL[P[P[X + 1] + Y + 1]];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  G.noise1 = (x) => G.noise2(x, 7.31);
  G.fbm = (x, y, oct) => {
    let s = 0, amp = 0.5, f = 1;
    for (let i = 0; i < oct; i++) {
      s += amp * G.noise2(x * f, y * f);
      f *= 2.03;
      amp *= 0.5;
    }
    return s;
  };

  G.canvas = (w, h) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  };
  G.rgba = (c, a) => 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + a + ')';
  G.rgb = (c) => 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')';
  G.mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  G.shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

  G.roundRect = (ctx, x, y, w, h, r) => {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  };

  // マーカーの色（赤・橙・黄・緑・水色・青・紫・桃）
  G.PALETTE = [
    [228, 38, 56],
    [248, 132, 28],
    [252, 205, 22],
    [46, 176, 72],
    [30, 178, 228],
    [34, 86, 212],
    [138, 66, 204],
    [242, 92, 164],
  ];

  // 凸包 (monotone chain) pts: [[x,y],...]
  G.hull = function (pts) {
    if (pts.length < 3) return pts.slice();
    const p = pts.slice().sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [];
    for (const q of p) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
      lower.push(q);
    }
    const upper = [];
    for (let i = p.length - 1; i >= 0; i--) {
      const q = p[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
      upper.push(q);
    }
    upper.pop();
    lower.pop();
    return lower.concat(upper);
  };

  // 点と線分の距離
  G.distSeg = (px, py, ax, ay, bx, by) => {
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = G.clamp(t, 0, 1);
    const x = ax + dx * t - px, y = ay + dy * t - py;
    return Math.sqrt(x * x + y * y);
  };

  // 4方向の小さなきらめき（星形の光芒）スプライト
  G.makeGlint = function (size) {
    const c = G.canvas(size, size);
    const g = c.getContext('2d');
    const h = size / 2;
    const rg = g.createRadialGradient(h, h, 0, h, h, h * 0.22);
    rg.addColorStop(0, 'rgba(255,255,255,1)');
    rg.addColorStop(0.3, 'rgba(255,252,235,0.5)');
    rg.addColorStop(1, 'rgba(255,245,220,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, size, size);
    const ray = (ang, len, wid, a) => {
      g.save();
      g.translate(h, h);
      g.rotate(ang);
      const lg = g.createLinearGradient(-len, 0, len, 0);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.5, 'rgba(255,255,255,' + a + ')');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = lg;
      g.beginPath();
      g.moveTo(-len, 0);
      g.quadraticCurveTo(0, -wid, len, 0);
      g.quadraticCurveTo(0, wid, -len, 0);
      g.fill();
      g.restore();
    };
    ray(0, h * 0.98, h * 0.035, 1);
    ray(Math.PI / 2, h * 0.98, h * 0.035, 1);
    ray(Math.PI / 4, h * 0.42, h * 0.025, 0.55);
    ray(-Math.PI / 4, h * 0.42, h * 0.025, 0.55);
    return c;
  };
})();
