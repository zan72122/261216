'use strict';
// 絵を描く関数（花びら・しべ・葉・鯉・チョウ・トンボ・ホタル・アヤメ・灯籠・もみじ・手）
var Art = (function () {
  var A = {};
  var H = U.hex;
  // 光は左上から（画面座標で）
  A.LIGHT_ANG = Math.atan2(-0.58, -0.48);

  // ---- 睡蓮の色（実在の睡蓮の色合い） ----
  A.LILY = [
    { base: H('#fbe4ec'), mid: H('#f6a7c3'), tip: H('#ea6b9b'), edge: H('#c94f80') }, // ピンク
    { base: H('#eef3d2'), mid: H('#fcfbf2'), tip: H('#ffffff'), edge: H('#c9c6b3') }, // しろ
    { base: H('#fff1ac'), mid: H('#ffe47a'), tip: H('#ffd34a'), edge: H('#d6a52c') }, // きいろ
    { base: H('#f1ecff'), mid: H('#c4b3f6'), tip: H('#957deb'), edge: H('#7259c9') }, // むらさき（熱帯スイレン）
    { base: H('#ffe8da'), mid: H('#ffb095'), tip: H('#ff7a68'), edge: H('#d9584a') }, // さんご
    { base: H('#fff2e0'), mid: H('#ffd2a2'), tip: H('#ffab66'), edge: H('#d98a45') }  // もも
  ];
  A.STAMEN = [
    { disc: H('#f2a81a'), fil: H('#ffd244'), tip: H('#fff1a0') },
    { disc: H('#ec9318'), fil: H('#ffc73a'), tip: H('#ffe68c') },
    { disc: H('#f4bd2e'), fil: H('#ffe070'), tip: H('#fff8c8') }
  ];

  function shadeC(c, k) {
    if (k >= 1) return U.mix(c, [255, 255, 255], (k - 1) * 1.6);
    return U.mul(c, k);
  }

  // ---- 花びら ----
  function petalPath(ctx, len, wid) {
    ctx.beginPath();
    ctx.moveTo(-wid * 0.16, 0);
    ctx.bezierCurveTo(-wid * 0.64, -len * 0.16, -wid * 0.56, -len * 0.72, 0, -len);
    ctx.bezierCurveTo(wid * 0.56, -len * 0.72, wid * 0.64, -len * 0.16, wid * 0.16, 0);
    ctx.closePath();
  }
  A.petalPath = petalPath;

  function drawPetal(ctx, len, wid, v, shade, shadow) {
    if (shadow) {
      ctx.save();
      ctx.translate(wid * 0.10, len * 0.05);
      petalPath(ctx, len * 1.02, wid * 1.08);
      ctx.fillStyle = 'rgba(70,30,45,0.16)';
      ctx.fill();
      ctx.restore();
    }
    petalPath(ctx, len, wid);
    var g = ctx.createLinearGradient(0, 0, 0, -len);
    g.addColorStop(0, U.rgb(shadeC(v.base, shade * 0.97)));
    g.addColorStop(0.42, U.rgb(shadeC(v.mid, shade)));
    g.addColorStop(1, U.rgb(shadeC(v.tip, shade)));
    ctx.fillStyle = g;
    ctx.fill();
    // ふくらみ（片側が明るく、片側が少し暗い）
    var g2 = ctx.createLinearGradient(-wid * 0.55, 0, wid * 0.55, 0);
    g2.addColorStop(0, 'rgba(255,255,255,0.26)');
    g2.addColorStop(0.42, 'rgba(255,255,255,0.02)');
    g2.addColorStop(1, 'rgba(70,25,50,0.16)');
    ctx.fillStyle = g2;
    ctx.fill();
    // 付け根の影
    var g3 = ctx.createLinearGradient(0, 0, 0, -len * 0.4);
    g3.addColorStop(0, 'rgba(90,60,30,0.22)');
    g3.addColorStop(1, 'rgba(90,60,30,0)');
    ctx.fillStyle = g3;
    ctx.fill();
    // すじ
    ctx.save();
    ctx.clip();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = Math.max(0.6, wid * 0.05);
    ctx.beginPath(); ctx.moveTo(0, -len * 0.04); ctx.quadraticCurveTo(wid * 0.04, -len * 0.5, 0, -len * 0.94); ctx.stroke();
    ctx.strokeStyle = U.rgb(v.edge, 0.16);
    ctx.lineWidth = Math.max(0.5, wid * 0.025);
    for (var k = -1; k <= 1; k += 2) {
      ctx.beginPath(); ctx.moveTo(k * wid * 0.06, -len * 0.06); ctx.quadraticCurveTo(k * wid * 0.30, -len * 0.45, k * wid * 0.08, -len * 0.9); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(k * wid * 0.1, -len * 0.08); ctx.quadraticCurveTo(k * wid * 0.46, -len * 0.38, k * wid * 0.2, -len * 0.78); ctx.stroke();
    }
    // 先のほうの光
    var g4 = ctx.createRadialGradient(-wid * 0.15, -len * 0.62, 0, -wid * 0.15, -len * 0.62, wid * 0.6);
    g4.addColorStop(0, 'rgba(255,255,255,' + (0.30 * shade).toFixed(3) + ')');
    g4.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g4;
    ctx.fillRect(-wid, -len, wid * 2, len);
    ctx.restore();
    // ふち
    petalPath(ctx, len, wid);
    ctx.strokeStyle = U.rgb(v.edge, 0.32);
    ctx.lineWidth = Math.max(0.6, wid * 0.03);
    ctx.stroke();
  }
  A.drawPetal = drawPetal;

  // 花びらの輪。o: {n, rIn, len, wid, v, seed, open, shadow, rot}
  A.petalRing = function (ctx, o) {
    var r = U.rng(o.seed || 1);
    var open = o.open === undefined ? 1 : o.open;
    var n = o.n;
    var layers = [{ off: 0, k: 1.0, w: 1.0, dark: 0.93 }, { off: Math.PI / n, k: 0.9, w: 0.9, dark: 1.0 }];
    for (var li = 0; li < 2; li++) {
      var L = layers[li];
      for (var i = 0; i < n; i++) {
        var a = (o.rot || 0) + L.off + i * U.TAU / n + (r() - 0.5) * 0.12;
        var len = o.len * L.k * (0.92 + r() * 0.14);
        var wid = o.wid * L.w * (0.9 + r() * 0.18);
        var lenO = len * (0.32 + 0.68 * open);
        var rIn = o.rIn * (0.45 + 0.55 * open);
        var shade = L.dark * (1 + 0.09 * Math.cos(a + Math.PI / 2 - A.LIGHT_ANG));
        ctx.save();
        ctx.rotate(a);
        ctx.translate(0, -rIn);
        drawPetal(ctx, lenO, wid * (0.75 + 0.25 * open), o.v, shade, o.shadow || li === 1);
        ctx.restore();
      }
    }
  };

  // しべ（小さな輪）
  A.stamen = function (ctx, R, c, seed, open) {
    var r = U.rng(seed || 7);
    open = open === undefined ? 1 : open;
    // 外がわの おしべ
    var n = 34;
    for (var ring = 0; ring < 2; ring++) {
      for (var i = 0; i < n; i++) {
        var a = i * U.TAU / n + ring * Math.PI / n + (r() - 0.5) * 0.1;
        var len = R * (ring === 0 ? 0.62 : 0.50) * (0.85 + r() * 0.25) * (0.6 + 0.4 * open);
        var w = R * (ring === 0 ? 0.13 : 0.12);
        ctx.save();
        ctx.rotate(a);
        ctx.translate(0, -R * 0.34);
        ctx.beginPath();
        ctx.moveTo(-w * 0.35, 0);
        ctx.quadraticCurveTo(-w * 0.6, -len * 0.6, 0, -len);
        ctx.quadraticCurveTo(w * 0.6, -len * 0.6, w * 0.35, 0);
        ctx.closePath();
        var g = ctx.createLinearGradient(0, 0, 0, -len);
        var sh = 1 + 0.1 * Math.cos(a + Math.PI / 2 - A.LIGHT_ANG);
        g.addColorStop(0, U.rgb(shadeC(c.disc, sh * 0.9)));
        g.addColorStop(0.5, U.rgb(shadeC(c.fil, sh)));
        g.addColorStop(1, U.rgb(shadeC(c.tip, sh)));
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(150,90,10,0.25)';
        ctx.lineWidth = 0.6;
        ctx.stroke();
        ctx.restore();
      }
    }
    // まん中の円盤（めしべ）
    var dr = R * 0.40;
    var g2 = ctx.createRadialGradient(-dr * 0.3, -dr * 0.35, dr * 0.1, 0, 0, dr);
    g2.addColorStop(0, U.rgb(U.lighten(c.fil, 0.45)));
    g2.addColorStop(0.55, U.rgb(c.fil));
    g2.addColorStop(1, U.rgb(U.darken(c.disc, 0.12)));
    ctx.beginPath(); ctx.arc(0, 0, dr, 0, U.TAU); ctx.fillStyle = g2; ctx.fill();
    ctx.strokeStyle = 'rgba(160,95,10,0.35)'; ctx.lineWidth = Math.max(0.6, dr * 0.05);
    for (var k = 0; k < 14; k++) {
      var aa = k * U.TAU / 14;
      ctx.beginPath(); ctx.moveTo(Math.cos(aa) * dr * 0.22, Math.sin(aa) * dr * 0.22); ctx.lineTo(Math.cos(aa) * dr * 0.92, Math.sin(aa) * dr * 0.92); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, 0, dr * 0.2, 0, U.TAU); ctx.fillStyle = U.rgb(U.darken(c.disc, 0.18)); ctx.fill();
    // つやの光
    var g3 = ctx.createRadialGradient(-dr * 0.4, -dr * 0.45, 0, -dr * 0.4, -dr * 0.45, dr * 0.7);
    g3.addColorStop(0, 'rgba(255,255,240,0.65)'); g3.addColorStop(1, 'rgba(255,255,240,0)');
    ctx.fillStyle = g3; ctx.beginPath(); ctx.arc(0, 0, dr, 0, U.TAU); ctx.fill();
  };

  // 睡蓮の葉（切れこみのある まるい葉）
  A.pad = function (ctx, R, notchAng, seed, dew) {
    var r = U.rng(seed || 3);
    var notch = 0.32;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(Math.cos(notchAng) * R * 0.06, Math.sin(notchAng) * R * 0.06);
    ctx.arc(0, 0, R, notchAng + notch / 2, notchAng + U.TAU - notch / 2);
    ctx.closePath();
    var g = ctx.createRadialGradient(-R * 0.25, -R * 0.3, R * 0.05, 0, 0, R);
    g.addColorStop(0, '#8cbf55');
    g.addColorStop(0.55, '#5f9a3c');
    g.addColorStop(1, '#3d7130');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    ctx.clip();
    // すじ
    ctx.strokeStyle = 'rgba(200,235,150,0.35)';
    ctx.lineWidth = Math.max(0.6, R * 0.025);
    var nv = 15;
    for (var i = 0; i < nv; i++) {
      var a = notchAng + notch / 2 + (i + 0.5) * (U.TAU - notch) / nv;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(Math.cos(a + 0.08) * R * 0.5, Math.sin(a + 0.08) * R * 0.5, Math.cos(a) * R * 0.98, Math.sin(a) * R * 0.98);
      ctx.stroke();
    }
    // ふち（すこし赤みのある葉もある）
    ctx.strokeStyle = 'rgba(120,70,50,0.45)';
    ctx.lineWidth = R * 0.07;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, U.TAU); ctx.stroke();
    // ろうのような つや
    var g2 = ctx.createRadialGradient(-R * 0.35, -R * 0.4, 0, -R * 0.35, -R * 0.4, R * 0.75);
    g2.addColorStop(0, 'rgba(255,255,255,0.26)'); g2.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g2; ctx.fillRect(-R, -R, R * 2, R * 2);
    ctx.restore();
    ctx.strokeStyle = 'rgba(30,60,20,0.5)'; ctx.lineWidth = Math.max(0.6, R * 0.03);
    ctx.stroke();
    // 水滴
    if (dew) {
      var nd = 1 + Math.floor(r() * 3);
      for (var d = 0; d < nd; d++) {
        var da = r() * U.TAU, dd = R * (0.25 + r() * 0.5), dr = R * (0.06 + r() * 0.07);
        A.dewDrop(ctx, Math.cos(da) * dd, Math.sin(da) * dd, dr);
      }
    }
    ctx.restore();
  };
  A.dewDrop = function (ctx, x, y, r) {
    ctx.beginPath(); ctx.arc(x + r * 0.25, y + r * 0.3, r, 0, U.TAU); ctx.fillStyle = 'rgba(20,50,20,0.25)'; ctx.fill();
    var g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.05, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.25, 'rgba(220,245,210,0.35)');
    g.addColorStop(0.8, 'rgba(120,170,100,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0.5)');
    ctx.beginPath(); ctx.arc(x, y, r, 0, U.TAU); ctx.fillStyle = g; ctx.fill();
    ctx.beginPath(); ctx.arc(x + r * 0.35, y + r * 0.4, r * 0.25, 0, U.TAU); ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fill();
  };

  // 小さな睡蓮（花の輪に使う）
  A.miniLily = function (ctx, R, v, sc, seed) {
    A.petalRing(ctx, { n: 6, rIn: R * 0.22, len: R * 0.78, wid: R * 0.42, v: v, seed: seed, shadow: false });
    A.petalRing(ctx, { n: 5, rIn: R * 0.12, len: R * 0.5, wid: R * 0.34, v: v, seed: seed + 3, rot: 0.3, shadow: true });
    A.stamen(ctx, R * 0.34, sc, seed + 5, 1);
  };

  // オオオニバスの大きな葉（ふちが立ち上がっている）
  A.victoria = function (ctx, R, seed) {
    // ふちの外がわ（赤むらさきの裏側が見える）
    ctx.beginPath(); ctx.arc(0, 0, R, 0, U.TAU);
    var g0 = ctx.createRadialGradient(0, 0, R * 0.9, 0, 0, R);
    g0.addColorStop(0, '#5e7a2e'); g0.addColorStop(0.5, '#8a4256'); g0.addColorStop(1, '#6b2c40');
    ctx.fillStyle = g0; ctx.fill();
    // 内側の葉の面
    var ri = R * 0.92;
    ctx.beginPath(); ctx.arc(0, 0, ri, 0, U.TAU);
    var g = ctx.createRadialGradient(-ri * 0.2, -ri * 0.25, ri * 0.05, 0, 0, ri);
    g.addColorStop(0, '#7fb24a'); g.addColorStop(0.7, '#5c933a'); g.addColorStop(1, '#3f6f2c');
    ctx.fillStyle = g; ctx.fill();
    ctx.save(); ctx.clip();
    // キルトのような すじ
    ctx.strokeStyle = 'rgba(40,80,25,0.45)'; ctx.lineWidth = Math.max(0.8, R * 0.008);
    var nr = 28;
    for (var i = 0; i < nr; i++) {
      var a = i * U.TAU / nr;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * ri, Math.sin(a) * ri); ctx.stroke();
    }
    for (var k = 1; k <= 5; k++) {
      var rr = ri * k / 5.5;
      ctx.beginPath();
      for (var j = 0; j <= nr; j++) {
        var b = j * U.TAU / nr, w = rr * (1 + 0.04 * Math.sin(j * 3.1 + k));
        if (j === 0) ctx.moveTo(Math.cos(b) * w, Math.sin(b) * w); else ctx.lineTo(Math.cos(b) * w, Math.sin(b) * w);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(190,230,140,0.22)'; ctx.lineWidth = Math.max(0.8, R * 0.006);
    for (var i2 = 0; i2 < nr; i2++) {
      var a2 = (i2 + 0.5) * U.TAU / nr;
      ctx.beginPath(); ctx.moveTo(Math.cos(a2) * ri * 0.1, Math.sin(a2) * ri * 0.1); ctx.lineTo(Math.cos(a2) * ri, Math.sin(a2) * ri); ctx.stroke();
    }
    // 立ち上がったふちの内かべ（光の当たり方で明るさが変わる）
    var g2 = ctx.createRadialGradient(0, 0, ri * 0.86, 0, 0, ri);
    g2.addColorStop(0, 'rgba(30,60,20,0)'); g2.addColorStop(1, 'rgba(30,60,20,0.45)');
    ctx.fillStyle = g2; ctx.fillRect(-ri, -ri, ri * 2, ri * 2);
    var g3 = ctx.createLinearGradient(-ri, -ri, ri, ri);
    g3.addColorStop(0, 'rgba(255,255,230,0.0)'); g3.addColorStop(0.75, 'rgba(255,255,230,0.0)'); g3.addColorStop(1, 'rgba(255,255,230,0.35)');
    ctx.beginPath(); ctx.arc(0, 0, ri, 0, U.TAU); ctx.lineWidth = R * 0.06; ctx.strokeStyle = g3; ctx.stroke();
    var g4 = ctx.createRadialGradient(-ri * 0.4, -ri * 0.45, 0, -ri * 0.4, -ri * 0.45, ri * 0.8);
    g4.addColorStop(0, 'rgba(255,255,255,0.16)'); g4.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g4; ctx.fillRect(-ri, -ri, ri * 2, ri * 2);
    ctx.restore();
    // ふちの上の線
    ctx.beginPath(); ctx.arc(0, 0, ri, 0, U.TAU); ctx.strokeStyle = 'rgba(200,120,140,0.6)'; ctx.lineWidth = Math.max(1, R * 0.012); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, R * 0.995, 0, U.TAU); ctx.strokeStyle = 'rgba(60,20,30,0.5)'; ctx.lineWidth = Math.max(1, R * 0.01); ctx.stroke();
    // 水滴いくつか
    var rg = U.rng(seed || 9);
    for (var d = 0; d < 7; d++) {
      var da = rg() * U.TAU, dd = ri * (0.55 + rg() * 0.3);
      A.dewDrop(ctx, Math.cos(da) * dd, Math.sin(da) * dd, R * (0.012 + rg() * 0.014));
    }
  };

  // ---- きらきら ----
  A.spark = function (ctx, x, y, r, a, rot) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(rot || 0);
    ctx.globalAlpha = a;
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, 'rgba(255,255,240,1)'); g.addColorStop(0.25, 'rgba(255,240,180,0.55)'); g.addColorStop(1, 'rgba(255,220,140,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, U.TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,245,0.95)';
    ctx.beginPath();
    var w = r * 0.12;
    ctx.moveTo(0, -r * 1.3); ctx.quadraticCurveTo(w, -w, r * 1.3, 0); ctx.quadraticCurveTo(w, w, 0, r * 1.3);
    ctx.quadraticCurveTo(-w, w, -r * 1.3, 0); ctx.quadraticCurveTo(-w, -w, 0, -r * 1.3);
    ctx.fill();
    ctx.restore();
  };
  A.glow = function (ctx, x, y, r, col, a) {
    var g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, U.rgb(col, a)); g.addColorStop(0.4, U.rgb(col, a * 0.45)); g.addColorStop(1, U.rgb(col, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };

  // ---- 錦鯉（上から見た姿） ----
  A.KOI = [
    { base: H('#f7f2e8'), spots: [H('#e2421f')], pat: 'kohaku' },
    { base: H('#f4c24e'), spots: [], pat: 'ogon', metal: true },
    { base: H('#f7f1e6'), spots: [H('#e0461f'), H('#1d1d22')], pat: 'sanke' },
    { base: H('#f39a2c'), spots: [], pat: 'orenji', metal: true },
    { base: H('#eef0f2'), spots: [], pat: 'platinum', metal: true },
    { base: H('#1f1f26'), spots: [H('#e14a22'), H('#f3efe6')], pat: 'showa' },
    { base: H('#f6e06a'), spots: [], pat: 'yamabuki', metal: true },
    { base: H('#f6f0e4'), spots: [H('#ef7f22')], pat: 'kohaku2' }
  ];
  // koi: {pts:[{x,y}], len, kind, tint, fin}
  A.koi = function (ctx, k, tint, tintA) {
    var pts = k.pts, n = pts.length, L = k.len;
    var kind = A.KOI[k.kind];
    var widthAt = function (t) {
      if (t < 0.1) return 0.1 + t / 0.1 * 0.13;
      if (t < 0.34) return 0.23 - (t - 0.1) * 0.02;
      return Math.max(0.035, 0.225 * (1 - (t - 0.34) / 0.66 * 0.88));
    };
    var col = function (c) { return U.rgb(U.mix(c, tint, tintA)); };
    // 体の向き
    var left = [], right = [];
    for (var i = 0; i < n; i++) {
      var a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      var dx = b.x - a.x, dy = b.y - a.y, dl = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = -dy / dl, ny = dx / dl;
      var w = widthAt(i / (n - 1)) * L * 0.5;
      left.push({ x: pts[i].x + nx * w, y: pts[i].y + ny * w, nx: nx, ny: ny });
      right.push({ x: pts[i].x - nx * w, y: pts[i].y - ny * w });
    }
    // むなびれ
    var fi = Math.round((n - 1) * 0.2);
    var fp = pts[fi], fl = left[fi];
    var flap = Math.sin(k.fin) * 0.35;
    var dirx = pts[0].x - pts[2].x, diry = pts[0].y - pts[2].y, dd = Math.sqrt(dirx * dirx + diry * diry) || 1;
    dirx /= dd; diry /= dd;
    ctx.fillStyle = col(U.mix(kind.base, [255, 255, 255], 0.3));
    ctx.globalAlpha = 0.55;
    for (var s = -1; s <= 1; s += 2) {
      var ox = fp.x + fl.nx * s * L * 0.08, oy = fp.y + fl.ny * s * L * 0.08;
      var ang = Math.atan2(fl.ny * s, fl.nx * s) + (s * 0.9 + flap * s) * -0.7;
      var ex = ox + Math.cos(ang) * L * 0.2 - dirx * L * 0.12, ey = oy + Math.sin(ang) * L * 0.2 - diry * L * 0.12;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.quadraticCurveTo(ox + fl.nx * s * L * 0.18, oy + fl.ny * s * L * 0.18, ex, ey);
      ctx.quadraticCurveTo(ox - dirx * L * 0.1, oy - diry * L * 0.1, ox - dirx * L * 0.08, oy - diry * L * 0.08);
      ctx.fill();
    }
    // おびれ
    var tp = pts[n - 1], tq = pts[n - 3];
    var tx = tp.x - tq.x, ty = tp.y - tq.y, tl = Math.sqrt(tx * tx + ty * ty) || 1; tx /= tl; ty /= tl;
    var tnx = -ty, tny = tx;
    var sw = Math.sin(k.fin * 0.7) * 0.25;
    ctx.beginPath();
    ctx.moveTo(tp.x, tp.y);
    ctx.quadraticCurveTo(tp.x + tx * L * 0.12 + tnx * L * 0.14, tp.y + ty * L * 0.12 + tny * L * 0.14, tp.x + tx * L * (0.2 + sw * 0.1) + tnx * L * (0.13 + sw * 0.1), tp.y + ty * L * (0.2 + sw * 0.1) + tny * L * (0.13 + sw * 0.1));
    ctx.quadraticCurveTo(tp.x + tx * L * 0.12, tp.y + ty * L * 0.12, tp.x + tx * L * (0.2 - sw * 0.1) - tnx * L * (0.13 - sw * 0.1), tp.y + ty * L * (0.2 - sw * 0.1) - tny * L * (0.13 - sw * 0.1));
    ctx.quadraticCurveTo(tp.x + tx * L * 0.12 - tnx * L * 0.14, tp.y + ty * L * 0.12 - tny * L * 0.14, tp.x, tp.y);
    ctx.fill();
    ctx.globalAlpha = 1;
    // 体
    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    for (var i2 = 1; i2 < n; i2++) ctx.lineTo(left[i2].x, left[i2].y);
    for (var i3 = n - 1; i3 >= 0; i3--) ctx.lineTo(right[i3].x, right[i3].y);
    // 頭の丸み
    var h0 = pts[0];
    ctx.quadraticCurveTo(h0.x + dirx * L * 0.07, h0.y + diry * L * 0.07, left[0].x, left[0].y);
    ctx.closePath();
    ctx.fillStyle = col(kind.base);
    ctx.fill();
    ctx.save();
    ctx.clip();
    // 模様
    var spots = k.spots;
    for (var q = 0; q < spots.length; q++) {
      var sp = spots[q];
      var pi = Math.min(n - 1, Math.round(sp.t * (n - 1)));
      var P = pts[pi], Lp = left[pi];
      var sx = P.x + Lp.nx * sp.o * L * 0.1, sy = P.y + Lp.ny * sp.o * L * 0.1;
      ctx.fillStyle = col(kind.spots[sp.c] || kind.base);
      ctx.beginPath();
      ctx.ellipse(sx, sy, sp.r * L, sp.r * L * 0.75, Math.atan2(dir_y(pts, pi), dir_x(pts, pi)), 0, U.TAU);
      ctx.fill();
    }
    // 背中のつや
    ctx.strokeStyle = kind.metal ? 'rgba(255,255,240,0.55)' : 'rgba(255,255,255,0.28)';
    ctx.lineWidth = L * 0.05;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[1].x - left[1].nx * L * 0.015, pts[1].y - left[1].ny * L * 0.015);
    for (var i4 = 2; i4 < n * 0.7; i4++) ctx.lineTo(pts[i4].x + left[i4].nx * L * 0.02, pts[i4].y + left[i4].ny * L * 0.02);
    ctx.stroke();
    // うろこ
    ctx.strokeStyle = 'rgba(0,0,0,0.07)';
    ctx.lineWidth = Math.max(0.5, L * 0.006);
    for (var i5 = 2; i5 < n - 2; i5 += 1) {
      var P5 = pts[i5], L5 = left[i5];
      for (var o5 = -1; o5 <= 1; o5++) {
        ctx.beginPath();
        ctx.arc(P5.x + L5.nx * o5 * L * 0.05, P5.y + L5.ny * o5 * L * 0.05, L * 0.03, 0, Math.PI);
        ctx.stroke();
      }
    }
    // 体のふちを少し暗く
    ctx.lineWidth = L * 0.05;
    ctx.strokeStyle = 'rgba(0,20,30,0.18)';
    ctx.beginPath();
    for (var i6 = 0; i6 < n; i6++) { if (i6 === 0) ctx.moveTo(left[i6].x, left[i6].y); else ctx.lineTo(left[i6].x, left[i6].y); }
    ctx.stroke();
    ctx.beginPath();
    for (var i7 = 0; i7 < n; i7++) { if (i7 === 0) ctx.moveTo(right[i7].x, right[i7].y); else ctx.lineTo(right[i7].x, right[i7].y); }
    ctx.stroke();
    ctx.restore();
    // 目
    var e1 = pts[1], el = left[1];
    ctx.fillStyle = 'rgba(20,20,25,0.8)';
    for (var s2 = -1; s2 <= 1; s2 += 2) {
      ctx.beginPath();
      ctx.arc(e1.x + el.nx * s2 * L * 0.07 + dirx * L * 0.02, e1.y + el.ny * s2 * L * 0.07 + diry * L * 0.02, Math.max(1, L * 0.014), 0, U.TAU);
      ctx.fill();
    }
  };
  function dir_x(pts, i) { var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; return a.x - b.x; }
  function dir_y(pts, i) { var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; return a.y - b.y; }

  // ---- チョウ（上から） type 0: アゲハ 1: モンシロチョウ ----
  A.butterfly = function (ctx, x, y, ang, flap, type, s) {
    var open = 0.18 + 0.82 * Math.abs(Math.cos(flap));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    for (var side = -1; side <= 1; side += 2) {
      ctx.save();
      ctx.scale(side * open, 1);
      // 後ろばね
      ctx.beginPath();
      ctx.moveTo(1, 2 * s);
      ctx.bezierCurveTo(14 * s, 4 * s, 20 * s, 14 * s, 12 * s, 22 * s);
      if (type === 0) { ctx.lineTo(10 * s, 30 * s); ctx.lineTo(8 * s, 23 * s); }
      ctx.bezierCurveTo(6 * s, 20 * s, 2 * s, 14 * s, 1, 8 * s);
      ctx.closePath();
      var gh = ctx.createLinearGradient(0, 0, 18 * s, 22 * s);
      if (type === 0) { gh.addColorStop(0, '#f7e27c'); gh.addColorStop(0.6, '#f2d45a'); gh.addColorStop(0.75, '#1e1b18'); gh.addColorStop(1, '#1e1b18'); }
      else { gh.addColorStop(0, '#fbfaf4'); gh.addColorStop(1, '#ecebe0'); }
      ctx.fillStyle = gh; ctx.fill();
      if (type === 0) {
        ctx.fillStyle = '#4a7bd6'; ctx.beginPath(); ctx.arc(12 * s, 18 * s, 1.6 * s, 0, U.TAU); ctx.fill();
        ctx.fillStyle = '#e8622a'; ctx.beginPath(); ctx.arc(6 * s, 20 * s, 1.6 * s, 0, U.TAU); ctx.fill();
      }
      // 前ばね
      ctx.beginPath();
      ctx.moveTo(1, 2 * s);
      ctx.bezierCurveTo(8 * s, -8 * s, 20 * s, -20 * s, 26 * s, -16 * s);
      ctx.bezierCurveTo(26 * s, -6 * s, 18 * s, 2 * s, 1, 4 * s);
      ctx.closePath();
      var gf = ctx.createLinearGradient(0, 0, 26 * s, -16 * s);
      if (type === 0) { gf.addColorStop(0, '#2a2620'); gf.addColorStop(0.15, '#f5df73'); gf.addColorStop(0.7, '#f3d863'); gf.addColorStop(0.82, '#1f1c18'); gf.addColorStop(1, '#1f1c18'); }
      else { gf.addColorStop(0, '#f4f3ea'); gf.addColorStop(0.75, '#fbfbf6'); gf.addColorStop(0.9, '#6b6b6b'); gf.addColorStop(1, '#555'); }
      ctx.fillStyle = gf; ctx.fill();
      if (type === 0) {
        ctx.strokeStyle = 'rgba(30,25,20,0.75)'; ctx.lineWidth = 1.2 * s;
        for (var k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo((5 + k * 5) * s, (-1 - k * 4) * s); ctx.lineTo((10 + k * 4) * s, (2 - k * 4) * s); ctx.stroke(); }
      } else {
        ctx.fillStyle = '#3d3d3d'; ctx.beginPath(); ctx.arc(14 * s, -6 * s, 1.8 * s, 0, U.TAU); ctx.fill();
      }
      ctx.restore();
    }
    // 体
    ctx.fillStyle = '#2b2620';
    ctx.beginPath(); ctx.ellipse(0, 4 * s, 1.8 * s, 11 * s, 0, 0, U.TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -6.5 * s, 2.2 * s, 0, U.TAU); ctx.fill();
    ctx.strokeStyle = '#2b2620'; ctx.lineWidth = 0.8 * s;
    ctx.beginPath(); ctx.moveTo(-1 * s, -8 * s); ctx.quadraticCurveTo(-3 * s, -13 * s, -5 * s, -15 * s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(1 * s, -8 * s); ctx.quadraticCurveTo(3 * s, -13 * s, 5 * s, -15 * s); ctx.stroke();
    ctx.restore();
  };

  // ---- トンボ（上から） type 0: シオカラトンボ 1: アキアカネ ----
  A.dragonfly = function (ctx, x, y, ang, t, type, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    var vib = Math.sin(t * 60) * 0.06;
    ctx.globalAlpha = 0.55;
    for (var side = -1; side <= 1; side += 2) {
      for (var w = 0; w < 2; w++) {
        ctx.save();
        ctx.translate(0, (-3 + w * 5) * s);
        ctx.rotate(side * (Math.PI / 2 + (w === 0 ? -0.12 : 0.1) + vib * side));
        ctx.beginPath();
        ctx.ellipse(0, -17 * s, 3.2 * s, 17 * s, 0, 0, U.TAU);
        var g = ctx.createLinearGradient(0, 0, 0, -34 * s);
        g.addColorStop(0, 'rgba(230,240,255,0.7)'); g.addColorStop(0.5, 'rgba(210,230,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0.55)');
        ctx.fillStyle = g; ctx.fill();
        ctx.strokeStyle = 'rgba(60,60,70,0.35)'; ctx.lineWidth = 0.6;
        ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -33 * s); ctx.stroke();
        if (type === 1) { ctx.fillStyle = 'rgba(200,110,40,0.5)'; ctx.beginPath(); ctx.ellipse(0, -31 * s, 1.5 * s, 2.5 * s, 0, 0, U.TAU); ctx.fill(); }
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    var bc = type === 0 ? ['#7fa7c9', '#3c5f80', '#20262c'] : ['#e0532a', '#c13d1c', '#8a2a12'];
    // しっぽ（腹）
    var gb = ctx.createLinearGradient(0, 2 * s, 0, 38 * s);
    gb.addColorStop(0, bc[0]); gb.addColorStop(0.8, bc[1]); gb.addColorStop(1, bc[2]);
    ctx.fillStyle = gb;
    ctx.beginPath(); ctx.moveTo(-1.6 * s, 3 * s); ctx.lineTo(-1.1 * s, 38 * s); ctx.lineTo(1.1 * s, 38 * s); ctx.lineTo(1.6 * s, 3 * s); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 0.5;
    for (var k = 1; k < 8; k++) { ctx.beginPath(); ctx.moveTo(-1.5 * s, (3 + k * 4.4) * s); ctx.lineTo(1.5 * s, (3 + k * 4.4) * s); ctx.stroke(); }
    // むね
    ctx.fillStyle = type === 0 ? '#4a5a48' : '#b8572c';
    ctx.beginPath(); ctx.ellipse(0, -1 * s, 3 * s, 5 * s, 0, 0, U.TAU); ctx.fill();
    // 大きな目
    ctx.fillStyle = type === 0 ? '#3b6f8e' : '#a8381c';
    ctx.beginPath(); ctx.arc(-2.4 * s, -7 * s, 2.8 * s, 0, U.TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(2.4 * s, -7 * s, 2.8 * s, 0, U.TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath(); ctx.arc(-3.2 * s, -8 * s, 0.9 * s, 0, U.TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(1.6 * s, -8 * s, 0.9 * s, 0, U.TAU); ctx.fill();
    ctx.restore();
  };

  // ---- アヤメ（花菖蒲）の花（上から） ----
  A.irisFlower = function (ctx, x, y, s, bloom, rot) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(rot || 0);
    if (bloom < 0.05) {
      // つぼみ
      ctx.beginPath(); ctx.ellipse(0, 0, 4 * s, 9 * s, 0, 0, U.TAU);
      var gb = ctx.createLinearGradient(0, -9 * s, 0, 9 * s);
      gb.addColorStop(0, '#6b52b8'); gb.addColorStop(1, '#3d6b2a');
      ctx.fillStyle = gb; ctx.fill();
      ctx.restore(); return;
    }
    var b = U.easeOutBack(bloom);
    // 外花被（大きく垂れる3枚）
    for (var i = 0; i < 3; i++) {
      ctx.save();
      ctx.rotate(i * U.TAU / 3);
      ctx.beginPath();
      ctx.moveTo(-3 * s, 0);
      ctx.bezierCurveTo(-15 * s * b, -6 * s * b, -13 * s * b, -26 * s * b, 0, -28 * s * b);
      ctx.bezierCurveTo(13 * s * b, -26 * s * b, 15 * s * b, -6 * s * b, 3 * s, 0);
      ctx.closePath();
      var g = ctx.createLinearGradient(0, 0, 0, -28 * s * b);
      g.addColorStop(0, '#4b2f99'); g.addColorStop(0.5, '#7a58d0'); g.addColorStop(1, '#9b7ce3');
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = 'rgba(40,20,90,0.35)'; ctx.lineWidth = 0.8; ctx.stroke();
      // 黄色い目じるし
      ctx.fillStyle = '#f4d23e';
      ctx.beginPath(); ctx.ellipse(0, -9 * s * b, 2.2 * s, 6 * s * b, 0, 0, U.TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 0.7;
      for (var k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(k * 1.5 * s, -14 * s * b); ctx.lineTo(k * 4 * s, -24 * s * b); ctx.stroke(); }
      ctx.restore();
    }
    // 内花被（小さく立つ3枚）
    for (var j = 0; j < 3; j++) {
      ctx.save();
      ctx.rotate(j * U.TAU / 3 + Math.PI / 3);
      ctx.beginPath(); ctx.ellipse(0, -8 * s * b, 3.5 * s, 9 * s * b, 0, 0, U.TAU);
      ctx.fillStyle = '#8f6fe0'; ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#c8b8f0'; ctx.beginPath(); ctx.arc(0, 0, 3 * s, 0, U.TAU); ctx.fill();
    ctx.restore();
  };
  A.irisLeaves = function (ctx, x, y, s, seed, dirAng) {
    var r = U.rng(seed);
    var n = 9 + Math.floor(r() * 5);
    for (var i = 0; i < n; i++) {
      var a = dirAng + (r() - 0.5) * 2.4;
      var len = (40 + r() * 45) * s, w = (3.5 + r() * 2) * s;
      ctx.save();
      ctx.translate(x + (r() - 0.5) * 10 * s, y + (r() - 0.5) * 10 * s);
      ctx.rotate(a + Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(-w, 0);
      ctx.quadraticCurveTo(-w * 0.9, -len * 0.6, (r() - 0.5) * w * 2, -len);
      ctx.quadraticCurveTo(w * 0.9, -len * 0.6, w, 0);
      ctx.closePath();
      var g = ctx.createLinearGradient(-w, 0, w, 0);
      g.addColorStop(0, '#3e6f2a'); g.addColorStop(0.5, '#6ea544'); g.addColorStop(1, '#2f5a22');
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = 'rgba(200,240,160,0.35)'; ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(0, -len * 0.9); ctx.stroke();
      ctx.restore();
    }
  };
  A.grass = function (ctx, x, y, s, seed, dirAng) {
    var r = U.rng(seed);
    var g0 = ctx.createRadialGradient(x, y, 0, x, y, 20 * s);
    g0.addColorStop(0, 'rgba(15,30,8,0.38)'); g0.addColorStop(1, 'rgba(15,30,8,0)');
    ctx.fillStyle = g0; ctx.fillRect(x - 20 * s, y - 20 * s, 40 * s, 40 * s);
    var n = 16 + Math.floor(r() * 12);
    var cols = [['#2f5a1f', '#6f9f3c'], ['#3b6a24', '#8cbc4e'], ['#2c5320', '#a5c95e'], ['#41702a', '#7fae44']];
    for (var i = 0; i < n; i++) {
      var a = dirAng + (r() - 0.5) * 3.6;
      var len = (12 + r() * 26) * s * (1 - Math.abs(a - dirAng) * 0.12);
      var w = (1.4 + r() * 1.4) * s;
      var bx = x + (r() - 0.5) * 8 * s, by = y + (r() - 0.5) * 8 * s;
      var ca = Math.cos(a), sa = Math.sin(a), nx = -sa, ny = ca;
      var bend = (r() - 0.5) * len * 0.6;
      var tx = bx + ca * len + nx * bend, ty = by + sa * len + ny * bend;
      var mx = bx + ca * len * 0.55 + nx * bend * 0.3, my = by + sa * len * 0.55 + ny * bend * 0.3;
      var cc = cols[Math.floor(r() * cols.length)];
      var g = ctx.createLinearGradient(bx, by, tx, ty);
      g.addColorStop(0, cc[0]); g.addColorStop(1, cc[1]);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(bx + nx * w, by + ny * w);
      ctx.quadraticCurveTo(mx + nx * w * 0.6, my + ny * w * 0.6, tx, ty);
      ctx.quadraticCurveTo(mx - nx * w * 0.6, my - ny * w * 0.6, bx - nx * w, by - ny * w);
      ctx.closePath();
      ctx.fill();
    }
  };

  // ---- 雪見灯籠（上から） ----
  A.lanternRoof = function (ctx, x, y, R, seed) {
    var r = U.rng(seed || 4);
    ctx.save();
    ctx.translate(x, y);
    // 足もとの影
    ctx.fillStyle = 'rgba(10,20,10,0.35)';
    ctx.beginPath();
    for (var i0 = 0; i0 < 6; i0++) { var a0 = i0 * U.TAU / 6 + 0.2; var px = Math.cos(a0) * R * 1.02 + R * 0.16, py = Math.sin(a0) * R * 1.02 + R * 0.2; if (i0 === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
    ctx.closePath(); ctx.fill();
    // 屋根（六角形）
    var pts = [];
    for (var i = 0; i < 6; i++) { var a = i * U.TAU / 6 + 0.2; pts.push([Math.cos(a) * R, Math.sin(a) * R]); }
    for (var f = 0; f < 6; f++) {
      var p1 = pts[f], p2 = pts[(f + 1) % 6];
      var mid = Math.atan2((p1[1] + p2[1]) / 2, (p1[0] + p2[0]) / 2);
      var lit = 0.72 + 0.32 * Math.cos(mid - A.LIGHT_ANG);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.closePath();
      var base = [128, 126, 118];
      ctx.fillStyle = U.rgb(U.mul(base, lit));
      ctx.fill();
    }
    // 石のざらざら・苔
    ctx.save();
    ctx.beginPath(); pts.forEach(function (p, i) { if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); }); ctx.closePath(); ctx.clip();
    for (var k = 0; k < 120; k++) {
      var ka = r() * U.TAU, kd = Math.sqrt(r()) * R;
      ctx.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.10)';
      ctx.beginPath(); ctx.arc(Math.cos(ka) * kd, Math.sin(ka) * kd, (0.6 + r() * 1.8) * R / 40, 0, U.TAU); ctx.fill();
    }
    for (var m = 0; m < 9; m++) {
      var ma = r() * U.TAU, md = (0.5 + r() * 0.5) * R;
      var g = ctx.createRadialGradient(Math.cos(ma) * md, Math.sin(ma) * md, 0, Math.cos(ma) * md, Math.sin(ma) * md, R * (0.1 + r() * 0.18));
      g.addColorStop(0, 'rgba(90,120,40,0.75)'); g.addColorStop(1, 'rgba(90,120,40,0)');
      ctx.fillStyle = g; ctx.fillRect(-R, -R, R * 2, R * 2);
    }
    ctx.restore();
    // 棟（稜線）
    ctx.strokeStyle = 'rgba(230,230,220,0.35)'; ctx.lineWidth = Math.max(1, R * 0.03);
    pts.forEach(function (p) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(p[0], p[1]); ctx.stroke(); });
    ctx.strokeStyle = 'rgba(40,40,35,0.55)'; ctx.lineWidth = Math.max(1, R * 0.035);
    ctx.beginPath(); pts.forEach(function (p, i) { if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); }); ctx.closePath(); ctx.stroke();
    // 屋根の角の わらび手（くるっと上がった先）
    pts.forEach(function (p) {
      var gc = ctx.createRadialGradient(p[0] - R * 0.03, p[1] - R * 0.03, 0, p[0], p[1], R * 0.1);
      gc.addColorStop(0, '#b9b7ad'); gc.addColorStop(1, '#6b695f');
      ctx.fillStyle = gc; ctx.beginPath(); ctx.arc(p[0], p[1], R * 0.09, 0, U.TAU); ctx.fill();
    });
    // 宝珠の台
    ctx.fillStyle = '#8c8a80';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.3, 0, U.TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(40,40,35,0.4)'; ctx.lineWidth = Math.max(1, R * 0.02);
    for (var pe = 0; pe < 8; pe++) { var pa = pe * U.TAU / 8; ctx.beginPath(); ctx.arc(Math.cos(pa) * R * 0.22, Math.sin(pa) * R * 0.22, R * 0.09, 0, U.TAU); ctx.stroke(); }
    // 宝珠
    var hr = R * 0.2;
    var gh = ctx.createRadialGradient(-hr * 0.4, -hr * 0.45, hr * 0.1, 0, 0, hr);
    gh.addColorStop(0, '#c9c7bd'); gh.addColorStop(1, '#6d6b63');
    ctx.fillStyle = gh; ctx.beginPath(); ctx.arc(0, 0, hr, 0, U.TAU); ctx.fill();
    ctx.restore();
  };

  // ---- もみじの枝（上からおおいかぶさる） ----
  A.mapleLeaf = function (ctx, x, y, L, ang, col) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(ang);
    var lobes = [-1.32, -0.66, 0, 0.66, 1.32];
    var lens = [0.64, 0.9, 1, 0.9, 0.64];
    var wids = [0.46, 0.58, 0.62, 0.58, 0.46];
    var g = ctx.createRadialGradient(-L * 0.2, -L * 0.3, 0, 0, -L * 0.2, L * 1.1);
    g.addColorStop(0, U.rgb(U.lighten(col, 0.22)));
    g.addColorStop(0.6, U.rgb(col));
    g.addColorStop(1, U.rgb(U.darken(col, 0.18)));
    ctx.fillStyle = g;
    for (var i = 0; i < lobes.length; i++) {
      ctx.save(); ctx.rotate(lobes[i]);
      petalPath(ctx, L * lens[i], L * wids[i]);
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(0, -L * 0.08, L * 0.3, 0, U.TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,210,0.38)'; ctx.lineWidth = Math.max(0.6, L * 0.03);
    for (var j = 0; j < lobes.length; j++) {
      ctx.save(); ctx.rotate(lobes[j]);
      ctx.beginPath(); ctx.moveTo(0, L * 0.05); ctx.lineTo(0, -L * lens[j] * 0.9); ctx.stroke();
      ctx.restore();
    }
    ctx.strokeStyle = U.rgb(U.darken(col, 0.45)); ctx.lineWidth = Math.max(1, L * 0.05);
    ctx.beginPath(); ctx.moveTo(0, L * 0.05); ctx.lineTo(0, L * 0.42); ctx.stroke();
    ctx.restore();
  };

  // ---- お手本の手 ----
  A.hand = function (ctx, x, y, s, press, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(-0.45);
    var k = 1 - press * 0.08;
    ctx.scale(s * k, s * k);
    // 押したときの光の輪
    if (press > 0.05) {
      ctx.save();
      ctx.globalAlpha = alpha * press * 0.8;
      ctx.beginPath(); ctx.arc(0, 0, 26 + (1 - press) * 10, 0, U.TAU);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 4; ctx.stroke();
      ctx.restore();
    }
    // 影
    ctx.fillStyle = 'rgba(0,30,40,0.25)';
    handPath(ctx, 6, 8);
    ctx.fill();
    // 手
    handPath(ctx, 0, 0);
    var g = ctx.createLinearGradient(-20, 0, 30, 60);
    g.addColorStop(0, '#fff6ec'); g.addColorStop(1, '#f3d7c2');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(150,100,80,0.7)'; ctx.lineWidth = 2.5; ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = 'rgba(150,100,80,0.45)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(10, 46); ctx.lineTo(10, 54); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(22, 48); ctx.lineTo(22, 55); ctx.stroke();
    ctx.restore();
  };
  function handPath(ctx, ox, oy) {
    ctx.beginPath();
    ctx.moveTo(ox - 9, oy + 4);
    ctx.quadraticCurveTo(ox - 9, oy - 6, ox, oy - 6);           // 指先
    ctx.quadraticCurveTo(ox + 9, oy - 6, ox + 9, oy + 4);
    ctx.lineTo(ox + 9, oy + 38);
    ctx.quadraticCurveTo(ox + 16, oy + 34, ox + 21, oy + 40);   // 中指
    ctx.quadraticCurveTo(ox + 28, oy + 37, ox + 33, oy + 44);   // くすり指
    ctx.quadraticCurveTo(ox + 40, oy + 43, ox + 42, oy + 52);   // 小指
    ctx.lineTo(ox + 42, oy + 66);
    ctx.quadraticCurveTo(ox + 40, oy + 86, ox + 18, oy + 88);
    ctx.lineTo(ox + 2, oy + 88);
    ctx.quadraticCurveTo(ox - 14, oy + 84, ox - 20, oy + 66);
    ctx.lineTo(ox - 26, oy + 50);                                // 親指
    ctx.quadraticCurveTo(ox - 30, oy + 40, ox - 22, oy + 38);
    ctx.quadraticCurveTo(ox - 14, oy + 38, ox - 9, oy + 48);
    ctx.closePath();
  }
  return A;
})();
