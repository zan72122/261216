'use strict';
(function (Q) {
  const TAU = Q.TAU, R = Q.rand;
  const A = Q.art, S = Q.sand, SC = Q.scenery, W = Q.world;
  const canvas = document.getElementById('c');
  const g = canvas.getContext('2d');
  let caustPat = [];
  const CYCLE = 300; // seconds for a full day

  // ---------------- layout ----------------
  function layout() {
    const L = Q.L;
    L.W = window.innerWidth; L.H = window.innerHeight;
    L.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const u = L.u = Math.min(L.W / 1194, L.H / 834);
    L.U = 42 * u;
    L.trayH = Math.max(112, 150 * u);
    L.shoreY = L.H - L.trayH;
    L.ptop = 100 * u;
    L.pbot = L.shoreY - 26 * u;
    L.pcx = L.W / 2; L.pcy = (L.ptop + L.pbot) / 2; L.pry = (L.pbot - L.ptop) / 2;
    L.prx = L.W / 2 - 78 * u;
    L.gapX0 = L.W * 0.37; L.gapX1 = L.W * 0.63;
    canvas.width = Math.round(L.W * L.dpr); canvas.height = Math.round(L.H * L.dpr);
  }

  function build() {
    S.resize();
    SC.build();
    caustPat = S.caust.map(function (c) { return g.createPattern(c, 'repeat'); });
  }

  let prevL = null;
  function onResize() {
    const old = prevL;
    layout();
    const L = Q.L;
    if (old && (old.W !== L.W || old.H !== L.H)) {
      const sx = L.W / old.W, sy = L.H / old.H;
      const fix = function (o) { o.x *= sx; o.y *= sy; };
      W.shells.forEach(fix); W.crabs.forEach(function (c) { fix(c); c.tx *= sx; c.ty *= sy; });
      W.creatures.forEach(fix); W.fish.forEach(fix); W.stars.forEach(fix);
      W.parts.length = 0; W.surges.length = 0;
      build(); W.layoutTray();
    }
    prevL = { W: L.W, H: L.H };
  }

  // ---------------- drawing helpers ----------------
  function shoreAt(x, t) {
    const L = Q.L, u = L.u;
    return L.shoreY + 4 * u * Math.sin(x * 0.011 + t * 0.7) + 6 * u * Math.sin(t * 0.85) + 2.5 * u * Math.sin(t * 2.3 + 1) + lapBig(t);
  }
  // now and then a bigger lap runs up the beach and leaves a wet margin that dries
  function lapBig(t) { const s = Math.max(0, Math.sin(t * 0.23)); return 16 * Q.L.u * s * s * s * s * Math.max(0, Math.sin(t * 0.85 + 0.6)); }
  function waterPath(t) {
    const L = Q.L;
    g.beginPath(); g.moveTo(-10, -10); g.lineTo(L.W + 10, -10);
    for (let x = L.W + 10; x >= -10; x -= 24) g.lineTo(x, shoreAt(x, t));
    g.closePath();
  }

  function crabState(c, floorY) {
    return { o: c.o, phase: c.phase, walk: c.walk, floorY: floorY, clawLift: c.clawLift, clawFwd: c.clawFwd, clawOpen: c.clawOpen, look: c.look, blink: c.blink, lean: c.lean, t: c.t || 0, ant: c.ant, eyeUp: c.eyeUp };
  }

  function drawCrab(c) {
    const L = Q.L, u = L.u, sh = c.shell;
    if (!sh) return;
    const sc = W.shellScale(sh.size), kc = c.s * L.U / 40 * W.CRAB_K;
    const T = A.SHELL_TYPES[sh.type], col = A.CRAB_COLORS[c.ci];
    const z = c.z || 0;
    const app = c.appear === undefined ? 1 : c.appear;
    const rot = (sh.rot || 0) + Math.sin(c.phase) * 0.04 * c.walk + sh.wob;
    g.save();
    g.translate(c.x, c.y - z - c.bob);
    if (app < 1) { g.globalAlpha *= app; g.scale(0.6 + 0.4 * app, 0.6 + 0.4 * app); }
    g.rotate(rot * c.dir);
    const apx = c.dir * T.ap.x * sc, apy = T.ap.y * sc;
    const floorY = z > 2 ? 26 : (-apy + c.bob) / kc;
    const st = crabState(c, floorY);
    g.save(); g.translate(apx, apy); g.scale(c.dir * kc, kc); A.crabBack(g, col, st); g.restore();
    A.drawShellAt(g, sh, sc, c.dir);
    g.save(); g.translate(apx, apy); g.scale(c.dir * kc, kc); A.crabFront(g, col, st); g.restore();
    g.restore();
  }

  function drawHop(c) {
    const L = Q.L, u = L.u, h = c.hop;
    const k = Math.min(1, h.t / h.dur);
    const kc = c.s * L.U / 40 * W.CRAB_K, col = A.CRAB_COLORS[c.ci];
    const x = Q.lerp(h.fx, h.tx, k), y = Q.lerp(h.fy, h.ty, k) - Math.sin(k * Math.PI) * 55 * u;
    g.save(); g.translate(x, y); g.rotate(Math.sin(k * Math.PI * 2) * 0.35 * h.dirNaked);
    g.scale(h.dirNaked * kc, kc);
    A.crabNaked(g, col, { o: 1, phase: W.t * 14, walk: 0.7, floorY: 20, clawLift: 6, clawFwd: 0, clawOpen: 0.8, look: 0, blink: 0, lean: 0, t: W.t, ant: c.ant, eyeUp: 0.5 });
    g.restore();
  }

  function creatureScale(cr) { return Q.L.U / 40 * 0.95; }

  function drawPeek(cr, sh, sc) {
    // in shell-local transform (origin at floor contact, not mirrored)
    const T = A.SHELL_TYPES[sh.type];
    const k = creatureScale(cr) * Math.min(1.15, 0.75 + sh.size * 0.3);
    const apx = sh.dir * T.ap.x * sc, apy = T.ap.y * sc;
    g.save(); g.translate(apx, apy); g.scale(sh.dir * k, k);
    // clip: aperture ellipse + the open water in front of it
    const rx = T.ap.rx * sc / k, ry = T.ap.ry * sc / k;
    g.beginPath(); g.rect(1, -200, 400, 400);
    g.ellipse(0, 0, rx * 0.98, ry * 0.98, T.ap.rot, 0, TAU);
    g.clip();
    const p = cr.p;
    const t = cr.t;
    if (cr.kind === 'goby') {
      g.translate(-22 + p * 22, 3 + (1 - p) * 2); A.gobyBody(g, A.GOBY_COLORS[cr.ci], t, cr.blink, false);
    } else if (cr.kind === 'octo') {
      g.translate(-16 + p * 18, 4 + (1 - p) * 4); A.octoBody(g, cr.hue, t, cr.blink, false, p);
    } else if (cr.kind === 'shrimp') {
      g.translate(-18 + p * 16, 4); g.rotate(-0.15); A.shrimpBody(g, t, cr.blink, false);
    } else if (cr.kind === 'kani') {
      g.translate(-12 + p * 16, 2 + (1 - p) * 6); A.kaniBody(g, A.KANI_COLORS[cr.ci], t, cr.blink, false, cr.trick > 0);
    }
    g.restore();
  }

  function drawCreatureFull(cr) {
    const L = Q.L, u = L.u;
    const k = creatureScale(cr);
    const a = 1 - (cr.fade || 0);
    g.save();
    g.globalAlpha *= a * (0.3 + 0.7 * cr.appear);
    g.translate(cr.x, cr.y - (cr.z || 0));
    if (cr.kind === 'goby') { g.translate(0, -10 * u); g.scale(cr.dir * k, k); A.gobyBody(g, A.GOBY_COLORS[cr.ci], cr.t, cr.blink, true); }
    else if (cr.kind === 'shrimp') { g.translate(0, -10 * u); g.scale(cr.dir * k, k); g.rotate(Math.sin(cr.t * 5) * 0.08); A.shrimpBody(g, cr.t, cr.blink, true); }
    else if (cr.kind === 'octo') { g.translate(0, -20 * k); g.scale(cr.dir * k, k * (1 + Math.sin(cr.t * 6) * 0.05)); A.octoBody(g, cr.hue, cr.t, cr.blink, true, 1); }
    else if (cr.kind === 'kani') { g.translate(0, -14 * k); g.scale(k, k); A.kaniBody(g, A.KANI_COLORS[cr.ci], cr.t * 1.5, cr.blink, true, false); }
    g.restore();
  }

  function drawFloorShell(sh) {
    const L = Q.L, u = L.u;
    const sc = W.shellScale(sh.size) * (0.55 + 0.45 * Q.easeOutBack(Math.min(1, sh.appear)));
    const occ = sh.occ && sh.occ.kind ? sh.occ : null; // creature resident (crabs have no .kind)
    g.save();
    g.translate(sh.x, sh.y - (sh.z || 0));
    if (sh.state === 'bury') {
      const r = W.shellR(sh.size);
      g.beginPath(); g.rect(-r * 3, -r * 4, r * 6, r * 4 + 2 * u); g.clip();
      g.translate(0, sh.bury * r * 2.4);
    }
    if (sh.glow > 0) {
      const r = W.shellR(sh.size) * 1.8;
      const gr = g.createRadialGradient(0, -r * 0.4, 1, 0, -r * 0.4, r);
      gr.addColorStop(0, 'rgba(255,255,220,' + (0.5 * Math.min(1, sh.glow)) + ')'); gr.addColorStop(1, 'rgba(255,255,220,0)');
      g.fillStyle = gr; g.fillRect(-r, -r * 1.4, r * 2, r * 2);
    }
    const tilt = occ ? 0 : -0.1;
    g.rotate((sh.rot + sh.wob + tilt) * sh.dir);
    A.drawShellAt(g, sh, sc, sh.dir);
    if (occ && occ.state === 'home') drawPeek(occ, sh, sc);
    g.restore();
  }

  function drawFloor() {
    const L = Q.L, u = L.u;
    const items = [];
    W.shells.forEach(function (sh) {
      if (sh.state === 'floor' || sh.state === 'bury') items.push({ y: sh.y, k: 0, o: sh });
    });
    W.crabs.forEach(function (c) {
      if (c.state === 'hop') items.push({ y: c.y + 40 * u, k: 2, o: c });
      else if (c.state !== 'held' && c.state !== 'drop' && c.shell) items.push({ y: c.y, k: 1, o: c });
    });
    W.creatures.forEach(function (cr) {
      if (cr.state !== 'home') items.push({ y: cr.y + 2 * u, k: 3, o: cr });
    });
    items.sort(function (a, b) { return a.y - b.y; });
    // shadows
    items.forEach(function (it) {
      const o = it.o;
      if (it.k === 0) { const r = W.shellR(o.size); A.shadow(g, o.x + r * 0.15, o.y, r * 1.25 * (o.appear || 1), r * 0.42, o.state === 'bury' ? 1 - o.bury : 1); }
      else if (it.k === 1) { const r = W.shellR(o.shell.size); A.shadow(g, o.x + r * 0.15, o.y, r * 1.35, r * 0.45, 1); }
      else if (it.k === 3) { A.shadow(g, o.x, o.y, 18 * u, 6 * u, (o.z > 2 ? 0.45 : 0.8) * (1 - (o.fade || 0))); }
    });
    items.forEach(function (it) {
      if (it.k === 0) drawFloorShell(it.o);
      else if (it.k === 1) drawCrab(it.o);
      else if (it.k === 2) drawHop(it.o);
      else drawCreatureFull(it.o);
    });
  }

  function drawStars() {
    W.stars.forEach(function (s) {
      g.save(); g.translate(s.x, s.y); g.globalAlpha *= s.appear;
      g.scale(1, 0.8);
      A.star(g, s.c, s.r, s.t, s.rot);
      g.restore();
    });
  }

  function drawFish() {
    const u = Q.L.u;
    W.fish.forEach(function (f) {
      A.shadow(g, f.x + 6 * u, f.y + 34 * u, 17 * u * f.s, 5.5 * u * f.s, 0.5);
    });
    W.fish.forEach(function (f) {
      g.save(); g.translate(f.x, f.y); g.scale(f.dir * f.s * u * 1.4, f.s * u * 1.4);
      g.rotate(Q.clamp(f.vy / 200, -0.4, 0.4) * f.dir);
      A.fish(g, f.c, f.t);
      g.restore();
    });
  }

  function drawWater(t, light) {
    const L = Q.L, u = L.u;
    g.save();
    waterPath(t); g.clip();
    const gr = g.createLinearGradient(0, 0, 0, L.shoreY);
    gr.addColorStop(0, 'rgba(14,86,124,0.7)');
    gr.addColorStop(L.ptop / L.shoreY, 'rgba(26,124,158,0.42)');
    gr.addColorStop(0.5, 'rgba(56,168,190,0.22)');
    gr.addColorStop(1, 'rgba(110,212,212,0.08)');
    g.fillStyle = gr; g.fillRect(0, 0, L.W, L.shoreY + 20 * u);
    // caustics
    g.globalCompositeOperation = 'lighter';
    const ca = 0.17 * light;
    for (let i = 0; i < 2; i++) {
      const p = caustPat[i];
      if (!p) continue;
      const k = (i ? 0.95 : 0.8) * u * (1 + 0.04 * Math.sin(t * 0.3 + i));
      const ox = (i ? -7 : 9) * u * t, oy = (i ? 6 : 4) * u * t;
      g.save();
      g.globalAlpha = ca * (i ? 0.85 : 1);
      g.translate(ox % (384 * k), oy % (384 * k)); g.scale(k, k);
      g.fillStyle = p;
      g.fillRect(-384, -384, L.W / k + 768, (L.shoreY + 40 * u) / k + 768);
      g.restore();
    }
    g.globalCompositeOperation = 'source-over';
    // glints
    g.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 22; i++) {
      const gx = (Q.noise1(i * 3.1 + t * 0.05, 1) * 1.2 - 0.1) * L.W;
      const gy = L.ptop + Q.noise1(i * 7.3 + t * 0.04, 2) * (L.shoreY - L.ptop);
      const tw = Math.max(0, Math.sin(t * 2.2 + i * 1.7));
      if (tw < 0.6) continue;
      g.globalAlpha = (tw - 0.6) * 1.6 * light;
      g.beginPath(); g.ellipse(gx, gy, 5 * u, 1.4 * u, 0, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
    g.restore();
    // shore foam
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath();
    for (let x = -10; x <= L.W + 10; x += 20) { const y = shoreAt(x, t); if (x === -10) g.moveTo(x, y); else g.lineTo(x, y); }
    g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 3 * u; g.stroke();
    g.beginPath();
    for (let x = -10; x <= L.W + 10; x += 20) { const y = shoreAt(x, t - 0.5) - 7 * u; if (x === -10) g.moveTo(x, y); else g.lineTo(x, y); }
    g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 2 * u; g.stroke();
    // the lapping water wets the beach
    S.wetBand(L.shoreY + 8 * u + 6 * u * Math.sin(t * 0.85) + lapBig(t), 0.06);
  }

  function drawSea(t) {
    const L = Q.L, u = L.u;
    const gr = g.createLinearGradient(0, 0, 0, L.ptop + 30 * u);
    gr.addColorStop(0, 'rgba(18,78,120,0.92)'); gr.addColorStop(0.7, 'rgba(22,96,136,0.55)'); gr.addColorStop(1, 'rgba(22,96,136,0)');
    g.fillStyle = gr; g.fillRect(0, 0, L.W, L.ptop + 30 * u);
    g.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const y = ((t * 22 * u + i * 24 * u) % (L.ptop + 10 * u)) - 8 * u;
      const a = Q.sstep(0, L.ptop * 0.9, y) * 0.5;
      g.strokeStyle = 'rgba(255,255,255,' + a + ')'; g.lineWidth = 2.5 * u;
      g.beginPath();
      for (let x = L.gapX0 - 80 * u; x <= L.gapX1 + 80 * u; x += 16) {
        const yy = y + Math.sin(x * 0.03 + t * 1.5 + i) * 3 * u;
        if (x === L.gapX0 - 80 * u) g.moveTo(x, yy); else g.lineTo(x, yy);
      }
      g.stroke();
    }
    // the big wave is coming: a tall crest rises at the gap
    const pre = W.bigAt - W.t;
    if (pre < 2.6 && pre > 0) {
      const k = 1 - pre / 2.6;
      const y = Q.lerp(-30 * u, L.ptop - 40 * u, Q.easeInOut(k));
      g.fillStyle = 'rgba(14,70,110,' + (0.5 * k) + ')';
      g.fillRect(0, 0, L.W, y);
      g.beginPath();
      for (let x = -10; x <= L.W + 10; x += 14) {
        const yy = y + Math.sin(x * 0.02 + W.t * 4) * 6 * u;
        if (x === -10) g.moveTo(x, yy); else g.lineTo(x, yy);
      }
      g.strokeStyle = 'rgba(255,255,255,' + (0.4 + 0.5 * k) + ')'; g.lineWidth = (5 + 8 * k) * u; g.stroke();
    }
  }

  function drawSurge(s, glow) {
    const L = Q.L, u = L.u;
    const e = W.surgeEnergy(s);
    const fk = s.phase === 'fade' ? Math.max(0, 1 - s.ft / 1.6) : 1;
    const al = (0.35 + 0.65 * e) * fk;
    if (al <= 0.01) return;
    const r = s.r;
    const inner = Math.max(1, r - (s.big ? 260 : 150) * u);
    g.save();
    if (!s.big) { waterPath(W.t); g.clip(); }
    if (!glow) {
      g.beginPath(); g.arc(s.sx, s.sy, r + 6 * u, s.a0, s.a1); g.arc(s.sx, s.sy, inner, s.a1, s.a0, true); g.closePath();
      const rg = g.createRadialGradient(s.sx, s.sy, inner, s.sx, s.sy, r + 6 * u);
      rg.addColorStop(0, 'rgba(220,250,255,0)');
      rg.addColorStop(0.6, 'rgba(220,250,255,' + ((s.big ? 0.4 : 0.16) * al) + ')');
      rg.addColorStop(1, 'rgba(255,255,255,' + ((s.big ? 0.7 : 0.3) * al) + ')');
      g.fillStyle = rg; g.fill();
    }
    const arc = (s.a1 - s.a0) * r;
    const n = Math.min(320, Math.ceil(arc / (7 * u)));
    // continuous foam band under the bubbly edge
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const f = i / n, a = s.a0 + (s.a1 - s.a0) * f;
      const wob = (Q.noise1(i * 0.15 + W.t * 1.5, 4) - 0.5) * 12 * u + Math.sin(i * 0.9 + W.t * 3) * 2 * u;
      const x = s.sx + Math.cos(a) * (r + wob - 4 * u), y = s.sy + Math.sin(a) * (r + wob - 4 * u);
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.strokeStyle = glow ? 'rgba(120,240,255,' + (0.5 * al) + ')' : 'rgba(255,255,255,' + ((s.big ? 0.75 : 0.45) * al) + ')';
    g.lineWidth = (s.big ? 16 : 7) * u * (0.5 + 0.5 * e);
    if (!s.big) { g.save(); g.globalAlpha = 1; }
    g.stroke();
    if (!s.big) g.restore();
    const rows = s.big ? [0, -12, -28, -50, -85, -130] : [0, -14, -30];
    g.fillStyle = glow ? 'rgba(120,240,255,1)' : '#ffffff';
    for (let ri = 0; ri < rows.length; ri++) {
      for (let i = 0; i <= n; i++) {
        const f = i / n;
        const a = s.a0 + (s.a1 - s.a0) * f;
        const edge = s.big ? 1 : Q.sstep(0, 0.2, Math.min(f, 1 - f));
        const h = Q.noise1(i * 0.7 + ri * 13 + s.seed, 3);
        const wob = (Q.noise1(i * 0.15 + W.t * 1.5 + ri, 4) - 0.5) * 12 * u + Math.sin(i * 0.9 + W.t * 3) * 2 * u;
        const rr = r + rows[ri] * u * (0.6 + e * 0.6) + wob;
        const x = s.sx + Math.cos(a) * rr, y = s.sy + Math.sin(a) * rr;
        const rad = (ri === 0 ? (3.2 + h * 5) : (1.6 + h * 3.4)) * u * (0.6 + 0.6 * e) * (s.big ? 1.4 : 1);
        g.globalAlpha = al * edge * (ri === 0 ? 0.85 : 0.5 - ri * 0.1) * (glow ? 0.6 : 1);
        if (ri > 0 && h < 0.35) continue;
        g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
      }
    }
    g.globalAlpha = 1;
    g.restore();
  }

  function drawTray(t) {
    const L = Q.L, u = L.u;
    W.tray.forEach(function (sl, i) {
      if (!sl.sh) return;
      const sh = sl.sh;
      const pop = Q.easeOutBack(sl.pop);
      const sc = W.shellScale(sh.size) * (0.3 + 0.7 * pop);
      const r = W.shellR(sh.size);
      // invite: soft glow ring under shells until the first one goes into the water
      if (W.userPlaced === 0 || (W.t - W.lastInput > 40)) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.5 - i * 0.7);
        const gr = g.createRadialGradient(sl.x, sl.y - r * 0.4, 1, sl.x, sl.y - r * 0.4, r * 1.9);
        gr.addColorStop(0, 'rgba(255,255,230,' + (0.35 * pulse) + ')'); gr.addColorStop(1, 'rgba(255,255,230,0)');
        g.fillStyle = gr; g.fillRect(sl.x - r * 2, sl.y - r * 2.4, r * 4, r * 4);
      }
      A.shadow(g, sl.x + r * 0.15, sl.y, r * 1.25 * pop, r * 0.4 * pop, 0.9);
      const wig = Math.sin(sl.wig * 18) * sl.wig * 0.4;
      g.save(); g.translate(sl.x, sl.y); g.rotate(wig);
      A.drawShellAt(g, sh, sc, sh.dir);
      g.restore();
    });
  }

  function drawHeldAndFlying() {
    const L = Q.L, u = L.u;
    W.shells.forEach(function (sh) {
      if (sh.state !== 'held' && sh.state !== 'fly' && sh.state !== 'drop') return;
      const r = W.shellR(sh.size);
      const lift = Q.clamp(sh.z / (120 * u), 0, 1);
      A.shadow(g, sh.x + r * 0.15 + sh.z * 0.15, sh.y, r * 1.25 * (1 - lift * 0.3), r * 0.42 * (1 - lift * 0.3), 0.7 - lift * 0.4);
      const sc = W.shellScale(sh.size) * (1 + lift * 0.18 + (sh.state === 'held' ? 0.08 : 0));
      g.save(); g.translate(sh.x, sh.y - sh.z); g.rotate(sh.rot + sh.wob);
      A.drawShellAt(g, sh, sc, sh.dir);
      g.restore();
    });
    W.crabs.forEach(function (c) {
      if (c.state !== 'held' && c.state !== 'drop') return;
      const r = W.shellR(c.shell.size);
      A.shadow(g, c.x + r * 0.15 + c.z * 0.15, c.y, r * 1.2, r * 0.4, 0.5);
      drawCrab(c);
    });
  }

  function drawParts(layerTop) {
    const u = Q.L.u;
    for (let i = 0; i < W.parts.length; i++) {
      const p = W.parts[i];
      const k = p.life / p.max;
      switch (p.type) {
        case 'bubble':
          g.globalAlpha = (1 - k) * 0.85;
          g.strokeStyle = '#ffffff'; g.lineWidth = 1.3 * u;
          g.beginPath(); g.arc(p.x, p.y, p.s, 0, TAU); g.stroke();
          g.fillStyle = 'rgba(255,255,255,0.6)';
          g.beginPath(); g.arc(p.x - p.s * 0.35, p.y - p.s * 0.35, p.s * 0.28, 0, TAU); g.fill();
          break;
        case 'spark':
          g.globalAlpha = 1 - k;
          A.spark(g, p.x, p.y, p.s * (1 - k * 0.4), p.rot, p.col);
          break;
        case 'heart':
          g.globalAlpha = 1 - k * k;
          A.heart(g, p.x, p.y, p.s * (0.6 + 0.4 * Math.min(1, k * 4)), p.col);
          break;
        case 'ring': {
          const rr = Q.lerp(p.s, p.s1, Q.easeOutCubic(k));
          g.globalAlpha = p.a * (1 - k);
          g.strokeStyle = '#ffffff'; g.lineWidth = 2.4 * u * (1 - k * 0.6);
          g.beginPath(); g.ellipse(p.x, p.y, rr, rr * 0.45, 0, 0, TAU); g.stroke();
          break;
        }
        case 'drop':
          g.globalAlpha = 0.9 * (1 - k * 0.5);
          g.fillStyle = '#eaf9ff';
          g.beginPath(); g.arc(p.x, p.y, p.s, 0, TAU); g.fill();
          break;
        case 'grain':
          g.globalAlpha = 1 - k * 0.5;
          g.fillStyle = p.col;
          g.beginPath(); g.arc(p.x, p.y, p.s, 0, TAU); g.fill();
          break;
      }
    }
    g.globalAlpha = 1;
  }

  // ---------------- hint hand ----------------
  function updateHint(dt) {
    const h = W.hint;
    const idle = W.t - W.lastInput;
    const want = (W.userPlaced === 0 && idle > 4) || idle > 45;
    if (!h.active) {
      if (want && W.t >= h.next) { h.active = true; h.t = 0; h.slot = W.tray[2].sh ? 2 : W.tray.findIndex(function (s) { return s.sh; }); if (h.slot < 0) h.active = false; }
    } else {
      h.t += dt;
      if (h.t > 3.2 || !want) { h.active = false; h.next = W.t + (W.userPlaced === 0 ? 5 : 30); }
    }
  }
  function drawHint() {
    const h = W.hint, L = Q.L, u = L.u;
    if (!h.active) return;
    const sl = W.tray[h.slot];
    if (!sl || !sl.sh) return;
    const t = h.t;
    const x0 = sl.x, y0 = sl.y - 20 * u;
    const x1 = L.pcx + (sl.x - L.pcx) * 0.3, y1 = L.pcy + 30 * u;
    let x = x0, y = y0, press = 0, alpha = 1, carry = 0;
    if (t < 0.5) { alpha = t / 0.5; press = Q.sstep(0.25, 0.5, t); }
    else if (t < 2.1) {
      const k = Q.easeInOut((t - 0.5) / 1.6);
      x = Q.lerp(x0, x1, k); y = Q.lerp(y0, y1, k) - Math.sin(k * Math.PI) * 60 * u; press = 1; carry = 1;
    } else if (t < 2.6) { x = x1; y = y1; press = 1 - (t - 2.1) / 0.5; carry = 1 - (t - 2.1) / 0.5; }
    else { x = x1; y = y1; alpha = 1 - (t - 2.6) / 0.6; }
    if (carry > 0.02) {
      g.save(); g.translate(x, y - 6 * u); g.globalAlpha = 0.5 * carry;
      A.drawShellAt(g, sl.sh, W.shellScale(sl.sh.size), sl.sh.dir);
      g.restore();
      if (t > 0.5 && t < 2.1) {
        g.fillStyle = 'rgba(255,255,255,0.5)';
        for (let i = 1; i < 6; i++) {
          const k2 = Q.easeInOut(Math.max(0, (t - 0.5) / 1.6 - i * 0.05));
          g.beginPath(); g.arc(Q.lerp(x0, x1, k2), Q.lerp(y0, y1, k2) - Math.sin(k2 * Math.PI) * 60 * u, (5 - i * 0.6) * u, 0, TAU); g.fill();
        }
      }
    }
    A.hand(g, x, y, u * 1.25, press, Math.max(0, alpha) * 0.92);
  }

  // ---------------- day / evening / night ----------------
  function lightState(t) {
    const p = (t % CYCLE) / CYCLE;
    // returns {eve, night}
    let eve = 0, night = 0;
    if (p > 0.55 && p < 0.66) eve = Q.sstep(0.55, 0.62, p) * (1 - Q.sstep(0.63, 0.66, p));
    if (p >= 0.62 && p < 0.9) night = Q.sstep(0.62, 0.7, p) * (1 - Q.sstep(0.84, 0.9, p));
    let dawn = 0;
    if (p > 0.86 && p < 0.96) dawn = Q.sstep(0.86, 0.9, p) * (1 - Q.sstep(0.92, 0.96, p));
    return { eve: eve, night: night, dawn: dawn };
  }
  function drawLight(ls, t) {
    const L = Q.L, u = L.u;
    if (ls.eve > 0.001 || ls.dawn > 0.001) {
      g.globalCompositeOperation = 'multiply';
      const k = Math.max(ls.eve, ls.dawn * 0.7);
      g.fillStyle = ls.eve >= ls.dawn ? 'rgba(255,196,150,' + (0.6 * k) + ')' : 'rgba(255,200,220,' + (0.6 * k) + ')';
      g.fillRect(0, 0, L.W, L.H);
      g.globalCompositeOperation = 'source-over';
      const gr = g.createLinearGradient(0, 0, 0, L.H);
      gr.addColorStop(0, 'rgba(255,150,90,' + (0.22 * k) + ')'); gr.addColorStop(1, 'rgba(255,150,90,0)');
      g.fillStyle = gr; g.fillRect(0, 0, L.W, L.H);
    }
    if (ls.night > 0.001) {
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = 'rgba(130,150,220,' + (0.68 * ls.night) + ')';
      g.fillRect(0, 0, L.W, L.H);
      g.globalCompositeOperation = 'source-over';
      // moon reflection on the water
      const mx = L.W * 0.7, my = L.ptop + 60 * u;
      const mg = g.createRadialGradient(mx, my + 20 * u, 2, mx, my + 20 * u, 90 * u);
      mg.addColorStop(0, 'rgba(255,255,230,' + (0.22 * ls.night) + ')'); mg.addColorStop(1, 'rgba(255,255,230,0)');
      g.fillStyle = mg; g.fillRect(mx - 90 * u, my - 70 * u, 180 * u, 180 * u);
      // a few soft twinkles instead of hard stripes
      for (let i = 0; i < 7; i++) {
        const tw = Math.max(0, Math.sin(t * (1.1 + i * 0.17) + i * 2.3));
        if (tw < 0.05) continue;
        const px = mx + Math.sin(i * 7.1) * 46 * u + Math.sin(t * 0.4 + i) * 6 * u;
        const py = my + 18 * u + Math.cos(i * 4.3) * 40 * u;
        const rr = (3 + tw * 4) * u;
        const sg = g.createRadialGradient(px, py, 0, px, py, rr);
        sg.addColorStop(0, 'rgba(255,255,235,' + (0.35 * tw * ls.night) + ')'); sg.addColorStop(1, 'rgba(255,255,235,0)');
        g.fillStyle = sg; g.fillRect(px - rr, py - rr, rr * 2, rr * 2);
      }
      // glowing plankton in the waves
      g.globalCompositeOperation = 'lighter';
      W.surges.forEach(function (s) { drawSurge(s, true); });
      g.globalCompositeOperation = 'source-over';
    }
  }

  // ---------------- render ----------------
  function render() {
    const L = Q.L, u = L.u, t = W.t;
    const ls = lightState(t);
    const light = 1 - ls.night * 0.6;
    g.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.drawImage(S.cv, 0, 0, L.W, L.H);
    g.globalAlpha = 0.5; g.drawImage(S.wet, 0, S.wetY0, L.W, L.H - S.wetY0); g.globalAlpha = 1;
    drawStars();
    drawFloor();
    drawFish();
    g.globalAlpha = 0.8;
    g.drawImage(S.turb, 0, 0, L.W, L.H);
    g.globalAlpha = 1;
    drawWater(t, light);
    drawSea(t);
    W.surges.forEach(function (s) { if (!s.big) drawSurge(s, false); });
    g.drawImage(SC.canvas, 0, 0, L.W, L.H);
    SC.drawLive(g, t, W.lively);
    W.surges.forEach(function (s) { if (s.big) drawSurge(s, false); });
    drawTray(t);
    drawParts();
    drawHeldAndFlying();
    drawHint();
    drawLight(ls, t);
  }

  // ---------------- input ----------------
  const drags = new Map();
  function pos(e) { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

  function hitTest(x, y) {
    const L = Q.L, u = L.u;
    if (y > L.shoreY - 50 * u) {
      let best = null, bd = 1e9;
      W.tray.forEach(function (sl) {
        if (!sl.sh) return;
        const d = Math.abs(x - sl.x);
        const lim = y > L.shoreY - 6 * u ? W.slotW * 0.5 : W.slotW * 0.32;
        if (d < lim && d < bd) { bd = d; best = sl; }
      });
      if (best) return { kind: 'tray', slot: best };
    }
    let best = null, bd = 1e9;
    W.crabs.forEach(function (c) {
      if (!c.shell || c.state === 'hop' || c.state === 'held' || c.state === 'drop') return;
      const r = W.shellR(c.shell.size);
      const d = Q.dist(x, y, c.x + c.dir * r * 0.3, c.y - r * 0.8);
      if (d < Math.max(56 * u, r * 1.5) && d < bd) { bd = d; best = { kind: 'crab', o: c }; }
    });
    W.shells.forEach(function (sh) {
      if (sh.state !== 'floor') return;
      if (sh.claim && sh.claim.state === 'hop') return; // a crab is jumping in right now
      const r = W.shellR(sh.size);
      const d = Q.dist(x, y, sh.x, sh.y - r * 0.8);
      if (d < Math.max(52 * u, r * 1.4) && d < bd) { bd = d; best = { kind: sh.occ ? 'home' : 'shell', o: sh }; }
    });
    if (best) return best;
    if (y < L.ptop + 8 * u && x > L.gapX0 - 30 * u && x < L.gapX1 + 30 * u) return { kind: 'sea' };
    let an = null;
    SC.anems.forEach(function (a) { if (Q.dist(x, y, a.x, a.y) < 46 * u) an = a; });
    if (an) return { kind: 'anemone', o: an };
    if (Q.poolF(x, y, -20 * u) <= 1 || y > L.shoreY - 30 * u) return { kind: 'sand' };
    return { kind: 'rock' };
  }

  function onDown(e) {
    e.preventDefault();
    Q.audio.unlock();
    const L = Q.L, u = L.u;
    const p = pos(e);
    W.lastInput = W.t;
    W.hint.active = false; W.hint.next = W.t + 6;
    const hit = hitTest(p[0], p[1]);
    const d = { x: p[0], y: p[1], sx: p[0], sy: p[1], lx: p[0], ly: p[1], hit: hit, moved: false, held: false, acc: 0 };
    if (hit.kind === 'tray') {
      const sl = hit.slot, sh = sl.sh;
      sl.sh = null; sl.held = true; sl.refill = 1.1;
      W.addShell(sh);
      sh.state = 'held'; sh.x = p[0]; sh.y = p[1] + 14 * u; sh.z = 40 * u; sh.wob = 0.2;
      d.sh = sh; d.slot = sl; d.held = true;
      Q.audio.pop();
    }
    drags.set(e.pointerId, d);
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  }

  function onMove(e) {
    const d = drags.get(e.pointerId);
    if (!d) return;
    e.preventDefault();
    const L = Q.L, u = L.u;
    const p = pos(e);
    d.x = p[0]; d.y = p[1];
    W.lastInput = W.t;
    const moved = Q.dist(d.x, d.y, d.sx, d.sy);
    if (!d.moved && moved > 14 * u) {
      d.moved = true;
      if (d.hit.kind === 'crab') {
        const c = d.hit.o;
        if (c.state !== 'hop') {
          if (c.target) { if (c.target.claim === c) c.target.claim = null; c.target = null; }
          c.state = 'held'; c.z = 40 * u; d.held = true; d.crab = c;
          W.bubbles(c.x, c.y - 30 * u, 4, 10 * u);
          Q.audio.squeak();
        }
      } else if (d.hit.kind === 'shell') {
        const sh = d.hit.o;
        if (sh.state === 'floor' && !sh.occ) {
          sh.state = 'held'; sh.z = 40 * u; d.held = true; d.sh = sh;
          Q.audio.pop();
        }
      }
    }
    if (d.held) {
      if (d.sh) { d.sh.x = d.x; d.sh.y = d.y + 14 * u; }
      if (d.crab) { d.crab.x = d.x; d.crab.y = d.y + 14 * u; }
    } else if (d.moved && (d.hit.kind === 'sand' || d.hit.kind === 'home')) {
      // drawing in the sand
      const inWater = Q.poolF(d.x, d.y, -10 * u) <= 1 || d.y > L.shoreY - 20 * u;
      const seg = Q.dist(d.lx, d.ly, d.x, d.y);
      if (inWater && seg > 3 * u) {
        S.groove(d.lx, d.ly, d.x, d.y, 9 * u);
        d.acc += seg;
        if (d.acc > 26 * u) {
          d.acc = 0;
          if (d.y < L.shoreY) { S.puff(d.x, d.y, 18 * u, 0.3, (d.x - d.lx) * 2, (d.y - d.ly) * 2); if (Math.random() < 0.5) W.bubbles(d.x, d.y, 1, 6 * u); }
          else for (let i = 0; i < 2; i++) W.part('grain', d.x, d.y, { vx: R(-40, 40) * u, vy: R(-90, -30) * u, max: 0.4, s: R(1.5, 3) * u, g: 400 * u, y0: d.y + 3 * u, col: '#e3cfa0' });
          W.scareFish(d.x, d.y);
        }
      }
    }
    d.lx = d.x; d.ly = d.y;
  }

  function onUp(e) {
    const d = drags.get(e.pointerId);
    if (!d) return;
    drags.delete(e.pointerId);
    e.preventDefault();
    Q.audio.unlock();
    const L = Q.L, u = L.u;
    const hit = d.hit;
    if (d.held && d.sh) {
      const sh = d.sh;
      if (d.slot) d.slot.held = false;
      if (!d.moved && d.slot) {
        // a tap on the beach shell: it hops into the water by itself
        const p = W.freeSpot(d.slot.x, d.slot.y - 200 * u);
        sh.state = 'fly'; sh.fly = { x0: sh.x, y0: sh.y, x1: p[0], y1: p[1], t: 0, dur: 0.75, h: 140 * u };
        sh.y = sh.y; sh.z = 0;
        Q.audio.hop();
      } else {
        const p = Q.clampPool(sh.x, Math.min(sh.y, L.shoreY - 40 * u), 48 * u);
        sh.state = 'drop'; sh.tx = p[0]; sh.ty = p[1];
      }
      return;
    }
    if (d.held && d.crab) {
      const c = d.crab;
      const p = Q.clampPool(c.x, Math.min(c.y, L.shoreY - 40 * u), 48 * u);
      c.x = p[0]; c.y = p[1]; c.state = 'drop';
      return;
    }
    if (d.moved) return;
    // taps
    const x = d.x, y = d.y;
    switch (hit.kind) {
      case 'crab': W.crabTap(hit.o); break;
      case 'home': {
        const cr = hit.o.occ;
        if (cr && cr.kind) W.creatureTap(cr); else if (cr) W.crabTap(cr);
        hit.o.wob = 0.2;
        break;
      }
      case 'shell':
        hit.o.wob = 0.32;
        W.bubbles(hit.o.x, hit.o.y - W.shellR(hit.o.size) * 0.7, 3, 8 * u);
        Q.audio.tok();
        break;
      case 'sea':
        if (!W.seaTap()) { W.splash(x, y, 8); Q.audio.splash(); }
        else W.splash(x, y, 12);
        break;
      case 'anemone':
        hit.o.close = 1;
        W.bubbles(hit.o.x, hit.o.y, 3, 8 * u);
        Q.audio.bubble();
        break;
      case 'sand':
        if (y < L.shoreY) {
          W.ring(x, y, 6 * u, 60 * u, 1.0, 0.7);
          W.ring(x, y, 3 * u, 36 * u, 0.8, 0.5);
          S.dimple(x, y, 9 * u);
          S.puff(x, y, 22 * u, 0.35, 0, 0);
          W.bubbles(x, y, 3, 8 * u);
          W.scareFish(x, y);
          W.crabs.forEach(function (c) { if (Q.dist(c.x, c.y, x, y) < 260 * u) { c.look = 1; c.lookT = 1; if (c.state === 'idle') c.dir = x > c.x ? 1 : -1; } });
          Q.audio.bubble();
        } else {
          S.dimple(x, y, 9 * u);
          for (let i = 0; i < 6; i++) W.part('grain', x, y, { vx: R(-50, 50) * u, vy: R(-120, -40) * u, max: 0.5, s: R(1.5, 3) * u, g: 420 * u, y0: y + 3 * u, col: '#e8d4a6' });
          Q.audio.tok();
        }
        break;
      default:
        W.splash(x, y, 6); Q.audio.splash();
    }
  }

  canvas.addEventListener('pointerdown', onDown, { passive: false });
  canvas.addEventListener('pointermove', onMove, { passive: false });
  canvas.addEventListener('pointerup', onUp, { passive: false });
  canvas.addEventListener('pointercancel', onUp, { passive: false });
  document.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  document.addEventListener('dblclick', function (e) { e.preventDefault(); });
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  window.addEventListener('touchend', function () { Q.audio.unlock(); }, { passive: true });

  // ---------------- loop ----------------
  function step(dt) {
    W.update(dt);
    Q.audio.setNight(lightState(W.t).night);
    // tray wiggle invitation
    if (W.userPlaced === 0 && Math.random() < dt * 0.4) { const sl = Q.pick(W.tray); if (sl.sh) sl.wig = 1; }
    updateHint(dt);
  }

  let last = performance.now();
  let paused = false;
  function frame(now) {
    let dt = (now - last) / 1000; last = now;
    if (dt > 0.05) dt = 0.05;
    if (dt > 0 && !paused) step(dt);
    render();
    requestAnimationFrame(frame);
  }

  // ---------------- start ----------------
  layout();
  prevL = { W: Q.L.W, H: Q.L.H };
  S.initTextures();
  build();
  W.reset();
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', function () { setTimeout(onResize, 200); });
  requestAnimationFrame(frame);

  // test hook (no UI)
  window.Q6debug = {
    step: function (sec, dt) { dt = dt || 1 / 30; const n = Math.round(sec / dt); for (let i = 0; i < n; i++) step(dt); render(); },
    render: render,
    W: W, L: Q.L,
    pause: function (v) { paused = v !== false; },
  };
})(window.Q6);
