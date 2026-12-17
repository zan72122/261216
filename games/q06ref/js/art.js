'use strict';
(function (Q) {
  const TAU = Q.TAU;
  const A = Q.art = {};

  // ------------------------------------------------------------------
  // Shells (side view, aperture facing +x, origin = floor contact)
  // canonical body-whorl radius = 40
  // ------------------------------------------------------------------
  A.SHELL_TYPES = {
    turban: { whorls: [[0, -37, 40, 37], [-15, -66, 27, 22], [-26, -84, 16, 13], [-32, -94, 8, 7]],
      ap: { x: 18, y: -26, rx: 17, ry: 21, rot: -0.3 }, knobs: true },
    tall: { whorls: [[4, -30, 34, 30], [-4, -52, 27, 23], [-11, -70, 21, 18], [-17, -84, 16, 13], [-21, -95, 12, 10], [-24, -104, 8, 7]],
      ap: { x: 18, y: -22, rx: 14, ry: 17, rot: -0.35 }, ribs: true },
    moon: { whorls: [[0, -40, 44, 40], [-24, -72, 16, 12], [-31, -80, 8, 6]],
      ap: { x: 20, y: -29, rx: 18, ry: 23, rot: -0.25 }, gloss: true },
    whelk: { whorls: [[2, -36, 38, 34], [-14, -62, 26, 20], [-24, -79, 17, 13], [-30, -90, 10, 8]],
      ap: { x: 19, y: -26, rx: 16, ry: 20, rot: -0.35 }, canal: true },
    peri: { whorls: [[0, -35, 40, 35], [-19, -60, 22, 17], [-28, -73, 12, 9]],
      ap: { x: 19, y: -25, rx: 17, ry: 20, rot: -0.3 } }
  };
  A.SHELL_TYPE_NAMES = Object.keys(A.SHELL_TYPES);
  A.SHELL_COLORS = [
    { base: '#ffd0dd', mid: '#f59ab8', dark: '#c25680', acc: '#e0608e' },
    { base: '#fff3b0', mid: '#ffd463', dark: '#c0901f', acc: '#e09a2c' },
    { base: '#d2ecff', mid: '#91c8f5', dark: '#3f78b8', acc: '#4a88d4' },
    { base: '#d0f7e3', mid: '#8fdfba', dark: '#349470', acc: '#2fa076' },
    { base: '#ebdfff', mid: '#c4a9f5', dark: '#7353bd', acc: '#8a62d6' },
    { base: '#ffe0c2', mid: '#ffb27c', dark: '#bd6630', acc: '#e0742e' },
    { base: '#fffaf0', mid: '#efe0c8', dark: '#a07a52', acc: '#94633a' },
    { base: '#ffd2ca', mid: '#ff998a', dark: '#bd4236', acc: '#d4463a' }
  ];
  A.PATTERNS = ['bands', 'dots', 'zigzag', 'plain', 'bands', 'dots'];

  const SPR = { W: 160, H: 150, AX: 76, AY: 136, RES: 2.4 };
  // small LRU cache of pre-rendered shells (keeps canvas memory low on tablets)
  const shellCache = new Map();
  const CACHE_MAX = 56;
  A.shellSprite = function (sh) {
    const key = sh.type + '|' + sh.ci + '|' + sh.pat;
    let s = shellCache.get(key);
    if (s) { shellCache.delete(key); shellCache.set(key, s); return s; }
    s = buildShellSprite(sh.type, sh.ci, sh.pat, key);
    shellCache.set(key, s);
    if (shellCache.size > CACHE_MAX) shellCache.delete(shellCache.keys().next().value);
    return s;
  };

  function whorlPath(g, w) { g.beginPath(); g.ellipse(w[0], w[1], w[2], w[3], 0, 0, TAU); }

  function drawWhorl(g, w, col, pat, rng, idx, T) {
    whorlPath(g, w);
    const gr = g.createRadialGradient(w[0] - w[2] * 0.35, w[1] - w[3] * 0.45, w[2] * 0.08, w[0], w[1], Math.max(w[2], w[3]) * 1.12);
    gr.addColorStop(0, '#ffffff');
    gr.addColorStop(0.22, col.base);
    gr.addColorStop(0.72, col.mid);
    gr.addColorStop(1, col.dark);
    g.fillStyle = gr; g.fill();
    g.save();
    whorlPath(g, w); g.clip();
    g.lineCap = 'round';
    if (pat === 'bands') {
      g.strokeStyle = Q.rgba(col.acc, 0.55);
      for (let j = 0; j < 3; j++) {
        const y = w[1] - w[3] * 0.55 + j * w[3] * 0.48;
        g.lineWidth = Math.max(1.4, w[3] * 0.16);
        g.beginPath(); g.moveTo(w[0] - w[2] * 1.05, y + w[3] * 0.06);
        g.quadraticCurveTo(w[0], y + w[3] * 0.3, w[0] + w[2] * 1.05, y + w[3] * 0.06);
        g.stroke();
      }
    } else if (pat === 'dots') {
      g.fillStyle = Q.rgba(col.acc, 0.72);
      const n = Math.round(w[2] * w[3] / 48) + 2;
      for (let j = 0; j < n; j++) {
        const a = rng() * TAU, rr = Math.sqrt(rng()) * 0.9;
        const x = w[0] + Math.cos(a) * w[2] * rr, y = w[1] + Math.sin(a) * w[3] * rr;
        g.beginPath(); g.arc(x, y, 1.3 + rng() * 2.2, 0, TAU); g.fill();
      }
    } else if (pat === 'zigzag') {
      g.strokeStyle = Q.rgba(col.acc, 0.5); g.lineWidth = 1.7;
      for (let x = w[0] - w[2]; x < w[0] + w[2]; x += 8) {
        g.beginPath();
        let zz = 0;
        for (let y = w[1] - w[3]; y <= w[1] + w[3]; y += 4.5) {
          const xx = x + (zz++ % 2 ? 3 : -3) + (y - w[1]) * 0.15;
          if (y === w[1] - w[3]) g.moveTo(xx, y); else g.lineTo(xx, y);
        }
        g.stroke();
      }
    } else {
      g.strokeStyle = Q.rgba(col.dark, 0.18); g.lineWidth = 1;
      for (let j = 1; j < 4; j++) {
        g.beginPath(); g.ellipse(w[0] + w[2] * 0.15, w[1] + w[3] * 0.1, w[2] * (0.25 + j * 0.22), w[3] * (0.25 + j * 0.22), 0, Math.PI * 0.9, Math.PI * 1.9); g.stroke();
      }
    }
    if (T.ribs) {
      g.strokeStyle = Q.rgba(col.dark, 0.3); g.lineWidth = 1.2;
      for (let x = w[0] - w[2] + 5; x < w[0] + w[2]; x += 6) {
        g.beginPath(); g.moveTo(x, w[1] - w[3]); g.quadraticCurveTo(x + 4, w[1], x + 1, w[1] + w[3]); g.stroke();
      }
    }
    // bottom occlusion for roundness
    const lg = g.createLinearGradient(0, w[1], 0, w[1] + w[3]);
    lg.addColorStop(0, 'rgba(0,0,0,0)'); lg.addColorStop(1, Q.rgba(col.dark, 0.28));
    g.fillStyle = lg; g.fillRect(w[0] - w[2], w[1], w[2] * 2, w[3]);
    g.restore();
    whorlPath(g, w);
    g.lineWidth = 2.3; g.strokeStyle = col.dark; g.stroke();
  }

  function drawKnobs(g, w, col, idx) {
    const kr = idx === 0 ? 5.2 : 3.6;
    for (let a = -2.75; a <= -0.4; a += 0.42) {
      const x = w[0] + Math.cos(a) * w[2] * 0.97, y = w[1] + Math.sin(a) * w[3] * 0.97;
      g.beginPath(); g.arc(x, y, kr, 0, TAU);
      g.fillStyle = col.mid; g.fill();
      g.lineWidth = 1.8; g.strokeStyle = col.dark; g.stroke();
      g.beginPath(); g.arc(x - kr * 0.3, y - kr * 0.35, kr * 0.38, 0, TAU);
      g.fillStyle = 'rgba(255,255,255,0.75)'; g.fill();
    }
  }

  function drawCanal(g, col) {
    g.beginPath();
    g.moveTo(14, -16); g.quadraticCurveTo(40, -10, 50, 3); g.quadraticCurveTo(36, 5, 8, -3); g.closePath();
    const lg = g.createLinearGradient(10, -14, 48, 4);
    lg.addColorStop(0, col.base); lg.addColorStop(1, col.mid);
    g.fillStyle = lg; g.fill();
    g.lineWidth = 2.3; g.strokeStyle = col.dark; g.stroke();
  }

  function drawAperture(g, ap, col) {
    g.save(); g.translate(ap.x, ap.y); g.rotate(ap.rot);
    g.beginPath(); g.ellipse(0, 0, ap.rx + 4, ap.ry + 4, 0, 0, TAU);
    g.fillStyle = '#fff5ee'; g.fill();
    g.lineWidth = 2.2; g.strokeStyle = col.dark; g.stroke();
    g.beginPath(); g.ellipse(0, 0, ap.rx + 1.6, ap.ry + 1.6, 0, 0, TAU);
    g.fillStyle = Q.rgba(col.mid, 0.55); g.fill();
    const rg = g.createRadialGradient(-ap.rx * 0.25, -ap.ry * 0.15, 1, 0, 0, ap.ry * 1.05);
    rg.addColorStop(0, '#24141c'); rg.addColorStop(0.7, '#4c2b33'); rg.addColorStop(1, '#7a4b52');
    g.beginPath(); g.ellipse(0, 0, ap.rx, ap.ry, 0, 0, TAU);
    g.fillStyle = rg; g.fill();
    g.lineWidth = 1.4; g.strokeStyle = 'rgba(255,220,220,0.35)';
    g.beginPath(); g.ellipse(0, 0, ap.rx - 2, ap.ry - 2, 0, -0.4, 1.6); g.stroke();
    g.restore();
  }

  function drawGloss(g, w, strong) {
    g.save();
    g.translate(w[0] - w[2] * 0.4, w[1] - w[3] * 0.45); g.rotate(-0.6);
    g.beginPath(); g.ellipse(0, 0, w[2] * (strong ? 0.36 : 0.24), w[3] * (strong ? 0.17 : 0.12), 0, 0, TAU);
    g.fillStyle = strong ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.5)'; g.fill();
    g.restore();
    g.beginPath(); g.arc(w[0] - w[2] * 0.18, w[1] - w[3] * 0.62, 2.4, 0, TAU);
    g.fillStyle = 'rgba(255,255,255,0.9)'; g.fill();
  }

  function buildShellSprite(type, ci, pat, key) {
    const T = A.SHELL_TYPES[type], col = A.SHELL_COLORS[ci];
    const c = Q.makeCanvas(SPR.W * SPR.RES, SPR.H * SPR.RES);
    const g = c.getContext('2d');
    g.scale(SPR.RES, SPR.RES); g.translate(SPR.AX, SPR.AY);
    g.lineJoin = 'round'; g.lineCap = 'round';
    const rng = Q.mulberry(Q.hash(key));
    if (T.canal) drawCanal(g, col);
    const ws = T.whorls;
    for (let i = ws.length - 1; i >= 0; i--) {
      drawWhorl(g, ws[i], col, pat, rng, i, T);
      if (T.knobs && i <= 1) drawKnobs(g, ws[i], col, i);
    }
    drawAperture(g, T.ap, col);
    drawGloss(g, ws[0], T.gloss);
    return { c: c, W: SPR.W, H: SPR.H, AX: SPR.AX, AY: SPR.AY };
  }

  // draw shell with floor contact at (0,0) in current transform; sc = px per canonical unit
  A.drawShellAt = function (g, sh, sc, dir, alpha) {
    const sp = A.shellSprite(sh);
    g.save();
    g.scale(dir * sc, sc);
    if (alpha !== undefined && alpha < 1) g.globalAlpha *= alpha;
    g.drawImage(sp.c, -sp.AX, -sp.AY, sp.W, sp.H);
    g.restore();
  };

  // soft shadow sprite
  let shadowSpr = null;
  A.shadow = function (g, x, y, rx, ry, a) {
    if (!shadowSpr) {
      shadowSpr = Q.makeCanvas(128, 64);
      const sg = shadowSpr.getContext('2d');
      sg.save(); sg.translate(64, 32); sg.scale(1, 0.5);
      const rg2 = sg.createRadialGradient(0, 0, 2, 0, 0, 62);
      rg2.addColorStop(0, 'rgba(40,30,20,0.6)'); rg2.addColorStop(0.5, 'rgba(40,30,20,0.32)'); rg2.addColorStop(1, 'rgba(40,30,20,0)');
      sg.fillStyle = rg2; sg.beginPath(); sg.arc(0, 0, 63, 0, TAU); sg.fill(); sg.restore();
    }
    const old = g.globalAlpha;
    g.globalAlpha = old * a;
    g.drawImage(shadowSpr, x - rx, y - ry, rx * 2, ry * 2);
    g.globalAlpha = old;
  };

  // ------------------------------------------------------------------
  // Hermit crab (side view facing +x, origin = aperture centre)
  // ------------------------------------------------------------------
  A.CRAB_COLORS = [
    { main: '#ff8550', dark: '#a8442a', light: '#ffd3ac', far: '#d96a40' },
    { main: '#ff6a70', dark: '#9c3440', light: '#ffc8c4', far: '#d8525a' },
    { main: '#a98bff', dark: '#5a40ad', light: '#e4dbff', far: '#8a6de0' },
    { main: '#5cb6ff', dark: '#2c68a8', light: '#d4ecff', far: '#4596de' },
    { main: '#ffc23d', dark: '#a6730c', light: '#fff1b8', far: '#dba12a' },
    { main: '#ff86c0', dark: '#a8417a', light: '#ffd6ec', far: '#dd68a2' }
  ];

  function legPath(g, hx, hy, fx, fy, knee) {
    const kx = (hx + fx) * 0.5 + 3, ky = Math.min(hy, fy) - knee;
    g.beginPath(); g.moveTo(hx, hy); g.lineTo(kx, ky); g.lineTo(fx, fy);
    return [kx, ky];
  }
  function drawLeg(g, hx, hy, fx, fy, col, main, lw, knee) {
    g.lineCap = 'round'; g.lineJoin = 'round';
    legPath(g, hx, hy, fx, fy, knee);
    g.strokeStyle = col.dark; g.lineWidth = lw + 2.6; g.stroke();
    const k = legPath(g, hx, hy, fx, fy, knee);
    g.strokeStyle = main; g.lineWidth = lw; g.stroke();
    g.fillStyle = col.light;
    g.beginPath(); g.arc(k[0], k[1], lw * 0.42, 0, TAU); g.fill();
    g.beginPath(); g.arc(Q.lerp(k[0], fx, 0.55), Q.lerp(k[1], fy, 0.55), lw * 0.3, 0, TAU); g.fill();
  }

  function drawClaw(g, x, y, sc, rot, main, col, open) {
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(sc, sc);
    g.lineJoin = 'round';
    // lower (fixed) finger
    g.beginPath(); g.moveTo(3, 1); g.quadraticCurveTo(20, 0, 27, 8); g.quadraticCurveTo(16, 11, 3, 9); g.closePath();
    g.fillStyle = main; g.fill(); g.lineWidth = 2.2; g.strokeStyle = col.dark; g.stroke();
    // upper (moving) finger
    g.save(); g.translate(5, -3); g.rotate(-0.12 - open * 0.55);
    g.beginPath(); g.moveTo(-2, -5); g.quadraticCurveTo(15, -8, 22, 1); g.quadraticCurveTo(11, 3, -2, 3); g.closePath();
    g.fillStyle = main; g.fill(); g.stroke();
    g.restore();
    // palm
    g.beginPath(); g.ellipse(-2, 0, 12.5, 10, -0.1, 0, TAU);
    g.fillStyle = main; g.fill(); g.stroke();
    g.fillStyle = col.light;
    g.beginPath(); g.arc(-6, -3, 2.1, 0, TAU); g.fill();
    g.beginPath(); g.arc(0, -5, 1.7, 0, TAU); g.fill();
    g.beginPath(); g.arc(3, 1, 1.9, 0, TAU); g.fill();
    g.beginPath(); g.arc(-4, 3.5, 1.5, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.beginPath(); g.ellipse(-5, -5.5, 4.5, 2.2, -0.3, 0, TAU); g.fill();
    g.restore();
  }

  function drawEye(g, x, y, r, blink, look) {
    g.fillStyle = '#1d1b2c';
    g.beginPath(); g.ellipse(x, y, r, Math.max(0.6, r * (1 - blink * 0.92)), 0, 0, TAU); g.fill();
    if (blink < 0.5) {
      g.fillStyle = '#fff';
      g.beginPath(); g.arc(x - r * 0.28 + look * r * 0.2, y - r * 0.36, r * 0.4, 0, TAU); g.fill();
      g.beginPath(); g.arc(x + r * 0.32, y + r * 0.3, r * 0.17, 0, TAU); g.fill();
    }
  }
  function drawStalk(g, bx, by, ex, ey, col, lw) {
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(bx + 1, (by + ey) / 2, ex, ey);
    g.strokeStyle = col.dark; g.lineWidth = lw + 2.4; g.stroke();
    g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(bx + 1, (by + ey) / 2, ex, ey);
    g.strokeStyle = col.light; g.lineWidth = lw; g.stroke();
  }

  // s: {o, phase, walk, floorY, clawLift, clawFwd, clawOpen, look, blink, lean, t, ant, eyeUp}
  A.crabBack = function (g, col, s) {
    const o = s.o;
    if (o < 0.3) return;
    const k = Q.sstep(0.3, 0.85, o);
    g.save(); g.translate((o - 1) * 14, 0);
    for (let i = 0; i < 2; i++) {
      const hx = 10 + i * 6, hy = 7;
      const ph = s.phase + (i ? Math.PI * 1.5 : Math.PI * 0.5);
      const lift = Math.max(0, Math.cos(ph)) * 5 * s.walk;
      const fx = hx + (24 + i * 13 - hx + 10) * k + Math.sin(ph) * 6 * s.walk;
      const fy = Q.lerp(hy + 6, s.floorY - 1, k) - lift;
      drawLeg(g, hx, hy, fx, fy, col, col.far, 5, 9 * k + 2);
    }
    // small far claw
    drawClaw(g, 25 + s.clawFwd * 0.4, 13 - s.clawLift * 0.3, 0.6 * k, 0.1, col.far, col, s.clawOpen * 0.5);
    g.restore();
  };

  A.crabFront = function (g, col, s) {
    const o = s.o;
    const k = Q.sstep(0.3, 0.85, o);
    g.save(); g.translate((o - 1) * 14, 0);
    if (o > 0.3) {
      // near legs
      for (let i = 0; i < 2; i++) {
        const hx = 6 + i * 7, hy = 10;
        const ph = s.phase + i * Math.PI;
        const lift = Math.max(0, Math.cos(ph)) * 5 * s.walk;
        const fx = hx + (16 + i * 13 - hx + 12) * k + Math.sin(ph) * 6 * s.walk;
        const fy = Q.lerp(hy + 6, s.floorY, k) - lift;
        drawLeg(g, hx, hy, fx, fy, col, col.main, 6.2, 10 * k + 2);
      }
      const ek = Q.sstep(0.45, 0.95, o);
      const hx = 6 + s.lean, hy = 2;
      const eu = s.eyeUp || 0;
      // far eye stalk
      if (ek > 0.02) {
        const ex2 = hx + 2 + s.look * 2, ey2 = hy - 7 - 15 * ek - eu * 3;
        drawStalk(g, hx, hy - 5, ex2, ey2, { dark: col.dark, light: col.far }, 4);
        drawEye(g, ex2, ey2, 6.2 * ek, s.blink, s.look);
      }
      // antennae
      if (ek > 0.1) {
        g.lineCap = 'round'; g.strokeStyle = col.dark; g.lineWidth = 1.5;
        const a1 = Math.sin(s.t * 3.1 + s.ant) * 5, a2 = Math.sin(s.t * 2.3 + s.ant + 1) * 5;
        g.beginPath(); g.moveTo(hx + 10, hy - 3);
        g.quadraticCurveTo(hx + 26, hy - 8, hx + 30 + a1, hy - 30 * ek + a1); g.stroke();
        g.beginPath(); g.moveTo(hx + 9, hy - 2);
        g.quadraticCurveTo(hx + 30, hy - 2, hx + 40 + a2, hy - 18 * ek + a2 * 0.6); g.stroke();
      }
      // head / carapace
      g.beginPath(); g.ellipse(hx, hy, 12, 9.5, -0.1, 0, TAU);
      g.fillStyle = col.main; g.fill(); g.lineWidth = 2.2; g.strokeStyle = col.dark; g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.5)';
      g.beginPath(); g.ellipse(hx - 3, hy - 4, 5, 2.4, -0.3, 0, TAU); g.fill();
      g.fillStyle = col.light;
      g.beginPath(); g.arc(hx + 4, hy + 2, 1.6, 0, TAU); g.fill();
      g.beginPath(); g.arc(hx - 2, hy + 4, 1.3, 0, TAU); g.fill();
      // near eye stalk
      if (ek > 0.02) {
        const ex = hx + 9 + s.look * 3, ey = hy - 6 - 16 * ek - eu * 3;
        drawStalk(g, hx + 5, hy - 5, ex, ey, col, 4.4);
        drawEye(g, ex, ey, 7 * ek, s.blink, s.look);
      }
    }
    // big claw (door when retracted)
    const kk = Q.sstep(0.0, 0.9, o);
    const cx = Q.lerp(3, 27 + s.clawFwd, kk), cy = Q.lerp(-4, 9 - s.clawLift, kk);
    const rot = Q.lerp(1.25, -0.12 - s.clawLift * 0.035, kk);
    if (kk > 0.25) {
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(10, 8); g.lineTo(cx - 8, cy + 2);
      g.strokeStyle = col.dark; g.lineWidth = 8.6; g.stroke();
      g.beginPath(); g.moveTo(10, 8); g.lineTo(cx - 8, cy + 2);
      g.strokeStyle = col.main; g.lineWidth = 6; g.stroke();
    }
    drawClaw(g, cx, cy, 1.05, rot, col.main, col, s.clawOpen);
    g.restore();
  };

  A.crabNaked = function (g, col, s) {
    // soft curled abdomen behind head
    g.save();
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(2, -6);
    g.bezierCurveTo(-14, -15, -32, -6, -28, 9);
    g.bezierCurveTo(-25, 21, -10, 20, -12, 11);
    g.bezierCurveTo(-14, 4, -3, 6, 3, 9);
    g.closePath();
    g.fillStyle = '#ffd0b0'; g.fill();
    g.lineWidth = 2.2; g.strokeStyle = col.dark; g.stroke();
    g.strokeStyle = 'rgba(230,140,110,0.6)'; g.lineWidth = 1.6;
    g.beginPath(); g.arc(-14, 1, 8, -2.2, -0.6); g.stroke();
    g.beginPath(); g.arc(-17, 4, 12, -2.6, -1.0); g.stroke();
    g.restore();
    A.crabBack(g, col, s);
    A.crabFront(g, col, s);
  };

  // ------------------------------------------------------------------
  // Small creatures. origin = aperture centre, facing +x
  // ------------------------------------------------------------------
  function cuteEye(g, x, y, r, blink) {
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.lineWidth = 1.2; g.strokeStyle = 'rgba(40,40,60,0.6)'; g.stroke();
    g.fillStyle = '#1d1b2c';
    g.beginPath(); g.ellipse(x + r * 0.15, y + r * 0.05, r * 0.62, r * 0.62 * (1 - blink * 0.9), 0, 0, TAU); g.fill();
    if (blink < 0.5) {
      g.fillStyle = '#fff';
      g.beginPath(); g.arc(x - r * 0.05, y - r * 0.2, r * 0.24, 0, TAU); g.fill();
    }
  }

  A.GOBY_COLORS = [
    { body: '#f3dc9a', spot: '#b98d4a', belly: '#fff6dc', fin: '#ffd27a', dark: '#8a6532' },
    { body: '#a9dcff', spot: '#3f7fc0', belly: '#effaff', fin: '#ffe27a', dark: '#2c5c8c' },
    { body: '#ffd0e0', spot: '#d0608a', belly: '#fff3f7', fin: '#ff9ec0', dark: '#9a3c62' }
  ];

  A.gobyBody = function (g, c, t, blink, full) {
    g.lineJoin = 'round';
    if (full) {
      // tail
      const fl = Math.sin(t * 12) * 4;
      g.beginPath(); g.moveTo(-17, 0); g.lineTo(-31, -8 + fl); g.quadraticCurveTo(-27, 0, -31, 8 + fl); g.closePath();
      g.fillStyle = c.fin; g.fill(); g.lineWidth = 1.8; g.strokeStyle = c.dark; g.stroke();
      // dorsal fins
      g.beginPath(); g.moveTo(-10, -6); g.quadraticCurveTo(-6, -15, 0, -7); g.closePath();
      g.fillStyle = c.fin; g.fill(); g.stroke();
      g.beginPath(); g.moveTo(-15, -5); g.quadraticCurveTo(-13, -11, -9, -6); g.closePath(); g.fill(); g.stroke();
    }
    g.beginPath(); g.ellipse(-3, 0, 19, 9, 0, 0, TAU);
    g.fillStyle = c.body; g.fill(); g.lineWidth = 2; g.strokeStyle = c.dark; g.stroke();
    g.beginPath(); g.ellipse(-2, 4, 14, 4, 0, 0, TAU); g.fillStyle = c.belly; g.fill();
    g.fillStyle = c.spot;
    g.beginPath(); g.arc(-8, -3, 1.8, 0, TAU); g.fill();
    g.beginPath(); g.arc(-14, 0, 1.5, 0, TAU); g.fill();
    g.beginPath(); g.arc(-2, -4, 1.4, 0, TAU); g.fill();
    // pectoral fin
    g.save(); g.translate(4, 4); g.rotate(0.5 + Math.sin(t * 9) * 0.35);
    g.beginPath(); g.ellipse(-4, 0, 6, 3.4, 0, 0, TAU); g.fillStyle = c.fin; g.fill(); g.lineWidth = 1.4; g.strokeStyle = c.dark; g.stroke();
    g.restore();
    // mouth & cheek
    g.strokeStyle = c.dark; g.lineWidth = 1.5;
    g.beginPath(); g.arc(13, 3, 2.4, 0.2, 1.8); g.stroke();
    g.fillStyle = 'rgba(255,120,140,0.45)';
    g.beginPath(); g.arc(8, 3, 2.6, 0, TAU); g.fill();
    // eyes on top
    cuteEye(g, 3, -8, 4.4, blink);
    cuteEye(g, 9, -7.5, 4.8, blink);
  };

  A.octoBody = function (g, hue, t, blink, full, p) {
    const main = 'hsl(' + hue + ',78%,72%)', dark = 'hsl(' + hue + ',52%,44%)', light = 'hsl(' + hue + ',90%,86%)';
    g.lineCap = 'round'; g.lineJoin = 'round';
    const arms = full ? 6 : 3;
    for (let i = 0; i < arms; i++) {
      const f = full ? (i / (arms - 1) - 0.5) : (i / 2) * 0.6;
      const bx = full ? f * 14 : 2 + i * 4, by = 6;
      const w = Math.sin(t * 3 + i * 1.3) * 4;
      const ex = full ? bx + f * 26 + w : 12 + i * 6 + w * 0.6, ey = full ? 20 + Math.abs(f) * -4 : 14 - i * 2;
      const cx = full ? bx + f * 18 : 10 + i * 5, cy = full ? 16 : 12;
      g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(cx, cy, ex, ey);
      g.strokeStyle = dark; g.lineWidth = 6.4; g.stroke();
      g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(cx, cy, ex, ey);
      g.strokeStyle = main; g.lineWidth = 4.2; g.stroke();
      // curl tip
      g.beginPath(); g.arc(ex + 1.5, ey - 1.5, 2.2, 0, TAU); g.fillStyle = main; g.fill();
    }
    g.beginPath(); g.ellipse(0, -6, 13.5, 12.5, 0, 0, TAU);
    g.fillStyle = main; g.fill(); g.lineWidth = 2.2; g.strokeStyle = dark; g.stroke();
    g.fillStyle = light;
    g.beginPath(); g.ellipse(-4, -12, 5, 3, -0.4, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath(); g.arc(-7, -4, 1.6, 0, TAU); g.fill();
    g.beginPath(); g.arc(-2, -15, 1.3, 0, TAU); g.fill();
    cuteEye(g, 1, -4, 4.2, blink);
    cuteEye(g, 9, -4.5, 4.4, blink);
    g.fillStyle = 'rgba(255,100,130,0.4)';
    g.beginPath(); g.arc(11, 2, 2.4, 0, TAU); g.fill();
    g.strokeStyle = dark; g.lineWidth = 1.4;
    g.beginPath(); g.arc(6, 1.5, 1.8, 0.3, 2.6); g.stroke();
  };

  A.shrimpBody = function (g, t, blink, full) {
    g.lineCap = 'round'; g.lineJoin = 'round';
    // antennae
    const w1 = Math.sin(t * 4) * 5, w2 = Math.sin(t * 3.3 + 1) * 6;
    g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(10, -3); g.quadraticCurveTo(26, -18, 40 + w1, -26 + w1); g.stroke();
    g.beginPath(); g.moveTo(10, -2); g.quadraticCurveTo(30, -6, 46 + w2, -10 + w2 * 0.5); g.stroke();
    const segs = full ? 6 : 3;
    for (let i = segs - 1; i >= 0; i--) {
      const x = 4 - i * 7, y = -2 + i * i * 0.55;
      g.beginPath(); g.ellipse(x, y, 7.5 - i * 0.6, 6.4 - i * 0.5, -0.2 + i * 0.12, 0, TAU);
      g.fillStyle = i % 2 ? 'rgba(255,90,90,0.92)' : 'rgba(255,248,245,0.95)';
      g.fill(); g.lineWidth = 1.4; g.strokeStyle = 'rgba(170,50,60,0.8)'; g.stroke();
    }
    if (full) {
      g.beginPath(); g.moveTo(-38, 14); g.lineTo(-46, 8); g.lineTo(-44, 20); g.closePath();
      g.fillStyle = 'rgba(255,120,120,0.9)'; g.fill(); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 1.2;
      for (let i = 0; i < 4; i++) {
        const lx = -2 - i * 7, sw = Math.sin(t * 14 + i) * 2;
        g.beginPath(); g.moveTo(lx, 3); g.lineTo(lx + 2 + sw, 10); g.stroke();
      }
    }
    // rostrum
    g.beginPath(); g.moveTo(8, -6); g.lineTo(17, -7); g.lineTo(9, -3); g.closePath();
    g.fillStyle = 'rgba(255,90,90,0.95)'; g.fill();
    // eye on stalk
    g.strokeStyle = 'rgba(170,50,60,0.9)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(6, -4); g.lineTo(9, -10); g.stroke();
    g.fillStyle = '#1d1b2c'; g.beginPath(); g.ellipse(9.5, -11, 3.3, 3.3 * (1 - blink * 0.9) + 0.3, 0, 0, TAU); g.fill();
    if (blink < 0.5) { g.fillStyle = '#fff'; g.beginPath(); g.arc(8.6, -12.2, 1.1, 0, TAU); g.fill(); }
  };

  A.KANI_COLORS = [
    { main: '#4fc6b0', dark: '#23766a', light: '#c9f4ea' },
    { main: '#ff7c5c', dark: '#a8402a', light: '#ffd8c8' },
    { main: '#8fb2ff', dark: '#3a5cad', light: '#dde7ff' }
  ];
  A.kaniBody = function (g, c, t, blink, full, wave) {
    g.lineCap = 'round'; g.lineJoin = 'round';
    if (full) {
      for (let side = -1; side <= 1; side += 2) {
        for (let i = 0; i < 3; i++) {
          const hx = side * (9 + i * 2), hy = 2 + i * 2;
          const sw = Math.sin(t * 14 + i * 2 + side) * 2.5;
          g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx + side * 8, hy - 3 + sw); g.lineTo(hx + side * 13, hy + 8);
          g.strokeStyle = c.dark; g.lineWidth = 4.6; g.stroke();
          g.strokeStyle = c.main; g.lineWidth = 2.6; g.stroke();
        }
      }
    }
    const lift = wave ? Math.sin(t * 10) * 4 : Math.sin(t * 2) * 1.5;
    for (let side = -1; side <= 1; side += 2) {
      const cx = side * 13, cy = -10 - lift * (side > 0 ? 1 : 0.5);
      g.beginPath(); g.moveTo(side * 7, -2); g.lineTo(cx, cy + 4);
      g.strokeStyle = c.dark; g.lineWidth = 5.2; g.stroke();
      g.strokeStyle = c.main; g.lineWidth = 3.2; g.stroke();
      g.beginPath(); g.ellipse(cx, cy, 5.5, 4.8, 0, 0, TAU);
      g.fillStyle = c.main; g.fill(); g.lineWidth = 1.8; g.strokeStyle = c.dark; g.stroke();
      g.beginPath(); g.moveTo(cx + side * 1, cy - 4); g.lineTo(cx + side * 4, cy - 8); g.stroke();
    }
    g.beginPath(); g.ellipse(0, 0, 13, 9, 0, 0, TAU);
    g.fillStyle = c.main; g.fill(); g.lineWidth = 2; g.strokeStyle = c.dark; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.45)';
    g.beginPath(); g.ellipse(-4, -4, 5, 2.2, -0.2, 0, TAU); g.fill();
    // eyes
    g.strokeStyle = c.dark; g.lineWidth = 2;
    g.beginPath(); g.moveTo(-4, -7); g.lineTo(-5, -12); g.moveTo(4, -7); g.lineTo(5, -12); g.stroke();
    cuteEye(g, -5, -13, 3.6, blink);
    cuteEye(g, 5, -13, 3.6, blink);
    g.strokeStyle = c.dark; g.lineWidth = 1.3;
    g.beginPath(); g.arc(0, 1, 2.4, 0.3, 2.8); g.stroke();
    g.fillStyle = 'rgba(255,120,140,0.4)';
    g.beginPath(); g.arc(-7, 2, 2, 0, TAU); g.arc(7, 2, 2, 0, TAU); g.fill();
  };

  // ambient fish
  A.FISH_COLORS = [
    { body: '#ffd84a', stripe: '#3a6fd8', fin: '#ffb02e', dark: '#8a6a10' },
    { body: '#7fd6ff', stripe: '#ffffff', fin: '#4aa6e8', dark: '#1f5f8c' },
    { body: '#ff9e7a', stripe: '#ffffff', fin: '#ff7a5a', dark: '#9a3a22' },
    { body: '#b9a4ff', stripe: '#ffe47a', fin: '#8f74f0', dark: '#4f3a9a' }
  ];
  A.fish = function (g, c, t) {
    g.lineJoin = 'round';
    const fl = Math.sin(t) * 3.5;
    g.beginPath(); g.moveTo(-10, 0); g.lineTo(-20, -7 + fl); g.lineTo(-18, 0); g.lineTo(-20, 7 + fl); g.closePath();
    g.fillStyle = c.fin; g.fill(); g.lineWidth = 1.5; g.strokeStyle = c.dark; g.stroke();
    g.beginPath(); g.moveTo(-4, -6); g.quadraticCurveTo(0, -12, 5, -6); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(0, 0, 13, 7.5, 0, 0, TAU);
    g.fillStyle = c.body; g.fill(); g.stroke();
    g.save(); g.beginPath(); g.ellipse(0, 0, 13, 7.5, 0, 0, TAU); g.clip();
    g.fillStyle = c.stripe; g.fillRect(-4, -8, 3.4, 16); g.globalAlpha *= 0.8; g.fillRect(-11, -8, 2.4, 16);
    g.restore();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(6.5, -1.5, 3, 0, TAU); g.fill();
    g.fillStyle = '#1d1b2c'; g.beginPath(); g.arc(7.2, -1.3, 1.8, 0, TAU); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(6.6, -2.2, 0.7, 0, TAU); g.fill();
  };

  // starfish
  A.STAR_COLORS = [['#ff9a7a', '#d0583e', '#ffd2c2'], ['#ffb84a', '#c47a14', '#ffe6b0'], ['#9ab8ff', '#4a68c4', '#dfe8ff'], ['#ff8fb8', '#c4507e', '#ffd8e8']];
  A.star = function (g, c, r, t, rot) {
    g.save(); g.rotate(rot);
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const wig = i % 2 === 0 ? Math.sin(t * 0.8 + i) * 0.06 : 0;
      const rr = i % 2 === 0 ? r : r * 0.45;
      const x = Math.cos(a + wig) * rr, y = Math.sin(a + wig) * rr;
      if (i === 0) g.moveTo(x, y); else {
        const pa = -Math.PI / 2 + (i - 0.5) * Math.PI / 5, pr = r * 0.62;
        g.quadraticCurveTo(Math.cos(pa) * pr, Math.sin(pa) * pr, x, y);
      }
    }
    const pa = -Math.PI / 2 + 9.5 * Math.PI / 5;
    g.quadraticCurveTo(Math.cos(pa) * r * 0.62, Math.sin(pa) * r * 0.62, Math.cos(-Math.PI / 2) * r, Math.sin(-Math.PI / 2) * r);
    g.closePath();
    const rg = g.createRadialGradient(-r * 0.2, -r * 0.2, 1, 0, 0, r);
    rg.addColorStop(0, c[2]); rg.addColorStop(0.5, c[0]); rg.addColorStop(1, c[1]);
    g.fillStyle = rg; g.fill(); g.lineWidth = 1.8; g.strokeStyle = c[1]; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.7)';
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + i * TAU / 5;
      for (let j = 1; j <= 3; j++) {
        g.beginPath(); g.arc(Math.cos(a) * r * j * 0.22, Math.sin(a) * r * j * 0.22, r * 0.045, 0, TAU); g.fill();
      }
    }
    g.restore();
  };

  // anemone (seen from above-ish)
  A.ANEMONE_COLORS = [['#ff8fb0', '#c94a78'], ['#7fe0b0', '#2f9a70'], ['#ffb066', '#c46a20'], ['#c7a0ff', '#7650c8'], ['#ff7f7f', '#b83a3a']];
  A.anemone = function (g, c, open, t, r) {
    const n = 14;
    g.lineCap = 'round';
    const len = r * (0.35 + 0.95 * open);
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + Math.sin(t * 1.2 + i) * 0.12;
      const sw = Math.sin(t * 1.7 + i * 0.7) * r * 0.25 * open;
      const ex = Math.cos(a) * len + Math.cos(a + 1.5) * sw, ey = Math.sin(a) * len * 0.8 + Math.sin(a + 1.5) * sw;
      g.beginPath(); g.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.25);
      g.quadraticCurveTo(Math.cos(a) * len * 0.6, Math.sin(a) * len * 0.5 - r * 0.2 * open, ex, ey);
      g.strokeStyle = c[1]; g.lineWidth = r * 0.22; g.stroke();
      g.strokeStyle = c[0]; g.lineWidth = r * 0.14; g.stroke();
      g.fillStyle = '#fff6fa';
      g.beginPath(); g.arc(ex, ey, r * 0.07, 0, TAU); g.fill();
    }
    g.beginPath(); g.ellipse(0, 0, r * 0.42, r * 0.34, 0, 0, TAU);
    g.fillStyle = c[1]; g.fill();
    g.beginPath(); g.ellipse(0, -r * 0.03, r * 0.22, r * 0.16, 0, 0, TAU);
    g.fillStyle = Q.rgba('#ffffff', 0.35); g.fill();
  };

  A.weed = function (g, len, t, ph, col) {
    g.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const a = -0.5 + i * 0.33;
      const sw = Math.sin(t * 1.1 + ph + i) * 0.35;
      const l = len * (0.75 + 0.12 * i);
      const ex = Math.sin(a + sw) * l, ey = -Math.cos(a + sw) * l;
      g.beginPath(); g.moveTo(0, 0);
      g.quadraticCurveTo(Math.sin(a) * l * 0.5 + Math.sin(t * 1.3 + i) * 4, -Math.cos(a) * l * 0.5, ex, ey);
      g.strokeStyle = col[1]; g.lineWidth = 7; g.stroke();
      g.strokeStyle = col[0]; g.lineWidth = 4.5; g.stroke();
    }
  };

  // ------------------------------------------------------------------
  // effects
  // ------------------------------------------------------------------
  A.heart = function (g, x, y, s, col) {
    g.save(); g.translate(x, y); g.scale(s, s);
    g.beginPath();
    g.moveTo(0, 3);
    g.bezierCurveTo(-8, -3, -5, -10, 0, -5);
    g.bezierCurveTo(5, -10, 8, -3, 0, 3);
    g.fillStyle = col; g.fill();
    g.fillStyle = 'rgba(255,255,255,0.6)';
    g.beginPath(); g.arc(-3, -5, 1.2, 0, TAU); g.fill();
    g.restore();
  };
  A.spark = function (g, x, y, s, rot, col) {
    g.save(); g.translate(x, y); g.rotate(rot);
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? s : s * 0.28;
      const a = i * Math.PI / 4;
      if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r); else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath(); g.fillStyle = col; g.fill();
    g.restore();
  };

  A.hand = function (g, x, y, s, press, alpha) {
    g.save(); g.translate(x, y); g.scale(s, s); g.globalAlpha *= alpha;
    // touch ring
    if (press > 0.05) {
      g.beginPath(); g.arc(0, 0, 16 + press * 6, 0, TAU);
      g.strokeStyle = 'rgba(255,255,255,' + (0.7 * press) + ')'; g.lineWidth = 4; g.stroke();
    }
    g.translate(4, 6 + press * 3); g.rotate(-0.35);
    g.lineJoin = 'round';
    g.beginPath();
    // index finger
    g.moveTo(-6, 20); g.lineTo(-6, -2); g.arc(0, -2, 6, Math.PI, 0); g.lineTo(6, 18);
    // other knuckles
    g.arc(12, 20, 6, Math.PI, 0); g.arc(23, 23, 5.5, Math.PI, 0); g.arc(32, 27, 5, Math.PI * 1.1, 0.1);
    g.lineTo(36, 44); g.quadraticCurveTo(30, 60, 12, 60); g.quadraticCurveTo(-4, 58, -10, 44);
    // thumb
    g.lineTo(-20, 32); g.quadraticCurveTo(-24, 24, -16, 23); g.lineTo(-6, 30);
    g.closePath();
    g.fillStyle = 'rgba(255,255,255,0.96)'; g.fill();
    g.lineWidth = 3; g.strokeStyle = 'rgba(70,80,110,0.55)'; g.stroke();
    g.restore();
  };
})(window.Q6);
