/* q01 ほんたい：ぎりぎりまで そそぐ */
(function () {
  'use strict';
  const Q = window.Q;
  const L = Q.L;
  const A = Q.audio;
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, ox: 0, oy: 0, dpr: 1, rs: 1 };

  const S = (Q.S = {
    t: 0,
    dayP: 0.08,
    day: null,
    lampOn: 0,
    glass: null,
    glassIdx: 0,
    shelf: [],
    bottle: null,
    bottleIdx: 0,
    lastInput: 0,
    everPoured: false,
    glassCount: 0,
    catsSpawned: 0,
    spills: 0,
    pourRate: 0,
    stream: { w: 0, x0: 0, y0: 0, dx: 0, dy: 0, x1: 0, y1: 0, col: [255, 255, 255] },
    hint: { on: false, t: 0, force: 0 },
    timers: [],
    splashT: 0,
    hopT: 4,
  });
  const DAY_LEN = 210;

  function later(sec, fn) {
    S.timers.push({ t: sec, fn });
  }

  // ---------- サイズ ----------
  function resize() {
    const cw = window.innerWidth, ch = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ar = cw / ch;
    const sc = ar > 1.2 && ar < 1.65 ? Math.max(cw / Q.W, ch / Q.H) : Math.min(cw / Q.W, ch / Q.H);
    view.scale = sc;
    view.dpr = dpr;
    view.ox = (cw - Q.W * sc) / 2;
    view.oy = (ch - Q.H * sc) / 2;
    view.rs = Math.min(sc * dpr, 2.2);
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    canvas.style.width = cw + 'px';
    canvas.style.height = ch + 'px';
    Q.scene.build(view.rs);
    for (const r of S.shelf) r.cache = null;
  }
  function toLogical(e) {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left - view.ox) / view.scale, (e.clientY - r.top - view.oy) / view.scale];
  }

  // ---------- コップ ----------
  function newGlass() {
    const g = Q.makeGlass(S.glassIdx++);
    g.state = 'arrive';
    g.x = -180;
    g.t = 0;
    return g;
  }

  function pourInto(g, amt, col) {
    if (g.level < 0.01) g.color = col.slice();
    else g.color = Q.mix(g.color, col, amt / (g.level + amt));
    g.level += amt;
    if (g.level > 1 + Q.DOME) burst(g);
    g.dome = Q.clamp((g.level - 1) / Q.DOME, 0, 1);
  }

  function burst(g, amt) {
    const keep = amt ? g.level - amt : 1 + Q.DOME * 0.58;
    const ex = g.level - keep;
    if (ex <= 0) return;
    g.level = keep;
    g.dome = Q.clamp((g.level - 1) / Q.DOME, 0, 1);
    g.spill += ex;
    g.wob.hv -= 5;
    g.wob.sv += Q.rand(-3, 3);
    const n = Q.randi(2, 3);
    for (let i = 0; i < n; i++) Q.addDrip(g);
    const rimY = g.baseY + g.geom.y1;
    const R = g.geom.rimHW;
    for (let i = 0; i < 10; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      Q.fx.drop(g.x + side * R * Q.rand(0.6, 1.05), rimY - 6, side * Q.rand(40, 200), Q.rand(-260, -80), g.color, 'table', g.baseY + Q.rand(4, 60), 0.002);
    }
    const col = g.color.slice();
    const x = g.x;
    later(0.7, () => Q.puddles.add(x + Q.rand(-15, 15), L.glassBaseY + 6, 'table', ex * 1.6, col, { lobe: true }));
    A.splash(0.7 + Math.min(1, ex * 6));
    S.spills++;
    if (S.catsSpawned === 0 && !S.catQueued) {
      S.catQueued = true;
      later(2.0, () => {
        if (S.catsSpawned === 0) spawnCat();
      });
    }
  }

  function finishGlass(g) {
    g.state = 'celebrate';
    g.t = 0;
    let res;
    if (g.spill > 0.004) res = 'spill';
    else if (g.dome >= 0.7) res = 'rainbow';
    else if (g.dome >= 0.36) res = 'sparkle';
    else res = 'good';
    g.result = res;
    const topY = g.baseY + Q.glassSurfaceY(g);
    const lvl = res === 'rainbow' ? 2 : res === 'sparkle' ? 1 : 0;
    A.chime(lvl);
    g.glow = [0.45, 0.95, 1.3][lvl];
    Q.fx.burst(g.x, topY, [10, 26, 42][lvl], [0.8, 1.1, 1.35][lvl]);
    const R = g.geom.rimHW;
    const ng = [2, 4, 6][lvl];
    for (let i = 0; i < ng; i++) Q.fx.glint(g.x + Q.rand(-R * 0.7, R * 0.7), topY + Q.rand(-6, 16), Q.rand(18, 30) * (1 + lvl * 0.25), 0.7, i * 0.22);
    if (lvl === 2) Q.fx.rainbow(g.x, topY);
    if (lvl === 2) A.playSfx1();
    Q.cats.celebrate(g.x);
  }

  function startFly(g) {
    if (S.shelf.length >= L.slots.length) {
      const old = S.shelf.shift();
      Q.fx.burst(old.x, old.y - 40, 6, 0.5);
      A.pop();
      S.shelf.forEach((r, i) => (r.slot = i));
    }
    const slot = L.slots[S.shelf.length];
    g.state = 'fly';
    g.t = 0;
    g.fly = { x0: g.x, y0: g.baseY, x1: slot.x, y1: slot.y, s1: slot.s, idx: S.shelf.length };
    g.ripple = 0;
    A.whoosh();
  }

  function landGlass(g) {
    const f = g.fly;
    const rec = { glass: g, slot: f.idx, x: f.x1, y: f.y1, tw: Q.rand(1, 3), tapT: 0, cache: null };
    g.scale = f.s1;
    g.rot = 0;
    g.glow = 0;
    g.wob.h = g.wob.hv = g.wob.s = g.wob.sv = 0;
    S.shelf.push(rec);
    A.ting(A.penta[(S.glassCount % 6) + 3], 0.1);
    Q.fx.burst(f.x1, f.y1 - 50, 6, 0.45);
    S.glassCount++;
    S.glass = newGlass();
    milestones();
  }

  function milestones() {
    const n = S.glassCount;
    if (n === 3 && S.catsSpawned < 2) later(1.5, () => S.catsSpawned < 2 && spawnCat());
    if (n === 6 && S.catsSpawned < 3) later(1.5, () => S.catsSpawned < 3 && spawnCat());
    if (n % 5 === 0) shelfWave();
  }
  function shelfWave() {
    S.shelf.forEach((r, i) => {
      later(0.4 + i * 0.09, () => {
        const top = r.y + r.glass.geom.y1 * r.glass.scale;
        Q.fx.glint(r.x, top - 4, 22, 0.6);
        r.tapT = 0.6;
        r.cache = null;
        A.ting(A.penta[i % A.penta.length], 0.06);
      });
    });
  }
  function spawnCat() {
    if (S.catsSpawned >= 3) return;
    Q.cats.spawn(S.catsSpawned++);
  }

  function updateGlass(dt) {
    const g = S.glass;
    if (!g) return;
    g.t += dt;
    const w = g.wob;
    w.hv += (-110 * w.h - 4.5 * w.hv) * dt;
    w.h = Q.clamp(w.h + w.hv * dt, -0.6, 0.6);
    w.sv += (-80 * w.s - 3.2 * w.sv) * dt;
    w.s = Q.clamp(w.s + w.sv * dt, -1.2, 1.2);
    g.ripple = Q.damp(g.ripple, S.pourRate > 0 ? 0.5 + S.pourRate * 2 : 0, 5, dt);
    g.glow = Q.damp(g.glow, 0, 1.2, dt);
    if (g.tapT > 0) g.tapT = Math.max(0, g.tapT - dt * 1.6);
    updateDrips(g, dt, S.pourRate > 0 && g.level > 1 + Q.DOME * 0.5);
    if (S.pourRate > 0 && g.level >= 1) {
      // ぷるぷる
      w.hv += Math.sin(S.t * 31) * dt * 6 * g.dome;
    }
    if (g.state === 'arrive') {
      const u = Math.min(1, g.t / 0.9);
      g.x = Q.lerp(-180, L.glassX, Q.easeOutBack(u));
      if (u >= 1) {
        g.state = 'ready';
        g.x = L.glassX;
        A.clink();
      }
    } else if (g.state === 'ready') {
      if (S.pourRate > 0) g.settle = 0;
      else if (g.level >= 1) {
        g.settle += dt;
        if (g.settle > 1.0) finishGlass(g);
      }
    } else if (g.state === 'celebrate') {
      if (g.t > 2.0) startFly(g);
    } else if (g.state === 'fly') {
      const f = g.fly;
      const u = Math.min(1, g.t / 1.2);
      const e = Q.easeInOut(u);
      g.x = Q.lerp(f.x0, f.x1, e);
      g.baseY = Q.lerp(f.y0, f.y1, e) - Math.sin(u * Math.PI) * 170;
      g.scale = Q.lerp(1, f.s1, e);
      g.rot = Math.sin(u * Math.PI) * 0.22;
      if (u >= 1) landGlass(g);
    }
  }
  function updateDrips(g, dt, feeding) {
    for (const d of g.drips) {
      if (d.len < 1) d.len = Math.min(1, d.len + dt * d.speed);
      if (feeding) d.wet = 1;
      else d.wet = Math.max(0, d.wet - dt * 0.05);
    }
  }

  // ---------- びん ----------
  function updateBottle(dt) {
    const b = S.bottle;
    b.t += dt;
    const g = S.glass;
    const canPour = !!g && g.state === 'ready';
    const rimY = g ? L.glassBaseY + g.geom.y1 : 450;
    const pose = Q.pourPose(L.glassX, rimY);
    const homeY = L.bottleHomeBaseY - Q.BOTTLE_HALF;
    let targetA = 0;
    const px = b.x;
    if (b.state === 'held') {
      const fx = Q.clamp(b.fx, 90, 1320);
      const fy = Q.clamp(b.fy, 170, homeY + 10);
      let zone = 0;
      if (canPour) {
        const x0 = L.glassX - 170, x1 = L.glassX + 390, y0 = 40, y1 = rimY + 250;
        const ddx = Math.max(x0 - fx, 0, fx - x1), ddy = Math.max(y0 - fy, 0, fy - y1);
        zone = Q.clamp(1 - Math.hypot(ddx, ddy) / 110, 0, 1);
      }
      b.pourAmt = Q.damp(b.pourAmt, zone, 5, dt);
      const k = Q.smoothstep(0, 1, b.pourAmt) * 0.96;
      b.x = Q.damp(b.x, Q.lerp(fx, pose[0], k), 16, dt);
      b.y = Q.damp(b.y, Q.lerp(fy, pose[1], k), 16, dt);
      const vx = (b.x - px) / Math.max(dt, 1e-3);
      targetA = Q.POUR_ANGLE * Q.smoothstep(0.08, 0.92, b.pourAmt) + Q.clamp(-vx * 0.0005, -0.3, 0.3) * (1 - b.pourAmt);
    } else if (b.state === 'return') {
      b.pourAmt = Q.damp(b.pourAmt, 0, 6, dt);
      b.x = Q.damp(b.x, L.bottleHomeX, 6.5, dt);
      b.y = Q.damp(b.y, homeY, 6.5, dt);
      if (Math.hypot(b.x - L.bottleHomeX, b.y - homeY) < 3 && Math.abs(b.angle) < 0.08) {
        b.x = L.bottleHomeX;
        b.y = homeY;
        b.state = 'home';
        b.squash = 1;
        A.clink();
        if (b.vol < 0.03) later(0.4, startBottleSwap);
      }
    } else if (b.state === 'home') {
      b.pourAmt = 0;
      // 「さわってね」のぴょん
      if (!S.everPoured || (g && g.state === 'ready' && S.t - S.lastInput > 12)) {
        S.hopT -= dt;
        if (S.hopT <= 0) {
          S.hopT = S.everPoured ? 6 : 3.2;
          b.hv = -330;
          b.squash = 0.6;
        }
      }
    } else if (b.state === 'leave') {
      b.x += (200 + b.t * 1500) * dt;
      targetA = 0.2;
      if (b.x > Q.W + 200) {
        const nb = Q.makeBottle(++S.bottleIdx);
        nb.state = 'enter';
        nb.x = Q.W + 220;
        nb.t = 0;
        S.bottle = nb;
        return;
      }
    } else if (b.state === 'enter') {
      const u = Math.min(1, b.t / 1.0);
      b.x = Q.lerp(Q.W + 220, L.bottleHomeX, Q.easeOutBack(u));
      targetA = -0.15 * Math.sin(u * Math.PI);
      if (u >= 1) {
        b.state = 'home';
        b.squash = 1;
        A.clink();
      }
    }
    // ぴょん
    if (b.hv !== 0 || b.hop !== 0) {
      b.hv += 1900 * dt;
      b.hop += b.hv * dt;
      if (b.hop >= 0) {
        b.hop = 0;
        if (b.hv > 200) {
          b.squash = 0.8;
          A.tone(900, 0.06, { vol: 0.03 });
        }
        b.hv = 0;
      }
    }
    // かたむき（ばね）
    const prevAv = b.av;
    b.av += ((targetA - b.angle) * 85 - b.av * 13) * dt;
    b.angle += b.av * dt;
    b.sv += (-b.slosh * 70 - b.sv * 3.5) * dt - (b.av - prevAv) * 0.5;
    b.slosh = Q.clamp(b.slosh + b.sv * dt, -1, 1);
    b.squash = Q.damp(b.squash, 0, 9, dt);

    // そそぐ
    let rate = 0;
    const tiltF = Q.smoothstep(-1.2, -1.75, b.angle);
    if (canPour && b.state === 'held' && tiltF > 0 && b.vol > 0) {
      const lv = g.level;
      const base = lv < 0.7 ? 0.24 : lv < 1 ? Q.lerp(0.24, 0.06, (lv - 0.7) / 0.3) : 0.046;
      rate = base * tiltF * Math.min(1, b.vol / 0.08 + 0.2);
      rate = Math.min(rate, b.vol / dt);
    }
    S.pourRate = rate;
    if (b.state === 'held' && b.vol <= 0.001 && tiltF > 0.5) {
      b.emptyT = (b.emptyT || 0) + dt;
      if (b.emptyT > 1.2) {
        b.held = false;
        b.pid = null;
        b.state = 'return';
        b.emptyT = 0;
      }
    } else b.emptyT = 0;
    const st = S.stream;
    if (rate > 0) {
      b.vol = Math.max(0, b.vol - rate * dt);
      pourInto(g, rate * dt, b.flavor.color);
      if (!S.everPoured) S.everPoured = true;
      const lip = Q.bottleLip(b);
      const c = Math.cos(b.angle), s = Math.sin(b.angle);
      const R = g.geom.rimHW;
      st.x0 = lip[0];
      st.y0 = lip[1];
      st.dx = s;
      st.dy = -c;
      st.x1 = Q.clamp(lip[0] - 10, g.x - R + 18, g.x + R - 18);
      st.y1 = g.baseY + Q.glassSurfaceY(g) + (g.level < 1 ? 4 : 2);
      st.col = b.flavor.color;
      st.w = Q.damp(st.w, 5 + 13 * Math.min(1, rate / 0.2), 12, dt);
      S.splashT -= dt;
      if (S.splashT <= 0) {
        S.splashT = 0.06;
        Q.fx.drop(st.x1 + Q.rand(-8, 8), st.y1 - 2, Q.rand(-40, 40), Q.rand(-200, -80), b.flavor.color, 'glass', st.y1 + 2, 0);
        g.wob.hv += rate * 1.2;
      }
    } else {
      if (st.w > 3) {
        // ながれが切れたとき、のこりのしずく
        for (let i = 0; i < 3; i++) Q.fx.drop(st.x0 + Q.rand(-6, 6), st.y0 + i * 10, Q.rand(-30, 30), Q.rand(0, 60), st.col, g && g.state !== 'fly' ? 'glass' : 'table', st.y1, 0.001);
      }
      st.w = 0;
    }
    A.setPour(rate / 0.24, g ? g.level : 0, g ? g.dome : 0);
  }

  // ねこがコップをちょんとさわる
  function catPoke(c) {
    const g = S.glass;
    if (!g || g.state !== 'ready') return;
    g.tapT = 0.9;
    g.wob.sv -= 5;
    g.wob.hv += 3;
    A.clink();
    A.boing();
    Q.fx.glint(g.x + 60, L.glassBaseY - 40, 14, 0.5);
    if (g.level > 0.82) burst(g, Math.min(0.07, g.level - 0.76));
  }
  Q.game = { poke: catPoke };

  function startBottleSwap() {
    const b = S.bottle;
    if (b.state !== 'home') return;
    b.state = 'leave';
    b.t = 0;
    Q.scene.cowPeek();
  }

  // ---------- ガイド ----------
  function updateHint(dt) {
    const h = S.hint;
    const idle = S.t - S.lastInput;
    const g = S.glass;
    const b = S.bottle;
    const ready = g && g.state === 'ready' && b.state === 'home' && !b.held;
    const want = ready && (h.force > 0 || (!S.everPoured && idle > 3.5) || (g.level < 1 && idle > 20 && (idle - 20) % 45 < 7.5));
    if (h.force > 0) h.force -= dt;
    if (want && !h.on) {
      h.on = true;
      h.t = 0;
    }
    if (!want) h.on = false;
    if (h.on) h.t += dt;
  }
  function drawHint(ctx) {
    const h = S.hint;
    if (!h.on) return;
    const b = S.bottle, g = S.glass;
    const T = h.t % 3.8;
    const rimY = L.glassBaseY + g.geom.y1;
    const pose = Q.pourPose(L.glassX, rimY);
    const home = [L.bottleHomeX, L.bottleHomeBaseY - Q.BOTTLE_HALF];
    let u = 0, a = 1, press = 1;
    if (T < 0.4) a = T / 0.4;
    else if (T < 0.7) press = 1 - (T - 0.4) / 0.3 * 0.12;
    else if (T < 2.3) {
      u = Q.easeInOut((T - 0.7) / 1.6);
      press = 0.88;
    } else if (T < 3.3) {
      u = 1;
      press = 0.88;
    } else {
      u = 1;
      a = 1 - (T - 3.3) / 0.5;
    }
    const x = Q.lerp(home[0], pose[0], u);
    const y = Q.lerp(home[1], pose[1], u) - Math.sin(u * Math.PI) * 90;
    const ang = Q.POUR_ANGLE * Q.smoothstep(0.55, 1, u);
    if (u > 0.12) {
      ctx.save();
      ctx.globalAlpha = 0.38 * a * Q.smoothstep(0.12, 0.35, u);
      const ghost = { x, y, angle: ang, hop: 0, squash: 0, slosh: 0, vol: b.vol, flavor: b.flavor };
      Q.drawBottle(ctx, ghost, S.t);
      if (T > 2.3 && T < 3.4) {
        const lip = Q.bottleLip(ghost);
        Q.drawStream(ctx, { x0: lip[0], y0: lip[1], dx: Math.sin(ang), dy: -Math.cos(ang), x1: L.glassX - 8, y1: L.glassBaseY + Q.glassSurfaceY(g), w: 9 }, b.flavor.color, S.t);
      }
      ctx.restore();
    }
    // 点線のみちしるべ
    ctx.fillStyle = 'rgba(255,255,255,' + (0.7 * a).toFixed(3) + ')';
    for (let i = 0; i <= 12; i++) {
      const k = i / 12;
      if (k > u + 0.02 && u > 0) break;
      const px = Q.lerp(home[0], pose[0], k), py = Q.lerp(home[1], pose[1], k) - Math.sin(k * Math.PI) * 90;
      ctx.beginPath();
      ctx.arc(px, py + 40, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    Q.fx.drawHand(ctx, x + 10, y + 50, 1.3 * press, a * 0.95);
  }

  // ---------- 入力 ----------
  const ptrs = new Map();
  function onDown(e) {
    e.preventDefault();
    A.unlock();
    const [x, y] = toLogical(e);
    S.lastInput = S.t;
    S.hint.on = false;
    S.hint.t = 0;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (err) {}
    const b = S.bottle;
    if (!b.held && (b.state === 'home' || b.state === 'return') && Q.bottleHit(b, x, y)) {
      b.held = true;
      b.state = 'held';
      b.pid = e.pointerId;
      b.gx = x - b.x;
      b.gy = y - b.y;
      b.fx = b.x;
      b.fy = b.y;
      b.hv = 0;
      b.hop = 0;
      ptrs.set(e.pointerId, { bottle: true, x0: x, y0: y, t0: S.t });
      A.tone(500, 0.08, { to: 700, vol: 0.04, type: 'triangle' });
      return;
    }
    ptrs.set(e.pointerId, { bottle: false, x0: x, y0: y, t0: S.t });
    const cat = Q.cats.hit(x, y);
    if (cat) return Q.cats.tap(cat);
    const g = S.glass;
    if (g && (g.state === 'ready' || g.state === 'celebrate') && Q.glassHit(g, x, y, 10)) {
      g.tapT = 1;
      g.wob.hv += 5;
      g.wob.sv += (x < g.x ? 1 : -1) * 4;
      A.boing();
      if (g.level > 0.05) Q.fx.glint(x, y, 16, 0.5);
      if (g.dome > 0.82 && g.state === 'ready') burst(g);
      return;
    }
    for (let i = S.shelf.length - 1; i >= 0; i--) {
      const r = S.shelf[i];
      if (Math.abs(x - r.x) < 38 && y < r.y + 12 && y > r.y - 100) {
        r.tapT = 1;
        r.cache = null;
        A.ting(A.penta[r.slot % A.penta.length], 0.12);
        Q.fx.glint(r.x, r.y + r.glass.geom.y1 * r.glass.scale - 6, 22, 0.6);
        return;
      }
    }
    const p = Q.puddles.hit(x, y);
    if (p) {
      p.ripple = 1;
      p.rippleX = x;
      p.rippleY = y;
      A.plip(0.08);
      for (let i = 0; i < 6; i++) Q.fx.drop(x, y - 4, Q.rand(-90, 90), Q.rand(-260, -120), p.color, p.surface, y + Q.rand(-8, 8), 0.001);
      return;
    }
    const w = L.win;
    if (x > w.x && x < w.x + w.w && y > w.y && y < w.y + w.h) {
      if (!(S.cowCool > 0) && Math.random() < 0.6 && Q.scene.cowPeek()) S.cowCool = 6;
      else Q.scene.spawnBird(true);
      return;
    }
    Q.fx.ring(x, y);
    Q.fx.star(x, y, Q.rand(-40, 40), -80, 10, 0.6);
    A.tone(Q.pick(A.penta), 0.25, { vol: 0.04 });
  }
  function onMove(e) {
    const st = ptrs.get(e.pointerId);
    if (!st) return;
    e.preventDefault();
    const [x, y] = toLogical(e);
    S.lastInput = S.t;
    const b = S.bottle;
    if (st.bottle && b.held && b.pid === e.pointerId) {
      b.fx = x - b.gx;
      b.fy = y - b.gy;
      st.moved = Math.max(st.moved || 0, Math.hypot(x - st.x0, y - st.y0));
    }
  }
  function onUp(e) {
    A.unlock();
    const st = ptrs.get(e.pointerId);
    ptrs.delete(e.pointerId);
    if (!st) return;
    const b = S.bottle;
    if (st.bottle && b.held && b.pid === e.pointerId) {
      b.held = false;
      b.pid = null;
      b.state = 'return';
      if ((st.moved || 0) < 25 && S.t - st.t0 < 0.4) {
        // タップだけのとき：ぴょんと はねて、おてほん
        b.hv = -360;
        S.hint.force = 4;
      }
    }
  }
  canvas.addEventListener('pointerdown', onDown, { passive: false });
  canvas.addEventListener('pointermove', onMove, { passive: false });
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('lostpointercapture', onUp);
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  canvas.addEventListener('touchend', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) A.setPour(0, 0, 0);
  });

  // ---------- 更新 ----------
  function update(dt) {
    S.t += dt;
    S.dayP = (S.dayP + dt / DAY_LEN) % 1;
    S.day = Q.scene.dayInfo(S.dayP);
    S.lampOn = Q.smoothstep(0.75, 0.4, S.day.light);
    A.updateDayNight(S.lampOn);
    if (S.cowCool > 0) S.cowCool -= dt;
    for (const tm of S.timers) {
      tm.t -= dt;
      if (tm.t <= 0) {
        tm.done = true;
        tm.fn();
      }
    }
    S.timers = S.timers.filter((tm) => !tm.done);
    // ねこが来る（60秒以内の大きな変化）
    if (S.catsSpawned < 1 && S.t > 16) spawnCat();
    if (S.catsSpawned < 2 && S.t > 120) spawnCat();
    if (S.catsSpawned < 3 && S.t > 240) spawnCat();

    updateBottle(dt);
    updateGlass(dt);
    for (const r of S.shelf) {
      if (r.tapT > 0) {
        r.tapT = Math.max(0, r.tapT - dt * 1.4);
        if (r.tapT === 0) r.cache = null;
      }
      const g = r.glass;
      let wet = false;
      for (const d of g.drips) {
        if (d.wet > 0) {
          d.wet = Math.max(0, d.wet - dt * 0.05);
          wet = true;
          if (d.wet === 0) r.cache = null;
        }
      }
      r.wet = wet;
      r.tw -= dt;
      if (r.tw <= 0) {
        const res = g.result;
        r.tw = res === 'rainbow' ? Q.rand(1.5, 3) : res === 'sparkle' ? Q.rand(2.5, 5) : Q.rand(7, 14);
        const top = r.y + Q.glassSurfaceY(g) * g.scale;
        Q.fx.glint(r.x + Q.rand(-12, 12), top + Q.rand(-2, 8), res === 'rainbow' ? 20 : 14, 0.7);
      }
    }
    Q.puddles.update(dt, S);
    Q.cats.update(dt, S);
    Q.fx.update(dt);
    Q.scene.updateOutside(dt, S);
    updateHint(dt);
  }

  // ---------- 描画 ----------
  function drawShelfGlass(ctx, r, T) {
    const g = r.glass;
    const s = g.scale;
    // たなのかげ
    ctx.fillStyle = 'rgba(120,80,40,0.16)';
    ctx.beginPath();
    Q.ell(ctx, r.x + 3, r.y - 2, (g.geom.sh.foot || g.geom.hw(0) + 10) * s + 4, 4);
    ctx.fill();
    const live = r.tapT > 0 || r.wet;
    if (!live && r.cache) {
      ctx.drawImage(r.cache, r.x - 150 * s, r.y - 345 * s, 300 * s, 380 * s);
      return;
    }
    g.x = r.x;
    g.baseY = r.y;
    g.rot = r.tapT > 0 ? Math.sin(r.tapT * 18) * 0.12 * r.tapT : 0;
    Q.drawGlass(ctx, g, T, { noShadow: true });
    g.rot = 0;
    if (!live) {
      const rs = view.rs;
      const c = Q.makeCanvas(300 * s * rs, 380 * s * rs);
      const cx = c.getContext('2d');
      cx.setTransform(rs, 0, 0, rs, 0, 0);
      g.x = 150 * s;
      g.baseY = 345 * s;
      Q.drawGlass(cx, g, 0, { noShadow: true });
      g.x = r.x;
      g.baseY = r.y;
      r.cache = c;
    }
  }

  function render() {
    const T = S.t;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#e8cfa6';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const k = view.scale * view.dpr;
    ctx.setTransform(k, 0, 0, k, view.ox * view.dpr, view.oy * view.dpr);
    const day = S.day || Q.scene.dayInfo(S.dayP);

    Q.scene.drawOutside(ctx, S, day);
    ctx.drawImage(Q.scene.wall, 0, 0, Q.W, Q.H);
    for (const r of S.shelf) drawShelfGlass(ctx, r, T);
    Q.scene.drawLamp(ctx, S.lampOn, S);
    ctx.drawImage(Q.scene.room, 0, 0, Q.W, Q.H);
    ctx.drawImage(Q.puddles.stain, 0, 0, Q.W, Q.H);
    Q.puddles.draw(ctx, 'table', T);

    const b = S.bottle;
    const g = S.glass;
    if (b.state !== 'home') Q.drawBottleShadow(ctx, b);
    // テーブルの上：奥から順に
    const items = [];
    if (g && g.state !== 'fly') items.push({ y: g.baseY, f: () => Q.drawGlass(ctx, g, T) });
    if (b.state === 'home') items.push({ y: L.bottleHomeBaseY, f: () => { Q.drawBottleShadow(ctx, b); Q.drawBottle(ctx, b, T); } });
    for (const c of Q.cats.list) if (c.surface === 'table' && !c.jump) items.push({ y: c.y, f: () => Q.cats.drawCat(ctx, c, T) });
    items.sort((a, z) => a.y - z.y);
    for (const it of items) it.f();

    Q.puddles.drawApron(ctx);
    Q.puddles.draw(ctx, 'floor', T);
    const floorCats = Q.cats.list.filter((c) => c.surface === 'floor' && !c.jump).sort((a, z) => a.y - z.y);
    Q.cats.drawList(ctx, floorCats, T);
    for (const c of Q.cats.list) if (c.jump) Q.cats.drawCat(ctx, c, T);
    if (g && g.state === 'fly') Q.drawGlass(ctx, g, T, { noShadow: true });

    // ながれと、もっているびん
    if (S.stream.w > 0.5 && S.pourRate > 0) Q.drawStream(ctx, S.stream, S.stream.col, T);
    if (b.state !== 'home') Q.drawBottle(ctx, b, T);
    Q.fx.draw(ctx, 'pre', T);

    Q.scene.drawNight(ctx, day, S.lampOn);
    Q.fx.draw(ctx, 'post', T);
    drawHint(ctx);
  }

  // ---------- ループ ----------
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (!api.paused) update(dt);
    render();
    requestAnimationFrame(loop);
  }

  function init() {
    Q.puddles.init();
    S.glass = newGlass();
    S.bottle = Q.makeBottle(0);
    resize();
    S.day = Q.scene.dayInfo(S.dayP);
    requestAnimationFrame(loop);
  }

  // 検証用（画面には出ない）
  const api = (window.__q01 = {
    paused: false,
    S,
    Q,
    advance(sec, step) {
      step = step || 1 / 60;
      for (let t = 0; t < sec; t += step) update(step);
      render();
    },
    render,
    view,
  });
  init();
})();
