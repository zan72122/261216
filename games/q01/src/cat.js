/* q01 こねこ */
(function () {
  'use strict';
  const Q = window.Q;
  const L = Q.L;
  const C = (Q.cats = { list: [] });

  const KINDS = [
    { body: [247, 172, 96], light: [255, 238, 210], dark: [214, 122, 60], pattern: 'tabby', size: 0.92, pitch: 1.0 },
    { body: [168, 174, 192], light: [252, 252, 255], dark: [120, 126, 146], pattern: 'socks', size: 0.86, pitch: 1.12 },
    { body: [253, 250, 244], light: [255, 255, 255], dark: [80, 72, 72], patch: [240, 160, 80], pattern: 'calico', size: 0.76, pitch: 1.3 },
  ];

  const POSES = {
    stand: { bx: 0, by: -36, brx: 44, bry: 24, bt: 0, hx: 44, hy: -68, hr: 31, ht: 0, sit: 0, tuck: 0, tail: 0.8, eyes: 1, tongue: 0, paw: 0 },
    sit: { bx: -10, by: -42, brx: 31, bry: 31, bt: -0.55, hx: 14, hy: -94, hr: 31, ht: 0, sit: 1, tuck: 0, tail: 0.25, eyes: 1, tongue: 0, paw: 0 },
    drink: { bx: -2, by: -34, brx: 44, bry: 23, bt: 0.24, hx: 48, hy: -34, hr: 29, ht: 0.35, sit: 0, tuck: 0, tail: 0.9, eyes: 0.4, tongue: 1, paw: 0 },
    sleep: { bx: 0, by: -22, brx: 46, bry: 22, bt: 0, hx: 34, hy: -30, hr: 28, ht: 0.22, sit: 0, tuck: 1, tail: 0, eyes: 0, tongue: 0, paw: 0 },
    jump: { bx: 0, by: -42, brx: 52, bry: 20, bt: -0.3, hx: 52, hy: -76, hr: 30, ht: -0.1, sit: 0, tuck: 0.55, tail: 1, eyes: 1, tongue: 0, paw: 0 },
    poke: { bx: -10, by: -42, brx: 31, bry: 31, bt: -0.55, hx: 18, hy: -92, hr: 31, ht: -0.12, sit: 1, tuck: 0, tail: 0.9, eyes: 1, tongue: 0, paw: 1 },
    groom: { bx: -10, by: -42, brx: 31, bry: 31, bt: -0.55, hx: 16, hy: -92, hr: 31, ht: 0.25, sit: 1, tuck: 0, tail: 0.25, eyes: 0, tongue: 1, paw: 1 },
  };
  const KEYS = Object.keys(POSES.stand);

  C.spawn = function (idx) {
    const k = KINDS[idx % KINDS.length];
    const c = {
      idx, k, size: k.size,
      x: 1500, y: Q.rand(L.catFloorY[0] + 6, L.catFloorY[1] - 6), surface: 'floor', face: -1,
      z: 0, pose: Object.assign({}, POSES.stand), poseName: 'stand',
      state: 'walk', steps: [], then: null, timer: 0, walkPh: 0, moving: 0,
      tailPh: Math.random() * 6, blink: 0, blinkT: Q.rand(2, 5), hop: 0, hopT: 0,
      pawWet: 0, pawColor: [255, 255, 255], printAcc: 0, printAlt: 0, puddle: null, lapT: 0, zT: 0,
      jump: null, squash: 0, brain: 0,
    };
    c.steps.push({ type: 'walk', x: Q.rand(1120, 1240), y: c.y });
    c.then = () => setState(c, 'sit', Q.rand(2, 4));
    C.list.push(c);
    setTimeout(() => Q.audio.meow(k.pitch), 400);
    return c;
  };

  function setState(c, st, dur) {
    c.state = st;
    c.timer = dur || 0;
    c.poseName = st === 'sit' || st === 'watch' || st === 'lick' ? 'sit' : st === 'drink' ? 'drink' : st === 'sleep' ? 'sleep' : st === 'groom' ? 'groom' : st === 'poke' ? 'poke' : 'stand';
  }

  function surfY(surface) {
    return surface === 'table' ? L.catTableY : L.catFloorY;
  }
  function inGlassZone(x) {
    return x > L.glassX - 130 && x < L.glassX + 130;
  }

  // 移動の予定を立てる
  function goTo(c, surface, x, y, then) {
    c.steps = [];
    if (c.surface !== surface) {
      let jx = Q.clamp(Q.lerp(c.x, x, 0.5), 200, 1200);
      if (Math.abs(jx - 121) < 70) jx = 230;
      if (Math.abs(jx - (Q.W - 121)) < 70) jx = Q.W - 230;
      const yr = surfY(c.surface);
      const ty = surfY(surface);
      c.steps.push({ type: 'walk', x: jx, y: Q.clamp(c.y, yr[0], yr[1]) });
      c.steps.push({ type: 'jump', x: jx + (x > jx ? 30 : -30), y: Q.rand(ty[0] + 4, ty[1] - 4), surface });
    }
    c.steps.push({ type: 'walk', x, y });
    c.then = then;
    c.state = 'walk';
    c.poseName = 'stand';
  }

  function findPuddle(c) {
    let best = null, bd = 1e9;
    for (const p of Q.puddles.list) {
      if (p.vol < 0.008 || p.drinkers >= 2) continue;
      if (p.surface === 'table' && Q.S.glass && Q.S.glass.state === 'ready' && p.rx < 60) continue;
      const d = Math.abs(p.x - c.x) + (p.surface !== c.surface ? 300 : 0);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  function goDrink(c, p) {
    const s = c.x >= p.x ? 1 : -1;
    const tx = p.x + s * p.rx * 0.5;
    const ty = p.y + p.rx * Q.puddles.RY * 0.25;
    let fx = tx + s * 48 * c.size;
    let fy = ty + 10;
    const yr = p.surface === 'table' ? [700, 804] : [890, 988];
    fy = Q.clamp(fy, yr[0], yr[1]);
    fx = Q.clamp(fx, 40, Q.W - 40);
    p.drinkers++;
    c.puddle = p;
    goTo(c, p.surface, fx, fy, () => {
      c.face = p.x > c.x ? 1 : -1;
      setState(c, 'drink', Q.rand(9, 15));
    });
  }

  function think(c, S) {
    const night = S.day && S.day.light < 0.4;
    const p = findPuddle(c);
    if (p && Math.random() < 0.95) return goDrink(c, p);
    // だれもさわらないと、コップにちょっかい
    const g = S.glass;
    if (S.poking && S.t - S.poking > 25) S.poking = 0;
    if (g && g.state === 'ready' && g.level > 0.15 && S.t - S.lastInput > 22 && !S.poking && Math.random() < 0.5) {
      S.poking = S.t;
      return goTo(c, 'table', L.glassX + 112 * c.size + 20, L.glassBaseY + 24, () => {
        c.face = -1;
        c.pokeDone = false;
        setState(c, 'poke', 2.6);
      });
    }
    const r = Math.random();
    const yr = surfY(c.surface);
    if (r < 0.34) {
      let x = Q.rand(190, 1290);
      if (c.surface === 'table' && inGlassZone(x)) x += 300;
      goTo(c, c.surface, Q.clamp(x, 180, 1300), Q.rand(yr[0], yr[1]), () => setState(c, 'sit', Q.rand(2, 5)));
    } else if (r < 0.5) {
      const ns = c.surface === 'table' ? 'floor' : 'table';
      const ny = surfY(ns);
      let x = Q.rand(200, 1280);
      if (ns === 'table' && inGlassZone(x)) x += 300;
      goTo(c, ns, Q.clamp(x, 180, 1300), Q.rand(ny[0], ny[1]), () => setState(c, 'sit', Q.rand(2, 5)));
    } else if (r < (night ? 0.6 : 0.68)) {
      setState(c, 'sit', Q.rand(3, 7));
    } else if (r < (night ? 0.95 : 0.84)) {
      if (c.surface === 'table' && inGlassZone(c.x)) return goTo(c, c.surface, c.x + 320, c.y, () => setState(c, 'sleep', Q.rand(14, 28)));
      setState(c, 'sleep', night ? Q.rand(24, 40) : Q.rand(14, 26));
    } else {
      setState(c, 'groom', Q.rand(3, 5));
    }
  }

  C.tap = function (c) {
    c.hopT = 0.55;
    if (c.state === 'sleep') setState(c, 'sit', Q.rand(2, 4));
    Q.audio.meow(c.k.pitch * Q.rand(0.95, 1.08));
    Q.fx.heart(c.x + c.face * 30 * c.size, c.y - 120 * c.size);
  };
  C.celebrate = function (x) {
    for (const c of C.list) {
      if (c.state === 'drink' || c.state === 'walk' && c.jump) continue;
      setTimeout(() => {
        if (c.state === 'sleep') return;
        c.face = x > c.x ? 1 : -1;
        c.hopT = 0.5;
        Q.fx.heart(c.x + c.face * 30 * c.size, c.y - 120 * c.size);
      }, Q.rand(100, 600));
    }
  };
  C.hit = function (x, y) {
    let best = null, bd = 1e9;
    for (const c of C.list) {
      const cy = c.y - c.z - 55 * c.size;
      const d = Math.hypot((x - c.x) * 0.8, y - cy);
      if (d < 92 * c.size && d < bd) {
        bd = d;
        best = c;
      }
    }
    return best;
  };

  C.update = function (dt, S) {
    for (const c of C.list) {
      c.tailPh += dt * (c.state === 'sleep' ? 0.6 : 2.2);
      c.blinkT -= dt;
      if (c.blinkT < 0) {
        c.blink = 0.15;
        c.blinkT = Q.rand(2.5, 6);
      }
      if (c.blink > 0) c.blink -= dt;
      if (c.hopT > 0) c.hopT = Math.max(0, c.hopT - dt);
      c.hop = c.hopT > 0 ? Math.sin((1 - c.hopT / 0.55) * Math.PI) * 34 : 0;
      c.squash = Q.damp(c.squash, 0, 8, dt);
      c.moving = Q.damp(c.moving, 0, 6, dt);

      if (c.state === 'walk') {
        const st = c.steps[0];
        if (!st) {
          const th = c.then;
          c.then = null;
          if (th) th();
          else setState(c, 'idle', 0.5);
        } else if (st.type === 'walk') {
          const dx = st.x - c.x, dy = st.y - c.y;
          const d = Math.hypot(dx, dy);
          const sp = 95 * (0.8 + c.size * 0.3);
          if (d < 3) {
            c.steps.shift();
          } else {
            const m = Math.min(d, sp * dt);
            const ox = c.x, oy = c.y;
            c.x += (dx / d) * m;
            c.y += (dy / d) * m;
            if (Math.abs(dx) > 2) c.face = dx > 0 ? 1 : -1;
            c.walkPh += m * 0.11;
            c.moving = 1;
            if (c.pawWet > 0.05) {
              c.printAcc += Math.hypot(c.x - ox, c.y - oy);
              if (c.printAcc > 24) {
                c.printAcc = 0;
                c.printAlt = 1 - c.printAlt;
                const inP = c.puddle && Q.puddles.inside(c.puddle, c.x, c.y);
                if (!inP) Q.puddles.paw(c.x + c.face * 10, c.y + (c.printAlt ? 4 : -3), c.face, c.pawColor, c.pawWet, c.surface);
                c.pawWet -= 0.075;
              }
            }
          }
          c.poseName = 'stand';
        } else if (st.type === 'jump') {
          if (!c.jump) {
            c.jump = { x0: c.x, y0: c.y, x1: st.x, y1: st.y, t: 0, surface: st.surface };
            c.face = st.x >= c.x ? 1 : -1;
            c.squash = 0.6;
            c.poseName = 'jump';
          }
          const j = c.jump;
          j.t += dt / 0.62;
          const t = Math.min(1, j.t);
          c.x = Q.lerp(j.x0, j.x1, t);
          c.y = Q.lerp(j.y0, j.y1, Q.easeInOut(t));
          c.z = Math.sin(t * Math.PI) * 80;
          c.poseName = 'jump';
          if (t >= 1) {
            c.z = 0;
            c.surface = j.surface;
            c.jump = null;
            c.squash = 0.7;
            c.steps.shift();
            Q.audio.tone(300, 0.08, { vol: 0.04, type: 'triangle' });
          }
        }
      } else if (c.state === 'drink') {
        const p = c.puddle;
        c.timer -= dt;
        if (!p || p.vol <= 0.003 || Q.puddles.list.indexOf(p) < 0 || c.timer <= 0) {
          if (p) p.drinkers = Math.max(0, p.drinkers - 1);
          c.puddle = null;
          setState(c, 'lick', 2.2);
          Q.fx.heart(c.x + c.face * 30 * c.size, c.y - 110 * c.size);
          Q.audio.purr();
          Q.audio.playSfx2();
        } else {
          p.vol = Math.max(0, p.vol - dt * 0.016);
          c.lapT -= dt;
          if (c.lapT <= 0) {
            c.lapT = 0.55;
            p.ripple = 1;
            p.rippleX = c.x + c.face * 52 * c.size;
            p.rippleY = c.y - 6;
            Q.audio.plip(0.025);
          }
          if (Q.puddles.inside(p, c.x, c.y) || Q.puddles.inside(p, c.x + c.face * 30, c.y)) {
            c.pawWet = 1;
            c.pawColor = p.color.slice();
          }
        }
      } else if (c.state === 'sleep') {
        c.timer -= dt;
        c.zT -= dt;
        if (c.zT <= 0) {
          c.zT = 1.5;
          Q.fx.zz(c.x + c.face * 30 * c.size, c.y - 60 * c.size);
        }
        if (c.timer <= 0) {
          setState(c, 'sit', 1.5);
        }
      } else {
        // sit / groom / lick / idle / watch
        c.timer -= dt;
        if (c.state === 'poke') {
          if (!c.pokeDone && c.timer < 1.5) {
            c.pokeDone = true;
            if (Q.game) Q.game.poke(c);
          }
          if (c.timer <= 0) {
            S.poking = 0;
            setState(c, 'lick', 1.6);
          }
        } else {
          // 新しいいけができたら早めに動く
          if (c.state !== 'lick' && c.timer > 0.6 && findPuddle(c) && Math.random() < dt * 0.8) c.timer = 0.3;
          if (c.timer <= 0) think(c, S);
        }
      }

      // ポーズを近づける
      const tp = POSES[c.poseName] || POSES.stand;
      const rate = c.poseName === 'jump' ? 14 : 7;
      for (const k of KEYS) c.pose[k] = Q.damp(c.pose[k], tp[k], rate, dt);
    }
  };

  // ---------- 描画 ----------
  function leg(ctx, hx, hy, fx, fy, w, col, paw) {
    ctx.strokeStyle = Q.rgba(col);
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(fx, fy - 4);
    ctx.stroke();
    ctx.fillStyle = Q.rgba(paw);
    ctx.beginPath();
    Q.ell(ctx, fx + 2, fy - 4, w * 0.62, w * 0.45);
    ctx.fill();
  }

  C.drawCat = function (ctx, c, T) {
    const P = c.pose, k = c.k;
    const s = c.size;
    // かげ
    const zz = c.z + c.hop;
    ctx.fillStyle = 'rgba(70,40,20,' + (0.18 * (1 - Math.min(1, zz / 150))).toFixed(3) + ')';
    ctx.beginPath();
    Q.ell(ctx, c.x, c.y + 2, 50 * s * (1 - Math.min(0.5, zz / 300)), 9 * s);
    ctx.fill();

    ctx.save();
    ctx.translate(c.x, c.y - zz);
    ctx.scale(c.face * s * (1 + c.squash * 0.12), s * (1 - c.squash * 0.12));
    const body = k.body, light = k.light, dark = k.dark;
    const farCol = Q.darken(body, 0.12);
    const walk = c.moving;
    const ph = c.walkPh;
    const tuck = P.tuck, sit = P.sit;

    // しっぽ
    const bx0 = P.bx - P.brx * 0.82, by0 = P.by - 2;
    const sway = Math.sin(c.tailPh) * (c.state === 'sleep' ? 0.15 : 0.4);
    const up = P.tail;
    const cps = [
      [bx0 - Q.lerp(18, 40, up), by0 + Q.lerp(18, -8, up)],
      [bx0 + Q.lerp(30, -48 + sway * 20, up), by0 + Q.lerp(26, -64, up)],
      [bx0 + Q.lerp(78, -24 + sway * 40, up), by0 + Q.lerp(20, -92, up)],
    ];
    ctx.strokeStyle = Q.rgba(body);
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx0, by0);
    ctx.bezierCurveTo(cps[0][0], cps[0][1], cps[1][0], cps[1][1], cps[2][0], cps[2][1]);
    ctx.stroke();
    if (k.pattern === 'tabby' || k.pattern === 'calico') {
      ctx.strokeStyle = Q.rgba(k.pattern === 'calico' ? k.dark : dark);
      ctx.lineWidth = 12;
      ctx.beginPath();
      const tx = cps[2][0], ty = cps[2][1];
      ctx.moveTo(Q.lerp(cps[1][0], tx, 0.7), Q.lerp(cps[1][1], ty, 0.7));
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }

    // あし（おく）
    const legW = 12;
    const footY = Q.lerp(0, P.by + P.bry * 0.4, tuck);
    const fhx = P.bx + P.brx * 0.52, bhx = P.bx - P.brx * 0.5;
    const hipY = P.by + P.bry * 0.25;
    const sw = (o) => Math.sin(ph + o) * 11 * walk;
    if (tuck < 0.8) {
      if (sit < 0.5) {
        leg(ctx, fhx - 6, hipY, fhx - 6 + sw(Math.PI), footY, legW, farCol, Q.darken(light, 0.08));
        leg(ctx, bhx - 6, hipY, bhx - 6 + sw(0), footY, legW, farCol, Q.darken(light, 0.08));
      } else {
        leg(ctx, P.hx - 4, P.by - 4, P.hx - 2, 0, legW, farCol, Q.darken(light, 0.08));
      }
    }
    // からだ
    ctx.save();
    ctx.translate(P.bx, P.by);
    ctx.rotate(P.bt);
    ctx.fillStyle = Q.rgba(body);
    ctx.beginPath();
    Q.ell(ctx, 0, 0, P.brx, P.bry);
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = Q.rgba(light);
    ctx.beginPath();
    Q.ell(ctx, P.brx * 0.15, P.bry * 0.75, P.brx * 0.75, P.bry * 0.55);
    ctx.fill();
    if (k.pattern === 'tabby') {
      ctx.strokeStyle = Q.rgba(dark);
      ctx.lineWidth = 5;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * P.brx * 0.38 - 4, -P.bry - 2);
        ctx.quadraticCurveTo(i * P.brx * 0.38 + 4, -P.bry * 0.4, i * P.brx * 0.38 - 2, -P.bry * 0.1);
        ctx.stroke();
      }
    } else if (k.pattern === 'calico') {
      ctx.fillStyle = Q.rgba(k.patch);
      ctx.beginPath();
      Q.ell(ctx, -P.brx * 0.4, -P.bry * 0.5, P.brx * 0.45, P.bry * 0.55);
      ctx.fill();
      ctx.fillStyle = Q.rgba(k.dark);
      ctx.beginPath();
      Q.ell(ctx, P.brx * 0.3, -P.bry * 0.7, P.brx * 0.3, P.bry * 0.4);
      ctx.fill();
    }
    ctx.restore();
    ctx.restore();
    // あし（てまえ）
    const pawC = c.pawWet > 0.1 ? Q.mix(light, c.pawColor, 0.5) : light;
    if (tuck < 0.8) {
      if (sit < 0.5) {
        leg(ctx, fhx + 4, hipY, fhx + 4 + sw(0), footY, legW, body, pawC);
        leg(ctx, bhx + 4, hipY, bhx + 4 + sw(Math.PI), footY, legW, body, pawC);
      } else {
        // おすわり：まえあし＋おしり
        ctx.fillStyle = Q.rgba(body);
        ctx.beginPath();
        Q.ell(ctx, P.bx - 6, -14, 30, 16);
        ctx.fill();
        ctx.fillStyle = Q.rgba(pawC);
        ctx.beginPath();
        Q.ell(ctx, P.bx - 14, -4, 12, 6);
        ctx.fill();
        if (P.paw < 0.5) leg(ctx, P.hx + 6, P.by - 2, P.hx + 8, 0, legW, body, pawC);
      }
    } else {
      ctx.fillStyle = Q.rgba(pawC);
      ctx.beginPath();
      Q.ell(ctx, P.bx + P.brx * 0.75, -6, 12, 6);
      ctx.fill();
    }

    // あたま
    ctx.save();
    ctx.translate(P.hx, P.hy);
    ctx.rotate(P.ht);
    const hr = P.hr;
    // みみ
    for (const e of [-1, 1]) {
      const ax = e < 0 ? -hr * 0.62 : hr * 0.5;
      ctx.fillStyle = Q.rgba(k.pattern === 'calico' && e < 0 ? k.patch : body);
      ctx.beginPath();
      ctx.moveTo(ax - hr * 0.34, -hr * 0.55);
      ctx.lineTo(ax + e * hr * 0.06, -hr * 1.28);
      ctx.lineTo(ax + hr * 0.36, -hr * 0.62);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,170,185,0.9)';
      ctx.beginPath();
      ctx.moveTo(ax - hr * 0.17, -hr * 0.66);
      ctx.lineTo(ax + e * hr * 0.05, -hr * 1.08);
      ctx.lineTo(ax + hr * 0.2, -hr * 0.7);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = Q.rgba(body);
    ctx.beginPath();
    Q.ell(ctx, 0, 0, hr * 1.1, hr);
    ctx.fill();
    if (k.pattern === 'calico') {
      ctx.save();
      ctx.clip();
      ctx.fillStyle = Q.rgba(k.patch);
      ctx.beginPath();
      Q.ell(ctx, -hr * 0.7, -hr * 0.5, hr * 0.6, hr * 0.6);
      ctx.fill();
      ctx.restore();
    }
    if (k.pattern === 'tabby') {
      ctx.strokeStyle = Q.rgba(dark);
      ctx.lineWidth = 4;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(hr * 0.12 + i * hr * 0.24, -hr * 0.95);
        ctx.lineTo(hr * 0.12 + i * hr * 0.2, -hr * 0.62);
        ctx.stroke();
      }
    }
    // マズル
    ctx.fillStyle = Q.rgba(light);
    ctx.beginPath();
    Q.ell(ctx, hr * 0.3, hr * 0.36, hr * 0.5, hr * 0.38);
    ctx.fill();
    // ほっぺ
    ctx.fillStyle = 'rgba(255,140,160,0.35)';
    ctx.beginPath();
    Q.ell(ctx, -hr * 0.3, hr * 0.28, hr * 0.2, hr * 0.12);
    Q.ell(ctx, hr * 0.86, hr * 0.28, hr * 0.16, hr * 0.12);
    ctx.fill();
    // め
    const open = Math.min(P.eyes, c.blink > 0 ? 0 : 1);
    const happy = c.state === 'lick' || c.hopT > 0;
    for (const ex of [-hr * 0.1, hr * 0.6]) {
      if (open > 0.5 && !happy) {
        ctx.fillStyle = '#2b2220';
        ctx.beginPath();
        Q.ell(ctx, ex, -hr * 0.08, hr * 0.15, hr * 0.2 * open);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(ex - hr * 0.04, -hr * 0.16, hr * 0.06, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = '#2b2220';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        if (happy) ctx.arc(ex, 0, hr * 0.13, Math.PI + 0.3, -0.3);
        else ctx.arc(ex, -hr * 0.1, hr * 0.13, 0.3, Math.PI - 0.3);
        ctx.stroke();
      }
    }
    // はな・くち
    ctx.fillStyle = '#ff8fa6';
    ctx.beginPath();
    ctx.moveTo(hr * 0.22, hr * 0.18);
    ctx.lineTo(hr * 0.42, hr * 0.18);
    ctx.lineTo(hr * 0.32, hr * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#6b4a44';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hr * 0.24, hr * 0.34, hr * 0.09, 0.2, Math.PI - 0.4);
    ctx.arc(hr * 0.42, hr * 0.34, hr * 0.09, 0.4, Math.PI - 0.2);
    ctx.stroke();
    if (P.tongue > 0.3) {
      const lap = c.state === 'drink' ? (Math.sin(T * 11) * 0.5 + 0.5) : c.state === 'lick' || c.state === 'groom' ? Math.sin(T * 8) * 0.5 + 0.5 : 0;
      ctx.fillStyle = '#ff6f8e';
      ctx.beginPath();
      Q.ell(ctx, hr * 0.34, hr * 0.48 + lap * hr * 0.18, hr * 0.1, hr * 0.08 + lap * hr * 0.1);
      ctx.fill();
    }
    // ひげ
    ctx.strokeStyle = 'rgba(90,70,60,0.55)';
    ctx.lineWidth = 1.5;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(hr * 0.66, hr * 0.32 + i * 4);
      ctx.lineTo(hr * 1.25, hr * 0.26 + i * 9);
      ctx.moveTo(-hr * 0.02, hr * 0.32 + i * 4);
      ctx.lineTo(-hr * 0.55, hr * 0.26 + i * 9);
      ctx.stroke();
    }
    ctx.restore();
    // けづくろいの手
    if (P.paw > 0.5) {
      if (c.state === 'poke') {
        const reach = Math.max(0, Math.sin(T * 9)) * 10;
        leg(ctx, P.hx + 4, P.by - 6, P.hx + 36 + reach, P.by - 22 - reach * 0.3, legW, body, pawC);
      } else {
        const lift = Math.sin(T * 6) * 4;
        leg(ctx, P.hx + 6, P.by, P.hx + 22, P.hy + hr * 0.5 + lift, legW, body, pawC);
      }
    }
    ctx.restore();
  };

  C.drawList = function (ctx, list, T) {
    for (const c of list) C.drawCat(ctx, c, T);
  };
})();
