// どんぐりの海から、ぷかっ！ — 本体
(function () {
  'use strict';
  const D03 = window.D03, art = D03.art, audio = D03.audio;
  const params = new URLSearchParams(location.search);
  const TIME_SCALE = Math.max(0.1, Math.min(8, parseFloat(params.get('speed')) || 1));
  const rand = Math.random;
  const clamp = art.clamp, mix = art.mix;
  const ease = {
    outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    inOut: (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2,
    out: (t) => 1 - (1 - t) * (1 - t),
  };

  // ---- 舞台の寸法（論理座標） ----
  const SW = 1200, SH = 860;
  const BOX = { x: 110, y: 255, outerW: 980, outerH: 489, rimTopFace: 7, rimBar: 24, post: 30, bottomBar: 30 };
  BOX.innerW = BOX.outerW - BOX.post * 2;
  BOX.innerH = BOX.outerH - BOX.rimTopFace - BOX.rimBar - BOX.bottomBar;
  BOX.ix = BOX.post; BOX.iy = BOX.rimTopFace + BOX.rimBar;
  BOX.pivotX = BOX.outerW / 2; BOX.pivotY = BOX.outerH;
  const RIM_Y = 5; // 縁の天面（枠座標）
  const TABLE_Y = 704;
  const G_ACC = 2200;
  const NSLOT = 6;
  const SLOT_X = []; for (let i = 0; i < NSLOT; i++) SLOT_X.push(BOX.outerW / 2 + (i - (NSLOT - 1) / 2) * 158);

  // ---- キャンバス ----
  const bgC = document.getElementById('bg'), mainC = document.getElementById('main'), lightC = document.getElementById('light');
  const ctx = mainC.getContext('2d');
  let dpr = 1, scale = 1, offX = 0, offY = 0, cw = 0, ch = 0, RS = 2;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cw = window.innerWidth; ch = window.innerHeight;
    scale = Math.min(cw / SW, ch / SH);
    offX = (cw - SW * scale) / 2; offY = (ch - SH * scale) / 2;
    for (const c of [bgC, mainC, lightC]) {
      c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr);
      c.style.width = cw + 'px'; c.style.height = ch + 'px';
    }
    if (ready) { drawBackground(); drawLight(); }
  }
  function stageTransform(c) { c.setTransform(dpr * scale, 0, 0, dpr * scale, offX * dpr, offY * dpr); }

  // ---- 素材 ----
  let ready = false;
  let acornSpr, nutSpr = {}, nutDark = {}, frameSpr, interiorSpr, tableSpr, glassSpr, shadowSpr, heapPat;
  const animalSpr = {};
  const NUT_VIS = { walnut: [1.06, 1.06], pinecone: [1.22, 1.22], pinecone2: [1.3, 1.3], chestnut: [1.0, 1.0], tochi: [0.97, 0.97], kunugi: [1.05, 0.92] };

  function silhouette(src, col) {
    const c = art.canvas(src.width, src.height), x = c.getContext('2d');
    x.drawImage(src, 0, 0); x.globalCompositeOperation = 'source-in';
    x.fillStyle = col; x.fillRect(0, 0, c.width, c.height);
    return c;
  }

  function makeGlass() {
    const S = 0.6, W = BOX.innerW, H = BOX.innerH;
    const c = art.canvas(W * S, H * S), x = c.getContext('2d');
    x.scale(S, S);
    // 斜めの映り込み
    const bands = [[0.08, 70, 0.10], [0.2, 26, 0.07], [0.58, 110, 0.05], [0.7, 30, 0.06]];
    for (const [p, w, a] of bands) {
      const x0 = W * p;
      const g = x.createLinearGradient(x0, 0, x0 + w, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g;
      x.beginPath(); x.moveTo(x0 + 120, 0); x.lineTo(x0 + 120 + w, 0); x.lineTo(x0 - 60 + w, H); x.lineTo(x0 - 60, H); x.closePath(); x.fill();
    }
    // 上と左のふち
    let g = x.createLinearGradient(0, 0, 0, 14); g.addColorStop(0, 'rgba(255,255,255,0.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, 14);
    g = x.createLinearGradient(0, 0, 10, 0); g.addColorStop(0, 'rgba(255,255,255,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 10, H);
    // 窓の映り込み（うすい四角）
    x.fillStyle = 'rgba(255,253,245,0.045)';
    x.fillRect(W * 0.04, 10, W * 0.22, H * 0.26);
    x.fillRect(W * 0.28, 10, W * 0.22, H * 0.26);
    return c;
  }

  function makeShadow() {
    const w = 1100, h = 90, c = art.canvas(w, h), x = c.getContext('2d');
    for (let i = 0; i < 14; i++) {
      const k = i / 13;
      x.fillStyle = `rgba(70,44,20,${0.035})`;
      const ix = 40 + k * 60, iy = 8 + k * 26;
      roundRect(x, ix, iy, w - ix * 2, h - iy * 2, 30 - k * 20);
      x.fill();
    }
    return c;
  }
  function roundRect(x, X, Y, W, H, r) {
    r = Math.max(0, Math.min(r, W / 2, H / 2));
    x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r);
    x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath();
  }

  // ---- 背景（部屋） ----
  function visibleStage() {
    return { x0: -offX / scale, y0: -offY / scale, x1: SW + offX / scale, y1: SH + offY / scale };
  }
  function drawBackground() {
    const c = bgC.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#f2e5cd'; c.fillRect(0, 0, bgC.width, bgC.height);
    stageTransform(c);
    const v = visibleStage();
    // 壁
    let g = c.createLinearGradient(0, v.y0, 0, TABLE_Y);
    g.addColorStop(0, '#f7ecd8'); g.addColorStop(1, '#eedcbf');
    c.fillStyle = g; c.fillRect(v.x0, v.y0, v.x1 - v.x0, TABLE_Y - v.y0);
    // 窓
    const wx0 = 40, wx1 = 1160, wy0 = v.y0 - 10, wy1 = 214;
    g = c.createLinearGradient(0, wy0, 0, wy1);
    g.addColorStop(0, '#a9d6f2'); g.addColorStop(0.55, '#cfe8f4'); g.addColorStop(1, '#eef4ea');
    c.fillStyle = g; c.fillRect(wx0, wy0, wx1 - wx0, wy1 - wy0);
    // 外の木々（ぼけた葉）
    const leafCols = ['255,214,92', '246,190,80', '236,158,70', '178,204,110', '250,228,140', '224,120,70'];
    const r = D03.makeRand(77);
    for (let i = 0; i < 70; i++) {
      const x = wx0 + r() * (wx1 - wx0), y = 70 + r() * 150 + Math.sin(x * 0.01) * 20;
      const rad = 18 + r() * 46;
      const col = leafCols[(r() * leafCols.length) | 0];
      const rg = c.createRadialGradient(x, y, 0, x, y, rad);
      rg.addColorStop(0, `rgba(${col},${0.55 + r() * 0.3})`); rg.addColorStop(0.7, `rgba(${col},0.25)`); rg.addColorStop(1, `rgba(${col},0)`);
      c.fillStyle = rg; c.beginPath(); c.arc(x, y, rad, 0, 7); c.fill();
    }
    // 光の玉
    for (let i = 0; i < 16; i++) {
      const x = wx0 + r() * (wx1 - wx0), y = 40 + r() * 140, rad = 8 + r() * 16;
      const rg = c.createRadialGradient(x, y, 0, x, y, rad);
      rg.addColorStop(0, 'rgba(255,255,240,0.5)'); rg.addColorStop(1, 'rgba(255,255,240,0)');
      c.fillStyle = rg; c.beginPath(); c.arc(x, y, rad, 0, 7); c.fill();
    }
    // 窓枠（白い木）
    c.fillStyle = '#fbf7ef';
    const fw = 16;
    c.fillRect(wx0 - fw, wy0, fw, wy1 - wy0 + fw); c.fillRect(wx1, wy0, fw, wy1 - wy0 + fw);
    for (const mx of [400, 800]) c.fillRect(mx - 7, wy0, 14, wy1 - wy0);
    c.fillRect(wx0, 92, wx1 - wx0, 10);
    // 窓枠の陰影
    c.fillStyle = 'rgba(150,120,80,0.16)';
    for (const mx of [400, 800]) c.fillRect(mx + 7, wy0, 4, wy1 - wy0);
    c.fillRect(wx0, 102, wx1 - wx0, 3);
    // 窓台
    g = c.createLinearGradient(0, wy1, 0, wy1 + 24);
    g.addColorStop(0, '#fffaf2'); g.addColorStop(0.45, '#f4ebdc'); g.addColorStop(1, '#e3d3ba');
    c.fillStyle = g; c.fillRect(wx0 - 30, wy1, wx1 - wx0 + 60, 22);
    g = c.createLinearGradient(0, wy1 + 22, 0, wy1 + 50);
    g.addColorStop(0, 'rgba(120,90,50,0.22)'); g.addColorStop(1, 'rgba(120,90,50,0)');
    c.fillStyle = g; c.fillRect(wx0 - 30, wy1 + 22, wx1 - wx0 + 60, 28);
    // 壁にさす日だまり
    c.fillStyle = 'rgba(255,240,200,0.25)';
    c.beginPath(); c.moveTo(v.x0, 300); c.lineTo(80, 300); c.lineTo(20, 690); c.lineTo(v.x0, 690); c.fill();
    c.beginPath(); c.moveTo(1100, 280); c.lineTo(v.x1, 280); c.lineTo(v.x1, 690); c.lineTo(1050, 690); c.fill();
    // 机
    const tw = v.x1 - v.x0;
    c.drawImage(tableSpr, v.x0, TABLE_Y, tw, v.y1 - TABLE_Y + 2);
    g = c.createLinearGradient(0, TABLE_Y, 0, TABLE_Y + 14);
    g.addColorStop(0, 'rgba(90,60,30,0.35)'); g.addColorStop(1, 'rgba(90,60,30,0)');
    c.fillStyle = g; c.fillRect(v.x0, TABLE_Y, tw, 14);
    // 机の上の日だまり（窓の形）
    c.fillStyle = 'rgba(255,246,214,0.2)';
    for (const [a, b] of [[-60, 120], [1120, 1300]]) {
      c.beginPath(); c.moveTo(a, 760); c.lineTo(b, 760); c.lineTo(b + 70, v.y1); c.lineTo(a + 70, v.y1); c.fill();
    }
  }

  function drawLight() {
    const c = lightC.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, lightC.width, lightC.height);
    stageTransform(c);
    const v = visibleStage();
    // 斜めの光の帯
    const beams = [[-120, 220, 0.07], [180, 160, 0.05], [420, 260, 0.045], [760, 140, 0.035]];
    for (const [x, w, a] of beams) {
      const g = c.createLinearGradient(x, 0, x + w, 0);
      g.addColorStop(0, 'rgba(255,248,225,0)'); g.addColorStop(0.5, `rgba(255,248,225,${a})`); g.addColorStop(1, 'rgba(255,248,225,0)');
      c.fillStyle = g;
      c.beginPath(); c.moveTo(x, v.y0); c.lineTo(x + w, v.y0); c.lineTo(x + w + 420, v.y1); c.lineTo(x + 420, v.y1); c.closePath(); c.fill();
    }
    // 左上からのやわらかい光
    const rg = c.createRadialGradient(80, 0, 0, 80, 0, 700);
    rg.addColorStop(0, 'rgba(255,250,232,0.22)'); rg.addColorStop(1, 'rgba(255,250,232,0)');
    c.fillStyle = rg; c.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
  }

  // ---- 物理 ----
  const sim = new D03.Sim(BOX.innerW, BOX.innerH, 400);
  const box = { x: 0, y: 0, vx: 0, vy: 0, ax: 0, ay: 0, tilt: 0, vtilt: 0, tx: 0, ty: 0, lastSign: 0, peakV: 0 };
  let E = 0, Eraw = 0;
  const BINW = 10, NB = Math.ceil(BOX.innerW / BINW) + 1;
  const surfTop = new Float64Array(NB), surfFill = new Float64Array(NB), tmpB = new Float64Array(NB);

  function computeSurface() {
    surfTop.fill(1e9); surfFill.fill(1e9);
    const SD = D03.SUB_DT;
    for (let i = 0; i < sim.n; i++) {
      const x = sim.x[i], y = sim.y[i], r = sim.r[i];
      if (y < -40) continue; // 宙に浮いている粒は数えない
      const vx = (x - sim.px[i]) / SD, vy = (y - sim.py[i]) / SD;
      if (vx * vx + vy * vy > 160 * 160) continue; // 飛んでいる粒も数えない
      const b0 = Math.max(0, Math.floor((x - r * 0.7) / BINW)), b1 = Math.min(NB - 1, Math.floor((x + r * 0.7) / BINW));
      for (let b = b0; b <= b1; b++) {
        const dx = (b + 0.5) * BINW - x;
        const h = Math.sqrt(Math.max(0, r * r - dx * dx));
        const top = y - h;
        if (top < surfTop[b]) surfTop[b] = top;
        const f = y - h * 0.45;
        if (f < surfFill[b]) surfFill[b] = f;
      }
    }
    for (const arr of [surfTop, surfFill]) {
      for (let b = 0; b < NB; b++) if (arr[b] > 1e8) arr[b] = sim.H;
      // ぽつんと高いところ（積もっていない粒）を削る
      for (let pass = 0; pass < 2; pass++) {
        for (let b = 0; b < NB; b++) {
          const l = arr[Math.max(0, b - 3)], r = arr[Math.min(NB - 1, b + 3)];
          tmpB[b] = Math.max(arr[b], Math.min(l, r) - 34);
        }
        arr.set(tmpB);
      }
      for (let b = 0; b < NB; b++) tmpB[b] = (arr[Math.max(0, b - 1)] + arr[b] * 2 + arr[Math.min(NB - 1, b + 1)]) / 4;
      arr.set(tmpB);
    }
  }
  function surfAt(x, arr) {
    arr = arr || surfTop;
    const f = clamp(x / BINW - 0.5, 0, NB - 1.001), b = Math.floor(f), t = f - b;
    return arr[b] * (1 - t) + arr[Math.min(NB - 1, b + 1)] * t;
  }
  function neighborSurf(x, R) {
    const l = x - R - 34, rr = x + R + 34;
    const hasL = l > 12, hasR = rr < BOX.innerW - 12;
    if (hasL && hasR) return (surfAt(l) + surfAt(rr)) / 2;
    return hasL ? surfAt(l) : surfAt(rr);
  }
  function meanSurface() { let s = 0; for (let b = 0; b < NB; b++) s += surfTop[b]; return s / NB; }

  // ---- 動物たち ----
  const ORDER = ['squirrel', 'dormouse', 'mouse', 'rabbit', 'bear', 'tanuki'];
  const START = { squirrel: [0.5, 238], dormouse: [0.18, 300], mouse: [0.82, 290], rabbit: [0.36, 372], bear: [0.62, 372], tanuki: [0.92, 360] };
  const critters = [];
  const slots = new Array(NSLOT).fill(null);

  function makeCritter(key) {
    const A = art.ANIMALS[key];
    const vis = NUT_VIS[A.nut];
    return {
      key, A, spr: animalSpr[key].sprites, nutKey: A.nut, R: A.nutR, hvTop: vis[0] * A.nutR, hvBot: vis[1] * A.nutR,
      state: 'buried', t: 0, body: null, slot: -1, popped: 0,
      headUp: 0, headDY: 0, headRot: 0, eyeOpen: 1, blinkT: 2 + rand() * 3, lookX: 0, lookTX: 0, lookY: 0,
      earL: 0, earR: 0, earT: 3 + rand() * 5, earV: 0, tailT: rand() * 10, mouth: 0, sleep: 0, bubble: 0, dizzy: 0,
      x: 0, y: 0, rot: 0, rollX: 0, hopY: 0, hopV: 0, squash: 1, squashV: 0, lean: 0, leanV: 0, by: 0, bv: 0,
      layer: 'box', jump: null, fall: null, action: null, onLand: null, wiggleT: 0, idleRise: 0,
    };
  }

  // ---- 状態 ----
  let time = 0, lastInput = -999, everTouched = false, lastPop = -999, fullOnce = false;
  let busy = null; // いま進行中の大きな出来事（1つだけ）
  let lastEventEnd = 0, rimEventsSinceLand = 0;
  function release() { busy = null; lastEventEnd = time; }
  let nextEventT = 14;
  const fx = [];
  let hint = { a: 0, t: 0 };
  let celebrate = null;
  let shakeStreak = 0;

  function idleTime() { return time - lastInput; }

  // ---- 初期化（どんぐりを入れて落ち着かせる） ----
  function fillBox() {
    const W = BOX.innerW, H = BOX.innerH;
    const rr = D03.makeRand(12345);
    for (const key of ORDER) {
      const c = makeCritter(key);
      const [fx0, y] = START[key];
      c.body = sim.addBig(fx0 * W, y, c.R, { im: 0, gscale: 0 });
      c.body.critter = c;
      critters.push(c);
    }
    const weights = [3, 2, 2, 2, 1.4, 1.4, 1.6, 1, 1.4, 2];
    const wsum = weights.reduce((a, b) => a + b, 0);
    const pick = () => { let v = rr() * wsum; for (let i = 0; i < weights.length; i++) { v -= weights[i]; if (v <= 0) return i; } return 0; };
    const surfaceTarget = 120;
    for (let row = 0; ; row++) {
      const y = H - 18 - row * 30.5;
      if (y < surfaceTarget - 8) break;
      for (let x = 18 + (row % 2) * 16; x < W - 17; x += 33) {
        const xx = x + (rr() - 0.5) * 5, yy = y + (rr() - 0.5) * 4;
        let ok = true;
        for (const b of sim.bigs) if (Math.hypot(xx - b.x, yy - b.y) < b.r + 18) ok = false;
        if (!ok) continue;
        const k = pick();
        const T = art.ACORN_TYPES[k];
        sim.add(xx, yy, T.r * (0.96 + rr() * 0.08), k);
      }
    }
    // ゆすって平らにしてから休ませる
    for (let s = 0; s < 700; s++) {
      sim.gx = Math.sin(s * 0.11) * 160; sim.gy = G_ACC + Math.sin(s * 0.5) * 1700;
      sim.step(2);
    }
    sim.gx = 0; sim.gy = G_ACC;
    for (let s = 0; s < 900; s++) sim.step(2);
    for (const c of critters) { c.body.im = 1 / (c.R * c.R) * 0.7; c.body.gscale = 1; }
    for (let s = 0; s < 240; s++) sim.step(2);
    computeSurface();
  }

  // ---- 入力 ----
  let drag = null;
  function toStage(e) { return { x: (e.clientX - offX) / scale, y: (e.clientY - offY) / scale }; }
  function stageToFrame(p) {
    // 箱の変換の逆
    const px = p.x - (BOX.x + BOX.pivotX + box.x), py = p.y - (BOX.y + BOX.pivotY + box.y);
    const c = Math.cos(-box.tilt), s = Math.sin(-box.tilt);
    return { x: px * c - py * s + BOX.pivotX, y: px * s + py * c + BOX.pivotY };
  }
  function frameToStage(p) {
    const px = p.x - BOX.pivotX, py = p.y - BOX.pivotY;
    const c = Math.cos(box.tilt), s = Math.sin(box.tilt);
    return { x: px * c - py * s + BOX.x + BOX.pivotX + box.x, y: px * s + py * c + BOX.y + BOX.pivotY + box.y };
  }

  function onDown(e) {
    e.preventDefault();
    audio.init();
    lastInput = time; everTouched = true;
    const p = toStage(e);
    if (!drag) {
      drag = { id: e.pointerId, x0: p.x, y0: p.y, x: p.x, y: p.y, t0: time, moved: false, lastX: p.x, vx: 0 };
      box.y -= 2;
    } else {
      tap(p);
    }
  }
  function onMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    e.preventDefault();
    const p = toStage(e);
    drag.x = p.x; drag.y = p.y;
    if (Math.hypot(p.x - drag.x0, p.y - drag.y0) > 12) drag.moved = true;
    lastInput = time;
  }
  function onUp(e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && time - drag.t0 < 0.45) tap({ x: drag.x, y: drag.y });
    drag = null;
    lastInput = time;
  }

  function tap(p) {
    lastInput = time;
    // 縁の動物をタップ
    const f = stageToFrame(p);
    for (const c of critters) {
      if (c.state !== 'rim' || c.action) continue;
      const cx = c.x, cy = c.y - c.hvBot - c.R * 0.3;
      if (Math.abs(f.x - cx) < c.R + 18 && f.y > cy - c.R * 1.9 && f.y < c.y + 8) {
        pokeCritter(c);
        return;
      }
      void cy;
    }
    // 中で顔を出している動物
    for (const c of critters) {
      if (c.state !== 'peek' || !c.body) continue;
      const bx = c.body.x + BOX.ix, by = c.body.y + BOX.iy;
      if (Math.hypot(f.x - bx, f.y - (by - c.R)) < c.R * 1.4) { c.giggle = 0.6; audio.giggle(c.A.voice, panOf(bx)); return; }
    }
    // 箱をトンとたたく
    box.vy -= 210;
    const side = clamp((p.x - (BOX.x + BOX.outerW / 2 + box.x)) / 400, -1, 1);
    box.vx += side * 120;
    audio.knock(side * 0.6);
    // たたいた近くの粒がはねる
    const lx = f.x - BOX.ix;
    for (let i = 0; i < sim.n; i++) {
      const dx = sim.x[i] - lx;
      if (Math.abs(dx) < 130 && sim.y[i] < surfAt(sim.x[i]) + 40) sim.addVel(i, dx * 0.6 + (rand() - 0.5) * 40, -(80 + rand() * 140) * (1 - Math.abs(dx) / 130));
    }
  }

  function pokeCritter(c) {
    c.hopV = -260; c.squash = 0.86;
    c.earV = 6; c.mouth = 1; c.mouthT = 0.5;
    c.eyeOpen = 1; c.sleep = 0; c.bubble = 0;
    audio.giggle(c.A.voice, panOf(c.x));
  }

  function panOf(frameX) { return clamp((frameX - BOX.outerW / 2) / (BOX.outerW / 2), -1, 1) * 0.7; }

  // ---- 箱の動きと物理 ----
  function updateBox(dt) {
    // 指の位置 → 目標
    if (drag) {
      const dx = drag.x - drag.x0, dy = drag.y - drag.y0;
      box.tx = 130 * Math.tanh(dx / 130);
      box.ty = 42 * Math.tanh(dy / 90);
    } else if (hint.a > 0.3 && !everTouched) {
      box.tx = Math.sin(hint.t * Math.PI * 2 / 1.8) * 10 * hint.a;
      box.ty = 0;
    } else { box.tx = 0; box.ty = 0; }
    const kx = drag ? 520 : 360, zx = drag ? 0.75 : 0.2;
    const ky = 900, zy = 0.28;
    const ax = kx * (box.tx - box.x) - 2 * zx * Math.sqrt(kx) * box.vx;
    const ay = ky * (box.ty - box.y) - 2 * zy * Math.sqrt(ky) * box.vy;
    const pvx = box.vx;
    box.vx += ax * dt; box.vy += ay * dt;
    box.x += box.vx * dt; box.y += box.vy * dt;
    box.ax = ax; box.ay = ay;
    // 左右の切り返しで小さくはねる（ゆさぶりが上下の振動になる）
    const sgn = Math.sign(box.vx);
    if (Math.abs(box.vx) > Math.abs(box.peakV)) box.peakV = box.vx;
    if (drag && sgn !== 0 && sgn !== box.lastSign && Math.abs(box.peakV) > 220) {
      box.vy -= Math.min(170, Math.abs(box.peakV) * 0.22);
      box.peakV = 0;
    }
    if (sgn !== 0) box.lastSign = sgn;
    void pvx;
    // 傾き
    const tt = clamp(box.vx * 0.00007, -0.045, 0.045);
    const at = 300 * (tt - box.tilt) - 2 * 0.5 * Math.sqrt(300) * box.vtilt;
    box.vtilt += at * dt; box.tilt += box.vtilt * dt;
  }

  function physicsStep(dt) {
    updateBox(dt);
    const kIn = 0.5;
    let fx = -box.ax * kIn, fy = -box.ay * kIn;
    fx = clamp(fx, -1.4 * G_ACC, 1.4 * G_ACC);
    fy = clamp(fy, -1.5 * G_ACC, 0.8 * G_ACC);
    sim.gx = G_ACC * Math.sin(box.tilt) + fx;
    sim.gy = G_ACC * Math.cos(box.tilt) + fy;
    const amag = Math.hypot(box.ax, box.ay);
    Eraw = Math.max(Eraw * Math.exp(-dt * 2.2), clamp((amag - 500) / 2600, 0, 1));
    sim.step(2);
  }

  // ---- 大きな実の浮き上がり（ブラジルナッツ効果） ----
  function activeBuried() {
    let best = null, bd = 1e9;
    for (const c of critters) {
      if (c.state !== 'buried' || !c.body) continue;
      const d = (c.body.y - c.R) - neighborSurf(c.body.x, c.R);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  function updateBodies(dt) {
    const act = activeBuried();
    const it = idleTime();
    for (const c of critters) {
      const b = c.body;
      if (!b) continue;
      // 見た目の傾き
      const vx = (b.x - b.px) / D03.SUB_DT;
      const tgt = clamp(vx * 0.0016, -0.32, 0.32);
      b.vtilt += (60 * (tgt - b.tilt) - 7 * b.vtilt) * dt; b.tilt += b.vtilt * dt;
      const ns = neighborSurf(b.x, c.R);
      const depth = (b.y - c.R) - ns;
      c.depth = depth;
      if (c.state === 'buried') {
        let rise = 0;
        if (c === act) {
          rise = 78 * E;
          // 放っておいても、もぞもぞして少しずつ上がってくる
          const first = critters.every((k) => k.popped === 0);
          const delay = first ? 10 : 14;
          const rimN = critters.filter((k) => k.state === 'rim').length;
          const turnOK = first || rimN === 0 || rimEventsSinceLand >= 1;
          const rested = time - (c.buriedAt || -99) > 22;
          if (it > delay && !busy && time - lastEventEnd > 4 && turnOK && rested) {
            c.wiggleT += dt;
            if (c.wiggleT > 2.2) rise = Math.max(rise, 11);
          } else c.wiggleT = Math.max(0, c.wiggleT - dt * 2);
          if (time > 46 && critters.every((k) => k.popped === 0)) rise = Math.max(rise, 22);
          // 出来事の最中は、水面の手前で待つ
          if (busy && depth < 26) rise = 0;
        } else {
          c.wiggleT = 0;
          if (depth > 70) rise = 14 * E;
        }
        if (rise > 0.5) {
          b.im = 0; b.gscale = 0; b.nudgeY = -rise;
          b.nudgeX = localFlowX(b) * 0.85;
          flowAround(b, rise, dt);
        } else {
          b.im = 0.7 / (c.R * c.R); b.gscale = 1 - 0.85 * E; b.nudgeY = 0; b.nudgeX = 0;
        }
        b.damp = 0.995;
        if (c.wiggleT > 0 && c === act) wiggle(c, dt);
        // 水面に出たら「ぷかっ」
        let cover = 0;
        for (let i = 0; i < sim.n; i++) {
          if (Math.abs(sim.x[i] - b.x) < c.R * 0.65 && sim.y[i] < b.y - c.R * 0.55 && sim.y[i] > b.y - c.R - 60) cover++;
        }
        if (c === act && !busy && b.y - c.R * 0.2 < ns && cover <= 1) startPeek(c);
      } else if (c.state === 'peek' || c.state === 'splash') {
        const ty = Math.max(ns, meanSurface() - 40) + c.R * 0.12;
        b.im = 0.35 / (c.R * c.R); b.gscale = 0.15; b.damp = 0.985;
        b.nudgeY = clamp((ty - b.y) * 4, -90, 90);
        b.nudgeX = 0;
      }
    }
  }

  function localFlowX(b) {
    let s = 0, n = 0;
    const SD = D03.SUB_DT;
    for (let i = 0; i < sim.n; i++) {
      const dx = sim.x[i] - b.x, dy = sim.y[i] - b.y;
      if (dx * dx + dy * dy > (b.r + 40) * (b.r + 40)) continue;
      s += (sim.x[i] - sim.px[i]) / SD; n++;
    }
    return n ? clamp(s / n, -220, 220) : 0;
  }

  function flowAround(b, rise, dt) {
    // 上にある粒を左右へ逃がす（流れ落ちて下のすきまを埋める）
    const k = Math.min(1, rise / 40);
    for (let i = 0; i < sim.n; i++) {
      const dx = sim.x[i] - b.x, dy = sim.y[i] - b.y;
      if (dy > 0 || dy < -b.r - 70 || Math.abs(dx) > b.r + 22) continue;
      const s = dx === 0 ? (rand() < 0.5 ? -1 : 1) : Math.sign(dx);
      if (rand() < 0.25) sim.addVel(i, s * (25 + 60 * k) * dt * 8, -10 * dt * 8);
    }
  }

  function wiggle(c, dt) {
    // 埋まった動物がもぞもぞ：上のどんぐりがぴくっと動く
    c.wigAcc = (c.wigAcc || 0) + dt;
    if (c.wigAcc < 0.32) return;
    c.wigAcc = 0;
    const b = c.body;
    for (let i = 0; i < sim.n; i++) {
      const dx = sim.x[i] - b.x, dy = sim.y[i] - b.y;
      if (dy > 0 || dy < -c.R - 90 || Math.abs(dx) > c.R + 10) continue;
      if (rand() < 0.55) sim.addVel(i, (rand() - 0.5) * 70, -(30 + rand() * 60));
    }
    b.vtilt += (rand() - 0.5) * 3;
    if (audio.ready() && rand() < 0.5) audio.click(0.3, panOf(b.x + BOX.ix));
  }

  // ---- 出来事 ----
  function startPeek(c) {
    c.state = 'peek'; c.t = 0; c.popped++; lastPop = time;
    busy = c;
    const b = c.body;
    b.im = 0.35 / (c.R * c.R); b.gscale = 0.15; b.nudgeY = 0;
    b.py = b.y + 200 * D03.SUB_DT; // ぷかっと持ち上がる
    b.vtilt += (rand() - 0.5) * 4;
    c.headUp = 0; c.eyeOpen = 0; c.lookX = 0; c.lookTX = 0; c.mouth = 0; c.sleep = 0; c.dizzy = 0;
    // 上に乗っていた粒がころがり落ちる
    for (let i = 0; i < sim.n; i++) {
      const dx = sim.x[i] - b.x, dy = sim.y[i] - b.y;
      if (Math.hypot(dx, dy) < c.R + 40 && dy < 0) sim.addVel(i, Math.sign(dx || 1) * (60 + rand() * 80), -(60 + rand() * 90));
    }
    audio.pop(panOf(b.x + BOX.ix));
    c._motif = 0; audio.setEventDuck(0.28, 0.15);
    // 縁のみんなが見る
    for (const k of critters) if (k.state === 'rim') k.lookTX = clamp((b.x + BOX.ix - k.x) / 300, -1, 1);
  }

  function freeSlotNear(x) {
    let best = -1, bd = 1e9;
    for (let i = 0; i < NSLOT; i++) {
      if (slots[i]) continue;
      const d = Math.abs(SLOT_X[i] - x);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  function updatePeek(c, dt) {
    c.t += dt;
    const t = c.t;
    c.headUp = t < 0.35 ? 0 : ease.outBack(clamp((t - 0.35) / 0.5, 0, 1));
    if (t > 0.35 && !c._motif) { c._motif = 1; audio.critterMotif(c.key, panOf(c.body.x + BOX.ix)); }
    if (t > 0.95 && !c._chirped) { c._chirped = 1; c.eyeOpen = 1; c.earV = 7; audio.chirp(c.A.voice, panOf(c.body.x + BOX.ix)); }
    if (t > 1.3 && t < 1.9) c.lookTX = -0.9; else if (t >= 1.9 && t < 2.5) c.lookTX = 0.9; else if (t >= 2.5) c.lookTX = 0;
    c.headRot = Math.sin(t * 3.2) * 0.08 * clamp(t - 1.2, 0, 1);
    if (t > 2.55 && t < 2.9) c.headDY = 4 * Math.sin((t - 2.55) / 0.35 * Math.PI);
    if (t > 2.9) startJump(c);
  }

  function startJump(c) {
    c._chirped = 0;
    c._motif = 0;
    const b = c.body;
    const sx = b.x + BOX.ix, sy = b.y + BOX.iy; // 実の中心（枠座標）
    let slot = freeSlotNear(sx);
    if (slot < 0) slot = 0;
    slots[slot] = c; c.slot = slot;
    sim.removeBig(b); c.body = null;
    const tx = SLOT_X[slot], ty = RIM_Y - c.hvBot;
    const apex = Math.min(sy, ty) - 70 - Math.abs(sx - tx) * 0.08;
    c.jump = { sx, sy, tx, ty, apex, t: 0, dur: 0.72, tilt0: b.tilt };
    c.state = 'jump'; c.layer = 'box'; c.headDY = 0; c.headRot = 0;
    c.x = tx; c.y = RIM_Y;
    c.squash = 0.82;
    audio.hop(panOf(sx));
    // 抜けたあとの穴に、まわりの粒がなだれこむ（ほんの少し押す）
    for (let i = 0; i < sim.n; i++) {
      const dx = sim.x[i] - (sx - BOX.ix), dy = sim.y[i] - (sy - BOX.iy);
      if (Math.abs(dx) < c.R + 50 && Math.abs(dy) < c.R + 30) sim.addVel(i, -Math.sign(dx) * 40, -20);
    }
  }

  function jumpPos(c) {
    const j = c.jump, t = clamp(j.t / j.dur, 0, 1);
    const x = mix(j.sx, j.tx, ease.inOut(t));
    // 2 次ベジェで山なり
    const a = j.sy, m = j.apex * 2 - (j.sy + j.ty) / 2, e = j.ty;
    const y = (1 - t) * (1 - t) * a + 2 * (1 - t) * t * m + t * t * e;
    return { x, y, t };
  }

  function updateJump(c, dt) {
    c.jump.t += dt;
    const p = jumpPos(c);
    if (p.y + c.hvBot < RIM_Y + 2 && p.t > 0.3) c.layer = 'front';
    c.rot = Math.sin(p.t * Math.PI) * 0.25 * Math.sign(c.jump.tx - c.jump.sx || 1) + c.jump.tilt0 * (1 - p.t);
    if (p.t >= 1) {
      c.state = 'rim'; c.layer = 'front'; c.jump = null; c.rot = 0; c.t = 0;
      c.squash = 0.8; c.squashV = 0;
      box.vy += 45;
      audio.land(panOf(c.x));
      thumpScatter(c.x - BOX.ix, 0.35);
      c.lookTX = 0; c.eyeOpen = 1;
      // しばらく後に次へ
      setTimeout(() => {}, 0);
      c.releaseAt = time + 0.6;
      if (critters.every((k) => k.state === 'rim')) {
        c.celebrateAfter = true;
      }
      if (!c.celebrateAfter) audio.setEventDuck(1.0, 1.2);
    }
  }

  function thumpScatter(lx, k) {
    // 縁でドスン → 近くの表面の粒がはねて散らばる
    for (let i = 0; i < sim.n; i++) {
      const dx = sim.x[i] - lx;
      const st = surfAt(sim.x[i]);
      if (Math.abs(dx) > 260 || sim.y[i] > st + 46) continue;
      const fall = 1 - Math.abs(dx) / 260;
      sim.addVel(i, (rand() - 0.5) * 220 * k + Math.sign(dx) * 60 * k * fall, -(120 + rand() * 320) * k * fall);
    }
  }

  // くしゃみ（綿毛が鼻にとまって…）
  function startSneeze(c) {
    busy = c;
    const nose = noseStage(c);
    c.action = { type: 'sneeze', t: 0, fluff: { x: nose.x - 260 - rand() * 120, y: -30, sx: 0, sy: 0 } };
    c.action.fluff.sx = c.action.fluff.x; c.action.fluff.sy = c.action.fluff.y;
  }
  function noseStage(c) {
    const hy = c.y - c.hvBot - c.hvTop - c.A.head.ry * 0.62 + c.headDY + c.hopY;
    return frameToStage({ x: c.x + c.rollX, y: hy + c.A.muzzle.y - 5.5 });
  }

  function updateSneeze(c, dt) {
    const a = c.action; a.t += dt;
    const t = a.t, f = a.fluff;
    const nose = noseStage(c);
    if (t < 3.0) {
      const k = ease.inOut(clamp(t / 3.0, 0, 1));
      f.x = mix(f.sx, nose.x, k) + Math.sin(t * 2.3) * 26 * (1 - k);
      f.y = mix(f.sy, nose.y - 2, k) + Math.sin(t * 3.1) * 10 * (1 - k);
      const fl = stageToFrame(f);
      c.lookTX = clamp((fl.x - c.x) / 120, -1, 1); c.lookY = clamp((fl.y - (c.y - c.hvBot * 2 - 30)) / 80, -1.5, 1);
    } else if (t < 4.0) {
      f.x = nose.x; f.y = nose.y - 2;
      c.lookTX = 0; c.lookY = 1.2; // 寄り目ぎみに鼻を見る
      const k = t < 3.45 ? (t - 3.0) / 0.45 : (t - 3.45) / 0.55;
      c.headDY = -3 * Math.sin(k * Math.PI) * (t < 3.45 ? 1 : 1.6);
      c.headRot = -0.08 * Math.sin(k * Math.PI);
      c.mouth = 0.5;
      if (!a.pre1 && t > 3.02) { a.pre1 = 1; audio.sneezePre(c.A.voice, panOf(c.x)); audio.setEventDuck(0.50, 0.20); }
      if (!a.pre2 && t > 3.47) { a.pre2 = 1; audio.sneezePre(c.A.voice * 1.06, panOf(c.x)); }
      c.eyeOpen = 0.55;
    } else if (!a.done) {
      a.done = 1;
      c.headRot = 0.16; c.headDY = 3; c.mouth = 1; c.eyeOpen = 0; c.lookY = 0;
      audio.sneeze(c.A.voice, panOf(c.x));
      // ぷしゅっと煙
      for (let i = 0; i < 7; i++) fx.push({ type: 'puff', x: nose.x, y: nose.y + 2, vx: (rand() - 0.5) * 90, vy: 30 + rand() * 50, r: 4 + rand() * 4, life: 0, max: 0.9 + rand() * 0.4 });
      f.vx = -60 - rand() * 60; f.vy = -110; f.flyaway = true;
      fx.push({ type: 'fluff', x: f.x, y: f.y, vx: f.vx, vy: f.vy, life: 0, max: 4 });
      c.hopV = -240; c.onLand = () => { box.vy += 110; thumpScatter(c.x - BOX.ix, 1); audio.land(panOf(c.x)); };
    } else {
      if (t > 4.3) c.headRot *= Math.exp(-dt * 6), c.headDY *= Math.exp(-dt * 6);
      if (t > 4.6) { c.eyeOpen = 1; c.mouth = 0; }
      if (t > 4.6 && !a._duckOff) { a._duckOff = 1; audio.setEventDuck(1.0, 1.0); }
      if (t > 4.9 && !a.blink) { a.blink = 1; c.blinkT = 0; }
      if (t > 5.6) { c.action = null; release(); rimEventsSinceLand++; c.lookY = 0; nextEventT = time + 9 + rand() * 6; }
    }
  }

  // うとうと → 寝返り（ときどき、海へころん）
  function startDoze(c, allowFall) {
    busy = c;
    c.action = { type: 'doze', t: 0, allowFall, dir: rand() < 0.5 ? -1 : 1 };
    audio.yawn(c.A.voice, panOf(c.x));
  }
  function updateDoze(c, dt) {
    const a = c.action; a.t += dt; const t = a.t;
    if (t < 1.4) { c.mouth = t < 0.8 ? 1 : 0; }
    c.sleep = clamp(t / 1.6, 0, 1);
    if (t < 7.5) {
      c.bubble = clamp((t - 2.2) / 1.2, 0, 1);
      if (t > 7.0 && !a.popB) { a.popB = 1; c.bubble = 0; audio.bubble(panOf(c.x)); fx.push({ type: 'pop', x: noseStage(c).x, y: noseStage(c).y, life: 0, max: 0.3 }); }
      return;
    }
    c.bubble = 0;
    if (a.allowFall) {
      // 縁からころりんと、どんぐりの海へ
      startFall(c, a.dir);
      return;
    }
    // 寝返り：実ごと ころん と転がって、また戻る
    const T1 = 7.5, T2 = 8.2, T3 = 10.4, T4 = 11.2, T5 = 12.4;
    const ang = 1.25 * a.dir;
    if (t < T2) { const k = ease.inOut((t - T1) / (T2 - T1)); c.rot = ang * k; }
    else if (t < T3) { c.rot = ang; if (!a.th1) { a.th1 = 1; box.vy += 50; thumpScatter(c.x - BOX.ix, 0.55); audio.roll(panOf(c.x)); } }
    else if (t < T4) { const k = ease.inOut((t - T3) / (T4 - T3)); c.rot = ang * (1 - k); if (!a.th2 && k > 0.95) { a.th2 = 1; box.vy += 40; audio.roll(panOf(c.x)); } }
    else if (t < T5) { c.rot = 0; c.sleep = clamp(1 - (t - T4) / 0.6, 0, 1); if (!a.wk) { a.wk = 1; c.earV = 5; } }
    else { c.sleep = 0; c.action = null; release(); rimEventsSinceLand++; nextEventT = time + 9 + rand() * 6; }
    c.rollX = c.R * c.rot * 0.9;
  }

  function startFall(c, dir) {
    slots[c.slot] = null; c.slot = -1;
    const sx = c.x + c.rollX, sy = c.y - c.hvBot;
    const lx = clamp(sx + dir * 30 - BOX.ix, c.R + 6, BOX.innerW - c.R - 6);
    c.fall = { sx, sy, tx: lx + BOX.ix, t: 0, rot0: c.rot, dir };
    c.state = 'fall'; c.action = null; c.layer = 'box'; c.sleep = 0.5;
    audio.roll(panOf(sx));
  }
  function updateFall(c, dt) {
    const f = c.fall; f.t += dt;
    const x = mix(f.sx, f.tx, clamp(f.t / 0.5, 0, 1));
    const vy = -120 + 1700 * f.t;
    const y = f.sy + (-120 * f.t + 850 * f.t * f.t);
    c.fallX = x; c.fallY = y;
    c.rot = f.rot0 + f.dir * f.t * 3;
    const lx = x - BOX.ix;
    const surf = surfAt(lx) + BOX.iy;
    if (y > surf - c.R * 0.1 && vy > 0) {
      // ざざっ
      const ly = y - BOX.iy;
      for (let i = 0; i < sim.n; i++) {
        const dx = sim.x[i] - lx, dy = sim.y[i] - ly;
        const d = Math.hypot(dx, dy);
        if (d > c.R + 110) continue;
        const k = 1 - d / (c.R + 110);
        sim.addVel(i, (dx / (d || 1)) * (110 + rand() * 200) * k, -(130 + rand() * 230) * k);
      }
      const by0 = surf - BOX.iy - c.R * 0.35;
      sim.clearRoom(lx, by0, c.R);
      const b = sim.addBig(lx, by0, c.R, { im: 0.35 / (c.R * c.R), gscale: 0.15, damp: 0.985 });
      b.critter = c; b.py = b.y - 120 * D03.SUB_DT; b.tilt = c.rot % (Math.PI * 2); b.vtilt = 0;
      if (b.tilt > Math.PI) b.tilt -= Math.PI * 2;
      c.body = b; c.fall = null; c.rot = 0;
      c.state = 'splash'; c.t = 0; c.headUp = 0.0; c.dizzy = 1; c.eyeOpen = 0; c.sleep = 0;
      audio.splash(panOf(x));
      c._duckOff = 0; audio.setEventDuck(0.54, 0.08);
      box.vy += 60;
    }
  }

  function updateSplash(c, dt) {
    c.t += dt; const t = c.t;
    c.headUp = t < 0.3 ? 0 : ease.outBack(clamp((t - 0.3) / 0.5, 0, 0.85) / 0.85) * 0.9;
    c.headRot = Math.sin(t * 9) * 0.12 * c.dizzy;
    if (t > 0.9) { c.dizzy = Math.max(0, c.dizzy - dt * 1.5); c.eyeOpen = 1; }
    if (t > 1.0 && !c._gig) { c._gig = 1; audio.giggle(c.A.voice, panOf(c.body.x + BOX.ix)); c.earV = 6; }
    if (t > 1.2 && !c._duckOff) { c._duckOff = 1; audio.setEventDuck(1.0, 1.0); }
    if (t > 2.2) {
      c._gig = 0;
      c.state = 'dig'; c.t = 0;
      const b = c.body;
      c.digTarget = clamp(surfAt(b.x) + c.R + 120 + rand() * 60, 0, BOX.innerH - c.R - 4);
    }
  }
  function updateDig(c, dt) {
    c.t += dt;
    const b = c.body;
    c.headUp = Math.max(0, 0.9 - c.t * 1.6);
    b.im = 0; b.gscale = 0; b.nudgeY = 70; b.nudgeX = 0;
    c.digAcc = (c.digAcc || 0) + dt;
    if (c.digAcc > 0.14) {
      c.digAcc = 0;
      for (let i = 0; i < sim.n; i++) {
        const dx = sim.x[i] - b.x, dy = sim.y[i] - b.y;
        if (dy > 10 || Math.abs(dx) > c.R + 26 || dy < -c.R - 60) continue;
        if (rand() < 0.4) sim.addVel(i, Math.sign(dx || 1) * (40 + rand() * 120), -(80 + rand() * 160));
      }
      if (rand() < 0.6) audio.dig(panOf(b.x + BOX.ix));
    }
    if (b.y >= c.digTarget || c.t > 4) {
      c.state = 'buried'; b.nudgeY = 0; b.im = 0.7 / (c.R * c.R); b.gscale = 1; c.t = 0; c.buriedAt = time;
      release(); rimEventsSinceLand++; nextEventT = time + 8 + rand() * 6;
    }
  }

  // 大はしゃぎで海へ飛びこむ（ぜんぶ縁にいるとき、たくさんゆすると）
  function startDive(c) {
    busy = c;
    slots[c.slot] = null; c.slot = -1;
    const sx = c.x, sy = c.y - c.hvBot;
    const lx = clamp(sx + (rand() - 0.5) * 160 - BOX.ix, c.R + 6, BOX.innerW - c.R - 6);
    c.fall = { sx, sy, tx: lx + BOX.ix, t: 0, rot0: 0, dir: Math.sign(lx + BOX.ix - sx) || 1 };
    c.state = 'fall'; c.layer = 'box';
    c.fall.t = -0.25; // ちょっと上にはねてから
    audio.chirp(c.A.voice, panOf(sx), 3);
  }

  function startCelebrate() {
    busy = 'celebrate';
    celebrate = { t: 0, i: 0 };
    audio.playCelebrate();
  }
  function updateCelebrate(dt) {
    celebrate.t += dt;
    const order = [0, 1, 2, 3, 4, 5];
    while (celebrate.i < order.length && celebrate.t > 0.3 + celebrate.i * 0.22) {
      const c = slots[order[celebrate.i]];
      if (c) { c.hopV = -300; c.earV = 6; c.mouth = 1; c.mouthT = 0.4; audio.chime(celebrate.i, panOf(c.x)); }
      celebrate.i++;
    }
    if (celebrate.t > 0.3 + order.length * 0.22 + 0.5 && !celebrate.last) {
      celebrate.last = 1;
      audio.chime(5); setTimeout(() => audio.chime(6), 140);
      for (let i = 0; i < NSLOT; i++) fx.push({ type: 'sparkle', x: SLOT_X[i] + (rand() - 0.5) * 60, y: RIM_Y - 150 - rand() * 40, life: -i * 0.06, max: 1.1 });
    }
    if (celebrate.t > 3.2) { celebrate = null; release(); nextEventT = time + 10 + rand() * 6; }
  }

  // ---- 監督：放っておいても世界が動く（出来事はひとつずつ） ----
  function director() {
    if (busy) return;
    const rimC = critters.filter((c) => c.state === 'rim' && !c.action);
    const buried = critters.filter((c) => c.state === 'buried');
    // 揃ったらお祝い
    const landing = critters.find((c) => c.celebrateAfter);
    if (landing && time > landing.releaseAt) {
      landing.celebrateAfter = false;
      if (critters.every((c) => c.state === 'rim')) { startCelebrate(); fullOnce = true; return; }
    }
    // たくさんゆすっているとき：みんな縁にいたら、ひとり飛びこむ
    if (E > 0.45 && drag) shakeStreak += 1 / 60; else shakeStreak = Math.max(0, shakeStreak - 1 / 60);
    if (!buried.length && rimC.length === NSLOT && shakeStreak > 2.5 && time - lastPop > 6) {
      shakeStreak = 0;
      startDive(rimC[(rand() * rimC.length) | 0]);
      return;
    }
    if (time < nextEventT || idleTime() < 4 || !rimC.length) return;
    // 埋まっている子がもぞもぞ上がってきているあいだは待つ
    const act = activeBuried();
    if (act && act.wiggleT > 2.2) return;
    const allRim = !buried.length && critters.every((c) => c.state === 'rim');
    const r = rand();
    const c = rimC[(rand() * rimC.length) | 0];
    if (allRim && time - lastPop > 16 && r < 0.55) { startDoze(c, true); return; }
    if (r < 0.5) startSneeze(c);
    else startDoze(c, false);
  }

  // ---- 毎フレームの動物アニメ ----
  function updateCritter(c, dt) {
    // まばたき
    c.blinkT -= dt;
    if (c.blinkT < 0) { c.blinkT = 2.2 + rand() * 3.5; c.blinkK = 0.16; }
    if (c.blinkK > 0) c.blinkK -= dt;
    // 耳ぴくっ
    c.earT -= dt;
    if (c.earT < 0) { c.earT = 3 + rand() * 6; c.earV += (rand() < 0.5 ? -1 : 1) * 5; c.earWhich = rand() < 0.5 ? 0 : 1; }
    c.earL += c.earV * dt * (c.earWhich ? 0.4 : 1); c.earR += c.earV * dt * (c.earWhich ? 1 : 0.4);
    c.earV += (-c.earL * 260 - c.earV * 9) * dt * 0.5 + (-c.earR * 260) * dt * 0.5;
    c.earL *= Math.exp(-dt * 3); c.earR *= Math.exp(-dt * 3);
    c.tailT += dt;
    // 視線
    c.lookX += (c.lookTX - c.lookX) * Math.min(1, dt * 6);
    if (c.state === 'rim' && !c.action && rand() < dt * 0.15) c.lookTX = (rand() - 0.5) * 1.4;
    if (c.mouthT > 0) { c.mouthT -= dt; if (c.mouthT <= 0) c.mouth = 0; }
    if (c.giggle > 0) c.giggle -= dt;
    // ぴょん
    if (c.hopV !== 0 || c.hopY < 0) {
      c.hopV += 1900 * dt; c.hopY += c.hopV * dt;
      if (c.hopY >= 0) { c.hopY = 0; c.hopV = 0; c.squash = 0.84; if (c.onLand) { const f = c.onLand; c.onLand = null; f(); } }
    }
    // つぶれ → もどる
    c.squashV += (-(c.squash - 1) * 420 - c.squashV * 14) * dt; c.squash += c.squashV * dt;
    // 箱の揺れでよろける
    const tl = clamp(-box.ax * 0.000035, -0.22, 0.22);
    c.leanV += ((tl - c.lean) * 180 - c.leanV * 9) * dt; c.lean += c.leanV * dt;
    const ty = clamp(-box.ay * 0.0012, -6, 10);
    c.bv += ((ty - c.by) * 300 - c.bv * 16) * dt; c.by += c.bv * dt;
    if (c.state === 'rim') {
      if (c.releaseAt && time > c.releaseAt) { c.releaseAt = 0; if (busy === c) release(); rimEventsSinceLand = 0; nextEventT = time + 5 + rand() * 3; }
      if (c.action && c.action.type === 'sneeze') updateSneeze(c, dt);
      else if (c.action && c.action.type === 'doze') updateDoze(c, dt);
      if (!c.action) { c.headRot *= Math.exp(-dt * 4); c.headDY *= Math.exp(-dt * 4); c.rollX *= Math.exp(-dt * 6); }
    } else if (c.state === 'peek') updatePeek(c, dt);
    else if (c.state === 'jump') updateJump(c, dt);
    else if (c.state === 'fall') updateFall(c, dt);
    else if (c.state === 'splash') updateSplash(c, dt);
    else if (c.state === 'dig') updateDig(c, dt);
  }

  // ---- エフェクト ----
  function updateFx(dt) {
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i]; f.life += dt;
      if (f.life > f.max) { fx.splice(i, 1); continue; }
      if (f.type === 'puff') { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= Math.exp(-dt * 3); f.vy *= Math.exp(-dt * 3); f.r += dt * 18; }
      if (f.type === 'fluff') { f.x += f.vx * dt; f.y += f.vy * dt; f.vy += (Math.sin(f.life * 3) * 20 - f.vy * 0.4) * dt; f.vx += Math.sin(f.life * 2) * 10 * dt; }
    }
  }

  // ---- 描画 ----
  function drawSpr(c, sp, x, y) {
    if (!sp) return;
    c.drawImage(sp.canvas, x + sp.ox, y + sp.oy, sp.canvas.width / RS, sp.canvas.height / RS);
  }
  function drawNut(c, cr, x, y, rot, dark) {
    const n = nutSpr[cr.nutKey];
    c.save(); c.translate(x, y); if (rot) c.rotate(rot);
    c.drawImage(n.canvas, -n.size / 2, -n.size / 2, n.size, n.size);
    if (dark > 0.01) { c.globalAlpha = dark; c.drawImage(nutDark[cr.nutKey], -n.size / 2, -n.size / 2, n.size, n.size); c.globalAlpha = 1; }
    c.restore();
  }

  // 頭（耳・顔つき）を描く。原点は実の中心
  function drawHead(c, cr, emerge) {
    const A = cr.A, s = cr.spr;
    const hide = (1 - emerge) * (A.head.ry * 2 + A.ears.ry * 1.8 + 14);
    const hx = cr.lookX * 2.5, hy = -cr.hvTop - A.head.ry * 0.62 + cr.headDY + hide;
    c.save();
    c.translate(hx, hy);
    c.rotate(cr.headRot + cr.lookX * 0.06 + (cr.giggle > 0 ? Math.sin(cr.giggle * 30) * 0.08 : 0));
    // 耳
    const E = A.ears;
    for (const side of [-1, 1]) {
      const sp = side < 0 ? s.earL : s.earR;
      const tw = (side < 0 ? cr.earL : cr.earR) * side * 0.12;
      const droop = cr.sleep * 0.18 * side;
      c.save(); c.translate(side * E.x, E.y); c.rotate(side * E.rot + tw + droop);
      drawSpr(c, sp, 0, 0); c.restore();
    }
    drawSpr(c, s.head, 0, 0);
    drawFace(c, cr);
    c.restore();
  }

  function drawFace(c, cr) {
    const A = cr.A, e = A.eye;
    let open = cr.eyeOpen * (1 - cr.sleep);
    if (cr.blinkK > 0) open = Math.min(open, 0.08);
    const lx = cr.lookX * 2.0, ly = cr.lookY * 1.3;
    for (const side of [-1, 1]) {
      const ex = side * e.x + lx, ey = e.y + ly * (cr.lookY > 1 ? 0.5 : 1);
      const exx = cr.lookY > 1 ? ex - side * 1.4 : ex; // 寄り目
      if (cr.dizzy > 0.3) {
        // ぐるぐる → ぎゅっ
        c.strokeStyle = 'rgba(40,28,22,0.85)'; c.lineWidth = 1.5; c.lineCap = 'round';
        c.beginPath(); c.moveTo(exx - 3.5 * side, ey - 3); c.lineTo(exx + 1.5 * side, ey); c.lineTo(exx - 3.5 * side, ey + 3); c.stroke();
      } else if (open > 0.22) {
        const ry = e.r * 1.12 * open;
        const g = c.createRadialGradient(exx - e.r * 0.3, ey - ry * 0.4, 0.2, exx, ey, e.r * 1.2);
        g.addColorStop(0, '#3a2a22'); g.addColorStop(1, '#0d0806');
        c.fillStyle = g; c.beginPath(); c.ellipse(exx, ey, e.r, ry, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.95)';
        c.beginPath(); c.arc(exx - e.r * 0.34, ey - ry * 0.38, e.r * 0.36, 0, Math.PI * 2); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.5)';
        c.beginPath(); c.arc(exx + e.r * 0.35, ey + ry * 0.35, e.r * 0.16, 0, Math.PI * 2); c.fill();
      } else {
        // とじた目（すやすや）
        c.strokeStyle = 'rgba(46,32,24,0.85)'; c.lineWidth = 1.5; c.lineCap = 'round';
        c.beginPath(); c.arc(exx, ey - 1.2, e.r * 0.95, Math.PI * 0.15, Math.PI * 0.85); c.stroke();
      }
    }
    // 口
    const my = A.muzzle.y - 1.5;
    c.strokeStyle = 'rgba(70,46,36,0.75)'; c.lineWidth = 1.1; c.lineCap = 'round';
    if (cr.mouth > 0.7) {
      c.fillStyle = 'rgba(90,40,40,0.85)';
      c.beginPath(); c.ellipse(0, my + 3.2, 2.6, 3 * cr.mouth, 0, 0, Math.PI * 2); c.fill();
    } else {
      c.beginPath();
      c.moveTo(-4.2, my + 1.6); c.quadraticCurveTo(-2.1, my + 4.2, 0, my + 1.4);
      c.quadraticCurveTo(2.1, my + 4.2, 4.2, my + 1.6); c.stroke();
    }
    // 鼻ちょうちん
    if (cr.bubble > 0.02) {
      const br = (3 + 8 * cr.bubble) * (0.8 + 0.2 * Math.sin(time * 2.4));
      const bx = 4 + br * 0.7, by = A.muzzle.y - 6 + br * 0.2;
      const g = c.createRadialGradient(bx - br * 0.3, by - br * 0.35, br * 0.1, bx, by, br);
      g.addColorStop(0, 'rgba(255,255,255,0.75)'); g.addColorStop(0.6, 'rgba(225,240,255,0.25)'); g.addColorStop(1, 'rgba(200,225,250,0.45)');
      c.fillStyle = g; c.beginPath(); c.arc(bx, by, br, 0, Math.PI * 2); c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 0.6; c.stroke();
    }
  }

  // 動物まるごと（縁・ジャンプ中など）。原点は実の中心
  function drawCritterFull(c, cr, rot) {
    const A = cr.A, s = cr.spr, R = cr.R;
    c.save();
    if (rot) c.rotate(rot);
    const feetY = cr.hvBot;
    const sw = Math.sin(cr.tailT * 1.6) * 0.05;
    if (s.tail) { c.save(); c.translate(0, feetY); c.rotate(sw); drawSpr(c, s.tail, 0, 0); c.restore(); }
    const br = 1 + Math.sin(cr.tailT * (cr.sleep > 0.5 ? 1.6 : 2.6)) * 0.012;
    c.save(); c.translate(0, feetY); c.scale(1, br); drawSpr(c, s.body, 0, 0); c.restore();
    drawHead(c, cr, 1);
    drawNut(c, cr, 0, 0, 0, 0);
    drawSpr(c, s.pawL, -R * 0.42, -cr.hvTop + 5);
    drawSpr(c, s.pawR, R * 0.42, -cr.hvTop + 5);
    c.restore();
    void A;
  }

  function drawRimCritter(c, cr) {
    const sq = cr.squash;
    c.save();
    c.translate(cr.x + cr.rollX, RIM_Y + cr.by);
    // 影
    c.fillStyle = 'rgba(70,45,20,0.22)';
    c.beginPath(); c.ellipse(6, 1.5, cr.R * 0.85, 4, 0, 0, Math.PI * 2); c.fill();
    c.translate(0, cr.hopY);
    c.rotate(cr.lean);
    c.scale(1 / Math.sqrt(sq), sq);
    // 寝返りは実の中心で回る
    c.translate(0, -cr.hvBot);
    drawCritterFull(c, cr, cr.rot);
    c.restore();
  }

  function drawBoxContents(c) {
    const W = BOX.innerW, H = BOX.innerH;
    c.save();
    c.translate(BOX.ix, BOX.iy);
    c.beginPath(); c.rect(0, -400, W, H + 400); c.clip();
    c.drawImage(interiorSpr, 0, 0, W, H);
    // 顔を出している子の頭（実の後ろ）
    for (const cr of critters) {
      if ((cr.state === 'peek' || cr.state === 'splash' || cr.state === 'dig') && cr.body && cr.headUp > 0.001) {
        const b = cr.body;
        c.save(); c.translate(b.x, b.y); c.rotate(b.tilt * 0.4);
        drawHead(c, cr, clamp(cr.headUp, 0, 1.2));
        c.restore();
      }
    }
    // 粒のすきまの奥（暗い）
    c.beginPath();
    c.moveTo(0, H);
    for (let b = 0; b < NB; b++) c.lineTo(Math.min(W, (b + 0.5) * BINW), surfFill[b] + 4);
    c.lineTo(W, H); c.closePath();
    const ms = meanSurface();
    c.fillStyle = heapPat; c.fill();
    // 大きな実
    for (const cr of critters) {
      if (!cr.body) continue;
      const b = cr.body;
      const dark = cr.state === 'buried' ? clamp((cr.depth || 0) / 170, 0, 0.62) : 0;
      drawNut(c, cr, b.x, b.y, b.tilt, dark);
    }
    // 箱の中を飛んでいる子
    for (const cr of critters) {
      if (cr.state === 'jump' && cr.layer === 'box') {
        const p = jumpPos(cr);
        c.save(); c.translate(p.x - BOX.ix, p.y - BOX.iy); c.scale(1 / Math.sqrt(cr.squash), cr.squash);
        drawCritterFull(c, cr, cr.rot); c.restore();
      }
      if (cr.state === 'fall' && cr.fallX != null) {
        c.save(); c.translate(cr.fallX - BOX.ix, cr.fallY - BOX.iy);
        drawCritterFull(c, cr, cr.rot); c.restore();
      }
    }
    // どんぐり
    const NA = art.NA, TWO = Math.PI * 2;
    for (let i = 0; i < sim.n; i++) {
      const sp = acornSpr[sim.kind[i]];
      let a = sim.ang[i] % TWO; if (a < 0) a += TWO;
      const f = Math.round(a / TWO * NA) % NA;
      const s = sp.size;
      c.drawImage(sp.frames[f], sim.x[i] - s / 2, sim.y[i] - s / 2, s, s);
    }
    // 前足（実をかかえる）
    for (const cr of critters) {
      if ((cr.state === 'peek' || cr.state === 'splash' || cr.state === 'dig') && cr.body && cr.headUp > 0.3) {
        const b = cr.body;
        const k = clamp((cr.headUp - 0.3) / 0.5, 0, 1);
        c.save(); c.translate(b.x, b.y); c.rotate(b.tilt * 0.4);
        c.globalAlpha = k;
        const py = -cr.hvTop + 5 + (1 - k) * 10;
        drawSpr(c, cr.spr.pawL, -cr.R * 0.42, py); drawSpr(c, cr.spr.pawR, cr.R * 0.42, py);
        c.globalAlpha = 1; c.restore();
      }
    }
    // 奥ほど少し暗く
    const g2 = c.createLinearGradient(0, ms + 20, 0, H);
    g2.addColorStop(0, 'rgba(40,22,8,0)'); g2.addColorStop(1, 'rgba(40,22,8,0.26)');
    c.fillStyle = g2; c.fillRect(0, ms, W, H - ms);
    c.restore();
    // ガラス
    c.drawImage(glassSpr, BOX.ix, BOX.iy, W, H);
  }

  function render() {
    const c = ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, mainC.width, mainC.height);
    stageTransform(c);
    // 机の上の影
    const lift = clamp(-box.y / 40, 0, 1);
    c.globalAlpha = 1 - lift * 0.3;
    c.drawImage(shadowSpr, BOX.x - 50 + 34 + box.x * 0.95, BOX.y + BOX.outerH - 42, 1100 * (1 - lift * 0.03), 90);
    c.globalAlpha = 1;
    // 箱
    c.save();
    c.translate(BOX.x + BOX.pivotX + box.x, BOX.y + BOX.pivotY + box.y);
    c.rotate(box.tilt);
    c.translate(-BOX.pivotX, -BOX.pivotY);
    drawBoxContents(c);
    c.drawImage(frameSpr, -4, -4, frameSpr.width / RS, frameSpr.height / RS);
    // 縁の動物
    const rimList = critters.filter((cr) => cr.state === 'rim').sort((a, b) => a.x - b.x);
    for (const cr of rimList) drawRimCritter(c, cr);
    for (const cr of critters) {
      if (cr.state === 'jump' && cr.layer === 'front') {
        const p = jumpPos(cr);
        c.save(); c.translate(p.x, p.y); c.scale(1 / Math.sqrt(cr.squash), cr.squash);
        drawCritterFull(c, cr, cr.rot); c.restore();
      }
    }
    c.restore();
    // エフェクト（舞台座標）
    for (const f of fx) drawFx(c, f);
    for (const cr of critters) if (cr.action && cr.action.type === 'sneeze' && !cr.action.done) drawFluff(c, cr.action.fluff.x, cr.action.fluff.y, 1, cr.action.t);
    if (hint.a > 0.01) drawHand(c);
  }

  function drawFx(c, f) {
    const k = f.life / f.max;
    if (f.life < 0) return;
    if (f.type === 'puff') {
      const st = frameToStage({ x: 0, y: 0 }); void st;
      c.fillStyle = `rgba(255,255,255,${0.55 * (1 - k)})`;
      c.beginPath(); c.arc(f.x, f.y, f.r, 0, Math.PI * 2); c.fill();
    } else if (f.type === 'fluff') {
      drawFluff(c, f.x, f.y, 1 - k * k, f.life);
    } else if (f.type === 'pop') {
      c.strokeStyle = `rgba(255,255,255,${0.8 * (1 - k)})`; c.lineWidth = 1.2;
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2, r0 = 5 + k * 10, r1 = r0 + 4;
        c.beginPath(); c.moveTo(f.x + 6 + Math.cos(a) * r0, f.y + Math.sin(a) * r0); c.lineTo(f.x + 6 + Math.cos(a) * r1, f.y + Math.sin(a) * r1); c.stroke();
      }
    } else if (f.type === 'sparkle') {
      const p = frameToStage({ x: f.x, y: f.y });
      const a = Math.sin(k * Math.PI);
      c.save(); c.translate(p.x, p.y - k * 20); c.rotate(k * 1.5);
      c.fillStyle = `rgba(255,246,200,${0.9 * a})`;
      const r = 9 * a + 2;
      c.beginPath();
      for (let i = 0; i < 8; i++) { const rr = i % 2 ? r * 0.28 : r; const an = i / 8 * Math.PI * 2; c.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); }
      c.closePath(); c.fill();
      c.restore();
    }
  }

  function drawFluff(c, x, y, a, t) {
    c.save(); c.translate(x, y); c.rotate(Math.sin(t * 2) * 0.3);
    c.globalAlpha = a;
    const g = c.createRadialGradient(0, -6, 0, 0, -6, 11);
    g.addColorStop(0, 'rgba(255,255,255,0.7)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(0, -6, 11, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 0.6;
    for (let i = 0; i < 14; i++) {
      const an = -Math.PI / 2 + (i / 13 - 0.5) * 2.6;
      c.beginPath(); c.moveTo(0, -1); c.lineTo(Math.cos(an) * 10, -1 + Math.sin(an) * 10); c.stroke();
    }
    c.strokeStyle = 'rgba(150,120,90,0.9)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(0, -1); c.lineTo(0, 5); c.stroke();
    c.fillStyle = 'rgba(120,90,60,0.9)'; c.beginPath(); c.ellipse(0, 6, 1.2, 2, 0, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  function drawHand(c) {
    const t = hint.t;
    const ph = Math.sin(t * Math.PI * 2 / 1.8);
    const x = 600 + ph * 130 + box.x, y = 380 + box.y;
    c.save(); c.translate(x, y); c.scale(1.35, 1.35); c.rotate(ph * 0.12);
    c.globalAlpha = hint.a * 0.92;
    // 動きのあと（うすい弧）
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-ph * 18 - 30, -48); c.quadraticCurveTo(-ph * 18, -54, -ph * 18 + 30, -48); c.stroke();
    c.fillStyle = 'rgba(60,36,14,0.22)';
    c.beginPath(); c.ellipse(6, 56, 30, 8, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fffdf8'; c.strokeStyle = 'rgba(120,90,60,0.85)'; c.lineWidth = 2.2; c.lineJoin = 'round';
    // 手のひらと人さし指
    c.beginPath();
    c.moveTo(-6, -30); c.quadraticCurveTo(-6, -44, 4, -44); c.quadraticCurveTo(14, -44, 14, -30);
    c.lineTo(14, -2); c.quadraticCurveTo(28, -8, 30, 4); c.quadraticCurveTo(34, 20, 28, 36);
    c.quadraticCurveTo(20, 52, 0, 52); c.quadraticCurveTo(-22, 52, -26, 34);
    c.quadraticCurveTo(-30, 18, -34, 8); c.quadraticCurveTo(-36, -2, -26, -2); c.quadraticCurveTo(-18, 0, -12, 12);
    c.lineTo(-6, 12); c.closePath();
    c.fill(); c.stroke();
    c.strokeStyle = 'rgba(160,130,100,0.5)'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(14, 6); c.lineTo(14, 18); c.moveTo(22, 8); c.lineTo(22, 20); c.stroke();
    c.restore();
  }

  // ---- ループ ----
  let lastT = 0, acc = 0;
  const perf = { step: 0, render: 0 };
  function frame(ts) {
    requestAnimationFrame(frame);
    if (!ready) return;
    let dt = (ts - lastT) / 1000; lastT = ts;
    if (!(dt > 0)) dt = 1 / 60;
    dt = Math.min(dt, 1 / 20) * TIME_SCALE;
    const c0 = performance.now();
    step(dt);
    const c1 = performance.now();
    render();
    const c2 = performance.now();
    perf.step = perf.step * 0.95 + (c1 - c0) * 0.05; perf.render = perf.render * 0.95 + (c2 - c1) * 0.05;
  }

  let soundAcc = 0, lastImpact = 0;
  function step(dt) {
    time += dt;
    // 物理（固定刻み）
    acc += dt;
    const SD = D03.SUB_DT;
    let n = 0;
    sim.impact = 0;
    while (acc >= SD && n < 10 * TIME_SCALE + 2) { physicsStep(SD); acc -= SD; n++; }
    if (acc > SD * 4) acc = 0;
    computeSurface();
    const ms = sim.meanSpeed();
    const Ep = clamp((ms - 30) / 110, 0, 1);
    const Et = Math.max(Eraw, Ep);
    E += (Et - E) * Math.min(1, dt * (Et > E ? 8 : 1.6));
    updateBodies(dt);
    for (const c of critters) updateCritter(c, dt);
    if (celebrate) updateCelebrate(dt);
    director();
    updateFx(dt);
    // 音：どんぐりの当たる音
    soundAcc += dt;
    lastImpact = sim.impact / Math.max(1, n);
    if (audio.ready()) audio.clatter(lastImpact, dt, clamp(box.x / 150, -0.5, 0.5));
    // 手のヒント
    const wantHint = (!everTouched && time > 3.5) || (everTouched && idleTime() > 32 && !busy && critters.some((c) => c.state === 'buried'));
    hint.a += ((wantHint ? 1 : 0) - hint.a) * Math.min(1, dt * (wantHint ? 1.5 : 6));
    if (hint.a > 0.01) hint.t += dt; else hint.t = 0;
  }

  // ---- 起動 ----
  async function boot() {
    resize();
    const vs = visibleStage();
    RS = clamp(dpr * scale, 1, 2.4);
    const tick = () => new Promise((r) => setTimeout(r, 0));
    tableSpr = art.makeTable(Math.ceil(vs.x1 - vs.x0) + 4, Math.ceil(vs.y1 - TABLE_Y) + 4);
    ready = false;
    drawBackgroundSafe();
    await tick();
    acornSpr = art.makeAcorns(RS);
    heapPat = ctx.createPattern(art.makeHeapTile(acornSpr, 260), 'repeat');
    await tick();
    for (const k in art.NUT_TYPES) {
      const R = Object.values(art.ANIMALS).find((a) => a.nut === k).nutR;
      nutSpr[k] = art.NUT_TYPES[k](R, RS);
      nutDark[k] = silhouette(nutSpr[k].canvas, '#2c1a0c');
    }
    await tick();
    for (const k of ORDER) { animalSpr[k] = art.makeAnimal(k, RS); await tick(); }
    frameSpr = art.makeFrame(BOX, RS);
    interiorSpr = art.makeInterior(BOX);
    glassSpr = makeGlass();
    shadowSpr = makeShadow();
    await tick();
    fillBox();
    ready = true;
    drawBackground(); drawLight();
    document.getElementById('veil').classList.add('off');
    lastT = performance.now();
  }
  function drawBackgroundSafe() { try { drawBackground(); } catch (e) { /* 机がまだ */ } }

  window.addEventListener('resize', () => { resize(); });
  mainC.addEventListener('pointerdown', onDown, { passive: false });
  window.addEventListener('pointermove', onMove, { passive: false });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  // iOS で音を確実に鳴らせるように
  for (const ev of ['touchend', 'click']) window.addEventListener(ev, () => audio.init(), { passive: true });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('visibilitychange', () => { lastT = performance.now(); });

  requestAnimationFrame(frame);
  boot();

  // テスト用の窓口
  window.__d03 = {
    perf, get time() { return time; }, get E() { return E; }, get impact() { return lastImpact; }, sim, box, critters, slots,
    get busy() { return busy ? (busy.key || busy) : null; },
    states: () => critters.map((c) => c.key + ':' + c.state + (c.action ? '/' + c.action.type : '')).join(' '),
    force(type) {
      const rimC = critters.filter((c) => c.state === 'rim' && !c.action);
      if (busy || !rimC.length) return false;
      const c = rimC[(rand() * rimC.length) | 0];
      if (type === 'sneeze') startSneeze(c); else if (type === 'doze') startDoze(c, false);
      else if (type === 'fall') startDoze(c, true); else if (type === 'dive') startDive(c);
      return c.key;
    },
    surface: () => meanSurface(),
  };
})();
