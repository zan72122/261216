/* q01 大きな牛乳びん */
(function () {
  'use strict';
  const Q = window.Q;

  // 右半分の輪郭（下→上）。ローカル座標：中心が原点、下が +y
  const OUTER = [
    [60, 190], [74, 181], [78, 166], [78, -20], [74, -50], [57, -84], [41, -110],
    [36, -128], [36, -166], [43, -171], [44, -184], [38, -191],
  ];
  const INNER = [
    [52, 181], [67, 172], [70, 160], [70, -22], [66, -47], [50, -80], [33, -106],
    [29, -124], [29, -191],
  ];
  const mirror = (pts) => {
    const right = pts.slice();
    const left = pts.slice().reverse().map((p) => [-p[0], p[1]]);
    return right.concat(left);
  };
  const OUT_POLY = mirror(OUTER);
  const IN_POLY = mirror(INNER);
  Q.BOTTLE_CAP = 3.0;
  Q.POUR_ANGLE = -1.85;
  Q.BOTTLE_HALF = 190;
  Q.BOTTLE_LIP = [-36, -188];

  function polyArea(p) {
    let a = 0;
    for (let i = 0, n = p.length; i < n; i++) {
      const q = p[i], r = p[(i + 1) % n];
      a += q[0] * r[1] - r[0] * q[1];
    }
    return Math.abs(a) / 2;
  }
  // y >= yl の部分だけ切り取る（画面下側＝液体側）
  function clipBelow(p, yl) {
    const out = [];
    for (let i = 0, n = p.length; i < n; i++) {
      const a = p[i], b = p[(i + 1) % n];
      const ain = a[1] >= yl, bin = b[1] >= yl;
      if (ain) out.push(a);
      if (ain !== bin) {
        const t = (yl - a[1]) / (b[1] - a[1]);
        out.push([a[0] + (b[0] - a[0]) * t, yl]);
      }
    }
    return out;
  }
  const FULL_AREA = polyArea(clipBelow(IN_POLY, -122));

  Q.makeBottle = function (flavorIdx) {
    const L = Q.L;
    return {
      x: L.bottleHomeX,
      y: L.bottleHomeBaseY - Q.BOTTLE_HALF,
      angle: 0,
      av: 0,
      held: false,
      pid: null,
      gx: 0,
      gy: 0,
      fx: 0,
      fy: 0,
      pourAmt: 0,
      rate: 0,
      vol: Q.BOTTLE_CAP,
      flavorIdx,
      flavor: Q.FLAVORS[flavorIdx % Q.FLAVORS.length],
      state: 'home',
      t: 0,
      hop: 0,
      hv: 0,
      squash: 0,
      slosh: 0,
      sv: 0,
      lastX: 0,
      everPoured: false,
    };
  };

  Q.bottleToWorld = function (b, lx, ly) {
    const c = Math.cos(b.angle), s = Math.sin(b.angle);
    return [b.x + lx * c - ly * s, b.y + b.hop + lx * s + ly * c];
  };
  Q.bottleToLocal = function (b, x, y) {
    const dx = x - b.x, dy = y - (b.y + b.hop);
    const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
    return [dx * c - dy * s, dx * s + dy * c];
  };
  Q.bottleHit = function (b, x, y) {
    const p = Q.bottleToLocal(b, x, y);
    return Math.abs(p[0]) < 78 + 50 && p[1] > -190 - 50 && p[1] < 190 + 40;
  };
  // 傾けたときの注ぎ口（いちばん低いふち）
  Q.bottleLip = function (b) {
    const a = Q.bottleToWorld(b, -38, -188);
    const c = Q.bottleToWorld(b, 38, -188);
    return a[1] > c[1] ? a : c;
  };
  // 注ぐ姿勢のときの中心位置（注ぎ口がコップの真上にくる）
  Q.pourPose = function (gx, rimY) {
    const th = Q.POUR_ANGLE;
    const c = Math.cos(th), s = Math.sin(th);
    const lx = -38, ly = -188;
    const ox = lx * c - ly * s, oy = lx * s + ly * c;
    return [gx + 6 - ox, rimY - 104 - oy];
  };

  function iconCow(ctx) {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    Q.ell(ctx, 0, 0, 30, 27);
    ctx.fill();
    for (const s of [-1, 1]) {
      ctx.beginPath();
      Q.ell(ctx, s * 30, -14, 12, 6, s * 0.4);
      ctx.fill();
    }
    ctx.fillStyle = '#4a3c3c';
    ctx.beginPath();
    Q.ell(ctx, -12, -10, 10, 12, 0.3);
    ctx.fill();
    ctx.fillStyle = '#222';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * 11, -5, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffb3c3';
    ctx.beginPath();
    Q.ell(ctx, 0, 13, 20, 12);
    ctx.fill();
    ctx.fillStyle = '#d9788f';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      Q.ell(ctx, s * 7, 12, 3, 4);
      ctx.fill();
    }
  }
  function iconStrawberry(ctx) {
    ctx.fillStyle = '#ff4f6d';
    ctx.beginPath();
    ctx.moveTo(0, 30);
    ctx.bezierCurveTo(-34, 6, -30, -22, 0, -18);
    ctx.bezierCurveTo(30, -22, 34, 6, 0, 30);
    ctx.fill();
    ctx.fillStyle = '#ffe680';
    const pts = [[-12, -6], [0, -4], [12, -6], [-8, 6], [8, 6], [0, 16], [-16, 2], [16, 2]];
    for (const p of pts) {
      ctx.beginPath();
      Q.ell(ctx, p[0], p[1], 1.8, 2.6);
      ctx.fill();
    }
    ctx.fillStyle = '#4fbf5a';
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      Q.ell(ctx, k * 7, -21, 7, 4, k * 0.5);
      ctx.fill();
    }
  }
  function iconChoco(ctx) {
    ctx.fillStyle = '#6b3d22';
    Q.roundRectPath(ctx, -26, -24, 52, 48, 6);
    ctx.fill();
    ctx.fillStyle = '#8a5432';
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 3; j++) {
        Q.roundRectPath(ctx, -22 + i * 23, -20 + j * 15, 19, 12, 3);
        ctx.fill();
      }
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(-22, -20, 19, 3);
  }
  function iconBanana(ctx) {
    ctx.fillStyle = '#ffd84a';
    ctx.beginPath();
    ctx.moveTo(-28, -12);
    ctx.quadraticCurveTo(-18, 30, 30, 10);
    ctx.quadraticCurveTo(-4, 18, -20, -16);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#d8a520';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#6b4a20';
    ctx.beginPath();
    ctx.arc(-25, -15, 3.5, 0, Math.PI * 2);
    ctx.arc(30, 10, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  Q.drawBottle = function (ctx, b, T) {
    const col = b.flavor.color;
    // なかみ（世界座標で水平に）
    if (b.vol > 0.003) {
      const c = Math.cos(b.angle), s = Math.sin(b.angle);
      const cx = b.x, cy = b.y + b.hop;
      const wp = IN_POLY.map((p) => [cx + p[0] * c - p[1] * s, cy + p[0] * s + p[1] * c]);
      let lo = Infinity, hi = -Infinity, minX = Infinity, maxX = -Infinity;
      for (const p of wp) {
        lo = Math.min(lo, p[1]);
        hi = Math.max(hi, p[1]);
        minX = Math.min(minX, p[0]);
        maxX = Math.max(maxX, p[0]);
      }
      const target = Math.min(1, b.vol / Q.BOTTLE_CAP) * FULL_AREA;
      let a = lo, z = hi;
      for (let i = 0; i < 16; i++) {
        const m = (a + z) / 2;
        if (polyArea(clipBelow(wp, m)) > target) a = m;
        else z = m;
      }
      const yl = (a + z) / 2;
      ctx.save();
      ctx.beginPath();
      wp.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.closePath();
      ctx.clip();
      const gg = ctx.createLinearGradient(minX, 0, maxX, 0);
      gg.addColorStop(0, Q.rgba(Q.darken(col, 0.1)));
      gg.addColorStop(0.4, Q.rgba(Q.lighten(col, 0.1)));
      gg.addColorStop(1, Q.rgba(Q.darken(col, 0.14)));
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.moveTo(minX - 10, hi + 10);
      for (let x = minX - 10; x <= maxX + 10; x += 12) {
        ctx.lineTo(x, yl + Math.sin(x * 0.05 + T * 6) * b.slosh * 6 + (x - cx) * b.slosh * 0.12);
      }
      ctx.lineTo(maxX + 10, hi + 10);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = Q.rgba(Q.darken(col, 0.22), 0.55);
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = minX - 10; x <= maxX + 10; x += 12) {
        const y = yl + Math.sin(x * 0.05 + T * 6) * b.slosh * 6 + (x - cx) * b.slosh * 0.12;
        if (x === minX - 10) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(b.x, b.y + b.hop);
    ctx.rotate(b.angle);
    const sq = b.squash;
    ctx.translate(0, 190);
    ctx.scale(1 + sq * 0.08, 1 - sq * 0.08);
    ctx.translate(0, -190);
    // ガラス
    ctx.beginPath();
    OUT_POLY.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.fillStyle = 'rgba(190,225,250,0.28)';
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120,160,190,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // ラベル
    const lc = b.flavor.label;
    ctx.save();
    ctx.beginPath();
    OUT_POLY.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.clip();
    const lg = ctx.createLinearGradient(-78, 0, 78, 0);
    lg.addColorStop(0, Q.rgba(Q.darken(lc, 0.15)));
    lg.addColorStop(0.35, Q.rgba(Q.lighten(lc, 0.2)));
    lg.addColorStop(1, Q.rgba(Q.darken(lc, 0.2)));
    ctx.fillStyle = lg;
    ctx.fillRect(-80, 30, 160, 84);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillRect(-80, 30, 160, 5);
    ctx.fillRect(-80, 109, 160, 5);
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    Q.ell(ctx, 0, 72, 38, 36);
    ctx.fill();
    ctx.save();
    ctx.translate(0, 72);
    ctx.scale(0.92, 0.92);
    const k = b.flavor.key;
    if (k === 'ichigo') iconStrawberry(ctx);
    else if (k === 'choco') iconChoco(ctx);
    else if (k === 'banana') iconBanana(ctx);
    else iconCow(ctx);
    ctx.restore();
    // つや
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    Q.roundRectPath(ctx, -60, -30, 10, 40, 5);
    ctx.fill();
    Q.roundRectPath(ctx, -60, 130, 10, 40, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    Q.roundRectPath(ctx, 50, -14, 7, 28, 4);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-50, -66);
    ctx.quadraticCurveTo(-40, -90, -28, -104);
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineCap = 'round';
    ctx.stroke();
    // くちのふち
    ctx.fillStyle = 'rgba(235,248,255,0.85)';
    Q.roundRectPath(ctx, -45, -191, 90, 22, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,180,205,0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillRect(-36, -187, 30, 4);
    ctx.restore();
  };

  Q.drawBottleShadow = function (ctx, b) {
    const L = Q.L;
    const ground = L.bottleHomeBaseY;
    const lift = Q.clamp((ground - (b.y + b.hop + 190)) / 400, 0, 1);
    const a = 0.2 * (1 - lift * 0.7);
    ctx.fillStyle = 'rgba(90,50,20,' + a.toFixed(3) + ')';
    ctx.beginPath();
    Q.ell(ctx, b.x + 8, Math.min(ground + 4, L.tableFront - 20), 86 * (1 + lift * 0.4), 16 * (1 + lift * 0.3));
    ctx.fill();
  };

  // 注ぐ流れ
  Q.drawStream = function (ctx, st, col, T) {
    // st: {x0,y0,dx,dy,x1,y1,w}
    const N = 18;
    const L = [], R = [];
    const cx = st.x0 + st.dx * 26, cy = st.y0 + st.dy * 26;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = (1 - t) * (1 - t) * st.x0 + 2 * (1 - t) * t * cx + t * t * st.x1;
      const y = (1 - t) * (1 - t) * st.y0 + 2 * (1 - t) * t * cy + t * t * st.y1;
      const w = st.w * (1 - 0.25 * t) * (1 + 0.16 * Math.sin(t * 14 - T * 28));
      let tx = 2 * (1 - t) * (cx - st.x0) + 2 * t * (st.x1 - cx);
      let ty = 2 * (1 - t) * (cy - st.y0) + 2 * t * (st.y1 - cy);
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      L.push([x + ty * w * 0.5, y - tx * w * 0.5]);
      R.push([x - ty * w * 0.5, y + tx * w * 0.5]);
    }
    ctx.beginPath();
    L.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    for (let i = R.length - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
    ctx.closePath();
    ctx.fillStyle = Q.rgba(col);
    ctx.fill();
    ctx.strokeStyle = Q.rgba(Q.darken(col, 0.08), 0.5);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = Math.max(1.5, st.w * 0.18);
    ctx.beginPath();
    L.forEach((p, i) => {
      const x = p[0] + st.w * 0.25;
      if (i) ctx.lineTo(x, p[1]);
      else ctx.moveTo(x, p[1]);
    });
    ctx.stroke();
  };
})();
