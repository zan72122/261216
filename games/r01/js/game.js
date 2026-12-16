'use strict';
// ゲーム本体：操作・ルール・ステージ・ヒントの手・描画の順番
var Game = (function () {
  var G = {};
  var Q = (function () {
    var o = {};
    (location.search || '').replace(/^\?/, '').split('&').forEach(function (kv) {
      if (!kv) return;
      var p = kv.split('=');
      o[decodeURIComponent(p[0])] = p.length > 1 ? decodeURIComponent(p[1]) : '1';
    });
    return o;
  })();
  if (Q.seed) U.setSeed(parseInt(Q.seed, 10) || 1);

  var glCv, fxCv, ctx, surfCv, sctx;
  var W = 0, H = 0, dpr = 1, u = 1, glScale = 1, quality = 1;  // quality 2: 高 / 1: ふつう / 0: 軽い
  var pond = {};
  var layoutSeed = 0.37 + (Q.seed ? (parseInt(Q.seed, 10) % 97) * 0.01 : 0);
  var pieces = [], koi = [], flies = [], dflies = [], ffs = [], parts = [], ripples = [];
  var time = 0, playT = 0, touched = false, speed = parseFloat(Q.speed || '1') || 1;
  var stage = 0, stageStart = 0, env, envFrom, envTo, envT = 1, envDur = 4;
  var cycleMax = 1, cycle = 0;
  var sweep = { x: 0, y: 0, r: 0, i: 0, t: -1, dur: 3.2, r1: 1 };
  var drags = {};
  var idle = 0, hint = null, hintCount = 0, hintStreak = 0;
  var spawnT = 0, popT = 0;
  var pending = [];
  var deco = { lanterns: [], irises: [], docks: [], bank: null, branch: null, branchShadow: null, lanternCv: null, branchBox: null };
  var finaleOn = false;
  var stats = { nests: 0, blooms: 0, merges: 0, maxTier: 0, stages: [], firstBigChange: null, taps: 0, drops: 0, firstBloom: null, firstMerge: null, frames: 0, slowFrames: 0 };
  var lastNow = 0;

  function later(sec, fn) { pending.push({ t: time + sec, fn: fn }); }

  // ============ 画面の大きさ・池の形 ============
  function layout() {
    W = Math.max(320, window.innerWidth);
    H = Math.max(240, window.innerHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    var oldU = u;
    u = Math.min(W / 1194, H / 834);
    glScale = Math.min(window.devicePixelRatio || 1, quality >= 2 ? 1.5 : quality === 1 ? 1.15 : 0.8);
    pond.l = 96 * u; pond.t = 74 * u; pond.r = 80 * u; pond.b = 68 * u; pond.corner = 130 * u;
    pond.x0 = pond.l + 28 * u; pond.y0 = pond.t + 26 * u; pond.x1 = W - pond.r - 28 * u; pond.y1 = H - pond.b - 26 * u;
    [fxCv, surfCv].forEach(function (c) {
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      c.style.width = W + 'px'; c.style.height = H + 'px';
    });
    Pieces.u = u; Pieces.dpr = dpr;
    if (oldU !== u) { Pieces.invalidateAll(pieces); pieces.forEach(Pieces.updateRadius); }
    deco.lanterns = [
      { x: pond.l + 4 * u, y: pond.t + 2 * u, R: 46 * u, seed: 4 },
      { x: W - pond.r - 2 * u, y: H - pond.b, R: 42 * u, seed: 9 }
    ];
    deco.branchBox = { x: W - 400 * u, y: 0, w: 400 * u, h: 230 * u };
    var dockPos = [
      [pond.x1 - 70 * u, (pond.y0 + pond.y1) * 0.5],
      [pond.x0 + 70 * u, (pond.y0 + pond.y1) * 0.58],
      [(pond.x0 + pond.x1) * 0.5, pond.y1 - 50 * u],
      [(pond.x0 + pond.x1) * 0.42, pond.y0 + 50 * u]
    ];
    if (!deco.docks.length) deco.docks = dockPos.map(function (q, i) { return { slot: i, used: null }; });
    deco.docks.forEach(function (d) { d.x = dockPos[d.slot][0]; d.y = dockPos[d.slot][1]; });
    var irisPts = [
      [pond.l * 0.42, H * 0.36], [pond.l * 0.5, H * 0.60], [W * 0.36, H - pond.b * 0.42],
      [W * 0.70, H - pond.b * 0.4], [W - pond.r * 0.42, H * 0.64], [W * 0.27, pond.t * 0.42]
    ];
    var ir = U.rng(77);
    deco.irises = [];
    irisPts.forEach(function (pt, ci) {
      var nf = 2 + Math.floor(ir() * 2);
      for (var k = 0; k < nf; k++) deco.irises.push({ x: pt[0] + (ir() - 0.5) * 46 * u, y: pt[1] + (ir() - 0.5) * 30 * u, rot: ir() * 6, delay: ci * 0.25 + k * 0.15 + ir() * 0.2, bloom: 0, cx: pt[0], cy: pt[1] });
    });
    Water.resize(W, H, glScale);
    Water.bake({ pond: { l: pond.l, t: pond.t, r: pond.r, b: pond.b, corner: pond.corner }, seed: layoutSeed, rocks: makeRocks() });
    buildBank(irisPts);
    buildBranch();
    buildLantern();
    pieces.forEach(function (p) { if (!p.docked) { p.x = U.clamp(p.x, pond.x0, pond.x1); p.y = U.clamp(p.y, pond.y0, pond.y1); } });
    pieces.forEach(function (p) { if (p.docked && p.dock) { p.x = p.dock.x; p.y = p.dock.y; } });
  }

  function perimeterPoint(s) {
    var x0 = pond.l, y0 = pond.t, x1 = W - pond.r, y1 = H - pond.b, c = pond.corner;
    var ew = x1 - x0 - 2 * c, eh = y1 - y0 - 2 * c, q = Math.PI * c / 2;
    var segs = [ew, q, eh, q, ew, q, eh, q];
    var i = 0;
    while (i < 8 && s > segs[i]) { s -= segs[i]; i++; }
    i = i % 8;
    var a;
    switch (i) {
      case 0: return { x: x0 + c + s, y: y0, nx: 0, ny: -1 };
      case 1: a = -Math.PI / 2 + s / c; return { x: x1 - c + Math.cos(a) * c, y: y0 + c + Math.sin(a) * c, nx: Math.cos(a), ny: Math.sin(a) };
      case 2: return { x: x1, y: y0 + c + s, nx: 1, ny: 0 };
      case 3: a = s / c; return { x: x1 - c + Math.cos(a) * c, y: y1 - c + Math.sin(a) * c, nx: Math.cos(a), ny: Math.sin(a) };
      case 4: return { x: x1 - c - s, y: y1, nx: 0, ny: 1 };
      case 5: a = Math.PI / 2 + s / c; return { x: x0 + c + Math.cos(a) * c, y: y1 - c + Math.sin(a) * c, nx: Math.cos(a), ny: Math.sin(a) };
      case 6: return { x: x0, y: y1 - c - s, nx: -1, ny: 0 };
      default: a = Math.PI + s / c; return { x: x0 + c + Math.cos(a) * c, y: y0 + c + Math.sin(a) * c, nx: Math.cos(a), ny: Math.sin(a) };
    }
  }
  // 池の形（角の丸い四角）までの距離。内側がマイナス
  function pondSdf(x, y) {
    var mnx = pond.l, mny = pond.t, mxx = W - pond.r, mxy = H - pond.b, c = pond.corner;
    var cx = (mnx + mxx) / 2, cy = (mny + mxy) / 2, hx = (mxx - mnx) / 2, hy = (mxy - mny) / 2;
    var qx = Math.abs(x - cx) - hx + c, qy = Math.abs(y - cy) - hy + c;
    var ox = Math.max(qx, 0), oy = Math.max(qy, 0);
    return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - c;
  }
  function pondGrad(x, y) {
    var e = 2, gx = pondSdf(x + e, y) - pondSdf(x - e, y), gy = pondSdf(x, y + e) - pondSdf(x, y - e), l = Math.sqrt(gx * gx + gy * gy) || 1;
    return [gx / l, gy / l];
  }
  G.pondSdf = pondSdf;

  function makeRocks() {
    var rr = U.rng(Math.floor(layoutSeed * 1000) + 11);
    var list = [];
    list.push({ x: pond.l * 0.40, y: H * 0.80, r: 66 * u, s: rr() });
    list.push({ x: W * 0.58, y: pond.t * 0.30, r: 50 * u, s: rr() });
    list.push({ x: W - pond.r * 0.38, y: H * 0.40, r: 58 * u, s: rr() });
    list.push({ x: W * 0.20, y: H - pond.b * 0.22, r: 42 * u, s: rr() });
    var c = pond.corner;
    var per = 2 * (W - pond.r - pond.l - 2 * c) + 2 * (H - pond.b - pond.t - 2 * c) + 2 * Math.PI * c;
    var s = rr() * 40 * u;
    while (s < per && list.length < Water.MAX_ROCK) {
      var pt = perimeterPoint(s);
      if (rr() < 0.74) {
        var r = (13 + rr() * 24) * u;
        list.push({ x: pt.x + pt.nx * r * 0.42, y: pt.y + pt.ny * r * 0.42, r: r, s: rr() });
      }
      s += (46 + rr() * 54) * u;
    }
    return list;
  }

  function cv(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  // 岸の草とアヤメの葉（動かないので一度だけ描く）
  function buildBank(irisPts) {
    var c = cv(W * dpr, H * dpr), x = c.getContext('2d');
    x.scale(dpr, dpr);
    var r = U.rng(5);
    var c0 = pond.corner;
    var per = 2 * (W - pond.r - pond.l - 2 * c0) + 2 * (H - pond.b - pond.t - 2 * c0) + 2 * Math.PI * c0;
    for (var s = 0; s < per; s += (34 + r() * 40) * u) {
      var pt = perimeterPoint(s);
      var off = (14 + r() * 34) * u;
      var gx = pt.x + pt.nx * off, gy = pt.y + pt.ny * off;
      var nearL = deco.lanterns.some(function (l) { return U.dist(l.x, l.y, gx, gy) < l.R * 1.2; });
      if (nearL) continue;
      Art.grass(x, gx, gy, u, Math.floor(r() * 9999), Math.atan2(-pt.ny, -pt.nx));
    }
    irisPts.forEach(function (pt, i) {
      var cx = W / 2, cy = H / 2;
      Art.irisLeaves(x, pt[0], pt[1], u, 100 + i * 17, Math.atan2(pt[1] - cy, pt[0] - cx));
    });
    deco.bank = c;
  }
  function buildLantern() {
    var R = 50 * u;
    var c = cv(R * 2.6 * dpr, R * 2.6 * dpr), x = c.getContext('2d');
    x.scale(dpr, dpr);
    Art.lanternRoof(x, R * 1.3, R * 1.3, R, 4);
    deco.lanternCv = c; deco.lanternR = R;
  }
  // もみじの枝（右上からかぶさる）
  function buildBranch() {
    var b = deco.branchBox;
    var c = cv(b.w * dpr, b.h * dpr), x = c.getContext('2d');
    x.scale(dpr, dpr);
    var r = U.rng(31);
    x.lineCap = 'round';
    var P0 = [b.w + 30 * u, -14 * u], P1 = [b.w * 0.62, b.h * 0.10], P2 = [b.w * 0.30, b.h * 0.42];
    var bez = function (t) {
      var m = 1 - t;
      return [m * m * P0[0] + 2 * m * t * P1[0] + t * t * P2[0], m * m * P0[1] + 2 * m * t * P1[1] + t * t * P2[1]];
    };
    var limb = function (pts, w0, w1) {
      for (var i = 0; i < pts.length - 1; i++) {
        var k = i / (pts.length - 1);
        x.strokeStyle = '#4b3726'; x.lineWidth = U.lerp(w0, w1, k);
        x.beginPath(); x.moveTo(pts[i][0], pts[i][1]); x.lineTo(pts[i + 1][0], pts[i + 1][1]); x.stroke();
        x.strokeStyle = 'rgba(255,235,210,0.16)'; x.lineWidth = U.lerp(w0, w1, k) * 0.3;
        x.beginPath(); x.moveTo(pts[i][0] - 1, pts[i][1] - 1); x.lineTo(pts[i + 1][0] - 1, pts[i + 1][1] - 1); x.stroke();
      }
    };
    var main = [];
    for (var i = 0; i <= 24; i++) main.push(bez(i / 24));
    var clusters = [];
    var twigs = [[0.28, 1.9, 70], [0.42, -2.6, 64], [0.55, 2.1, 84], [0.70, -2.4, 70], [0.82, 1.7, 70], [1.0, 2.75, 60]];
    var twigPts = [];
    twigs.forEach(function (tw) {
      var s0 = bez(tw[0]);
      var a = tw[1], L = tw[2] * u;
      var e = [s0[0] + Math.cos(a) * L, s0[1] + Math.sin(a) * L];
      e[0] = U.clamp(e[0], 40 * u, b.w - 30 * u); e[1] = U.clamp(e[1], 26 * u, b.h - 40 * u);
      twigPts.push([s0, e]);
      clusters.push({ x: e[0], y: e[1], a: Math.atan2(e[1] - s0[1], e[0] - s0[0]) });
      clusters.push({ x: (s0[0] + e[0]) / 2, y: (s0[1] + e[1]) / 2, a: Math.atan2(e[1] - s0[1], e[0] - s0[0]) + 0.8, small: true });
    });
    // 葉の影になる枝を先に、葉はあとで
    twigPts.forEach(function (tp) { limb([tp[0], [(tp[0][0] + tp[1][0]) / 2 + 4 * u, (tp[0][1] + tp[1][1]) / 2 + 3 * u], tp[1]], 5 * u, 2 * u); });
    limb(main, 15 * u, 6 * u);
    var cols = [U.hex('#5f9d35'), U.hex('#79b446'), U.hex('#92c656'), U.hex('#4f8c2e'), U.hex('#a9d064')];
    clusters.forEach(function (cl) {
      var nl = cl.small ? 2 : 4 + Math.floor(r() * 2);
      for (var k = 0; k < nl; k++) {
        var la = cl.a + (k - (nl - 1) / 2) * 0.75 + (r() - 0.5) * 0.3;
        var L = (cl.small ? 22 : 27 + r() * 9) * u;
        var lx = cl.x + Math.cos(la) * L * 0.55, ly = cl.y + Math.sin(la) * L * 0.55;
        lx = U.clamp(lx, L, b.w - L * 0.5); ly = U.clamp(ly, L, b.h - L);
        Art.mapleLeaf(x, lx, ly, L, la + Math.PI / 2, cols[Math.floor(r() * cols.length)]);
      }
    });
    deco.branch = c;
    var s = cv(c.width / 8, c.height / 8), sx = s.getContext('2d');
    sx.drawImage(c, 0, 0, s.width, s.height);
    sx.globalCompositeOperation = 'source-in';
    sx.fillStyle = '#001810'; sx.fillRect(0, 0, s.width, s.height);
    deco.branchShadow = s;
  }

  // ============ ピースの出し入れ ============
  function addPiece(parts, x, y) {
    var p = Pieces.make(parts, x, y);
    pieces.push(p);
    return p;
  }
  function removePiece(p) {
    p.dead = true;
    var i = pieces.indexOf(p);
    if (i >= 0) pieces.splice(i, 1);
    flies.forEach(function (f) { if (f.on === p) { f.on = null; f.state = 'fly'; } });
    if (hint && (hint.a === p || hint.b === p)) hint = null;
  }
  function initialBoard() {
    var px = function (f) { return pond.x0 + (pond.x1 - pond.x0) * f; };
    var py = function (f) { return pond.y0 + (pond.y1 - pond.y0) * f; };
    addPiece({ m: 0, l: 1 }, px(0.27), py(0.40));
    addPiece({ s: 0 }, px(0.44), py(0.24));
    addPiece({ l: 3 }, px(0.66), py(0.62));
    addPiece({ s: 1, m: 2 }, px(0.84), py(0.36));
    addPiece({ m: 4 }, px(0.14), py(0.80));
    addPiece({ l: 5 }, px(0.44), py(0.82));
    addPiece({ s: 2 }, px(0.60), py(0.20));
  }
  function looseCounts() {
    var c = { s: 0, m: 0, l: 0, n: 0 };
    pieces.forEach(function (p) {
      if (p.tier !== 0 || p.dead) return;
      c.n++;
      if (p.parts.s >= 0) c.s++;
      if (p.parts.m >= 0) c.m++;
      if (p.parts.l >= 0) c.l++;
    });
    return c;
  }
  function occupancy() {
    var area = (pond.x1 - pond.x0 + 60 * u) * (pond.y1 - pond.y0 + 60 * u);
    var a = 0;
    pieces.forEach(function (p) { var r = p.r * (p.docked ? 0.5 : 1); a += Math.PI * r * r; });
    return a / area;
  }
  function anyMove() {
    for (var i = 0; i < pieces.length; i++) for (var j = i + 1; j < pieces.length; j++) {
      if (Pieces.canCombine(pieces[i], pieces[j])) return true;
    }
    return false;
  }
  function freeSpot(rad) {
    var best = null, bestScore = -1e9;
    for (var k = 0; k < 40; k++) {
      var x = U.rand(pond.x0 + rad * 0.6, pond.x1 - rad * 0.6), y = U.rand(pond.y0 + rad * 0.6, pond.y1 - rad * 0.6);
      var sc = 1e9;
      pieces.forEach(function (p) {
        var rr = p.r * (p.docked ? 0.5 : 1);
        sc = Math.min(sc, U.dist(x, y, p.x, p.y) - rr - rad);
      });
      if (inBranch(x, y, rad)) sc -= 200 * u;
      var ov = pondSdf(x, y) + rad * 0.8 + 20 * u;
      if (ov > 0) sc -= ov * 4;
      for (var d in drags) { var dd = drags[d]; if (dd) sc = Math.min(sc, U.dist(x, y, dd.x, dd.y) - rad - 60 * u); }
      if (sc > bestScore) { bestScore = sc; best = { x: x, y: y }; }
    }
    return best;
  }
  // 枝と葉っぱの下に 花がかくれないように
  var BR_CX = 150, BR_CY = 50;
  function inBranch(x, y, r) {
    return U.dist(x, y, W - BR_CX * u, BR_CY * u) < 205 * u + r * 0.6;
  }
  function spawnPart(force) {
    var c = looseCounts();
    var arr = [['s', c.s], ['m', c.m], ['l', c.l]].sort(function (a, b) { return a[1] - b[1] + (U.random() - 0.5) * 0.5; });
    var parts = {};
    var colorFor = function (k) { return k === 's' ? U.randi(0, Art.STAMEN.length - 1) : U.randi(0, Art.LILY.length - 1); };
    parts[arr[0][0]] = colorFor(arr[0][0]);
    if (U.chance(0.32)) parts[arr[1][0]] = colorFor(arr[1][0]);
    var tmp = Pieces.make(parts, 0, 0);
    var spot = freeSpot(tmp.r);
    if (!spot) return null;
    var p = addPiece(parts, spot.x, spot.y);
    p.anim = { type: 'spawn', t: 0, dur: 1.1 };
    p.busy = true;
    for (var i = 0; i < 8; i++) later(i * 0.05, (function (x, y) { return function () { addParticle('bubble', x + U.rand(-1, 1) * p.r * 0.5, y + U.rand(-1, 1) * p.r * 0.5); }; })(spot.x, spot.y));
    later(0.35, function () { Sound.spawn(); addRipple(p.x, p.y, 0.35); });
    return p;
  }
  function spawnTick(dt) {
    spawnT -= dt;
    if (spawnT > 0) return;
    spawnT = 0.85;
    var c = looseCounts();
    var occ = occupancy();
    var want = c.n < 6 && occ < 0.40;
    if (!want && !anyMove()) want = true;
    if (want && pieces.length < 24) spawnPart();
  }

  // ============ 波紋・つぶ ============
  function addRipple(x, y, str) {
    ripples.push({ x: x, y: y, age: 0, str: str });
    if (ripples.length > 10) ripples.shift();
    if (str > 0.3) addParticle('ring', x, y, { str: str });
  }
  function addParticle(type, x, y, o) {
    o = o || {};
    var p = { type: type, x: x, y: y, vx: o.vx || 0, vy: o.vy || 0, life: 0, max: o.max || 1, size: o.size || 6 * u, rot: o.rot || U.rand(0, 6), vr: o.vr || U.rand(-2, 2), col: o.col, str: o.str || 1, v: o.v };
    if (type === 'bubble') { p.max = U.rand(0.5, 0.9); p.size = U.rand(2.5, 6) * u; }
    if (type === 'ring') { p.max = 1.6; }
    parts.push(p);
    if (parts.length > 420) parts.splice(0, parts.length - 420);
    return p;
  }
  function burstSparks(x, y, n, rad, spd) {
    for (var i = 0; i < n; i++) {
      var a = U.rand(0, U.TAU), s = U.rand(0.3, 1) * spd;
      addParticle('spark', x + Math.cos(a) * rad * U.rand(0.2, 1), y + Math.sin(a) * rad * U.rand(0.2, 1), { vx: Math.cos(a) * s, vy: Math.sin(a) * s, max: U.rand(0.6, 1.3), size: U.rand(5, 11) * u });
    }
  }
  function burstPetals(x, y, n, rad, v) {
    for (var i = 0; i < n; i++) {
      var a = U.rand(0, U.TAU), s = U.rand(40, 140) * u;
      addParticle('petal', x + Math.cos(a) * rad * 0.5, y + Math.sin(a) * rad * 0.5, { vx: Math.cos(a) * s, vy: Math.sin(a) * s, max: U.rand(1.2, 2.2), size: U.rand(9, 15) * u, v: v, rot: a + Math.PI / 2, vr: U.rand(-3, 3) });
    }
  }
  function koiAttract(x, y, n, dur) {
    var sorted = koi.slice().sort(function (a, b) { return U.dist(a.x, a.y, x, y) - U.dist(b.x, b.y, x, y); });
    sorted.slice(0, n).forEach(function (k) { k.attract = { x: x, y: y }; k.attractUntil = time + dur; });
  }

  // ============ ステージ（池の時間） ============
  function setStage(n) {
    if (n === stage) return;
    var prev = stage;
    stage = n; stageStart = time;
    envFrom = World.copyEnv(env); envTo = World.ENVS[n]; envT = 0; envDur = n === 4 ? 5 : 4.2;
    Sound.setStage(n);
    Sound.stageUp(n);
    if (n === 1) Sound.dawnBirds();
    if (n === 1) startSweep(-0.15 * W, -0.15 * H);
    else if (n === 2) startSweep(W * 0.45, -0.35 * H);
    else if (n === 3) startSweep(W * 1.15, H * 0.25);
    else if (n === 0 && prev === 4) startSweep(-0.2 * W, H * 0.5, 0.35);
    if (n === 1) { for (var i = 0; i < 26; i++) later(0.3 + i * 0.06, function () { addParticle('mote', U.rand(0, W), U.rand(0, H), { max: U.rand(2, 4), size: U.rand(10, 26) * u, vy: -U.rand(5, 20) * u }); }); }
    stats.stages.push({ stage: n, playT: +playT.toFixed(2), time: +time.toFixed(2) });
    if (n >= 1 && stats.firstBigChange === null) stats.firstBigChange = +playT.toFixed(2);
  }
  function startSweep(x, y, k) {
    sweep.x = x; sweep.y = y; sweep.t = 0; sweep.k = k || 1;
    sweep.r1 = Math.sqrt(W * W + H * H) * 1.35 + U.dist(x, y, W / 2, H / 2) * 0.5;
  }
  function finale(p) {
    finaleOn = true;
    setStage(4);
    Sound.finale();
    Sound.playFinale();
    p.glow = 2.5;
    later(1.5, function () {
      for (var i = 0; i < 20; i++) { var f = World.makeFirefly(W, H); var a = U.rand(0, U.TAU); f.x = p.x + Math.cos(a) * p.r * 1.3; f.y = p.y + Math.sin(a) * p.r * 1.3; f.orbit = { p: p, a: a, r: p.r * U.rand(0.9, 1.4) }; ffs.push(f); }
    });
    later(10, function () { dockPiece(p); finaleOn = false; });
  }
  function dockPiece(p) {
    if (p.dead) return;
    if (p.dragging || p.busy) { later(1.5, function () { dockPiece(p); }); return; }
    var free = deco.docks.filter(function (d) { return !d.used || d.used.dead; });
    var d;
    if (free.length) {
      free.sort(function (a, b) { return U.dist(a.x, a.y, p.x, p.y) - U.dist(b.x, b.y, p.x, p.y); });
      d = free[0];
    } else {
      // いちばん古いものは ゆっくり流れていく
      d = deco.docks[0];
      var old = d.used;
      if (old) { old.anim = { type: 'leave', t: 0, dur: 4, fx: old.x, fy: old.y }; old.leaving = true; }
      deco.docks.push(deco.docks.shift());
    }
    d.used = p;
    p.docked = true; p.dock = d; p.busy = false;
    p.anim = { type: 'dock', t: 0, dur: 2.8, fx: p.x, fy: p.y };
  }
  function newDay() {
    cycle++;
    cycleMax = 1;
    ffs.forEach(function (f) { f.orbit = null; });
    setStage(0);
  }

  // ============ 入力 ============
  function pt(e) { var r = fxCv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function pickPiece(x, y) {
    var best = null, bs = 1e9;
    pieces.forEach(function (p) {
      if (p.dead || p.docked || p.dragging || (p.anim && (p.anim.type === 'slide' || p.anim.type === 'spawn'))) return;
      var d = U.dist(x, y, p.x, p.y);
      var hr = Math.max(p.r * 0.95, 48 * u);
      if (d < hr) { var s = d / hr + (p.tier >= 1 ? 0.15 : 0); if (s < bs) { bs = s; best = p; } }
    });
    return best;
  }
  function onDown(e) {
    e.preventDefault();
    Sound.unlock();
    if (!touched) { touched = true; }
    idle = 0;
    if (hint) { hint = null; }
    hintStreak = 0;
    var q = pt(e);
    try { fxCv.setPointerCapture(e.pointerId); } catch (er) { }
    var p = pickPiece(q.x, q.y);
    var d = { p: p, sx: q.x, sy: q.y, x: q.x, y: q.y, t0: time, moved: false, ox: 0, oy: 0, hist: [{ x: q.x, y: q.y, t: time }], lastRip: { x: q.x, y: q.y }, target: null };
    if (p) {
      d.ox = p.x - q.x; d.oy = p.y - q.y;
      p.wig = 0.6;
    }
    drags[e.pointerId] = d;
  }
  function onMove(e) {
    var d = drags[e.pointerId];
    if (!d) return;
    e.preventDefault();
    var q = pt(e);
    d.x = q.x; d.y = q.y;
    d.hist.push({ x: q.x, y: q.y, t: time });
    if (d.hist.length > 8) d.hist.shift();
    if (!d.moved && U.dist(q.x, q.y, d.sx, d.sy) > 9 * u) {
      d.moved = true;
      if (d.p && !d.p.dead && !d.p.busy) {
        d.p.dragging = true;
        Sound.grab(Pieces.sizeKey(d.p));
        flies.forEach(function (f) { if (f.on === d.p) { f.on = null; f.state = 'fly'; f.t = 0; } });
      } else if (d.p) { d.p = null; }
    }
    idle = 0;
    if (!d.p && d.moved) {
      // 水をなでると波紋
      if (U.dist(q.x, q.y, d.lastRip.x, d.lastRip.y) > 34 * u) {
        addRipple(q.x, q.y, 0.28);
        d.lastRip = { x: q.x, y: q.y };
        koiAttract(q.x, q.y, 2, 2.5);
      }
    }
  }
  function onUp(e) {
    Sound.unlock();
    var d = drags[e.pointerId];
    if (!d) return;
    e.preventDefault();
    delete drags[e.pointerId];
    idle = 0;
    var q = pt(e);
    var p = d.p;
    if (p && !p.dead) {
      if (!d.moved || !p.dragging) { tapPiece(p); return; }
      p.dragging = false;
      p.x = q.x + d.ox; p.y = q.y + d.oy;
      var tgt = findTarget(p);
      if (tgt) { startCombine(p, tgt); }
      else {
        // 投げると すーっと すべる
        var h = d.hist, a = h[0], b = h[h.length - 1], dtm = Math.max(0.016, b.t - a.t);
        var vx = (b.x - a.x) / dtm, vy = (b.y - a.y) / dtm, vm = Math.sqrt(vx * vx + vy * vy), cap = 520 * u;
        if (vm > cap) { vx *= cap / vm; vy *= cap / vm; }
        p.vx = vx * 0.45; p.vy = vy * 0.45;
        addRipple(p.x, p.y, 0.55 + p.r / (300 * u));
        Sound.drop(p.r > 80 * u);
        stats.drops++;
      }
      return;
    }
    if (!d.moved) tapWater(q.x, q.y);
  }
  function onCancel(e) {
    var d = drags[e.pointerId];
    if (!d) return;
    delete drags[e.pointerId];
    if (d.p) { d.p.dragging = false; addRipple(d.p.x, d.p.y, 0.4); }
  }
  function tapPiece(p) {
    stats.taps++;
    p.wig = 1;
    Sound.tapPiece(p.tier, Pieces.sizeKey(p));
    burstSparks(p.x, p.y, p.tier >= 1 ? 10 : 5, p.r * 0.8, 60 * u);
    addRipple(p.x, p.y, 0.3);
    if (p.tier >= 1) p.glow = Math.max(p.glow, 0.7);
  }
  function tapWater(x, y) {
    stats.taps++;
    // 鯉をさわった？
    for (var i = 0; i < koi.length; i++) {
      var k = koi[i];
      for (var j = 0; j < k.pts.length; j += 3) {
        if (U.dist(x, y, k.pts[j].x, k.pts[j].y) < 34 * u) {
          k.darting = 1.0; k.heading += Math.PI * 0.8; k.tx = k.x + Math.cos(k.heading) * 300 * u; k.ty = k.y + Math.sin(k.heading) * 300 * u; k.retarget = 2;
          k.attract = null;
          Sound.koi(); addRipple(x, y, 0.7); burstSparks(x, y, 4, 10 * u, 40 * u);
          return;
        }
      }
    }
    for (var f = 0; f < flies.length; f++) {
      if (U.dist(x, y, flies[f].x, flies[f].y) < 40 * u) { flies[f].on = null; flies[f].state = 'fly'; flies[f].t = 0; flies[f].vy -= 120 * u; Sound.tapWater(); return; }
    }
    var dock = pieces.filter(function (p) { return p.docked && U.dist(x, y, p.x, p.y) < p.r * 0.5; })[0];
    if (dock) { Sound.tapPiece(3, 'l'); burstSparks(dock.x, dock.y, 14, dock.r * 0.4, 80 * u); dock.glow = 1; return; }
    Sound.tapWater();
    addRipple(x, y, 0.75);
    koiAttract(x, y, 2, 4);
    for (var b = 0; b < 4; b++) addParticle('bubble', x + U.rand(-12, 12) * u, y + U.rand(-12, 12) * u);
  }
  function snapDist(p, q) { return Math.max(q.r, p.r) * 0.78 + 30 * u; }
  function findTarget(p) {
    var best = null, bs = 1;
    pieces.forEach(function (q) {
      if (q === p || q.dead || q.dragging || q.busy || q.docked) return;
      if (!Pieces.canCombine(p, q)) return;
      var s = U.dist(p.x, p.y, q.x, q.y) / snapDist(p, q);
      if (s < bs) { bs = s; best = q; }
    });
    return best;
  }
  function startCombine(a, b) {
    a.busy = true; b.busy = true;
    a.anim = { type: 'slide', t: 0, dur: 0.16, fx: a.x, fy: a.y, b: b };
  }
  function resolveCombine(a, b) {
    a.busy = false; b.busy = false;
    if (a.dead || b.dead) return;
    if (Pieces.canNest(a, b)) {
      var added = [];
      ['l', 'm', 's'].forEach(function (k) { if (a.parts[k] >= 0) { b.parts[k] = a.parts[k]; added.push(k); } });
      removePiece(a);
      stats.nests++;
      if (Pieces.mask(b) === 7) {
        b.tier = 1;
        Pieces.updateRadius(b);
        b.anim = { type: 'bloom', t: 0, dur: 1.7 };
        b.glow = 1.4;
        Sound.nest(added);
        later(0.15, Sound.bloom);
        stats.blooms++;
        if (stats.firstBloom === null) stats.firstBloom = +playT.toFixed(2);
        later(0.35, function () {
          burstSparks(b.x, b.y, 22, b.r * 0.6, 120 * u);
          burstPetals(b.x, b.y, 8, b.r, Art.LILY[b.parts.l]);
          addRipple(b.x, b.y, 1.0);
        });
        koiAttract(b.x, b.y, 2, 5);
      } else {
        Pieces.updateRadius(b);
        b.anim = { type: 'nest', t: 0, dur: 0.5 };
        Sound.nest(added);
        burstSparks(b.x, b.y, 8, b.r * 0.5, 70 * u);
        addRipple(b.x, b.y, 0.55);
      }
      return;
    }
    if (Pieces.canMerge(a, b)) {
      var nt = b.tier + 1;
      if (nt === 2) b.ext.c2 = a.parts.l;
      if (nt === 4) {
        var cs = [a.parts.l, b.parts.l, a.parts.m, b.parts.m, a.ext.c2, b.ext.c2].filter(function (c) { return c >= 0; });
        b.ext.c4 = cs.length ? cs : [0, 1, 2];
      }
      var vA = Art.LILY[a.parts.l];
      b.tier = nt;
      Pieces.updateRadius(b);
      removePiece(a);
      b.anim = { type: 'merge', t: 0, dur: 1.9, tier: nt };
      b.glow = 1.8;
      Sound.merge(nt);
      stats.merges++;
      stats.maxTier = Math.max(stats.maxTier, nt);
      if (stats.firstMerge === null) stats.firstMerge = +playT.toFixed(2);
      burstPetals(b.x, b.y, 16, b.r * 0.6, vA);
      later(0.45, function () { burstSparks(b.x, b.y, 34, b.r * 0.9, 160 * u); addRipple(b.x, b.y, 1.6); });
      koiAttract(b.x, b.y, 4, 6);
      // まわりを そっと押しひろげる
      pieces.forEach(function (q) {
        if (q === b || q.docked || q.dragging) return;
        var dx = q.x - b.x, dy = q.y - b.y, dd = Math.sqrt(dx * dx + dy * dy) || 1;
        if (dd < b.r + q.r + 40 * u) { q.vx += dx / dd * 120 * u; q.vy += dy / dd * 120 * u; }
      });
      if (nt > cycleMax) cycleMax = nt;
      if (nt === 5) later(1.6, function () { finale(b); });
      else later(1.1, function () { if (nt - 1 > stage) setStage(stage + 1); });
    }
  }

  // ============ ヒントの手 ============
  function bestMove() {
    var best = null, bs = -1e9;
    for (var i = 0; i < pieces.length; i++) for (var j = 0; j < pieces.length; j++) {
      if (i === j) continue;
      var a = pieces[i], b = pieces[j];
      if (a.busy || b.busy || a.dragging || b.dragging || a.docked || b.docked) continue;
      if (a.anim && a.anim.type === 'spawn') continue;
      if (b.anim && b.anim.type === 'spawn') continue;
      if (!Pieces.canCombine(a, b)) continue;
      var sc = 0;
      if (Pieces.canNest(a, b)) {
        sc = (Pieces.mask(a) | Pieces.mask(b)) === 7 ? 100 : 50;
        if (a.r > b.r) sc -= 8; // 小さいほうを大きいほうへ
      } else sc = 92 + a.tier;
      sc -= U.dist(a.x, a.y, b.x, b.y) / W * 30;
      if (sc > bs) { bs = sc; best = { a: a, b: b }; }
    }
    return best;
  }
  function updateHint(dt) {
    var dragging = Object.keys(drags).length > 0;
    if (dragging) { hint = null; idle = 0; return; }
    idle += dt;
    if (Q.nohint) return;
    if (hint) {
      hint.t += dt;
      if (hint.a.dead || hint.b.dead || hint.a.dragging || hint.b.dragging) { hint = null; return; }
      if (hint.t > 2.7) { hint = null; hintStreak++; idle = hintStreak >= 3 ? -8 : (hintCount < 3 ? 2.0 : 0.5); }
      return;
    }
    var th = hintCount === 0 ? 1.5 : 5.0;
    if (idle > th) {
      var m = bestMove();
      if (m) { hint = { a: m.a, b: m.b, t: 0 }; hintCount++; }
      else idle = th - 1;
    }
  }

  // ============ 更新 ============
  function update(dt) {
    time += dt;
    if (touched) playT += dt;
    for (var i = pending.length - 1; i >= 0; i--) {
      if (time >= pending[i].t) { var f = pending[i].fn; pending.splice(i, 1); try { f(); } catch (er) { console.error(er); } }
    }
    envT = Math.min(1, envT + dt / envDur);
    env = World.lerpEnv(envFrom, envTo, U.easeInOutCubic(envT));
    if (sweep.t >= 0) {
      sweep.t += dt;
      var st = sweep.t / sweep.dur;
      sweep.r = U.easeInOutCubic(st) * sweep.r1;
      sweep.i = Math.sin(Math.min(1, st) * Math.PI) * sweep.k;
      if (st >= 1) { sweep.t = -1; sweep.i = 0; }
    }
    // 日の出は 遊び始めて50秒までに 必ず来る（ふつうは もっと早く、花を2つ重ねたとき）
    if (stage === 0) {
      var since = time - stageStart;
      if ((cycle === 0 && touched && playT > 50) || (cycle === 0 && !touched && time > 55) || (cycle > 0 && since > 30)) setStage(1);
    }
    if (stage === 4 && !finaleOn && time - stageStart > 42) newDay();

    updateDrags(dt);
    updatePieces(dt);
    physics(dt);
    updateCreatures(dt);
    updateParticles(dt);
    for (var r = ripples.length - 1; r >= 0; r--) { ripples[r].age += dt; if (ripples[r].age > 4) ripples.splice(r, 1); }
    updateHint(dt);
    spawnTick(dt);
    Sound.update();
    // 灯籠のゆらぎ
    deco.lanterns.forEach(function (l, i) { l.flick = 0.85 + 0.15 * (U.noise1(time * 3 + i * 10) * 0.5 + 0.5); });
    deco.irises.forEach(function (f) {
      var target = env.iris > 0.5 || stage >= 2 ? 1 : 0;
      if (target && f.bloom < 1) { f.wait = (f.wait || 0) + dt; if (f.wait > f.delay) f.bloom = Math.min(1, f.bloom + dt * 0.8); }
      if (!target) { f.bloom = Math.max(0, f.bloom - dt * 0.3); f.wait = 0; }
    });
  }

  // つかんでいる輪は 指についてくる。入れられる相手の近くでは 少し吸いよせられる
  function updateDrags(dt) {
    for (var id in drags) {
      var d = drags[id];
      if (!d.p || !d.p.dragging) continue;
      var p = d.p;
      // 指で かくれないように、つかんだ位置のずれを すこしずつ減らす
      var k = Math.exp(-dt * 2.5);
      d.ox *= k; d.oy = d.oy * k + (-14 * u) * (1 - k);
      var tx = d.x + d.ox, ty = d.y + d.oy;
      var tgt = findTarget(p);
      d.target = tgt;
      if (tgt) {
        var pull = 0.22 * (1 - U.clamp(U.dist(tx, ty, tgt.x, tgt.y) / snapDist(p, tgt), 0, 1));
        tx += (tgt.x - tx) * pull; ty += (tgt.y - ty) * pull;
      }
      var f = Math.min(1, dt * 28);
      p.x += (tx - p.x) * f; p.y += (ty - p.y) * f;
      p.vx = 0; p.vy = 0;
    }
  }

  function updatePieces(dt) {
    for (var i = pieces.length - 1; i >= 0; i--) {
      var p = pieces[i];
      if (!p) continue;
      p.wig = Math.max(0, p.wig - dt * 1.6);
      p.glow = Math.max(0, p.glow - dt * 0.6);
      p.lift += ((p.dragging ? 1 : 0) - p.lift) * Math.min(1, dt * 12);
      if (p.tier >= 1 && !p.dragging && U.chance(dt * (0.35 + p.tier * 0.12))) {
        var sa = U.rand(0, U.TAU), sr = p.r * U.rand(0.2, 0.75) * (p.docked ? p.scale : 1);
        addParticle('spark', p.x + Math.cos(sa) * sr, p.y + Math.sin(sa) * sr, { max: U.rand(0.5, 0.9), size: U.rand(4, 8) * u });
      }
      var a = p.anim;
      if (!a) continue;
      a.t += dt;
      var t = Math.min(1, a.t / a.dur);
      if (a.type === 'slide') {
        var e = U.easeOutCubic(t);
        p.x = U.lerp(a.fx, a.b.x, e); p.y = U.lerp(a.fy, a.b.y, e);
        if (t >= 1) { p.anim = null; resolveCombine(p, a.b); }
        continue;
      }
      if (a.type === 'spawn' && a.t > a.dur * 0.4) p.busy = false;
      if (a.type === 'dock') {
        var e2 = U.easeInOutCubic(t);
        p.x = U.lerp(a.fx, p.dock.x, e2); p.y = U.lerp(a.fy, p.dock.y, e2);
        p.scale = U.lerp(1, 0.5, e2);
      }
      if (a.type === 'leave') {
        p.x = a.fx + t * t * 600 * u; p.y = a.fy + t * 40 * u; p.alpha = 1 - t;
        if (t >= 1) { removePiece(p); continue; }
      }
      if (t >= 1) { if (a.type === 'merge') { p.spriteInner = null; p.spriteRing = null; } p.anim = null; }
    }
  }

  function physics(dt) {
    var n = pieces.length;
    for (var i = 0; i < n; i++) {
      var p = pieces[i];
      if (p.dragging || p.docked || (p.anim && p.anim.type === 'slide')) continue;
      p.vx += U.noise1(time * 0.13 + p.seed * 0.01, 1) * 7 * u * dt;
      p.vy += U.noise1(time * 0.11 + p.seed * 0.01, 2) * 7 * u * dt;
      var over = pondSdf(p.x, p.y) + p.r * 0.78 + 12 * u;
      if (over > 0) { var gr = pondGrad(p.x, p.y); p.vx -= gr[0] * over * 6 * dt; p.vy -= gr[1] * over * 6 * dt; if (over > 30 * u) { p.x -= gr[0] * (over - 30 * u) * Math.min(1, dt * 4); p.y -= gr[1] * (over - 30 * u) * Math.min(1, dt * 4); } }
      if (!p.docked && inBranch(p.x, p.y, p.r)) { var bx = p.x - (W - BR_CX * u), by = p.y - BR_CY * u, bl = Math.sqrt(bx * bx + by * by) || 1; p.vx += bx / bl * 200 * u * dt; p.vy += by / bl * 200 * u * dt; }
      var damp = Math.exp(-1.5 * dt);
      p.vx *= damp; p.vy *= damp;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt;
      // 画面の外へは出さない
      p.x = U.clamp(p.x, pond.l * 0.6, W - pond.r * 0.6);
      p.y = U.clamp(p.y, pond.t * 0.6, H - pond.b * 0.6);
    }
    for (var a = 0; a < n; a++) {
      var A = pieces[a];
      if (A.dragging || (A.anim && A.anim.type === 'slide')) continue;
      for (var b = a + 1; b < n; b++) {
        var B = pieces[b];
        if (B.dragging || (B.anim && B.anim.type === 'slide')) continue;
        if (A.docked && B.docked) continue;
        var ra = A.docked ? A.r * A.scale : A.r;
        var rb = B.docked ? B.r * B.scale : B.r;
        var dx = B.x - A.x, dy = B.y - A.y, d = Math.sqrt(dx * dx + dy * dy) || 0.01;
        var minD = (ra + rb) * 0.84;
        if (d < minD) {
          var ov = (minD - d);
          var ma = A.docked ? 0 : ra * ra, mb = B.docked ? 0 : rb * rb;
          var wa = mb / (ma + mb + 1e-6), wb = ma / (ma + mb + 1e-6);
          if (A.docked) { wa = 0; wb = 1; }
          if (B.docked) { wb = 0; wa = 1; }
          var nx = dx / d, ny = dy / d;
          var k = Math.min(1, dt * 6);
          A.x -= nx * ov * wa * k; A.y -= ny * ov * wa * k;
          B.x += nx * ov * wb * k; B.y += ny * ov * wb * k;
          A.vx -= nx * ov * wa * 2 * dt * 10; A.vy -= ny * ov * wa * 2 * dt * 10;
          B.vx += nx * ov * wb * 2 * dt * 10; B.vy += ny * ov * wb * 2 * dt * 10;
        }
      }
    }
  }

  function updateCreatures(dt) {
    var e = World.ENVS[stage];
    // 鯉
    popT -= dt;
    var koiTarget = Math.min(7, e.koi);
    if (koi.length < koiTarget && popT <= 0) {
      var kinds = [0, 1, 2, 3, 4, 5, 6, 7];
      var used = koi.map(function (k) { return k.kind; });
      var free = kinds.filter(function (k) { return used.indexOf(k) < 0; });
      var kk = World.makeKoi(U.rand(pond.x0, pond.x1), U.rand(pond.y0, pond.y1), free.length ? U.pick(free) : U.randi(0, 7), u);
      koi.push(kk);
      popT = 1.6;
    }
    koi.forEach(function (k) { World.updateKoi(k, dt, pond, time, u, pondSdf); });
    // チョウ
    var fTarget = e.flies;
    var activeF = flies.filter(function (f) { return !f.leaving; });
    if (activeF.length < fTarget && popT <= 0.8) { flies.push(World.makeButterfly(W, H, u)); popT = 1.6; }
    if (activeF.length > fTarget) activeF[0].leaving = true;
    for (var i = flies.length - 1; i >= 0; i--) {
      var f = flies[i];
      f.t += dt;
      f.life += dt;
      if (f.on && (f.on.dead || f.on.dragging)) { f.on = null; f.state = 'fly'; }
      if (f.state === 'rest' && f.on) {
        var ca = Math.cos(f.on.rot - f.rot0), sa = Math.sin(f.on.rot - f.rot0);
        f.x = f.on.x + f.ox * ca - f.oy * sa; f.y = f.on.y + f.ox * sa + f.oy * ca;
        f.flap += dt * 1.2;
        if (f.t > f.restFor || f.leaving) { f.state = 'fly'; f.on = null; f.t = 0; }
        continue;
      }
      if (f.leaving) { f.tx = f.x < W / 2 ? -100 : W + 100; f.ty = -100; }
      else if (f.t > 3.5 || U.dist(f.x, f.y, f.tx, f.ty) < 20 * u) {
        f.t = 0;
        var blooms = pieces.filter(function (p) { return p.tier >= 1 && !p.dragging && !p.dead; });
        if (blooms.length && U.chance(0.6) && f.life > 3) {
          var p = U.pick(blooms);
          f.target = p;
          var a = U.rand(0, U.TAU), rr = p.r * U.rand(0.1, 0.4) * (p.docked ? p.scale : 1);
          f.tox = Math.cos(a) * rr; f.toy = Math.sin(a) * rr;
          f.tx = p.x + f.tox; f.ty = p.y + f.toy;
        } else { f.target = null; f.tx = U.rand(W * 0.1, W * 0.9); f.ty = U.rand(H * 0.1, H * 0.9); }
      }
      if (f.target && !f.target.dead && !f.leaving) {
        f.tx = f.target.x + f.tox; f.ty = f.target.y + f.toy;
        if (U.dist(f.x, f.y, f.tx, f.ty) < 10 * u && !f.target.dragging) {
          f.state = 'rest'; f.on = f.target; f.rot0 = f.on.rot; f.ox = f.x - f.on.x; f.oy = f.y - f.on.y; f.t = 0; f.restFor = U.rand(4, 9); f.target = null;
          continue;
        }
      }
      var dx = f.tx - f.x, dy = f.ty - f.y, dl = Math.sqrt(dx * dx + dy * dy) || 1;
      f.vx += (dx / dl * 90 * u - f.vx) * dt * 1.6 + Math.sin(time * 7 + i) * 40 * u * dt;
      f.vy += (dy / dl * 90 * u - f.vy) * dt * 1.6 + Math.cos(time * 5.3 + i) * 60 * u * dt;
      f.x += f.vx * dt; f.y += f.vy * dt;
      f.ang += U.angDiff(f.ang, Math.atan2(f.vy, f.vx) + Math.PI / 2) * Math.min(1, dt * 4);
      f.flap += dt * 13;
      if (f.leaving && (f.x < -80 || f.x > W + 80 || f.y < -80 || f.y > H + 80)) flies.splice(i, 1);
    }
    // トンボ
    var dTarget = e.dflies;
    var activeD = dflies.filter(function (d) { return !d.leaving; });
    if (activeD.length < dTarget && popT <= 0.4) { dflies.push(World.makeDragonfly(W, H, u, e.dtype)); popT = 1.6; }
    if (activeD.length > dTarget) activeD[0].leaving = true;
    activeD.forEach(function (d) { if (d.type !== e.dtype && activeD.length >= dTarget) d.leaving = true; });
    for (var j = dflies.length - 1; j >= 0; j--) {
      var d = dflies[j];
      d.t += dt;
      if (d.mode === 'hover') {
        d.x += Math.sin(time * 9 + j) * 6 * u * dt; d.y += Math.cos(time * 7 + j) * 6 * u * dt;
        if (d.t > d.hold) {
          d.mode = 'dart'; d.t = 0; d.sx = d.x; d.sy = d.y;
          if (d.leaving) { d.tx = d.x < W / 2 ? -150 : W + 150; d.ty = U.rand(0, H); }
          else { d.tx = U.rand(W * 0.1, W * 0.9); d.ty = U.rand(H * 0.12, H * 0.88); }
          d.ang = Math.atan2(d.ty - d.y, d.tx - d.x) + Math.PI / 2;
        }
      } else {
        if (d.t === dt) { d.sx = d.x; d.sy = d.y; }
        var dur = Math.max(0.35, U.dist(d.sx, d.sy, d.tx, d.ty) / (520 * u));
        var tt = Math.min(1, d.t / dur), ee = U.easeInOutCubic(tt);
        d.x = U.lerp(d.sx, d.tx, ee); d.y = U.lerp(d.sy, d.ty, ee);
        if (tt >= 1) { d.mode = 'hover'; d.t = 0; d.hold = U.rand(1.2, 3.2); }
      }
      if (d.leaving && (d.x < -100 || d.x > W + 100)) dflies.splice(j, 1);
    }
    // ホタル
    var ffTarget = e.fire;
    var activeFF = ffs.filter(function (f) { return !f.leaving; });
    if (activeFF.length < ffTarget) { if (U.chance(dt * 8)) ffs.push(World.makeFirefly(W, H)); }
    if (activeFF.length > ffTarget) activeFF[0].leaving = true;
    for (var k = ffs.length - 1; k >= 0; k--) {
      var ff = ffs[k];
      ff.ph += dt * ff.sp;
      ff.a = ff.leaving ? Math.max(0, ff.a - dt * 0.4) : Math.min(1, ff.a + dt * 0.3);
      if (ff.orbit && !ff.orbit.p.dead) {
        ff.orbit.a += dt * 0.35;
        var op = ff.orbit.p, orr = ff.orbit.r * (op.docked ? op.scale : 1);
        ff.x += (op.x + Math.cos(ff.orbit.a) * orr - ff.x) * Math.min(1, dt * 1.5);
        ff.y += (op.y + Math.sin(ff.orbit.a) * orr - ff.y) * Math.min(1, dt * 1.5);
      } else {
        ff.vx += U.noise1(time * 0.4 + k * 3.1, 5) * 30 * u * dt;
        ff.vy += U.noise1(time * 0.4 + k * 2.3, 6) * 30 * u * dt;
        ff.vx *= Math.exp(-dt * 0.8); ff.vy *= Math.exp(-dt * 0.8);
        ff.x += ff.vx * dt; ff.y += ff.vy * dt;
        if (ff.x < 0) ff.vx += 20 * u * dt; if (ff.x > W) ff.vx -= 20 * u * dt;
        if (ff.y < 0) ff.vy += 20 * u * dt; if (ff.y > H) ff.vy -= 20 * u * dt;
      }
      if (ff.leaving && ff.a <= 0) ffs.splice(k, 1);
    }
  }

  function updateParticles(dt) {
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.life += dt;
      if (p.life >= p.max) { if (p.type === 'bubble') addParticle('pop', p.x, p.y, { max: 0.35, size: p.size }); parts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.type === 'spark') { p.vx *= Math.exp(-dt * 2.5); p.vy *= Math.exp(-dt * 2.5); }
      if (p.type === 'petal') { p.vx *= Math.exp(-dt * 1.8); p.vy *= Math.exp(-dt * 1.8); }
      if (p.type === 'mote') { p.vx += Math.sin(p.life * 2 + i) * 4 * u * dt; }
    }
  }

  // ============ 描画 ============
  function pieceScale(p) {
    var s = p.scale * (1 + p.lift * 0.09);
    var a = p.anim;
    if (a) {
      var t = Math.min(1, a.t / a.dur);
      if (a.type === 'spawn') s *= t < 0.35 ? 0.5 : U.lerp(0.55, 1, U.easeOutBack((t - 0.35) / 0.65));
      if (a.type === 'nest') s *= 1 + 0.14 * Math.sin(t * Math.PI * 3) * (1 - t);
      if (a.type === 'bloom') s *= 1 + 0.10 * Math.sin(Math.min(1, t * 1.3) * Math.PI);
      if (a.type === 'merge') s *= 1 + 0.06 * Math.sin(t * Math.PI);
    }
    if (p.wig > 0) s *= 1 + 0.05 * Math.sin(p.wig * 22) * p.wig;
    return s;
  }
  function pieceAlpha(p) {
    var a = p.anim, al = p.alpha;
    if (a && a.type === 'spawn') { var t = a.t / a.dur; al *= t < 0.35 ? 0 : U.smooth((t - 0.35) / 0.4); }
    return al;
  }
  function drawPieceShadow(c, p) {
    var sp = Pieces.sprite(p);
    var s = pieceScale(p), al = pieceAlpha(p);
    if (al <= 0.01) return;
    var off = 1 + p.lift * 2.4;
    var dx = env.shadow[0] * u * off, dy = env.shadow[1] * u * off;
    var R = sp.R * s * (1 + p.lift * 0.12);
    c.globalAlpha = env.shadow[2] * al * (1 - p.lift * 0.35);
    c.drawImage(sp.shadow, p.x + dx - R, p.y + dy - R, R * 2, R * 2);
    c.globalAlpha = 1;
  }
  function drawPiece(c, p) {
    var al = pieceAlpha(p);
    if (al <= 0.01) return;
    var s = pieceScale(p);
    var rot = p.rot + (p.wig > 0 ? Math.sin(p.wig * 18) * 0.08 * p.wig : 0) + p.lift * 0.05;
    var a = p.anim, t = a ? Math.min(1, a.t / a.dur) : 1;
    c.save();
    c.globalAlpha = al;
    c.translate(p.x, p.y);
    c.rotate(rot);
    c.scale(s, s);
    if (a && a.type === 'bloom' && t < 0.9) {
      // つぼみが ひらく
      var open = t < 0.22 ? 1 - 0.55 * (t / 0.22) : 0.45 + 0.55 * U.easeOutBack((t - 0.22) / 0.68);
      c.rotate((1 - Math.min(1, t * 1.2)) * -0.5);
      Pieces.drawLayers(c, p, { open: open, padScale: U.easeOutBack(U.clamp((t - 0.15) / 0.6, 0, 1)) });
    } else if (a && a.type === 'merge') {
      var sps = Pieces.splitSprites(p);
      c.drawImage(sps.inner.c, -sps.inner.R, -sps.inner.R, sps.inner.R * 2, sps.inner.R * 2);
      // 新しい大きな輪が ぐるりと広がる
      var g = t < 0.18 ? 0 : U.easeOutBack((t - 0.18) / 0.82);
      if (g > 0) {
        c.save();
        c.globalAlpha = al * Math.min(1, (t - 0.18) * 4);
        c.rotate((1 - g) * -1.2);
        var rs = 0.35 + 0.65 * g;
        c.scale(rs, rs);
        c.globalCompositeOperation = 'destination-over';
        c.drawImage(sps.ring.c, -sps.ring.R, -sps.ring.R, sps.ring.R * 2, sps.ring.R * 2);
        c.restore();
      }
    } else {
      var sp = Pieces.sprite(p);
      c.drawImage(sp.c, -sp.R, -sp.R, sp.R * 2, sp.R * 2);
    }
    c.restore();
  }

  function render() {
    // 1) 水（WebGL）
    var lan = deco.lanterns.map(function (l) { return { x: l.x, y: l.y + l.R * 0.2, r: 190 * u, i: env.lantern * (l.flick || 1) * 0.55 }; });
    var envR = {};
    for (var key in env) envR[key] = env[key];
    envR.moonPos = [env.moonPos[0] * W, env.moonPos[1] * H];
    Water.render(time, envR, ripples, lan, sweep);

    var c = ctx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    if (!Water.ok()) drawFallbackWater(c);

    // 2) 水の中（影・鯉・あわ）
    if (deco.branchShadow) {
      var bb = deco.branchBox, sw = Math.sin(time * 0.5) * 0.012;
      c.save();
      c.globalAlpha = 0.22 * Math.min(1, env.shadow[2] * 3.5);
      c.translate(W + 20 * u, -18 * u); c.rotate(sw); c.translate(-(W + 20 * u), 18 * u);
      c.drawImage(deco.branchShadow, bb.x + env.shadow[0] * u * 3.2, bb.y + env.shadow[1] * u * 3.2, bb.w, bb.h);
      c.restore();
    }
    var order = pieces.slice().sort(function (a, b) { return (a.dragging - b.dragging) || (b.docked - a.docked) || (b.r - a.r); });
    order.forEach(function (p) { drawPieceShadow(c, p); });
    // 鯉の影
    var kt = env.koiTint, ktc = [kt[0], kt[1], kt[2]];
    koi.forEach(function (k) {
      c.globalAlpha = 0.16 * k.alpha * Math.min(1, env.shadow[2] * 3);
      c.fillStyle = '#002018';
      for (var i = 1; i < k.pts.length - 2; i += 2) {
        var p = k.pts[i];
        c.beginPath(); c.arc(p.x + env.shadow[0] * u * 0.55, p.y + env.shadow[1] * u * 0.55, k.len * 0.085 * (1 - i / k.pts.length * 0.6), 0, U.TAU); c.fill();
      }
    });
    c.globalAlpha = 1;
    koi.forEach(function (k) {
      c.globalAlpha = 0.92 * k.alpha;
      Art.koi(c, k, ktc, kt[3]);
    });
    c.globalAlpha = 1;
    // あわ・波紋
    parts.forEach(function (p) {
      var t = p.life / p.max;
      if (p.type === 'bubble') {
        c.strokeStyle = 'rgba(230,250,255,' + (0.6 * (1 - t * 0.5)).toFixed(3) + ')';
        c.lineWidth = Math.max(0.8, 1.2 * u);
        c.beginPath(); c.arc(p.x, p.y, p.size * (0.5 + t * 0.6), 0, U.TAU); c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.55)';
        c.beginPath(); c.arc(p.x - p.size * 0.25, p.y - p.size * 0.25, p.size * 0.18, 0, U.TAU); c.fill();
      } else if (p.type === 'pop') {
        c.strokeStyle = 'rgba(230,250,255,' + (0.5 * (1 - t)).toFixed(3) + ')';
        c.lineWidth = 1 * u;
        c.beginPath(); c.arc(p.x, p.y, p.size * (1 + t * 2.5), 0, U.TAU); c.stroke();
      } else if (p.type === 'ring') {
        var rr = t * 230 * u * Math.sqrt(p.str);
        c.strokeStyle = 'rgba(235,250,255,' + (0.30 * (1 - t) * Math.min(1, p.str)).toFixed(3) + ')';
        c.lineWidth = (2.2 - t * 1.6) * u;
        c.beginPath(); c.arc(p.x, p.y, rr, 0, U.TAU); c.stroke();
        if (rr > 30 * u) { c.beginPath(); c.arc(p.x, p.y, rr * 0.72, 0, U.TAU); c.strokeStyle = 'rgba(235,250,255,' + (0.16 * (1 - t) * Math.min(1, p.str)).toFixed(3) + ')'; c.stroke(); }
      }
    });
    // チョウ・トンボの影
    // （影は本体のすぐそばに うすく。はなれすぎると なぞの物体に見えるため）
    var sdx = U.clamp(env.shadow[0], -7, 7) * u, sdy = U.clamp(env.shadow[1], -7, 7) * u;
    c.fillStyle = 'rgba(0,25,20,0.09)';
    flies.forEach(function (f) { var h = f.state === 'rest' ? 0.4 : 1.6; c.beginPath(); c.ellipse(f.x + sdx * h, f.y + sdy * h, 14 * f.s * Math.abs(Math.cos(f.flap)) + 3, 8 * f.s, f.ang, 0, U.TAU); c.fill(); });
    dflies.forEach(function (d) { c.beginPath(); c.ellipse(d.x + sdx * 1.6, d.y + sdy * 1.6, 3 * d.s, 18 * d.s, d.ang + Math.PI / 2, 0, U.TAU); c.fill(); });

    // 3) 水面より上（あとで光の色をかぶせる）
    var s = sctx;
    s.setTransform(dpr, 0, 0, dpr, 0, 0);
    s.globalCompositeOperation = 'source-over';
    s.clearRect(0, 0, W, H);
    if (deco.bank) s.drawImage(deco.bank, 0, 0, W, H);
    deco.irises.forEach(function (f) { Art.irisFlower(s, f.x, f.y, u * 1.1, f.bloom, f.rot); });
    deco.lanterns.forEach(function (l) {
      var R = deco.lanternR * (l.R / (50 * u));
      s.drawImage(deco.lanternCv, l.x - R * 1.3, l.y - R * 1.3, R * 2.6, R * 2.6);
    });
    order.forEach(function (p) { drawPiece(s, p); });
    parts.forEach(function (p) {
      if (p.type !== 'petal') return;
      var t = p.life / p.max;
      s.save(); s.globalAlpha = 1 - t; s.translate(p.x, p.y); s.rotate(p.rot);
      Art.drawPetal(s, p.size, p.size * 0.55, p.v || Art.LILY[0], 1, false);
      s.restore();
    });
    flies.forEach(function (f) { Art.butterfly(s, f.x, f.y, f.ang, f.flap, f.type, f.s); });
    dflies.forEach(function (d) { Art.dragonfly(s, d.x, d.y, d.ang, time, d.type, d.s); });
    if (deco.branch) {
      var bb2 = deco.branchBox, sw2 = Math.sin(time * 0.5) * 0.012;
      s.save();
      s.translate(W + 20 * u, -18 * u); s.rotate(sw2); s.translate(-(W + 20 * u), 18 * u);
      s.drawImage(deco.branch, bb2.x, bb2.y, bb2.w, bb2.h);
      s.restore();
    }
    var tn = env.tint;
    if (tn[3] > 0.005) {
      s.globalCompositeOperation = 'source-atop';
      s.fillStyle = 'rgba(' + Math.round(tn[0]) + ',' + Math.round(tn[1]) + ',' + Math.round(tn[2]) + ',' + tn[3].toFixed(3) + ')';
      s.fillRect(0, 0, W, H);
      s.globalCompositeOperation = 'source-over';
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(surfCv, 0, 0);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 4) 光（足し算）
    c.globalCompositeOperation = 'lighter';
    // 灯籠
    deco.lanterns.forEach(function (l) {
      var k = env.lantern * (l.flick || 1);
      if (k > 0.01) { Art.glow(c, l.x, l.y, l.R * 2.6, [255, 170, 80], 0.42 * k); Art.glow(c, l.x, l.y, l.R * 1.35, [255, 210, 140], 0.35 * k); }
    });
    // 夜の睡蓮と、咲いた花の光
    pieces.forEach(function (p) {
      var g = p.glow + (p.tier >= 1 ? env.lilyGlow * (0.75 + 0.25 * Math.sin(time * 1.3 + p.id)) : 0);
      if (g > 0.01) Art.glow(c, p.x, p.y, p.r * (1.1 + Math.min(1, p.glow) * 0.35) * (p.docked ? p.scale : 1), env.lilyGlow > 0.5 ? [200, 230, 255] : [255, 236, 170], Math.min(0.55, g * 0.32));
    });
    // つかんでいる輪が入れられる相手を光らせる
    for (var id in drags) {
      var d = drags[id];
      if (!d.p || !d.p.dragging) continue;
      var best = findTarget(d.p);
      pieces.forEach(function (q) {
        if (q === d.p || q.dead || q.dragging || q.busy || q.docked || !Pieces.canCombine(d.p, q)) return;
        var pulse = 0.5 + 0.5 * Math.sin(time * 6);
        var strong = q === best;
        Art.glow(c, q.x, q.y, q.r * (strong ? 1.45 : 1.25), strong ? [255, 230, 140] : [200, 240, 255], strong ? 0.45 + 0.2 * pulse : 0.16 + 0.1 * pulse);
        c.strokeStyle = strong ? 'rgba(255,245,200,' + (0.55 + 0.35 * pulse).toFixed(3) + ')' : 'rgba(220,245,255,' + (0.22 + 0.15 * pulse).toFixed(3) + ')';
        c.lineWidth = (strong ? 4 : 2.5) * u;
        c.beginPath(); c.arc(q.x, q.y, q.r * (strong ? 1.04 : 1.0) + Math.sin(time * 6) * 3 * u, 0, U.TAU); c.stroke();
      });
    }
    // ホタル
    ffs.forEach(function (f) {
      var b = Math.pow(Math.max(0, Math.sin(f.ph * 2.2)), 2) * 0.85 + 0.15;
      var a = f.a * b;
      if (a < 0.02) return;
      Art.glow(c, f.x, f.y, 26 * u, [190, 255, 110], 0.45 * a);
      c.fillStyle = 'rgba(245,255,200,' + (0.95 * a).toFixed(3) + ')';
      c.beginPath(); c.arc(f.x, f.y, 2.6 * u, 0, U.TAU); c.fill();
    });
    parts.forEach(function (p) {
      var t = p.life / p.max;
      if (p.type === 'spark') Art.spark(c, p.x, p.y, p.size * (1 - t * 0.5), Math.sin(t * Math.PI), p.rot);
      else if (p.type === 'mote') Art.glow(c, p.x, p.y, p.size, [255, 240, 200], 0.3 * Math.sin(t * Math.PI));
    });
    c.globalCompositeOperation = 'source-over';

    // 5) お手本の手
    if (hint) drawHint(c);
  }

  function drawHint(c) {
    var h = hint, t = h.t, a = h.a, b = h.b;
    var alpha = t < 0.35 ? t / 0.35 : t > 2.3 ? Math.max(0, 1 - (t - 2.3) / 0.4) : 1;
    var press = t < 0.35 ? 0 : t < 0.6 ? (t - 0.35) / 0.25 : t < 1.95 ? 1 : t < 2.2 ? 1 - (t - 1.95) / 0.25 : 0;
    var m = t < 0.6 ? 0 : t < 1.95 ? U.easeInOutCubic((t - 0.6) / 1.35) : 1;
    var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - U.dist(a.x, a.y, b.x, b.y) * 0.18;
    var x = (1 - m) * (1 - m) * a.x + 2 * (1 - m) * m * mx + m * m * b.x;
    var y = (1 - m) * (1 - m) * a.y + 2 * (1 - m) * m * my + m * m * b.y;
    // 行き先を光らせる
    c.globalCompositeOperation = 'lighter';
    var pulse = 0.5 + 0.5 * Math.sin(time * 5);
    Art.glow(c, b.x, b.y, b.r * 1.35, [255, 235, 160], (0.18 + 0.12 * pulse) * alpha);
    c.globalCompositeOperation = 'source-over';
    // 点の道すじ
    c.fillStyle = 'rgba(255,255,255,' + (0.5 * alpha).toFixed(3) + ')';
    for (var i = 1; i < 10; i++) {
      var k = i / 10;
      if (k > m) break;
      var px = (1 - k) * (1 - k) * a.x + 2 * (1 - k) * k * mx + k * k * b.x;
      var py = (1 - k) * (1 - k) * a.y + 2 * (1 - k) * k * my + k * k * b.y;
      c.beginPath(); c.arc(px, py, 4 * u, 0, U.TAU); c.fill();
    }
    // 運ばれる輪のまぼろし
    if (t > 0.35 && t < 2.3) {
      var sp = Pieces.sprite(a);
      c.save();
      c.globalAlpha = 0.55 * alpha;
      c.translate(x, y); c.rotate(a.rot); c.scale(1.06, 1.06);
      c.drawImage(sp.c, -sp.R, -sp.R, sp.R * 2, sp.R * 2);
      c.restore();
    }
    Art.hand(c, x, y, u * 1.25, press, 0.92 * alpha);
  }

  function drawFallbackWater(c) {
    var g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#2f6a66'); g.addColorStop(1, '#1d4d4f');
    c.fillStyle = '#4a6b2c'; c.fillRect(0, 0, W, H);
    c.fillStyle = g;
    c.beginPath();
    if (c.roundRect) c.roundRect(pond.l, pond.t, W - pond.l - pond.r, H - pond.t - pond.b, pond.corner);
    else c.rect(pond.l, pond.t, W - pond.l - pond.r, H - pond.t - pond.b);
    c.fill();
  }

  // ============ はじまり ============
  function frame(now) {
    requestAnimationFrame(frame);
    var rdt = lastNow ? (now - lastNow) / 1000 : 0.016;
    lastNow = now;
    if (rdt > 0.25) rdt = 0.016; // タブ切り替えなどの長い停止
    stats.frames++;
    if (rdt > 0.024) stats.slowFrames++;
    perfCheck(rdt);
    var dt = Math.min(rdt, 0.05) * speed;
    var n = Math.max(1, Math.ceil(dt / 0.034));
    for (var i = 0; i < n; i++) update(dt / n);
    try { render(); } catch (er) { console.error(er); G.errors.push(String(er && er.stack || er)); }
  }
  // 重い端末では 水の絵の細かさを自動で下げる（2回まで）
  var perfAcc = 0, perfN = 0, perfSteps = 0;
  function perfCheck(rdt) {
    if (perfSteps >= 2 || Q.quality) return;
    perfAcc += rdt; perfN++;
    if (perfN === 120) {
      var avg = perfAcc / perfN;
      if (avg > 0.024 && quality > 0) { quality--; layout(); perfSteps++; }
      else perfSteps = 2;
      perfAcc = 0; perfN = 0;
    }
  }

  G.errors = [];
  G.start = function () {
    glCv = document.getElementById('gl');
    fxCv = document.getElementById('fx');
    ctx = fxCv.getContext('2d');
    surfCv = document.createElement('canvas');
    sctx = surfCv.getContext('2d');
    if (Q.quality === 'low') quality = 0; else if (Q.quality === 'high') quality = 2;
    Water.init(glCv);
    env = World.copyEnv(World.ENVS[0]); envFrom = env; envTo = World.ENVS[0];
    layout();
    initialBoard();
    for (var i = 0; i < 2; i++) { var k = World.makeKoi(U.rand(pond.x0, pond.x1), U.rand(pond.y0, pond.y1), i === 0 ? 0 : 1, u); k.alpha = 1; koi.push(k); }
    if (Q.stage) {
      var st = parseInt(Q.stage, 10) || 0;
      if (st > 0) { stage = st; env = World.copyEnv(World.ENVS[st]); envFrom = env; envTo = World.ENVS[st]; Sound.setStage(st); deco.irises.forEach(function (f) { f.bloom = st >= 2 ? 1 : 0; }); }
    }
    var opts = { passive: false };
    fxCv.addEventListener('pointerdown', onDown, opts);
    fxCv.addEventListener('pointermove', onMove, opts);
    fxCv.addEventListener('pointerup', onUp, opts);
    fxCv.addEventListener('pointercancel', onCancel, opts);
    fxCv.addEventListener('lostpointercapture', function (e) { if (drags[e.pointerId]) onUp(e); }, opts);
    document.addEventListener('touchstart', function (e) { if (e.target === fxCv) e.preventDefault(); Sound.unlock(); }, opts);
    document.addEventListener('touchmove', function (e) { e.preventDefault(); }, opts);
    document.addEventListener('touchend', function () { Sound.unlock(); }, opts);
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); }, opts);
    document.addEventListener('dblclick', function (e) { e.preventDefault(); }, opts);
    document.addEventListener('contextmenu', function (e) { e.preventDefault(); }, opts);
    var rt = null;
    window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(layout, 120); });
    window.addEventListener('orientationchange', function () { clearTimeout(rt); rt = setTimeout(layout, 300); });
    document.addEventListener('visibilitychange', function () { lastNow = 0; if (document.hidden) Sound.pause(); else Sound.resume(); });
    requestAnimationFrame(frame);
  };

  // ---- 自己テスト用の窓口（遊びには使わない） ----
  window.R01 = {
    state: function () {
      return {
        time: +time.toFixed(2), playT: +playT.toFixed(2), stage: stage, cycle: cycle, cycleMax: cycleMax,
        W: W, H: H, u: u, gl: Water.ok(), glError: Water.lastError || null,
        pieces: pieces.map(function (p) { return { id: p.id, x: Math.round(p.x), y: Math.round(p.y), r: Math.round(p.r), tier: p.tier, mask: Pieces.mask(p), busy: p.busy, docked: p.docked, dragging: !!p.dragging, anim: p.anim ? p.anim.type : null }; }),
        koi: koi.length, flies: flies.length, dflies: dflies.length, fireflies: ffs.length, particles: parts.length,
        hint: hint ? { a: hint.a.id, b: hint.b.id } : null, occupancy: +occupancy().toFixed(3), anyMove: anyMove(),
        stats: JSON.parse(JSON.stringify(stats)), errors: G.errors.slice()
      };
    },
    koiPts: function () { return koi.map(function (k) { return k.pts.map(function (q) { return [q.x, q.y]; }); }); },
    bestMove: function () { var m = bestMove(); return m ? { a: m.a.id, b: m.b.id, ax: m.a.x, ay: m.a.y, bx: m.b.x, by: m.b.y } : null; },
    setSpeed: function (k) { speed = k; },
    // テスト用：ヒントの手と同じ一手を、指を使わずに すぐ行う（後半の場面のスクリーンショット用）
    autoStep: function () { var m = bestMove(); if (!m) return false; m.a.x = m.b.x + 1; m.a.y = m.b.y + 1; startCombine(m.a, m.b); return true; },
    piece: function (id) { var p = pieces.filter(function (q) { return q.id === id; })[0]; return p ? { x: p.x, y: p.y, r: p.r } : null; },
    pond: function () { return { x0: pond.x0, y0: pond.y0, x1: pond.x1, y1: pond.y1 }; },
    _deco: function () { return deco; }
  };
  return G;
})();
window.addEventListener('error', function (e) { if (Game.errors) Game.errors.push(String(e.message)); });
window.addEventListener('load', function () { Game.start(); });
