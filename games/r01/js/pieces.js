'use strict';
// 輪（ピース）のかたちと絵。小=しべ / 中=内がわの花びら / 大=外がわの花びら。
// 3つそろうと睡蓮（段1）。同じ段どうしで、外にもう一段大きな輪がふえる。
var Pieces = (function () {
  var P = {};
  P.u = 1; P.dpr = 1;
  var nextId = 1;
  // 大きさ（u 単位）
  P.GEO = {
    s: { r: 31 },
    m: { n: 6, rIn: 21, len: 38, wid: 22 },
    l: { n: 7, rIn: 42, len: 46, wid: 29 },
    t2: { n: 9, rIn: 66, len: 50, wid: 33 },
    t3: { n: 9, rc: 122, pr: 26 },
    t4: { n: 10, rc: 162, mr: 18 },
    t5: { R: 210 }
  };
  // 当たり判定の半径
  P.RAD = { s: 33, m: 60, l: 89, 1: 97, 2: 118, 3: 148, 4: 180, 5: 212 };
  P.MAX_TIER = 5;

  P.mask = function (p) {
    return (p.parts.s >= 0 ? 1 : 0) | (p.parts.m >= 0 ? 2 : 0) | (p.parts.l >= 0 ? 4 : 0);
  };
  P.radiusU = function (p) {
    if (p.tier >= 1) return P.RAD[p.tier];
    if (p.parts.l >= 0) return P.RAD.l;
    if (p.parts.m >= 0) return P.RAD.m;
    return P.RAD.s;
  };
  P.updateRadius = function (p) { p.r = P.radiusU(p) * P.u; };
  // いちばん外の輪の大きさ（音や手の判定用）
  P.sizeKey = function (p) {
    if (p.tier >= 1) return 'l';
    if (p.parts.l >= 0) return 'l';
    if (p.parts.m >= 0) return 'm';
    return 's';
  };

  P.make = function (parts, x, y, seed) {
    var p = {
      id: nextId++, x: x, y: y, vx: 0, vy: 0,
      rot: U.rand(0, U.TAU), vr: U.rand(-0.05, 0.05),
      tier: 0,
      parts: { s: parts.s === undefined ? -1 : parts.s, m: parts.m === undefined ? -1 : parts.m, l: parts.l === undefined ? -1 : parts.l },
      ext: { c2: 0, c4: [] },
      seed: seed || U.randi(1, 99999),
      scale: 1, lift: 0, alpha: 1,
      anim: null, wig: 0, glow: 0,
      sprite: null, spriteKey: '',
      busy: false, dragging: false, dead: false, docked: false
    };
    if (P.mask(p) === 7) p.tier = 1;
    P.updateRadius(p);
    return p;
  };

  P.canNest = function (a, b) { return a.tier === 0 && b.tier === 0 && (P.mask(a) & P.mask(b)) === 0; };
  P.canMerge = function (a, b) { return a.tier >= 1 && a.tier === b.tier && a.tier < P.MAX_TIER && !a.docked && !b.docked; };
  P.canCombine = function (a, b) { return a !== b && !a.dead && !b.dead && (P.canNest(a, b) || P.canMerge(a, b)); };

  // ---- 描画 ----
  // o.only: 'ring' = いちばん外の輪だけ / 'inner' = それ以外, o.open: 花のひらき具合
  P.drawLayers = function (ctx, p, o) {
    o = o || {};
    var u = P.u, G = P.GEO, t = p.tier;
    var only = o.only || 'all';
    var newest = t >= 2 ? t : 0;
    var want = function (k) {
      if (only === 'all') return true;
      if (only === 'ring') return k === newest;
      return k !== newest;
    };
    if (t >= 5 && want(5)) Art.victoria(ctx, G.t5.R * u, p.seed + 50);
    // 咲いた花は 自分の葉の上に のる（できあがりの目じるし）
    if (t >= 1 && only !== 'ring') {
      ctx.save();
      ctx.rotate(0.7);
      Art.pad(ctx, 96 * u * (o.padScale === undefined ? 1 : o.padScale), (p.seed % 628) / 100, p.seed + 77, true);
      ctx.restore();
    }
    if (t >= 3 && want(3)) {
      var n3 = G.t3.n, a3 = (p.seed % 100) / 100 * U.TAU;
      for (var i = 0; i < n3; i++) {
        var a = a3 + i * U.TAU / n3;
        ctx.save();
        ctx.translate(Math.cos(a) * G.t3.rc * u, Math.sin(a) * G.t3.rc * u);
        Art.pad(ctx, G.t3.pr * u * (0.92 + (i % 3) * 0.06), a + Math.PI + 0.25, p.seed + i * 7, i % 3 === 0);
        ctx.restore();
      }
    }
    if (t >= 4 && want(4)) {
      var n4 = G.t4.n, a4 = (p.seed % 37) / 37 * U.TAU;
      var cols = p.ext.c4.length ? p.ext.c4 : [0, 1, 2];
      for (var j = 0; j < n4; j++) {
        var b = a4 + j * U.TAU / n4;
        ctx.save();
        ctx.translate(Math.cos(b) * G.t4.rc * u, Math.sin(b) * G.t4.rc * u);
        ctx.rotate(b * 2.3);
        Art.miniLily(ctx, G.t4.mr * u * (0.9 + (j % 2) * 0.15), Art.LILY[cols[j % cols.length]], Art.STAMEN[j % 3], p.seed + j * 13);
        ctx.restore();
      }
    }
    if (t >= 2 && want(2)) {
      Art.petalRing(ctx, { n: G.t2.n, rIn: G.t2.rIn * u, len: G.t2.len * u, wid: G.t2.wid * u, v: Art.LILY[p.ext.c2], seed: p.seed + 2, shadow: t >= 3, rot: 0.11 });
    }
    if (only === 'ring') return;
    var open = o.open === undefined ? 1 : o.open;
    var full = t >= 1;
    if (p.parts.l >= 0) {
      Art.petalRing(ctx, { n: G.l.n, rIn: G.l.rIn * u * (full ? 0.96 : 1), len: G.l.len * u, wid: G.l.wid * u, v: Art.LILY[p.parts.l], seed: p.seed + 11, open: full ? open : 1, shadow: t >= 2 });
    } else if (p.parts.m >= 0 || p.parts.s >= 0) {
      // 大きい輪がないときは、ここに入るよ という うすい光の輪（空き）を描かない（水が見える）
    }
    if (p.parts.m >= 0) {
      Art.petalRing(ctx, { n: G.m.n, rIn: G.m.rIn * u, len: G.m.len * u * (full ? 1.05 : 1), wid: G.m.wid * u, v: Art.LILY[p.parts.m], seed: p.seed + 23, open: full ? open : 1, shadow: p.parts.l >= 0, rot: 0.2 });
    }
    if (p.parts.s >= 0) {
      Art.stamen(ctx, G.s.r * u, Art.STAMEN[p.parts.s], p.seed + 31, full ? open : 1);
    }
    if (full && open >= 1) {
      // 咲いた花の まん中の やわらかい光
      var gr = G.s.r * u * 1.4;
      var g = ctx.createRadialGradient(0, 0, 0, 0, 0, gr);
      g.addColorStop(0, 'rgba(255,250,210,0.35)'); g.addColorStop(1, 'rgba(255,250,210,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, gr, 0, U.TAU); ctx.fill();
    }
  };

  function spriteRadius(p) { return (P.radiusU(p) + 12) * P.u; }
  function makeCanvas(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; }
  function build(p, only) {
    var R = spriteRadius(p);
    var size = Math.ceil(R * 2 * P.dpr);
    var c = makeCanvas(size, size);
    var x = c.getContext('2d');
    x.scale(P.dpr, P.dpr);
    x.translate(R, R);
    P.drawLayers(x, p, { only: only });
    // 影（ぼかしたシルエット）
    var sh = makeCanvas(Math.ceil(size / 5), Math.ceil(size / 5));
    var sx = sh.getContext('2d');
    sx.imageSmoothingEnabled = true;
    sx.drawImage(c, 0, 0, sh.width, sh.height);
    sx.globalCompositeOperation = 'source-in';
    sx.fillStyle = '#000';
    sx.fillRect(0, 0, sh.width, sh.height);
    var sh2 = makeCanvas(Math.ceil(size / 10), Math.ceil(size / 10));
    var sx2 = sh2.getContext('2d');
    sx2.imageSmoothingEnabled = true;
    sx2.drawImage(sh, 0, 0, sh2.width, sh2.height);
    return { c: c, R: R, shadow: sh2 };
  }
  P.keyOf = function (p) {
    return p.tier + '|' + p.parts.s + ',' + p.parts.m + ',' + p.parts.l + '|' + p.ext.c2 + '|' + p.ext.c4.join(',') + '|' + P.u.toFixed(3) + '|' + P.dpr;
  };
  P.sprite = function (p) {
    var k = P.keyOf(p);
    if (p.spriteKey !== k || !p.sprite) {
      p.sprite = build(p, 'all');
      p.spriteKey = k;
      p.spriteInner = null; p.spriteRing = null;
    }
    return p.sprite;
  };
  // 段が上がるときのアニメ用（内側だけ／新しい輪だけ）
  P.splitSprites = function (p) {
    if (!p.spriteInner) p.spriteInner = build(p, 'inner');
    if (!p.spriteRing) p.spriteRing = build(p, 'ring');
    return { inner: p.spriteInner, ring: p.spriteRing };
  };
  P.invalidateAll = function (list) { list.forEach(function (p) { p.sprite = null; p.spriteKey = ''; p.spriteInner = null; p.spriteRing = null; }); };
  return P;
})();
