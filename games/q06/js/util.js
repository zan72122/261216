'use strict';
window.Q6 = {};
(function (Q) {
  Q.TAU = Math.PI * 2;
  Q.rand = function (a, b) { if (b === undefined) { b = a; a = 0; } return a + Math.random() * (b - a); };
  Q.randi = function (a, b) { return Math.floor(a + Math.random() * (b - a + 1)); };
  Q.pick = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };
  Q.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  Q.lerp = function (a, b, t) { return a + (b - a) * t; };
  Q.sstep = function (a, b, v) { const t = Q.clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  Q.easeOutBack = function (t) { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
  Q.easeOutCubic = function (t) { return 1 - Math.pow(1 - t, 3); };
  Q.easeInOut = function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
  Q.dist = function (ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); };
  Q.mulberry = function (seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  Q.hash = function (str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  };
  Q.makeCanvas = function (w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  };
  Q.rgba = function (hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  };
  Q.mixHex = function (h1, h2, t) {
    const a = parseInt(h1.slice(1), 16), b = parseInt(h2.slice(1), 16);
    const r = Math.round(Q.lerp((a >> 16) & 255, (b >> 16) & 255, t));
    const g = Math.round(Q.lerp((a >> 8) & 255, (b >> 8) & 255, t));
    const bl = Math.round(Q.lerp(a & 255, b & 255, t));
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
  };
  // smooth 1D value noise
  Q.noise1 = function (x, seed) {
    const i = Math.floor(x), f = x - i;
    const h = function (n) { const s = Math.sin((n + (seed || 0) * 17.13) * 127.1) * 43758.5453; return s - Math.floor(s); };
    const u = f * f * (3 - 2 * f);
    return Q.lerp(h(i), h(i + 1), u);
  };

  // ---- layout (filled by main.js) ----
  Q.L = {};

  // pool = superellipse (n = 4)
  Q.poolF = function (x, y, m) {
    const L = Q.L; m = m || 0;
    const dx = (x - L.pcx) / (L.prx - m), dy = (y - L.pcy) / (L.pry - m);
    const a = dx * dx, b = dy * dy;
    return a * a + b * b;
  };
  Q.clampPool = function (x, y, m) {
    const L = Q.L;
    m = m || 0;
    // things standing on the floor are tall: keep them clear of the top rocks
    if (m > 0 && y < L.ptop + 62 * L.u + m * 0.5) y = L.ptop + 62 * L.u + m * 0.5;
    const f = Q.poolF(x, y, m);
    if (f <= 1) return [x, y];
    const s = Math.pow(f, -0.25) * 0.999;
    return [L.pcx + (x - L.pcx) * s, L.pcy + (y - L.pcy) * s];
  };
  Q.randPool = function (m) {
    const L = Q.L;
    for (let i = 0; i < 60; i++) {
      const x = L.pcx + Q.rand(-1, 1) * L.prx, y = L.pcy + Q.rand(-1, 1) * L.pry;
      if (Q.poolF(x, y, m) <= 1) return [x, y];
    }
    return [L.pcx, L.pcy];
  };
  Q.boundaryPt = function (a, grow) {
    const L = Q.L;
    const c = Math.cos(a), s = Math.sin(a);
    return [L.pcx + (L.prx + grow) * Math.sign(c) * Math.sqrt(Math.abs(c)),
            L.pcy + (L.pry + grow) * Math.sign(s) * Math.sqrt(Math.abs(s))];
  };
})(window.Q6);
