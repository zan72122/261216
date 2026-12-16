'use strict';
// 共通ユーティリティと果物の定義
window.Q = {};
Q.params = new URLSearchParams(location.search);
(function () {
  const seed = parseInt(Q.params.get('seed') || '0', 10);
  if (seed) {
    let a = seed >>> 0;
    Q.rand01 = function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  } else {
    Q.rand01 = Math.random;
  }
})();
Q.TAU = Math.PI * 2;
Q.R = (a = 0, b = 1) => a + (b - a) * Q.rand01();
Q.RI = (a, b) => Math.floor(Q.R(a, b + 1));
Q.pick = (arr) => arr[Math.floor(Q.rand01() * arr.length) % arr.length];
Q.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
Q.lerp = (a, b, t) => a + (b - a) * t;
Q.mix = (c1, c2, t) => [Q.lerp(c1[0], c2[0], t), Q.lerp(c1[1], c2[1], t), Q.lerp(c1[2], c2[2], t)];
Q.rgb = (c, a = 1) => 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + a + ')';
Q.lighten = (c, t) => Q.mix(c, [255, 255, 255], t);
Q.darken = (c, t) => Q.mix(c, [0, 0, 0], t);
Q.smooth = (t) => { t = Q.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
Q.easeOut = (t) => { t = Q.clamp(t, 0, 1); return 1 - (1 - t) * (1 - t); };
Q.angDiff = (a, b) => { let d = (a - b) % Q.TAU; if (d > Math.PI) d -= Q.TAU; if (d < -Math.PI) d += Q.TAU; return Math.abs(d); };

// 果物の種類（文字は画面に出さない。内部の識別子のみ）
Q.TYPE_LIST = ['orange', 'apple', 'grape', 'peach'];
Q.TYPES = {
  apple:  { light: [255, 112, 100], deep: [190, 8, 42],   glow: [255, 70, 100],  juice: [255, 60, 110],  flesh: [255, 246, 214], k: 1.0,
            leaf: [96, 178, 74],   petals: [[255, 255, 255], [255, 190, 205]] },
  orange: { light: [255, 200, 90],  deep: [255, 104, 0],  glow: [255, 170, 30],  juice: [255, 170, 20], flesh: [255, 228, 160], k: 1.0,
            leaf: [70, 160, 70],   petals: [[255, 250, 235], [255, 236, 150]] },
  grape:  { light: [182, 146, 238], deep: [88, 24, 168],  glow: [190, 110, 255], juice: [170, 70, 230], flesh: [226, 246, 196], k: 1.05,
            leaf: [110, 180, 80],  petals: [[190, 160, 255], [150, 190, 255]] },
  peach:  { light: [255, 200, 196], deep: [255, 70, 130], glow: [255, 120, 180], juice: [255, 120, 190], flesh: [255, 240, 222], k: 1.0,
            leaf: [90, 170, 80],   petals: [[255, 170, 210], [255, 214, 232]] },
};
