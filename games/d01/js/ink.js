'use strict';
/* 透明なプラ板と、指で描くマーカーのインク */
(function () {
  const I = (G.Ink = {});
  let L, S;
  let ink, inkG, ring, ringG, base, glare;
  const pool = [];
  I.strokes = [];
  I.active = new Map();
  I.wet = [];
  I.unitW = 0.036;           // 線の太さ（板の幅を1とした単位）
  I.view = { x: 0, y: 0, alpha: 1, hidden: false };

  I.A = () => L.sheet.h / L.sheet.w;
  I.toUnits = (px, py) => ({ x: (px - L.sheet.x) / L.sheet.w, y: (py - L.sheet.y) / L.sheet.w });
  I.hasInk = () => I.strokes.length > 0 || I.active.size > 0;

  I.layout = function () {
    L = G.L;
    S = L.sheet.w * L.dpr;
    ink = G.canvas(L.sheet.w * L.dpr, L.sheet.h * L.dpr);
    inkG = ink.getContext('2d');
    ring = G.canvas(ink.width, ink.height);
    ringG = ring.getContext('2d');
    pool.length = 0;
    buildBase();
    // 既存の線を描き直す
    const old = I.strokes;
    I.strokes = [];
    old.forEach((st) => {
      const cv = getPool();
      strokePath(cv.g, st, S, G.rgb(G.PALETTE[st.c]), 0, 0, 0);
      commitCanvas(cv, st);
      releasePool(cv);
      I.strokes.push(st);
    });
    // 描いている途中の線も、新しい解像度のキャンバスに描き直す
    for (const a of I.active.values()) {
      a.cv = getPool();
      strokePath(a.cv.g, a.st, S, G.rgb(G.PALETTE[a.st.c]), 0, 0, 0);
    }
  };

  function getPool() {
    let cv = pool.find((p) => !p.used);
    if (!cv) {
      const c = G.canvas(ink.width, ink.height);
      cv = { c, g: c.getContext('2d'), used: false };
      pool.push(cv);
    }
    cv.used = true;
    cv.g.clearRect(0, 0, cv.c.width, cv.c.height);
    return cv;
  }
  function releasePool(cv) {
    cv.used = false;
  }

  function buildBase() {
    const s = L.sheet, d = L.dpr, pad = 24;
    base = G.canvas((s.w + pad * 2) * d, (s.h + pad * 2) * d);
    const g = base.getContext('2d');
    g.setTransform(d, 0, 0, d, pad * d, pad * d);
    const r = 5;
    // 影
    g.save();
    g.shadowColor = 'rgba(70,50,25,0.22)';
    g.shadowBlur = 10 * d;
    g.shadowOffsetX = 3 * d;
    g.shadowOffsetY = 6 * d;
    G.roundRect(g, 0, 0, s.w, s.h, r);
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.fill();
    g.restore();
    // 板そのもの（わずかに青白い透明）
    G.roundRect(g, 0, 0, s.w, s.h, r);
    const pg = g.createLinearGradient(0, 0, s.w, s.h);
    pg.addColorStop(0, 'rgba(236,246,255,0.26)');
    pg.addColorStop(0.5, 'rgba(250,252,255,0.14)');
    pg.addColorStop(1, 'rgba(236,244,252,0.22)');
    g.fillStyle = pg;
    g.fill();
    // ふち
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 1.6;
    G.roundRect(g, 1, 1, s.w - 2, s.h - 2, r);
    g.stroke();
    g.strokeStyle = 'rgba(90,80,65,0.28)';
    g.lineWidth = 0.8;
    G.roundRect(g, -0.4, -0.4, s.w + 0.8, s.h + 0.8, r);
    g.stroke();
    // 右下の角が少し浮いている
    const cg = g.createRadialGradient(s.w, s.h, 0, s.w, s.h, s.w * 0.14);
    cg.addColorStop(0, 'rgba(255,255,255,0.3)');
    cg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = cg;
    g.fillRect(s.w * 0.8, s.h * 0.7, s.w * 0.2, s.h * 0.3);

    glare = G.canvas(s.w * d, s.h * d);
    const gg = glare.getContext('2d');
    gg.setTransform(d, 0, 0, d, 0, 0);
    G.roundRect(gg, 0, 0, s.w, s.h, r);
    gg.clip();
    gg.save();
    gg.translate(s.w * 0.12, 0);
    gg.transform(1, 0, -0.5, 1, 0, 0);
    const lg = gg.createLinearGradient(0, 0, s.w * 0.22, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.5, 'rgba(255,255,255,0.13)');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    gg.fillStyle = lg;
    gg.fillRect(0, 0, s.w * 0.22, s.h);
    gg.restore();
    // 窓の映りこみ
    const wg = gg.createLinearGradient(0, 0, 0, s.h * 0.25);
    wg.addColorStop(0, 'rgba(255,255,255,0.12)');
    wg.addColorStop(1, 'rgba(255,255,255,0)');
    gg.fillStyle = wg;
    gg.fillRect(s.w * 0.1, 0, s.w * 0.8, s.h * 0.25);
    I.base = base;
    I.basePad = pad;
  }

  function wobbly(g, x, y, r, seed) {
    g.beginPath();
    const n = 22;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const k = 1 + 0.07 * Math.sin(a * 3 + seed) + 0.045 * Math.sin(a * 5 + seed * 2.3) + 0.03 * Math.sin(a * 8 + seed * 0.7);
      const px = x + Math.cos(a) * r * k, py = y + Math.sin(a) * r * k;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fill();
  }

  // stroke: {c, w, pts:[x,y,...], blobs:[[x,y,r,seed]]}
  function strokePath(g, st, sc, color, inset, ox, oy) {
    g.fillStyle = color;
    g.strokeStyle = color;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const lw = Math.max(0.6, st.w * sc - 2 * inset);
    const p = st.pts;
    if (p.length <= 2) {
      g.beginPath();
      g.arc((p[0] - ox) * sc, (p[1] - oy) * sc, lw / 2, 0, Math.PI * 2);
      g.fill();
    } else {
      g.lineWidth = lw;
      g.beginPath();
      g.moveTo((p[0] - ox) * sc, (p[1] - oy) * sc);
      for (let i = 2; i < p.length; i += 2) g.lineTo((p[i] - ox) * sc, (p[i + 1] - oy) * sc);
      g.stroke();
    }
    for (const b of st.blobs) wobbly(g, (b[0] - ox) * sc, (b[1] - oy) * sc, Math.max(0.3, b[2] * sc - inset), b[3]);
  }
  I.strokePath = strokePath;

  function darkOf(c) {
    return G.rgb(G.shade(G.PALETTE[c], 0.62));
  }

  function commitCanvas(cv, st) {
    inkG.save();
    inkG.globalCompositeOperation = 'multiply';
    inkG.globalAlpha = 0.86;
    inkG.drawImage(cv.c, 0, 0);
    // 乾くとふちが少し濃くなる（プラスチックの上のインク）
    ringG.globalCompositeOperation = 'source-over';
    ringG.clearRect(0, 0, ring.width, ring.height);
    strokePath(ringG, st, S, darkOf(st.c), 0, 0, 0);
    ringG.globalCompositeOperation = 'destination-out';
    strokePath(ringG, st, S, '#000', Math.max(1.2, S * 0.0028), 0, 0);
    ringG.globalCompositeOperation = 'source-over';
    inkG.globalAlpha = 0.5;
    inkG.drawImage(ring, 0, 0);
    inkG.restore();
  }

  // 任意のキャンバスに線データを描く（宝石用）
  I.renderStrokes = function (g, strokes, sc, ox, oy, w, h) {
    const tmp = G.canvas(w, h), tg = tmp.getContext('2d');
    const rg2 = G.canvas(w, h), rgg = rg2.getContext('2d');
    for (const st of strokes) {
      tg.clearRect(0, 0, w, h);
      strokePath(tg, st, sc, G.rgb(G.PALETTE[st.c]), 0, ox, oy);
      g.save();
      g.globalCompositeOperation = 'multiply';
      g.globalAlpha = 0.88;
      g.drawImage(tmp, 0, 0);
      rgg.globalCompositeOperation = 'source-over';
      rgg.clearRect(0, 0, w, h);
      strokePath(rgg, st, sc, darkOf(st.c), 0, ox, oy);
      rgg.globalCompositeOperation = 'destination-out';
      strokePath(rgg, st, sc, '#000', Math.max(0.6, sc * 0.003), ox, oy);
      g.globalAlpha = 0.45;
      g.drawImage(rg2, 0, 0);
      g.restore();
    }
  };

  I.begin = function (id, X, Y, c) {
    const st = { c, w: I.unitW, pts: [X, Y], blobs: [] };
    const cv = getPool();
    const a = { st, cv, lx: X, ly: Y, hx: X, hy: Y, hold: 0, blob: null, speed: 0 };
    I.active.set(id, a);
    cv.g.fillStyle = G.rgb(G.PALETTE[c]);
    cv.g.beginPath();
    cv.g.arc(X * S, Y * S, (st.w * S) / 2, 0, Math.PI * 2);
    cv.g.fill();
    I.wet.push({ st, t: 0, live: true });
  };

  I.move = function (id, X, Y) {
    const a = I.active.get(id);
    if (!a) return 0;
    const d = Math.hypot(X - a.lx, Y - a.ly) * L.sheet.w;
    if (d < 1.2) return 0;
    const st = a.st;
    const g = a.cv.g;
    g.strokeStyle = G.rgb(G.PALETTE[st.c]);
    g.lineWidth = st.w * S;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(a.lx * S, a.ly * S);
    g.lineTo(X * S, Y * S);
    g.stroke();
    st.pts.push(X, Y);
    a.lx = X;
    a.ly = Y;
    if (Math.hypot(X - a.hx, Y - a.hy) * L.sheet.w > 7) {
      a.hx = X;
      a.hy = Y;
      a.hold = 0;
      a.blob = null;
    }
    return d;
  };

  I.end = function (id) {
    const a = I.active.get(id);
    if (!a) return;
    I.active.delete(id);
    commitCanvas(a.cv, a.st);
    releasePool(a.cv);
    I.strokes.push(a.st);
    const w = I.wet.find((e) => e.st === a.st);
    if (w) { w.live = false; w.t = 0; }
  };

  I.update = function (dt) {
    for (const a of I.active.values()) {
      a.hold += dt;
      // 指を止めるとインクがじわっと広がる
      if (a.hold > 0.22) {
        if (!a.blob) {
          a.blob = [a.lx, a.ly, a.st.w / 2, Math.random() * 10];
          a.st.blobs.push(a.blob);
        }
        const k = G.easeOutCubic((a.hold - 0.22) / 2.8);
        a.blob[2] = a.st.w / 2 + a.st.w * 1.35 * k;
        a.cv.g.fillStyle = G.rgb(G.PALETTE[a.st.c]);
        wobbly(a.cv.g, a.blob[0] * S, a.blob[1] * S, a.blob[2] * S, a.blob[3]);
      }
    }
    for (let i = I.wet.length - 1; i >= 0; i--) {
      const w = I.wet[i];
      if (!w.live) {
        w.t += dt;
        if (w.t > 2.2) I.wet.splice(i, 1);
      }
    }
  };

  I.clear = function () {
    I.strokes = [];
    I.active.clear();
    I.wet = [];
    pool.forEach((p) => (p.used = false));
    inkG.clearRect(0, 0, ink.width, ink.height);
  };

  I.cancelAll = function () {
    for (const id of Array.from(I.active.keys())) I.end(id);
  };

  // ------------------------------------------------------------ 描画
  I.draw = function (g, opts) {
    const s = L.sheet;
    const v = I.view;
    if (v.hidden || v.alpha <= 0.001) return;
    g.save();
    g.translate(s.x + v.x, s.y + v.y);
    g.globalAlpha = v.alpha;
    const pad = I.basePad;
    if (!(opts && opts.noBase)) g.drawImage(base, -pad, -pad, s.w + pad * 2, s.h + pad * 2);
    if (!(opts && opts.noInk)) drawInk(g, s);
    g.restore();
  };

  function drawInk(g, s) {
    const v = I.view;
    g.globalCompositeOperation = 'multiply';
    g.drawImage(ink, 0, 0, s.w, s.h);
    for (const a of I.active.values()) {
      g.globalAlpha = 0.86 * v.alpha;
      g.drawImage(a.cv.c, 0, 0, s.w, s.h);
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 0.22 * v.alpha;
    g.drawImage(ink, 0, 0, s.w, s.h);
    for (const a of I.active.values()) g.drawImage(a.cv.c, 0, 0, s.w, s.h);
    // ぬれたインクのつや
    for (const w of I.wet) {
      const al = w.live ? 0.6 : 0.6 * (1 - G.smooth(w.t / 2.2));
      if (al <= 0.01) continue;
      const st = w.st;
      g.globalAlpha = al * v.alpha;
      g.save();
      g.translate(-st.w * s.w * 0.16, -st.w * s.w * 0.2);
      g.strokeStyle = 'rgba(255,255,255,0.75)';
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.lineWidth = st.w * s.w * 0.22;
      const p = st.pts;
      if (p.length > 2) {
        g.beginPath();
        g.moveTo(p[0] * s.w, p[1] * s.w);
        for (let i = 2; i < p.length; i += 2) g.lineTo(p[i] * s.w, p[i + 1] * s.w);
        g.stroke();
      }
      g.fillStyle = 'rgba(255,255,255,0.7)';
      for (const b of st.blobs) {
        g.beginPath();
        g.ellipse(b[0] * s.w - b[2] * s.w * 0.15, b[1] * s.w - b[2] * s.w * 0.2, b[2] * s.w * 0.5, b[2] * s.w * 0.28, -0.5, 0, Math.PI * 2);
        g.fill();
      }
      if (p.length <= 2 && st.blobs.length === 0) {
        g.beginPath();
        g.ellipse(p[0] * s.w, p[1] * s.w, st.w * s.w * 0.22, st.w * s.w * 0.13, -0.5, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }
    g.globalAlpha = v.alpha;
    g.globalCompositeOperation = 'screen';
    g.drawImage(glare, 0, 0, s.w, s.h);
    g.globalCompositeOperation = 'source-over';
  }

  // ------------------------------------------------------------ 形を切りぬく
  // 描いた線を包む、角の丸い形（凸包＋余白）
  I.outlineFor = function (strokes, A) {
    const pts = [];
    const cl = (x, y) => pts.push([G.clamp(x, 0, 1), G.clamp(y, 0, A)]);
    for (const st of strokes) {
      const hw = st.w / 2;
      const p = st.pts;
      const step = p.length > 400 ? 4 : 2;
      for (let i = 0; i < p.length; i += step) {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          cl(p[i] + Math.cos(a) * hw, p[i + 1] + Math.sin(a) * hw);
        }
      }
      for (const b of st.blobs) {
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          cl(b[0] + Math.cos(a) * b[2] * 1.12, b[1] + Math.sin(a) * b[2] * 1.12);
        }
      }
    }
    const hull = G.hull(pts);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    hull.forEach((q) => {
      x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]);
      x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]);
    });
    const dim0 = Math.max(x1 - x0, y1 - y0);
    const m = 0.03 + 0.03 * G.clamp(dim0, 0, 1);
    // 余白をつけた輪郭（折れ線）
    let cx = 0, cy = 0;
    hull.forEach((q) => { cx += q[0]; cy += q[1]; });
    cx /= hull.length; cy /= hull.length;
    const n = hull.length;
    const poly = [];
    // 法線の向きを確認
    let sign = 1;
    if (n >= 2) {
      const a = hull[0], b = hull[1 % n];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      const nx = dy / len, ny = -dx / len;
      const mx = (a[0] + b[0]) / 2 - cx, my = (a[1] + b[1]) / 2 - cy;
      if (nx * mx + ny * my < 0) sign = -1;
    }
    const normalOf = (a, b) => {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      return [(sign * dy) / len, (sign * -dx) / len];
    };
    if (n < 3) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        poly.push([cx + Math.cos(a) * m, cy + Math.sin(a) * m]);
      }
    } else {
      for (let i = 0; i < n; i++) {
        const prev = hull[(i - 1 + n) % n], cur = hull[i], next = hull[(i + 1) % n];
        const n0 = normalOf(prev, cur), n1 = normalOf(cur, next);
        let a0 = Math.atan2(n0[1], n0[0]), a1 = Math.atan2(n1[1], n1[0]);
        let da = a1 - a0;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        const steps = Math.max(1, Math.ceil(Math.abs(da) / 0.25));
        for (let k = 0; k <= steps; k++) {
          const a = a0 + (da * k) / steps;
          poly.push([cur[0] + Math.cos(a) * m, cur[1] + Math.sin(a) * m]);
        }
      }
    }
    // 板の外にははみ出さない
    poly.forEach((q) => { q[0] = G.clamp(q[0], 0, 1); q[1] = G.clamp(q[1], 0, A); });
    let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
    poly.forEach((q) => {
      bx0 = Math.min(bx0, q[0]); by0 = Math.min(by0, q[1]);
      bx1 = Math.max(bx1, q[0]); by1 = Math.max(by1, q[1]);
    });
    const bbox = { x: bx0, y: by0, w: Math.max(0.02, bx1 - bx0), h: Math.max(0.02, by1 - by0) };
    const dim = Math.max(bbox.w, bbox.h);
    // 穴の位置：重心の真上、上のふちの少し内側
    const mw = 96, sc = mw / dim;
    const mc = G.canvas(Math.ceil(bbox.w * sc) + 2, Math.ceil(bbox.h * sc) + 2);
    const mg = mc.getContext('2d');
    mg.fillStyle = '#fff';
    mg.beginPath();
    poly.forEach((q, i) => {
      const px = (q[0] - bbox.x) * sc, py = (q[1] - bbox.y) * sc;
      if (i === 0) mg.moveTo(px, py);
      else mg.lineTo(px, py);
    });
    mg.closePath();
    mg.fill();
    const md = mg.getImageData(0, 0, mc.width, mc.height).data;
    let sx = 0, sy = 0, cnt = 0;
    for (let y = 0; y < mc.height; y++) {
      for (let x = 0; x < mc.width; x++) {
        if (md[(y * mc.width + x) * 4 + 3] > 127) { sx += x; sy += y; cnt++; }
      }
    }
    const gcx = cnt ? sx / cnt : mc.width / 2, gcy = cnt ? sy / cnt : mc.height / 2;
    let ytop = 0;
    const col = Math.round(gcx);
    for (let y = 0; y < mc.height; y++) {
      if (md[(y * mc.width + col) * 4 + 3] > 127) { ytop = y; break; }
    }
    const hr = G.clamp(0.03 * dim + 0.008, 0.013, 0.03);
    const hole = {
      x: bbox.x + gcx / sc,
      y: bbox.y + ytop / sc + Math.max(m * 0.5, hr * 1.55),
      r: hr,
    };
    return { poly, bbox, dim, hole, m, centroid: { x: bbox.x + gcx / sc, y: bbox.y + gcy / sc } };
  };

  I.pathPoly = function (g, poly, sc, ox, oy) {
    g.beginPath();
    poly.forEach((q, i) => {
      const px = (q[0] - ox) * sc, py = (q[1] - oy) * sc;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    });
    g.closePath();
  };

  // 切りぬいた一枚（2D表示用 / WebGL テクスチャ用 / 残りの板）
  I.buildPiece = function () {
    I.cancelAll();
    const A = I.A();
    const ol = I.outlineFor(I.strokes, A);
    const b = ol.bbox;
    const d = L.dpr;
    const pw = Math.ceil(b.w * S), ph = Math.ceil(b.h * S);
    // 2D 用
    const piece = G.canvas(pw, ph);
    const pg = piece.getContext('2d');
    I.pathPoly(pg, ol.poly, S, b.x, b.y);
    pg.save();
    pg.clip();
    pg.fillStyle = 'rgba(240,248,255,0.2)';
    pg.fillRect(0, 0, pw, ph);
    pg.globalCompositeOperation = 'multiply';
    pg.drawImage(ink, b.x * S, b.y * S, pw, ph, 0, 0, pw, ph);
    pg.globalCompositeOperation = 'source-over';
    pg.globalAlpha = 0.5;
    pg.drawImage(ink, b.x * S, b.y * S, pw, ph, 0, 0, pw, ph);
    pg.restore();
    pg.strokeStyle = 'rgba(255,255,255,0.9)';
    pg.lineWidth = 1.4 * d;
    I.pathPoly(pg, ol.poly, S, b.x, b.y);
    pg.stroke();
    pg.strokeStyle = 'rgba(80,70,60,0.25)';
    pg.lineWidth = 0.6 * d;
    pg.stroke();
    // WebGL 用（最大 768px）
    const k = Math.min(1, 768 / Math.max(pw, ph));
    const tw = Math.max(4, Math.round(pw * k)), th = Math.max(4, Math.round(ph * k));
    const tex = G.canvas(tw, th);
    const tg = tex.getContext('2d');
    tg.fillStyle = 'rgba(246,250,255,0.3)';
    tg.fillRect(0, 0, tw, th);
    tg.drawImage(ink, b.x * S, b.y * S, pw, ph, 0, 0, tw, th);
    tg.globalCompositeOperation = 'destination-in';
    tg.fillStyle = '#000';
    I.pathPoly(tg, ol.poly, S * k, b.x, b.y);
    tg.fill();
    // 穴は焼く前にあける
    tg.globalCompositeOperation = 'destination-out';
    tg.beginPath();
    tg.arc((ol.hole.x - b.x) * S * k, (ol.hole.y - b.y) * S * k, ol.hole.r * S * k, 0, Math.PI * 2);
    tg.fill();
    // 残りの板
    const pad = I.basePad;
    const scrap = G.canvas(base.width, base.height);
    const sg = scrap.getContext('2d');
    sg.drawImage(base, 0, 0);
    sg.setTransform(d, 0, 0, d, pad * d, pad * d);
    sg.globalCompositeOperation = 'destination-out';
    sg.fillStyle = '#000';
    I.pathPoly(sg, ol.poly, L.sheet.w, 0, 0);
    sg.fill();
    sg.globalCompositeOperation = 'source-over';
    sg.strokeStyle = 'rgba(255,255,255,0.8)';
    sg.lineWidth = 1.2;
    sg.stroke();
    return {
      outline: ol,
      strokes: I.strokes.map((st) => ({ c: st.c, w: st.w, pts: st.pts.slice(), blobs: st.blobs.map((x) => x.slice()) })),
      piece, tex, scrap,
    };
  };

  // 切りぬいた形を板の上でかく（はさみの光の線用）
  I.outlineScreen = function (ol) {
    const s = L.sheet;
    return ol.poly.map((q) => [s.x + q[0] * s.w, s.y + q[1] * s.w]);
  };
})();
