/* q01 こぼれた牛乳：いけ・しみ・あしあと */
(function () {
  'use strict';
  const Q = window.Q;
  const L = Q.L;
  const P = (Q.puddles = { list: [], prints: [], apron: [], falls: [] });
  const SS = 1.25; // しみキャンバスの解像度
  const RY = 0.34; // 奥行きのつぶれ

  P.init = function () {
    P.stain = Q.makeCanvas(Q.W * SS, Q.H * SS);
    P.sctx = P.stain.getContext('2d');
    P.sctx.setTransform(SS, 0, 0, SS, 0, 0);
    P.tmp = Q.makeCanvas(Q.W * SS, Q.H * SS);
    P.tctx = P.tmp.getContext('2d');
  };

  function rxFor(p, vol) {
    if (vol <= 0.0004) return 0;
    return p.surface === 'table' ? 8 + 400 * Math.sqrt(vol) : 6 + 330 * Math.sqrt(vol);
  }
  function frontLimit(p) {
    return p.surface === 'table' ? L.tableFront - 6 : Q.H - 8;
  }

  P.add = function (x, y, surface, vol, color, opt) {
    opt = opt || {};
    let best = null, bd = 1e9;
    for (const p of P.list) {
      if (p.surface !== surface) continue;
      const d = Math.hypot((x - p.x) / Math.max(30, p.rx), (y - p.y) / Math.max(12, p.rx * RY));
      if (d < 1.1 && d < bd) {
        bd = d;
        best = p;
      }
    }
    if (best) {
      const tot = best.vol + best.pending + vol;
      best.color = Q.mix(best.color, color, vol / Math.max(tot, 0.0001));
      best.pending += vol;
      best.dry = 0;
      if (opt.lobe) addLobe(best);
      return best;
    }
    const p = {
      x, y, surface, vol: 0, pending: vol, color: color.slice(), rx: 4, maxRx: 4, stampRx: 0,
      lobes: [], dry: 0, age: 0, drinkers: 0, ripple: 0, rt: 0, id: Math.random(),
    };
    const n = Q.randi(5, 8);
    for (let i = 0; i < n; i++) addLobe(p, (i / n) * Math.PI * 2 + Q.rand(-0.3, 0.3));
    P.list.push(p);
    return p;
  };
  function addLobe(p, a) {
    if (a === undefined) a = Q.rand(0, Math.PI * 2);
    p.lobes.push({ a, d: Q.rand(0.35, 0.62), r: Q.rand(0.36, 0.56), g: 0 });
    if (p.lobes.length > 12) p.lobes.splice(0, 1);
  }

  // いけの形（だ円の集まり）を path に
  function shapePath(path, p, rx, grow) {
    const ry = rx * RY;
    path.ellipse(p.x, p.y, Math.max(0.5, rx * 0.72 + grow), Math.max(0.5, ry * 0.72 + grow * 0.6), 0, 0, Math.PI * 2);
    for (const l of p.lobes) {
      const k = Math.min(1, l.g);
      const lx = p.x + Math.cos(l.a) * rx * l.d * k;
      const ly = p.y + Math.sin(l.a) * ry * l.d * k;
      const lr = rx * l.r * (0.4 + 0.6 * k);
      path.moveTo(lx + lr + grow, ly);
      path.ellipse(lx, ly, Math.max(0.5, lr + grow), Math.max(0.5, lr * RY + grow * 0.6), 0, 0, Math.PI * 2);
    }
  }
  P.extent = function (p, rx) {
    let maxDy = rx * RY * 0.72;
    for (const l of p.lobes) maxDy = Math.max(maxDy, Math.sin(l.a) * rx * RY * l.d + rx * l.r * RY);
    return maxDy;
  };

  // しみ（かわいたあと）をスタンプ
  P.stamp = function (p) {
    const rx = p.maxRx;
    if (rx < 6) return;
    const ext = rx * 1.3 + 12;
    const bx = Math.max(0, p.x - ext), by = Math.max(0, p.y - ext * RY * 1.6 - 10);
    const bw = Math.min(Q.W, p.x + ext) - bx, bh = Math.min(Q.H, p.y + ext * RY * 1.6 + 10) - by;
    if (bw <= 0 || bh <= 0) return;
    const t = P.tctx;
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.clearRect(bx * SS - 2, by * SS - 2, bw * SS + 4, bh * SS + 4);
    t.setTransform(SS, 0, 0, SS, 0, 0);
    const ring = Q.mix(p.color, [250, 238, 210], p.color[0] > 230 && p.color[2] > 230 ? 0.2 : 0.1);
    const outer = new Path2D();
    shapePath(outer, p, rx, 2.5);
    t.fillStyle = Q.rgba(ring);
    t.fill(outer);
    const inner = new Path2D();
    shapePath(inner, p, rx, -2);
    t.globalCompositeOperation = 'destination-out';
    t.fillStyle = 'rgba(0,0,0,0.62)';
    t.fill(inner);
    t.globalCompositeOperation = 'source-over';
    const s = P.sctx;
    s.save();
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.globalAlpha = 0.42;
    s.drawImage(P.tmp, bx * SS, by * SS, bw * SS, bh * SS, bx * SS, by * SS, bw * SS, bh * SS);
    s.restore();
    p.stampRx = rx;
  };

  P.paw = function (x, y, face, color, wet, surface) {
    P.prints.push({ x, y, face, color: color.slice(), wet: Math.max(0, Math.min(1, wet)), age: 0, surface: surface || 'table' });
    const s = P.sctx;
    s.fillStyle = Q.rgba(Q.mix(color, [250, 238, 210], 0.15), 0.32 * wet + 0.08);
    drawPawShape(s, x, y, face);
  };
  function drawPawShape(c, x, y, face) {
    c.beginPath();
    Q.ell(c, x, y, 7, 4.5);
    c.fill();
    for (let i = 0; i < 4; i++) {
      const a = (-0.75 + i * 0.5) * 1.0;
      c.beginPath();
      Q.ell(c, x + face * 9 * Math.cos(a) * 0.9 + face * 2, y + Math.sin(a) * 6 - 1, 2.6, 2);
      c.fill();
    }
  }

  P.dropAt = function (x, y, surface, color, vol) {
    // 小さなしずく：小さないけとして足す
    P.add(x, y, surface, vol, color);
  };

  P.update = function (dt, S) {
    for (const p of P.list) {
      p.age += dt;
      if (p.pending > 0) {
        const f = Math.min(p.pending, dt * 0.5 + 0.0005);
        p.vol += f;
        p.pending -= f;
        p.dry = 0;
        for (const l of p.lobes) if (l.g < 1) l.g += dt * 0.6;
      } else {
        p.dry += dt;
        // ゆっくりかわく
        p.vol -= dt * (p.surface === 'table' ? 0.0022 : 0.0018) * (1 + Math.min(1, p.dry / 20));
      }
      for (const l of p.lobes) if (l.g < 1) l.g = Math.min(1, l.g + dt * 0.35);
      p.vol = Math.max(0, p.vol);
      // テーブルのふちから落ちる
      let tr = rxFor(p, p.vol);
      const lim = frontLimit(p) - p.y;
      if (P.extent(p, tr) > lim && p.vol > 0.01) {
        // あふれた分はゆかへ
        let v = p.vol;
        while (v > 0.001 && P.extent(p, rxFor(p, v)) > lim) v -= 0.004;
        const excess = p.vol - v;
        if (excess > 0 && p.surface === 'table') {
          p.vol = v;
          p.edge = (p.edge || 0) + excess;
        } else if (excess > 0) {
          p.vol = v;
        }
        tr = rxFor(p, p.vol);
      }
      const rate = tr > p.rx ? 1.6 : 3.0;
      p.rx = Q.damp(p.rx, tr, rate, dt);
      if (p.rx > p.maxRx) p.maxRx = p.rx;
      // ちぢみ始めたら、しみを残す
      if (p.rx < p.maxRx * 0.96 && p.maxRx > p.stampRx + 2) P.stamp(p);
      if (p.ripple > 0) p.ripple = Math.max(0, p.ripple - dt * 0.8);
      p.rt += dt;
      // ふちからたれる
      if (p.edge > 0) {
        const f = Math.min(p.edge, dt * 0.12);
        p.edge -= f;
        p.edgeT = (p.edgeT || 0) - dt;
        if (p.edgeT <= 0) {
          p.edgeT = Q.rand(0.08, 0.22);
          const span = p.rx * 0.8;
          const x = p.x + Q.rand(-span, span);
          let a = P.apron.find((d) => Math.abs(d.x - x) < 26);
          if (!a) {
            a = { x, len: 0, w: Q.rand(6, 11), wet: 1, color: p.color.slice(), stamped: false };
            P.apron.push(a);
          }
          a.wet = 1;
          a.feed = 1;
          P.falls.push({ x: a.x, y: L.apronBottom, vy: 60, color: p.color.slice(), vol: f + 0.004, ty: Q.rand(L.catFloorY[0] - 8, L.catFloorY[0] + 18) });
        }
      }
    }
    // 消えたいけ
    for (const p of P.list) {
      if (p.vol <= 0.0005 && p.pending <= 0 && p.rx < 3) {
        if (p.maxRx > p.stampRx + 1) P.stamp(p);
        p.dead = true;
      }
    }
    P.list = P.list.filter((p) => !p.dead);
    // あしあと（ぬれ→かわく）
    for (const pr of P.prints) {
      pr.age += dt;
    }
    P.prints = P.prints.filter((pr) => pr.age < 7);
    // エプロン（テーブルの前板）をつたう筋
    for (const a of P.apron) {
      if (a.feed > 0) {
        a.len = Math.min(1, a.len + dt * 2.5);
        a.feed -= dt * 2;
      } else {
        a.wet = Math.max(0, a.wet - dt * 0.12);
        if (!a.stamped && a.wet < 0.5) {
          a.stamped = true;
          const s = P.sctx;
          s.strokeStyle = Q.rgba(Q.mix(a.color, [250, 238, 210], 0.15), 0.35);
          s.lineWidth = a.w * 0.6;
          s.lineCap = 'round';
          s.beginPath();
          s.moveTo(a.x, L.tableFront + 2);
          s.lineTo(a.x + 1, L.tableFront + 2 + (L.apronBottom - L.tableFront) * a.len);
          s.stroke();
        }
      }
    }
    P.apron = P.apron.filter((a) => a.wet > 0);
    // 落ちるしずく
    for (const f of P.falls) {
      f.vy += 1400 * dt;
      f.y += f.vy * dt;
      if (f.y >= f.ty) {
        f.dead = true;
        P.add(f.x, f.ty, 'floor', f.vol, f.color);
        if (Math.random() < 0.3) Q.audio.plip(0.03);
      }
    }
    P.falls = P.falls.filter((f) => !f.dead);
  };

  P.draw = function (ctx, surface, T) {
    for (const p of P.list) {
      if (p.surface !== surface || p.rx < 0.8) continue;
      const a = Q.clamp(p.vol / 0.006, 0.25, 1);
      const edge = new Path2D();
      shapePath(edge, p, p.rx, 2.5);
      ctx.fillStyle = Q.rgba(Q.darken(p.color, 0.1), 0.55 * a);
      ctx.fill(edge);
      const body = new Path2D();
      shapePath(body, p, p.rx, 0);
      ctx.fillStyle = Q.rgba(p.color, 0.96 * a);
      ctx.fill(body);
      // つや
      ctx.save();
      ctx.clip(body);
      ctx.fillStyle = 'rgba(255,255,255,' + (0.45 * a).toFixed(3) + ')';
      ctx.beginPath();
      Q.ell(ctx, p.x - p.rx * 0.28, p.y - p.rx * RY * 0.35, p.rx * 0.42, p.rx * RY * 0.2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,' + (0.75 * a).toFixed(3) + ')';
      ctx.beginPath();
      Q.ell(ctx, p.x - p.rx * 0.42, p.y - p.rx * RY * 0.4, p.rx * 0.1, p.rx * RY * 0.07);
      ctx.fill();
      // 波紋
      if (p.ripple > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,' + (0.8 * p.ripple).toFixed(3) + ')';
        ctx.lineWidth = 2;
        for (let k = 0; k < 2; k++) {
          const rr = ((1 - p.ripple) * 60 + k * 18) * (1 + p.rx / 200);
          ctx.beginPath();
          Q.ell(ctx, p.rippleX || p.x, p.rippleY || p.y, rr, rr * RY);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    {
      // ぬれたあしあと
      for (const pr of P.prints) {
        if (pr.surface !== surface) continue;
        const a = Q.clamp(1 - pr.age / 7, 0, 1) * pr.wet;
        ctx.fillStyle = Q.rgba(pr.color, 0.85 * a);
        drawPawShape(ctx, pr.x, pr.y, pr.face);
      }
    }
  };
  P.drawApron = function (ctx) {
    ctx.lineCap = 'round';
    for (const a of P.apron) {
      ctx.strokeStyle = Q.rgba(a.color, 0.95 * a.wet);
      ctx.lineWidth = a.w * (0.6 + 0.4 * a.wet);
      ctx.beginPath();
      ctx.moveTo(a.x, L.tableFront - 2);
      const y1 = L.tableFront + (L.apronBottom - L.tableFront) * a.len;
      ctx.lineTo(a.x + 1, y1);
      ctx.stroke();
      if (a.feed > 0) {
        ctx.fillStyle = Q.rgba(a.color);
        ctx.beginPath();
        ctx.arc(a.x + 1, y1 + 3, a.w * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (const f of P.falls) {
      ctx.fillStyle = Q.rgba(f.color);
      ctx.beginPath();
      Q.ell(ctx, f.x, f.y, 4.5, 7);
      ctx.fill();
    }
  };

  P.hit = function (x, y) {
    for (const p of P.list) {
      const d = Math.hypot((x - p.x) / Math.max(40, p.rx * 1.1), (y - p.y) / Math.max(20, p.rx * RY * 1.3));
      if (d < 1) return p;
    }
    return null;
  };
  P.inside = function (p, x, y) {
    return Math.hypot((x - p.x) / Math.max(1, p.rx), (y - p.y) / Math.max(1, p.rx * RY)) < 0.95;
  };
  P.RY = RY;
})();
