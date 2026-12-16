'use strict';
// 池の時間（ステージ）と生きもの（錦鯉・チョウ・トンボ・ホタル）
var World = (function () {
  var Wd = {};
  // ステージごとの光
  // amb: 全体の光の色, water: 水の色, sky: 空の映りこみ, caus: 光の網の強さ, mist: もや,
  // shadow: 浮かぶ物の影 (dx,dy は u 単位), tint: 水面より上の物への色かぶり
  Wd.ENVS = [
    { // 0 朝もや
      amb: [0.84, 0.79, 0.86], water: [0.22, 0.30, 0.42], sky: [1.0, 0.84, 0.80], sky2: [0.86, 0.76, 0.92], causCol: [1.0, 0.88, 0.9], mistCol: [0.97, 0.87, 0.89], glintCol: [1.0, 0.9, 0.92],
      refl: 0.20, caus: 0.30, mist: 0.46, sat: 0.92, dapple: 0.12, glint: 0.22, moon: 0.0, moonPos: [0.72, 0.30],
      shadow: [8, 8, 0.16], tint: [255, 196, 214, 0.13], koiTint: [150, 120, 150, 0.26], lantern: 0, fire: 0, flies: 0, dflies: 0, dtype: 0, iris: 0, koi: 2, lilyGlow: 0
    },
    { // 1 日の出（朝）
      amb: [1.02, 0.97, 0.88], water: [0.10, 0.36, 0.36], sky: [0.70, 0.84, 0.98], sky2: [0.80, 0.90, 1.0], causCol: [1.0, 0.95, 0.80], mistCol: [0.95, 0.92, 0.85], glintCol: [1.0, 0.95, 0.80],
      refl: 0.05, caus: 1.0, mist: 0.04, sat: 1.06, dapple: 0.85, glint: 0.75, moon: 0.0, moonPos: [0.72, 0.30],
      shadow: [22, 16, 0.32], tint: [255, 236, 200, 0.06], koiTint: [40, 110, 110, 0.12], lantern: 0, fire: 0, flies: 2, dflies: 0, dtype: 0, iris: 0, koi: 4, lilyGlow: 0
    },
    { // 2 昼（花が咲きそろう）
      amb: [1.07, 1.05, 1.0], water: [0.06, 0.38, 0.40], sky: [0.78, 0.90, 1.0], sky2: [0.85, 0.95, 1.0], causCol: [1.0, 1.0, 0.92], mistCol: [1, 1, 1], glintCol: [1.0, 1.0, 0.95],
      refl: 0.03, caus: 1.25, mist: 0.0, sat: 1.15, dapple: 1.0, glint: 1.0, moon: 0.0, moonPos: [0.72, 0.30],
      shadow: [9, 12, 0.34], tint: [255, 255, 255, 0.0], koiTint: [30, 110, 120, 0.10], lantern: 0, fire: 0, flies: 3, dflies: 1, dtype: 0, iris: 1, koi: 6, lilyGlow: 0
    },
    { // 3 夕焼け
      amb: [1.0, 0.86, 0.74], water: [0.10, 0.14, 0.30], sky: [1.0, 0.70, 0.38], sky2: [0.78, 0.42, 0.62], causCol: [1.0, 0.72, 0.42], mistCol: [1.0, 0.78, 0.66], glintCol: [1.0, 0.74, 0.45],
      refl: 0.50, caus: 0.55, mist: 0.06, sat: 1.04, dapple: 0.5, glint: 0.95, moon: 0.0, moonPos: [0.72, 0.30],
      shadow: [-30, 10, 0.30], tint: [255, 150, 90, 0.16], koiTint: [120, 70, 50, 0.25], lantern: 0.55, fire: 0, flies: 1, dflies: 3, dtype: 1, iris: 1, koi: 6, lilyGlow: 0
    },
    { // 4 夜（ホタルと灯籠）
      amb: [0.34, 0.40, 0.64], water: [0.04, 0.10, 0.22], sky: [0.22, 0.28, 0.50], sky2: [0.12, 0.14, 0.32], causCol: [0.7, 0.8, 1.0], mistCol: [0.3, 0.35, 0.5], glintCol: [0.85, 0.9, 1.0],
      refl: 0.10, caus: 0.16, mist: 0.12, sat: 0.85, dapple: 0.0, glint: 0.35, moon: 1.0, moonPos: [0.72, 0.30],
      shadow: [-10, 14, 0.22], tint: [30, 44, 110, 0.36], koiTint: [20, 30, 70, 0.5], lantern: 1.0, fire: 34, flies: 0, dflies: 0, dtype: 1, iris: 1, koi: 6, lilyGlow: 1
    }
  ];
  function lerpArr(a, b, t) { var r = []; for (var i = 0; i < a.length; i++) r.push(a[i] + (b[i] - a[i]) * t); return r; }
  Wd.lerpEnv = function (a, b, t) {
    var o = {};
    for (var k in b) {
      if (Array.isArray(b[k])) o[k] = lerpArr(a[k], b[k], t);
      else if (typeof b[k] === 'number') o[k] = a[k] + (b[k] - a[k]) * t;
      else o[k] = b[k];
    }
    return o;
  };
  Wd.copyEnv = function (e) { return Wd.lerpEnv(e, e, 0); };

  // ---- 錦鯉 ----
  Wd.makeKoi = function (x, y, kind, u) {
    var L = U.rand(125, 165) * u;
    var k = {
      x: x, y: y, ang: U.rand(0, U.TAU), heading: 0, speed: U.rand(30, 50) * u, base: U.rand(34, 52) * u,
      len: L, kind: kind, pts: [], fin: U.rand(0, 10), swim: U.rand(0, 10), tx: x, ty: y, retarget: 0,
      attract: null, attractUntil: 0, alpha: 0, darting: 0, spots: [], depth: U.rand(0.6, 1.0)
    };
    k.heading = k.ang;
    var n = 13;
    for (var i = 0; i < n; i++) k.pts.push({ x: x - Math.cos(k.ang) * L * i / (n - 1), y: y - Math.sin(k.ang) * L * i / (n - 1) });
    var K = Art.KOI[kind];
    var nsp = K.spots.length;
    if (nsp > 0) {
      var cnt = U.randi(2, 4);
      for (var s = 0; s < cnt; s++) k.spots.push({ t: U.rand(0.05, 0.62), o: U.rand(-0.7, 0.7), r: U.rand(0.07, 0.12), c: 0 });
      if (nsp > 1) for (var s2 = 0; s2 < U.randi(3, 6); s2++) k.spots.push({ t: U.rand(0.1, 0.75), o: U.rand(-1, 1), r: U.rand(0.025, 0.05), c: 1 });
      if (K.pat === 'showa') for (var s3 = 0; s3 < 2; s3++) k.spots.push({ t: U.rand(0.1, 0.6), o: U.rand(-0.8, 0.8), r: U.rand(0.06, 0.09), c: 1 });
    }
    return k;
  };
  Wd.updateKoi = function (k, dt, pond, time, u, sdf) {
    k.alpha = Math.min(1, k.alpha + dt * 0.5);
    k.retarget -= dt;
    var tx = k.tx, ty = k.ty;
    if (k.attract && time < k.attractUntil) {
      tx = k.attract.x + Math.cos(time * 0.9 + k.swim) * 60 * u;
      ty = k.attract.y + Math.sin(time * 0.9 + k.swim) * 60 * u;
    } else if (k.retarget <= 0 || U.dist(k.x, k.y, k.tx, k.ty) < 40 * u) {
      for (var tries = 0; tries < 8; tries++) {
        k.tx = U.rand(pond.x0 + 40 * u, pond.x1 - 40 * u);
        k.ty = U.rand(pond.y0 + 40 * u, pond.y1 - 40 * u);
        if (!sdf || sdf(k.tx, k.ty) < -90 * u) break;
      }
      k.retarget = U.rand(4, 9);
      tx = k.tx; ty = k.ty;
    }
    var want = Math.atan2(ty - k.y, tx - k.x);
    var d = U.angDiff(k.heading, want);
    var turn = (k.darting > 0 ? 3.2 : 1.1);
    k.heading += U.clamp(d, -turn * dt, turn * dt);
    var target = k.base * (k.attract && time < k.attractUntil ? 1.6 : 1) * (k.darting > 0 ? 3.5 : 1);
    k.darting = Math.max(0, k.darting - dt);
    k.speed += (target - k.speed) * Math.min(1, dt * 1.5);
    k.swim += dt * (2.2 + k.speed / (20 * u));
    k.fin += dt * (3 + k.speed / (25 * u));
    var h = k.heading + Math.sin(k.swim) * 0.28;
    k.x += Math.cos(h) * k.speed * dt;
    k.y += Math.sin(h) * k.speed * dt;
    // 池のはしから はなれる（岸に乗り上げない）
    if (sdf) {
      var sd = sdf(k.x, k.y);
      if (sd > -60 * u) {
        var cx = (pond.x0 + pond.x1) / 2, cy = (pond.y0 + pond.y1) / 2;
        var toC = Math.atan2(cy - k.y, cx - k.x);
        var tr = (sd > -30 * u ? 2.8 : 1.4) * dt; k.heading += U.clamp(U.angDiff(k.heading, toC), -tr, tr);
        if (sd > -18 * u) { var l = Math.sqrt((cx - k.x) * (cx - k.x) + (cy - k.y) * (cy - k.y)) || 1; k.x += (cx - k.x) / l * (sd + 18 * u); k.y += (cy - k.y) / l * (sd + 18 * u); }
      }
    }
    // 体は頭のあとを ついていく
    // ただし 曲がりすぎないように（本物の鯉は 体を二つ折りにしない）
    var pts = k.pts, seg = k.len / (pts.length - 1), maxB = 0.13;
    pts[0].x = k.x; pts[0].y = k.y;
    var ref = k.heading;
    for (var i = 1; i < pts.length; i++) {
      var a = Math.atan2(pts[i - 1].y - pts[i].y, pts[i - 1].x - pts[i].x);
      var dd = U.angDiff(ref, a);
      var lim = i === 1 ? 0.45 : maxB;
      if (dd > lim) a = ref + lim; else if (dd < -lim) a = ref - lim;
      pts[i].x = pts[i - 1].x - Math.cos(a) * seg;
      pts[i].y = pts[i - 1].y - Math.sin(a) * seg;
      ref = a;
    }
  };

  // ---- チョウ ----
  Wd.makeButterfly = function (W, H, u) {
    var side = U.randi(0, 3);
    var x = side === 0 ? -40 : side === 1 ? W + 40 : U.rand(0, W);
    var y = side === 2 ? -40 : side === 3 ? H + 40 : U.rand(0, H);
    return { x: x, y: y, vx: 0, vy: 0, ang: 0, flap: U.rand(0, 6), type: U.chance(0.55) ? 0 : 1, state: 'fly', tx: W / 2, ty: H / 2, t: 0, on: null, ox: 0, oy: 0, s: U.rand(1.05, 1.35) * u, leaving: false, life: 0 };
  };
  // ---- トンボ ----
  Wd.makeDragonfly = function (W, H, u, type) {
    return { x: U.chance(0.5) ? -50 : W + 50, y: U.rand(H * 0.2, H * 0.8), tx: W / 2, ty: H / 2, ang: 0, mode: 'dart', t: 0, hold: 0, type: type, s: U.rand(1.15, 1.4) * u, leaving: false, sx: 0, sy: 0, p: 0 };
  };
  // ---- ホタル ----
  Wd.makeFirefly = function (W, H) {
    return { x: U.rand(0, W), y: U.rand(0, H), vx: U.rand(-10, 10), vy: U.rand(-10, 10), ph: U.rand(0, 10), sp: U.rand(0.5, 0.9), a: 0, leaving: false };
  };
  return Wd;
})();
