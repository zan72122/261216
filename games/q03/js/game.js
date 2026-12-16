'use strict';
// くっつき果樹園：本体
(function () {
  const TAU = Q.TAU;
  const { R, RI, pick, clamp, lerp, mix, rgb, lighten, darken, smooth } = Q;
  const TYPES = Q.TYPES, Snd = Q.Snd, Art = Q.Art;
  const cvs = document.getElementById('game');
  const ctx = cvs.getContext('2d');
  const SPEED = Math.max(0.1, parseFloat(Q.params.get('speed') || '1') || 1);

  const GIANT = 8;          // この大きさで動物がやってくる
  const MASS_CAP = 16;      // 見た目の大きさの上限
  const CYCLE = 300;        // 昼夜の一巡（秒）
  const G = 1500;           // 重力（U倍）
  const SOFT_CAP = 22, HARD_CAP = 34;
  const MAX_YOUNG_TREES = 6, MAX_FLOWERS = 56, MAX_RES = 4, MAX_ANIMALS = 14;
  const DK = 0.6;           // 奥行き方向の圧縮

  let W = 0, H = 0, U = 1, DPR = 1, maxDPR = 2;
  const L = {};
  let land = null, landCtx = null, landBase = null;

  const KINDS = {
    rabbit:   { s: 1.35, mouth: [31, -41], h: 100, speed: 150, cols: [[252, 249, 245], [228, 204, 178], [242, 230, 220]] },
    squirrel: { s: 1.45, mouth: [26, -38], h: 85,  speed: 140, cols: [[206, 130, 68], [184, 114, 76]] },
    bear:     { s: 1.4,  mouth: [42, -54], h: 110, speed: 105, cols: [[172, 114, 70], [152, 104, 74], [198, 152, 102]] },
    bird:     { s: 1.55, mouth: [19, -18], h: 42,  speed: 250, cols: [[255, 214, 90], [140, 200, 255], [255, 176, 196]], fly: true },
  };
  const KIND_BAG = ['rabbit', 'rabbit', 'squirrel', 'squirrel', 'bear', 'bear', 'bird', 'bird'];
  const GREENS = [[96, 178, 76], [86, 168, 82], [106, 184, 72], [92, 174, 92]];
  const HANG_BACK = [[-0.5, 0.08], [0.42, 0.12], [-0.12, 0.32], [0.18, -0.22], [-0.32, -0.36], [0.58, -0.14], [0.02, -0.02], [-0.66, -0.12]];
  const HANG_YOUNG = [[-0.42, 0.16], [0.36, 0.2], [0, 0.36], [0.08, -0.22]];

  const S = {
    t: 0, id: 1, idle: 0, night: 0, dusk: 0,
    fruits: [], animals: [], trees: [], flowers: [], seeds: [], parts: [], drops: [], stains: [],
    puddles: [], ripples: [], rain: [], ghosts: [], clouds: [], stars: [], butterflies: [], fireflies: [], sched: [],
    ptr: new Map(),
    rainAmt: 0, rainOn: false, rainLeft: 0, nextRain: 88, rainbow: 0, rainbowT: 0, rainAcc: 0, pudT: 0,
    firstGiant: -1, firstTreeId: -1, dirT: 0, callT: 0, recoverT: 0, ambT: 4, wind: 0, windTarget: 0, windT: 8,
    sunSpin: 0, sunSpinV: 0, hint: null, hintCool: 0, frame: 0,
  };

  // ------------------------------------------------------------------ レイアウト
  function layout() {
    const oW = W, oH = H;
    W = Math.max(320, window.innerWidth); H = Math.max(240, window.innerHeight);
    DPR = Math.min(maxDPR, window.devicePixelRatio || 1);
    cvs.width = Math.round(W * DPR); cvs.height = Math.round(H * DPR);
    cvs.style.width = W + 'px'; cvs.style.height = H + 'px';
    U = Math.min(W / 1194, H / 834);
    L.horizon = H * 0.36;
    L.backBase = H * 0.43;
    L.top = H * 0.475;
    L.bottom = H - 22 * U;
    L.left = 20 * U; L.right = W - 20 * U;
    L.r0 = 34 * U;
    buildLand();
    if (oW && (oW !== W || oH !== H)) rescale(W / oW, H / oH);
  }
  function rescale(kx, ky) {
    const all = [S.fruits, S.animals, S.flowers, S.seeds, S.stains, S.puddles, S.butterflies, S.fireflies];
    for (const arr of all) for (const o of arr) { o.x *= kx; o.y *= ky; }
    for (const t of S.trees) { if (t.back) { t.x = t.fx * W; t.y = L.backBase; } else { t.x *= kx; t.y *= ky; } }
    for (const c of S.clouds) { c.x *= kx; c.y *= ky; }
    for (const s of S.stars) { s.x *= kx; s.y *= ky; }
    S.rain.length = 0;
  }

  function buildLand() {
    landBase = document.createElement('canvas');
    landBase.width = cvs.width; landBase.height = cvs.height;
    const g = landBase.getContext('2d');
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    const hz = L.horizon;
    // 遠くの丘
    g.fillStyle = '#b8df92';
    g.beginPath(); g.moveTo(0, hz + 10 * U);
    for (let x = 0; x <= W + 16; x += 16) g.lineTo(x, hz - 44 * U - Math.sin(x / W * Math.PI * 2.2 + 0.6) * 24 * U - Math.sin(x / W * Math.PI * 5.3) * 8 * U);
    g.lineTo(W + 16, hz + 10 * U); g.closePath(); g.fill();
    g.fillStyle = '#a5d77f';
    g.beginPath(); g.moveTo(0, hz + 10 * U);
    for (let x = 0; x <= W + 16; x += 16) g.lineTo(x, hz - 16 * U - Math.sin(x / W * Math.PI * 3.1 + 2.0) * 14 * U);
    g.lineTo(W + 16, hz + 10 * U); g.closePath(); g.fill();
    // 草はら
    const mg = g.createLinearGradient(0, hz, 0, H);
    mg.addColorStop(0, '#a4db76'); mg.addColorStop(0.3, '#90d066'); mg.addColorStop(1, '#60ae48');
    g.fillStyle = mg;
    g.beginPath(); g.moveTo(0, hz);
    for (let x = 0; x <= W + 20; x += 20) g.lineTo(x, hz + Math.sin(x * 0.012) * 3 * U);
    g.lineTo(W + 20, H); g.lineTo(0, H); g.closePath(); g.fill();
    for (let i = 0; i < 46; i++) {
      const y = lerp(hz + 10 * U, H, Math.pow(Math.random(), 0.9)); const d = (y - hz) / (H - hz);
      const rx = (40 + 120 * Math.random()) * U * (0.5 + d);
      g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,200,0.07)' : 'rgba(40,110,30,0.07)';
      g.beginPath(); g.ellipse(Math.random() * W, y, rx, rx * 0.32, 0, 0, TAU); g.fill();
    }
    g.lineCap = 'round';
    for (let i = 0; i < 720; i++) {
      const y = lerp(hz + 6 * U, H + 10, Math.pow(Math.random(), 0.85)); const d = (y - hz) / (H - hz);
      const x = Math.random() * W, s = (3 + 8 * d) * U;
      g.strokeStyle = Math.random() < 0.6 ? 'rgba(60,130,45,0.45)' : 'rgba(196,242,146,0.5)';
      g.lineWidth = Math.max(1, (0.8 + 1.4 * d) * U);
      g.beginPath();
      g.moveTo(x - s * 0.4, y); g.quadraticCurveTo(x - s * 0.5, y - s * 0.6, x - s * 0.8, y - s);
      g.moveTo(x, y); g.quadraticCurveTo(x, y - s * 0.7, x + s * 0.1, y - s * 1.3);
      g.moveTo(x + s * 0.4, y); g.quadraticCurveTo(x + s * 0.5, y - s * 0.6, x + s * 0.8, y - s * 0.9);
      g.stroke();
    }
    for (let i = 0; i < 90; i++) {
      const y = lerp(hz + 20 * U, H, Math.random()), x = Math.random() * W;
      g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.55)' : 'rgba(255,240,140,0.55)';
      g.beginPath(); g.arc(x, y, (1 + Math.random() * 1.5) * U, 0, TAU); g.fill();
    }
    const old = land;
    land = document.createElement('canvas');
    land.width = cvs.width; land.height = cvs.height;
    landCtx = land.getContext('2d');
    landCtx.drawImage(landBase, 0, 0);
    if (old) landCtx.drawImage(old, 0, 0, land.width, land.height);   // 痕跡は引き継ぐ
    landCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  // 地面に痕跡を焼き付ける
  function blobPath(c, x, y, r, blobs) {
    c.beginPath();
    for (const b of blobs) {
      const cx = x + b[0] * r, cy = y + b[1] * r * DK, rr = Math.max(0.5, b[2] * r);
      c.moveTo(cx + rr, cy); c.ellipse(cx, cy, rr, rr * DK, 0, 0, TAU);
    }
  }
  function bakeBlob(x, y, r, blobs, col, a) {
    blobPath(landCtx, x, y, r, blobs);
    landCtx.fillStyle = rgb(col, a); landCtx.fill();
  }
  function recoverLand(dt) {
    S.recoverT -= dt;
    if (S.recoverT > 0) return;
    S.recoverT = 2.5;
    landCtx.save(); landCtx.setTransform(1, 0, 0, 1, 0, 0);
    landCtx.globalAlpha = 0.012; landCtx.drawImage(landBase, 0, 0);
    landCtx.restore();
  }

  // ------------------------------------------------------------------ 共通
  function dayInfo() {
    const p = ((S.t + CYCLE * 0.16) % CYCLE) / CYCLE;
    let night;
    if (p < 0.05) night = 1 - p / 0.05;
    else if (p < 0.68) night = 0;
    else if (p < 0.76) night = (p - 0.68) / 0.08;
    else night = 1;
    let dusk = 0;
    if (p > 0.6 && p < 0.8) dusk = 1 - Math.abs(p - 0.7) / 0.1;
    else if (p < 0.1) dusk = 1 - p / 0.1;
    return { p, night: smooth(night), dusk: clamp(dusk, 0, 1) };
  }
  function addP(p) { if (S.parts.length < 460) S.parts.push(p); }
  function sparks(x, y, n, col, spd) {
    spd = spd || 1;
    for (let i = 0; i < n; i++) {
      const a = R(0, TAU), v = R(80, 260) * U * spd;
      const life = R(0.5, 0.95);
      addP({ k: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60 * U, life, max: life, s: R(5, 11) * U, col: col || [255, 245, 170], rot: R(0, TAU), vr: R(-5, 5), g: 220 * U });
    }
  }
  function hearts(x, y, n) {
    for (let i = 0; i < n; i++) {
      const life = R(1.2, 1.9);
      addP({ k: 'heart', x: x + R(-24, 24) * U, y: y + R(-10, 10) * U, vx: R(-20, 20) * U, vy: R(-95, -60) * U, life, max: life, s: R(8, 13) * U, col: pick([[255, 110, 150], [255, 150, 185], [255, 90, 120]]), ph: R(0, TAU) });
    }
  }
  function crumbs(x, y, col, n) {
    for (let i = 0; i < n; i++) {
      const life = R(0.4, 0.75);
      addP({ k: 'crumb', x, y, vx: R(-130, 130) * U, vy: R(-220, -60) * U, life, max: life, s: R(2.5, 5) * U, col, g: 900 * U });
    }
  }
  function fallLeaves(x, y, n, gy, green) {
    for (let i = 0; i < n; i++) {
      addP({ k: 'leaf', x: x + R(-40, 40) * U, y: y + R(-30, 30) * U, vx: R(-30, 30) * U, vy: R(40, 80) * U, life: 99, max: 99, s: R(6, 9) * U,
             col: mix(green || [96, 178, 76], [200, 220, 80], R(0, 0.4)), rot: R(0, TAU), vr: R(-3, 3), gy: gy + R(0, 60) * U, rest: 0, ph: R(0, TAU) });
    }
  }
  function ripple(x, y, r, a) { if (S.ripples.length < 120) S.ripples.push({ x, y, t: 0, dur: R(0.5, 0.8), r: r || 14 * U, a: a || 0.7 }); }

  // ------------------------------------------------------------------ しみ・水たまり
  function makeStain(x, y, col, rMax, a, type) {
    if (S.stains.length > 48) bakeStain(S.stains.shift());
    const n = RI(3, 6), blobs = [[0, 0, 1]];
    for (let i = 0; i < n; i++) { const an = R(0, TAU), d = R(0.3, 0.8); blobs.push([Math.cos(an) * d, Math.sin(an) * d, R(0.25, 0.55)]); }
    S.stains.push({ x, y, col, rMax, r: 0, a, t: 0, dur: R(2.5, 4.5), blobs, type });
  }
  function bakeStain(s) {
    bakeBlob(s.x, s.y, s.rMax, s.blobs, lighten(s.col, 0.18), s.a * 0.8);
    // しみの跡から花が咲くことがある
    if (s.type && s.rMax > 18 * U && Q.rand01() < 0.25 && s.y > L.top) {
      const x = s.x, y = s.y, type = s.type;
      S.sched.push({ t: S.t + R(12, 28), fn: () => addFlower(x, y, type, 0) });
    }
  }
  function updateStains(dt) {
    for (const s of S.stains) {
      s.t += dt;
      s.r = s.rMax * Q.easeOut(s.t / s.dur);
      if (s.t >= s.dur) { bakeStain(s); s.dead = true; }
    }
  }
  function makePuddle(x, y, rMax) {
    const blobs = [[0, 0, 1]];
    for (let i = 0; i < 4; i++) blobs.push([R(-0.65, 0.65), R(-0.5, 0.5), R(0.4, 0.7)]);
    S.puddles.push({ x, y, r: 3 * U, rMax, blobs, dry: false, ph: R(0, TAU) });
  }
  function localRainAt(x) {
    for (const c of S.clouds) if (c.rainT > 0 && Math.abs(c.x - x) < c.s * 1.7) return 1;
    return 0;
  }
  function updatePuddles(dt) {
    for (const p of S.puddles) {
      const wet = S.rainAmt > 0.3 || localRainAt(p.x);
      if (wet) { p.r = Math.min(p.rMax, p.r + dt * (localRainAt(p.x) ? 14 : 9 * S.rainAmt) * U); p.dry = false; }
      else {
        if (!p.dry) { p.dry = true; bakeBlob(p.x, p.y, p.r * 1.1, p.blobs, [70, 96, 40], 0.13); }
        p.r -= dt * 1.4 * U;
        if (p.r < 3 * U) p.dead = true;
      }
    }
  }

  // ------------------------------------------------------------------ 果物
  function rOf(f) { return L.r0 * TYPES[f.type].k * Math.sqrt(Math.min(Math.max(f.mass, 0.05), MASS_CAP)); }
  function deepOf(m) { return clamp((m - 1) / 11, 0, 1); }
  function colOf(f) { const T = TYPES[f.type]; return mix(T.light, T.deep, Math.pow(deepOf(f.mass), 0.8)); }
  function fruitCenter(f) { return { x: f.x, y: f.y - f.z - f.r }; }

  function makeFruit(type, x, y, z, mass) {
    const f = { k: 'fruit', id: S.id++, type, mass: mass || 1, peak: mass || 1, x, y, z: z || 0, vx: 0, vy: 0, vz: 0,
                r: 0, rv: 0, sq: 1, sqv: 0, rot: 0, drag: null, hopT: R(0.8, 1.8), born: S.t, bites: [], called: false,
                dead: false, ph: R(0, TAU), free: S.t + 3 };
    f.r = rOf(f);
    S.fruits.push(f);
    return f;
  }

  function juiceSplash(f, n, power) {
    const T = TYPES[f.type];
    for (let i = 0; i < n; i++) {
      if (S.drops.length > 160) break;
      S.drops.push({ x: f.x + R(-0.5, 0.5) * f.r, y: f.y + R(-0.3, 0.3) * f.r * DK, z: f.z + f.r * R(0.5, 1.4),
                     vx: R(-1, 1) * 230 * U * power, vy: R(-0.5, 1) * 130 * U * power, vz: R(120, 330) * U * power,
                     col: T.juice, s: R(3, 6.5) * U, type: f.type });
    }
  }
  function updateDrops(dt) {
    for (const d of S.drops) {
      d.vz -= G * U * dt; d.z += d.vz * dt; d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.z <= 0) {
        d.dead = true;
        if (d.y > L.horizon && Q.rand01() < 0.75) makeStain(d.x, clamp(d.y, L.horizon + 4 * U, H), d.col, R(6, 13) * U, 0.38, d.type);
      }
    }
  }

  function updateFruits(dt) {
    const hopBoost = S.firstGiant < 0 ? 1.5 : 1;
    for (const f of S.fruits) {
      if (f.dead) continue;
      const rT = rOf(f);
      f.rv += ((rT - f.r) * 240 - f.rv * 15) * dt; f.r += f.rv * dt;
      if (f.r < 2) f.r = 2;
      f.sqv += ((1 - f.sq) * 300 - f.sqv * 10) * dt; f.sq += f.sqv * dt;
      f.sq = clamp(f.sq, 0.6, 1.5);
      if (f.drag !== null) { dragFollow(f, dt); continue; }
      if (f.z > 0 || f.vz > 0) {
        f.vz -= G * U * dt; f.z += f.vz * dt;
        if (f.z <= 0) {
          f.z = 0;
          const imp = -f.vz;
          if (imp > 140 * U) {
            f.vz = imp * 0.36;
            f.sq = 1 + Math.min(0.3, imp / (2400 * U)); f.sqv = 0;
            Snd.thud(Math.min(1, imp / (1400 * U)));
            if (imp > 700 * U) juiceSplash(f, 2, 0.6);
          } else f.vz = 0;
        }
      }
      f.x += f.vx * dt; f.y += f.vy * dt;
      const k = Math.exp(-(f.z > 0.5 ? 0.25 : 3.0) * dt);
      f.vx *= k; f.vy *= k;
      const tilt = clamp(f.vx / (500 * U), -0.35, 0.35);
      f.rot += (tilt - f.rot) * Math.min(1, dt * 6);
      bounds(f);
      if (f.z === 0 && f.vz === 0 && f.mass < GIANT && !f.called && S.t > f.free) {
        f.hopT -= dt * hopBoost;
        if (f.hopT <= 0) tryHop(f);
      }
    }
  }
  function bounds(f) {
    const mx = f.r * 0.8;
    if (f.x < L.left + mx) { f.x = L.left + mx; f.vx = Math.abs(f.vx) * 0.5; }
    if (f.x > L.right - mx) { f.x = L.right - mx; f.vx = -Math.abs(f.vx) * 0.5; }
    if (f.y < L.top) { f.y = L.top; f.vy = Math.abs(f.vy) * 0.4; }
    if (f.y > L.bottom) { f.y = L.bottom; f.vy = -Math.abs(f.vy) * 0.4; }
  }
  function dragFollow(f, dt) {
    const p = S.ptr.get(f.drag);
    if (!p) { f.drag = null; return; }
    const cxT = p.x + p.gx, cyT = p.y + p.gy;
    const gs = cyT + f.r;
    const LIFT = 26 * U;
    const y = clamp(gs + LIFT, L.top, L.bottom);
    const z = Math.max(0, y - gs);
    const x = clamp(cxT, L.left + f.r * 0.6, L.right - f.r * 0.6);
    const a = Math.min(1, dt * 26);
    f.x += (x - f.x) * a; f.y += (y - f.y) * a; f.z += (z - f.z) * a;
    f.vx = f.vy = f.vz = 0;
    f.rot += (clamp(p.vx / (1600 * U), -0.4, 0.4) - f.rot) * a;
  }
  // 同じ果物どうしは ぴょんぴょん 近づいていく（放っておいても くっつく）
  function tryHop(f) {
    const age = S.t - f.born;
    const range = 220 * U + 24 * U * Math.min(age, 45);
    let best = null, bs = 0, bd = 0;
    for (const g of S.fruits) {
      if (g === f || g.dead || g.type !== f.type || g.drag !== null) continue;
      const dx = g.x - f.x, dy = (g.y - f.y) / DK, d = Math.hypot(dx, dy);
      if (d > range + g.r) continue;
      const sc = (g.mass + 0.5) / (d + 60 * U);
      if (sc > bs) { bs = sc; best = g; bd = d; }
    }
    if (!best) { f.hopT = R(1.2, 2.4); return; }
    const dx = best.x - f.x, dy = best.y - f.y, dd = Math.hypot(dx, dy) || 1;
    const gap = Math.max(0, bd - (f.r + best.r) * 0.8);
    let sp = 210 * U / Math.pow(f.mass, 0.3);
    sp = Math.min(sp, gap * 2.6 + 50 * U);
    f.vx = dx / dd * sp; f.vy = dy / dd * sp;
    f.vz = 240 * U / Math.pow(f.mass, 0.25);
    f.sq = 0.8; f.sqv = 0;
    f.hopT = R(0.55, 1.0);
    if (Q.rand01() < 0.2) Snd.tiny();
  }

  function collide() {
    const F = S.fruits;
    for (let i = 0; i < F.length; i++) {
      const a = F[i]; if (a.dead) continue;
      for (let j = i + 1; j < F.length; j++) {
        const b = F[j]; if (b.dead) continue;
        if (a.dead) break;
        const dx = b.x - a.x, dy = (b.y - a.y) / DK, rr = a.r + b.r;
        if (Math.abs(dx) > rr || Math.abs(dy) > rr) continue;
        const d = Math.hypot(dx, dy) || 0.001;
        if (d >= rr) continue;
        const dz = Math.abs(a.z - b.z);
        const dragged = a.drag !== null || b.drag !== null;
        if (a.type === b.type && dz < rr * (dragged ? 1.1 : 0.6) && d < rr * 0.96) { merge(a, b); continue; }
        if (dz > Math.min(a.r, b.r) * 1.2) continue;
        if (a.drag !== null && b.drag !== null) continue;
        let wa, wb;
        if (a.drag !== null) { wa = 0; wb = 1; } else if (b.drag !== null) { wa = 1; wb = 0; }
        else { wa = b.mass / (a.mass + b.mass); wb = 1 - wa; }
        const ov = (rr - d) * 0.5, nx = dx / d, ny = dy / d;
        a.x -= nx * ov * wa; a.y -= ny * DK * ov * wa;
        b.x += nx * ov * wb; b.y += ny * DK * ov * wb;
        a.vx -= nx * ov * wa * 5; a.vy -= ny * ov * wa * 3;
        b.vx += nx * ov * wb * 5; b.vy += ny * ov * wb * 3;
      }
    }
  }

  function merge(a, b) {
    let big = a, small = b;
    if (b.mass > a.mass || (b.mass === a.mass && b.drag !== null)) { big = b; small = a; }
    const tot = big.mass + small.mass;
    const sc = fruitCenter(small);
    if (big.drag === null && small.drag === null) {
      const w = small.mass / tot;
      big.x = lerp(big.x, small.x, w); big.y = lerp(big.y, small.y, w);
    }
    if (small.drag !== null) {
      const p = S.ptr.get(small.drag);
      if (p) { p.fruit = null; p.mode = 'done'; }
      small.drag = null;
    }
    const wasGiant = big.mass >= GIANT;
    big.mass = tot; big.peak = Math.max(big.peak, tot); big.born = Math.min(big.born, small.born);
    if (big.bites.length) big.bites.splice(0, 2);
    big.sq = 0.84; big.sqv = 0;
    small.dead = true;
    if (small.called) {
      big.called = true;
      for (const an of S.animals) if (an.fruit === small) { an.fruit = big; an.slot = freeSlot(big, !!KINDS[an.kind].fly, an); an.state = 'come'; }
    }
    S.ghosts.push({ type: small.type, x: sc.x, y: sc.y, r: small.r, col: colOf(small), deep: deepOf(small.mass), t: 0, to: big });
    const c = fruitCenter(big);
    sparks(c.x, c.y, Math.min(20, 5 + tot), lighten(TYPES[big.type].glow, 0.4), 0.8 + Math.min(1, tot / 10));
    juiceSplash(big, 3 + Math.min(6, Math.floor(tot / 2)), 1);
    makeStain(lerp(big.x, small.x, 0.5), lerp(big.y, small.y, 0.5) + 4 * U, TYPES[big.type].juice, (14 + 4 * Math.sqrt(tot)) * U, 0.4, big.type);
    Snd.pop(tot);
    if (tot >= GIANT && !wasGiant) {
      sparks(c.x, c.y, 26, [255, 255, 220], 1.6);
      S.ripples.push({ x: big.x, y: big.y, t: 0, dur: 1.2, r: big.r * 2.2, a: 0.9, gold: true });
    }
    if (tot >= GIANT && !big.called) callAnimals(big);
  }
  function updateGhosts(dt) {
    for (const g of S.ghosts) {
      g.t += dt / 0.16;
      if (g.t >= 1 || g.to.dead) { g.dead = true; continue; }
      const c = fruitCenter(g.to);
      g.x += (c.x - g.x) * Math.min(1, dt * 14); g.y += (c.y - g.y) * Math.min(1, dt * 14);
    }
  }

  // ------------------------------------------------------------------ 木
  function makeTree(type, x, y, back) {
    const t = { k: 'tree', id: S.id++, type, x, y, back, g: back ? 1 : 0.02, shake: 0, ph: R(0, TAU), dropT: R(3, 8), hang: [],
                green: back ? pick(GREENS) : mix([116, 192, 84], pick(GREENS), 0.5), fade: 1, fx: x / W, boost: 1, stage: 0 };
    for (const h of (back ? HANG_BACK : HANG_YOUNG)) {
      t.hang.push({ ox: h[0] + R(-0.05, 0.05), oy: h[1] + R(-0.05, 0.05), rip: back ? R(0.55, 1) : 0, has: back, regrow: R(1, 6) });
    }
    return t;
  }
  function treeGeo(t) {
    const sway = Math.sin(S.t * 0.9 + t.ph) * 2 * U * (1 + Math.abs(S.wind) * 2) + t.shake * Math.sin(S.t * 38) * 8 * U;
    if (t.back) return { cx: t.x + sway, cy: t.y - 165 * U, R: 105 * U, th: 118 * U, tw: 13 * U };
    const k = clamp((t.g - 0.5) / 0.5, 0, 1);
    const sc = 0.62 * (0.3 + 0.7 * smooth(k));
    return { cx: t.x + sway * 0.7, cy: t.y - 165 * U * sc, R: 105 * U * sc, th: 118 * U * sc, tw: 13 * U * sc };
  }
  function hangPos(t, h, geo) {
    geo = geo || treeGeo(t);
    const r = (t.back ? 13 : 10) * U * (0.45 + 0.55 * clamp((h.rip - 0.12) / 0.88, 0, 1));
    return { x: geo.cx + h.ox * geo.R * 0.8, y: geo.cy + h.oy * geo.R * 0.8 + r * 0.6, r };
  }
  function dropFromTree(t, h, target) {
    const pos = hangPos(t, h);
    const r0 = L.r0 * TYPES[t.type].k;
    let gx, gy;
    if (target) {
      gx = target.x + R(-1, 1) * (target.r + 40 * U); gy = target.y + R(-40, 40) * U;
    } else if (t.back) {
      gx = pos.x + R(-30, 30) * U; gy = R(L.top + 10 * U, L.top + (L.bottom - L.top) * 0.6);
    } else {
      gx = pos.x + R(-30, 30) * U; gy = t.y + R(16, 90) * U;
    }
    gx = clamp(gx, L.left + r0, L.right - r0); gy = clamp(gy, L.top, L.bottom);
    const z = Math.max(0, gy - r0 - pos.y);
    const f = makeFruit(t.type, pos.x, gy, z);
    f.r = Math.max(4, pos.r);
    const tf = Math.sqrt(2 * Math.max(z, 1) / (G * U)) || 0.3;
    f.vx = (gx - pos.x) / Math.max(0.25, tf);
    h.has = false; h.rip = 0; h.regrow = R(6, 14);
    t.shake = Math.max(t.shake, 0.45);
    return f;
  }
  function forceDrop(t, n, target) {
    for (let i = 0; i < n; i++) {
      if (S.fruits.length >= HARD_CAP) return;
      let h = t.hang.filter(h => h.has).sort((a, b) => b.rip - a.rip)[0];
      if (!h) { h = pick(t.hang); h.has = true; }
      h.rip = 1;
      dropFromTree(t, h, target);
    }
  }
  function updateTree(t, dt) {
    t.shake = Math.max(0, t.shake - dt * 1.5);
    if (!t.back && t.g < 1) {
      let rate = t.id === S.firstTreeId ? 1 / 30 : 1 / 75;
      rate *= 1 + S.rainAmt * 1.8 + localRainAt(t.x) * 2;
      rate *= t.boost;
      t.boost = Math.max(1, t.boost - dt * 0.6);
      t.g = Math.min(1, t.g + rate * dt);
      const st = t.g >= 1 ? 4 : t.g >= 0.85 ? 3 : t.g >= 0.5 ? 2 : t.g >= 0.25 ? 1 : 0;
      if (st > t.stage) {
        t.stage = st;
        const geo = treeGeo(t);
        sparks(t.x, st >= 2 ? geo.cy : t.y - 30 * U, 10 + st * 3, [200, 255, 170], 0.9);
        Snd.sprout();
      }
    }
    if (t.g >= 0.85) {
      const rr = 1 / (t.back ? 20 : 24) * (1 + S.rainAmt);
      for (const h of t.hang) {
        if (!h.has) { h.regrow -= dt; if (h.regrow <= 0) { h.has = true; h.rip = 0; } }
        else h.rip = Math.min(1, h.rip + dt * rr);
      }
      t.dropT -= dt;
      if (t.dropT <= 0) {
        t.dropT = t.back ? R(6, 12) : R(10, 18);
        if (S.fruits.length < SOFT_CAP) {
          const ready = t.hang.filter(h => h.has && h.rip >= 1);
          if (ready.length) dropFromTree(t, pick(ready));
        }
      }
    }
  }
  // 若木は少し奥にあるものとして描く（すぐ後ろの果物が隠れないように）
  function treeBack(t) { return t.g < 0.5 ? 2 * U : 70 * U * (0.4 + 0.6 * clamp((t.g - 0.5) / 0.5, 0, 1)); }
  // 若木の幹に果物がめりこまないように押し出す
  function trunkPush() {
    for (const t of S.trees) {
      if (t.back || t.g < 0.3) continue;
      const tr = (t.g < 0.5 ? 10 : 22) * U;
      for (const f of S.fruits) {
        if (f.dead || f.drag !== null || f.z > f.r) continue;
        const dx = f.x - t.x, dy = (f.y - t.y) / DK, d = Math.hypot(dx, dy) || 0.01;
        const min = tr + f.r * 0.55;
        if (d < min) { const k = (min - d) * 0.5; f.x += dx / d * k; f.y += dy / d * k * DK; f.vx += dx / d * 20 * U; }
      }
    }
  }
  function countYoung() { let n = 0; for (const t of S.trees) if (!t.back) n++; return n; }

  // ------------------------------------------------------------------ 花
  function addFlower(x, y, type, g) {
    if (S.flowers.length >= MAX_FLOWERS) return null;
    if (y < L.horizon + 30 * U || y > H - 6 * U || x < 10 * U || x > W - 10 * U) return null;
    const T = TYPES[type];
    const fl = { k: 'flower', x, y, type, g: g || 0, n: RI(3, 5), ph: R(0, TAU), spreadT: R(25, 45),
                 cols: [pick(T.petals), pick(T.petals), pick(T.petals)], size: R(0.9, 1.25) };
    S.flowers.push(fl);
    return fl;
  }
  function updateFlowers(dt) {
    const n = S.flowers.length;
    for (let i = 0; i < n; i++) {
      const fl = S.flowers[i];
      if (fl.g < 1) { fl.g = Math.min(1, fl.g + dt / 22 * (1 + S.rainAmt * 2 + localRainAt(fl.x) * 2)); continue; }
      fl.spreadT -= dt;
      if (fl.spreadT <= 0) {
        fl.spreadT = R(45, 90);
        if (S.flowers.length >= MAX_FLOWERS || Q.rand01() < 0.4) continue;
        for (let k = 0; k < 3; k++) {
          const a = R(0, TAU), d = R(40, 90) * U;
          const x = fl.x + Math.cos(a) * d, y = clamp(fl.y + Math.sin(a) * d * DK, L.top - 10 * U, H - 8 * U);
          if (S.flowers.some(o => Math.hypot(o.x - x, (o.y - y) / DK) < 26 * U)) continue;
          addFlower(x, y, fl.type, 0);
          break;
        }
      }
    }
  }

  // ------------------------------------------------------------------ 種
  function finishFruit(f) {
    f.dead = true;
    const c = fruitCenter(f);
    const n = f.peak >= 12 ? 3 : 2;
    const batch = { tree: false };
    for (let i = 0; i < n; i++) {
      S.seeds.push({ k: 'seed', x: f.x, y: f.y, z: Math.max(10 * U, f.r), vx: R(-1, 1) * 110 * U, vy: R(-0.4, 1) * 70 * U, vz: R(170, 280) * U,
                     type: f.type, state: 'fly', t: 0, batch, rot: R(0, TAU) });
    }
    sparks(c.x, c.y, 22, [255, 250, 200], 1.3);
    hearts(c.x, c.y - 10 * U, 4);
    makeStain(f.x, f.y + 2 * U, TYPES[f.type].juice, (26 + f.peak) * U, 0.34, f.type);
    for (const a of S.animals) if (a.fruit === f) toHappy(a);
    Snd.stopSfx1Early();
    Snd.happy();
  }
  function updateSeeds(dt) {
    for (const s of S.seeds) {
      if (s.state === 'fly') {
        s.vz -= G * U * dt; s.z += s.vz * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.rot += dt * 8;
        s.x = clamp(s.x, 40 * U, W - 40 * U); s.y = clamp(s.y, L.top, L.bottom);
        if (s.z <= 0) {
          s.z = 0;
          if (s.vz < -120 * U) { s.vz *= -0.35; s.vx *= 0.5; s.vy *= 0.5; }
          else { s.state = 'rest'; s.t = 0; s.vz = 0; }
        }
      } else if (s.state === 'rest') {
        s.t += dt; if (s.t > 1.2) { s.state = 'sink'; s.t = 0; }
      } else if (s.state === 'sink') {
        s.t += dt; if (s.t > 1.3) { plantSeed(s); s.dead = true; }
      }
    }
  }
  function plantSeed(s) {
    bakeBlob(s.x, s.y + 2 * U, 13 * U, [[0, 0, 1], [0.5, 0.1, 0.5], [-0.5, 0.1, 0.5]], [130, 92, 52], 0.35);
    let asTree = false;
    if (!s.batch.tree && countYoung() < MAX_YOUNG_TREES && s.y > L.top + 24 * U && s.y < L.bottom - 8 * U && s.x > 80 * U && s.x < W - 80 * U) {
      asTree = true;
      for (const t of S.trees) {
        const dx = t.x - s.x, dy = (t.y - s.y) / DK;
        if (Math.hypot(dx, dy) < (t.back ? 175 : 155) * U) { asTree = false; break; }
      }
    }
    if (asTree) {
      s.batch.tree = true;
      const t = makeTree(s.type, s.x, s.y, false);
      S.trees.push(t);
      if (S.firstTreeId < 0) S.firstTreeId = t.id;
    } else {
      addFlower(s.x, s.y, s.type, 0.02);
    }
    sparks(s.x, s.y - 10 * U, 10, [190, 255, 150], 0.8);
    Snd.sprout();
  }

  // ------------------------------------------------------------------ 動物
  function makeAnimal(kind) {
    const K = KINDS[kind];
    const a = { k: 'animal', id: S.id++, kind, x: 0, y: 0, z: 0, face: 1, state: 'come', fruit: null, slot: 0, ph: R(0, 6), cph: 0,
                chomp: 0, biteT: 1, t: R(0, 10), mood: 'normal', blinkT: R(1, 4), hopZ: 0, hopV: 0, col: pick(K.cols), resident: false,
                idleT: 0, tx: 0, ty: 0, happyT: 0, stepD: 0, stepSide: 1, joy: 0, zzT: 1, delay: 0, flying: false, walking: false,
                spd: R(0.9, 1.1), s: K.s * U * R(0.94, 1.06) };
    S.animals.push(a);
    return a;
  }
  function freeSlot(f, bird, self) {
    const used = new Set();
    for (const a of S.animals) if (a !== self && a.fruit === f && !!KINDS[a.kind].fly === bird) used.add(a.slot);
    for (let i = 0; ; i++) if (!used.has(i)) return i;
  }
  function assign(a, f) {
    a.fruit = f; a.state = 'come'; a.slot = freeSlot(f, !!KINDS[a.kind].fly, a); a.mood = 'normal'; a.joy = 0.6;
  }
  function recruit(f) {
    let best = null, bd = Infinity;
    for (const a of S.animals) {
      if (!a.resident || a.fruit || !(a.state === 'idle' || a.state === 'wander' || a.state === 'sleep')) continue;
      const d = Math.hypot(a.x - f.x, a.y - f.y);
      if (d < bd) { bd = d; best = a; }
    }
    if (best) { assign(best, f); Snd.squeak(best.kind); hearts(best.x, best.y - 60 * U, 1); }
    return best;
  }
  function spawnFor(f) {
    const here = S.animals.filter(a => a.fruit === f);
    const birds = here.filter(a => a.kind === 'bird').length;
    let kind = null;
    for (let i = 0; i < 6; i++) {
      const k = pick(KIND_BAG);
      if (k === 'bird' && birds >= 2) continue;
      kind = k;
      if (!here.some(a => a.kind === k)) break;
    }
    if (!kind) kind = 'rabbit';
    const a = makeAnimal(kind);
    const side = (f.x < W / 2) === (Q.rand01() < 0.75) ? -1 : 1;
    if (KINDS[kind].fly) {
      a.x = clamp(f.x + side * R(280, 480) * U, -60 * U, W + 60 * U); a.y = clamp(f.y + R(-40, 40) * U, L.top, L.bottom); a.z = R(320, 440) * U; a.flying = true;
    } else {
      a.x = side < 0 ? -80 * U : W + 80 * U; a.y = clamp(f.y + R(-70, 70) * U, L.top, L.bottom);
    }
    a.face = side < 0 ? 1 : -1;
    a.delay = R(0, 1.0) + here.length * 0.35;
    assign(a, f);
    return a;
  }
  function callAnimals(f) {
    f.called = true;
    if (S.firstGiant < 0) S.firstGiant = S.t;
    Snd.fanfare();
    Snd.playSfx1();
    S.callT = 0;
  }
  function animalDirector(dt) {
    S.callT -= dt;
    if (S.callT > 0) return;
    S.callT = 0.8;
    for (const f of S.fruits) {
      if (f.dead) continue;
      if (f.mass >= GIANT && !f.called) callAnimals(f);
      if (!f.called) continue;
      let n = 0;
      for (const a of S.animals) if (a.fruit === f && (a.state === 'come' || a.state === 'eat')) n++;
      const want = clamp(Math.floor(f.mass / 3), 2, 5);
      while (n < want) {
        const a = recruit(f) || (S.animals.length < MAX_ANIMALS ? spawnFor(f) : null);
        if (!a) break;
        n++;
      }
    }
  }
  function slotPos(a, f) {
    const K = KINDS[a.kind], s = a.s, r = f.r;
    if (K.fly) {
      const off = [[-0.2, 1], [0.24, -1], [-0.48, 1], [0.5, -1]][a.slot % 4];
      const ox = off[0] * r;
      const top = r + Math.sqrt(Math.max(0, r * r - ox * ox)) - 4 * U;
      return { x: f.x + ox, y: f.y + 1.5 * U, z: f.z + top, face: off[1] };
    }
    const mh = -K.mouth[1] * s, mf = K.mouth[0] * s;
    const i = a.slot % 4, ring = Math.floor(a.slot / 4);
    if (i < 2) {
      const side = i === 0 ? -1 : 1;
      const hw = halfW(r, mh);
      return { x: f.x + side * (hw + mf - 6 * U + ring * 34 * U), y: f.y + 3 * U + ring * 12 * U, z: 0, face: -side };
    }
    const side = i === 2 ? -1 : 1;
    const yOff = Math.min(r * 0.3 + 12 * U, mh * 0.55);
    const hw = halfW(r, mh - yOff);
    return { x: f.x + side * (hw * 0.72 + mf - 4 * U + ring * 30 * U), y: f.y + yOff + ring * 12 * U, z: 0, face: -side };
  }
  function halfW(r, h) { if (h <= 0 || h >= 2 * r) return 0; return Math.sqrt(2 * h * r - h * h); }

  function moveTo(a, tx, ty, sp, dt) {
    const dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy);
    if (d < 3 * U) return true;
    const st = Math.min(d, sp * dt);
    a.x += dx / d * st; a.y += dy / d * st;
    if (Math.abs(dx) > 2 * U) a.face = dx > 0 ? 1 : -1;
    a.walking = true; a.ph += st / (7 * U);
    if (!KINDS[a.kind].fly && a.z === 0 && a.x > 0 && a.x < W) {
      a.stepD += st;
      if (a.stepD > 24 * U) { a.stepD = 0; footprint(a); }
    }
    return false;
  }
  function footprint(a) {
    a.stepSide = -a.stepSide;
    const wet = S.rainAmt > 0.3 || S.puddles.some(p => Math.hypot(p.x - a.x, (p.y - a.y) / DK) < p.r * 1.3);
    const col = wet ? [92, 70, 40] : [52, 92, 34];
    const px = a.x - a.face * 6 * U, py = a.y + a.stepSide * 3 * U;
    const s = a.s / U;
    landCtx.fillStyle = rgb(col, wet ? 0.3 : 0.16);
    landCtx.beginPath(); landCtx.ellipse(px, py, 4.5 * U * s, 2.5 * U * s, 0, 0, TAU); landCtx.fill();
    if (a.kind !== 'rabbit') { landCtx.beginPath(); landCtx.ellipse(px + a.face * 12 * U * s, py - a.stepSide * 4 * U, 4 * U * s, 2.2 * U * s, 0, 0, TAU); landCtx.fill(); }
  }
  function bite(a, f) {
    const K = KINDS[a.kind];
    f.mass -= 0.42;
    const c = fruitCenter(f);
    const mx = a.x + a.face * K.mouth[0] * a.s, my = a.y - a.z - a.hopZ + K.mouth[1] * a.s;
    const ang = Math.atan2(my - c.y, mx - c.x);
    if (f.bites.every(b => Q.angDiff(b, ang) > 0.85)) { f.bites.push(ang); if (f.bites.length > 6) f.bites.shift(); }
    const T = TYPES[f.type];
    const bx = c.x + Math.cos(ang) * f.r, by = c.y + Math.sin(ang) * f.r;
    crumbs(bx, by, T.flesh, 4);
    crumbs(bx, by, colOf(f), 2);
    if (Q.rand01() < 0.7) {
      S.drops.push({ x: bx, y: f.y + R(-4, 8) * U, z: Math.max(2, f.y - by), vx: R(-60, 60) * U, vy: R(-10, 40) * U, vz: R(40, 140) * U, col: T.juice, s: R(3, 5) * U, type: f.type });
    }
    f.sq = 0.93; f.sqv = -1;
    Snd.chomp();
    if (f.mass <= 0.45) finishFruit(f);
  }
  function toHappy(a) {
    a.state = 'happy'; a.happyT = R(1.3, 1.9); a.fruit = null; a.chomp = 0;
    hearts(a.x, a.y - a.z - 70 * a.s, 1);
  }
  function afterHappy(a) {
    const K = KINDS[a.kind];
    if (!K.fly && !a.resident) {
      let res = 0; for (const o of S.animals) if (o.resident) res++;
      if (res < MAX_RES && Q.rand01() < 0.55) a.resident = true;
    }
    if (a.resident) { a.state = 'idle'; a.idleT = R(1, 3); }
    else {
      a.state = 'leave';
      a.tx = a.x < W / 2 ? -110 * U : W + 110 * U; a.ty = a.y;
      if (K.fly) { a.flying = true; }
    }
  }
  function updateAnimal(a, dt) {
    const K = KINDS[a.kind];
    a.t += dt; a.walking = false;
    if (a.delay > 0) { a.delay -= dt; return; }
    if (a.joy > 0) a.joy -= dt;
    a.blinkT -= dt; if (a.blinkT < -0.15) a.blinkT = R(2, 5);
    if (a.hopZ > 0 || a.hopV > 0) { a.hopV -= G * U * dt; a.hopZ += a.hopV * dt; if (a.hopZ <= 0) { a.hopZ = 0; a.hopV = 0; } }
    const f = a.fruit;
    switch (a.state) {
      case 'come': {
        a.chomp *= 0.85;
        if (!f || f.dead) { toHappy(a); break; }
        const sp = slotPos(a, f);
        if (K.fly) {
          const d = Math.hypot(sp.x - a.x, sp.y - a.y);
          const zt = d > 60 * U ? Math.max(sp.z, 140 * U) : sp.z;
          a.z += (zt - a.z) * Math.min(1, dt * 2.6);
          a.flying = true;
          if (moveTo(a, sp.x, sp.y, K.speed * U, dt) && Math.abs(a.z - sp.z) < 8 * U) { a.state = 'eat'; a.flying = false; }
        } else if (moveTo(a, sp.x, sp.y, K.speed * U * a.spd, dt)) { a.state = 'eat'; }
        if (a.state === 'eat') { a.face = sp.face; a.biteT = R(0.35, 0.8); }
        break;
      }
      case 'eat': {
        if (!f || f.dead) { toHappy(a); break; }
        const sp = slotPos(a, f);
        if (Math.hypot(sp.x - a.x, sp.y - a.y) > 44 * U || (K.fly && Math.abs(sp.z - a.z) > 44 * U)) { a.state = 'come'; break; }
        const k = Math.min(1, dt * 6);
        a.x += (sp.x - a.x) * k; a.y += (sp.y - a.y) * k;
        if (K.fly) { a.z += (sp.z - a.z) * k; a.flying = false; }
        a.face = sp.face;
        if (f.drag !== null || f.z > 8 * U) { a.chomp *= 0.9; break; }
        a.cph += dt * 9; a.chomp = 0.5 + 0.5 * Math.sin(a.cph);
        a.biteT -= dt;
        if (a.biteT <= 0) { a.biteT = R(0.75, 1.15); bite(a, f); }
        break;
      }
      case 'happy': {
        a.chomp = 0;
        if (K.fly && a.z > 0) { a.z = Math.max(0, a.z - 160 * U * dt); a.flying = a.z > 4 * U; }
        a.happyT -= dt;
        if (a.hopZ === 0 && a.hopV === 0 && a.happyT > 0.35) a.hopV = R(200, 260) * U;
        if (a.happyT <= 0) afterHappy(a);
        break;
      }
      case 'leave': {
        if (K.fly) { a.flying = true; a.z += 150 * U * dt; }
        if (moveTo(a, a.tx, a.ty, K.speed * U, dt) || a.x < -100 * U || a.x > W + 100 * U || a.z > H) a.dead = true;
        break;
      }
      case 'idle': {
        a.chomp = 0;
        if (S.night > 0.6) { a.state = 'sleep'; break; }
        a.idleT -= dt;
        if (Q.rand01() < dt * 0.25) a.face = -a.face;
        if (a.idleT <= 0) { a.state = 'wander'; a.tx = R(L.left + 60 * U, L.right - 60 * U); a.ty = R(L.top + 20 * U, L.bottom - 10 * U); }
        break;
      }
      case 'wander': {
        if (S.night > 0.6) { a.state = 'sleep'; break; }
        if (moveTo(a, a.tx, a.ty, K.speed * U * 0.5, dt)) { a.state = 'idle'; a.idleT = R(3, 8); }
        break;
      }
      case 'sleep': {
        if (S.night < 0.3) { a.state = 'idle'; a.idleT = R(1, 3); break; }
        a.zzT -= dt;
        if (a.zzT <= 0) {
          a.zzT = R(1.3, 2.2);
          addP({ k: 'bub', x: a.x + a.face * 20 * a.s, y: a.y - KINDS[a.kind].h * 0.8 * a.s, vx: 10 * U, vy: -22 * U, life: 2.2, max: 2.2, s: R(4, 7) * U });
        }
        break;
      }
    }
    if (a.state === 'sleep' && a.joy <= 0) a.mood = 'sleep';
    else if (a.state === 'happy' || a.joy > 0) a.mood = 'happy';
    else a.mood = a.blinkT < 0 ? 'blink' : 'normal';
  }

  // ------------------------------------------------------------------ 天気・空
  function initSky() {
    S.clouds.length = 0;
    for (let i = 0; i < 5; i++) {
      S.clouds.push({ x: (i + R(0, 0.6)) * W / 4.6, y: R(32, 118) * U, s: R(24, 36) * U, v: R(5, 12) * U, rainT: 0, acc: 0, squish: 0 });
    }
    S.stars.length = 0;
    for (let i = 0; i < 80; i++) S.stars.push({ x: R(0, W), y: R(0, L.horizon * 0.95), s: R(1, 2.6) * U, ph: R(0, TAU) });
    S.butterflies.length = 0;
    for (let i = 0; i < 3; i++) S.butterflies.push({ x: R(0, W), y: R(L.top, L.bottom), tx: R(0, W), ty: R(L.top, L.bottom), vx: 0, vy: 0, t: R(0, 10), col: pick([[255, 200, 80], [255, 150, 200], [150, 200, 255], [255, 255, 255]]) });
    S.fireflies.length = 0;
    for (let i = 0; i < 18; i++) S.fireflies.push({ x: R(0, W), y: R(L.horizon, H), ph: R(0, TAU), sp: R(0.5, 1.2) });
  }
  function spawnRainDrop(x0, x1, y0) {
    if (S.rain.length > 280) return;
    S.rain.push({ x: R(x0, x1), y: y0, vy: R(900, 1200) * U, gy: R(L.horizon + 4 * U, H), len: R(14, 24) * U });
  }
  function updateWeather(dt) {
    S.nextRain -= dt;
    if (!S.rainOn && S.nextRain <= 0) { S.rainOn = true; S.rainLeft = R(16, 22); }
    if (S.rainOn) { S.rainLeft -= dt; if (S.rainLeft <= 0) { S.rainOn = false; S.nextRain = R(100, 140); S.rainbowT = 26; Snd.playSfx2(1.0); } }
    S.rainAmt += ((S.rainOn ? 1 : 0) - S.rainAmt) * Math.min(1, dt * 0.5);
    if (S.rainbowT > 0) S.rainbowT -= dt;
    S.rainbow += ((S.rainbowT > 0 && !S.rainOn ? 1 : 0) - S.rainbow) * Math.min(1, dt * 0.4);
    S.rainAcc += S.rainAmt * 170 * dt;
    while (S.rainAcc > 1) { S.rainAcc--; spawnRainDrop(-40 * U, W + 40 * U, -20 * U); }
    let local = 0;
    for (const c of S.clouds) {
      c.x += (c.v + S.wind * 30 * U) * dt;
      if (c.x > W + c.s * 3) c.x = -c.s * 3;
      if (c.x < -c.s * 3) c.x = W + c.s * 3;
      c.squish = Math.max(0, c.squish - dt * 2);
      if (c.rainT > 0) {
        c.rainT -= dt; local = 1;
        c.acc += 70 * dt;
        while (c.acc > 1) { c.acc--; spawnRainDrop(c.x - c.s * 1.4, c.x + c.s * 1.4, c.y + c.s * 0.6); }
      }
    }
    if (S.rainAmt > 0.5 && S.puddles.length < 6) {
      S.pudT -= dt;
      if (S.pudT <= 0) {
        S.pudT = R(2, 4);
        for (let k = 0; k < 6; k++) {
          const x = R(L.left + 70 * U, L.right - 70 * U), y = R(L.top + 30 * U, L.bottom - 20 * U), r = R(50, 100) * U;
          if (S.puddles.some(p => Math.hypot(p.x - x, (p.y - y) / DK) < (p.rMax + r) * 1.1)) continue;
          makePuddle(x, y, r); break;
        }
      }
    }
    for (const d of S.rain) {
      d.y += d.vy * dt; d.x += S.wind * 50 * U * dt;
      if (d.y >= d.gy) {
        d.dead = true;
        const inP = S.puddles.some(p => Math.hypot(p.x - d.x, (p.y - d.gy) / DK) < p.r);
        ripple(d.x, d.gy, (inP ? 12 : 5) * U, inP ? 0.8 : 0.45);
      }
    }
    S.windT -= dt;
    if (S.windT <= 0) {
      S.windT = R(6, 14);
      S.windTarget = Q.rand01() < 0.3 ? R(-1, 1) : R(-0.3, 0.3);
      if (Math.abs(S.windTarget) > 0.6) {
        for (const t of S.trees) if (t.back || t.g > 0.6) { const g = treeGeo(t); fallLeaves(g.cx, g.cy, 1, t.y, t.green); }
      }
    }
    S.wind += (S.windTarget - S.wind) * Math.min(1, dt * 0.6);
    Snd.setRain(Math.max(S.rainAmt, local * 0.6));
  }
  function updateCritters(dt) {
    for (const b of S.butterflies) {
      b.t += dt;
      const dx = b.tx - b.x, dy = b.ty - b.y, d = Math.hypot(dx, dy);
      if (d < 20 * U || Q.rand01() < dt * 0.1) {
        if (S.flowers.length && Q.rand01() < 0.6) { const f = pick(S.flowers); b.tx = f.x; b.ty = f.y - 30 * U; }
        else { b.tx = R(0, W); b.ty = R(L.horizon - 40 * U, L.bottom - 40 * U); }
      }
      b.vx += (dx / (d || 1) * 70 * U - b.vx) * dt * 1.2 + Math.sin(b.t * 5) * 40 * U * dt;
      b.vy += (dy / (d || 1) * 70 * U - b.vy) * dt * 1.2 + Math.cos(b.t * 6.3) * 60 * U * dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
      for (const p of S.ptr.values()) { const ex = b.x - p.x, ey = b.y - p.y, ed = Math.hypot(ex, ey); if (ed < 80 * U) { b.vx += ex / (ed || 1) * 300 * U * dt; b.vy += ey / (ed || 1) * 300 * U * dt; } }
    }
    for (const f of S.fireflies) {
      f.ph += dt * f.sp;
      f.x += Math.cos(f.ph * 0.7) * 14 * U * dt; f.y += Math.sin(f.ph * 1.1) * 10 * U * dt;
      if (f.x < 0) f.x = W; if (f.x > W) f.x = 0;
      f.y = clamp(f.y, L.horizon - 60 * U, H - 10 * U);
    }
    S.sunSpinV *= Math.exp(-dt * 1.5); S.sunSpin += S.sunSpinV * dt;
  }
  function ambient(dt) {
    S.ambT -= dt;
    if (S.ambT > 0) return;
    if (S.night > 0.6) { S.ambT = R(1.4, 3); Snd.cricket(); }
    else { S.ambT = R(5, 12); if (S.rainAmt < 0.3) Snd.chirp(); }
  }

  // ------------------------------------------------------------------ 進行役（最初の60秒で必ず大きな変化を起こす）
  function initWorld() {
    const types = Q.TYPE_LIST;
    const fx = [0.12, 0.37, 0.63, 0.88];
    for (let i = 0; i < 4; i++) {
      const t = makeTree(types[i], fx[i] * W, L.backBase, true);
      t.fx = fx[i];
      S.trees.push(t);
    }
    initSky();
    const by = (type) => S.trees.find(t => t.back && t.type === type);
    const spot = () => ({ x: W * 0.42, y: lerp(L.top, L.bottom, 0.42), r: 70 * U });
    const seq = [[0.5, 'apple'], [0.9, 'grape'], [1.3, 'apple'], [1.8, 'orange'], [2.3, 'apple'], [2.8, 'peach'], [3.4, 'apple'],
                 [4.1, 'orange'], [4.9, 'apple'], [5.7, 'peach'], [6.6, 'grape'], [7.6, 'apple']];
    for (const [t, type] of seq) {
      S.sched.push({ t, fn: () => { const tr = by(type); if (tr) forceDrop(tr, 1, type === 'apple' ? spot() : null); } });
    }
  }
  function director(dt) {
    for (let i = S.sched.length - 1; i >= 0; i--) {
      if (S.sched[i].t <= S.t) { const e = S.sched[i]; S.sched.splice(i, 1); e.fn(); }
    }
    if (S.firstGiant < 0 && S.t > 14) {
      S.dirT -= dt;
      if (S.dirT <= 0) {
        S.dirT = 6;
        const tot = {};
        let big = null;
        for (const f of S.fruits) if (!f.dead) { tot[f.type] = (tot[f.type] || 0) + f.mass; }
        let lead = 'apple', lm = -1;
        for (const k in tot) if (tot[k] > lm) { lm = tot[k]; lead = k; }
        for (const f of S.fruits) if (!f.dead && f.type === lead && (!big || f.mass > big.mass)) big = f;
        if (lm < GIANT + 1) { const tr = S.trees.find(t => t.back && t.type === lead); if (tr) forceDrop(tr, 2, big); }
      }
    }
  }
  function updateHint(dt) {
    if (S.idle < 8 || S.t < 6) { S.hint = null; return; }
    if (!S.hint) {
      S.hintCool -= dt;
      if (S.hintCool > 0) return;
      S.hintCool = 2;
      let best = null;
      for (const a of S.fruits) for (const b of S.fruits) {
        if (a === b || a.type !== b.type || a.dead || b.dead || a.z > 0 || b.z > 0 || a.mass > b.mass || a.called || b.called) continue;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d > (a.r + b.r) * 1.3 && (!best || d < best.d)) best = { a, b, d };
      }
      if (best) { S.hint = { a: best.a, b: best.b, t: 0 }; S.hintCool = 16; }
      return;
    }
    S.hint.t += dt;
    if (S.hint.t > 4.4 || S.hint.a.dead || S.hint.b.dead) S.hint = null;
  }

  // ------------------------------------------------------------------ 入力
  function hitFruit(x, y, strict) {
    let best = null, bs = Infinity;
    for (const f of S.fruits) {
      if (f.dead || f.drag !== null) continue;
      const c = fruitCenter(f);
      const d = Math.hypot(x - c.x, y - c.y);
      const pad = strict ? 4 * U : Math.max(28 * U, f.r * 0.2);
      if (d > f.r + pad) continue;
      const sc = d < f.r ? -10000 - f.y : d - f.r;
      if (sc < bs) { bs = sc; best = f; }
    }
    return best;
  }
  function hitAnimal(x, y) {
    let best = null, bd = Infinity;
    for (const a of S.animals) {
      if (a.delay > 0 || a.dead) continue;
      const K = KINDS[a.kind];
      const cx = a.x + a.face * 6 * a.s, cy = a.y - a.z - a.hopZ - K.h * 0.45 * a.s;
      const d = Math.hypot(x - cx, y - cy);
      if (d < K.h * 0.5 * a.s + 16 * U && d < bd) { bd = d; best = a; }
    }
    return best;
  }
  function hitTree(x, y, strict) {
    const list = S.trees.slice().sort((a, b) => b.y - a.y);
    for (const t of list) {
      if (!t.back && t.g < 0.5) { if (Math.hypot(x - t.x, (y - (t.y - 22 * U)) * 0.8) < 50 * U) return t; continue; }
      const g = treeGeo(t);
      if (Math.hypot(x - g.cx, y - g.cy) < (strict ? g.R * 0.88 : g.R * 1.05 + 8 * U)) return t;
      if (Math.abs(x - t.x) < g.tw * 2 + 14 * U && y < t.y + 10 * U && y > t.y - g.th) return t;
    }
    return null;
  }
  function hitCloud(x, y) {
    for (const c of S.clouds) if (Math.abs(x - c.x) < c.s * 1.9 && Math.abs(y - c.y) < c.s * 1.15) return c;
    return null;
  }
  function sunPos() {
    const p = ((S.t + CYCLE * 0.16) % CYCLE) / CYCLE;
    const q = p / 0.76;
    return arcPos(q);
  }
  function moonPos() {
    const p = ((S.t + CYCLE * 0.16) % CYCLE) / CYCLE;
    const q = ((p - 0.7 + 1) % 1) / 0.36;
    return arcPos(q);
  }
  function arcPos(q) {
    return { x: lerp(0.05 * W, 0.95 * W, q), y: L.horizon - 30 * U - Math.sin(clamp(q, 0, 1) * Math.PI) * (L.horizon - 96 * U), q };
  }

  function grab(p, f) {
    p.fruit = f; p.mode = 'fruit'; f.drag = p.id;
    const c = fruitCenter(f);
    p.gx = clamp(c.x - p.x, -f.r * 0.5, f.r * 0.5);
    p.gy = clamp(c.y - p.y, -f.r * 0.5, f.r * 0.5) - 8 * U;
    f.sq = 0.88; f.sqv = 0;
    Snd.pick();
  }
  function fruitHop(f) {
    f.vz = 330 * U / Math.pow(f.mass, 0.2); f.sq = 0.78; f.sqv = 0;
    f.hopT = R(1.2, 2);
    const c = fruitCenter(f);
    sparks(c.x, c.y - f.r * 0.5, 5, lighten(TYPES[f.type].glow, 0.5), 0.6);
    Snd.hop();
  }
  function tapAnimal(a) {
    if (a.hopZ === 0) a.hopV = 300 * U;
    a.joy = 1.2;
    Snd.squeak(a.kind);
    hearts(a.x, a.y - a.z - KINDS[a.kind].h * 0.9 * a.s, 2);
  }
  function tapTree(t) {
    t.shake = 1;
    Snd.rustle();
    if (!t.back && t.g < 0.85) {
      t.g = Math.min(1, t.g + 0.035); t.boost = 3.5;
      const y = t.g < 0.5 ? t.y - 25 * U : treeGeo(t).cy;
      sparks(t.x, y, 10, [200, 255, 170], 0.8);
      Snd.ground();
      return;
    }
    const g = treeGeo(t);
    fallLeaves(g.cx, g.cy, RI(2, 4), t.y, t.green);
    const ready = t.hang.filter(h => h.has && h.rip >= 0.6).sort((a, b) => b.rip - a.rip);
    let n = 0;
    for (const h of ready) {
      if (n >= 2 || S.fruits.length >= HARD_CAP) break;
      h.rip = 1; dropFromTree(t, h); n++;
    }
    if (n === 0) {
      for (const h of t.hang) { if (h.has) h.rip = Math.min(1, h.rip + 0.35); else h.regrow = Math.min(h.regrow, 0.8); }
      sparks(g.cx, g.cy, 8, [220, 255, 180], 0.7);
    }
  }
  function tapCloud(c) {
    c.rainT = 5; c.squish = 1;
    Snd.drip(); setTimeout(() => Snd.drip(), 120);
    const gy = R(L.top + 30 * U, L.top + (L.bottom - L.top) * 0.6);
    if (!S.puddles.some(p => Math.abs(p.x - c.x) < 110 * U) && S.puddles.length < 9) makePuddle(clamp(c.x, 60 * U, W - 60 * U), gy, R(45, 70) * U);
  }
  function tapSun() {
    S.sunSpinV += 6;
    const s = sunPos();
    sparks(s.x, s.y, 14, [255, 230, 120], 1.2);
    Snd.sun();
    for (const t of S.trees) {
      for (const h of t.hang) if (h.has) h.rip = Math.min(1, h.rip + 0.2);
      if (!t.back && t.g < 1) t.boost = Math.max(t.boost, 2.5);
    }
  }
  function tapMoon() {
    const m = moonPos();
    sparks(m.x, m.y, 16, [255, 250, 200], 1.3);
    Snd.sun();
    for (const f of S.fireflies) { f.x = lerp(f.x, m.x, 0.3); f.y = lerp(f.y, L.top, 0.2); }
  }
  function tapGround(x, y) {
    ripple(x, y, 26 * U, 0.8);
    sparks(x, y - 6 * U, 5, [210, 255, 160], 0.5);
    Snd.ground();
    for (const b of S.butterflies) if (Q.rand01() < 0.5) { b.tx = x + R(-60, 60) * U; b.ty = y - 50 * U; }
  }

  function onDown(e) {
    e.preventDefault();
    Snd.unlock();
    const x = e.clientX, y = e.clientY, now = performance.now();
    const p = { id: e.pointerId, x, y, t0: now, fruit: null, gx: 0, gy: 0, vx: 0, vy: 0, hist: [{ x, y, t: now }], moved: 0, mode: 'none' };
    S.ptr.set(e.pointerId, p);
    try { cvs.setPointerCapture(e.pointerId); } catch (_) { /* noop */ }
    S.idle = 0; S.hint = null;
    const f = hitFruit(x, y);
    if (f) { grab(p, f); return; }
    const a = hitAnimal(x, y);
    if (a) { tapAnimal(a); p.mode = 'animal'; return; }
    let t = hitTree(x, y, true);
    if (t) { tapTree(t); p.mode = 'tree'; return; }
    if (S.night < 0.5) { const s = sunPos(); if (s.q >= 0 && s.q <= 1 && Math.hypot(x - s.x, y - s.y) < 62 * U) { tapSun(); p.mode = 'sky'; return; } }
    else { const m = moonPos(); if (m.q >= 0 && m.q <= 1 && Math.hypot(x - m.x, y - m.y) < 62 * U) { tapMoon(); p.mode = 'sky'; return; } }
    const c = hitCloud(x, y);
    if (c) { tapCloud(c); p.mode = 'cloud'; return; }
    t = hitTree(x, y, false);
    if (t) { tapTree(t); p.mode = 'tree'; return; }
    if (y > L.horizon) { tapGround(x, y); p.mode = 'ground'; }
    else { sparks(x, y, 6, [255, 255, 255], 0.5); Snd.tiny(); p.mode = 'ground'; }
  }
  function onMove(e) {
    const p = S.ptr.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    const now = performance.now();
    const x = e.clientX, y = e.clientY;
    p.moved += Math.hypot(x - p.x, y - p.y);
    const last = p.hist[p.hist.length - 1];
    const dtm = Math.max(1, now - last.t) / 1000;
    p.vx = lerp(p.vx, (x - last.x) / dtm, 0.5); p.vy = lerp(p.vy, (y - last.y) / dtm, 0.5);
    p.x = x; p.y = y;
    p.hist.push({ x, y, t: now }); if (p.hist.length > 8) p.hist.shift();
    S.idle = 0;
    if (!p.fruit && (p.mode === 'ground' || p.mode === 'done')) {
      const f = hitFruit(x, y, p.mode === 'done');
      if (f) grab(p, f);
    }
  }
  function onUp(e) {
    const p = S.ptr.get(e.pointerId);
    if (!p) return;
    S.ptr.delete(e.pointerId);
    const f = p.fruit;
    if (!f || f.dead || f.drag !== p.id) return;
    f.drag = null;
    const now = performance.now();
    const first = p.hist.find(s => now - s.t <= 110) || p.hist[p.hist.length - 1];
    const dts = Math.max(0.03, (now - first.t) / 1000);
    let vx = (p.x - first.x) / dts, vy = (p.y - first.y) / dts;
    const tap = p.moved < 14 * U && now - p.t0 < 380;
    if (tap) { fruitHop(f); return; }
    const sp = Math.hypot(vx, vy), maxSp = 1300 * U;
    if (sp > maxSp) { vx *= maxSp / sp; vy *= maxSp / sp; }
    f.vx = vx * 0.7; f.vy = vy * 0.3; f.vz = Math.max(0, -vy * 0.45) + 60 * U;
    f.hopT = R(1.2, 2.2); f.free = S.t + 4;
    if (sp > 600 * U) Snd.toss();
  }
  cvs.addEventListener('pointerdown', onDown, { passive: false });
  cvs.addEventListener('pointermove', onMove, { passive: false });
  cvs.addEventListener('pointerup', onUp);
  cvs.addEventListener('pointercancel', onUp);
  cvs.addEventListener('lostpointercapture', onUp);
  cvs.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
  window.addEventListener('touchend', () => Snd.unlock(), { passive: true });

  // ------------------------------------------------------------------ 粒子
  function updateParts(dt) {
    for (const p of S.parts) {
      p.life -= dt;
      if (p.life <= 0) { p.dead = true; continue; }
      if (p.k === 'spark') { p.vy += p.g * dt; p.vx *= Math.exp(-dt * 2.5); p.vy *= Math.exp(-dt * 1.5); p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; }
      else if (p.k === 'heart') { p.x += (p.vx + Math.sin(S.t * 4 + p.ph) * 22 * U) * dt; p.y += p.vy * dt; }
      else if (p.k === 'crumb') { p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
      else if (p.k === 'bub') { p.x += p.vx * dt + Math.sin(S.t * 3 + p.y) * 6 * U * dt; p.y += p.vy * dt; p.s += dt * 2 * U; }
      else if (p.k === 'leaf') {
        if (p.y < p.gy) {
          p.x += (Math.sin(S.t * 3 + p.ph) * 40 * U + S.wind * 70 * U + p.vx) * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        } else {
          p.rest += dt;
          if (p.rest > 6) {
            p.dead = true;
            landCtx.save(); landCtx.translate(p.x, p.y); landCtx.rotate(p.rot);
            landCtx.fillStyle = rgb(darken(p.col, 0.1), 0.16);
            landCtx.beginPath(); landCtx.ellipse(0, 0, p.s, p.s * 0.45, 0, 0, TAU); landCtx.fill();
            landCtx.restore();
          }
        }
      }
    }
  }

  // ------------------------------------------------------------------ 更新
  function cleanup(arr) { let j = 0; for (let i = 0; i < arr.length; i++) if (!arr[i].dead) arr[j++] = arr[i]; arr.length = j; }
  function update(dt) {
    S.t += dt; S.idle += dt;
    const di = dayInfo(); S.night = di.night; S.dusk = di.dusk;
    Snd.updateNight(S.night);
    director(dt);
    updateWeather(dt);
    for (const t of S.trees) updateTree(t, dt);
    updateFruits(dt);
    collide();
    trunkPush();
    animalDirector(dt);
    for (const a of S.animals) updateAnimal(a, dt);
    updateSeeds(dt); updateFlowers(dt); updateDrops(dt); updateStains(dt); updatePuddles(dt);
    updateParts(dt); updateGhosts(dt); updateCritters(dt); updateHint(dt);
    for (const r of S.ripples) { r.t += dt; if (r.t >= r.dur) r.dead = true; }
    ambient(dt);
    recoverLand(dt);
    cleanup(S.fruits); cleanup(S.animals); cleanup(S.seeds); cleanup(S.parts); cleanup(S.drops); cleanup(S.stains);
    cleanup(S.puddles); cleanup(S.ripples); cleanup(S.rain); cleanup(S.ghosts);
  }

  // ------------------------------------------------------------------ 描画
  const SKY = {
    day: [[104, 192, 255], [206, 240, 255]],
    dusk: [[112, 108, 196], [255, 178, 128]],
    night: [[18, 26, 78], [58, 68, 140]],
    rain: [[150, 165, 182], [196, 206, 216]],
  };
  function drawSky() {
    let top = SKY.day[0], bot = SKY.day[1];
    top = mix(top, SKY.dusk[0], S.dusk * 0.8); bot = mix(bot, SKY.dusk[1], S.dusk * 0.8);
    top = mix(top, SKY.night[0], S.night); bot = mix(bot, SKY.night[1], S.night);
    top = mix(top, SKY.rain[0], S.rainAmt * 0.6 * (1 - S.night * 0.6)); bot = mix(bot, SKY.rain[1], S.rainAmt * 0.6 * (1 - S.night * 0.6));
    const g = ctx.createLinearGradient(0, 0, 0, L.horizon + 20 * U);
    g.addColorStop(0, rgb(top)); g.addColorStop(1, rgb(bot));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, L.horizon + 40 * U);
    if (S.night > 0.02) {
      ctx.fillStyle = '#fffbe0';
      for (const s of S.stars) {
        const a = S.night * (0.5 + 0.5 * Math.sin(S.t * 2 + s.ph));
        ctx.globalAlpha = a; Art.star(ctx, s.x, s.y, s.s * 2.2, 0);
      }
      ctx.globalAlpha = 1;
    }
    const sp = sunPos();
    if (sp.q >= -0.05 && sp.q <= 1.05) Art.sun(ctx, sp.x, sp.y, 36 * U, S.t, S.sunSpin, clamp(1 - S.night * 1.2, 0, 1) * (1 - S.rainAmt * 0.6));
    const mp = moonPos();
    if (mp.q >= -0.05 && mp.q <= 1.05 && S.night > 0.01) Art.moon(ctx, mp.x, mp.y, 30 * U, S.night);
    if (S.rainbow > 0.01) {
      const cx = W * 0.56, cy = L.horizon + 40 * U, rad = W * 0.4;
      const cols = ['#ff5a5a', '#ffa040', '#ffe050', '#70d070', '#50a8ff', '#6070e0', '#b070e0'];
      ctx.save(); ctx.globalAlpha = 0.42 * S.rainbow; ctx.lineWidth = 11 * U;
      for (let i = 0; i < cols.length; i++) { ctx.beginPath(); ctx.arc(cx, cy, rad - i * 10 * U, Math.PI, TAU); ctx.strokeStyle = cols[i]; ctx.stroke(); }
      ctx.restore();
    }
    for (const c of S.clouds) {
      const sq = 1 + c.squish * 0.15 * Math.sin(S.t * 20);
      ctx.save(); ctx.translate(c.x, c.y); ctx.scale(sq, 2 - sq);
      Art.cloud(ctx, 0, 0, c.s * (1 + S.rainAmt * 0.25), Math.max(S.rainAmt * 0.8, c.rainT > 0 ? 0.6 : 0), 0.95, S.night);
      ctx.restore();
    }
  }
  function drawGround() {
    ctx.drawImage(land, 0, 0, W, H);
    for (const p of S.puddles) {
      blobPath(ctx, p.x, p.y, p.r * 1.1, p.blobs);
      ctx.fillStyle = 'rgba(70,96,50,0.22)'; ctx.fill();
      blobPath(ctx, p.x, p.y, p.r, p.blobs);
      const sky = mix([150, 200, 240], [60, 70, 130], S.night);
      ctx.fillStyle = rgb(sky, 0.62); ctx.fill();
      blobPath(ctx, p.x - p.r * 0.15, p.y - p.r * 0.1 * DK, p.r * 0.6, p.blobs.slice(0, 2));
      ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fill();
    }
    for (const s of S.stains) {
      const k = clamp(s.t / s.dur, 0, 1);
      blobPath(ctx, s.x, s.y, s.r, s.blobs);
      ctx.fillStyle = rgb(lighten(s.col, 0.18), s.a * 1.25 * (1 - 0.3 * k)); ctx.fill();
      if (k < 0.7) {
        blobPath(ctx, s.x - s.r * 0.15, s.y - s.r * 0.12 * DK, s.r * 0.45, s.blobs.slice(0, 1));
        ctx.fillStyle = 'rgba(255,255,255,' + (0.3 * (1 - k / 0.7)) + ')'; ctx.fill();
      }
    }
    for (const r of S.ripples) {
      const k = r.t / r.dur;
      ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r * (0.3 + k), r.r * (0.3 + k) * DK, 0, 0, TAU);
      ctx.strokeStyle = r.gold ? 'rgba(255,240,160,' + (r.a * (1 - k)) + ')' : 'rgba(255,255,255,' + (r.a * (1 - k)) + ')';
      ctx.lineWidth = (r.gold ? 5 : 2) * U; ctx.stroke();
    }
  }
  function shadow(x, y, rx, a) {
    ctx.beginPath(); ctx.ellipse(x, y, Math.max(1, rx), Math.max(1, rx * 0.3), 0, 0, TAU);
    ctx.fillStyle = 'rgba(30,60,20,' + a + ')'; ctx.fill();
  }
  function drawShadows() {
    for (const t of S.trees) {
      if (!t.back && t.g < 0.5) continue;
      const g = treeGeo(t);
      shadow(t.x + 6 * U, t.y, g.R * 0.9, 0.16);
    }
    for (const f of S.fruits) {
      const h = Math.min(1, f.z / (360 * U));
      shadow(f.x, f.y, f.r * 0.85 * (1 - h * 0.5), 0.24 * (1 - h * 0.6));
    }
    for (const a of S.animals) {
      if (a.delay > 0) continue;
      const K = KINDS[a.kind];
      const h = Math.min(1, (a.z + a.hopZ) / (360 * U));
      const baseY = K.fly && a.fruit && a.state === 'eat' ? a.y : a.y;
      shadow(a.x, baseY, (K.fly ? 14 : 26) * a.s * (1 - h * 0.5), 0.2 * (1 - h * 0.6));
    }
    for (const s of S.seeds) shadow(s.x, s.y, 7 * U, 0.2);
  }
  function drawTree(t) {
    if (t.back) {
      const g = treeGeo(t);
      Art.trunk(ctx, t.x, t.y, g.th, g.tw, 1);
      Art.canopy(ctx, g.cx, g.cy, g.R, t.green, 1, U);
      drawHang(t, g, 1);
      return;
    }
    const sway = Math.sin(S.t * 1.3 + t.ph) * 0.05 * (1 + Math.abs(S.wind)) + t.shake * Math.sin(S.t * 30) * 0.2;
    if (t.g < 0.25) {
      const k = t.g / 0.25;
      Art.sprout(ctx, t.x, t.y, (16 + 26 * k) * U, (10 + 12 * k) * U, sway);
      return;
    }
    if (t.g < 0.5) {
      const k = (t.g - 0.25) / 0.25;
      const h = (28 + 44 * k) * U;
      ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(sway);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(3 * U, -h * 0.5, 0, -h);
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = (3 + 2.5 * k) * U; ctx.lineCap = 'round'; ctx.stroke();
      const lv = [[0.35, -1], [0.55, 1], [0.75, -1], [0.9, 1]];
      for (let i = 0; i < lv.length; i++) {
        const appear = clamp(k * 4 - i * 0.6, 0, 1);
        if (appear <= 0) continue;
        const L2 = (10 + 8 * k) * U * appear;
        Art.leafShape(ctx, 0, -h * lv[i][0], L2, L2 * 0.45, lv[i][1] < 0 ? -Math.PI + 0.5 : -0.5, [110, 190, 80]);
      }
      Art.leafShape(ctx, 0, -h, (12 + 6 * k) * U, 6 * U, -Math.PI / 2 - 0.4, [120, 200, 84]);
      Art.leafShape(ctx, 0, -h, (12 + 6 * k) * U, 6 * U, -Math.PI / 2 + 0.4, [120, 200, 84]);
      ctx.restore();
      return;
    }
    const g = treeGeo(t);
    Art.trunk(ctx, t.x, t.y, g.th, g.tw, t.fade);
    Art.canopy(ctx, g.cx, g.cy, g.R, t.green, t.fade, U);
    ctx.save(); ctx.globalAlpha = t.fade;
    if (t.g >= 0.65 && t.g < 0.85) {
      const k = clamp((t.g - 0.65) / 0.12, 0, 1);
      for (const h of t.hang) Art.blossom(ctx, g.cx + h.ox * g.R * 0.8, g.cy + h.oy * g.R * 0.8, 4.5 * U * k, [255, 236, 242]);
    } else if (t.g >= 0.85) drawHang(t, g, t.fade);
    ctx.restore();
  }
  function drawHang(t, g, alpha) {
    const T = TYPES[t.type];
    for (const h of t.hang) {
      if (!h.has) continue;
      if (h.rip < 0.12) { Art.blossom(ctx, g.cx + h.ox * g.R * 0.8, g.cy + h.oy * g.R * 0.8, 4.6 * U * (t.back ? 1 : 0.8), [255, 238, 244]); continue; }
      const pos = hangPos(t, h, g);
      const k = clamp((h.rip - 0.12) / 0.88, 0, 1);
      const col = mix([150, 204, 90], T.light, Math.min(1, k * 1.3));
      ctx.save(); ctx.translate(pos.x, pos.y);
      Art.fruit(ctx, t.type, pos.r, col, 0, null, Math.sin(S.t * 2 + h.ox * 5) * 0.12, true);
      ctx.restore();
    }
  }
  function drawFruit(f) {
    const deep = deepOf(f.mass), col = colOf(f);
    ctx.save();
    ctx.translate(f.x, f.y - f.z);
    let sx = f.sq, sy = 1 / f.sq;
    if (f.mass >= GIANT) { const b = 1 + Math.sin(S.t * 2.4 + f.ph) * 0.025; sx *= b; sy /= b; }
    ctx.scale(sx, sy);
    ctx.translate(0, -f.r);
    Art.fruit(ctx, f.type, f.r, col, deep, f.bites, f.rot, false);
    if (f.mass >= 4) {
      // 大きいほど つやが強くなる
      const k = clamp((f.mass - 4) / 10, 0, 1) * (0.7 + 0.3 * Math.sin(S.t * 3 + f.ph));
      ctx.beginPath(); ctx.ellipse(-f.r * 0.38, -f.r * 0.42, f.r * 0.32, f.r * 0.16, -0.7, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,' + (0.25 * k) + ')'; ctx.fill();
    }
    ctx.restore();
  }
  function drawAnimal(a) {
    if (a.delay > 0) return;
    const K = KINDS[a.kind];
    let bob = 0;
    if (a.walking && !K.fly) bob = a.kind === 'rabbit' ? Math.abs(Math.sin(a.ph * 0.5)) * 12 * U : Math.abs(Math.sin(a.ph)) * 3 * U;
    ctx.save();
    ctx.translate(a.x, a.y - a.z - a.hopZ - bob);
    ctx.scale(a.face, 1);
    Art.animal(ctx, a, a.s);
    ctx.restore();
  }
  function drawSeed(s) {
    const sink = s.state === 'sink' ? clamp(s.t / 1.3, 0, 1) : 0;
    ctx.save();
    ctx.translate(s.x, s.y - s.z);
    if (sink > 0) {
      ctx.beginPath(); ctx.ellipse(0, 0, 12 * U, 5 * U, 0, 0, TAU); ctx.fillStyle = 'rgba(140,96,52,' + (0.6 * sink) + ')'; ctx.fill();
    }
    ctx.scale(1, 1 - sink * 0.85);
    ctx.rotate(s.state === 'fly' ? s.rot : 0.3);
    ctx.beginPath();
    ctx.moveTo(0, -11 * U); ctx.bezierCurveTo(7 * U, -6 * U, 7 * U, 4 * U, 0, 5 * U); ctx.bezierCurveTo(-7 * U, 4 * U, -7 * U, -6 * U, 0, -11 * U);
    ctx.fillStyle = '#8a5530'; ctx.fill(); ctx.strokeStyle = '#4a2a18'; ctx.lineWidth = 1.5 * U; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-2 * U, -4 * U, 1.6 * U, 3 * U, 0.3, 0, TAU); ctx.fillStyle = 'rgba(255,230,190,0.6)'; ctx.fill();
    ctx.restore();
  }
  function drawParts() {
    for (const p of S.parts) {
      const a = clamp(p.life / p.max, 0, 1);
      if (p.k === 'heart') {
        ctx.globalAlpha = Math.min(1, a * 1.5);
        Art.heart(ctx, p.x, p.y, p.s); ctx.fillStyle = rgb(p.col); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.5 * U; ctx.stroke();
      } else if (p.k === 'crumb') {
        ctx.globalAlpha = a; ctx.fillStyle = rgb(p.col);
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, TAU); ctx.fill();
      } else if (p.k === 'leaf') {
        ctx.globalAlpha = p.rest > 3 ? Math.max(0, 1 - (p.rest - 3) / 3) : 1;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.beginPath(); ctx.ellipse(0, 0, p.s, p.s * 0.45, 0, 0, TAU); ctx.fillStyle = rgb(p.col); ctx.fill();
        ctx.strokeStyle = rgb(darken(p.col, 0.3), 0.7); ctx.lineWidth = 1 * U; ctx.stroke();
        ctx.restore();
      } else if (p.k === 'bub') {
        ctx.globalAlpha = a * 0.8;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, TAU);
        ctx.fillStyle = 'rgba(220,235,255,0.5)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.5 * U; ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    for (const d of S.drops) {
      ctx.beginPath(); ctx.ellipse(d.x, d.y - d.z, d.s * 0.8, d.s, 0, 0, TAU); ctx.fillStyle = rgb(d.col, 0.9); ctx.fill();
      ctx.beginPath(); ctx.arc(d.x - d.s * 0.25, d.y - d.z - d.s * 0.3, d.s * 0.25, 0, TAU); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fill();
    }
    for (const g of S.ghosts) {
      ctx.save(); ctx.globalAlpha = 1 - g.t * 0.5; ctx.translate(g.x, g.y); ctx.scale(1 - g.t * 0.7, 1 - g.t * 0.7);
      Art.fruit(ctx, g.type, g.r, g.col, g.deep, null, 0, false);
      ctx.restore();
    }
  }
  function drawGlow() {
    ctx.globalCompositeOperation = 'lighter';
    for (const f of S.fruits) {
      const st = Math.pow(clamp((f.mass - 1) / 10, 0, 1), 0.85);
      const pulse = 0.82 + 0.18 * Math.sin(S.t * 3 + f.ph);
      const a = Math.min(0.85, st * 0.55 * pulse * (1 + S.night * 0.6) + S.night * 0.1);
      if (a < 0.02) continue;
      const c = fruitCenter(f);
      const Rg = f.r * (1.25 + 0.85 * st);
      const gc = TYPES[f.type].glow;
      const g = ctx.createRadialGradient(c.x, c.y, f.r * 0.4, c.x, c.y, Rg);
      g.addColorStop(0, rgb(gc, a * 0.7)); g.addColorStop(0.55, rgb(gc, a * 0.28)); g.addColorStop(1, rgb(gc, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c.x, c.y, Rg, 0, TAU); ctx.fill();
      if (f.mass >= GIANT * 0.75) {
        ctx.fillStyle = 'rgba(255,255,230,0.9)';
        const n = 6;
        for (let i = 0; i < n; i++) {
          const an = S.t * 0.8 + i / n * TAU + f.ph;
          const tw = 0.5 + 0.5 * Math.sin(S.t * 5 + i * 1.7);
          Art.star(ctx, c.x + Math.cos(an) * f.r * 1.12, c.y + Math.sin(an) * f.r * 1.12, (5 + 7 * tw) * U, an);
        }
      }
    }
    for (const p of S.parts) {
      if (p.k !== 'spark') continue;
      const a = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = rgb(p.col, a);
      Art.star(ctx, p.x, p.y, p.s * (0.5 + a * 0.5), p.rot);
    }
    if (S.night > 0.05) {
      for (const f of S.fireflies) {
        const a = S.night * (0.5 + 0.5 * Math.sin(S.t * 2.5 + f.ph * 3));
        const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 14 * U);
        g.addColorStop(0, 'rgba(230,255,140,' + a + ')'); g.addColorStop(1, 'rgba(230,255,140,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y, 14 * U, 0, TAU); ctx.fill();
      }
      const m = moonPos();
      if (m.q >= 0 && m.q <= 1) {
        const g = ctx.createRadialGradient(m.x, m.y, 20 * U, m.x, m.y, 90 * U);
        g.addColorStop(0, 'rgba(255,250,210,' + (0.25 * S.night) + ')'); g.addColorStop(1, 'rgba(255,250,210,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(m.x, m.y, 90 * U, 0, TAU); ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  function drawButterflies() {
    const a = 1 - S.night;
    if (a < 0.05) return;
    ctx.globalAlpha = a;
    for (const b of S.butterflies) Art.butterfly(ctx, b.x, b.y, 1.5 * U, b.t, b.col);
    ctx.globalAlpha = 1;
  }
  function drawRain() {
    if (!S.rain.length) return;
    ctx.strokeStyle = 'rgba(220,235,255,0.6)'; ctx.lineWidth = 1.6 * U; ctx.lineCap = 'round';
    ctx.beginPath();
    for (const d of S.rain) { ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - S.wind * 4 * U, d.y - d.len); }
    ctx.stroke();
  }
  function drawHint() {
    const h = S.hint; if (!h) return;
    const ph = (h.t % 2.2) / 2.2;
    const A = fruitCenter(h.a), B = fruitCenter(h.b);
    let x, y, press = 0, alpha = 1;
    if (ph < 0.2) { x = A.x; y = A.y; press = ph / 0.2; alpha = ph / 0.2; }
    else if (ph < 0.75) { const k = smooth((ph - 0.2) / 0.55); x = lerp(A.x, B.x, k); y = lerp(A.y, B.y, k) - Math.sin(k * Math.PI) * 30 * U; press = 1; }
    else { x = B.x; y = B.y; press = 1 - (ph - 0.75) / 0.25; alpha = 1 - (ph - 0.75) / 0.25; }
    ctx.save(); ctx.globalAlpha = alpha * 0.9;
    // 押している輪
    ctx.beginPath(); ctx.arc(x, y, (22 + 10 * press) * U, 0, TAU);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 4 * U; ctx.stroke();
    // 手
    ctx.translate(x + 6 * U, y + 8 * U); ctx.rotate(-0.35);
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = 'rgba(90,70,60,0.8)'; ctx.lineWidth = 2.5 * U;
    roundRect(-7 * U, -6 * U, 14 * U, 44 * U, 7 * U); ctx.fill(); ctx.stroke();      // ゆび
    roundRect(-9 * U, 22 * U, 40 * U, 42 * U, 14 * U); ctx.fill(); ctx.stroke();     // てのひら
    roundRect(-5 * U, -4 * U, 10 * U, 36 * U, 5 * U); ctx.fill();                    // つなぎ目を消す
    ctx.restore();
  }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  const drawList = [];
  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawSky();
    drawGround();
    drawShadows();
    drawList.length = 0;
    for (const t of S.trees) { t._d = t.back ? t.y : t.y - treeBack(t); drawList.push(t); }
    for (const f of S.flowers) { f._d = f.y - 1; drawList.push(f); }
    for (const f of S.fruits) { f._d = f.drag !== null ? 1e9 + f.y : f.y; drawList.push(f); }
    for (const a of S.animals) { a._d = a.y + 0.5; drawList.push(a); }
    for (const s of S.seeds) { s._d = s.y + 0.2; drawList.push(s); }
    // 若木の葉に隠れる位置の果物・動物は、木のすぐ手前に描いて見えるようにする
    for (const o of drawList) o._d0 = o._d;
    for (const t of S.trees) {
      if (t.back || t.g < 0.5) continue;
      const g = treeGeo(t);
      for (const o of drawList) {
        if ((o.k !== 'fruit' && o.k !== 'animal') || o._d >= t._d || o._d > 1e8) continue;
        let cx, cy, rr;
        if (o.k === 'fruit') { cx = o.x; cy = o.y - o.z - o.r; rr = o.r; }
        else { cx = o.x; cy = o.y - o.z - KINDS[o.kind].h * 0.45 * o.s; rr = KINDS[o.kind].h * 0.45 * o.s; }
        if (Math.abs(cx - g.cx) < g.R + rr && Math.abs(cy - g.cy) < g.R + rr) o._d = t._d + 1 + (o._d - t._d) / 1000;
      }
    }
    // 食べている動物は、果物より手前のままにする
    for (const a of S.animals) {
      const f = a.fruit;
      if (!f || f.dead || a._d0 < f._d0 || a._d > f._d) continue;
      a._d = f._d + 1e-4 + (a._d0 - f._d0) / 1e5;
    }
    drawList.sort((a, b) => a._d - b._d);
    for (const o of drawList) {
      if (o.k === 'tree') drawTree(o);
      else if (o.k === 'flower') Art.flowerPlant(ctx, o, U, S.t);
      else if (o.k === 'fruit') drawFruit(o);
      else if (o.k === 'animal') drawAnimal(o);
      else if (o.k === 'seed') drawSeed(o);
    }
    drawParts();
    drawButterflies();
    // 夕方・夜・雨の色
    if (S.dusk > 0.01) { ctx.fillStyle = 'rgba(255,120,70,' + (0.12 * S.dusk) + ')'; ctx.fillRect(0, 0, W, H); }
    if (S.night > 0.01) { ctx.fillStyle = 'rgba(16,24,72,' + (0.46 * S.night) + ')'; ctx.fillRect(0, 0, W, H); }
    if (S.rainAmt > 0.01) { ctx.fillStyle = 'rgba(70,82,100,' + (0.14 * S.rainAmt) + ')'; ctx.fillRect(0, 0, W, H); }
    drawGlow();
    drawRain();
    drawHint();
  }

  // ------------------------------------------------------------------ ループ
  let lastT = performance.now();
  // 重い端末では自動で解像度を下げる
  let ema = 16, perfT = 0;
  function watchPerf(ms) {
    ema += (Math.min(ms, 100) - ema) * 0.05;
    perfT += ms;
    if (perfT < 2500) return;
    perfT = 0;
    if (ema > 28 && maxDPR > 1 && S.t > 4) { maxDPR = Math.max(1, Math.min(maxDPR, DPR) - 0.5); layout(); ema = 16; }
  }
  function frame(now) {
    watchPerf(now - lastT);
    let dt = (now - lastT) / 1000; lastT = now;
    if (dt > 0.1) dt = 0.1;
    if (dt < 0) dt = 0;
    dt *= SPEED;
    const steps = Math.max(1, Math.ceil(dt / (1 / 50)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) update(h);
    render();
    S.frame++;
    requestAnimationFrame(frame);
  }

  layout();
  initWorld();
  window.addEventListener('resize', () => { layout(); });
  requestAnimationFrame((t) => { lastT = t; frame(t); });

  // 開発・撮影用（画面には何も出ない）
  window.__q03 = {
    S, L, KINDS,
    step(sec) { const n = Math.round(sec * 30); for (let i = 0; i < n; i++) update(1 / 30); render(); },
    rain(on) { if (on) { S.nextRain = 0; } else { S.rainLeft = 0; } },
    fruitScreen(f) { const c = fruitCenter(f); return c; },
    giant() { return S.fruits.find(f => f.mass >= GIANT); },
  };
})();
