/* q01 共通ユーティリティ */
(function () {
  'use strict';
  const Q = (window.Q = {});
  Q.W = 1400;
  Q.H = 1000;

  Q.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  Q.lerp = (a, b, t) => a + (b - a) * t;
  Q.smoothstep = (e0, e1, x) => {
    const t = Q.clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  Q.rand = (a, b) => a + Math.random() * (b - a);
  Q.randi = (a, b) => Math.floor(Q.rand(a, b + 1));
  Q.pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  Q.damp = (cur, target, rate, dt) => target + (cur - target) * Math.exp(-rate * dt);
  Q.dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
  Q.rgba = (c, a) =>
    'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a === undefined ? 1 : a) + ')';
  Q.mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  Q.lighten = (c, t) => Q.mix(c, [255, 255, 255], t);
  Q.darken = (c, t) => Q.mix(c, [0, 0, 0], t);
  Q.easeOutBack = (t) => {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  };
  Q.easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  Q.easeOut = (t) => 1 - (1 - t) * (1 - t);

  // 4本足のキラキラ星
  Q.sparklePath = (ctx, x, y, r, rot) => {
    rot = rot || 0;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = rot + (i * Math.PI) / 4 - Math.PI / 2;
      const rr = i % 2 === 0 ? r : r * 0.22;
      const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };
  // 5角星
  Q.starPath = (ctx, x, y, r, rot) => {
    rot = rot || 0;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = rot + (i * Math.PI) / 5 - Math.PI / 2;
      const rr = i % 2 === 0 ? r : r * 0.45;
      const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };
  Q.heartPath = (ctx, x, y, s) => {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.4);
    ctx.bezierCurveTo(x - s * 1.05, y - s * 0.25, x - s * 0.5, y - s * 1.0, x, y - s * 0.45);
    ctx.bezierCurveTo(x + s * 0.5, y - s * 1.0, x + s * 1.05, y - s * 0.25, x, y + s * 0.4);
    ctx.closePath();
  };
  Q.ell = (ctx, x, y, rx, ry, rot) => {
    ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot || 0, 0, Math.PI * 2);
  };
  Q.roundRectPath = (ctx, x, y, w, h, r) => {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };
  Q.makeCanvas = (w, h) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  };

  // 単純な疑似乱数（再現性のある模様用）
  Q.seeded = (seed) => {
    let s = seed >>> 0 || 1;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  };

  // 画面レイアウト（論理座標 1400 x 1000）
  Q.L = {
    tableBack: 548,
    tableFront: 808,
    apronBottom: 852,
    floorTop: 852,
    glassX: 560,
    glassBaseY: 705,
    bottleHomeX: 1125,
    bottleHomeBaseY: 752,
    win: { x: 56, y: 76, w: 322, h: 318 },
    sillY: 414,
    shelves: [
      { y: 200, x0: 455, x1: 1362 },
      { y: 356, x0: 455, x1: 1362 },
    ],
    lampX: 605,
    catTableY: [772, 798],
    catFloorY: [935, 972],
  };
  // 棚のスロット（注いだコップが並ぶ場所）
  (function () {
    const slots = [];
    for (const sh of Q.L.shelves) {
      for (let x = sh.x0 + 42; x <= sh.x1 - 34; x += 74.5) slots.push({ x, y: sh.y, s: 0.3 });
    }
    for (let x = 104; x <= 340; x += 78) slots.push({ x, y: Q.L.sillY - 2, s: 0.27 });
    Q.L.slots = slots;
  })();

  Q.FLAVORS = [
    { key: 'milk', color: [255, 254, 250], label: [126, 192, 238] },
    { key: 'ichigo', color: [255, 192, 208], label: [255, 120, 150] },
    { key: 'milk', color: [255, 254, 250], label: [126, 192, 238] },
    { key: 'choco', color: [178, 120, 82], label: [120, 76, 50] },
    { key: 'milk', color: [255, 254, 250], label: [126, 192, 238] },
    { key: 'banana', color: [255, 236, 150], label: [250, 200, 60] },
  ];
})();
