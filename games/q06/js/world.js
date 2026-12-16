'use strict';
(function (Q) {
  const TAU = Q.TAU, R = Q.rand;
  const W = Q.world = {};
  const MAX_CRABS = 6, MAX_HOMES = 8, MAX_SHELLS = 15;
  const CREATURE_KINDS = ['goby', 'octo', 'shrimp', 'kani'];
  W.CRAB_K = 1.35; // crab parts drawn a bit bigger than the shell scale (cuter, easier to see)

  // ---------------- helpers ----------------
  function L() { return Q.L; }
  W.shellScale = function (size) { return size * Q.L.U / 40; };
  W.shellR = function (size) { return size * Q.L.U * 1.05; };
  W.apPos = function (sh, x, y, dir) {
    const T = Q.art.SHELL_TYPES[sh.type], sc = W.shellScale(sh.size);
    return [x + dir * T.ap.x * sc, y + T.ap.y * sc];
  };

  W.part = function (type, x, y, o) {
    if (W.parts.length > 420) W.parts.shift();
    const p = { type: type, x: x, y: y, vx: 0, vy: 0, life: 0, max: 1, s: 1, rot: 0, vr: 0, col: '#fff', layer: 1 };
    for (const k in o) p[k] = o[k];
    W.parts.push(p);
    return p;
  };
  W.bubbles = function (x, y, n, spread) {
    const u = Q.L.u;
    for (let i = 0; i < n; i++) {
      W.part('bubble', x + R(-1, 1) * spread, y + R(-1, 1) * spread * 0.5, { vx: R(-8, 8) * u, vy: R(-40, -20) * u, max: R(0.8, 1.6), s: R(2, 5) * u, rot: R(0, TAU) });
    }
  };
  W.sparks = function (x, y, n, r, cols) {
    const u = Q.L.u;
    cols = cols || ['#fff7b0', '#ffffff', '#ffd6f0', '#c8f4ff'];
    for (let i = 0; i < n; i++) {
      const a = R(0, TAU), sp = R(40, 120) * u;
      W.part('spark', x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.3, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20 * u, max: R(0.6, 1.1), s: R(5, 10) * u, rot: R(0, 3), vr: R(-4, 4), col: Q.pick(cols) });
    }
  };
  W.hearts = function (x, y, n) {
    const u = Q.L.u;
    for (let i = 0; i < n; i++) {
      W.part('heart', x + R(-16, 16) * u, y, { vx: R(-12, 12) * u, vy: R(-50, -30) * u, max: R(1.2, 1.8), s: R(1.1, 1.7) * u, col: Q.pick(['#ff7aa8', '#ff9ec4', '#ff6a8a']) });
    }
  };
  W.ring = function (x, y, r0, r1, max, a) {
    W.part('ring', x, y, { s: r0, s1: r1, max: max || 1.2, a: a || 0.7 });
  };
  W.splash = function (x, y, n) {
    const u = Q.L.u;
    for (let i = 0; i < n; i++) {
      const a = R(Math.PI * 1.05, Math.PI * 1.95);
      const sp = R(80, 200) * u;
      W.part('drop', x, y, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, max: R(0.4, 0.7), s: R(2, 4.5) * u, g: 520 * u, y0: y });
    }
  };

  // ---------------- creation ----------------
  W.newShell = function (size, o) {
    o = o || {};
    const sh = {
      id: W.idN++, type: o.type || Q.pick(Q.art.SHELL_TYPE_NAMES), ci: o.ci !== undefined ? o.ci : Q.randi(0, Q.art.SHELL_COLORS.length - 1),
      pat: o.pat || Q.pick(Q.art.PATTERNS), size: size, x: 0, y: 0, z: 0, vz: 0, dir: Math.random() < 0.5 ? -1 : 1,
      rot: 0, wob: 0, wobV: 0, state: 'floor', occ: null, claim: null, born: W.t, emptySince: W.t, wait: 1.2,
      appear: 1, bury: 0, fly: null, glow: 0
    };
    return sh;
  };
  W.addShell = function (sh) { if (W.shells.indexOf(sh) < 0) W.shells.push(sh); return sh; };

  W.addCrab = function (x, y, s, shellSize, ci) {
    const sh = W.addShell(W.newShell(shellSize));
    sh.state = 'carried'; sh.x = x; sh.y = y;
    const c = {
      id: W.idN++, s: s, shell: sh, x: x, y: y, dir: Math.random() < 0.5 ? -1 : 1, state: 'idle', st: 0, dur: R(0.5, 2),
      o: 1, phase: R(0, TAU), walk: 0, ci: ci, blink: 0, blinkT: R(1, 4), look: 0, lean: 0, clawLift: 0, clawFwd: 0, clawOpen: 0,
      ant: R(0, TAU), growT: R(40, 60), track: 0, side: 0, target: null, tx: x, ty: y, hideT: 0, bob: 0, eyeUp: 0, z: 0,
      lastFx: undefined, lastFy: undefined, brace: 0, hop: null, speedK: R(0.85, 1.15)
    };
    sh.occ = c;
    W.crabs.push(c);
    return c;
  };

  // ---------------- reset ----------------
  W.reset = function () {
    const Lc = L(), u = Lc.u;
    W.t = 0; W.shells = []; W.crabs = []; W.creatures = []; W.fish = []; W.stars = []; W.parts = []; W.surges = []; W.tray = [];
    W.idN = 1; W.nextSurge = 5.5; W.bigAt = 30; W.bigCount = 0; W.userPlaced = 0; W.lastInput = -999; W.firstGiftDone = false;
    W.checkT = 0; W.lively = 0; W.seaCool = 0; W.hint = { t: 0, next: 4.5, active: false }; W.gifts = [];
    const c1 = W.addCrab(Lc.pcx - 150 * u, Lc.pcy + 50 * u, 1.0, 0.92, 0);
    c1.dir = 1;
    const c2 = W.addCrab(Lc.pcx + 190 * u, Lc.pcy - 40 * u, 0.6, 0.62, 3);
    c2.dir = -1;
    for (let i = 0; i < 5; i++) W.tray.push({ i: i, sh: null, refill: 0.05 + i * 0.12, pop: 0, wig: 0 });
    for (let i = 0; i < 2; i++) W.addFish();
    W.layoutTray();
  };

  W.layoutTray = function () {
    const Lc = L();
    const slotW = Math.min(170 * Lc.u, Lc.W * 0.66 / 5);
    W.slotW = slotW;
    for (let i = 0; i < W.tray.length; i++) {
      const s = W.tray[i];
      s.x = Lc.W / 2 + (i - 2) * slotW;
      s.y = Lc.shoreY + Lc.trayH * 0.66;
    }
  };

  function traySize() {
    // varied sizes, but often one bigger than the biggest crab's shell
    const big = W.crabs.reduce(function (m, c) { return Math.max(m, c.shell ? c.shell.size : 0); }, 0.6);
    const r = Math.random();
    if (r < 0.4) return Q.clamp(big + R(0.08, 0.25), 0.6, 1.3);
    if (r < 0.7) return R(0.62, 0.9);
    return R(0.75, 1.35);
  }

  // ---------------- fish & stars ----------------
  W.addFish = function (x, y) {
    const Lc = L();
    const p = x !== undefined ? [x, y] : Q.randPool(40 * Lc.u);
    W.fish.push({ x: p[0], y: p[1], vx: R(-30, 30), vy: R(-20, 20), c: Q.pick(Q.art.FISH_COLORS), s: R(0.8, 1.15), t: R(0, 10), wx: p[0], wy: p[1], wt: 0, dir: 1, flee: 0 });
  };
  W.addStar = function () {
    const Lc = L();
    const p = Q.randPool(60 * Lc.u);
    W.stars.push({ x: p[0], y: p[1], c: Q.pick(Q.art.STAR_COLORS), r: R(16, 24) * Lc.u, rot: R(0, TAU), vr: R(-0.03, 0.03), vx: R(-2, 2) * Lc.u, vy: R(-2, 2) * Lc.u, t: R(0, 10), appear: 0 });
  };

  // ---------------- placing shells ----------------
  W.freeSpot = function (nearX, nearY) {
    const Lc = L(), u = Lc.u;
    let best = null, bestScore = -1e9;
    for (let i = 0; i < 16; i++) {
      const p = Q.randPool(70 * u);
      let md = 1e9;
      W.shells.forEach(function (s) { if (s.state === 'floor' || s.state === 'carried') md = Math.min(md, Q.dist(p[0], p[1], s.x, s.y)); });
      W.crabs.forEach(function (c) { md = Math.min(md, Q.dist(p[0], p[1], c.x, c.y)); });
      let score = Math.min(md, 220 * u);
      if (nearX !== undefined) score -= Q.dist(p[0], p[1], nearX, nearY) * 0.25;
      if (score > bestScore) { bestScore = score; best = p; }
    }
    return best;
  };

  W.throwFromTray = function (slot, tx, ty) {
    const sh = slot.sh; if (!sh) return;
    slot.sh = null; slot.refill = 1.0;
    W.addShell(sh);
    const p = (tx !== undefined) ? Q.clampPool(tx, ty, 50 * Q.L.u) : W.freeSpot(slot.x, slot.y - 200 * Q.L.u);
    sh.state = 'fly';
    sh.fly = { x0: slot.x, y0: slot.y, x1: p[0], y1: p[1], t: 0, dur: 0.75, h: 150 * Q.L.u };
    sh.x = slot.x; sh.y = slot.y;
    Q.audio.hop();
  };

  W.landShell = function (sh) {
    const u = Q.L.u;
    sh.state = 'floor'; sh.z = 0; sh.fly = null;
    sh.emptySince = W.t; sh.wait = R(0.6, 1.2); sh.wob = 0.25; sh.born = W.t;
    const cl = sh.claim;
    if (!(cl && ((cl.state === 'come' && cl.shell === sh) || ((cl.state === 'seek' || cl.state === 'inspect') && cl.target === sh)))) sh.claim = null;
    sh.creatureAt = 0;
    W.userPlaced++;
    const r = W.shellR(sh.size);
    Q.sand.landMark(sh.x, sh.y - 2 * u, r * 1.05);
    Q.sand.puff(sh.x, sh.y - r * 0.3, r * 1.4, 0.7, 0, 0);
    Q.sand.puff(sh.x - r, sh.y, r, 0.4, -30 * u, 0);
    Q.sand.puff(sh.x + r, sh.y, r, 0.4, 30 * u, 0);
    W.ring(sh.x, sh.y - r * 0.6, r * 0.5, r * 2.6, 1.1, 0.8);
    W.ring(sh.x, sh.y - r * 0.6, r * 0.3, r * 1.8, 0.9, 0.6);
    W.splash(sh.x, sh.y - r * 0.6, 10);
    W.bubbles(sh.x, sh.y - r * 0.6, 7, r);
    Q.audio.plop();
    // wake up crabs: they look
    W.crabs.forEach(function (c) { c.look = c.x < sh.x ? 1 : -1; c.lookT = 1.2; });
    W.enforceShellCap();
  };

  W.enforceShellCap = function () {
    const floor = W.shells.filter(function (s) { return s.state === 'floor'; });
    if (floor.length <= MAX_SHELLS) return;
    // bury the oldest empty, unclaimed shell
    let old = null;
    floor.forEach(function (s) { if (!s.occ && !s.claim && (!old || s.emptySince < old.emptySince)) old = s; });
    if (old) { old.state = 'bury'; old.bury = 0; return; }
    // otherwise let the oldest resident move out
    let home = null;
    W.creatures.forEach(function (cr) { if (cr.state === 'home' && (!home || cr.born < home.born)) home = cr; });
    if (home) W.creatureLeave(home);
  };

  // ---------------- vacancy logic ----------------
  W.vacancyCheck = function () {
    const u = Q.L.u;
    const free = W.shells.filter(function (s) { return s.state === 'floor' && !s.occ && !s.claim && W.t - s.emptySince > s.wait; });
    free.sort(function (a, b) { return b.size - a.size; });
    for (let i = 0; i < free.length; i++) {
      const sh = free[i];
      let best = null, anyBusy = false;
      for (let j = 0; j < W.crabs.length; j++) {
        const c = W.crabs[j];
        if (!c.shell || c.shell.size >= sh.size - 0.04) continue;
        if (c.state === 'idle' || c.state === 'walk') {
          if (!best || c.shell.size > best.shell.size) best = c;
        } else if (c.state !== 'seek' && c.state !== 'inspect' && c.state !== 'hop') anyBusy = true;
      }
      if (best) {
        best.state = 'seek'; best.st = 0; best.target = sh; sh.claim = best;
        best.look = 0;
        // "I want that one!" – a little sparkle over the crab's eyes
        W.sparks(best.x + best.dir * 20 * u, best.y - W.shellR(best.shell.size) * 1.7, 4, 10 * u, ['#fff7b0', '#ffffff']);
        continue;
      }
      if (anyBusy) continue;
      // nobody wants it -> a little neighbour will come
      if (!sh.creatureAt) sh.creatureAt = W.t + R(1.2, 2.6);
      else if (W.t > sh.creatureAt) {
        const coming = W.creatures.filter(function (c) { return c.state === 'come'; }).length + W.crabs.filter(function (c) { return c.isNew && c.state === 'seek'; }).length;
        if (coming >= 3) continue;
        const homes = W.creatures.filter(function (c) { return c.state !== 'leave'; }).length;
        if (W.crabs.length < MAX_CRABS && sh.size >= 0.62 && Math.random() < 0.45) {
          W.spawnBabyCrab(sh);
        } else if (homes < MAX_HOMES) {
          W.spawnCreature(sh);
        } else {
          let oldest = null;
          W.creatures.forEach(function (cr) { if (cr.state === 'home' && (!oldest || cr.born < oldest.born)) oldest = cr; });
          if (oldest) W.creatureLeave(oldest);
          sh.creatureAt = W.t + 4;
        }
      }
    }
  };

  function edgeSpawn(tx, ty) {
    const Lc = L(), u = Lc.u;
    // a point near the rocks closest to target, slightly hidden
    const a = Math.atan2((ty - Lc.pcy) / Lc.pry, (tx - Lc.pcx) / Lc.prx) + R(-0.5, 0.5);
    const p = Q.boundaryPt(a, 30 * u);
    if (p[1] > Lc.shoreY - 30 * u) p[1] = Lc.shoreY - 30 * u;
    return p;
  }

  W.spawnBabyCrab = function (sh) {
    const Lc = L();
    const p = edgeSpawn(sh.x, sh.y);
    const tiny = Q.clamp(sh.size - R(0.12, 0.25), 0.42, 0.7);
    const c = W.addCrab(p[0], p[1], tiny * 0.98, tiny, Q.randi(0, Q.art.CRAB_COLORS.length - 1));
    c.isNew = true; c.o = 0.2; c.appear = 0;
    c.state = 'seek'; c.target = sh; sh.claim = c;
    W.bubbles(p[0], p[1] - 20 * Lc.u, 5, 10 * Lc.u);
  };

  W.spawnCreature = function (sh, kind) {
    const Lc = L(), u = Lc.u;
    if (!kind) {
      const counts = {};
      CREATURE_KINDS.forEach(function (k) { counts[k] = 0; });
      W.creatures.forEach(function (c) { counts[c.kind]++; });
      let pool = CREATURE_KINDS.slice();
      if (sh.size < 0.62) pool = ['goby', 'shrimp'];
      pool.sort(function (a, b) { return counts[a] - counts[b] + R(-0.6, 0.6); });
      kind = pool[0];
    }
    let p;
    if ((kind === 'goby' || kind === 'shrimp') && Math.random() < 0.5) p = [Lc.pcx + R(-60, 60) * u, Lc.ptop - 40 * u];
    else p = edgeSpawn(sh.x, sh.y);
    const cr = {
      id: W.idN++, kind: kind, x: p[0], y: p[1], z: kind === 'goby' || kind === 'shrimp' ? 18 * u : 0,
      shell: sh, state: 'come', st: 0, p: 1, dir: 1, t: R(0, 10), born: W.t, blink: 0, blinkT: R(1, 3),
      ci: Q.randi(0, 2), hue: Q.pick([330, 20, 280, 350]), hue0: 0, trick: 0, outT: R(12, 26), side: 0, track: 0,
      appear: 0, ox: 0, oy: 0
    };
    cr.hue0 = cr.hue;
    sh.claim = cr;
    W.creatures.push(cr);
  };

  W.creatureLeave = function (cr) {
    const Lc = L(), u = Lc.u;
    if (cr.shell) {
      const sh = cr.shell;
      sh.occ = null; sh.claim = null; sh.emptySince = W.t; sh.wait = R(1.5, 3); sh.creatureAt = 0;
      const ap = W.apPos(sh, sh.x, sh.y, sh.dir);
      cr.x = ap[0]; cr.y = sh.y + 4 * u;
      cr.shell = null;
    }
    cr.state = 'leave'; cr.st = 0; cr.p = 1;
    const ex = cr.x < Lc.pcx ? Lc.pcx - Lc.prx - 80 * u : Lc.pcx + Lc.prx + 80 * u;
    cr.ex = (cr.kind === 'goby' || cr.kind === 'shrimp') ? Lc.pcx : ex;
    cr.ey = (cr.kind === 'goby' || cr.kind === 'shrimp') ? -60 * u : cr.y + R(-60, 60) * u;
  };

  // ---------------- crabs ----------------
  function crabSpeed(c) { return (34 + 16 * c.s) * Q.L.u * c.speedK; }

  function moveToward(c, tx, ty, speed, dt) {
    const dx = tx - c.x, dy = ty - c.y, d = Math.hypot(dx, dy);
    if (d < 2) { c.walk = Math.max(0, c.walk - dt * 4); return true; }
    const step = Math.min(d, speed * dt);
    const px = c.x, py = c.y;
    c.x += dx / d * step; c.y += dy / d * step;
    if (Math.abs(dx) > 4) c.dir = dx > 0 ? 1 : -1;
    c.phase += step / (4.2 * Q.L.u * Math.max(0.5, c.s));
    c.walk = Math.min(1, c.walk + dt * 5);
    // footprints
    c.track += step;
    const stepLen = 6.5 * Q.L.u * Math.max(0.55, c.s);
    if (c.track > stepLen) {
      c.track = 0; c.side ^= 1;
      const fx = c.x + c.dir * Q.L.U * 0.75 * c.s, fy = c.y - 1 * Q.L.u;
      Q.sand.crabStep(fx, fy, Math.atan2(dy, dx), Math.max(0.55, c.s) * Q.L.U / (34 * Q.L.u), c.side, c.lastFx, c.lastFy);
      c.lastFx = fx; c.lastFy = fy;
      if (Math.random() < 0.08) Q.sand.puff(c.x, c.y, 14 * Q.L.u * c.s, 0.25, -dx / d * 10, -dy / d * 10);
    }
    return false;
  }

  function standPoint(c, sh) {
    const u = Q.L.u;
    const dir = c.x < sh.x ? 1 : -1;
    const reach = W.shellR(sh.size) * 0.9 + (Q.art.SHELL_TYPES[c.shell.type].ap.x * W.shellScale(c.shell.size)) + 36 * c.s * Q.L.U / 40 * W.CRAB_K;
    const p = Q.clampPool(sh.x - dir * reach, sh.y + 6 * u, 30 * u);
    return { x: p[0], y: p[1], dir: dir };
  }

  function chooseWander(c) {
    const Lc = L(), u = Lc.u;
    let best = null, bs = -1e9;
    for (let i = 0; i < 6; i++) {
      const a = R(0, TAU), d = R(80, 300) * u;
      const p = Q.clampPool(c.x + Math.cos(a) * d, c.y + Math.sin(a) * d * 0.7, 55 * u);
      let md = 1e9;
      W.crabs.forEach(function (o) { if (o !== c) md = Math.min(md, Q.dist(p[0], p[1], o.x, o.y)); });
      const sc = Math.min(md, 200 * u) + R(0, 60) * u;
      if (sc > bs) { bs = sc; best = p; }
    }
    c.tx = best[0]; c.ty = best[1];
    c.state = 'walk'; c.st = 0;
  }

  W.crabTap = function (c) {
    if (c.state === 'hop' || c.state === 'held') return;
    c.prev = (c.state === 'seek' || c.state === 'inspect') ? 'seek' : 'idle';
    c.state = 'hide'; c.st = 0; c.dur = R(1.0, 1.5);
    if (c.target && c.prev !== 'seek') { c.target.claim = null; c.target = null; }
    c.shell.wob = 0.3;
    W.bubbles(c.x, c.y - W.shellR(c.shell.size), 5, 10 * Q.L.u);
    Q.audio.squeak();
  };

  function releaseTarget(c) {
    if (c.target) { if (c.target.claim === c) c.target.claim = null; c.target = null; }
  }

  function startHop(c) {
    const old = c.shell, nw = c.target;
    const u = Q.L.u;
    const from = W.apPos(old, c.x, c.y, c.dir);
    nw.dir = -c.dir;
    const to = W.apPos(nw, nw.x, nw.y, nw.dir);
    c.hop = { t: 0, dur: 0.8, fx: from[0], fy: from[1], tx: to[0], ty: to[1], dirNaked: -c.dir };
    old.state = 'floor'; old.occ = null; old.claim = null; old.x = c.x; old.y = c.y; old.dir = c.dir;
    old.emptySince = W.t; old.wait = R(1.6, 2.4); old.wob = 0.35; old.creatureAt = 0; old.rot = 0;
    c.shell = null;
    c.state = 'hop'; c.st = 0;
    W.sparks(from[0], from[1], 6, 20 * u);
    Q.audio.hop();
  }

  function finishHop(c) {
    const nw = c.target, u = Q.L.u;
    c.shell = nw; nw.state = 'carried'; nw.occ = c; nw.claim = null; nw.wob = 0.4;
    c.target = null; c.hop = null;
    c.x = nw.x; c.y = nw.y; c.dir = nw.dir;
    c.state = 'happy'; c.st = 0; c.o = 0.25;
    if (c.isNew) c.isNew = false;
    const top = nw.y - W.shellR(nw.size) * 1.6;
    W.sparks(nw.x, top + 20 * u, 14, 30 * u);
    W.hearts(nw.x, top, 3);
    W.ring(nw.x, nw.y - W.shellR(nw.size) * 0.6, 10 * u, 90 * u, 1.0, 0.7);
    Q.sand.puff(nw.x, nw.y, 40 * u, 0.5, 0, 0);
    Q.audio.sparkle(5);
    if (!W.bracing) Q.audio.playMoveSfx();
    // grow a bit into the roomy shell
    c.s = Math.min(Math.max(c.s, nw.size * 0.92), c.s + 0.06);
  }

  W.updateCrab = function (c, dt) {
    const u = Q.L.u;
    c.st += dt;
    c.t = (c.t || 0) + dt;
    c.blinkT -= dt;
    if (c.blinkT < 0) { c.blink = 1; c.blinkT = R(2, 5); }
    c.blink = Math.max(0, c.blink - dt * 7);
    c.appear = Math.min(1, (c.appear === undefined ? 1 : c.appear) + dt * 2);
    if (c.lookT > 0) { c.lookT -= dt; } else if (c.state !== 'inspect') c.look *= 1 - dt * 3;
    c.growT -= dt;
    if (c.growT < 0) { c.growT = R(35, 55); if (c.s < 1.4) c.s += 0.03; }
    c.brace = Math.max(0, c.brace - dt);
    // outness
    let oT = 1;
    if (c.state === 'hide' || c.state === 'held' || c.state === 'drop') oT = 0;
    if (c.brace > 0) oT = Math.min(oT, 0.15);
    if (c.state === 'hide' && c.st > c.dur - 0.5) oT = c.st > c.dur - 0.25 ? 1 : 0.55;
    c.o += (oT - c.o) * Math.min(1, dt * (oT > c.o ? 5 : 12));
    c.clawLift *= 1 - dt * 4; c.clawFwd *= 1 - dt * 5; c.clawOpen *= 1 - dt * 3; c.lean *= 1 - dt * 4; c.bob *= 1 - dt * 6;
    c.eyeUp *= 1 - dt * 3;
    if (c.shell) { c.shell.x = c.x; c.shell.y = c.y; }

    switch (c.state) {
      case 'idle':
        c.walk = Math.max(0, c.walk - dt * 4);
        if (Math.random() < dt * 0.4) c.clawOpen = 1;
        if (Math.random() < dt * 0.3) { c.lookT = 0.8; c.look = R(-1, 1); }
        if (c.st > c.dur) chooseWander(c);
        break;
      case 'walk':
        if (moveToward(c, c.tx, c.ty, crabSpeed(c), dt) || c.st > 9) { c.state = 'idle'; c.st = 0; c.dur = R(0.6, 3); }
        break;
      case 'seek': {
        const sh = c.target;
        const moving = sh && (sh.state === 'held' || sh.state === 'drop' || sh.state === 'fly');
        if (!sh || sh.dead || sh.occ || (sh.state !== 'floor' && !moving)) { releaseTarget(c); c.state = 'idle'; c.st = 0; c.dur = 0.5; break; }
        if (moving) c.st = Math.min(c.st, 2); // the child is carrying it: follow along
        const sp = standPoint(c, sh);
        if ((moveToward(c, sp.x, sp.y, crabSpeed(c) * 1.45, dt) || (c.st > 1 && Q.dist(c.x, c.y, sp.x, sp.y) < 6 * u)) && !moving) {
          c.dir = sh.x > c.x ? 1 : -1;
          c.state = 'inspect'; c.st = 0;
        }
        if (c.st > 14) { releaseTarget(c); c.state = 'idle'; c.st = 0; c.dur = 1; }
        break;
      }
      case 'inspect': {
        const sh = c.target;
        if (sh && !sh.occ && (sh.state === 'held' || sh.state === 'drop')) { sh.rot = 0; c.state = 'seek'; c.st = 0; break; }
        if (!sh || sh.state !== 'floor' || sh.occ) { releaseTarget(c); c.state = 'idle'; c.st = 0; c.dur = 0.5; break; }
        c.dir = sh.x > c.x ? 1 : -1;
        c.walk = Math.max(0, c.walk - dt * 4);
        const t = c.st;
        if (t < 0.9) {
          // tap tap tap
          const ph = (t / 0.3) % 1;
          c.clawFwd = Math.sin(ph * Math.PI) * 7;
          if (ph < 0.2 && !c._tapped) { c._tapped = true; sh.wob = 0.18; Q.audio.tok(); W.bubbles(sh.x, sh.y - W.shellR(sh.size) * 0.5, 1, 6 * u); }
          if (ph > 0.5) c._tapped = false;
        } else if (t < 1.8) {
          // roll the shell to face the aperture
          sh.rot = Math.sin((t - 0.9) / 0.9 * Math.PI * 2) * 0.28;
          c.clawLift = 5; c.clawOpen = 0.8;
          if (t > 1.35 && sh.dir === c.dir) { sh.dir = -c.dir; sh.wob = 0.2; }
        } else if (t < 2.6) {
          sh.rot *= 0.8;
          c.lean = 5; c.look = 1; c.lookT = 0.2;
          if (Math.random() < dt * 4) W.bubbles(sh.x, sh.y - W.shellR(sh.size) * 0.6, 1, 4 * u);
        } else {
          sh.rot = 0;
          startHop(c);
        }
        break;
      }
      case 'hop': {
        const h = c.hop;
        h.t += dt;
        const k = Math.min(1, h.t / h.dur);
        c.x = Q.lerp(h.fx, h.tx, k); c.y = Q.lerp(h.fy, h.ty, k) + 30 * u;
        if (k >= 1) finishHop(c);
        break;
      }
      case 'happy':
        c.walk = 0;
        c.bob = Math.abs(Math.sin(c.st * 9)) * 6 * u * (1 - c.st / 1.8);
        c.clawLift = 8; c.clawOpen = 0.5 + 0.5 * Math.sin(c.st * 12);
        if (c.st > 1.8) { c.state = 'idle'; c.st = 0; c.dur = R(0.4, 1.2); }
        break;
      case 'hide':
        c.walk = 0;
        if (c.st > c.dur) {
          if (c.prev === 'seek' && c.target && c.target.state === 'floor' && !c.target.occ) { c.state = 'seek'; c.st = 0; }
          else { releaseTarget(c); c.state = 'idle'; c.st = 0; c.dur = R(0.3, 1); }
        }
        break;
      case 'held':
        c.walk = 0;
        break;
      case 'drop':
        c.z = Math.max(0, c.z - dt * 260 * u);
        if (c.z <= 0) {
          c.state = 'hide'; c.st = 0; c.dur = 0.7; c.prev = 'idle';
          const r = W.shellR(c.shell.size);
          Q.sand.landMark(c.x, c.y - 2 * u, r);
          Q.sand.puff(c.x, c.y, r * 1.3, 0.55, 0, 0);
          W.ring(c.x, c.y - r * 0.6, r * 0.4, r * 2.2, 1.0, 0.7);
          W.bubbles(c.x, c.y - r * 0.6, 5, r);
          Q.audio.plop();
        }
        break;
    }
  };

  // ---------------- creatures ----------------
  function homeDoor(cr) {
    const sh = cr.shell;
    const ap = W.apPos(sh, sh.x, sh.y, sh.dir);
    return [ap[0] + sh.dir * 20 * Q.L.u * sh.size, sh.y + 3 * Q.L.u];
  }

  W.creatureTap = function (cr) {
    if (cr.state !== 'home') return;
    cr.trick = 1.4; cr.p = 1;
    if (cr.kind === 'octo') cr.hue = (cr.hue + 90) % 360;
    W.sparks(cr.x, cr.y - 30 * Q.L.u, 6, 20 * Q.L.u);
    W.bubbles(cr.x, cr.y - 20 * Q.L.u, 4, 10 * Q.L.u);
    Q.audio.pon();
  };

  W.updateCreature = function (cr, dt) {
    const u = Q.L.u;
    cr.t += dt; cr.st += dt;
    cr.blinkT -= dt;
    if (cr.blinkT < 0) { cr.blink = 1; cr.blinkT = R(2, 5); }
    cr.blink = Math.max(0, cr.blink - dt * 7);
    cr.appear = Math.min(1, cr.appear + dt * 1.5);
    const swim = cr.kind === 'goby' || cr.kind === 'shrimp';
    if (cr.kind === 'octo') cr.hue += (cr.hue0 + Math.sin(cr.t * 0.25) * 30 - cr.hue) * dt * 0.5;
    switch (cr.state) {
      case 'come': {
        const sh = cr.shell;
        const moving = sh && (sh.state === 'held' || sh.state === 'drop' || sh.state === 'fly');
        if (!sh || sh.dead || sh.occ || (sh.state !== 'floor' && !moving)) {
          if (sh && sh.claim === cr) sh.claim = null;
          cr.shell = null; W.creatureLeave(cr); break;
        }
        if (moving) cr.st = Math.min(cr.st, 5);
        const d = homeDoor(cr);
        const dx = d[0] - cr.x, dy = d[1] - cr.y, dist = Math.hypot(dx, dy);
        const sp = (cr.kind === 'shrimp' ? 70 : cr.kind === 'kani' ? 55 : cr.kind === 'octo' ? 50 : 80) * u;
        if (dist > 3) {
          const k = Math.min(dist, sp * dt) / dist;
          cr.x += dx * k; cr.y += dy * k;
          if (Math.abs(dx) > 3) cr.dir = dx > 0 ? 1 : -1;
        }
        cr.z = swim ? 18 * u + Math.sin(cr.t * 4) * 4 * u : 0;
        if (cr.kind === 'kani') {
          cr.track += Math.min(dist, sp * dt);
          if (cr.track > 9 * u) { cr.track = 0; cr.side ^= 1; Q.sand.kaniStep(cr.x, cr.y, 1, cr.side); }
        }
        if (cr.kind === 'octo' && Math.random() < dt * 2) Q.sand.puff(cr.x, cr.y, 10 * u, 0.2, 0, 0);
        if (dist < 6 * u && !moving) {
          cr.state = 'enter'; cr.st = 0;
          sh.occ = cr; sh.claim = null; sh.wob = 0.3;
        }
        if (cr.st > 20) { if (sh.claim === cr) sh.claim = null; cr.shell = null; W.creatureLeave(cr); }
        break;
      }
      case 'enter': {
        const sh = cr.shell;
        const ap = W.apPos(sh, sh.x, sh.y, sh.dir);
        const k = Math.min(1, cr.st / 0.6);
        cr.x = Q.lerp(cr.x, ap[0], 0.25); cr.y = Q.lerp(cr.y, sh.y, 0.25);
        cr.z *= 0.8;
        cr.p = 1 - k * 0.6;
        if (cr.st >= 0.6) {
          cr.state = 'home'; cr.st = 0; cr.x = sh.x; cr.y = sh.y;
          W.sparks(ap[0], ap[1] - 10 * u, 10, 24 * u);
          W.hearts(sh.x, sh.y - W.shellR(sh.size) * 1.7, 2);
          Q.audio.pon();
          if (!cr._welcomed) { cr._welcomed = true; if (!W.bracing) Q.audio.playWelcomeSfx(); }
          W.homeCount = (W.homeCount || 0) + 1;
        }
        break;
      }
      case 'home': {
        const sh = cr.shell;
        if (!sh) { W.creatureLeave(cr); break; }
        cr.x = sh.x; cr.y = sh.y;
        cr.trick = Math.max(0, cr.trick - dt);
        const base = 0.55 + 0.4 * Math.sin(cr.t * 0.7 + cr.id) * Math.sin(cr.t * 0.31);
        const pT = cr.trick > 0 ? 1 : (W.bracing ? 0 : base);
        cr.p += (pT - cr.p) * Math.min(1, dt * 4);
        cr.outT -= dt;
        if (cr.outT < 0 && !W.bracing) {
          cr.outT = R(18, 34);
          cr.state = 'out'; cr.st = 0;
          const ap = W.apPos(sh, sh.x, sh.y, sh.dir);
          cr.x = ap[0]; cr.y = sh.y + 4 * u;
          cr.ox = cr.x; cr.oy = cr.y;
          cr.loopA = R(0, TAU); cr.loopR = R(40, 70) * u;
        }
        break;
      }
      case 'out': {
        const sh = cr.shell;
        if (!sh) { W.creatureLeave(cr); break; }
        const k = cr.st / 4.5;
        const a = cr.loopA + k * TAU;
        const tx = cr.ox + sh.dir * cr.loopR + Math.cos(a + Math.PI) * cr.loopR * sh.dir * -1;
        const ty = cr.oy + Math.sin(a) * cr.loopR * 0.55;
        const nx = Q.lerp(cr.x, tx, Math.min(1, dt * 3)), ny = Q.lerp(cr.y, ty, Math.min(1, dt * 3));
        if (Math.abs(nx - cr.x) > 0.2) cr.dir = nx > cr.x ? 1 : -1;
        if (cr.kind === 'kani') {
          cr.track += Math.hypot(nx - cr.x, ny - cr.y);
          if (cr.track > 9 * u) { cr.track = 0; cr.side ^= 1; Q.sand.kaniStep(nx, ny, 0.9, cr.side); }
        }
        cr.x = nx; cr.y = ny;
        cr.z = swim ? 14 * u + Math.sin(cr.t * 3) * 3 * u : 0;
        cr.p = 1;
        if (cr.st > 4.5 || W.bracing) { cr.state = 'enter'; cr.st = 0; }
        break;
      }
      case 'leave': {
        const dx = cr.ex - cr.x, dy = cr.ey - cr.y, dist = Math.hypot(dx, dy);
        const sp = 70 * u;
        if (dist > 2) { cr.x += dx / dist * sp * dt; cr.y += dy / dist * sp * dt; if (Math.abs(dx) > 3) cr.dir = dx > 0 ? 1 : -1; }
        cr.z = swim ? 18 * u : 0;
        cr.fade = Math.min(1, cr.st / 3.5);
        if (dist < 10 * u || cr.st > 7) cr.dead = true;
        break;
      }
    }
  };

  // ---------------- shells (empty / flying / burying) ----------------
  W.updateShell = function (sh, dt) {
    const u = Q.L.u;
    // wobble spring
    sh.wobV += (-sh.wob * 120 - sh.wobV * 9) * dt;
    sh.wob += sh.wobV * dt;
    sh.glow = Math.max(0, sh.glow - dt);
    if (sh.state === 'fly') {
      const f = sh.fly;
      f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      const e = Q.easeInOut(k);
      sh.x = Q.lerp(f.x0, f.x1, e); sh.y = Q.lerp(f.y0, f.y1, e);
      sh.z = Math.sin(k * Math.PI) * f.h + (1 - k) * 0;
      sh.rot = (1 - k) * 2.5 * (sh.dir);
      if (k >= 1) { sh.rot = 0; W.landShell(sh); }
    } else if (sh.state === 'drop') {
      sh.z = Math.max(0, sh.z - dt * 280 * u);
      sh.x = Q.lerp(sh.x, sh.tx, Math.min(1, dt * 10)); sh.y = Q.lerp(sh.y, sh.ty, Math.min(1, dt * 10));
      if (sh.z <= 0) { sh.x = sh.tx; sh.y = sh.ty; W.landShell(sh); }
    } else if (sh.state === 'bury') {
      sh.bury += dt / 3;
      if (sh.bury > 0.2 && !sh._m) { sh._m = true; Q.sand.puff(sh.x, sh.y, 40 * u, 0.5, 0, 0); }
      if (sh.bury >= 1) {
        Q.sand.mound(sh.x, sh.y - 4 * u, W.shellR(sh.size) * 1.1);
        sh.dead = true;
      }
    } else if (sh.state === 'floor') {
      if (!sh.occ && !sh.claim && sh.rot === 0) { /* resting */ }
    }
  };

  // ---------------- surges ----------------
  W.startSurge = function (kind) {
    const Lc = L(), u = Lc.u;
    let s;
    if (kind === 'big') {
      const sy = -Lc.H * 1.6;
      s = { big: true, sx: Lc.pcx, sy: sy, dirA: Math.PI / 2, spread: Math.atan((Lc.W * 0.75) / (Lc.H * 1.6)), r: (Lc.ptop - 90 * u) - sy, rMax: (Lc.shoreY + 46 * u) - sy, v0: 230 * u, strength: 0.16 };
      W.bracing = true;
      for (let i = 0; i < 46; i++) W.part('drop', R(0, Lc.W), R(10, Lc.ptop), { vx: R(-80, 80) * u, vy: R(-360, -140) * u, max: R(0.6, 1.1), s: R(3, 7) * u, g: 600 * u, y0: Lc.ptop + 40 * u });
    } else if (kind === 'left' || kind === 'right') {
      const sx = kind === 'left' ? Lc.W * 0.2 : Lc.W * 0.8;
      const sy = Lc.ptop - 50 * u;
      s = { sx: sx, sy: sy, dirA: Math.atan2(Lc.pcy - sy, Lc.pcx - sx) + R(-0.2, 0.2), spread: R(0.45, 0.6), r: 40 * u, rMax: R(0.45, 0.65) * (Lc.shoreY - Lc.ptop), v0: R(200, 250) * u, strength: 0.075 };
      for (let i = 0; i < 14; i++) W.part('drop', sx + R(-50, 50) * u, sy + R(-10, 20) * u, { vx: R(-60, 60) * u, vy: R(-260, -120) * u, max: R(0.5, 0.9), s: R(2.5, 5) * u, g: 600 * u, y0: sy + 40 * u });
    } else {
      const sx = Lc.pcx + R(-50, 50) * u, sy = Lc.ptop - 80 * u;
      s = { sx: sx, sy: sy, dirA: Math.PI / 2 + R(-0.35, 0.35), spread: R(0.5, 0.78), r: 50 * u, rMax: R(0.5, 0.95) * (Lc.shoreY - Lc.ptop) + 60 * u, v0: R(240, 320) * u, strength: 0.08 };
      for (let i = 0; i < 16; i++) W.part('drop', sx + R(-90, 90) * u, Lc.ptop - 60 * u + R(-10, 10) * u, { vx: R(-60, 60) * u, vy: R(-260, -110) * u, max: R(0.5, 0.9), s: R(2.5, 5.5) * u, g: 600 * u, y0: Lc.ptop - 20 * u });
    }
    s.kind = kind; s.t = 0; s.phase = 'run'; s.fade = 0; s.seed = R(0, 1000); s.r0 = s.r;
    s.fresh = Q.sand.takeFresh(s.dirA + Math.PI / 2);
    s.a0 = s.dirA - s.spread; s.a1 = s.dirA + s.spread;
    W.surges.push(s);
    Q.audio.surge(!!s.big);
    return s;
  };

  W.surgeEnergy = function (s) { return Math.max(0, 1 - (s.r - s.r0) / (s.rMax - s.r0)); };

  W.updateSurge = function (s, dt) {
    const Lc = L(), u = Lc.u;
    s.t += dt;
    if (s.phase === 'run') {
      const e = W.surgeEnergy(s);
      const v = s.v0 * (0.25 + 0.75 * Math.sqrt(e));
      const rPrev = s.r;
      s.r = Math.min(s.rMax, s.r + v * dt);
      const band = (s.big ? 70 : 44) * u;
      const alpha = s.strength * (0.45 + 0.55 * e) * Math.min(2, dt * 60);
      Q.sand.wash(s.fresh, s.sx, s.sy, s.r - band, s.r + 2 * u, s.a0, s.a1, alpha, s.big ? Lc.H : Lc.shoreY + 6 * u);
      // sand clouds & bubbles at the front
      const n = s.big ? 3 : 1;
      for (let i = 0; i < n; i++) {
        if (Math.random() < (s.big ? 0.9 : 0.6)) {
          const a = R(s.a0 + 0.05, s.a1 - 0.05);
          const x = s.sx + Math.cos(a) * s.r, y = s.sy + Math.sin(a) * s.r;
          if (y < Lc.shoreY && y > Lc.ptop - 40 * u) {
            Q.sand.puff(x, y, R(20, 42) * u, (s.big ? 0.55 : 0.35) * (0.4 + e), Math.cos(a) * 30 * u, Math.sin(a) * 30 * u);
            if (Math.random() < 0.5) W.bubbles(x, y, 1, 10 * u);
          }
        }
      }
      // push things
      const r0 = s.r - band, r1 = s.r + 4 * u;
      const inBand = function (x, y) {
        const d = Q.dist(x, y, s.sx, s.sy);
        if (d < r0 || d > r1) return null;
        let a = Math.atan2(y - s.sy, x - s.sx);
        if (a < s.a0 || a > s.a1) return null;
        return a;
      };
      W.shells.forEach(function (sh) {
        if (sh.state !== 'floor' || sh.occ) return;
        const a = inBand(sh.x, sh.y);
        if (a === null) return;
        const push = (s.big ? 70 : 28) * u * e * dt / Math.max(0.6, sh.size);
        const p = Q.clampPool(sh.x + Math.cos(a) * push, sh.y + Math.sin(a) * push, Math.max(45 * u, W.shellR(sh.size) * 0.9));
        sh.x = p[0]; sh.y = p[1];
        if (Math.random() < dt * 6) sh.wob = 0.2;
      });
      W.crabs.forEach(function (c) {
        if (inBand(c.x, c.y) !== null) c.brace = Math.max(c.brace, s.big ? 1.2 : 0.5);
      });
      W.fish.forEach(function (f) {
        const a = inBand(f.x, f.y);
        if (a !== null) { f.vx += Math.cos(a) * 160 * u * e * dt; f.vy += Math.sin(a) * 160 * u * e * dt; }
      });
      if (s.big) {
        // wet the beach as the wave reaches it
        const yFront = s.sy + s.r;
        if (yFront > Lc.shoreY - 10 * u) Q.sand.wetBand(yFront + 10 * u, 0.12);
      }
      if (s.r >= s.rMax - 0.5) {
        s.phase = 'fade'; s.ft = 0;
        if (s.big) W.bigWaveEnd(s);
        if (s.gift) W.deliverGift(s);
      }
    } else {
      s.ft += dt;
      s.r -= dt * 30 * u * (1 - s.ft / 1.6);
      if (s.ft > 1.6) s.dead = true;
    }
  };

  W.bigWaveEnd = function (s) {
    const Lc = L(), u = Lc.u;
    W.bracing = false;
    W.bigCount++;
    // wet beach blobs (stain that dries)
    for (let i = 0; i < 16; i++) Q.sand.wetBlob(R(0, Lc.W), Lc.shoreY + R(10, 70) * u, R(60, 150) * u, 0.75);
    // gifts: shells and friends
    const big = W.crabs.reduce(function (m, c) { return Math.max(m, c.shell ? c.shell.size : 0); }, 0.6);
    const sizes = [Q.clamp(big + R(0.1, 0.25), 0.6, 1.45), R(0.6, 1.2)];
    if (W.bigCount === 1) sizes.push(R(0.7, 1.0));
    sizes.forEach(function (sz, i) {
      const sh = W.addShell(W.newShell(sz));
      const p = W.freeSpot(Lc.pcx + R(-200, 200) * u, Lc.pcy + 60 * u);
      sh.x = p[0]; sh.y = p[1]; sh.state = 'floor'; sh.appear = 0; sh.glow = 1.6;
      sh.emptySince = W.t; sh.wait = 1.6 + i * 1.4; sh.born = W.t;
      W.sparks(p[0], p[1] - 30 * u, 8, 24 * u);
      Q.sand.landMark(p[0], p[1] - 2 * u, W.shellR(sz));
    });
    if (W.crabs.length < MAX_CRABS) {
      const p = W.freeSpot(Lc.pcx, Lc.pcy);
      const c = W.addCrab(p[0], Lc.ptop + 20 * u, R(0.5, 0.6), 0.5, Q.randi(0, Q.art.CRAB_COLORS.length - 1));
      c.tx = p[0]; c.ty = p[1]; c.state = 'walk'; c.appear = 0;
    }
    if (W.fish.length < 7) { W.addFish(Lc.pcx - 80 * u, Lc.ptop + 30 * u); W.addFish(Lc.pcx + 60 * u, Lc.ptop + 40 * u); }
    if (W.stars.length < 3 && W.bigCount >= 1) W.addStar();
    // tray gets a fresh set of shells
    W.tray.forEach(function (sl, i) {
      if (sl.sh && !sl.held) { sl.sh = null; sl.refill = 0.4 + i * 0.15; }
    });
    W.enforceShellCap();
    Q.audio.chime();
  };

  W.deliverGift = function (s) {
    const Lc = L(), u = Lc.u;
    const a = s.dirA + R(-0.2, 0.2);
    const p = Q.clampPool(s.sx + Math.cos(a) * s.r * 0.85, s.sy + Math.sin(a) * s.r * 0.85, 60 * u);
    const sh = W.addShell(W.newShell(s.gift));
    sh.x = p[0]; sh.y = p[1]; sh.state = 'floor'; sh.appear = 0; sh.glow = 1.6;
    sh.emptySince = W.t; sh.wait = 1.0; sh.born = W.t;
    W.sparks(p[0], p[1] - 30 * u, 8, 24 * u);
    Q.sand.landMark(p[0], p[1] - 2 * u, W.shellR(sh.size));
    Q.audio.sparkle(3);
    W.enforceShellCap();
  };

  // ---------------- scheduler ----------------
  W.schedule = function (dt) {
    const Lc = L(), u = Lc.u;
    if (W.t >= W.nextSurge) {
      W.nextSurge = W.t + R(6.5, 10.5);
      if (Math.abs(W.t - W.bigAt) > 4) {
        const r = Math.random();
        const s = W.startSurge(r < 0.64 ? 'gap' : (r < 0.82 ? 'left' : 'right'));
        // waves sometimes bring a shell; more often when somebody needs a bigger home
        const tight = W.crabs.some(function (c) { return c.shell && c.s > c.shell.size + 0.04; });
        const floorEmpty = W.shells.filter(function (sh) { return sh.state === 'floor' && !sh.occ; }).length;
        if (!W.firstGiftDone && W.t > 10 && W.userPlaced === 0) {
          s.gift = Q.clamp(W.crabs[0] ? W.crabs[0].shell.size + 0.22 : 1.1, 0.6, 1.45); W.firstGiftDone = true;
        } else if (floorEmpty < 2 && Math.random() < (tight ? 0.6 : 0.3)) {
          const big = W.crabs.reduce(function (m, c) { return Math.max(m, c.shell ? c.shell.size : 0); }, 0.6);
          s.gift = Math.random() < 0.6 ? Q.clamp(big + R(0.08, 0.2), 0.6, 1.45) : R(0.6, 1.1);
        }
      }
    }
    if (W.t >= W.bigAt - 2.6 && !W.bigWarned) {
      W.bigWarned = true;
      W.crabs.forEach(function (c) { c.eyeUp = 1; c.look = 0; });
    }
    if (W.t >= W.bigAt) {
      W.startSurge('big');
      W.bigAt = W.t + R(85, 115);
      W.bigWarned = false;
      W.nextSurge = Math.max(W.nextSurge, W.t + 9);
    }
    W.checkT -= dt;
    if (W.checkT < 0) { W.checkT = 0.4; W.vacancyCheck(); }
    // a starfish appears as the pool gets lively
    if (W.lively >= 6 && W.stars.length < 1) W.addStar();
    if (W.lively >= 10 && W.stars.length < 2) W.addStar();
    const fishWant = Math.min(8, 2 + Math.floor(W.lively / 1.5));
    if (W.fish.length < fishWant && Math.random() < dt * 0.25) W.addFish(Lc.pcx + R(-100, 100) * u, Lc.ptop - 20 * u);
  };

  W.seaTap = function () {
    if (W.seaCool > 0) return false;
    W.seaCool = 2.5;
    W.startSurge('gap');
    return true;
  };

  // ---------------- separation ----------------
  function separate(dt) {
    const u = Q.L.u;
    const objs = [];
    W.crabs.forEach(function (c) { if (c.state !== 'hop' && c.state !== 'held' && c.state !== 'drop' && c.shell) objs.push({ o: c, r: W.shellR(c.shell.size) * 0.95, m: 1, crab: true }); });
    W.shells.forEach(function (s) { if (s.state === 'floor') objs.push({ o: s, r: W.shellR(s.size) * 0.95, m: s.occ ? 3 : 1.5, crab: false }); });
    for (let i = 0; i < objs.length; i++) {
      for (let j = i + 1; j < objs.length; j++) {
        const a = objs[i], b = objs[j];
        // a crab shouldn't push the shell it's inspecting
        if (a.crab && a.o.target === b.o) continue;
        if (b.crab && b.o.target === a.o) continue;
        const dx = b.o.x - a.o.x, dy = (b.o.y - a.o.y) * 1.6;
        const d = Math.hypot(dx, dy) || 0.01;
        const min = a.r + b.r;
        if (d < min) {
          const push = (min - d) * Math.min(1, dt * 3);
          const ma = b.m / (a.m + b.m), mb = a.m / (a.m + b.m);
          a.o.x -= dx / d * push * ma; a.o.y -= dy / d * push * ma * 0.6;
          b.o.x += dx / d * push * mb; b.o.y += dy / d * push * mb * 0.6;
        }
      }
    }
    objs.forEach(function (ob) {
      const p = Q.clampPool(ob.o.x, ob.o.y, Math.max(56 * u, ob.r * 0.95));
      ob.o.x = p[0]; ob.o.y = p[1];
    });
  }

  // ---------------- fish & stars update ----------------
  function updateFish(f, dt) {
    const Lc = L(), u = Lc.u;
    f.t += dt * (6 + Math.hypot(f.vx, f.vy) / (8 * u));
    f.wt -= dt;
    if (f.wt < 0 || Q.dist(f.x, f.y, f.wx, f.wy) < 20 * u) {
      // school loosely around the first fish
      const lead = W.fish[0];
      if (lead !== f && Math.random() < 0.7) { f.wx = lead.x + R(-60, 60) * u; f.wy = lead.y + R(-40, 40) * u; }
      else { const p = Q.randPool(60 * u); f.wx = p[0]; f.wy = p[1]; }
      f.wt = R(2, 5);
    }
    const dx = f.wx - f.x, dy = f.wy - f.y, d = Math.hypot(dx, dy) || 1;
    const sp = (f.flee > 0 ? 160 : 45) * u;
    f.vx += (dx / d * sp - f.vx) * dt * 1.5;
    f.vy += (dy / d * sp - f.vy) * dt * 1.5;
    f.flee = Math.max(0, f.flee - dt);
    f.x += f.vx * dt; f.y += f.vy * dt;
    const p = Q.clampPool(f.x, f.y, 20 * u); f.x = p[0]; f.y = p[1];
    if (Math.abs(f.vx) > 3) f.dir = f.vx > 0 ? 1 : -1;
  }
  W.scareFish = function (x, y) {
    const u = Q.L.u;
    W.fish.forEach(function (f) {
      const d = Q.dist(x, y, f.x, f.y);
      if (d < 180 * u) {
        const a = Math.atan2(f.y - y, f.x - x);
        f.wx = f.x + Math.cos(a) * 200 * u; f.wy = f.y + Math.sin(a) * 160 * u; f.flee = 0.8; f.wt = 1.2;
      }
    });
  };

  // ---------------- main update ----------------
  W.update = function (dt) {
    W.t += dt;
    W.seaCool = Math.max(0, W.seaCool - dt);
    W.schedule(dt);
    for (let i = W.surges.length - 1; i >= 0; i--) { W.updateSurge(W.surges[i], dt); if (W.surges[i].dead) W.surges.splice(i, 1); }
    W.crabs.forEach(function (c) { W.updateCrab(c, dt); });
    for (let i = W.creatures.length - 1; i >= 0; i--) {
      const cr = W.creatures[i];
      W.updateCreature(cr, dt);
      if (cr.dead) W.creatures.splice(i, 1);
    }
    for (let i = W.shells.length - 1; i >= 0; i--) {
      const sh = W.shells[i];
      sh.appear = Math.min(1, sh.appear + dt * 2.5);
      W.updateShell(sh, dt);
      if (sh.dead) W.shells.splice(i, 1);
    }
    separate(dt);
    W.fish.forEach(function (f) { updateFish(f, dt); });
    W.stars.forEach(function (s) {
      s.t += dt; s.appear = Math.min(1, s.appear + dt * 0.5);
      s.rot += s.vr * dt; s.x += s.vx * dt; s.y += s.vy * dt;
      if (Math.random() < dt * 0.05) { s.vx = R(-3, 3) * Q.L.u; s.vy = R(-2, 2) * Q.L.u; }
      const p = Q.clampPool(s.x, s.y, 50 * Q.L.u); s.x = p[0]; s.y = p[1];
    });
    // tray
    W.tray.forEach(function (sl) {
      sl.wig = Math.max(0, sl.wig - dt);
      if (!sl.sh && !sl.held) {
        sl.refill -= dt;
        if (sl.refill <= 0) {
          sl.sh = W.newShell(traySize()); sl.sh.state = 'tray'; sl.sh.dir = Math.random() < 0.5 ? -1 : 1;
          sl.pop = 0;
          const u = Q.L.u;
          for (let i = 0; i < 8; i++) W.part('grain', sl.x + R(-20, 20) * u, sl.y - 5 * u, { vx: R(-60, 60) * u, vy: R(-160, -60) * u, max: R(0.4, 0.7), s: R(2, 3.5) * u, g: 500 * u, y0: sl.y + 4 * u, col: '#e3cfa0' });
          if (W.t > 1) Q.audio.pop();
        }
      }
      sl.pop = Math.min(1, sl.pop + dt * 2.2);
    });
    // particles
    for (let i = W.parts.length - 1; i >= 0; i--) {
      const p = W.parts[i];
      p.life += dt;
      if (p.g) { p.vy += p.g * dt; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.type === 'bubble') { p.vx += Math.sin(p.life * 8 + p.rot) * 20 * Q.L.u * dt; }
      if (p.type === 'heart' || p.type === 'spark') { p.vx *= 1 - dt * 2; p.vy *= 1 - dt * 1.5; }
      if ((p.type === 'drop' || p.type === 'grain') && p.y > p.y0 && p.vy > 0) { p.life = p.max; }
      if (p.life >= p.max) W.parts.splice(i, 1);
    }
    // liveliness
    W.lively = W.crabs.length + W.creatures.filter(function (c) { return c.state === 'home' || c.state === 'out'; }).length;
    Q.sand.updatePuffs(dt);
    Q.sand.updateWet(dt);
  };
})(window.Q6);
