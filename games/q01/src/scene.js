/* q01 背景：かべ・まど・たな・テーブル・ゆか・昼夜 */
(function () {
  'use strict';
  const Q = window.Q;
  const L = Q.L;
  const SC = (Q.scene = {});

  // ---------- 静的レイヤー ----------
  SC.build = function (rs) {
    SC.rs = rs;
    SC.wall = Q.makeCanvas(Q.W * rs, Q.H * rs);
    SC.room = Q.makeCanvas(Q.W * rs, Q.H * rs);
    drawWall(SC.wall.getContext('2d'), rs);
    const rc = SC.room.getContext('2d');
    drawFloor(rc, rs);
    drawTable(rc, rs);
  };

  function gingham(ctx, c1, c2) {
    const p = Q.makeCanvas(24, 24);
    const g = p.getContext('2d');
    g.fillStyle = Q.rgba(c1);
    g.fillRect(0, 0, 24, 24);
    g.fillStyle = Q.rgba(c2, 0.45);
    g.fillRect(0, 0, 12, 24);
    g.fillRect(0, 0, 24, 12);
    g.fillStyle = Q.rgba(c2, 0.35);
    g.fillRect(0, 0, 12, 12);
    return ctx.createPattern(p, 'repeat');
  }

  function drawWall(ctx, rs) {
    ctx.setTransform(rs, 0, 0, rs, 0, 0);
    // かべ紙
    const g = ctx.createLinearGradient(0, 0, 0, L.tableBack);
    g.addColorStop(0, '#fdf1d8');
    g.addColorStop(1, '#f7e3c2');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, Q.W, L.tableBack + 10);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (let x = 0; x < Q.W; x += 64) ctx.fillRect(x, 0, 30, L.tableBack);
    const rnd = Q.seeded(7);
    for (let y = 30, row = 0; y < 470; y += 58, row++) {
      for (let x = (row % 2) * 32 + 16; x < Q.W; x += 64) {
        const c = rnd() < 0.5 ? 'rgba(255,170,190,0.55)' : 'rgba(150,210,190,0.5)';
        ctx.fillStyle = c;
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(x + Math.cos(a) * 4, y + Math.sin(a) * 4, 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,230,150,0.9)';
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // タイルの帯（キッチン）
    const ty = 466;
    ctx.fillStyle = '#fbfaf6';
    ctx.fillRect(0, ty, Q.W, L.tableBack - ty + 4);
    ctx.strokeStyle = 'rgba(180,190,200,0.55)';
    ctx.lineWidth = 2;
    for (let y = ty, r = 0; y < L.tableBack; y += 28, r++) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(Q.W, y);
      ctx.stroke();
      for (let x = (r % 2) * 28; x < Q.W; x += 56) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, Math.min(y + 28, L.tableBack));
        ctx.stroke();
        if ((x / 56 + r) % 5 === 1) {
          ctx.fillStyle = 'rgba(160,215,235,0.6)';
          ctx.fillRect(x + 2, y + 2, 52, 24);
        }
      }
    }
    ctx.fillStyle = '#e9b0c0';
    ctx.fillRect(0, ty - 6, Q.W, 7);
    // テーブル奥のかげ
    const sg = ctx.createLinearGradient(0, L.tableBack - 40, 0, L.tableBack);
    sg.addColorStop(0, 'rgba(90,60,30,0)');
    sg.addColorStop(1, 'rgba(90,60,30,0.22)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, L.tableBack - 40, Q.W, 42);

    // まど
    const w = L.win;
    ctx.fillStyle = 'rgba(120,80,40,0.18)';
    Q.roundRectPath(ctx, w.x - 18, w.y - 14, w.w + 36, w.h + 36, 10);
    ctx.fill();
    ctx.fillStyle = '#fffaf1';
    Q.roundRectPath(ctx, w.x - 20, w.y - 20, w.w + 40, w.h + 40, 10);
    ctx.fill();
    ctx.strokeStyle = '#e8d6b8';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.clearRect(w.x, w.y, w.w, w.h);
    // まどガラスの反射
    ctx.save();
    ctx.beginPath();
    ctx.rect(w.x, w.y, w.w, w.h);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    for (const off of [40, 200]) {
      ctx.beginPath();
      ctx.moveTo(w.x + off, w.y);
      ctx.lineTo(w.x + off + 60, w.y);
      ctx.lineTo(w.x + off - 80, w.y + w.h);
      ctx.lineTo(w.x + off - 140, w.y + w.h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // さん
    ctx.fillStyle = '#fffaf1';
    ctx.fillRect(w.x + w.w / 2 - 6, w.y, 12, w.h);
    ctx.fillRect(w.x, w.y + w.h / 2 - 6, w.w, 12);
    ctx.strokeStyle = 'rgba(200,180,150,0.5)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(w.x + w.w / 2 - 6, w.y, 12, w.h);
    ctx.strokeRect(w.x, w.y + w.h / 2 - 6, w.w, 12);
    // まどべ
    const sy = L.sillY;
    ctx.fillStyle = 'rgba(120,80,40,0.2)';
    ctx.fillRect(w.x - 34, sy + 16, w.w + 68, 10);
    ctx.fillStyle = '#fff6e6';
    ctx.fillRect(w.x - 38, sy - 10, w.w + 76, 12);
    ctx.fillStyle = '#efdcbf';
    ctx.fillRect(w.x - 38, sy + 2, w.w + 76, 16);

    // カーテン
    const pat = gingham(ctx, [255, 214, 226], [240, 120, 160]);
    const rodY = w.y - 34;
    for (const side of [-1, 1]) {
      const cx = side < 0 ? w.x - 6 : w.x + w.w + 6;
      const inner = cx - side * 70;
      const outer = cx + side * 36;
      const tieY = 270;
      ctx.beginPath();
      ctx.moveTo(outer, rodY);
      ctx.lineTo(inner, rodY);
      ctx.bezierCurveTo(inner + side * 8, rodY + 90, cx - side * 6, tieY - 50, cx + side * 4, tieY);
      ctx.bezierCurveTo(cx - side * 30, tieY + 50, inner - side * 4, sy - 60, inner - side * 16, sy + 34);
      ctx.lineTo(outer + side * 6, sy + 34);
      ctx.closePath();
      ctx.fillStyle = pat;
      ctx.fill();
      ctx.strokeStyle = 'rgba(200,90,130,0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // ひだ
      ctx.strokeStyle = 'rgba(190,80,120,0.22)';
      ctx.lineWidth = 3;
      for (let k = 1; k < 4; k++) {
        const fx = Q.lerp(outer, cx, k / 4);
        ctx.beginPath();
        ctx.moveTo(fx, rodY + 6);
        ctx.quadraticCurveTo(fx + side * 6, tieY - 10, cx + side * (4 + k * 6), tieY + 4);
        ctx.stroke();
      }
      // ふさかけ（リボン）
      const bx = cx + side * 8;
      ctx.fillStyle = '#ff7fa8';
      Q.heartPath(ctx, bx, tieY + 4, 15);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath();
      ctx.arc(bx - 5, tieY - 4, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // カーテンレール
    ctx.fillStyle = '#c48b55';
    Q.roundRectPath(ctx, w.x - 70, rodY - 5, w.w + 140, 10, 5);
    ctx.fill();
    ctx.fillStyle = '#e8b47a';
    for (const x of [w.x - 74, w.x + w.w + 74]) {
      ctx.beginPath();
      ctx.arc(x, rodY, 10, 0, Math.PI * 2);
      ctx.fill();
    }

    // たな
    for (const sh of L.shelves) {
      ctx.fillStyle = 'rgba(110,70,30,0.16)';
      ctx.fillRect(sh.x0 + 4, sh.y + 16, sh.x1 - sh.x0 - 8, 14);
      // ブラケット
      for (const bx of [sh.x0 + 50, sh.x1 - 50]) {
        ctx.fillStyle = '#e5cfae';
        ctx.beginPath();
        ctx.moveTo(bx - 7, sh.y + 14);
        ctx.lineTo(bx + 7, sh.y + 14);
        ctx.lineTo(bx + 7, sh.y + 58);
        ctx.quadraticCurveTo(bx - 2, sh.y + 30, bx - 7, sh.y + 14);
        ctx.fill();
      }
      ctx.fillStyle = '#fff3e0';
      ctx.fillRect(sh.x0, sh.y - 8, sh.x1 - sh.x0, 9);
      const fg = ctx.createLinearGradient(0, sh.y, 0, sh.y + 16);
      fg.addColorStop(0, '#f1dcbc');
      fg.addColorStop(1, '#e2c59c');
      ctx.fillStyle = fg;
      ctx.fillRect(sh.x0, sh.y + 1, sh.x1 - sh.x0, 15);
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillRect(sh.x0, sh.y + 1, sh.x1 - sh.x0, 2);
    }
  }

  function drawTable(ctx, rs) {
    ctx.setTransform(rs, 0, 0, rs, 0, 0);
    const b = L.tableBack, f = L.tableFront;
    // 天板
    const g = ctx.createLinearGradient(0, b, 0, f);
    g.addColorStop(0, '#e9bb82');
    g.addColorStop(1, '#dda266');
    ctx.fillStyle = g;
    ctx.fillRect(-10, b, Q.W + 20, f - b);
    // 板目（手前ほど広い）
    const rows = [b, 584, 628, 682, 742, f];
    const rnd = Q.seeded(42);
    for (let i = 0; i < rows.length - 1; i++) {
      const y0 = rows[i], y1 = rows[i + 1];
      // 木目
      ctx.strokeStyle = 'rgba(160,100,45,0.16)';
      ctx.lineWidth = 1.5;
      for (let k = 0; k < 4; k++) {
        const yy = y0 + ((k + 1) / 5) * (y1 - y0);
        ctx.beginPath();
        const ph = rnd() * 10;
        for (let x = -10; x <= Q.W + 10; x += 20) {
          const y = yy + Math.sin(x * 0.006 + ph) * (y1 - y0) * 0.08;
          if (x === -10) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      // 継ぎ目
      if (i > 0) {
        ctx.strokeStyle = 'rgba(130,80,35,0.35)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-10, y0);
        ctx.lineTo(Q.W + 10, y0);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,230,190,0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-10, y0 + 2);
        ctx.lineTo(Q.W + 10, y0 + 2);
        ctx.stroke();
      }
      // ふし
      for (let k = 0; k < 2; k++) {
        const kx = rnd() * Q.W, ky = Q.lerp(y0, y1, 0.3 + rnd() * 0.4);
        ctx.strokeStyle = 'rgba(150,95,45,0.25)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        Q.ell(ctx, kx, ky, 10 + rnd() * 6, (y1 - y0) * 0.12);
        ctx.stroke();
      }
    }
    // コースター（コップの置き場所）
    const cx = L.glassX, cy = L.glassBaseY + 2;
    ctx.fillStyle = 'rgba(120,70,30,0.15)';
    ctx.beginPath();
    Q.ell(ctx, cx + 4, cy + 5, 104, 30);
    ctx.fill();
    ctx.fillStyle = '#f9b3c8';
    ctx.beginPath();
    Q.ell(ctx, cx, cy, 102, 29);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 7]);
    ctx.beginPath();
    Q.ell(ctx, cx, cy, 88, 24);
    ctx.stroke();
    ctx.beginPath();
    Q.ell(ctx, cx, cy, 60, 16);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffd3e0';
    ctx.beginPath();
    Q.ell(ctx, cx, cy, 34, 9);
    ctx.fill();
    // 手前のふち
    ctx.fillStyle = '#f2c38d';
    ctx.fillRect(-10, f - 3, Q.W + 20, 5);
    const ag = ctx.createLinearGradient(0, f, 0, L.apronBottom);
    ag.addColorStop(0, '#c88d4f');
    ag.addColorStop(1, '#a86f38');
    ctx.fillStyle = ag;
    ctx.fillRect(-10, f + 2, Q.W + 20, L.apronBottom - f - 2);
    ctx.fillStyle = 'rgba(80,45,15,0.35)';
    ctx.fillRect(-10, L.apronBottom - 4, Q.W + 20, 4);
    // あし
    for (const lx of [96, Q.W - 146]) {
      const lg = ctx.createLinearGradient(lx, 0, lx + 50, 0);
      lg.addColorStop(0, '#b77a3e');
      lg.addColorStop(0.5, '#d39a5c');
      lg.addColorStop(1, '#a56a30');
      ctx.fillStyle = lg;
      Q.roundRectPath(ctx, lx, L.apronBottom - 2, 50, Q.H - L.apronBottom + 20, 8);
      ctx.fill();
    }
  }

  function drawFloor(ctx, rs) {
    ctx.setTransform(rs, 0, 0, rs, 0, 0);
    const top = L.floorTop;
    ctx.fillStyle = '#f8eedd';
    ctx.fillRect(0, top, Q.W, Q.H - top);
    const vp = { x: 700, y: 300 };
    const rows = [top, 874, 902, 938, 984, 1040];
    const xs = [];
    for (let i = -6; i <= 20; i++) xs.push(-400 + i * 120);
    for (let r = 0; r < rows.length - 1; r++) {
      const y0 = rows[r], y1 = rows[r + 1];
      const k0 = (y0 - vp.y) / (Q.H - vp.y), k1 = (y1 - vp.y) / (Q.H - vp.y);
      for (let i = 0; i < xs.length - 1; i++) {
        if ((i + r) % 2) continue;
        const a = xs[i], bb = xs[i + 1];
        ctx.fillStyle = '#d9efe3';
        ctx.beginPath();
        ctx.moveTo(vp.x + (a - vp.x) * k0, y0);
        ctx.lineTo(vp.x + (bb - vp.x) * k0, y0);
        ctx.lineTo(vp.x + (bb - vp.x) * k1, y1);
        ctx.lineTo(vp.x + (a - vp.x) * k1, y1);
        ctx.closePath();
        ctx.fill();
      }
    }
    const sg = ctx.createLinearGradient(0, top, 0, top + 70);
    sg.addColorStop(0, 'rgba(70,40,20,0.35)');
    sg.addColorStop(1, 'rgba(70,40,20,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, top, Q.W, 70);
  }

  // ---------- 昼と夜 ----------
  // p: 0..1 （0=朝）
  const KEYS = [
    [0.0, 0.55, 0.55],
    [0.06, 1.0, 0.05],
    [0.47, 1.0, 0.05],
    [0.55, 0.7, 0.95],
    [0.62, 0.16, 0.25],
    [0.9, 0.16, 0.15],
    [0.96, 0.5, 0.7],
    [1.0, 0.55, 0.55],
  ];
  SC.dayInfo = function (p) {
    p = ((p % 1) + 1) % 1;
    for (let i = 0; i < KEYS.length - 1; i++) {
      const a = KEYS[i], b = KEYS[i + 1];
      if (p >= a[0] && p <= b[0]) {
        const t = Q.easeInOut((p - a[0]) / (b[0] - a[0]));
        return { light: Q.lerp(a[1], b[1], t), warm: Q.lerp(a[2], b[2], t), p };
      }
    }
    return { light: 1, warm: 0, p };
  };

  // ---------- まどの外 ----------
  const OUT = (SC.out = {
    clouds: [],
    stars: [],
    birds: [],
    cow: { x: 210, dir: 1, step: 0, wait: 0 },
    peek: { t: 0, on: false, dur: 3.2 },
    birdTimer: 12,
  });
  (function () {
    const r = Q.seeded(3);
    for (let i = 0; i < 4; i++) OUT.clouds.push({ x: r() * 420 - 40, y: 40 + r() * 110, s: 0.6 + r() * 0.6, v: 4 + r() * 5 });
    for (let i = 0; i < 36; i++) OUT.stars.push({ x: r() * L.win.w, y: r() * L.win.h * 0.62, r: 0.8 + r() * 1.8, ph: r() * 6 });
  })();

  SC.updateOutside = function (dt, S) {
    for (const c of OUT.clouds) {
      c.x += c.v * dt;
      if (c.x > L.win.w + 80) {
        c.x = -110;
        c.y = 40 + Math.random() * 110;
      }
    }
    // とり
    OUT.birdTimer -= dt;
    if (OUT.birdTimer <= 0) {
      OUT.birdTimer = Q.rand(14, 26);
      SC.spawnBird(false);
    }
    for (const b of OUT.birds) {
      b.x += b.vx * dt;
      b.y += Math.sin(S.t * 2 + b.ph) * 6 * dt;
      b.flap += dt * 10;
    }
    OUT.birds = OUT.birds.filter((b) => b.x > -60 && b.x < L.win.w + 60);
    // うし（遠く）
    const cow = OUT.cow;
    if (cow.wait > 0) cow.wait -= dt;
    else {
      cow.x += cow.dir * 7 * dt;
      cow.step += dt * 4;
      if (cow.x > 290 || cow.x < 120) {
        cow.dir *= -1;
        cow.wait = Q.rand(2, 6);
      }
      if (Math.random() < dt * 0.08) cow.wait = Q.rand(2, 5);
    }
    // ぬっと顔を出すうし
    const pk = OUT.peek;
    if (pk.on) {
      pk.t += dt;
      if (pk.t > pk.dur) pk.on = false;
    }
  };
  SC.spawnBird = function (sound) {
    const dir = Math.random() < 0.5 ? 1 : -1;
    const n = Q.randi(1, 3);
    for (let i = 0; i < n; i++)
      OUT.birds.push({
        x: dir > 0 ? -30 - i * 34 : L.win.w + 30 + i * 34,
        y: 50 + Math.random() * 90 + i * 12,
        vx: dir * Q.rand(60, 90),
        flap: Math.random() * 6,
        ph: Math.random() * 6,
      });
    if (sound) Q.audio.chirp();
  };
  SC.cowPeek = function () {
    if (OUT.peek.on) return false;
    OUT.peek.on = true;
    OUT.peek.t = 0;
    setTimeout(() => Q.audio.moo(), 500);
    return true;
  };

  function cloud(ctx, x, y, s, col) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, 22 * s, 0, Math.PI * 2);
    ctx.arc(x + 26 * s, y - 12 * s, 26 * s, 0, Math.PI * 2);
    ctx.arc(x + 56 * s, y, 22 * s, 0, Math.PI * 2);
    ctx.arc(x + 28 * s, y + 6 * s, 22 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  function smallCow(ctx, x, y, dir, step, dark) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1);
    const body = Q.mix([255, 255, 255], [70, 80, 120], dark);
    const spot = Q.mix([60, 50, 50], [30, 30, 60], dark);
    ctx.strokeStyle = Q.rgba(spot);
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const lx = -12 + i * 8;
      ctx.beginPath();
      ctx.moveTo(lx, -6);
      ctx.lineTo(lx + Math.sin(step + i * 1.6) * 2, 4);
      ctx.stroke();
    }
    ctx.fillStyle = Q.rgba(body);
    ctx.beginPath();
    Q.ell(ctx, 0, -10, 18, 9);
    ctx.fill();
    ctx.fillStyle = Q.rgba(spot);
    ctx.beginPath();
    Q.ell(ctx, -5, -12, 6, 4);
    Q.ell(ctx, 8, -8, 4, 3);
    ctx.fill();
    ctx.fillStyle = Q.rgba(body);
    ctx.beginPath();
    Q.ell(ctx, 19, -14, 7, 6);
    ctx.fill();
    ctx.fillStyle = Q.rgba(Q.mix([255, 170, 180], [90, 80, 120], dark));
    ctx.beginPath();
    Q.ell(ctx, 23, -12, 4, 3.5);
    ctx.fill();
    ctx.restore();
  }

  function bigCow(ctx, cx, cy, t, mooing) {
    // ぬっとのぞく、うしの顔
    ctx.save();
    ctx.translate(cx, cy);
    const tilt = Math.sin(t * 2.2) * 0.06;
    ctx.rotate(tilt);
    // みみ
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      Q.ell(ctx, s * 92, -40, 38, 18, s * 0.35);
      ctx.fill();
      ctx.fillStyle = '#ffc2cf';
      ctx.beginPath();
      Q.ell(ctx, s * 94, -40, 26, 10, s * 0.35);
      ctx.fill();
      // つの
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath();
      ctx.moveTo(s * 40, -78);
      ctx.quadraticCurveTo(s * 58, -118, s * 70, -112);
      ctx.quadraticCurveTo(s * 64, -90, s * 56, -70);
      ctx.closePath();
      ctx.fill();
    }
    // かお
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    Q.ell(ctx, 0, 0, 82, 92);
    ctx.fill();
    ctx.fillStyle = '#4a3c3c';
    ctx.beginPath();
    Q.ell(ctx, -40, -30, 34, 40, 0.3);
    ctx.fill();
    ctx.beginPath();
    Q.ell(ctx, 50, -62, 20, 16, -0.4);
    ctx.fill();
    // め
    const blink = (t % 2.4) > 2.25;
    for (const s of [-1, 1]) {
      if (blink) {
        ctx.strokeStyle = '#222';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(s * 32, -16, 10, 0.2, Math.PI - 0.2);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#222';
        ctx.beginPath();
        Q.ell(ctx, s * 32, -16, 10, 13);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(s * 32 - 3, -21, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // ほっぺ
    ctx.fillStyle = 'rgba(255,150,170,0.45)';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      Q.ell(ctx, s * 56, 14, 14, 9);
      ctx.fill();
    }
    // はな
    ctx.fillStyle = '#ffb3c3';
    ctx.beginPath();
    Q.ell(ctx, 0, 48, 64, 40);
    ctx.fill();
    ctx.fillStyle = '#d9788f';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      Q.ell(ctx, s * 22, 42, 8, 11);
      ctx.fill();
    }
    if (mooing) {
      ctx.fillStyle = '#9b4a5c';
      ctx.beginPath();
      Q.ell(ctx, 0, 72, 20, 10 + Math.sin(t * 20) * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#c4607a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 62, 14, 0.3, Math.PI - 0.3);
      ctx.stroke();
    }
    ctx.restore();
  }

  SC.drawOutside = function (ctx, S, day) {
    const w = L.win;
    ctx.save();
    ctx.beginPath();
    ctx.rect(w.x, w.y, w.w, w.h);
    ctx.clip();
    ctx.translate(w.x, w.y);
    const n = 1 - Q.clamp((day.light - 0.16) / 0.84, 0, 1); // 0=昼 1=夜
    const top = Q.mix(Q.mix([110, 196, 245], [34, 40, 100], n), [250, 130, 140], day.warm * 0.85);
    const bot = Q.mix(Q.mix([205, 238, 255], [70, 70, 140], n), [255, 200, 120], day.warm * 0.9);
    const g = ctx.createLinearGradient(0, 0, 0, w.h);
    g.addColorStop(0, Q.rgba(top));
    g.addColorStop(1, Q.rgba(bot));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w.w, w.h);
    // ほし
    if (n > 0.2) {
      for (const s of OUT.stars) {
        const a = (n - 0.2) * 1.25 * (0.5 + 0.5 * Math.sin(S.t * 2 + s.ph));
        ctx.fillStyle = 'rgba(255,250,210,' + a.toFixed(3) + ')';
        Q.sparklePath(ctx, s.x, s.y, s.r * 2.4);
        ctx.fill();
      }
    }
    // たいよう / つき
    const p = day.p;
    if (p < 0.62 || p >= 0.94) {
      const kk = Q.clamp(p >= 0.94 ? (p - 0.94) / 0.68 : (p + 0.06) / 0.68, 0, 1);
      const sx = Q.lerp(-20, w.w + 20, kk);
      const sy = w.h * 0.75 - Math.sin(kk * Math.PI) * w.h * 0.62;
      const sc = Q.mix([255, 236, 120], [255, 150, 80], day.warm);
      const glow = ctx.createRadialGradient(sx, sy, 10, sx, sy, 70);
      glow.addColorStop(0, Q.rgba(sc, 0.55));
      glow.addColorStop(1, Q.rgba(sc, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sx, sy, 70, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = Q.rgba(sc);
      ctx.beginPath();
      ctx.arc(sx, sy, 26, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const k = (p - 0.62) / 0.32;
      const mx = Q.lerp(20, w.w - 20, k);
      const my = w.h * 0.62 - Math.sin(k * Math.PI) * w.h * 0.45;
      const glow = ctx.createRadialGradient(mx, my, 10, mx, my, 60);
      glow.addColorStop(0, 'rgba(255,250,200,0.35)');
      glow.addColorStop(1, 'rgba(255,250,200,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(mx, my, 60, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff6c8';
      ctx.beginPath();
      ctx.arc(mx, my, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = Q.rgba(top);
      ctx.beginPath();
      ctx.arc(mx + 10, my - 6, 19, 0, Math.PI * 2);
      ctx.fill();
    }
    // くも
    const cc = Q.mix(Q.mix([255, 255, 255], [90, 95, 150], n), [255, 210, 190], day.warm * 0.5);
    for (const c of OUT.clouds) cloud(ctx, c.x, c.y, c.s, Q.rgba(cc, 0.92));
    // おか
    const far = Q.mix([150, 214, 140], [40, 60, 90], n * 0.85);
    const near = Q.mix([110, 190, 105], [30, 50, 75], n * 0.85);
    ctx.fillStyle = Q.rgba(far);
    ctx.beginPath();
    ctx.moveTo(0, w.h);
    ctx.lineTo(0, 210);
    ctx.quadraticCurveTo(90, 170, 180, 205);
    ctx.quadraticCurveTo(260, 180, w.w, 200);
    ctx.lineTo(w.w, w.h);
    ctx.fill();
    // き
    ctx.fillStyle = Q.rgba(Q.mix([140, 95, 60], [40, 35, 60], n * 0.8));
    ctx.fillRect(66, 178, 8, 34);
    ctx.fillStyle = Q.rgba(Q.mix([90, 170, 90], [30, 50, 70], n * 0.85));
    ctx.beginPath();
    ctx.arc(70, 168, 24, 0, Math.PI * 2);
    ctx.arc(54, 182, 16, 0, Math.PI * 2);
    ctx.arc(88, 182, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = Q.rgba(near);
    ctx.beginPath();
    ctx.moveTo(0, w.h);
    ctx.lineTo(0, 250);
    ctx.quadraticCurveTo(140, 222, w.w, 246);
    ctx.lineTo(w.w, w.h);
    ctx.fill();
    // さく
    ctx.strokeStyle = Q.rgba(Q.mix([255, 245, 225], [80, 80, 110], n * 0.8));
    ctx.lineWidth = 4;
    for (let x = 8; x < w.w; x += 26) {
      ctx.beginPath();
      ctx.moveTo(x, 290);
      ctx.lineTo(x, 268);
      ctx.stroke();
    }
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 274);
    ctx.lineTo(w.w, 274);
    ctx.moveTo(0, 284);
    ctx.lineTo(w.w, 284);
    ctx.stroke();
    // うし
    smallCow(ctx, OUT.cow.x, 238, OUT.cow.dir, OUT.cow.step, n * 0.8);
    // とり
    ctx.strokeStyle = Q.rgba(Q.mix([70, 70, 90], [200, 200, 230], n));
    ctx.lineWidth = 2.5;
    for (const b of OUT.birds) {
      const f = Math.sin(b.flap) * 6;
      ctx.beginPath();
      ctx.moveTo(b.x - 10, b.y - f);
      ctx.quadraticCurveTo(b.x - 5, b.y - 6, b.x, b.y);
      ctx.quadraticCurveTo(b.x + 5, b.y - 6, b.x + 10, b.y - f);
      ctx.stroke();
    }
    // のぞくうし
    const pk = OUT.peek;
    if (pk.on) {
      const t = pk.t;
      let k;
      if (t < 0.6) k = Q.easeOutBack(t / 0.6);
      else if (t > pk.dur - 0.5) k = 1 - Q.easeInOut((t - (pk.dur - 0.5)) / 0.5);
      else k = 1;
      const cy = w.h + 110 - k * 255;
      bigCow(ctx, w.w * 0.5, cy, t, t > 0.5 && t < 1.9);
    }
    ctx.restore();
  };

  // ---------- ランプと夜のおおい ----------
  SC.drawLamp = function (ctx, on, S) {
    const x = L.lampX;
    ctx.strokeStyle = '#8a6a4a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 34);
    ctx.stroke();
    if (on > 0.01) {
      const gl = ctx.createRadialGradient(x, 82, 4, x, 82, 46);
      gl.addColorStop(0, 'rgba(255,240,190,' + (0.9 * on).toFixed(3) + ')');
      gl.addColorStop(1, 'rgba(255,220,150,0)');
      ctx.fillStyle = gl;
      ctx.beginPath();
      ctx.arc(x, 82, 46, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = Q.rgba(Q.mix([255, 246, 220], [255, 250, 190], on));
    ctx.beginPath();
    ctx.arc(x, 80, 13, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createLinearGradient(x - 62, 0, x + 62, 0);
    g.addColorStop(0, '#8fd3c0');
    g.addColorStop(0.45, '#b8eadb');
    g.addColorStop(1, '#78c1ad');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - 16, 32);
    ctx.lineTo(x + 16, 32);
    ctx.quadraticCurveTo(x + 30, 40, x + 62, 80);
    ctx.lineTo(x - 62, 80);
    ctx.quadraticCurveTo(x - 30, 40, x - 16, 32);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.arc(x + i * 22, 74, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  SC.drawNight = function (ctx, day, lampOn) {
    const dark = (1 - day.light) * 0.4;
    if (day.warm > 0.05) {
      ctx.fillStyle = 'rgba(255,140,70,' + (day.warm * 0.1).toFixed(3) + ')';
      ctx.fillRect(-50, -50, Q.W + 100, Q.H + 100);
    }
    if (dark > 0.01) {
      ctx.fillStyle = 'rgba(22,26,78,' + dark.toFixed(3) + ')';
      ctx.fillRect(-50, -50, Q.W + 100, Q.H + 100);
    }
    if (lampOn > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(L.lampX, 90, 20, L.lampX, 520, 720);
      g.addColorStop(0, 'rgba(255,205,130,' + (0.4 * lampOn).toFixed(3) + ')');
      g.addColorStop(0.5, 'rgba(255,175,95,' + (0.16 * lampOn).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255,170,90,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-50, -50, Q.W + 100, Q.H + 100);
      ctx.restore();
    }
  };
})();
