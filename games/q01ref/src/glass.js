/* q01 コップ：かたち・なかみ・表面張力のもりあがり */
(function () {
  'use strict';
  const Q = window.Q;

  const SHAPES = {
    tumbler: { H: 228, hw: (t) => 58 + 15 * t, bottom: 16 },
    round: { H: 205, hw: (t) => 54 + 30 * Math.sin(Math.PI * (0.12 + 0.78 * t)), bottom: 14 },
    tall: { H: 266, hw: (t) => 47 + 9 * t, bottom: 16 },
    wide: { H: 168, hw: (t) => 80 + 10 * t, bottom: 16 },
    goblet: { H: 165, hw: (t) => 16 + 66 * Math.pow(t, 0.5), bottom: 8, stem: 76, foot: 62 },
    handle: { H: 215, hw: (t) => 60 + 5 * t, bottom: 16, handle: true },
  };
  const ORDER = ['tumbler', 'round', 'tall', 'wide', 'goblet', 'handle'];
  const DECOS = ['dots', 'hearts', 'stars', 'stripes', 'flowers', 'none'];
  const TINTS = [
    [190, 225, 255],
    [255, 205, 225],
    [200, 245, 215],
    [225, 210, 255],
    [255, 240, 190],
  ];
  const DECO_COLORS = [
    [255, 120, 160],
    [120, 190, 255],
    [255, 190, 70],
    [140, 210, 140],
    [190, 140, 255],
  ];
  Q.DOME = 0.14; // もりあがりの量（コップ1杯=1）
  Q.WALL = 6;

  const geomCache = {};
  Q.glassGeom = function (key) {
    if (geomCache[key]) return geomCache[key];
    const sh = SHAPES[key];
    const stem = sh.stem || 0;
    const y0 = -(sh.bottom + stem);
    const y1 = y0 - sh.H;
    const g = { key, sh, stem, y0, y1, H: sh.H, hw: sh.hw, rimHW: sh.hw(1) };
    geomCache[key] = g;
    return g;
  };

  Q.makeGlass = function (idx) {
    const key = ORDER[idx % ORDER.length];
    return {
      key,
      geom: Q.glassGeom(key),
      deco: idx === 0 ? 'hearts' : DECOS[(idx * 7 + 3) % DECOS.length],
      decoColor: DECO_COLORS[(idx * 3 + 1) % DECO_COLORS.length],
      tint: TINTS[idx % TINTS.length],
      level: 0,
      color: [255, 254, 250],
      spill: 0,
      dome: 0,
      wob: { h: 0, hv: 0, s: 0, sv: 0 },
      ripple: 0,
      drips: [],
      state: 'arrive',
      t: 0,
      x: -200,
      baseY: Q.L.glassBaseY,
      scale: 1,
      rot: 0,
      result: null,
      settle: 0,
      glow: 0,
      tapT: 0,
    };
  };

  // 内側の輪郭（左上→左下→右下→右上）
  function interiorPath(ctx, g, inset) {
    inset = inset || 0;
    const N = 14;
    ctx.beginPath();
    for (let i = N; i >= 0; i--) {
      const t = i / N;
      const x = -(g.hw(t) - inset);
      const y = g.y0 - t * g.H;
      if (i === N) ctx.moveTo(x, y);
      else if (i === 0) {
        ctx.lineTo(x, y - 10);
        ctx.quadraticCurveTo(x, y, x + 12, y);
      } else ctx.lineTo(x, y);
    }
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = g.hw(t) - inset;
      const y = g.y0 - t * g.H;
      if (i === 0) {
        ctx.lineTo(x - 12, y);
        ctx.quadraticCurveTo(x, y, x, y - 10);
      } else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  function outerPath(ctx, g) {
    const N = 14, w = Q.WALL;
    const by = g.y0 + (g.sh.bottom || 0);
    ctx.beginPath();
    for (let i = N; i >= 0; i--) {
      const t = i / N;
      const x = -(g.hw(t) + w);
      const y = g.y0 - t * g.H;
      if (i === N) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    const bw = g.hw(0) + w;
    ctx.quadraticCurveTo(-bw, by, -bw + 14, by);
    ctx.lineTo(bw - 14, by);
    ctx.quadraticCurveTo(bw, by, bw, g.y0);
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      ctx.lineTo(g.hw(t) + w, g.y0 - t * g.H);
    }
    ctx.closePath();
  }

  // 表面のゆれ（u: -1..1）
  function surfOffset(G, u, T) {
    const w = G.wob;
    let o = w.s * u * 10;
    o += Math.sin(u * 7 + T * 13) * G.ripple * 3;
    return o;
  }

  // 液面の高さ（ローカル座標）
  Q.glassSurfaceY = function (G) {
    const g = G.geom;
    if (G.level < 1) return g.y0 - G.level * g.H;
    return g.y1 - G.dome * 44 * (1 + G.wob.h);
  };

  Q.drawGlass = function (ctx, G, T, opt) {
    opt = opt || {};
    const g = G.geom;
    const s = G.scale;
    ctx.save();
    ctx.translate(G.x, G.baseY);
    if (G.rot) ctx.rotate(G.rot);
    ctx.scale(s, s);
    const tapS = G.tapT > 0 ? 1 + Math.sin(G.tapT * 30) * 0.04 * G.tapT : 1;
    if (tapS !== 1) ctx.scale(1 / tapS, tapS);

    // かげ
    if (!opt.noShadow) {
      ctx.fillStyle = 'rgba(90,50,20,0.18)';
      ctx.beginPath();
      Q.ell(ctx, 6, 2, (g.sh.foot || g.hw(0) + 10) + 8, 12);
      ctx.fill();
    }
    // あしとだい（ゴブレット）
    if (g.stem) {
      ctx.fillStyle = Q.rgba(Q.lighten(G.tint, 0.4), 0.75);
      ctx.beginPath();
      Q.ell(ctx, 0, -4, g.sh.foot, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = Q.rgba(Q.lighten(G.tint, 0.3), 0.8);
      ctx.fillRect(-7, g.y0 + 6, 14, -g.y0 - 12);
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillRect(-4, g.y0 + 8, 3, -g.y0 - 16);
    }
    // 取っ手
    if (g.sh.handle) {
      ctx.strokeStyle = Q.rgba(Q.lighten(G.tint, 0.2), 0.85);
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(-g.hw(0.8) - 4, g.y0 - g.H * 0.8);
      ctx.bezierCurveTo(-g.hw(0.8) - 70, g.y0 - g.H * 0.85, -g.hw(0.2) - 70, g.y0 - g.H * 0.15, -g.hw(0.2) - 4, g.y0 - g.H * 0.2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    // 内側（奥）
    interiorPath(ctx, g);
    ctx.fillStyle = Q.rgba(Q.lighten(G.tint, 0.55), 0.45);
    ctx.fill();

    const col = G.color;
    const lv = Math.min(G.level, 1);
    // なかみ
    if (G.level > 0.004) {
      ctx.save();
      interiorPath(ctx, g);
      ctx.clip();
      const sy = g.y0 - lv * g.H;
      const hwL = g.hw(lv);
      const ry = Math.min(10, hwL * 0.13);
      const body = ctx.createLinearGradient(-hwL, 0, hwL, 0);
      body.addColorStop(0, Q.rgba(Q.darken(col, 0.12)));
      body.addColorStop(0.35, Q.rgba(Q.lighten(col, 0.05)));
      body.addColorStop(1, Q.rgba(Q.darken(col, 0.16)));
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(-hwL - 20, g.y0 + 20);
      const N = 20;
      for (let i = 0; i <= N; i++) {
        const u = -1 + (2 * i) / N;
        const y = lv >= 1 ? g.y1 + ry * Math.sqrt(1 - u * u) : sy + surfOffset(G, u, T) + ry * Math.sqrt(1 - u * u);
        ctx.lineTo(u * hwL, y);
      }
      ctx.lineTo(hwL + 20, g.y0 + 20);
      ctx.closePath();
      ctx.fill();
      // 液面（上から見える楕円）
      if (G.level < 1) {
        ctx.fillStyle = Q.rgba(Q.lighten(col, 0.35));
        ctx.beginPath();
        for (let i = 0; i <= N; i++) {
          const u = 1 - (2 * i) / N;
          ctx.lineTo(u * hwL, sy + surfOffset(G, u, T) - ry * Math.sqrt(1 - u * u));
        }
        for (let i = 0; i <= N; i++) {
          const u = -1 + (2 * i) / N;
          ctx.lineTo(u * hwL, sy + surfOffset(G, u, T) + ry * Math.sqrt(1 - u * u));
        }
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath();
        Q.ell(ctx, -hwL * 0.35, sy - ry * 0.25, hwL * 0.25, ry * 0.3);
        ctx.fill();
      }
      ctx.restore();
    }

    // ガラスのかべ
    outerPath(ctx, g);
    ctx.fillStyle = Q.rgba(G.tint, 0.16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.strokeStyle = Q.rgba(Q.darken(G.tint, 0.25), 0.45);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // そこの厚いガラス
    ctx.fillStyle = Q.rgba(Q.lighten(G.tint, 0.3), 0.45);
    ctx.beginPath();
    Q.ell(ctx, 0, g.y0 + (g.sh.bottom || 0) * 0.5, g.hw(0) + 2, (g.sh.bottom || 4) * 0.5);
    ctx.fill();

    // ふち（奥）
    const R = g.rimHW;
    const rry = Math.min(11, R * 0.14);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, g.y1, R + Q.WALL * 0.5, rry, 0, Math.PI, Math.PI * 2);
    ctx.stroke();

    // もりあがり（表面張力）
    if (G.level >= 1) {
      const D = G.dome * 44 * (1 + G.wob.h);
      const N = 28;
      const tr = G.dome > 0.45 ? 0.6 + 3.2 * Math.pow((G.dome - 0.45) / 0.55, 2) : 0.4;
      const over = 1 + 0.06 * G.dome;
      const prof = [];
      for (let i = 0; i <= N; i++) {
        const u = -1 + (2 * i) / N;
        const bulge = D * Math.pow(Math.max(0, 1 - u * u), 0.6);
        const back = rry * Math.sqrt(Math.max(0, 1 - u * u));
        let y = g.y1 - Math.max(back, bulge);
        y += G.wob.s * u * Math.min(D, 30) * 0.35;
        y += Math.sin(T * 72 + u * 3.3) * tr * (1 - u * u);
        y += Math.sin(u * 7 + T * 13) * G.ripple * 2.5 * (1 - u * u);
        prof.push([u * R * over, y]);
      }
      ctx.beginPath();
      prof.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      for (let i = N; i >= 0; i--) {
        const u = -1 + (2 * i) / N;
        ctx.lineTo(u * R * over, g.y1 + rry * Math.sqrt(1 - u * u));
      }
      ctx.closePath();
      const dg = ctx.createLinearGradient(0, g.y1 - D - 4, 0, g.y1 + rry);
      dg.addColorStop(0, Q.rgba(Q.lighten(col, 0.6)));
      dg.addColorStop(1, Q.rgba(Q.darken(col, 0.04)));
      ctx.fillStyle = dg;
      ctx.fill();
      ctx.strokeStyle = Q.rgba(Q.darken(col, 0.2), 0.45);
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      prof.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.stroke();
      // つやの線
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      let started = false;
      for (let i = 4; i <= Math.floor(N * 0.42); i++) {
        const p = prof[i];
        const px = p[0] * 0.9, py = p[1] + 7;
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else ctx.lineTo(px, py);
      }
      if (D > 6) ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      Q.ell(ctx, -R * 0.32, g.y1 - D * 0.72 + 2, 6 + D * 0.08, 3 + D * 0.05);
      ctx.fill();
    }
    // ふち（手前）
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(0, g.y1, R + Q.WALL * 0.5, rry, 0, 0, Math.PI);
    ctx.stroke();

    // もよう
    drawDeco(ctx, G);
    // ひかり
    ctx.save();
    outerPath(ctx, g);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    const hx = -g.hw(0.5) * 0.62;
    ctx.beginPath();
    ctx.moveTo(hx - 6, g.y1 + 14);
    ctx.lineTo(hx + 6, g.y1 + 14);
    ctx.lineTo(hx + 2, g.y0 - 10);
    ctx.lineTo(hx - 8, g.y0 - 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(g.hw(0.5) * 0.55, g.y1 + 30, 5, g.H * 0.5);
    ctx.restore();

    // こぼれた筋（外側）
    for (const d of G.drips) drawDrip(ctx, G, d);

    // キラキラの光
    if (G.glow > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const rg = ctx.createRadialGradient(0, g.y1, 10, 0, g.y1, 200);
      rg.addColorStop(0, 'rgba(255,240,170,' + (0.26 * Math.min(1, G.glow)).toFixed(3) + ')');
      rg.addColorStop(1, 'rgba(255,240,200,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, g.y1, 200, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  };

  function drawDeco(ctx, G) {
    const g = G.geom;
    if (G.deco === 'none') return;
    const c = G.decoColor;
    ctx.save();
    outerPath(ctx, g);
    ctx.clip();
    ctx.fillStyle = Q.rgba(c, 0.75);
    ctx.strokeStyle = Q.rgba(c, 0.6);
    const rows = 3;
    for (let r = 0; r < rows; r++) {
      const t = 0.22 + r * 0.26;
      const y = g.y0 - t * g.H;
      const hw = g.hw(t);
      const n = Math.max(2, Math.round(hw / 26));
      for (let i = 0; i < n; i++) {
        const u = -0.8 + (1.6 * (i + (r % 2) * 0.5)) / n;
        if (u > 0.85) continue;
        const x = u * hw;
        const sz = 9 * (1 - Math.abs(u) * 0.35);
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(1 - Math.abs(u) * 0.4, 1);
        if (G.deco === 'dots') {
          ctx.beginPath();
          ctx.arc(0, 0, sz * 0.7, 0, Math.PI * 2);
          ctx.fill();
        } else if (G.deco === 'hearts') {
          Q.heartPath(ctx, 0, 0, sz);
          ctx.fill();
        } else if (G.deco === 'stars') {
          Q.starPath(ctx, 0, 0, sz);
          ctx.fill();
        } else if (G.deco === 'flowers') {
          for (let k = 0; k < 5; k++) {
            const a = (k / 5) * Math.PI * 2;
            ctx.beginPath();
            ctx.arc(Math.cos(a) * sz * 0.55, Math.sin(a) * sz * 0.55, sz * 0.42, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = 'rgba(255,230,120,0.95)';
          ctx.beginPath();
          ctx.arc(0, 0, sz * 0.35, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = Q.rgba(c, 0.75);
        }
        ctx.restore();
      }
    }
    if (G.deco === 'stripes') {
      ctx.lineWidth = 7;
      for (const t of [0.15, 0.3, 0.45]) {
        const y = g.y0 - t * g.H;
        ctx.beginPath();
        ctx.moveTo(-g.hw(t) - 10, y);
        ctx.lineTo(g.hw(t) + 10, y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // こぼれて外側をつたう筋
  function dripPath(ctx, G, d) {
    const g = G.geom;
    const steps = 16;
    ctx.beginPath();
    let lx = 0, ly = 0;
    for (let i = 0; i <= steps; i++) {
      const t = 1 - i / steps;
      const yy = g.y1 + (i / steps) * g.H;
      const travelled = (yy - g.y1) / (g.y0 - g.y1 + 1);
      if (travelled > d.len) break;
      const x = d.u * (g.hw(t) + Q.WALL) + Math.sin(i * 1.3 + d.ph) * 2;
      if (i === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
      lx = x;
      ly = yy;
    }
    return [lx, ly];
  }
  function drawDrip(ctx, G, d) {
    const col = G.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (d.wet > 0.02) {
      ctx.strokeStyle = Q.rgba(Q.darken(col, 0.06), 0.95 * d.wet + 0.05);
      ctx.lineWidth = d.w * (0.5 + 0.5 * d.wet);
      const end = dripPath(ctx, G, d);
      ctx.stroke();
      if (d.len < 1) {
        ctx.fillStyle = Q.rgba(col, 0.95 * d.wet);
        ctx.beginPath();
        ctx.arc(end[0], end[1] + 2, d.w * 0.75, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // かわいたあと
    ctx.strokeStyle = Q.rgba(Q.mix(col, [235, 225, 205], 0.3), 0.45 * (1 - d.wet) );
    ctx.lineWidth = d.w * 0.45;
    dripPath(ctx, G, d);
    ctx.stroke();
  }

  Q.addDrip = function (G) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const u = Math.random() < 0.4 ? side * Q.rand(0.85, 0.98) : Q.rand(-0.6, 0.6);
    G.drips.push({ u, len: 0, w: Q.rand(6, 11), wet: 1, ph: Math.random() * 6, speed: Q.rand(0.5, 0.8), fed: false });
    if (G.drips.length > 14) G.drips.shift();
  };

  // ヒットテスト（ローカル座標の簡易矩形）
  Q.glassHit = function (G, x, y, pad) {
    pad = pad || 30;
    const g = G.geom;
    const lx = (x - G.x) / G.scale, ly = (y - G.baseY) / G.scale;
    return lx > -g.rimHW - 30 - pad && lx < g.rimHW + 30 + pad && ly < 10 + pad && ly > g.y1 - 50 - pad;
  };
})();
