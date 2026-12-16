'use strict';
(function (Q) {
  const TAU = Q.TAU;
  const S = Q.sand = {};
  let grainTile = null;
  S.caust = [];

  // ---------------- one-time textures ----------------
  function makeGrain() {
    const n = 192;
    const c = Q.makeCanvas(n, n), g = c.getContext('2d');
    const rng = Q.mulberry(9);
    for (let i = 0; i < 3200; i++) {
      const x = rng() * n, y = rng() * n, r = rng();
      if (r < 0.45) g.fillStyle = 'rgba(120,92,55,' + (0.08 + rng() * 0.22) + ')';
      else if (r < 0.85) g.fillStyle = 'rgba(255,251,238,' + (0.18 + rng() * 0.35) + ')';
      else if (r < 0.93) g.fillStyle = 'rgba(170,150,140,' + (0.2 + rng() * 0.3) + ')';
      else g.fillStyle = 'rgba(230,150,140,' + (0.15 + rng() * 0.25) + ')';
      const s = rng() < 0.8 ? 1 : 2;
      g.fillRect(x, y, s, s);
    }
    return c;
  }

  function makeCaustic(size, n, seed) {
    const rng = Q.mulberry(seed);
    const pts = [];
    for (let i = 0; i < n; i++) pts.push([rng() * size, rng() * size]);
    const c = Q.makeCanvas(size, size), g = c.getContext('2d');
    const img = g.createImageData(size, size), d = img.data;
    const half = size / 2;
    const sig = size * 0.0062;
    // tileable domain warp (integer frequencies) makes the cell walls wavy like real caustics
    const p1 = rng() * TAU, p2 = rng() * TAU, p3 = rng() * TAU, p4 = rng() * TAU;
    const amp = size * 0.035;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const fx = x / size * TAU, fy = y / size * TAU;
        let wx = x + amp * (Math.sin(fy * 2 + p1) + 0.6 * Math.sin(fx * 3 + fy + p2));
        let wy = y + amp * (Math.sin(fx * 2 + p3) + 0.6 * Math.sin(fy * 3 - fx + p4));
        wx = ((wx % size) + size) % size; wy = ((wy % size) + size) % size;
        let f1 = 1e9, f2 = 1e9;
        for (let i = 0; i < n; i++) {
          let dx = Math.abs(wx - pts[i][0]); if (dx > half) dx = size - dx;
          let dy = Math.abs(wy - pts[i][1]); if (dy > half) dy = size - dy;
          const dd = dx * dx + dy * dy;
          if (dd < f1) { f2 = f1; f1 = dd; } else if (dd < f2) f2 = dd;
        }
        const e = Math.sqrt(f2) - Math.sqrt(f1);
        const v = 0.85 * Math.exp(-e * e / (2 * sig * sig)) + 0.18 * Math.exp(-e / (sig * 4));
        const k = (y * size + x) * 4;
        d[k] = 255; d[k + 1] = 255; d[k + 2] = 236; d[k + 3] = Math.min(255, v * 255);
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  S.initTextures = function () {
    grainTile = makeGrain();
    S.caust = [makeCaustic(384, 12, 5), makeCaustic(384, 10, 21)];
  };

  // ---------------- painting ----------------
  // paints the whole floor (pool sand + beach) into ctx (device px), CSS coordinates via scale
  function paintSand(c, opt) {
    const L = Q.L, sc = S.scale;
    const g = c.getContext('2d');
    const W = L.W, H = L.H, u = L.u;
    const rng = Q.mulberry(opt.seed);
    g.setTransform(sc, 0, 0, sc, 0, 0);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#e6d1a2'; g.fillRect(0, 0, W, H);
    // tone variation
    for (let i = 0; i < 16; i++) {
      const x = rng() * W, y = rng() * H, r = (80 + rng() * 220) * u;
      const rg = g.createRadialGradient(x, y, 1, x, y, r);
      const dark = rng() < 0.5;
      rg.addColorStop(0, dark ? 'rgba(170,140,95,0.16)' : 'rgba(255,245,220,0.2)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // grain
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = g.createPattern(grainTile, 'repeat');
    g.fillRect(0, 0, c.width, c.height);
    g.restore();
    // ripples
    drawRipples(g, opt.angle, opt.lambda * u, rng, W, H, 1);
    // pebbles & shell bits
    for (let i = 0; i < 70; i++) {
      const x = rng() * W, y = rng() * H, r = (1 + rng() * 2.6) * u;
      const t = rng();
      g.fillStyle = t < 0.5 ? 'rgba(150,140,130,0.6)' : (t < 0.8 ? 'rgba(255,250,240,0.8)' : 'rgba(240,170,170,0.7)');
      g.beginPath(); g.ellipse(x, y, r, r * 0.7, rng() * 3, 0, TAU); g.fill();
      g.fillStyle = 'rgba(90,70,40,0.25)';
      g.beginPath(); g.ellipse(x + r * 0.4, y + r * 0.5, r * 0.9, r * 0.5, 0, 0, TAU); g.fill();
    }
    // beach (dry sand) at the bottom
    const top = L.shoreY - 6 * u;
    const bg = g.createLinearGradient(0, top, 0, top + 34 * u);
    bg.addColorStop(0, 'rgba(246,231,196,0)'); bg.addColorStop(1, 'rgba(246,231,196,1)');
    g.fillStyle = bg; g.fillRect(0, top, W, 34 * u);
    g.fillStyle = '#f6e7c4'; g.fillRect(0, top + 34 * u, W, H);
    g.save(); g.beginPath(); g.rect(0, top + 20 * u, W, H); g.clip();
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 0.8;
    g.fillStyle = g.createPattern(grainTile, 'repeat'); g.fillRect(0, 0, c.width, c.height);
    g.restore();
    drawRipples(g, 0.15 + rng() * 0.2, 34 * u, rng, W, H, 0.45);
    for (let i = 0; i < 40; i++) {
      const x = rng() * W, y = L.shoreY + 30 * u + rng() * (H - L.shoreY), r = (1.2 + rng() * 2.4) * u;
      g.fillStyle = rng() < 0.5 ? 'rgba(160,150,140,0.55)' : 'rgba(255,240,235,0.85)';
      g.beginPath(); g.ellipse(x, y, r, r * 0.7, rng() * 3, 0, TAU); g.fill();
    }
    g.restore();
    // damp band at the shore
    const wg = g.createLinearGradient(0, L.shoreY - 4 * u, 0, L.shoreY + 26 * u);
    wg.addColorStop(0, 'rgba(165,130,85,0.28)'); wg.addColorStop(1, 'rgba(165,130,85,0)');
    g.fillStyle = wg; g.fillRect(0, L.shoreY - 4 * u, W, 30 * u);
  }

  function drawRipples(g, ang, lam, rng, W, H, strength) {
    const tx = Math.cos(ang), ty = Math.sin(ang), nx = -ty, ny = tx;
    const cx = W / 2, cy = H / 2, half = Math.hypot(W, H) / 2 + 40;
    const ph1 = rng() * TAU, ph2 = rng() * TAU;
    const f1 = (0.006 + rng() * 0.004), f2 = (0.017 + rng() * 0.01);
    const A1 = lam * (0.35 + rng() * 0.25), A2 = lam * 0.14;
    g.lineCap = 'round'; g.lineJoin = 'round';
    const nLines = Math.ceil(half / lam);
    const step = 12;
    for (let k = -nLines; k <= nLines; k++) {
      const d = k * lam + (rng() - 0.5) * lam * 0.2;
      // break into segments
      let s = -half;
      while (s < half) {
        const segLen = (120 + rng() * 420);
        const s1 = Math.min(half, s + segLen);
        const pts = [];
        for (let q = s; q <= s1; q += step) {
          const off = d + A1 * Math.sin(q * f1 + ph1 + k * 0.22) + A2 * Math.sin(q * f2 + ph2 - k * 0.5);
          pts.push([cx + tx * q + nx * off, cy + ty * q + ny * off]);
        }
        if (pts.length > 1) {
          const w = lam * (0.16 + rng() * 0.08);
          g.beginPath();
          for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            if (i === 0) g.moveTo(p[0] + nx * lam * 0.13, p[1] + ny * lam * 0.13); else g.lineTo(p[0] + nx * lam * 0.13, p[1] + ny * lam * 0.13);
          }
          g.strokeStyle = 'rgba(125,95,55,' + (0.15 * strength) + ')'; g.lineWidth = w * 1.3; g.stroke();
          g.beginPath();
          for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            if (i === 0) g.moveTo(p[0] - nx * lam * 0.08, p[1] - ny * lam * 0.08); else g.lineTo(p[0] - nx * lam * 0.08, p[1] - ny * lam * 0.08);
          }
          g.strokeStyle = 'rgba(255,249,228,' + (0.3 * strength) + ')'; g.lineWidth = w; g.stroke();
        }
        s = s1 + rng() * lam * 1.5;
      }
    }
  }

  S.resize = function () {
    const L = Q.L;
    S.scale = Math.min(2, L.dpr);
    S.cv = Q.makeCanvas(L.W * S.scale, L.H * S.scale);
    S.ctx = S.cv.getContext('2d');
    paintSand(S.cv, { seed: 1234, angle: 0.06, lambda: 21 });
    S.ctx.setTransform(S.scale, 0, 0, S.scale, 0, 0);
    S.fresh = [Q.makeCanvas(L.W * S.scale, L.H * S.scale), Q.makeCanvas(L.W * S.scale, L.H * S.scale)];
    S.freshIdx = 0;
    S.freshReady = [false, false];
    S.prepFresh(0, 0.05, true);
    S.prepFresh(1, 0.4, false);
    // turbidity (low-res)
    S.tk = 5;
    S.turb = Q.makeCanvas(L.W / S.tk, L.H / S.tk);
    S.tctx = S.turb.getContext('2d');
    S.puffs = [];
    if (!S.puffSpr) {
      S.puffSpr = Q.makeCanvas(64, 64);
      const pg = S.puffSpr.getContext('2d');
      const rg = pg.createRadialGradient(32, 32, 1, 32, 32, 31);
      rg.addColorStop(0, 'rgba(236,220,178,1)'); rg.addColorStop(0.5, 'rgba(236,220,178,0.55)'); rg.addColorStop(1, 'rgba(236,220,178,0)');
      pg.fillStyle = rg; pg.fillRect(0, 0, 64, 64);
    }
    // wet beach (low-res)
    S.wk = 6;
    S.wetY0 = L.shoreY - 16 * L.u;
    S.wet = Q.makeCanvas(L.W / S.wk, (L.H - S.wetY0) / S.wk);
    S.wctx = S.wet.getContext('2d');
    S.wFrame = 0;
  };

  // prepare a fresh sand variant in slot i (ripples perpendicular to flow)
  S.prepFresh = function (i, angle, sync) {
    const L = Q.L;
    S.freshReady[i] = false;
    const job = function () {
      paintSand(S.fresh[i], { seed: Q.randi(1, 1e9), angle: angle, lambda: 18 + Math.random() * 8 });
      S.freshReady[i] = true;
    };
    if (sync) job(); else setTimeout(job, 30);
  };
  // returns the canvas to use for a new surge, and schedules the other one
  S.takeFresh = function (angle) {
    let i = S.freshIdx;
    if (!S.freshReady[1 - i]) { /* keep current */ } else { i = 1 - i; }
    if (!S.freshReady[i]) S.prepFresh(i, angle, true);
    S.freshIdx = i;
    const other = 1 - i;
    S.prepFresh(other, angle + Q.rand(-0.6, 0.6), false);
    return S.fresh[i];
  };

  // ---------------- marks on the sand ----------------
  function dent(g, x, y, rx, ry, rot, a) {
    const u = Q.L.u;
    g.fillStyle = 'rgba(255,250,232,' + (0.5 * a) + ')';
    g.beginPath(); g.ellipse(x + 0.8 * u, y + 0.9 * u, rx, ry, rot, 0, TAU); g.fill();
    g.fillStyle = 'rgba(100,72,40,' + (0.55 * a) + ')';
    g.beginPath(); g.ellipse(x - 0.3 * u, y - 0.3 * u, rx * 0.85, ry * 0.85, rot, 0, TAU); g.fill();
  }

  S.crabStep = function (x, y, ang, s, side, px, py) {
    const g = S.ctx, u = Q.L.u;
    const c = Math.cos(ang), sn = Math.sin(ang), nx = -sn, ny = c;
    const sd = side ? 1 : -1;
    const off = (8 + Math.random() * 3) * u * s;
    for (let j = 0; j < 2; j++) {
      const along = (j ? 3.2 : -2.4) * u * s;
      const fx = x + c * along + nx * off * sd * (j ? 1.15 : 1);
      const fy = y + sn * along + ny * off * sd * (j ? 1.15 : 1) * 0.75;
      dent(g, fx, fy, 2.3 * u * s, 1.5 * u * s, ang, 1);
    }
    // faint drag mark from the shell
    if (px !== undefined) {
      g.lineCap = 'round';
      g.strokeStyle = 'rgba(120,92,55,0.09)'; g.lineWidth = 5 * u * s;
      g.beginPath(); g.moveTo(px - c * 10 * u * s, py - sn * 10 * u * s); g.lineTo(x - c * 10 * u * s, y - sn * 10 * u * s); g.stroke();
    }
  };
  S.kaniStep = function (x, y, s, side) {
    const g = S.ctx, u = Q.L.u;
    for (let j = 0; j < 3; j++) {
      dent(g, x + (side ? 1 : -1) * (5 + j * 3) * u * s, y + (j - 1) * 3 * u * s, 1.4 * u * s, 1.0 * u * s, 0.3, 0.9);
    }
  };
  S.groove = function (x0, y0, x1, y1, w) {
    const g = S.ctx, u = Q.L.u;
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = 'rgba(255,249,230,0.34)'; g.lineWidth = w * 1.05;
    g.beginPath(); g.moveTo(x0 + 1.8 * u, y0 + 2 * u); g.lineTo(x1 + 1.8 * u, y1 + 2 * u); g.stroke();
    g.strokeStyle = 'rgba(112,84,48,0.3)'; g.lineWidth = w * 0.85;
    g.beginPath(); g.moveTo(x0 - 0.6 * u, y0 - 0.6 * u); g.lineTo(x1 - 0.6 * u, y1 - 0.6 * u); g.stroke();
    g.strokeStyle = 'rgba(150,118,76,0.16)'; g.lineWidth = w * 0.45;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  };
  S.landMark = function (x, y, r) {
    const g = S.ctx, u = Q.L.u;
    g.lineWidth = 2.4 * u;
    g.strokeStyle = 'rgba(255,250,232,0.4)';
    g.beginPath(); g.ellipse(x + u, y + u, r, r * 0.42, 0, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(110,82,48,0.3)';
    g.beginPath(); g.ellipse(x - 0.5 * u, y - 0.5 * u, r * 0.9, r * 0.36, 0, 0, TAU); g.stroke();
  };
  S.mound = function (x, y, r) {
    const g = S.ctx;
    let rg = g.createRadialGradient(x - r * 0.25, y - r * 0.2, 1, x, y, r);
    rg.addColorStop(0, 'rgba(255,250,232,0.55)'); rg.addColorStop(1, 'rgba(255,250,232,0)');
    g.fillStyle = rg; g.beginPath(); g.ellipse(x, y, r, r * 0.55, 0, 0, TAU); g.fill();
    rg = g.createRadialGradient(x + r * 0.35, y + r * 0.25, 1, x + r * 0.2, y + r * 0.15, r * 0.8);
    rg.addColorStop(0, 'rgba(110,80,45,0.3)'); rg.addColorStop(1, 'rgba(110,80,45,0)');
    g.fillStyle = rg; g.beginPath(); g.ellipse(x + r * 0.2, y + r * 0.15, r * 0.8, r * 0.42, 0, 0, TAU); g.fill();
  };
  S.dimple = function (x, y, r) {
    const g = S.ctx;
    let rg = g.createRadialGradient(x - r * 0.2, y - r * 0.2, 1, x, y, r);
    rg.addColorStop(0, 'rgba(110,80,45,0.32)'); rg.addColorStop(1, 'rgba(110,80,45,0)');
    g.fillStyle = rg; g.beginPath(); g.ellipse(x, y, r, r * 0.6, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,250,232,0.35)'; g.lineWidth = r * 0.18;
    g.beginPath(); g.ellipse(x, y, r * 0.9, r * 0.52, 0, 0.1, 2.6); g.stroke();
  };

  // wash an annular sector of the floor towards the fresh texture
  S.wash = function (fresh, sx, sy, r0, r1, a0, a1, alpha, maxY) {
    const g = S.ctx;
    g.save();
    g.beginPath();
    g.arc(sx, sy, r1, a0, a1);
    g.arc(sx, sy, Math.max(0.1, r0), a1, a0, true);
    g.closePath();
    g.clip();
    if (maxY !== undefined) { g.beginPath(); g.rect(0, -10, Q.L.W, maxY + 10); g.clip(); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = alpha;
    g.drawImage(fresh, 0, 0);
    g.restore();
    g.setTransform(S.scale, 0, 0, S.scale, 0, 0);
  };

  // ---------------- suspended sand clouds ----------------
  S.puff = function (x, y, r, a, vx, vy) {
    if (S.puffs.length > 260) S.puffs.shift();
    S.puffs.push({ x: x, y: y, r: r, a: a, a0: a, vx: vx || 0, vy: vy || 0, life: 0, max: Q.rand(4, 8) });
  };
  S.updatePuffs = function (dt) {
    const ps = S.puffs;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life += dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 1 - dt * 0.8; p.vy *= 1 - dt * 0.8;
      p.r += dt * 6 * Q.L.u;
      p.a = p.a0 * (1 - p.life / p.max);
      if (p.life >= p.max) ps.splice(i, 1);
    }
    const g = S.tctx, k = 1 / S.tk;
    g.clearRect(0, 0, S.turb.width, S.turb.height);
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      g.globalAlpha = Math.max(0, Math.min(1, p.a));
      const r = p.r * k;
      g.drawImage(S.puffSpr, p.x * k - r, p.y * k - r, r * 2, r * 2);
    }
    g.globalAlpha = 1;
  };

  // ---------------- wet beach ----------------
  S.wetBand = function (yTo, a) {
    const g = S.wctx, k = 1 / S.wk;
    g.fillStyle = 'rgba(130,100,62,' + a + ')';
    g.fillRect(0, 0, S.wet.width, Math.max(0, (yTo - S.wetY0) * k));
  };
  S.wetBlob = function (x, y, r, a) {
    const g = S.wctx, k = 1 / S.wk;
    const rg = g.createRadialGradient(x * k, (y - S.wetY0) * k, 0, x * k, (y - S.wetY0) * k, r * k);
    rg.addColorStop(0, 'rgba(130,100,62,' + a + ')'); rg.addColorStop(1, 'rgba(130,100,62,0)');
    g.fillStyle = rg; g.fillRect(x * k - r * k, (y - S.wetY0) * k - r * k, r * 2 * k, r * 2 * k);
  };
  S.updateWet = function (dt) {
    // the beach dries slowly (time based, in steps big enough for 8-bit alpha)
    S.wAcc = (S.wAcc || 0) + dt;
    if (S.wAcc >= 0.5) {
      S.wAcc = 0;
      const g = S.wctx;
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = 'rgba(0,0,0,0.04)';
      g.fillRect(0, 0, S.wet.width, S.wet.height);
      g.globalCompositeOperation = 'source-over';
    }
  };
})(window.Q6);
