'use strict';
// =====================================================================
//  q05 バスボムの泡走り — ゲーム本体
// =====================================================================
(function () {
  const TAU = Math.PI * 2;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const sstep = (a, b, x) => { let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeBack = (t) => { t = clamp(t, 0, 1); const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
  const hsla = (h, s, l, a) => `hsla(${h},${s}%,${l}%,${a})`;

  // ------------------------------------------------------------ canvases
  const cvBg = document.getElementById('bg');
  const cvSt = document.getElementById('stain');
  const cvGl = document.getElementById('gl');
  const cvFx = document.getElementById('fx');
  const bgx = cvBg.getContext('2d');
  const stx = cvSt.getContext('2d');
  const fx = cvFx.getContext('2d');
  const glOK = Water.init(cvGl);
  if (!glOK) cvGl.style.display = 'none';

  let W = 1, H = 1, DPR = 1, GLDPR = 1, quality = 1;
  let LAY = null;
  let SPR = {};

  // ------------------------------------------------------------ state
  const S = {
    T: 0, phase: 'clear', bloomT: 0, milk: 0, clear: 1,
    milkFront: { x: 0, y: 0, r: 0, soft: 60 },
    bombs: [], flying: [], shards: [], items: [], bubbles: [],
    fizz: [], drops: [], air: [], steam: [], sparks: [], rings: [], rimFoam: [], drips: [],
    slots: [], eddies: [],
    lastInput: -999, everTouched: false, demoDone: false, lastAuto: -999,
    cracks: 0, swirlDir: 1, foamTimer: 0, bubbleTimer: 2, nextWig: 3, bumpT: 0,
    palCount: 0,
  };
  window.__q05 = { S };

  // ------------------------------------------------------------ layout
  function layout() {
    W = Math.max(320, window.innerWidth); H = Math.max(320, window.innerHeight);
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    GLDPR = Math.min(window.devicePixelRatio || 1, quality >= 1 ? 1.5 : 1.0);
    const land = W >= H * 1.05;
    const L = { W, H, land };
    let Rx, Ry, cx, cy;
    if (land) {
      Rx = Math.min(W * 0.355, (H * 0.94 / 2.15) / 0.82);
      Ry = Rx * 0.82;
      cx = W - W * 0.022 - Rx * 1.13;
      cy = H * 0.03 + Ry + (H * 0.94 - Ry * 2.15) * 0.5;
    } else {
      Rx = Math.min(W * 0.40, H * 0.34);
      Ry = Rx * 0.82;
      cx = W * 0.5;
      cy = H * 0.05 + Ry;
    }
    const wallH = Ry * 0.15;
    const rt = Rx * 0.04;
    L.tub = { cx, cy, Rx, Ry, wallH, rt };
    L.rimIn = { cx, cy, ax: Rx - rt, ay: Ry - rt * 0.82 };
    L.water = { cx, cy: cy + Ry * 0.06, ax: L.rimIn.ax * 0.985, ay: L.rimIn.ay * 0.935 };
    L.play = { cx, cy: L.water.cy - L.water.ay * 0.02, ax: L.water.ax * 0.985, ay: L.water.ay * 0.955 };
    // かご
    let bx, by, bw;
    if (land) {
      const free = cx - Rx;
      bw = Math.min(free * 0.86, W * 0.21, H * 0.32);
      bx = free * 0.5; by = H * 0.70;
      L.towel = { x: free * 0.08, y: H * 0.07, w: Math.min(free * 0.84, W * 0.2), h: Math.min(H * 0.2, free * 0.62) };
    } else {
      bw = Math.min(W * 0.4, H * 0.22);
      bx = W * 0.3; by = H * 0.86;
      L.towel = { x: W * 0.6, y: H * 0.8, w: W * 0.3, h: H * 0.12 };
    }
    const rx = bw / 2, ry = bw * 0.27;
    const oy = by - bw * 0.28;
    L.basket = { x: bx, oy, rx, ry, by: by + bw * 0.25, brx: rx * 0.84 };
    const rb = rx * 0.40;
    L.rb = rb;
    L.slots = [
      { x: bx, y: oy - ry * 0.35, back: true },
      { x: bx - rx * 0.46, y: oy + ry * 0.42 },
      { x: bx + rx * 0.46, y: oy + ry * 0.42 },
    ];
    L.r0 = clamp(Math.min(L.water.ax, L.water.ay) * 0.118, 24, 54);
    L.itemS = L.r0 * 0.6;
    LAY = L;

    for (const c of [cvBg, cvSt, cvFx]) {
      c.width = Math.round(W * DPR); c.height = Math.round(H * DPR);
      c.style.width = W + 'px'; c.style.height = H + 'px';
    }
    bgx.setTransform(DPR, 0, 0, DPR, 0, 0);
    Art.drawBackground(bgx, L);
    stx.setTransform(DPR, 0, 0, DPR, 0, 0);
    fx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (glOK) Water.setLayout({ W, H, dpr: GLDPR, water: L.water, rim: L.rimIn, quality });
    makeSprites();
    // かごのスロット
    if (!S.slots.length) {
      for (let i = 0; i < 3; i++) S.slots.push(newSlot(i, 0));
    } else {
      S.slots.forEach((s, i) => { if (s.pal) s.sprite = bombSpriteFor(s.pal, s.seed); });
    }
    if (!S.eddies.length) {
      for (let i = 0; i < 2; i++) S.eddies.push({ x: L.play.cx + rnd(-0.3, 0.3) * L.play.ax, y: L.play.cy + rnd(-0.3, 0.3) * L.play.ay, th: rnd(0, TAU), turn: 0 });
    }
  }

  const spriteCache = new Map();
  function bombSpriteFor(pal, seed) {
    const key = pal.id + ':' + seed + ':' + Math.round(LAY.rb) + ':' + DPR;
    if (!spriteCache.has(key)) spriteCache.set(key, Art.bombSprite(pal, LAY.rb, DPR, seed));
    return spriteCache.get(key);
  }
  const itemCache = new Map();
  function itemSpriteFor(type, seed) {
    const key = type + ':' + seed + ':' + Math.round(LAY.itemS) + ':' + DPR;
    if (!itemCache.has(key)) itemCache.set(key, Art.itemSprite(type, LAY.itemS * (Art.ITEM_SIZE[type] || 1), DPR, seed));
    return itemCache.get(key);
  }
  function makeSprites() {
    spriteCache.clear(); itemCache.clear();
    SPR.foam = Art.foamBall(DPR);
    SPR.puff = Art.softPuff(DPR);
    SPR.spark = Art.sparkle(DPR);
    SPR.tiny = Art.tinyBubble(DPR);
    SPR.air = Art.airBubble(DPR);
    SPR.basketFront = Art.basketFront(LAY, DPR);
    S.items.forEach((it) => { it.sprite = itemSpriteFor(it.type, it.seed); });
    S.bombs.forEach((b) => { b.sprite = bombSpriteFor(b.pal, b.seed); });
    S.flying.forEach((b) => { b.sprite = bombSpriteFor(b.pal, b.seed); });
    S.shards.forEach((b) => { b.sprite = bombSpriteFor(b.pal, b.seed); });
  }

  // ------------------------------------------------------------ geometry helpers
  function ellE(x, y, E, m) { const dx = (x - E.cx) / (E.ax - (m || 0)), dy = (y - E.cy) / (E.ay - (m || 0)); return dx * dx + dy * dy; }
  function inPlay(x, y, m) { return ellE(x, y, LAY.play, m) <= 1; }
  function clampToPlay(p, m) {
    const E = LAY.play;
    const e = ellE(p.x, p.y, E, m);
    if (e > 1) {
      const k = 1 / Math.sqrt(e);
      p.x = E.cx + (p.x - E.cx) * k; p.y = E.cy + (p.y - E.cy) * k;
      return true;
    }
    return false;
  }
  function wallNormal(x, y, m) {
    const E = LAY.play;
    const ax = E.ax - m, ay = E.ay - m;
    let nx = (x - E.cx) / (ax * ax), ny = (y - E.cy) / (ay * ay);
    const l = Math.hypot(nx, ny) || 1;
    return [nx / l, ny / l];
  }
  function randomInPlay(k) {
    const E = LAY.play; k = k || 0.8;
    const a = rnd(0, TAU), r = Math.sqrt(Math.random()) * k;
    return { x: E.cx + Math.cos(a) * E.ax * r, y: E.cy + Math.sin(a) * E.ay * r };
  }
  function onRim(a, k) {
    const E = LAY.play;
    return { x: E.cx + Math.cos(a) * E.ax * k, y: E.cy + Math.sin(a) * E.ay * k };
  }

  // ------------------------------------------------------------ dye helpers
  function dye(x, y, r, amt, hueDeg, milk) {
    if (!glOK) { fbDye(x, y, r, amt, hueDeg); return; }
    const h = hueDeg * Math.PI / 180;
    Water.splat('dye', x, y, r, 0, amt, amt * Math.cos(h), amt * Math.sin(h), milk || 0);
  }
  function milkSplat(x, y, r, m) { if (glOK) Water.splat('dye', x, y, r, 0, 0, 0, 0, m); }
  function foam(x, y, r, amt) { if (glOK) Water.splat('aux', x, y, r, 0, amt, 0, 0, 0); }
  function foamClear(x, y, r, k) { if (glOK) Water.splat('aux', x, y, r, 6, k, k, k, k); }
  function ripple(x, y, r, amp) { if (glOK) Water.splat('rip', x, y, r, 0, -amp, -amp, 0, 0); }
  function pushV(x, y, r, vx, vy) { if (glOK) Water.push(x, y, r, vx, vy); }
  function radialV(x, y, r, pxs) { if (glOK) Water.splat('vel', x, y, r, 2, Water.pxToVel(pxs, 0)[0], 0, 0, 0); }
  function swirlV(x, y, r, pxs) { if (glOK) Water.splat('vel', x, y, r, 3, Water.pxToVel(pxs, 0)[0], 0, 0, 0); }
  function flow(x, y) { return glOK ? Water.sample(x, y) : { vx: 0, vy: 0, foam: 0, dye: 0 }; }

  // ------------------------------------------------------------ fallback (WebGL なし)
  let fbCanvas = null, fbx = null;
  function fbDye(x, y, r, amt, h) {
    if (!fbCanvas) { fbCanvas = document.createElement('canvas'); fbx = fbCanvas.getContext('2d'); }
    if (fbCanvas.width !== Math.round(W)) { fbCanvas.width = Math.round(W); fbCanvas.height = Math.round(H); }
    const g = fbx.createRadialGradient(x, y, 0, x, y, r * 1.4);
    g.addColorStop(0, hsla(h, 85, 62, Math.min(0.5, amt * 0.6)));
    g.addColorStop(1, hsla(h, 85, 62, 0));
    fbx.fillStyle = g; fbx.beginPath(); fbx.arc(x, y, r * 1.4, 0, TAU); fbx.fill();
  }

  // ------------------------------------------------------------ basket
  function newPal() {
    // 最初の2つは「いちご」「うみ」、あとはかぶらないように
    const P = Art.PALS;
    S.palCount++;
    const used = S.slots.filter((s) => s && s.pal).map((s) => s.pal.id);
    let cand = P.filter((p) => used.indexOf(p.id) < 0);
    if (S.palCount === 1) return P[5];
    if (S.palCount === 2) return P[0];
    if (S.palCount === 3) return P[1];
    return pick(cand.length ? cand : P);
  }
  function newSlot(i, delay) {
    const pal = newPal();
    const seed = 1 + ((Math.random() * 4) | 0);
    return { i, pal, seed, sprite: bombSpriteFor(pal, seed), state: delay > 0 ? 'wait' : 'idle', wait: delay || 0, pop: delay > 0 ? 0 : 1, wig: 0, wigT: 0 };
  }
  function updateBasket(dt) {
    S.slots.forEach((s, i) => {
      if (s.state === 'empty') {
        s.wait -= dt;
        if (s.wait <= 0) { S.slots[i] = newSlot(i, 0); S.slots[i].pop = 0; S.slots[i].state = 'idle'; Snd.hop(); }
      } else {
        s.pop = Math.min(1, s.pop + dt * 2.2);
        if (s.wig > 0) { s.wigT += dt; if (s.wigT > 0.7) { s.wig = 0; s.wigT = 0; } }
      }
    });
    // さそう：ときどき ぴょこん
    if (S.T > S.nextWig) {
      S.nextWig = S.T + (S.T - S.lastInput > 6 ? rnd(2.2, 3.2) : rnd(6, 9));
      const c = S.slots.filter((s) => s.state === 'idle');
      if (c.length) { const s = pick(c); s.wig = 1; s.wigT = 0; }
    }
  }
  function slotPos(i) {
    const p = LAY.slots[i], s = S.slots[i];
    let y = p.y;
    if (s && s.wig) y -= Math.sin(clamp(s.wigT / 0.7, 0, 1) * Math.PI) * LAY.rb * 0.45;
    return { x: p.x, y };
  }
  function hitBasket(x, y) {
    let best = -1, bd = 1e9;
    S.slots.forEach((s, i) => {
      if (s.state !== 'idle') return;
      const p = slotPos(i);
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < LAY.rb * 1.45 && d < bd) { bd = d; best = i; }
    });
    if (best < 0) {
      // かごのどこでも、いちばん近いバスボム
      const B = LAY.basket;
      if (Math.abs(x - B.x) < B.rx * 1.1 && y > B.oy - B.ry * 2.2 && y < B.by + B.ry) {
        S.slots.forEach((s, i) => {
          if (s.state !== 'idle') return;
          const p = slotPos(i); const d = Math.hypot(x - p.x, y - p.y);
          if (d < bd) { bd = d; best = i; }
        });
      }
    }
    return best;
  }
  function takeSlot(i) {
    const s = S.slots[i];
    s.state = 'empty'; s.wait = 1.1;
    return { pal: s.pal, seed: s.seed, sprite: s.sprite };
  }
  function activeBombs() { return S.bombs.length + S.flying.length; }
  const MAX_BOMBS = 6;

  // ------------------------------------------------------------ throw / fly
  function throwFromSlot(i, tx, ty, auto) {
    const p = slotPos(i);
    const b = takeSlot(i);
    const t = { x: tx, y: ty };
    clampToPlay(t, LAY.r0 * 1.2);
    S.flying.push({ ...b, x0: p.x, y0: p.y, x1: t.x, y1: t.y, t: 0, dur: auto ? 0.85 : 0.6, x: p.x, y: p.y, z: 0, scale: 1, rot: 0, mode: 'arc' });
    Snd.hop();
  }
  function firstIdleSlot(nearX, nearY) {
    let best = -1, bd = 1e9;
    S.slots.forEach((s, i) => {
      if (s.state !== 'idle') return;
      const p = LAY.slots[i]; const d = nearX === undefined ? i : Math.hypot(nearX - p.x, nearY - p.y);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }
  function autoThrow() {
    const i = firstIdleSlot();
    if (i < 0) return false;
    const t = randomInPlay(0.45);
    throwFromSlot(i, t.x, t.y, true);
    S.lastAuto = S.T;
    return true;
  }
  function updateFlying(dt) {
    for (let k = S.flying.length - 1; k >= 0; k--) {
      const f = S.flying[k];
      if (f.mode === 'carry') continue;
      f.t += dt;
      const u = clamp(f.t / f.dur, 0, 1);
      const e = u * u * (3 - 2 * u);
      f.x = lerp(f.x0, f.x1, e); f.y = lerp(f.y0, f.y1, e);
      const hgt = f.mode === 'arc' ? Math.min(H * 0.22, Math.hypot(f.x1 - f.x0, f.y1 - f.y0) * 0.35) : (f.mode === 'drop' ? LAY.r0 * 1.6 : H * 0.12);
      f.z = f.mode === 'drop' ? (1 - u) * (1 - u) * hgt : Math.sin(u * Math.PI) * hgt;
      f.rot += dt * 3;
      if (u >= 1) {
        S.flying.splice(k, 1);
        if (f.mode === 'back') {
          let i = (S.slots[f.slot] && S.slots[f.slot].state === 'empty') ? f.slot : S.slots.findIndex((s) => s.state === 'empty');
          if (i >= 0) { S.slots[i] = { i, pal: f.pal, seed: f.seed, sprite: f.sprite, state: 'idle', wait: 0, pop: 0.6, wig: 0, wigT: 0 }; }
        } else {
          land(f);
        }
      }
    }
  }

  // ------------------------------------------------------------ bombs
  let bombId = 0;
  function land(f) {
    const L = LAY;
    const b = {
      id: ++bombId, pal: f.pal, seed: f.seed, sprite: f.sprite,
      x: f.x1, y: f.y1, vx: 0, vy: 0, th: rnd(0, TAU), turn: 0, spin: rnd(-2, 2), rot: f.rot || 0,
      r0: L.r0, r: L.r0, t: 0, life: S.cracks === 0 && S.bombs.length === 0 && S.phase === 'clear' ? 11.5 : rnd(14, 18),
      speed: L.r0 * rnd(5.2, 6.6), state: 'run', crackT: 0, hue: 0, hueT: rnd(0, 10), nextBubble: rnd(1.8, 3), wobble: [],
      cracks: null,
    };
    for (let i = 0; i < 20; i++) b.wobble.push(rnd(0, TAU));
    S.bombs.push(b);
    const r0 = L.r0;
    ripple(b.x, b.y, r0 * 1.1, 2.2);
    radialV(b.x, b.y, r0 * 2.4, 260);
    dye(b.x, b.y, r0 * 1.1, 0.9, bombHue(b, 0));
    foam(b.x, b.y, r0 * 1.2, 0.5);
    splashDrops(b.x, b.y, 16, r0, bombHue(b, 0), 0.5);
    Snd.plop(1);
    if (S.phase !== 'bloom') Snd.playLandSfx();
  }
  function bombHue(b, t) {
    const pal = b.pal;
    if (!pal.trail) return (b.hueT * 75) % 360;
    const n = pal.trail.length;
    const u = (b.hueT * 0.45) % n;
    const i = Math.floor(u), f = u - i;
    let h0 = pal.trail[i], h1 = pal.trail[(i + 1) % n];
    let d = h1 - h0; if (d > 180) d -= 360; if (d < -180) d += 360;
    return (h0 + d * sstep(0, 1, f) + 360) % 360;
  }
  function updateBombs(dt) {
    const L = LAY;
    let fizzSum = 0;
    for (let k = S.bombs.length - 1; k >= 0; k--) {
      const b = S.bombs[k];
      b.t += dt; b.hueT += dt;
      for (let i = 0; i < b.wobble.length; i++) b.wobble[i] += dt * rnd(0.5, 3);
      const fl = flow(b.x, b.y);
      if (b.state === 'run') {
        const Lf = b.life;
        const fz = sstep(0.15, 1.0, b.t) * (1 - 0.45 * sstep(Lf * 0.65, Lf, b.t));
        b.fz = fz;
        fizzSum += fz;
        b.turn += (rnd(-1, 1) * 4.0 - b.turn * 1.2) * dt * 2.0;
        if (Math.random() < dt * 0.5) b.turn += rnd(-3, 3);
        b.th += b.turn * dt;
        const sp = b.speed * fz * (0.85 + 0.25 * Math.sin(b.t * 2.3 + b.id));
        const k2 = Math.min(1, dt * 2.6);
        b.vx += (Math.cos(b.th) * sp + fl.vx * 0.5 - b.vx) * k2;
        b.vy += (Math.sin(b.th) * sp + fl.vy * 0.5 - b.vy) * k2;
        b.spin += (b.turn * 0.8 - b.spin) * dt * 1.5;
        b.r = b.r0 * (1 - 0.30 * Math.pow(clamp(b.t / Lf, 0, 1), 1.25));
        emitTrail(b, fz, dt);
        if (b.t >= Lf) { b.state = 'crack'; b.crackT = 0; b.cracks = makeCracks(); Snd.bump(); }
      } else if (b.state === 'crack') {
        b.crackT += dt;
        b.vx *= Math.exp(-dt * 5); b.vy *= Math.exp(-dt * 5);
        b.vx += fl.vx * dt; b.vy += fl.vy * dt;
        b.fz = 0.4; fizzSum += 0.4;
        emitTrail(b, 0.35, dt);
        if (b.crackT > 0.9) { S.bombs.splice(k, 1); split(b); continue; }
      }
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.rot += b.spin * dt;
      // 壁
      const m = b.r * 0.95;
      if (ellE(b.x, b.y, L.play, m) > 1) {
        const n = wallNormal(b.x, b.y, m);
        const p = { x: b.x, y: b.y }; clampToPlay(p, m); b.x = p.x; b.y = p.y;
        const vn = b.vx * n[0] + b.vy * n[1];
        if (vn > 0) {
          b.vx -= 2 * vn * n[0]; b.vy -= 2 * vn * n[1];
          b.th = Math.atan2(b.vy, b.vx) + rnd(-0.6, 0.6);
          b.spin += rnd(-3, 3);
          if (vn > 40) {
            if (S.T - S.bumpT > 0.12) { Snd.bump(); S.bumpT = S.T; }
            wallStain(b.x + n[0] * b.r, b.y + n[1] * b.r, bombHue(b), n);
            ripple(b.x + n[0] * b.r, b.y + n[1] * b.r, b.r * 0.6, 0.8);
            if (Math.random() < 0.7) splashDrops(b.x + n[0] * b.r, b.y + n[1] * b.r, 5, b.r * 0.6, bombHue(b), 0.8, n);
          }
        }
      }
      // ほかのバスボム
      for (let j = 0; j < S.bombs.length; j++) {
        const o = S.bombs[j]; if (o === b) continue;
        const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy), md = (o.r + b.r) * 0.95;
        if (d < md && d > 0.01) {
          const nx = dx / d, ny = dy / d, push = (md - d) * 0.5;
          b.x -= nx * push; b.y -= ny * push; o.x += nx * push; o.y += ny * push;
          const rv = (o.vx - b.vx) * nx + (o.vy - b.vy) * ny;
          if (rv < 0) { b.vx += rv * nx; b.vy += rv * ny; o.vx -= rv * nx; o.vy -= rv * ny; if (S.T - S.bumpT > 0.15) { Snd.bump(); S.bumpT = S.T; } }
          b.th = Math.atan2(-ny, -nx) + rnd(-0.8, 0.8); o.th = Math.atan2(ny, nx) + rnd(-0.8, 0.8);
        }
      }
      // シャボン玉にぶつかったら はじく
      for (const bb of S.bubbles) {
        if (bb.pop >= 0 || bb.t < 0.6) continue;
        if (Math.hypot(bb.x - b.x, bb.y - b.y) < bb.r * 0.8 + b.r * 0.6) startPop(bb);
      }
    }
    Snd.fizz(Math.min(1.6, fizzSum * 0.6 + S.shards.length * 0.08));
  }

  function emitTrail(b, fz, dt) {
    const c = Math.cos(b.th), s = Math.sin(b.th);
    const sp = Math.hypot(b.vx, b.vy);
    const bx = b.x - (sp > 1 ? b.vx / sp : c) * b.r * 0.55, by = b.y - (sp > 1 ? b.vy / sp : s) * b.r * 0.55;
    const h = bombHue(b);
    const dk = S.phase === 'clear' ? 1 : 0.7;
    dye(bx, by, b.r * 1.15, (fz * dt * 2.6 + dt * 0.15) * dk, h, 0);
    if (Math.random() < 0.3) dye(bx, by, b.r * 1.9, fz * dt * 2.0 * dk, (h + (Math.random() < 0.5 ? 45 : -45) + 360) % 360, 0);
    // 水をひっぱる + ゆらゆら（カルマン渦のように）
    pushV(b.x, b.y, b.r * 1.5, b.vx * 3.2 * dt, b.vy * 3.2 * dt);
    const side = Math.sin(b.t * 8 + b.id) * sp * 2.6 * dt;
    const nx = sp > 1 ? -b.vy / sp : -s, ny = sp > 1 ? b.vx / sp : c;
    pushV(bx, by, b.r * 1.1, nx * side, ny * side);
    foam(bx, by, b.r * 0.75, fz * dt * 1.8);
    foam(b.x, b.y, b.r * 1.15, fz * dt * 0.8);
    if (Math.random() < 0.5) ripple(b.x + c * b.r, b.y + s * b.r, b.r * 0.45, 0.10 * fz);
    // しゅわしゅわの粒
    const n = fz * dt * 70;
    for (let i = 0; i < n || Math.random() < n - i; i++) {
      if (S.fizz.length > 420) break;
      const a = Math.atan2(-(b.vy || s), -(b.vx || c)) + rnd(-1.6, 1.6);
      const rr = b.r * rnd(0.85, 1.15);
      S.fizz.push({ x: b.x + Math.cos(a) * rr, y: b.y + Math.sin(a) * rr, vx: Math.cos(a) * rnd(10, 40) + b.vx * 0.15, vy: Math.sin(a) * rnd(10, 40) + b.vy * 0.15, t: 0, life: rnd(0.35, 1.0), r: rnd(1.4, 4.2) });
      if (i > 12) break;
    }
    // ときどき シャボン玉を吐き出す
    b.nextBubble -= dt * fz;
    if (b.nextBubble <= 0) {
      b.nextBubble = rnd(2.4, 4.2);
      spawnBubble(bx - c * b.r * 0.3, by - s * b.r * 0.3, rnd(14, 26) * LAY.r0 / 34, rnd(1.4, 2.2), rnd(1.6, 3.2), bombHue(b));
    }
  }

  function makeCracks() {
    const cr = [];
    const n = 3;
    const a0 = rnd(0, TAU);
    for (let i = 0; i < n; i++) {
      const a = a0 + i * TAU / n + rnd(-0.3, 0.3);
      const pts = [[0, 0]];
      let r = 0, aa = a;
      for (let k = 1; k <= 5; k++) { r = k / 5; aa += rnd(-0.35, 0.35); pts.push([Math.cos(aa) * r, Math.sin(aa) * r]); }
      cr.push({ a, pts });
    }
    return cr;
  }

  // ------------------------------------------------------------ split: 芯が割れる
  function split(b) {
    const L = LAY;
    const x = b.x, y = b.y, r = b.r;
    Snd.crack();
    if (S.phase !== 'clear') Snd.playSplitSfx();
    setTimeout(() => Snd.twinkle(5, 76), 120);
    S.cracks++;
    // かけら
    const a0 = b.cracks ? b.cracks[0].a : rnd(0, TAU);
    for (let i = 0; i < 3; i++) {
      const s0 = a0 + i * TAU / 3, s1 = a0 + (i + 1) * TAU / 3;
      const mid = (s0 + s1) / 2;
      S.shards.push({ pal: b.pal, seed: b.seed, sprite: b.sprite, x, y, vx: Math.cos(mid) * rnd(50, 80), vy: Math.sin(mid) * rnd(50, 80), rot: b.rot, vrot: rnd(-1.5, 1.5), s0: s0 - b.rot, s1: s1 - b.rot, r, r0: b.r0, t: 0, life: rnd(2.4, 3.2), hueT: b.hueT, th: mid, wobble: b.wobble });
    }
    // 花や貝
    const types = b.pal.items;
    const n = (S.cracks === 1 ? 7 : 5) + ((Math.random() * 2) | 0);
    for (let i = 0; i < n; i++) {
      const type = types[i % types.length];
      const a = rnd(0, TAU), sp = rnd(70, 150);
      const seed = (Math.random() * 8) | 0;
      S.items.push({
        type, seed, sprite: itemSpriteFor(type, seed),
        x: x + Math.cos(a) * r * 0.2, y: y + Math.sin(a) * r * 0.2, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        rot: rnd(0, TAU), vrot: rnd(-2, 2), born: S.T + i * 0.06, sink: -1, bob: rnd(0, TAU),
        rad: L.itemS * (Art.ITEM_SIZE[type] || 1),
      });
    }
    // 古いものから ゆっくり沈める
    const alive = S.items.filter((it) => it.sink < 0);
    if (alive.length > 54) {
      alive.sort((p, q) => p.born - q.born);
      for (let i = 0; i < alive.length - 54; i++) alive[i].sink = S.T;
    }
    // 色の花火 + ミルク + 泡
    const h0 = rnd(0, TAU);
    if (glOK) {
      Water.splat('dye', x, y, r * 3.2, 4, S.phase === 'clear' ? 1.2 : 0.9, h0, 6, 0.0);
      Water.splat('dye', x, y, r * 2.2, 1, 0.9, h0 + 1, Water.phys(r * 0.5), 0.3);
    } else { for (let i = 0; i < 6; i++) fbDye(x + Math.cos(i) * r, y + Math.sin(i) * r, r * 1.5, 0.8, i * 60); }
    milkSplat(x, y, r * 2.6, 0.9);
    radialV(x, y, r * 3.0, 420);
    foam(x, y, r * 2.0, 1.2);
    if (glOK) Water.splat('aux', x, y, r * 2.4, 5, 0.9, 0, 0, 0);
    ripple(x, y, r * 1.4, 2.6);
    for (let i = 0; i < 14; i++) S.sparks.push({ x: x + rnd(-r, r) * 1.6, y: y + rnd(-r, r) * 1.6, t: -i * 0.03, life: rnd(0.6, 1.1), s: rnd(10, 22) });
    // 芯からシャボン玉がふくらむ
    const nb = S.cracks === 1 ? 3 : 2;
    for (let i = 0; i < nb; i++) {
      const a = rnd(0, TAU);
      spawnBubble(x + Math.cos(a) * r * 1.4, y + Math.sin(a) * r * 1.4, rnd(48, 78) * L.r0 / 34, rnd(3.5, 5.5), rnd(2.5, 5), rnd(0, 360));
    }
    for (let i = 0; i < 6; i++) S.air.push(newAir(x + rnd(-r, r), y + rnd(-r, r), rnd(6, 13)));
    if (S.phase === 'clear') startBloom(x, y);
  }

  function updateShards(dt) {
    for (let k = S.shards.length - 1; k >= 0; k--) {
      const s = S.shards[k];
      s.t += dt; s.hueT += dt;
      const fl = flow(s.x, s.y);
      s.vx += (fl.vx - s.vx) * Math.min(1, dt * 1.5); s.vy += (fl.vy - s.vy) * Math.min(1, dt * 1.5);
      s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.vrot * dt;
      const p = { x: s.x, y: s.y }; clampToPlay(p, s.r * 0.6); s.x = p.x; s.y = p.y;
      const u = s.t / s.life;
      if (Math.random() < 0.6) dye(s.x, s.y, s.r * 0.6, dt * 2.0 * (1 - u), bombHue(s), 0.02);
      foam(s.x, s.y, s.r * 0.7, dt * 1.2 * (1 - u));
      if (S.fizz.length < 420 && Math.random() < 0.8) {
        const a = rnd(0, TAU);
        S.fizz.push({ x: s.x + Math.cos(a) * s.r * 0.5, y: s.y + Math.sin(a) * s.r * 0.5, vx: Math.cos(a) * 20, vy: Math.sin(a) * 20, t: 0, life: rnd(0.3, 0.7), r: rnd(1.2, 3) });
      }
      if (s.t >= s.life) { S.shards.splice(k, 1); foam(s.x, s.y, s.r, 0.3); }
    }
  }

  // ------------------------------------------------------------ items
  function updateItems(dt) {
    const L = LAY;
    const its = S.items;
    for (let k = its.length - 1; k >= 0; k--) {
      const it = its[k];
      if (S.T < it.born) continue;
      const fl = flow(it.x, it.y);
      const kk = Math.min(1, dt * 1.6);
      it.vx += (fl.vx * 0.95 - it.vx) * kk; it.vy += (fl.vy * 0.95 - it.vy) * kk;
      it.x += it.vx * dt; it.y += it.vy * dt;
      it.vrot += ((fl.vx * 0.002) - it.vrot) * dt * 0.5;
      it.rot += it.vrot * dt;
      const m = it.rad * 0.9;
      const ee = ellE(it.x, it.y, L.play, m);
      if (ee > 0.7) { it.vx -= (it.x - L.play.cx) / L.play.ax * 22 * dt * (ee - 0.7) * 3; it.vy -= (it.y - L.play.cy) / L.play.ay * 22 * dt * (ee - 0.7) * 3; }
      if (ee > 1) {
        const n = wallNormal(it.x, it.y, m);
        const p = { x: it.x, y: it.y }; clampToPlay(p, m); it.x = p.x; it.y = p.y;
        const vn = it.vx * n[0] + it.vy * n[1];
        if (vn > 0) { it.vx -= 1.5 * vn * n[0]; it.vy -= 1.5 * vn * n[1]; }
      }
      if (it.sink >= 0 && S.T - it.sink > 9) its.splice(k, 1);
    }
    // ぶつかりあい（軽く）
    for (let i = 0; i < its.length; i++) {
      const a = its[i];
      for (let j = i + 1; j < its.length; j++) {
        const b = its[j];
        const dx = b.x - a.x, dy = b.y - a.y, md = (a.rad + b.rad) * 0.8;
        if (Math.abs(dx) > md || Math.abs(dy) > md) continue;
        const d = Math.hypot(dx, dy);
        if (d < md && d > 0.01) {
          const push = (md - d) * 0.25, nx = dx / d, ny = dy / d;
          a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
        }
      }
      for (const b of S.bombs) {
        const dx = a.x - b.x, dy = a.y - b.y, md = a.rad * 0.7 + b.r;
        const d = Math.hypot(dx, dy);
        if (d < md && d > 0.01) { a.x += dx / d * (md - d) * 0.6; a.y += dy / d * (md - d) * 0.6; a.vx += dx / d * 40; a.vy += dy / d * 40; a.vrot += rnd(-1, 1); }
      }
    }
  }

  // ------------------------------------------------------------ bubbles（ふくらんで はじける）
  function spawnBubble(x, y, rMax, growT, hold, hue) {
    if (S.bubbles.length >= 12) return null;
    const p = { x, y }; clampToPlay(p, rMax * 0.7);
    const b = { x: p.x, y: p.y, r: 2, rMax, growT, life: growT + hold, t: 0, seed: Math.random(), thin: 0, pop: -1, popAng: 0, alpha: 1, vx: 0, vy: 0, hue: hue || 0 };
    S.bubbles.push(b);
    return b;
  }
  function startPop(b) {
    if (b.pop >= 0) return;
    b.pop = 0; b.popAng = rnd(0, TAU);
    Snd.pop(b.r / 40);
  }
  function finishPop(b) {
    const r = b.r;
    // 色の痕跡（にじの輪）
    if (glOK) {
      Water.splat('dye', b.x, b.y, r * 0.95, 1, 0.75 + Math.min(0.6, r / 120), rnd(0, TAU), Water.phys(Math.max(4, r * 0.14)), S.phase === 'clear' ? 0.05 : 0.2);
      Water.splat('aux', b.x, b.y, r * 0.95, 5, 0.55, 0, 0, 0);
    } else { for (let i = 0; i < 8; i++) fbDye(b.x + Math.cos(i * 0.8) * r, b.y + Math.sin(i * 0.8) * r, r * 0.3, 0.5, i * 45); }
    foamClear(b.x, b.y, r * 0.7, 0.55);
    radialV(b.x, b.y, r * 1.3, 120);
    ripple(b.x, b.y, r * 0.6, 0.9);
    S.rings.push({ x: b.x, y: b.y, r, t: 0, life: 5, h0: rnd(0, 360) });
    const nd = Math.round(clamp(r / 5, 5, 16));
    for (let i = 0; i < nd; i++) {
      const a = rnd(0, TAU), sp = rnd(60, 160);
      S.drops.push({ x: b.x + Math.cos(a) * r, y: b.y + Math.sin(a) * r, z: 2, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rnd(40, 120), r: rnd(1.2, 2.6), h: (i * 47 + b.seed * 360) % 360, a: 0.8 });
    }
    for (let i = 0; i < 3; i++) S.sparks.push({ x: b.x + rnd(-r, r) * 0.7, y: b.y + rnd(-r, r) * 0.7, t: -i * 0.04, life: 0.5, s: rnd(6, 12) });
  }
  function updateBubbles(dt) {
    const L = LAY;
    for (let k = S.bubbles.length - 1; k >= 0; k--) {
      const b = S.bubbles[k];
      b.t += dt;
      const g = clamp(b.t / b.growT, 0, 1);
      b.r = Math.max(2, b.rMax * (0.12 + 0.88 * easeBack(g)) * (1 + 0.025 * Math.sin(b.t * 2.4 + b.seed * 9)));
      b.thin = sstep(b.life - 2.0, b.life, b.t);
      if (b.pop < 0 && b.t >= b.life) startPop(b);
      if (b.pop >= 0) {
        b.pop += dt / 0.14;
        if (b.pop >= 1) { S.bubbles.splice(k, 1); finishPop(b); continue; }
      }
      const fl = flow(b.x, b.y);
      b.vx += (fl.vx * 0.8 - b.vx) * Math.min(1, dt * 1.2);
      b.vy += (fl.vy * 0.8 - b.vy) * Math.min(1, dt * 1.2);
      b.x += b.vx * dt; b.y += b.vy * dt;
      const p = { x: b.x, y: b.y }; clampToPlay(p, b.r * 0.75); b.x = p.x; b.y = p.y;
      for (let j = 0; j < S.bubbles.length; j++) {
        const o = S.bubbles[j]; if (o === b) continue;
        const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy), md = (o.r + b.r) * 0.92;
        if (d < md && d > 0.01) { const push = (md - d) * 0.15; b.x -= dx / d * push; b.y -= dy / d * push; }
      }
    }
  }
  function hitBubble(x, y) {
    let best = null, bd = 1e9;
    for (const b of S.bubbles) {
      if (b.pop >= 0) continue;
      const d = Math.hypot(x - b.x, y - b.y);
      if (d < Math.max(b.r + 22, 42) && d - b.r < bd) { bd = d - b.r; best = b; }
    }
    return best;
  }

  // ------------------------------------------------------------ air bubbles / particles
  function newAir(x, y, r) { return { x, y, r, vx: rnd(-8, 8), vy: rnd(-46, -24), t: 0, life: rnd(3, 6.5), seed: Math.random() * 10 }; }
  function splashDrops(x, y, n, r, hue, tint, dir) {
    for (let i = 0; i < n; i++) {
      let a = rnd(0, TAU);
      if (dir) a = Math.atan2(dir[1], dir[0]) + rnd(-1.0, 1.0);
      const sp = rnd(60, 220);
      S.drops.push({ x: x + Math.cos(a) * r * 0.4, y: y + Math.sin(a) * r * 0.4, z: 4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rnd(120, 300), r: rnd(1.6, 4), h: hue, a: tint });
    }
  }
  function wallStain(x, y, h, n) {
    stx.save();
    stx.globalAlpha = 0.20;
    stx.fillStyle = hsla(h, 80, 62, 1);
    const L = LAY;
    // 水ぎわ（壁）に色のしみ
    const a = Math.atan2((y - L.water.cy) / L.water.ay, (x - L.water.cx) / L.water.ax);
    const span = rnd(0.06, 0.12);
    stx.lineWidth = rnd(5, 9); stx.strokeStyle = hsla(h, 80, 60, 1); stx.lineCap = 'round';
    stx.beginPath(); stx.ellipse(L.water.cx, L.water.cy, L.water.ax + 3, L.water.ay + 3, 0, a - span, a + span); stx.stroke();
    stx.restore();
  }
  function dropStain(x, y, r, h, a) {
    stx.save();
    stx.fillStyle = hsla(h, 70, 62, 0.08 + 0.18 * a);
    stx.beginPath(); stx.arc(x, y, r * 1.3, 0, TAU); stx.fill();
    stx.fillStyle = 'rgba(255,255,255,0.25)';
    stx.beginPath(); stx.arc(x - r * 0.3, y - r * 0.3, r * 0.4, 0, TAU); stx.fill();
    stx.restore();
  }
  let stainFadeT = 0;
  function updateParticles(dt) {
    for (let k = S.fizz.length - 1; k >= 0; k--) {
      const p = S.fizz[k]; p.t += dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.exp(-dt * 3); p.vy *= Math.exp(-dt * 3);
      if (p.t > p.life) S.fizz.splice(k, 1);
    }
    for (let k = S.drops.length - 1; k >= 0; k--) {
      const d = S.drops[k];
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.vz -= 900 * dt;
      if (d.z <= 0) {
        S.drops.splice(k, 1);
        if (inPlay(d.x, d.y, 0)) ripple(d.x, d.y, 5, 0.25);
        else if (Math.random() < 0.45) dropStain(d.x, d.y, d.r, d.h, d.a);
      }
    }
    for (let k = S.air.length - 1; k >= 0; k--) {
      const a = S.air[k]; a.t += dt;
      a.x += (a.vx + Math.sin(a.t * 2.2 + a.seed) * 12) * dt; a.y += a.vy * dt;
      if (a.t > a.life || a.y < -40) {
        S.air.splice(k, 1);
        if (a.y > -40) { S.sparks.push({ x: a.x, y: a.y, t: 0, life: 0.35, s: a.r * 0.9 }); if (Math.random() < 0.5) Snd.pop(a.r / 30); }
      }
    }
    for (let k = S.steam.length - 1; k >= 0; k--) {
      const s = S.steam[k]; s.t += dt; s.y -= s.v * dt; s.x += Math.sin(s.t * 0.7 + s.seed) * 6 * dt; s.r += dt * 6;
      if (s.t > s.life) S.steam.splice(k, 1);
    }
    for (let k = S.sparks.length - 1; k >= 0; k--) { const s = S.sparks[k]; s.t += dt; if (s.t > s.life) S.sparks.splice(k, 1); }
    for (let k = S.rings.length - 1; k >= 0; k--) { const r = S.rings[k]; r.t += dt; if (r.t > r.life) S.rings.splice(k, 1); }
    // 湯気
    const steamRate = S.phase === 'bloom' ? 3 : S.phase === 'bath' ? 1.4 : 0.9;
    if (Math.random() < steamRate * dt && S.steam.length < 24) {
      const p = randomInPlay(0.85);
      S.steam.push({ x: p.x, y: p.y, r: rnd(40, 90), v: rnd(10, 20), t: 0, life: rnd(5, 8), a: rnd(0.06, 0.12), seed: rnd(0, 9) });
    }
    // しみは ゆっくり 乾く
    stainFadeT += dt;
    if (stainFadeT > 2) {
      stainFadeT = 0;
      stx.save(); stx.setTransform(1, 0, 0, 1, 0, 0);
      stx.globalCompositeOperation = 'destination-out'; stx.fillStyle = 'rgba(0,0,0,0.012)';
      stx.fillRect(0, 0, cvSt.width, cvSt.height); stx.restore();
    }
  }

  // ------------------------------------------------------------ rim foam（あふれる泡）
  function makeRimFoam() {
    const L = LAY, T = L.tub;
    const N = 13;
    const out = [];
    for (let i = 0; i < N; i++) {
      const a = (i + rnd(-0.3, 0.3)) / N * TAU;
      const rx = T.Rx - T.rt * 0.5, ry = T.Ry - T.rt * 0.45;
      const x = T.cx + Math.cos(a) * rx, y = T.cy + Math.sin(a) * ry;
      const cr = rnd(0.045, 0.075) * T.Rx;
      const balls = [];
      const nb = 9 + ((Math.random() * 7) | 0);
      for (let j = 0; j < nb; j++) {
        const ba = rnd(0, TAU), br = Math.sqrt(Math.random()) * cr;
        const inward = rnd(-0.2, 0.7);
        balls.push({ dx: Math.cos(ba) * br * 1.3 - Math.cos(a) * cr * inward, dy: Math.sin(ba) * br * 0.9 - Math.sin(a) * cr * inward * 0.8 - rnd(0, cr * 0.3), r: rnd(0.28, 0.6) * cr, ph: rnd(0, TAU) });
      }
      balls.sort((p, q) => p.dy - q.dy);
      out.push({ a, x, y, cr, balls, start: rnd(0.3, 4.5), dripT: rnd(3, 9), front: Math.sin(a) > 0.25 });
    }
    return out;
  }
  function updateRimFoam(dt) {
    const L = LAY, T = L.tub;
    for (const c of S.rimFoam) {
      const g = sstep(c.start, c.start + 2.2, S.bloomT);
      c.g = g;
      if (g > 0.9) {
        c.dripT -= dt;
        if (c.dripT <= 0) {
          c.dripT = rnd(6, 14);
          if (c.front && S.drips.length < 16) {
            // 外がわに たれる泡
            S.drips.push({ x: c.x + rnd(-c.cr, c.cr) * 0.6, y: c.y + T.rt * 0.6, r: c.cr * rnd(0.22, 0.38), v: rnd(5, 11), t: 0, stop: false, floorY: T.cy + T.wallH + Math.sin(c.a) * T.Ry * 0.9 + rnd(4, 14) });
          }
          if (S.air.length < 30) S.air.push(newAir(c.x + rnd(-c.cr, c.cr), c.y - c.cr * 0.4, rnd(5, 12)));
        }
      }
    }
    for (let k = S.drips.length - 1; k >= 0; k--) {
      const d = S.drips[k];
      d.t += dt;
      if (!d.stop) {
        d.y += d.v * dt;
        // ぬれたあと（少し進むごとに 1回だけ）
        if (d.ly === undefined) d.ly = d.y;
        if (d.y - d.ly > d.r * 0.6) {
          stx.save(); stx.strokeStyle = 'rgba(255,255,255,0.10)'; stx.lineWidth = d.r * 0.8; stx.lineCap = 'butt';
          stx.beginPath(); stx.moveTo(d.x, d.ly); stx.lineTo(d.x, d.y); stx.stroke(); stx.restore();
          d.ly = d.y;
        }
        if (d.y >= d.floorY) { d.stop = true; d.t = 0; }
      } else {
        d.r *= Math.exp(-dt * 0.03);
        if (d.r < 2 || d.t > 80) S.drips.splice(k, 1);
      }
    }
  }

  // ------------------------------------------------------------ phase / bloom（大きな変化）
  function startBloom(x, y) {
    S.phase = 'bloom'; S.bloomT = 0;
    S.milkFront.x = x; S.milkFront.y = y; S.milkFront.r = 0; S.milkFront.soft = LAY.water.ay * 0.18;
    S.rimFoam = makeRimFoam();
    Snd.bloom();
    for (let i = 0; i < 26; i++) S.sparks.push({ x: x + rnd(-1, 1) * LAY.water.ax * 0.5, y: y + rnd(-1, 1) * LAY.water.ay * 0.5, t: -rnd(0, 2.5), life: rnd(0.6, 1.2), s: rnd(10, 26) });
    S.foamTimer = 0;
    S.bloomBubbles = [1.2, 2.6, 4.0, 5.6];
  }
  function updatePhase(dt) {
    const L = LAY;
    if (S.phase === 'bloom' || S.phase === 'bath') {
      S.bloomT += dt;
      updateRimFoam(dt);
    }
    if (S.phase === 'bloom') {
      const bt = S.bloomT;
      S.milk = 0.80 * sstep(0.0, 2.5, bt);
      const far = Math.max(L.water.ax, L.water.ay) * 2.8;
      S.milkFront.r = easeOut(bt / 7.5) * far;
      S.clear = 1 - sstep(1.0, 7.5, bt);
      S.foamTimer -= dt;
      if (S.foamTimer <= 0 && bt < 8.5) {
        S.foamTimer = 0.13;
        // 縁から もこもこ
        const a = rnd(0, TAU);
        const p = onRim(a, rnd(0.82, 0.97));
        foam(p.x, p.y, rnd(0.06, 0.11) * L.water.ax, rnd(0.9, 1.5));
        if (Math.random() < 0.3) { const q = randomInPlay(0.75); foam(q.x, q.y, rnd(0.04, 0.08) * L.water.ax, rnd(0.6, 1.2)); }
        if (Math.random() < 0.3) { const q = randomInPlay(0.8); milkSplat(q.x, q.y, L.water.ax * 0.15, 0.25); }
        if (Math.random() < 0.5 && S.air.length < 40) { const q = randomInPlay(0.9); S.air.push(newAir(q.x, q.y, rnd(6, 14))); }
      }
      while (S.bloomBubbles && S.bloomBubbles.length && bt >= S.bloomBubbles[0]) {
        S.bloomBubbles.shift();
        const p = randomInPlay(0.7);
        spawnBubble(p.x, p.y, rnd(40, 80) * L.r0 / 34, rnd(3, 5), rnd(3, 6), rnd(0, 360));
      }
      if (bt > 9) { S.phase = 'bath'; Snd.startBathScene(); }
    } else if (S.phase === 'bath') {
      if (glOK) { Water.params.foamDecay = 0.035; Water.params.dyeDecay = 0.02; }
      S.milk = 0.80 + 0.05 * Math.sin(S.T * 0.11);
      S.milkFront.r = Math.max(L.water.ax, L.water.ay) * 4.5;
      S.clear = 0;
      // 泡を保つ
      S.foamTimer -= dt;
      if (S.foamTimer <= 0) {
        S.foamTimer = 0.45;
        const mf = Water.meanFoam ? Water.meanFoam() : 1;
        if (mf < 0.30) {
          const a = rnd(0, TAU);
          const p = Math.random() < 0.75 ? onRim(a, rnd(0.78, 0.95)) : randomInPlay(0.7);
          foam(p.x, p.y, rnd(0.07, 0.12) * L.water.ax, rnd(1.0, 1.6));
        }
      }
    }
    // シャボン玉が ときどき ふくらむ
    S.bubbleTimer -= dt;
    if (S.bubbleTimer <= 0) {
      S.bubbleTimer = S.phase === 'clear' ? rnd(4, 7) : rnd(1.3, 3.0);
      if (S.bubbles.length < 14 && (S.phase !== 'clear' || S.bombs.length === 0)) {
        let best = null, bf = -1;
        for (let i = 0; i < 6; i++) { const p = randomInPlay(0.8); const f = flow(p.x, p.y).foam + Math.random() * 0.3; if (f > bf) { bf = f; best = p; } }
        const big = S.phase === 'clear' ? rnd(18, 34) : rnd(26, 84);
        spawnBubble(best.x, best.y, big * L.r0 / 34, rnd(2.5, 6), rnd(2, 6), rnd(0, 360));
      }
    }
    // ゆるやかな流れ
    const k = S.phase === 'clear' ? 8 : 14;
    for (const e of S.eddies) {
      e.turn += (rnd(-1, 1) * 1.2 - e.turn * 0.5) * dt;
      e.th += e.turn * dt;
      e.x += Math.cos(e.th) * 30 * dt; e.y += Math.sin(e.th) * 30 * dt;
      if (ellE(e.x, e.y, L.play, L.play.ay * 0.3) > 1) { const p = { x: e.x, y: e.y }; clampToPlay(p, L.play.ay * 0.3); e.x = p.x; e.y = p.y; e.th += Math.PI * rnd(0.6, 1.4); }
      pushV(e.x, e.y, L.water.ay * 0.22, Math.cos(e.th) * k * dt, Math.sin(e.th) * k * dt);
    }
    if (Math.random() < dt * 0.02) S.swirlDir *= -1;
    swirlV(L.play.cx, L.play.cy, L.water.ay * 0.55, S.swirlDir * 5 * dt);

    // ---- 放置しても：バスボムが自分で とびこむ
    if (!S.demoDone && S.T > 4.5 && S.bombs.length === 0 && S.flying.length === 0) {
      if (autoThrow()) S.demoDone = true;
    }
    const idle = S.T - S.lastInput;
    if (S.demoDone && idle > 11 && S.T - S.lastAuto > 15 && activeBombs() < 2) autoThrow();
    // 60秒以内に かならず 大きな変化
    if (S.phase === 'clear' && S.T > 38) {
      const run = S.bombs.filter((b) => b.state === 'run');
      if (run.length) { const b = run[0]; if (b.life - b.t > 1.2) b.life = b.t + 1.2; }
      else if (!S.flying.length && S.T - S.lastAuto > 4) autoThrow();
    }
  }

  // ------------------------------------------------------------ input
  const pointers = new Map();
  function toLocal(e) { const r = cvFx.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function onDown(e) {
    e.preventDefault();
    Snd.unlock();
    try { cvFx.setPointerCapture(e.pointerId); } catch (er) { }
    const p = toLocal(e);
    S.lastInput = S.T; S.everTouched = true; S.demoDone = true;
    const ptr = { id: e.pointerId, x: p.x, y: p.y, x0: p.x, y0: p.y, lx: p.x, ly: p.y, t0: S.T, lt: performance.now(), vx: 0, vy: 0, mode: 'water', moved: 0, fly: null, stirD: 0 };
    // 空気中のシャボン玉
    for (let k = S.air.length - 1; k >= 0; k--) {
      const a = S.air[k];
      if (Math.hypot(a.x - p.x, a.y - p.y) < a.r + 30) { S.air.splice(k, 1); S.sparks.push({ x: a.x, y: a.y, t: 0, life: 0.4, s: a.r }); Snd.pop(a.r / 30); ptr.mode = 'done'; break; }
    }
    if (ptr.mode !== 'done') {
      const si = hitBasket(p.x, p.y);
      if (si >= 0) {
        const sp = slotPos(si);
        const b = takeSlot(si);
        const f = { ...b, x0: sp.x, y0: sp.y, x1: p.x, y1: p.y, t: 0, dur: 0.3, x: sp.x, y: sp.y, z: 0, scale: 1, rot: 0, mode: 'carry', ox: sp.x - p.x, oy: sp.y - p.y, slot: si };
        S.flying.push(f);
        ptr.mode = 'carry'; ptr.fly = f;
        Snd.hop();
      } else {
        const bb = hitBubble(p.x, p.y);
        if (bb) { startPop(bb); ptr.mode = 'popped'; }
      }
    }
    pointers.set(e.pointerId, ptr);
  }
  function onMove(e) {
    const ptr = pointers.get(e.pointerId);
    if (!ptr) return;
    e.preventDefault();
    const p = toLocal(e);
    const now = performance.now();
    const dtp = Math.max(4, now - ptr.lt) / 1000;
    const dx = p.x - ptr.x, dy = p.y - ptr.y;
    ptr.vx = lerp(ptr.vx, dx / dtp, 0.5); ptr.vy = lerp(ptr.vy, dy / dtp, 0.5);
    ptr.moved += Math.hypot(dx, dy);
    ptr.x = p.x; ptr.y = p.y; ptr.lt = now;
    S.lastInput = S.T;
    if (ptr.mode === 'carry') {
      const f = ptr.fly;
      f.ox *= 0.8; f.oy *= 0.8;
      f.x = p.x + f.ox; f.y = p.y + f.oy;
      return;
    }
    if ((ptr.mode === 'water' || ptr.mode === 'popped') && Math.hypot(p.x - ptr.x0, p.y - ptr.y0) > 16) ptr.mode = 'stir';
    if (ptr.mode === 'stir') stir(ptr, dx, dy);
  }
  function stir(ptr, dx, dy) {
    const x = ptr.x, y = ptr.y;
    const near = ellE(x, y, LAY.play, -60) <= 1;
    if (!near) return;
    const sp = Math.hypot(ptr.vx, ptr.vy);
    const v = Math.min(1, 900 / (sp + 1));
    pushV(x, y, LAY.r0 * 1.3, ptr.vx * 0.45 * v, ptr.vy * 0.45 * v);
    ptr.stirD += Math.hypot(dx, dy);
    if (ptr.stirD > 10) {
      ptr.stirD = 0;
      foamClear(x, y, LAY.r0 * 0.8, 0.22);
      ripple(x, y, LAY.r0 * 0.5, 0.35);
    }
    for (const b of S.bombs) {
      const d = Math.hypot(b.x - x, b.y - y);
      if (d < LAY.r0 * 2.8) { const k = 1 - d / (LAY.r0 * 2.8); b.vx += (ptr.vx * 0.6 - b.vx) * k * 0.25; b.vy += (ptr.vy * 0.6 - b.vy) * k * 0.25; b.th = Math.atan2(b.vy, b.vx); }
    }
    for (const it of S.items) {
      const d = Math.hypot(it.x - x, it.y - y);
      if (d < LAY.r0 * 2.2) { const k = 1 - d / (LAY.r0 * 2.2); it.vx += (ptr.vx * 0.5 - it.vx) * k * 0.3; it.vy += (ptr.vy * 0.5 - it.vy) * k * 0.3; it.vrot += rnd(-0.3, 0.3); }
    }
    for (const b of S.bubbles) {
      const d = Math.hypot(b.x - x, b.y - y);
      if (d < b.r + LAY.r0 * 1.5) { b.vx += (ptr.vx * 0.4 - b.vx) * 0.2; b.vy += (ptr.vy * 0.4 - b.vy) * 0.2; }
    }
    Snd.swish(Math.min(1, sp / 1400));
  }
  function onUp(e) {
    const ptr = pointers.get(e.pointerId);
    if (!ptr) return;
    e.preventDefault();
    Snd.unlock();
    pointers.delete(e.pointerId);
    const p = { x: ptr.x, y: ptr.y };
    if (ptr.mode === 'carry') {
      const f = ptr.fly;
      const quick = ptr.moved < 20 && S.T - ptr.t0 < 0.5;
      if (quick) {
        // タップ：自動で たらいへ
        const t = randomInPlay(0.5);
        clampToPlay(t, LAY.r0 * 1.2);
        f.mode = 'arc'; f.x0 = f.x; f.y0 = f.y; f.x1 = t.x; f.y1 = t.y; f.t = 0; f.dur = 0.6;
      } else if (ellE(f.x, f.y, LAY.play, -LAY.r0 * 1.5) <= 1 && activeBombs() <= MAX_BOMBS) {
        const t = { x: f.x, y: f.y }; clampToPlay(t, LAY.r0 * 1.1);
        f.mode = 'drop'; f.x0 = f.x; f.y0 = f.y; f.x1 = t.x; f.y1 = t.y; f.t = 0; f.dur = 0.22;
      } else {
        const sp = LAY.slots[f.slot] || LAY.slots[0];
        f.mode = 'back'; f.x0 = f.x; f.y0 = f.y; f.x1 = sp.x; f.y1 = sp.y; f.t = 0; f.dur = 0.4;
        const s = S.slots[f.slot]; if (s && s.state === 'empty') s.wait = 99;
      }
      Snd.hop();
    } else if (ptr.mode === 'water') {
      tapWater(p.x, p.y);
    } else if (ptr.mode === 'stir') {
      Snd.swish(0);
    }
  }
  function tapWater(x, y) {
    const t = { x, y };
    const nearTub = ellE(x, y, LAY.tub, -40) <= 1 || ellE(x, y, LAY.play, -LAY.r0 * 2) <= 1;
    if (!nearTub) {
      // 床：小さなきらきら
      S.sparks.push({ x, y, t: 0, life: 0.5, s: 14 });
      return;
    }
    clampToPlay(t, LAY.r0 * 1.1);
    const i = firstIdleSlot(x, y);
    if (activeBombs() < MAX_BOMBS && i >= 0) {
      throwFromSlot(i, t.x, t.y, false);
    } else {
      // ちゃぽん（いっぱいの時）
      ripple(t.x, t.y, LAY.r0 * 0.7, 1.2);
      radialV(t.x, t.y, LAY.r0 * 1.6, 160);
      foam(t.x, t.y, LAY.r0 * 0.8, 0.4);
      splashDrops(t.x, t.y, 7, LAY.r0 * 0.5, rnd(0, 360), 0.2);
      for (const b of S.bubbles) if (b.pop < 0 && Math.hypot(b.x - t.x, b.y - t.y) < b.r + 60) startPop(b);
      Snd.plip();
    }
  }
  cvFx.addEventListener('pointerdown', onDown, { passive: false });
  cvFx.addEventListener('pointermove', onMove, { passive: false });
  cvFx.addEventListener('pointerup', onUp, { passive: false });
  cvFx.addEventListener('pointercancel', onUp, { passive: false });
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('touchend', () => Snd.unlock(), { passive: true });
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  // ------------------------------------------------------------ draw
  function noisyPath(g, r, wob, amt) {
    const n = wob.length;
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = i / n * TAU;
      const w = wob[i % n];
      const rr = r * (1 + amt * Math.sin(w) * 0.6 + amt * 0.4 * Math.sin(a * 3 + w));
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.closePath();
  }
  function drawBombBody(g, b, r, rot, alpha, crackU) {
    const rb = LAY.rb;
    g.save();
    const fz = b.fz || 0;
    const amt = 0.03 + 0.05 * fz;
    noisyPath(g, r, b.wobble, amt);
    g.save(); g.clip();
    g.rotate(rot);
    const sc = r / rb;
    g.globalAlpha = alpha;
    g.drawImage(b.sprite, -(rb + 2) * sc, -(rb + 2) * sc, (rb + 2) * 2 * sc, (rb + 2) * 2 * sc);
    g.globalAlpha = 1;
    // ぬれて溶けかけの白い縁
    g.rotate(-rot);
    g.lineWidth = r * 0.22; g.strokeStyle = `rgba(255,255,255,${0.25 + 0.35 * fz})`; g.stroke();
    if (crackU > 0 && b.cracks) {
      g.rotate(rot);
      for (const c of b.cracks) {
        g.beginPath();
        const n = Math.max(1, Math.round(c.pts.length * Math.min(1, crackU * 1.3)));
        for (let i = 0; i < n; i++) { const q = c.pts[i]; if (i === 0) g.moveTo(q[0] * r, q[1] * r); else g.lineTo(q[0] * r, q[1] * r); }
        g.strokeStyle = 'rgba(110,60,90,0.75)'; g.lineWidth = Math.max(1.5, r * 0.07); g.stroke();
        g.strokeStyle = 'rgba(255,250,220,0.9)'; g.lineWidth = Math.max(0.8, r * 0.025); g.stroke();
      }
      // 割れ目からもれる光
      const gl2 = g.createRadialGradient(0, 0, 0, 0, 0, r);
      gl2.addColorStop(0, `rgba(255,250,210,${0.6 * crackU})`); gl2.addColorStop(1, 'rgba(255,250,210,0)');
      g.fillStyle = gl2; g.fillRect(-r, -r, r * 2, r * 2);
      g.rotate(-rot);
    }
    g.restore();
    noisyPath(g, r, b.wobble, amt);
    Art.bombShade(g, r, alpha);
    g.restore();
  }
  function drawBombs(g) {
    const milkVis = 1 - S.milk * 0.8;
    // 影（水の底）
    for (const b of S.bombs) {
      g.fillStyle = `rgba(30,50,60,${0.16 * milkVis})`;
      g.beginPath(); g.ellipse(b.x + b.r * 0.35, b.y + b.r * 0.55, b.r * 1.05, b.r * 0.8, 0, 0, TAU); g.fill();
    }
    for (const s of S.shards) {
      const u = s.t / s.life;
      const r = s.r * (1 - u * 0.7);
      g.save();
      g.translate(s.x, s.y);
      g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, r * 1.2, s.s0 + s.rot, s.s1 + s.rot); g.closePath();
      g.clip();
      drawBombBody(g, { sprite: s.sprite, wobble: s.wobble, fz: 1 }, r, s.rot, 1 - u * u, 0);
      g.restore();
    }
    for (const b of S.bombs) {
      g.save();
      let x = b.x, y = b.y;
      let crackU = 0;
      if (b.state === 'crack') { crackU = b.crackT / 0.9; x += Math.sin(S.T * 70) * b.r * 0.05 * crackU; y += Math.cos(S.T * 63) * b.r * 0.05 * crackU; }
      g.translate(x, y);
      if (crackU > 0) {
        // 割れる前に ふわっと光る
        const hr = b.r * (1.4 + 1.0 * crackU);
        const hg = g.createRadialGradient(0, 0, b.r * 0.5, 0, 0, hr);
        hg.addColorStop(0, `rgba(255,250,220,${0.75 * crackU})`); hg.addColorStop(1, 'rgba(255,250,220,0)');
        g.fillStyle = hg; g.beginPath(); g.arc(0, 0, hr, 0, TAU); g.fill();
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * TAU + S.T * 2, rr = b.r * (1.3 + 0.5 * crackU);
          const sz = b.r * 0.35 * crackU * (0.7 + 0.3 * Math.sin(S.T * 12 + i));
          g.globalAlpha = crackU; g.drawImage(SPR.spark, Math.cos(a) * rr - sz, Math.sin(a) * rr - sz, sz * 2, sz * 2); g.globalAlpha = 1;
        }
      }
      // まわりの白い泡の輪
      const fz = b.fz || 0;
      g.globalAlpha = 0.85;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU + S.T * 0.8 + b.id;
        const rr = b.r * (1.02 + 0.12 * Math.sin(S.T * 9 + i * 2.3));
        const s = b.r * (0.10 + 0.06 * Math.sin(S.T * 7 + i)) * (0.4 + fz);
        g.drawImage(SPR.tiny, Math.cos(a) * rr - s, Math.sin(a) * rr - s, s * 2, s * 2);
      }
      g.globalAlpha = 1;
      drawBombBody(g, b, b.r * (1 + crackU * 0.12 + Math.sin(crackU * 18) * 0.03 * crackU), b.rot, 1, crackU);
      g.restore();
    }
  }
  function drawItems(g) {
    const milkVis = 1 - S.milk * 0.85;
    for (const it of S.items) {
      if (S.T < it.born) continue;
      const age = S.T - it.born;
      let sc = easeBack(age / 0.55) * (0.88 + 0.12 * sstep(0, 5, age));
      let al = 1;
      if (it.sink >= 0) { const u = clamp((S.T - it.sink) / 9, 0, 1); al = 1 - u; sc *= 1 - u * 0.35; }
      const h = it.sprite._half * sc;
      const bob = 1 + 0.03 * Math.sin(S.T * 1.7 + it.bob);
      // 影
      if (milkVis > 0.1) {
        g.globalAlpha = 0.2 * milkVis * al;
        g.fillStyle = '#21404a';
        g.beginPath(); g.ellipse(it.x + it.rad * 0.5, it.y + it.rad * 0.7, it.rad * 0.85 * sc, it.rad * 0.6 * sc, 0, 0, TAU); g.fill();
      }
      g.globalAlpha = al;
      g.save(); g.translate(it.x, it.y); g.rotate(it.rot); g.scale(bob, bob);
      g.drawImage(it.sprite, -h, -h, h * 2, h * 2);
      g.restore();
      if (it.sink >= 0) {
        // 沈むと 水の色がかぶる
        g.globalAlpha = 0.6 * clamp((S.T - it.sink) / 9, 0, 1);
        g.fillStyle = S.phase === 'clear' ? 'rgba(170,210,215,1)' : 'rgba(250,245,240,1)';
        g.beginPath(); g.arc(it.x, it.y, it.rad * sc, 0, TAU); g.fill();
      }
      g.globalAlpha = 1;
    }
  }
  function drawRings(g) {
    for (const r of S.rings) {
      const u = r.t / r.life;
      const a = 0.55 * (1 - u) * (1 - u);
      if (a < 0.01) continue;
      const rr = r.r * (1 + 0.08 * u);
      g.lineWidth = Math.max(1.5, r.r * 0.06) * (1 - u * 0.5);
      for (let k = 0; k < 12; k++) {
        g.strokeStyle = hsla((r.h0 + k * 30) % 360, 90, 70, a);
        g.beginPath(); g.arc(r.x, r.y, rr, k / 12 * TAU, (k + 1.1) / 12 * TAU); g.stroke();
      }
    }
  }
  function drawFizz(g) {
    for (const p of S.fizz) {
      const u = p.t / p.life;
      const s = p.r * (0.6 + 0.6 * u);
      g.globalAlpha = 0.9 * (1 - u * u);
      g.drawImage(SPR.tiny, p.x - s, p.y - s, s * 2, s * 2);
    }
    g.globalAlpha = 1;
  }
  function drawRimFoam(g) {
    if (!S.rimFoam.length) return;
    for (const d of S.drips) {
      const s = d.r;
      g.globalAlpha = 0.95;
      g.drawImage(SPR.foam, d.x - s, d.y - s, s * 2, s * 2);
      if (d.stop) { g.drawImage(SPR.foam, d.x - s * 1.6, d.y - s * 0.4, s * 1.2, s * 1.2); g.drawImage(SPR.foam, d.x + s * 0.5, d.y - s * 0.2, s, s); }
    }
    g.globalAlpha = 1;
    for (const c of S.rimFoam) {
      const gr = c.g || 0;
      if (gr <= 0.01) continue;
      for (const b of c.balls) {
        const s = b.r * gr * (1 + 0.05 * Math.sin(S.T * 1.3 + b.ph));
        if (s < 0.5) continue;
        g.drawImage(SPR.foam, c.x + b.dx * gr - s, c.y + b.dy * gr - s, s * 2, s * 2);
      }
    }
  }
  function drawDrops(g) {
    for (const d of S.drops) {
      g.fillStyle = 'rgba(30,60,70,0.15)';
      g.beginPath(); g.arc(d.x, d.y, d.r, 0, TAU); g.fill();
      g.fillStyle = hsla(d.h, 70, 85, 0.9);
      g.beginPath(); g.arc(d.x, d.y - d.z * 0.5, d.r, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.beginPath(); g.arc(d.x - d.r * 0.3, d.y - d.z * 0.5 - d.r * 0.3, d.r * 0.35, 0, TAU); g.fill();
    }
  }
  function drawSteam(g) {
    for (const s of S.steam) {
      const u = s.t / s.life;
      g.globalAlpha = s.a * Math.sin(u * Math.PI);
      g.drawImage(SPR.puff, s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
    }
    g.globalAlpha = 1;
  }
  function drawAir(g) {
    for (const a of S.air) {
      const u = a.t / a.life;
      const s = a.r * (1 + u * 0.3) * (1 + 0.04 * Math.sin(a.t * 8 + a.seed));
      g.globalAlpha = Math.min(1, a.t * 3) * 0.95;
      g.save(); g.translate(a.x, a.y); g.rotate(a.t * 0.8 + a.seed);
      g.drawImage(SPR.air, -s, -s, s * 2, s * 2);
      g.restore();
    }
    g.globalAlpha = 1;
  }
  function drawSparks(g) {
    for (const s of S.sparks) {
      if (s.t < 0) continue;
      const u = s.t / s.life;
      const sc = s.s * Math.sin(u * Math.PI);
      g.globalAlpha = 0.95 * (1 - u * 0.4);
      g.save(); g.translate(s.x, s.y); g.rotate(u * 1.5);
      g.drawImage(SPR.spark, -sc, -sc, sc * 2, sc * 2);
      g.restore();
    }
    g.globalAlpha = 1;
  }
  function drawBombSprite(g, b, x, y, r, rot) {
    const rb = LAY.rb;
    g.save(); g.translate(x, y);
    g.beginPath(); g.arc(0, 0, r, 0, TAU);
    g.save(); g.clip(); g.rotate(rot);
    const sc = r / rb;
    g.drawImage(b.sprite, -(rb + 2) * sc, -(rb + 2) * sc, (rb + 2) * 2 * sc, (rb + 2) * 2 * sc);
    g.restore();
    g.beginPath(); g.arc(0, 0, r, 0, TAU);
    Art.bombShade(g, r, 1);
    g.restore();
  }
  function drawBasket(g) {
    const L = LAY;
    const order = [0, 1, 2];
    for (const i of order) {
      const s = S.slots[i];
      if (!s || s.state !== 'idle') continue;
      const p = slotPos(i);
      const sc = easeBack(s.pop);
      const r = L.rb * sc;
      if (r < 1) continue;
      drawBombSprite(g, s, p.x, p.y, r, s.wig ? Math.sin(s.wigT * 12) * 0.2 : 0);
    }
    const f = SPR.basketFront;
    g.drawImage(f.canvas, f.x, f.y, f.w, f.h);
  }
  function drawFlying(g) {
    for (const f of S.flying) {
      let r = LAY.rb;
      if (f.mode === 'arc' || f.mode === 'drop') r = lerp(LAY.rb, LAY.r0, clamp(f.t / f.dur, 0, 1));
      if (f.mode === 'carry') r = LAY.rb * 1.08;
      const z = f.mode === 'carry' ? LAY.rb * 0.8 : f.z;
      g.fillStyle = 'rgba(20,40,50,0.22)';
      g.beginPath(); g.ellipse(f.x + z * 0.35, f.y + z * 0.5 + r * 0.3, r * 0.95, r * 0.6, 0, 0, TAU); g.fill();
      drawBombSprite(g, f, f.x, f.y - z * 0.5, r * (1 + z / H * 0.6), f.rot);
    }
  }
  function drawFallbackWater(g) {
    const w = LAY.water;
    g.save();
    g.beginPath(); g.ellipse(w.cx, w.cy, w.ax, w.ay, 0, 0, TAU);
    g.ellipse(LAY.rimIn.cx, LAY.rimIn.cy, LAY.rimIn.ax, LAY.rimIn.ay, 0, 0, TAU);
    g.clip('evenodd');
    g.restore();
    g.save();
    g.beginPath(); g.ellipse(w.cx, w.cy, w.ax, w.ay, 0, 0, TAU); g.clip();
    const gr = g.createLinearGradient(0, w.cy - w.ay, 0, w.cy + w.ay);
    gr.addColorStop(0, '#a9d3da'); gr.addColorStop(1, '#cbe7ea');
    g.fillStyle = gr; g.fillRect(w.cx - w.ax, w.cy - w.ay, w.ax * 2, w.ay * 2);
    if (fbCanvas) g.drawImage(fbCanvas, 0, 0, W, H);
    if (S.milk > 0) { g.fillStyle = `rgba(250,246,242,${S.milk * 0.7})`; g.fillRect(w.cx - w.ax, w.cy - w.ay, w.ax * 2, w.ay * 2); }
    g.restore();
    if (fbx && Math.random() < 0.05) { fbx.globalCompositeOperation = 'destination-out'; fbx.fillStyle = 'rgba(0,0,0,0.02)'; fbx.fillRect(0, 0, fbCanvas.width, fbCanvas.height); fbx.globalCompositeOperation = 'source-over'; }
  }

  function render() {
    if (glOK) {
      Water.render({ time: S.T, milk: S.milk, clear: S.clear, milkFront: S.milkFront, bubbles: S.bubbles });
    }
    const g = fx;
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.clearRect(0, 0, W, H);
    if (!glOK) drawFallbackWater(g);
    drawRings(g);
    drawItems(g);
    drawFizz(g);
    drawBombs(g);
    drawRimFoam(g);
    drawDrops(g);
    drawSteam(g);
    drawAir(g);
    drawSparks(g);
    drawBasket(g);
    drawFlying(g);
  }

  // ------------------------------------------------------------ loop
  function update(dt) {
    S.T += dt;
    updateBasket(dt);
    updateFlying(dt);
    updateBombs(dt);
    updateShards(dt);
    updateItems(dt);
    updateBubbles(dt);
    updateParticles(dt);
    updatePhase(dt);
    if (glOK) Water.step(dt);
  }
  let last = performance.now();
  let perfAcc = 0, perfN = 0, perfT = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000; last = now;
    if (window.__q05.paused) return;
    if (!(dt > 0)) dt = 1 / 60;
    const realDt = dt;
    dt = Math.min(dt, 1 / 24);
    update(dt);
    render();
    // 重いときは 水の解像度を下げる
    perfAcc += realDt; perfN++; perfT += realDt;
    if (perfT > 4 && quality >= 1 && !window.__q05.noAdapt) {
      const avg = perfAcc / perfN;
      if (avg > 0.026) { quality = 0.8; layout(); }
      perfT = 0; perfAcc = 0; perfN = 0;
    } else if (perfT > 4) { perfT = 0; perfAcc = 0; perfN = 0; }
  }

  window.addEventListener('resize', () => { clearTimeout(window.__rz); window.__rz = setTimeout(layout, 120); });
  layout();
  requestAnimationFrame((t) => { last = t; frame(t); });

  // ------------------------------------------------------------ debug hooks（スクリーンショット用）
  window.__q05.ff = function (sec) {
    const n = Math.round(sec * 60);
    for (let i = 0; i < n; i++) update(1 / 60);
    render();
  };
  window.__q05.render = render;
  window.__q05.until = function (pred, maxSec) {
    const n = Math.round((maxSec || 30) * 60);
    for (let i = 0; i < n; i++) { if (pred(S)) break; update(1 / 60); }
    render();
    return S.T;
  };
  window.__q05.lay = () => LAY;
  window.__q05.glOK = glOK;
})();
