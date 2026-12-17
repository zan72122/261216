'use strict';
// ちいさな道具箱（数学・乱数・色）
var U = (function () {
  var U = {};
  U.TAU = Math.PI * 2;
  U.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  U.lerp = function (a, b, t) { return a + (b - a) * t; };
  U.smooth = function (t) { t = U.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  U.easeOutCubic = function (t) { t = U.clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); };
  U.easeInOutCubic = function (t) { t = U.clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  U.easeOutBack = function (t) { t = U.clamp(t, 0, 1); var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
  U.easeOutElastic = function (t) {
    t = U.clamp(t, 0, 1);
    if (t === 0 || t === 1) return t;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI) / 3) + 1;
  };
  U.dist = function (ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); };
  U.angDiff = function (a, b) { var d = (b - a) % U.TAU; if (d > Math.PI) d -= U.TAU; if (d < -Math.PI) d += U.TAU; return d; };

  // 再現できる乱数
  U.rng = function (seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s |= 0; s = (s + 0x6D2B79F5) | 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  var _r = U.rng(Date.now() & 0xffffffff);
  U.setSeed = function (s) { _r = U.rng(s); };
  U.random = function () { return _r(); };
  U.rand = function (a, b) { return a + (b - a) * _r(); };
  U.randi = function (a, b) { return Math.floor(a + (b - a + 1) * _r()); };
  U.pick = function (arr) { return arr[Math.floor(_r() * arr.length) % arr.length]; };
  U.chance = function (p) { return _r() < p; };

  // 1次元のなめらかなノイズ（ゆらぎ用）
  U.noise1 = function (x, seed) {
    var i = Math.floor(x), f = x - i;
    var h = function (n) { var v = Math.sin((n + (seed || 0) * 17.13) * 127.1) * 43758.5453; return v - Math.floor(v); };
    var u = f * f * (3 - 2 * f);
    return U.lerp(h(i), h(i + 1), u) * 2 - 1;
  };

  // 色
  U.hex = function (h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  U.mix = function (a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
  U.mul = function (a, k) { return [a[0] * k, a[1] * k, a[2] * k]; };
  U.mulc = function (a, b) { return [a[0] * b[0], a[1] * b[1], a[2] * b[2]]; };
  U.rgb = function (c, a) {
    var r = U.clamp(Math.round(c[0]), 0, 255), g = U.clamp(Math.round(c[1]), 0, 255), b = U.clamp(Math.round(c[2]), 0, 255);
    if (a === undefined || a >= 1) return 'rgb(' + r + ',' + g + ',' + b + ')';
    return 'rgba(' + r + ',' + g + ',' + b + ',' + U.clamp(a, 0, 1).toFixed(3) + ')';
  };
  U.lighten = function (c, t) { return U.mix(c, [255, 255, 255], t); };
  U.darken = function (c, t) { return U.mix(c, [0, 0, 0], t); };

  U.now = function () { return (window.performance && performance.now) ? performance.now() : Date.now(); };
  return U;
})();
