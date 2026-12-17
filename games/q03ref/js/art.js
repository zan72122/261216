'use strict';
// 描画（すべて図形で描く。文字は使わない）
(function () {
  const TAU = Q.TAU;
  const { rgb, mix, lighten, darken, clamp } = Q;
  const OUT = 'rgba(86,56,42,0.92)';
  const A = Q.Art = {};

  function ell(ctx, x, y, rx, ry, rot) {
    ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot || 0, 0, TAU);
  }
  function circ(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(0.01, r), 0, TAU); }
  function fs(ctx, fill, stroke, lw) {
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
  }
  A.ell = ell; A.circ = circ;

  // ---------------------------------------------------------------- 果物
  function bodyGrad(ctx, r, col, shine) {
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.05, 0, 0, r * 1.15);
    g.addColorStop(0, rgb(lighten(col, 0.38 + shine * 0.25)));
    g.addColorStop(0.5, rgb(col));
    g.addColorStop(1, rgb(darken(col, 0.22)));
    return g;
  }
  function highlight(ctx, r, x, y, s, a) {
    ell(ctx, x * r, y * r, 0.2 * r * s, 0.11 * r * s, -0.75);
    ctx.fillStyle = 'rgba(255,255,255,' + a + ')'; ctx.fill();
    circ(ctx, (x + 0.2) * r, (y - 0.2) * r, 0.045 * r * s);
    ctx.fill();
  }
  function leafShape(ctx, x, y, len, wid, rot, col) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.5, -wid, len, 0);
    ctx.quadraticCurveTo(len * 0.5, wid, 0, 0);
    ctx.fillStyle = rgb(col); ctx.fill();
    ctx.strokeStyle = rgb(darken(col, 0.35), 0.8); ctx.lineWidth = Math.max(0.8, wid * 0.18); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(len * 0.1, 0); ctx.lineTo(len * 0.85, 0);
    ctx.strokeStyle = rgb(darken(col, 0.25), 0.6); ctx.lineWidth = Math.max(0.6, wid * 0.12); ctx.stroke();
    ctx.restore();
  }
  A.leafShape = leafShape;

  // ctx は果物の中心。col は色、deep は濃さ(0..1)、bites はかじり跡の角度（画面基準）
  A.fruit = function (ctx, type, r, col, deep, bites, rot, small) {
    const T = Q.TYPES[type];
    const hasBites = bites && bites.length > 0;
    const lw = Math.max(1.1, r * 0.045);
    const outline = rgb(darken(col, 0.55), 0.55 + deep * 0.2);
    rot = rot || 0;
    ctx.save();
    ctx.rotate(rot);
    if (hasBites) {
      ctx.beginPath(); ctx.rect(-r * 3, -r * 3, r * 6, r * 6);
      for (const b of bites) {
        const bx = Math.cos(b - rot) * r, by = Math.sin(b - rot) * r;
        ctx.moveTo(bx + r * 0.36, by); ctx.arc(bx, by, r * 0.36, 0, TAU);
      }
      ctx.clip('evenodd');
    }
    if (type === 'apple') {
      // 茎と葉（後ろ）
      ctx.beginPath(); ctx.moveTo(0, -r * 0.6);
      ctx.quadraticCurveTo(-r * 0.02, -r * 0.95, r * 0.12, -r * 1.1);
      ctx.strokeStyle = '#7a4a2a'; ctx.lineWidth = Math.max(1.4, r * 0.09); ctx.lineCap = 'round'; ctx.stroke();
      if (!small || r > 6) leafShape(ctx, r * 0.06, -r * 0.92, r * 0.55, r * 0.2, -0.45, T.leaf);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.7);
      ctx.bezierCurveTo(r * 0.45, -r * 1.08, r * 1.12, -r * 0.8, r * 1.0, -r * 0.04);
      ctx.bezierCurveTo(r * 0.95, r * 0.6, r * 0.5, r * 1.02, 0, r * 0.9);
      ctx.bezierCurveTo(-r * 0.5, r * 1.02, -r * 0.95, r * 0.6, -r * 1.0, -r * 0.04);
      ctx.bezierCurveTo(-r * 1.12, -r * 0.8, -r * 0.45, -r * 1.08, 0, -r * 0.7);
      ctx.closePath();
      ctx.fillStyle = bodyGrad(ctx, r, col, deep); ctx.fill();
      ctx.strokeStyle = outline; ctx.lineWidth = lw; ctx.stroke();
      if (!small) {
        ctx.fillStyle = rgb(lighten(col, 0.5), 0.35);
        const sp = [[0.35, 0.2], [0.55, -0.15], [0.15, 0.5], [-0.15, 0.25], [0.6, 0.35], [-0.5, 0.45]];
        for (const p of sp) { circ(ctx, p[0] * r, p[1] * r, r * 0.03); ctx.fill(); }
      }
      highlight(ctx, r, -0.45, -0.3, 1, 0.55 + deep * 0.3);
    } else if (type === 'orange') {
      ell(ctx, 0, 0, r * 1.03, r * 0.95);
      ctx.fillStyle = bodyGrad(ctx, r, col, deep); ctx.fill();
      ctx.strokeStyle = outline; ctx.lineWidth = lw; ctx.stroke();
      if (!small) {
        ctx.fillStyle = rgb(darken(col, 0.18), 0.35);
        const sp = [[0.3, 0.1], [0.55, 0.35], [0.1, 0.55], [-0.25, 0.4], [-0.55, 0.15], [0.62, -0.2], [-0.1, 0.1], [0.3, 0.62], [-0.45, 0.6]];
        for (const p of sp) { circ(ctx, p[0] * r, p[1] * r, r * 0.035); ctx.fill(); }
      }
      // へた
      ctx.fillStyle = rgb(T.leaf);
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * TAU - Math.PI / 2;
        ell(ctx, Math.cos(a) * r * 0.09, -r * 0.88 + Math.sin(a) * r * 0.05, r * 0.08, r * 0.045, a); ctx.fill();
      }
      circ(ctx, 0, -r * 0.88, r * 0.05); ctx.fillStyle = rgb(darken(T.leaf, 0.3)); ctx.fill();
      if (!small || r > 6) leafShape(ctx, r * 0.04, -r * 0.9, r * 0.5, r * 0.18, -0.7, T.leaf);
      highlight(ctx, r, -0.45, -0.32, 1, 0.5 + deep * 0.3);
    } else if (type === 'peach') {
      if (!small || r > 6) {
        leafShape(ctx, -r * 0.02, -r * 0.82, r * 0.55, r * 0.2, -2.6, T.leaf);
        leafShape(ctx, r * 0.02, -r * 0.84, r * 0.6, r * 0.21, -0.5, T.leaf);
      }
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.86);
      ctx.bezierCurveTo(r * 0.62, -r * 1.06, r * 1.06, -r * 0.55, r * 1.0, r * 0.05);
      ctx.bezierCurveTo(r * 0.95, r * 0.68, r * 0.45, r * 1.0, 0, r * 0.95);
      ctx.bezierCurveTo(-r * 0.45, r * 1.0, -r * 0.95, r * 0.68, -r * 1.0, r * 0.05);
      ctx.bezierCurveTo(-r * 1.06, -r * 0.55, -r * 0.62, -r * 1.06, 0, -r * 0.86);
      ctx.closePath();
      const cream = mix([255, 236, 190], col, 0.25 + deep * 0.4);
      const lg = ctx.createLinearGradient(-r * 0.8, r * 0.8, r * 0.7, -r * 0.7);
      lg.addColorStop(0, rgb(cream)); lg.addColorStop(0.55, rgb(mix(cream, col, 0.6))); lg.addColorStop(1, rgb(col));
      ctx.fillStyle = lg; ctx.fill();
      const bg = ctx.createRadialGradient(r * 0.35, -r * 0.25, 0, r * 0.35, -r * 0.25, r * 0.9);
      bg.addColorStop(0, rgb(darken(col, 0.05), 0.75)); bg.addColorStop(1, rgb(col, 0));
      ctx.fillStyle = bg; ctx.fill();
      ctx.strokeStyle = outline; ctx.lineWidth = lw; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -r * 0.8);
      ctx.quadraticCurveTo(-r * 0.32, -r * 0.2, -r * 0.08, r * 0.45);
      ctx.strokeStyle = rgb(darken(col, 0.28), 0.45); ctx.lineWidth = Math.max(1, r * 0.05); ctx.stroke();
      highlight(ctx, r, -0.5, -0.25, 1, 0.5 + deep * 0.3);
    } else if (type === 'grape') {
      ctx.beginPath(); ctx.moveTo(0, -r * 0.7); ctx.quadraticCurveTo(-r * 0.05, -r * 0.95, r * 0.08, -r * 1.12);
      ctx.strokeStyle = '#7a5a2a'; ctx.lineWidth = Math.max(1.4, r * 0.08); ctx.lineCap = 'round'; ctx.stroke();
      if (!small || r > 6) leafShape(ctx, r * 0.05, -r * 0.98, r * 0.62, r * 0.26, -0.35, T.leaf);
      const B = [[-0.5, -0.5], [-0.17, -0.56], [0.17, -0.56], [0.5, -0.5],
                 [-0.36, -0.14], [0, -0.16], [0.36, -0.14],
                 [-0.19, 0.22], [0.19, 0.22], [0, 0.56]];
      const br = r * 0.31;
      for (let i = 0; i < B.length; i++) {
        const bx = B[i][0] * r, by = B[i][1] * r;
        const g = ctx.createRadialGradient(bx - br * 0.35, by - br * 0.4, br * 0.05, bx, by, br * 1.1);
        g.addColorStop(0, rgb(lighten(col, 0.42 + deep * 0.2)));
        g.addColorStop(0.55, rgb(col));
        g.addColorStop(1, rgb(darken(col, 0.28)));
        circ(ctx, bx, by, br); ctx.fillStyle = g; ctx.fill();
        ctx.strokeStyle = outline; ctx.lineWidth = lw * 0.8; ctx.stroke();
        if (!small) { circ(ctx, bx - br * 0.38, by - br * 0.38, br * 0.16); ctx.fillStyle = 'rgba(255,255,255,' + (0.5 + deep * 0.3) + ')'; ctx.fill(); }
      }
    }
    ctx.restore();
    if (hasBites) {
      ctx.save();
      ctx.rotate(rot); A.bodyPath(ctx, type, r); ctx.rotate(-rot); ctx.clip();
      ctx.strokeStyle = rgb(T.flesh); ctx.lineWidth = r * 0.1;
      for (const b of bites) { circ(ctx, Math.cos(b) * r, Math.sin(b) * r, r * 0.36); ctx.stroke(); }
      ctx.restore();
    }
  };

  // 果物の外形（かじり跡の縁を切り抜くため）
  const GRAPE_B = [[-0.5, -0.5], [-0.17, -0.56], [0.17, -0.56], [0.5, -0.5], [-0.36, -0.14], [0, -0.16], [0.36, -0.14], [-0.19, 0.22], [0.19, 0.22], [0, 0.56]];
  A.bodyPath = function (ctx, type, r) {
    ctx.beginPath();
    if (type === 'grape') {
      for (const b of GRAPE_B) { ctx.moveTo(b[0] * r + r * 0.31, b[1] * r); ctx.arc(b[0] * r, b[1] * r, r * 0.31, 0, TAU); }
    } else if (type === 'orange') {
      ctx.ellipse(0, 0, r * 1.03, r * 0.95, 0, 0, TAU);
    } else {
      ctx.arc(0, r * 0.04, r * 0.97, 0, TAU);
    }
  };

  // ---------------------------------------------------------------- きらきら・ハート
  A.star = function (ctx, x, y, s, rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0);
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      ctx.lineTo(Math.cos(a) * s, Math.sin(a) * s);
      ctx.lineTo(Math.cos(a + Math.PI / 4) * s * 0.28, Math.sin(a + Math.PI / 4) * s * 0.28);
    }
    ctx.closePath(); ctx.fill(); ctx.restore();
  };
  A.heart = function (ctx, x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y + 0.8 * s);
    ctx.bezierCurveTo(x - 1.25 * s, y - 0.05 * s, x - 0.65 * s, y - 1.05 * s, x, y - 0.38 * s);
    ctx.bezierCurveTo(x + 0.65 * s, y - 1.05 * s, x + 1.25 * s, y - 0.05 * s, x, y + 0.8 * s);
    ctx.closePath();
  };

  // ---------------------------------------------------------------- 動物
  function eye(ctx, x, y, s, mood) {
    ctx.lineCap = 'round';
    if (mood === 'sleep' || mood === 'blink') {
      ctx.beginPath(); ctx.arc(x, y - 1 * s, 3.2 * s, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.strokeStyle = '#3a2a22'; ctx.lineWidth = 1.9 * s; ctx.stroke();
    } else if (mood === 'happy') {
      ctx.beginPath(); ctx.arc(x, y + 1.6 * s, 3.4 * s, 1.15 * Math.PI, 1.85 * Math.PI);
      ctx.strokeStyle = '#3a2a22'; ctx.lineWidth = 2 * s; ctx.stroke();
    } else {
      circ(ctx, x, y, 3.1 * s); ctx.fillStyle = '#2b1d17'; ctx.fill();
      circ(ctx, x + 1.1 * s, y - 1.2 * s, 1.1 * s); ctx.fillStyle = '#fff'; ctx.fill();
    }
  }
  function cheek(ctx, x, y, r) { circ(ctx, x, y, r); ctx.fillStyle = 'rgba(255,130,150,0.45)'; ctx.fill(); }

  function rabbit(ctx, a, s, lw) {
    const c = a.col, body = rgb(c), inner = 'rgba(255,176,190,0.95)';
    const ch = a.chomp || 0, step = a.walking ? Math.sin(a.ph) : 0;
    ell(ctx, -15 * s + step * 3 * s, -5 * s, 13 * s, 6.5 * s); fs(ctx, rgb(darken(c, 0.06)), OUT, lw);
    circ(ctx, -28 * s, -28 * s, 8 * s); fs(ctx, rgb(lighten(c, 0.4)), OUT, lw);
    ell(ctx, -4 * s, -25 * s, 24 * s, 20 * s); fs(ctx, body, OUT, lw);
    ell(ctx, 4 * s, -21 * s, 12 * s, 12 * s); ctx.fillStyle = rgb(lighten(c, 0.45), 0.7); ctx.fill();
    ell(ctx, 13 * s - step * 3 * s, -4 * s, 8 * s, 5 * s); fs(ctx, body, OUT, lw);
    const hx = 16 * s + ch * 4 * s, hy = -48 * s + ch * 7 * s;
    const droop = a.mood === 'sleep' ? 0.9 : 0;
    const sw = Math.sin(a.t * 2.2) * 0.06;
    ctx.save(); ctx.translate(hx - 5 * s, hy - 11 * s); ctx.rotate(-0.35 - droop + sw);
    ell(ctx, 0, -17 * s, 6.5 * s, 18 * s); fs(ctx, body, OUT, lw);
    ell(ctx, 0, -16 * s, 3.2 * s, 12 * s); ctx.fillStyle = inner; ctx.fill();
    ctx.restore();
    ctx.save(); ctx.translate(hx + 4 * s, hy - 13 * s); ctx.rotate(0.14 - droop * 0.7 - sw);
    ell(ctx, 0, -17 * s, 6.5 * s, 18 * s); fs(ctx, body, OUT, lw);
    ell(ctx, 0, -16 * s, 3.2 * s, 12 * s); ctx.fillStyle = inner; ctx.fill();
    ctx.restore();
    circ(ctx, hx, hy, 18 * s); fs(ctx, body, OUT, lw);
    eye(ctx, hx + 8 * s, hy - 3 * s, s, a.mood);
    cheek(ctx, hx + 9 * s, hy + 6 * s, 4.6 * s);
    circ(ctx, hx + 17 * s, hy + 1 * s, 2.4 * s); ctx.fillStyle = '#ff8fa3'; ctx.fill();
    if (ch > 0.45) { ell(ctx, hx + 14 * s, hy + 8.5 * s, 3 * s, 2.6 * s * ch); ctx.fillStyle = '#7a3b3b'; ctx.fill(); }
    if (a.mood === 'happy' && ch < 0.3) {
      ctx.beginPath(); ctx.arc(hx + 13 * s, hy + 6 * s, 3.4 * s, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.strokeStyle = '#5a3030'; ctx.lineWidth = 1.6 * s; ctx.stroke();
    }
  }

  function squirrel(ctx, a, s, lw) {
    const c = a.col, body = rgb(c), belly = 'rgb(250,226,192)';
    const ch = a.chomp || 0, step = a.walking ? Math.sin(a.ph) : 0;
    const tw = Math.sin(a.t * 3) * 2 * s;
    const T = [[-20, -16, 11], [-31, -30, 14], [-33 + tw / s, -48, 15], [-25 + tw / s, -63, 13], [-13 + tw / s, -70, 9]];
    ctx.strokeStyle = OUT; ctx.lineWidth = lw * 2.2;
    for (const t of T) { circ(ctx, t[0] * s, t[1] * s, t[2] * s); ctx.stroke(); }
    ctx.fillStyle = rgb(lighten(c, 0.12));
    for (const t of T) { circ(ctx, t[0] * s, t[1] * s, t[2] * s); ctx.fill(); }
    ctx.fillStyle = rgb(lighten(c, 0.35), 0.6);
    for (const t of T) { circ(ctx, (t[0] + 3) * s, (t[1] - 3) * s, t[2] * 0.5 * s); ctx.fill(); }
    ell(ctx, -6 * s + step * 3 * s, -6 * s, 11 * s, 6.5 * s); fs(ctx, rgb(darken(c, 0.08)), OUT, lw);
    ell(ctx, 0, -22 * s, 17 * s, 18 * s); fs(ctx, body, OUT, lw);
    ell(ctx, 6 * s, -20 * s, 9 * s, 12 * s); ctx.fillStyle = belly; ctx.fill();
    ell(ctx, 9 * s - step * 3 * s, -4 * s, 7 * s, 4.5 * s); fs(ctx, body, OUT, lw);
    const hx = 12 * s + ch * 3 * s, hy = -43 * s + ch * 5 * s;
    ell(ctx, hx - 7 * s, hy - 13 * s, 4.5 * s, 7.5 * s, -0.2); fs(ctx, body, OUT, lw);
    ell(ctx, hx + 4 * s, hy - 14 * s, 4.5 * s, 7.5 * s, 0.2); fs(ctx, body, OUT, lw);
    circ(ctx, hx, hy, 14.5 * s); fs(ctx, body, OUT, lw);
    ell(ctx, hx + 7 * s, hy + 5 * s, 7 * s, 5.5 * s); ctx.fillStyle = belly; ctx.fill();
    eye(ctx, hx + 6 * s, hy - 3 * s, s * 0.95, a.mood);
    cheek(ctx, hx + 6 * s, hy + 5 * s, 3.6 * s);
    circ(ctx, hx + 14 * s, hy + 2 * s, 2.2 * s); ctx.fillStyle = '#5a3328'; ctx.fill();
    // 前足（食べているときは持ち上げる）
    const px = 14 * s + ch * 2 * s, py = (ch > 0 || a.state === 'eat') ? -30 * s : -14 * s;
    ell(ctx, px, py, 4.5 * s, 3.5 * s); fs(ctx, body, OUT, lw * 0.8);
    if (ch > 0.45) { ell(ctx, hx + 12 * s, hy + 7.5 * s, 2.4 * s, 2 * s * ch); ctx.fillStyle = '#7a3b3b'; ctx.fill(); }
  }

  function bear(ctx, a, s, lw) {
    const c = a.col, body = rgb(c), light = 'rgb(242,218,184)';
    const ch = a.chomp || 0, step = a.walking ? Math.sin(a.ph) : 0;
    ell(ctx, -18 * s - step * 3 * s, -8 * s, 9 * s, 8 * s); fs(ctx, rgb(darken(c, 0.15)), OUT, lw);
    ell(ctx, 16 * s + step * 3 * s, -8 * s, 9 * s, 8 * s); fs(ctx, rgb(darken(c, 0.15)), OUT, lw);
    ell(ctx, 0, -31 * s, 30 * s, 26 * s); fs(ctx, body, OUT, lw);
    ell(ctx, 8 * s, -27 * s, 15 * s, 15 * s); ctx.fillStyle = rgb(lighten(c, 0.3), 0.6); ctx.fill();
    ell(ctx, -12 * s + step * 3 * s, -6 * s, 9 * s, 7 * s); fs(ctx, body, OUT, lw);
    ell(ctx, 12 * s - step * 3 * s, -6 * s, 9 * s, 7 * s); fs(ctx, body, OUT, lw);
    const hx = 20 * s + ch * 4 * s, hy = -62 * s + ch * 6 * s;
    circ(ctx, hx - 13 * s, hy - 17 * s, 8 * s); fs(ctx, body, OUT, lw);
    circ(ctx, hx - 13 * s, hy - 17 * s, 4 * s); ctx.fillStyle = light; ctx.fill();
    circ(ctx, hx + 11 * s, hy - 18 * s, 8 * s); fs(ctx, body, OUT, lw);
    circ(ctx, hx + 11 * s, hy - 18 * s, 4 * s); ctx.fillStyle = light; ctx.fill();
    circ(ctx, hx, hy, 22 * s); fs(ctx, body, OUT, lw);
    ell(ctx, hx + 15 * s, hy + 6 * s, 11 * s, 8.5 * s); fs(ctx, light, 'rgba(86,56,42,0.4)', lw * 0.7);
    ell(ctx, hx + 22 * s, hy + 2 * s, 4.2 * s, 3.2 * s); ctx.fillStyle = '#3a2520'; ctx.fill();
    eye(ctx, hx + 6 * s, hy - 5 * s, s * 1.05, a.mood);
    cheek(ctx, hx + 5 * s, hy + 8 * s, 5 * s);
    if (ch > 0.45) { ell(ctx, hx + 17 * s, hy + 11 * s, 3.6 * s, 3 * s * ch); ctx.fillStyle = '#7a3b3b'; ctx.fill(); }
    else if (a.mood === 'happy') {
      ctx.beginPath(); ctx.arc(hx + 17 * s, hy + 8 * s, 3.4 * s, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.strokeStyle = '#5a3030'; ctx.lineWidth = 1.6 * s; ctx.stroke();
    }
  }

  function bird(ctx, a, s, lw) {
    const c = a.col, body = rgb(c);
    const flying = a.flying;
    const ch = a.chomp || 0;
    ctx.save(); ctx.rotate(ch * 0.35);
    if (!flying) {
      ctx.beginPath(); ctx.moveTo(-2 * s, -5 * s); ctx.lineTo(-3 * s, 0); ctx.moveTo(3 * s, -5 * s); ctx.lineTo(3 * s, 0);
      ctx.strokeStyle = '#e08a2a'; ctx.lineWidth = 2 * s; ctx.lineCap = 'round'; ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(-10 * s, -20 * s); ctx.lineTo(-24 * s, -26 * s); ctx.lineTo(-22 * s, -14 * s); ctx.closePath();
    fs(ctx, rgb(darken(c, 0.15)), OUT, lw);
    circ(ctx, 0, -18 * s, 14 * s); fs(ctx, body, OUT, lw);
    ell(ctx, 3 * s, -13 * s, 8 * s, 6 * s); ctx.fillStyle = rgb(lighten(c, 0.45), 0.8); ctx.fill();
    const flap = flying ? Math.sin(a.t * 26) * 0.9 : 0.15;
    ctx.save(); ctx.translate(-3 * s, -20 * s); ctx.rotate(-flap);
    ell(ctx, -4 * s, 0, 10 * s, 6 * s); fs(ctx, rgb(darken(c, 0.12)), OUT, lw);
    ctx.restore();
    eye(ctx, 6 * s, -22 * s, s * 0.85, a.mood);
    cheek(ctx, 7 * s, -15 * s, 3 * s);
    ctx.beginPath(); ctx.moveTo(12 * s, -21 * s); ctx.lineTo(20 * s, -18 * s + ch * 2 * s); ctx.lineTo(12 * s, -15 * s); ctx.closePath();
    fs(ctx, '#f39a2b', OUT, lw * 0.7);
    ctx.restore();
  }

  A.animal = function (ctx, a, s) {
    const lw = Math.max(1.2, 2.1 * s);
    ctx.lineJoin = 'round';
    if (a.kind === 'rabbit') rabbit(ctx, a, s, lw);
    else if (a.kind === 'squirrel') squirrel(ctx, a, s, lw);
    else if (a.kind === 'bear') bear(ctx, a, s, lw);
    else bird(ctx, a, s, lw);
  };

  // ---------------------------------------------------------------- 木
  const CAN = [[0, 0.06, 0.62], [-0.5, 0.2, 0.48], [0.5, 0.2, 0.48], [-0.32, -0.32, 0.5], [0.34, -0.3, 0.5],
               [0, -0.5, 0.44], [-0.64, -0.1, 0.38], [0.65, -0.08, 0.38], [0, 0.4, 0.42]];
  A.canopy = function (ctx, cx, cy, R, green, alpha, U) {
    ctx.save();
    ctx.globalAlpha = alpha;
    const dark = rgb(darken(green, 0.28)), main = rgb(green), hi = rgb(lighten(green, 0.2));
    ctx.strokeStyle = 'rgba(40,70,30,0.75)'; ctx.lineWidth = Math.max(2, R * 0.05);
    for (const c of CAN) { circ(ctx, cx + c[0] * R, cy + c[1] * R + R * 0.04, c[2] * R); ctx.stroke(); }
    ctx.fillStyle = dark;
    for (const c of CAN) { circ(ctx, cx + c[0] * R, cy + c[1] * R + R * 0.04, c[2] * R); ctx.fill(); }
    ctx.fillStyle = main;
    for (const c of CAN) { circ(ctx, cx + c[0] * R - R * 0.02, cy + c[1] * R - R * 0.03, c[2] * R * 0.9); ctx.fill(); }
    ctx.fillStyle = hi;
    ctx.globalAlpha = alpha * 0.55;
    for (const c of CAN) { if (c[1] < 0.1) { circ(ctx, cx + c[0] * R - c[2] * R * 0.32, cy + c[1] * R - c[2] * R * 0.38, c[2] * R * 0.28); ctx.fill(); } }
    ctx.restore();
  };
  A.trunk = function (ctx, x, y, h, w, alpha) {
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(x - w * 1.5, y);
    ctx.quadraticCurveTo(x - w, y - h * 0.1, x - w * 0.9, y - h * 0.35);
    ctx.lineTo(x - w * 0.7, y - h);
    ctx.lineTo(x + w * 0.7, y - h);
    ctx.lineTo(x + w * 0.9, y - h * 0.35);
    ctx.quadraticCurveTo(x + w, y - h * 0.1, x + w * 1.5, y);
    ctx.closePath();
    const g = ctx.createLinearGradient(x - w, 0, x + w, 0);
    g.addColorStop(0, '#8a5a36'); g.addColorStop(0.5, '#a8744a'); g.addColorStop(1, '#7a4d2e');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(70,40,25,0.85)'; ctx.lineWidth = Math.max(1.5, w * 0.16); ctx.stroke();
    // 枝
    ctx.beginPath();
    ctx.moveTo(x - w * 0.4, y - h * 0.75); ctx.quadraticCurveTo(x - w * 2, y - h * 0.95, x - w * 3, y - h * 1.15);
    ctx.moveTo(x + w * 0.4, y - h * 0.7); ctx.quadraticCurveTo(x + w * 2, y - h * 0.9, x + w * 3.2, y - h * 1.1);
    ctx.strokeStyle = '#8a5a36'; ctx.lineWidth = w * 0.55; ctx.lineCap = 'round'; ctx.stroke();
    ctx.restore();
  };
  A.blossom = function (ctx, x, y, s, col) {
    ctx.fillStyle = rgb(col);
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; circ(ctx, x + Math.cos(a) * s, y + Math.sin(a) * s, s * 0.75); ctx.fill(); }
    circ(ctx, x, y, s * 0.55); ctx.fillStyle = '#ffd84a'; ctx.fill();
  };

  // 芽（双葉）
  A.sprout = function (ctx, x, y, h, leaf, sway) {
    ctx.save(); ctx.translate(x, y);
    ctx.rotate(sway);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(h * 0.15, -h * 0.5, 0, -h);
    ctx.strokeStyle = '#5c9a3a'; ctx.lineWidth = Math.max(1.5, h * 0.12); ctx.lineCap = 'round'; ctx.stroke();
    const L = leaf;
    leafShape(ctx, 0, -h, L, L * 0.5, -Math.PI + 0.45, [120, 200, 80]);
    leafShape(ctx, 0, -h, L, L * 0.5, -0.45, [120, 200, 80]);
    ctx.restore();
  };

  // 花の株
  A.flowerPlant = function (ctx, fl, U, t) {
    const g = fl.g;
    if (g <= 0) return;
    const sway = Math.sin(t * 1.6 + fl.ph) * 0.08;
    if (g < 0.3) { A.sprout(ctx, fl.x, fl.y, (12 + 14 * g / 0.3) * U, (8 + 6 * g / 0.3) * U, sway); return; }
    const k = Q.clamp((g - 0.3) / 0.7, 0, 1);
    // 葉
    leafShape(ctx, fl.x, fl.y, 14 * U * (0.6 + 0.4 * k), 5 * U, -Math.PI + 0.5, [96, 170, 70]);
    leafShape(ctx, fl.x, fl.y, 14 * U * (0.6 + 0.4 * k), 5 * U, -0.5, [96, 170, 70]);
    for (let i = 0; i < fl.n; i++) {
      const ang = (i - (fl.n - 1) / 2) * 0.42 + sway + Math.sin(t * 2 + i + fl.ph) * 0.04;
      const h = (18 + 12 * ((i * 7 + 3) % 3) / 2) * U * (0.5 + 0.5 * k);
      const hx = fl.x + Math.sin(ang) * h, hy = fl.y - Math.cos(ang) * h;
      ctx.beginPath(); ctx.moveTo(fl.x, fl.y); ctx.quadraticCurveTo(fl.x + Math.sin(ang) * h * 0.3, fl.y - h * 0.6, hx, hy);
      ctx.strokeStyle = '#5c9a3a'; ctx.lineWidth = Math.max(1.2, 2 * U); ctx.stroke();
      const bloom = Q.clamp((k - 0.3) / 0.7, 0, 1);
      if (bloom > 0) A.blossom(ctx, hx, hy, (3 + 2.6 * bloom) * U * fl.size, fl.cols[i % fl.cols.length]);
      else { circ(ctx, hx, hy, 3 * U); ctx.fillStyle = '#7cc25a'; ctx.fill(); }
    }
  };

  // ---------------------------------------------------------------- 空
  A.cloud = function (ctx, x, y, s, gray, alpha, night) {
    const P = [[0, 0, 1], [-0.85, 0.18, 0.68], [0.85, 0.16, 0.74], [-0.38, -0.38, 0.74], [0.42, -0.3, 0.7], [1.45, 0.3, 0.45], [-1.4, 0.32, 0.42]];
    ctx.save(); ctx.globalAlpha = alpha;
    let top = mix([255, 255, 255], [150, 160, 175], gray), bot = mix([226, 236, 248], [118, 128, 145], gray);
    if (night) { top = mix(top, [96, 104, 150], night * 0.75); bot = mix(bot, [70, 78, 124], night * 0.75); }
    ctx.fillStyle = rgb(bot);
    for (const p of P) { circ(ctx, x + p[0] * s, y + p[1] * s + s * 0.12, p[2] * s); ctx.fill(); }
    ctx.fillStyle = rgb(top);
    for (const p of P) { circ(ctx, x + p[0] * s, y + p[1] * s - s * 0.04, p[2] * s * 0.92); ctx.fill(); }
    ctx.restore();
  };

  A.sun = function (ctx, x, y, r, t, spin, alpha) {
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y);
    const g = ctx.createRadialGradient(0, 0, r * 0.5, 0, 0, r * 2.4);
    g.addColorStop(0, 'rgba(255,240,150,0.55)'); g.addColorStop(1, 'rgba(255,240,150,0)');
    ctx.fillStyle = g; circ(ctx, 0, 0, r * 2.4); ctx.fill();
    ctx.save(); ctx.rotate(t * 0.15 + spin);
    ctx.fillStyle = '#ffc93a';
    for (let i = 0; i < 12; i++) {
      ctx.rotate(TAU / 12);
      ctx.beginPath(); ctx.moveTo(-r * 0.16, -r * 1.12); ctx.lineTo(0, -r * (1.5 + 0.08 * Math.sin(t * 3 + i))); ctx.lineTo(r * 0.16, -r * 1.12); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    circ(ctx, 0, 0, r); ctx.fillStyle = '#ffd94a'; ctx.fill();
    ctx.strokeStyle = '#f0a020'; ctx.lineWidth = r * 0.06; ctx.stroke();
    ctx.lineCap = 'round'; ctx.strokeStyle = '#a0601a'; ctx.lineWidth = r * 0.07;
    ctx.beginPath(); ctx.arc(-r * 0.32, -r * 0.08, r * 0.14, 1.15 * Math.PI, 1.85 * Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(r * 0.32, -r * 0.08, r * 0.14, 1.15 * Math.PI, 1.85 * Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, r * 0.12, r * 0.3, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
    cheek(ctx, -r * 0.5, r * 0.18, r * 0.13); cheek(ctx, r * 0.5, r * 0.18, r * 0.13);
    ctx.restore();
  };

  A.moon = function (ctx, x, y, r, alpha) {
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y);
    const g = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 2.6);
    g.addColorStop(0, 'rgba(255,250,210,0.35)'); g.addColorStop(1, 'rgba(255,250,210,0)');
    ctx.fillStyle = g; circ(ctx, 0, 0, r * 2.6); ctx.fill();
    circ(ctx, 0, 0, r); ctx.fillStyle = '#fff6c8'; ctx.fill();
    ctx.fillStyle = 'rgba(230,214,150,0.6)';
    circ(ctx, r * 0.35, -r * 0.42, r * 0.16); ctx.fill(); circ(ctx, -r * 0.45, r * 0.42, r * 0.12); ctx.fill();
    ctx.lineCap = 'round'; ctx.strokeStyle = '#a08a50'; ctx.lineWidth = r * 0.07;
    ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.05, r * 0.14, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(r * 0.3, -r * 0.05, r * 0.14, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, r * 0.22, r * 0.15, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
    cheek(ctx, -r * 0.5, r * 0.22, r * 0.12); cheek(ctx, r * 0.5, r * 0.22, r * 0.12);
    ctx.restore();
  };

  A.butterfly = function (ctx, x, y, s, t, col) {
    ctx.save(); ctx.translate(x, y);
    const f = Math.abs(Math.sin(t * 14)) * 0.8 + 0.2;
    ctx.fillStyle = rgb(col);
    ctx.strokeStyle = 'rgba(80,50,40,0.6)'; ctx.lineWidth = 1;
    ell(ctx, -6 * s * f, -3 * s, 6 * s * f, 7 * s, -0.4); ctx.fill(); ctx.stroke();
    ell(ctx, 6 * s * f, -3 * s, 6 * s * f, 7 * s, 0.4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = rgb(lighten(col, 0.3));
    ell(ctx, -4 * s * f, 4 * s, 4 * s * f, 4.5 * s, 0.3); ctx.fill();
    ell(ctx, 4 * s * f, 4 * s, 4 * s * f, 4.5 * s, -0.3); ctx.fill();
    ell(ctx, 0, 0, 1.5 * s, 6 * s); ctx.fillStyle = '#5a3a2a'; ctx.fill();
    ctx.restore();
  };
})();
