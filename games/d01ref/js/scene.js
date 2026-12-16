'use strict';
/* 舞台：幼稚園の工作机と窓（背景レイヤー・景色・カーテン・オーブン・マーカー） */
(function () {
  const S = (G.Scene = {});
  let L = null;
  let layers = {};

  // ---------------------------------------------------------------- layout
  S.layout = function (W, H, dpr) {
    L = G.L = { W, H, dpr };
    L.win = { x0: W * 0.135, x1: W * 0.865, y0: H * 0.055, y1: H * 0.445 };
    L.F = Math.max(8, W * 0.0105);
    const mid = (L.win.x0 + L.win.x1) / 2;
    L.mid = mid;
    L.panes = [
      { x0: L.win.x0, x1: mid - L.F * 0.8, y0: L.win.y0, y1: L.win.y1 },
      { x0: mid + L.F * 0.8, x1: L.win.x1, y0: L.win.y0, y1: L.win.y1 },
    ];
    L.rodY = L.win.y0 + H * 0.028;
    L.rodR = Math.max(4, H * 0.0072);
    L.rodX0 = L.win.x0 - W * 0.012;
    L.rodX1 = L.win.x1 + W * 0.012;
    L.railY = L.win.y0 - L.F - H * 0.028;
    L.sillY = L.win.y1 + L.F;
    L.sillH = H * 0.02;
    L.tableY = L.sillY + L.sillH + H * 0.012;
    L.sheet = { x: W * 0.2, y: H * 0.548, w: W * 0.45, h: H * 0.415 };
    L.markers = { x: W * 0.016, y: H * 0.555, w: W * 0.155, h: H * 0.41 };
    L.oven = { x: W * 0.69, y: H * 0.505, w: W * 0.29, h: H * 0.3 };
    const o = L.oven;
    L.door = { x: o.x + o.w * 0.035, y: o.y + o.h * 0.085, w: o.w * 0.665, h: o.h * 0.8 };
    const d = L.door;
    L.glass = { x: d.x + d.w * 0.07, y: d.y + d.h * 0.24, w: d.w * 0.86, h: d.h * 0.68 };
    L.opening = { x: d.x + d.w * 0.045, y: d.y + d.h * 0.06, w: d.w * 0.91, h: d.h * 0.9 };
    L.hingeY = d.y + d.h;
    L.present = { x: L.sheet.x + L.sheet.w / 2, y: L.sheet.y + L.sheet.h * 0.48 };
    L.markerRowH = L.markers.h / G.PALETTE.length;
    L.portrait = H > W;
    buildLayers();
    return L;
  };

  // 窓の光が机に落ちる位置（窓の点 → 机の点）
  S.project = function (gx, gy) {
    const w = L.win;
    const u = (gx - w.x0) / (w.x1 - w.x0);
    const v = (gy - w.y0) / (w.y1 - w.y0);
    const k = 1 - v;
    const yN = L.tableY + L.H * 0.012;
    const yF = L.tableY + (L.H - L.tableY) * 0.72;
    const y = G.lerp(yF, yN, v);
    const xl = w.x0 - L.W * 0.1 * k + L.W * 0.06 * k;
    const xr = w.x1 + L.W * 0.1 * k + L.W * 0.06 * k;
    return { x: G.lerp(xl, xr, u), y, k };
  };

  // ---------------------------------------------------------------- static layers
  function buildLayers() {
    layers = {};
    buildOutside();
    buildClouds();
    buildBranch();
    buildGlassFx();
    buildWall();
    buildCurtains();
    buildTable();
    buildSun();
    layers.glint = G.makeGlint(Math.round(64 * L.dpr));
  }
  S.layers = () => layers;

  function ctx2(c) {
    const g = c.getContext('2d');
    g.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    return g;
  }

  function buildOutside() {
    const w = L.win;
    const ww = w.x1 - w.x0, wh = w.y1 - w.y0;
    const c = G.canvas(ww * L.dpr, wh * L.dpr);
    const g = ctx2(c);
    // 空
    const sky = g.createLinearGradient(0, 0, 0, wh);
    sky.addColorStop(0, '#5fa9ea');
    sky.addColorStop(0.45, '#8cc6f1');
    sky.addColorStop(0.78, '#cfe8f8');
    sky.addColorStop(1, '#e6f3fb');
    g.fillStyle = sky;
    g.fillRect(0, 0, ww, wh);
    // 太陽のにじみ（左上）
    const sg = g.createRadialGradient(-ww * 0.04, -wh * 0.2, 0, -ww * 0.04, -wh * 0.2, ww * 0.42);
    sg.addColorStop(0, 'rgba(255,252,236,0.9)');
    sg.addColorStop(0.3, 'rgba(255,250,232,0.35)');
    sg.addColorStop(1, 'rgba(255,250,232,0)');
    g.fillStyle = sg;
    g.fillRect(0, 0, ww, wh);

    const hor = wh * 0.72;
    const r = G.rng(7);
    // 遠くの山
    g.beginPath();
    g.moveTo(0, wh);
    for (let x = 0; x <= ww + 4; x += 4) {
      const y = hor - wh * 0.03 - wh * 0.09 * G.fbm(x * 0.0035 + 3, 1.7, 3);
      g.lineTo(x, y);
    }
    g.lineTo(ww, wh);
    g.closePath();
    const hg = g.createLinearGradient(0, hor - wh * 0.12, 0, hor + wh * 0.05);
    hg.addColorStop(0, 'rgba(160,196,190,1)');
    hg.addColorStop(1, 'rgba(176,206,200,1)');
    g.fillStyle = hg;
    g.fill();

    // 家の屋根
    const houses = [0.08, 0.27, 0.46, 0.63, 0.83];
    const roofCols = ['#c9775d', '#6d84a3', '#b9845a', '#8a9db5', '#c46a5a'];
    houses.forEach((hx, i) => {
      const x = hx * ww + (r() - 0.5) * ww * 0.04;
      const bw = ww * (0.07 + r() * 0.04);
      const bh = wh * (0.07 + r() * 0.04);
      const by = hor + wh * 0.02;
      g.fillStyle = '#efe7da';
      g.fillRect(x, by - bh, bw, bh + wh * 0.1);
      g.fillStyle = 'rgba(0,0,0,0.06)';
      g.fillRect(x + bw * 0.6, by - bh, bw * 0.4, bh + wh * 0.1);
      // 窓
      g.fillStyle = 'rgba(120,150,175,0.55)';
      g.fillRect(x + bw * 0.18, by - bh * 0.62, bw * 0.16, bh * 0.22);
      g.fillRect(x + bw * 0.52, by - bh * 0.62, bw * 0.16, bh * 0.22);
      // 屋根
      g.fillStyle = roofCols[i];
      g.beginPath();
      g.moveTo(x - bw * 0.08, by - bh);
      g.lineTo(x + bw * 0.5, by - bh - wh * 0.06);
      g.lineTo(x + bw * 1.08, by - bh);
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.18)';
      g.beginPath();
      g.moveTo(x - bw * 0.08, by - bh);
      g.lineTo(x + bw * 0.5, by - bh - wh * 0.06);
      g.lineTo(x + bw * 0.5, by - bh - wh * 0.045);
      g.lineTo(x + bw * 0.02, by - bh);
      g.closePath();
      g.fill();
    });

    // 木々（まるい樹冠）
    const greens = [[96, 160, 74], [82, 146, 64], [118, 176, 84], [70, 130, 58], [132, 186, 96]];
    for (let i = 0; i < 170; i++) {
      const x = r() * (ww + 40) - 20;
      const baseY = hor + wh * 0.06 + r() * wh * 0.16;
      const rad = (wh * 0.045 + r() * wh * 0.05) * (0.7 + 0.6 * (baseY - hor) / (wh * 0.22));
      if (r() < 0.35 && Math.abs(x / ww - 0.5) < 0.12) continue;
      const col = greens[Math.floor(r() * greens.length)];
      const rg = g.createRadialGradient(x - rad * 0.35, baseY - rad * 0.4, rad * 0.1, x, baseY, rad);
      rg.addColorStop(0, G.rgb(G.mix3(col, [220, 240, 170], 0.35)));
      rg.addColorStop(0.6, G.rgb(col));
      rg.addColorStop(1, G.rgb(G.shade(col, 0.78)));
      g.fillStyle = rg;
      g.beginPath();
      g.arc(x, baseY, rad, 0, Math.PI * 2);
      g.fill();
    }
    // かすみ
    const haze = g.createLinearGradient(0, hor - wh * 0.1, 0, wh);
    haze.addColorStop(0, 'rgba(230,242,250,0.0)');
    haze.addColorStop(0.5, 'rgba(230,242,250,0.18)');
    haze.addColorStop(1, 'rgba(230,242,250,0.05)');
    g.fillStyle = haze;
    g.fillRect(0, hor - wh * 0.1, ww, wh);

    // 園庭のフェンス
    const fy = wh * 0.935;
    g.fillStyle = 'rgba(95,140,80,0.95)';
    for (let x = -10; x < ww + 20; x += wh * 0.035) {
      g.beginPath();
      g.arc(x, fy + wh * 0.02, wh * 0.035 + G.noise1(x * 0.05) * wh * 0.015, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#f4f1ea';
    g.fillRect(0, fy - wh * 0.012, ww, wh * 0.012);
    for (let x = 6; x < ww; x += ww * 0.045) {
      g.fillRect(x, fy - wh * 0.03, wh * 0.008, wh * 0.08);
    }
    g.fillStyle = 'rgba(0,0,0,0.06)';
    g.fillRect(0, fy, ww, wh * 0.004);
    layers.outside = c;
  }

  function buildClouds() {
    layers.clouds = [];
    const r = G.rng(31);
    const ww = L.win.x1 - L.win.x0, wh = L.win.y1 - L.win.y0;
    for (let k = 0; k < 4; k++) {
      const cw = ww * (0.22 + r() * 0.12), ch = wh * (0.18 + r() * 0.08);
      const c = G.canvas(cw * L.dpr, ch * L.dpr);
      const g = ctx2(c);
      const n = 16;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const x = cw * (0.12 + 0.76 * t) + (r() - 0.5) * cw * 0.05;
        const top = Math.sin(Math.PI * t);
        const rad = ch * (0.18 + 0.2 * top + r() * 0.08);
        const y = ch * 0.72 - top * ch * 0.22 - r() * ch * 0.1;
        const rg = g.createRadialGradient(x, y, 0, x, y, rad);
        rg.addColorStop(0, 'rgba(255,255,255,0.95)');
        rg.addColorStop(0.55, 'rgba(255,255,255,0.75)');
        rg.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = rg;
        g.beginPath();
        g.arc(x, y, rad, 0, Math.PI * 2);
        g.fill();
      }
      g.globalCompositeOperation = 'source-atop';
      const sh = g.createLinearGradient(0, ch * 0.3, 0, ch);
      sh.addColorStop(0, 'rgba(190,205,225,0)');
      sh.addColorStop(1, 'rgba(165,182,208,0.6)');
      g.fillStyle = sh;
      g.fillRect(0, 0, cw, ch);
      layers.clouds.push({
        c, w: cw, h: ch,
        x: r() * ww, y: wh * (0.04 + r() * 0.36),
        v: ww * (0.004 + r() * 0.006),
      });
    }
  }

  function makeLeafCluster(size, seed) {
    const c = G.canvas(size * L.dpr, size * L.dpr);
    const g = ctx2(c);
    const r = G.rng(seed);
    const n = 15;
    const cols = [[112, 176, 58], [138, 196, 72], [92, 152, 48], [160, 206, 92], [124, 184, 66]];
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const d = r() * size * 0.3;
      const x = size / 2 + Math.cos(a) * d;
      const y = size / 2 + Math.sin(a) * d;
      const lw = size * (0.1 + r() * 0.05), lh = lw * 0.48;
      const col = cols[Math.floor(r() * cols.length)];
      g.save();
      g.translate(x, y);
      g.rotate(a + (r() - 0.5) * 1.2);
      const lg = g.createLinearGradient(0, -lh, 0, lh);
      lg.addColorStop(0, G.rgb(G.mix3(col, [235, 250, 170], 0.3)));
      lg.addColorStop(1, G.rgb(G.shade(col, 0.82)));
      g.fillStyle = lg;
      g.beginPath();
      g.moveTo(-lw, 0);
      g.quadraticCurveTo(0, -lh * 1.3, lw, 0);
      g.quadraticCurveTo(0, lh * 1.3, -lw, 0);
      g.fill();
      g.strokeStyle = 'rgba(60,100,30,0.35)';
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(-lw * 0.9, 0);
      g.lineTo(lw * 0.9, 0);
      g.stroke();
      g.restore();
    }
    return c;
  }

  function buildBranch() {
    const w = L.win;
    const ww = w.x1 - w.x0, wh = w.y1 - w.y0;
    const ax = ww + L.W * 0.01, ay = wh * 0.05;
    const pts = [
      [ax, ay],
      [ww * 0.92, wh * 0.14],
      [ww * 0.84, wh * 0.26],
      [ww * 0.76, wh * 0.33],
    ];
    const twigs = [
      { from: 1, to: [ww * 0.9, wh * 0.03] },
      { from: 2, to: [ww * 0.8, wh * 0.17] },
      { from: 2, to: [ww * 0.87, wh * 0.38] },
    ];
    const size = L.W * 0.075;
    const clusters = [];
    const spots = [
      [ww * 0.9, wh * 0.03, 1.0], [ww * 0.8, wh * 0.17, 0.9], [ww * 0.87, wh * 0.38, 1.0],
      [ww * 0.76, wh * 0.33, 1.1], [ww * 0.95, wh * 0.2, 0.9], [ww * 0.985, wh * 0.0, 1.0],
    ];
    spots.forEach((s, i) => clusters.push({ x: s[0], y: s[1], s: s[2], c: makeLeafCluster(size, 50 + i * 7), size }));
    layers.branch = { ax, ay, pts, twigs, clusters, perch: [ww * 0.835, wh * 0.262] };
  }

  function buildGlassFx() {
    const w = L.win;
    const ww = w.x1 - w.x0, wh = w.y1 - w.y0;
    const c = G.canvas(ww * L.dpr, wh * L.dpr);
    const g = ctx2(c);
    const band = (x, wdt, a) => {
      g.save();
      g.translate(x, 0);
      g.transform(1, 0, -0.55, 1, 0, 0);
      const lg = g.createLinearGradient(0, 0, wdt, 0);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.5, 'rgba(255,255,255,' + a + ')');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = lg;
      g.fillRect(0, 0, wdt, wh);
      g.restore();
    };
    band(ww * 0.22, ww * 0.06, 0.09);
    band(ww * 0.3, ww * 0.025, 0.07);
    band(ww * 0.74, ww * 0.05, 0.07);
    const vg = g.createLinearGradient(0, 0, 0, wh);
    vg.addColorStop(0, 'rgba(255,255,255,0.0)');
    vg.addColorStop(1, 'rgba(255,255,255,0.06)');
    g.fillStyle = vg;
    g.fillRect(0, 0, ww, wh);
    layers.glassFx = c;
  }

  function noiseTile(size, amp, seed) {
    const c = G.canvas(size, size);
    const g = c.getContext('2d');
    const id = g.createImageData(size, size);
    const r = G.rng(seed);
    for (let i = 0; i < size * size; i++) {
      const v = r();
      const on = v > 0.5 ? 255 : 0;
      id.data[i * 4] = on;
      id.data[i * 4 + 1] = on;
      id.data[i * 4 + 2] = on;
      id.data[i * 4 + 3] = Math.floor(Math.abs(v - 0.5) * 2 * amp);
    }
    g.putImageData(id, 0, 0);
    return c;
  }

  function cyl(g, x, y, w, h, cols, vertical) {
    // 円柱っぽいグラデーション
    const lg = vertical ? g.createLinearGradient(x, 0, x + w, 0) : g.createLinearGradient(0, y, 0, y + h);
    const n = cols.length;
    cols.forEach((c, i) => lg.addColorStop(i / (n - 1), c));
    g.fillStyle = lg;
    g.fillRect(x, y, w, h);
  }

  function buildWall() {
    const W = L.W, H = L.H;
    const hgt = L.tableY + 6;
    const c = G.canvas(W * L.dpr, hgt * L.dpr);
    const g = ctx2(c);
    const wg = g.createLinearGradient(0, 0, 0, hgt);
    wg.addColorStop(0, '#f2ece2');
    wg.addColorStop(0.6, '#eee6d9');
    wg.addColorStop(1, '#e6dccc');
    g.fillStyle = wg;
    g.fillRect(0, 0, W, hgt);
    // 壁紙の質感
    const pat = g.createPattern(noiseTile(96, 10, 3), 'repeat');
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = pat;
    g.fillRect(0, 0, c.width, c.height);
    g.restore();
    // 窓まわりの明るさ（反射光）
    const w = L.win, F = L.F;
    const glow = g.createRadialGradient((w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2, 0, (w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2, W * 0.6);
    glow.addColorStop(0, 'rgba(255,253,245,0.35)');
    glow.addColorStop(1, 'rgba(255,253,245,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, W, hgt);
    // 端は少し暗く
    const vg = g.createLinearGradient(0, 0, W, 0);
    vg.addColorStop(0, 'rgba(120,100,70,0.08)');
    vg.addColorStop(0.15, 'rgba(120,100,70,0)');
    vg.addColorStop(0.85, 'rgba(120,100,70,0)');
    vg.addColorStop(1, 'rgba(120,100,70,0.08)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, hgt);

    // 窓の奥行き（額縁）
    const R = W * 0.012;
    const ox0 = w.x0 - F - R, ox1 = w.x1 + F + R, oy0 = w.y0 - F - R, oy1 = w.y1 + F;
    g.fillStyle = '#ddd4c5';
    g.fillRect(ox0, oy0, ox1 - ox0, oy1 - oy0);
    // 上の見込み（影）
    g.fillStyle = '#cfc5b5';
    g.beginPath();
    g.moveTo(ox0, oy0);
    g.lineTo(ox1, oy0);
    g.lineTo(ox1 - R, oy0 + R);
    g.lineTo(ox0 + R, oy0 + R);
    g.closePath();
    g.fill();
    // 左右の見込み
    let sg = g.createLinearGradient(ox0, 0, ox0 + R, 0);
    sg.addColorStop(0, '#e9e1d4');
    sg.addColorStop(1, '#d6ccbd');
    g.fillStyle = sg;
    g.beginPath();
    g.moveTo(ox0, oy0);
    g.lineTo(ox0 + R, oy0 + R);
    g.lineTo(ox0 + R, oy1);
    g.lineTo(ox0, oy1);
    g.closePath();
    g.fill();
    sg = g.createLinearGradient(ox1 - R, 0, ox1, 0);
    sg.addColorStop(0, '#d2c8b8');
    sg.addColorStop(1, '#e2d9cb');
    g.fillStyle = sg;
    g.beginPath();
    g.moveTo(ox1, oy0);
    g.lineTo(ox1 - R, oy0 + R);
    g.lineTo(ox1 - R, oy1);
    g.lineTo(ox1, oy1);
    g.closePath();
    g.fill();

    // アルミサッシ枠
    const fx0 = w.x0 - F, fx1 = w.x1 + F, fy0 = w.y0 - F, fy1 = w.y1 + F;
    const alu = (x, y, ww, hh, vertical, light) => {
      const cols = light
        ? ['#e9ebec', '#d6d9db', '#c4c8cb', '#b2b6ba']
        : ['#d9dcde', '#c6cacd', '#b5b9bd', '#a3a8ad'];
      cyl(g, x, y, ww, hh, cols, vertical);
    };
    alu(fx0, fy0, fx1 - fx0, F, false, true);
    alu(fx0, fy1 - F, fx1 - fx0, F, false, false);
    alu(fx0, fy0, F, fy1 - fy0, true, true);
    alu(fx1 - F, fy0, F, fy1 - fy0, true, false);
    // 障子（2枚の引き違い）
    const mid = L.mid;
    const st = F * 0.8;
    alu(mid - st, w.y0, st, w.y1 - w.y0, true, true);
    alu(mid, w.y0, st, w.y1 - w.y0, true, false);
    g.fillStyle = 'rgba(0,0,0,0.12)';
    g.fillRect(mid - 0.5, w.y0, 1, w.y1 - w.y0);
    // 内側の細い影
    g.strokeStyle = 'rgba(70,75,80,0.25)';
    g.lineWidth = 1;
    L.panes.forEach((p) => g.strokeRect(p.x0 - 0.5, p.y0 - 0.5, p.x1 - p.x0 + 1, p.y1 - p.y0 + 1));
    // ガラス部分を抜く
    g.save();
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = '#000';
    L.panes.forEach((p) => g.fillRect(p.x0, p.y0, p.x1 - p.x0, p.y1 - p.y0));
    g.restore();
    // クレセント錠
    const ly = (w.y0 + w.y1) / 2;
    g.fillStyle = '#b9bdc0';
    G.roundRect(g, mid - st * 1.1, ly - F * 0.9, st * 2.2, F * 1.8, 3);
    g.fill();
    g.fillStyle = '#e8eaeb';
    g.beginPath();
    g.arc(mid, ly, F * 0.55, Math.PI * 1.1, Math.PI * 1.9);
    g.lineTo(mid, ly);
    g.fill();

    // 窓台
    const sx0 = fx0 - W * 0.03, sx1 = fx1 + W * 0.03;
    const sy = L.sillY, sh = L.sillH;
    // 窓台の下の影
    const shd = g.createLinearGradient(0, sy + sh, 0, sy + sh + H * 0.03);
    shd.addColorStop(0, 'rgba(90,70,40,0.22)');
    shd.addColorStop(1, 'rgba(90,70,40,0)');
    g.fillStyle = shd;
    g.fillRect(sx0 - 10, sy + sh, sx1 - sx0 + 20, H * 0.03);
    const top = g.createLinearGradient(0, sy, 0, sy + sh * 0.55);
    top.addColorStop(0, '#f2ede4');
    top.addColorStop(1, '#fbf8f2');
    g.fillStyle = top;
    g.beginPath();
    g.moveTo(sx0 + W * 0.006, sy);
    g.lineTo(sx1 - W * 0.006, sy);
    g.lineTo(sx1, sy + sh * 0.55);
    g.lineTo(sx0, sy + sh * 0.55);
    g.closePath();
    g.fill();
    const front = g.createLinearGradient(0, sy + sh * 0.55, 0, sy + sh);
    front.addColorStop(0, '#e4ddd1');
    front.addColorStop(1, '#d3cabc');
    g.fillStyle = front;
    g.fillRect(sx0, sy + sh * 0.55, sx1 - sx0, sh * 0.45);
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.fillRect(sx0, sy + sh * 0.55, sx1 - sx0, 1);

    // カーテンレール
    const rx0 = w.x0 - W * 0.09, rx1 = w.x1 + W * 0.09;
    const ry = L.railY, rh = Math.max(5, H * 0.009);
    g.fillStyle = 'rgba(90,70,40,0.12)';
    g.fillRect(rx0, ry + rh, rx1 - rx0, rh * 0.8);
    cyl(g, rx0, ry, rx1 - rx0, rh, ['#ffffff', '#f1f0ec', '#d8d6d0', '#c4c1ba'], false);
    g.fillStyle = '#e8e6e1';
    G.roundRect(g, rx0 - 6, ry - 2, 10, rh + 4, 3);
    g.fill();
    G.roundRect(g, rx1 - 4, ry - 2, 10, rh + 4, 3);
    g.fill();

    // 宝石をつるす木の棒
    const rr = L.rodR, ry2 = L.rodY;
    // フック
    [L.rodX0 + W * 0.02, L.rodX1 - W * 0.02].forEach((hx) => {
      g.strokeStyle = '#9a8d78';
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(hx, w.y0 - 1);
      g.lineTo(hx, ry2 - rr * 0.2);
      g.arc(hx + rr * 0.9, ry2, rr * 0.9, Math.PI, Math.PI * 0.15, true);
      g.stroke();
    });
    g.fillStyle = 'rgba(60,45,25,0.18)';
    g.beginPath();
    g.ellipse((L.rodX0 + L.rodX1) / 2, ry2 + rr * 1.6, (L.rodX1 - L.rodX0) / 2, rr * 0.6, 0, 0, Math.PI * 2);
    g.fill();
    g.save();
    G.roundRect(g, L.rodX0, ry2 - rr, L.rodX1 - L.rodX0, rr * 2, rr);
    g.clip();
    cyl(g, L.rodX0, ry2 - rr, L.rodX1 - L.rodX0, rr * 2, ['#e9c995', '#d7ae73', '#b98a51', '#8c6438'], false);
    // 木目
    g.strokeStyle = 'rgba(110,70,30,0.18)';
    g.lineWidth = 0.8;
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      const yy = ry2 - rr + rr * 2 * (0.2 + 0.12 * i);
      g.moveTo(L.rodX0, yy);
      for (let x = L.rodX0; x < L.rodX1; x += 20) g.lineTo(x, yy + Math.sin(x * 0.02 + i) * 0.8);
      g.stroke();
    }
    g.restore();
    g.fillStyle = '#c99a5f';
    g.beginPath();
    g.ellipse(L.rodX0 + 1, ry2, rr * 0.35, rr, 0, 0, Math.PI * 2);
    g.ellipse(L.rodX1 - 1, ry2, rr * 0.35, rr, 0, 0, Math.PI * 2);
    g.fill();
    layers.wall = c;
  }

  function buildCurtain(flip) {
    const W = L.W, H = L.H;
    const cw = W * 0.095;
    const top = L.railY + 2, bot = L.sillY + H * 0.008;
    const ch = bot - top;
    const c = G.canvas(cw * L.dpr, ch * L.dpr);
    const g = ctx2(c);
    if (flip) {
      g.translate(cw, 0);
      g.scale(-1, 1);
    }
    const tie = ch * 0.6;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(cw, 0);
    g.bezierCurveTo(cw * 0.98, tie * 0.5, cw * 0.55, tie * 0.85, cw * 0.48, tie);
    g.bezierCurveTo(cw * 0.55, tie + (ch - tie) * 0.3, cw * 0.86, ch * 0.92, cw * 0.86, ch);
    g.lineTo(0, ch);
    g.closePath();
    g.save();
    g.clip();
    const lg = g.createLinearGradient(0, 0, cw, 0);
    const folds = 7;
    for (let i = 0; i <= folds * 2; i++) {
      const t = i / (folds * 2);
      const light = i % 2 === 0;
      lg.addColorStop(t, light ? '#fbf4dc' : '#e9dcb6');
    }
    g.fillStyle = lg;
    g.fillRect(0, 0, cw, ch);
    // 窓側の透け感
    const tg = g.createLinearGradient(cw * 0.4, 0, cw, 0);
    tg.addColorStop(0, 'rgba(255,250,230,0)');
    tg.addColorStop(1, 'rgba(255,252,238,0.5)');
    g.fillStyle = tg;
    g.fillRect(0, 0, cw, ch);
    const vg = g.createLinearGradient(0, 0, 0, ch);
    vg.addColorStop(0, 'rgba(120,100,60,0.12)');
    vg.addColorStop(0.1, 'rgba(120,100,60,0)');
    vg.addColorStop(0.9, 'rgba(120,100,60,0)');
    vg.addColorStop(1, 'rgba(120,100,60,0.12)');
    g.fillStyle = vg;
    g.fillRect(0, 0, cw, ch);
    g.restore();
    // タッセル
    g.fillStyle = '#d8c48e';
    G.roundRect(g, -2, tie - ch * 0.018, cw * 0.56, ch * 0.036, ch * 0.018);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(0, tie - ch * 0.016, cw * 0.5, ch * 0.008);
    return { c, w: cw, h: ch, top };
  }

  function buildCurtains() {
    layers.curtainL = buildCurtain(false);
    layers.curtainR = buildCurtain(true);
  }

  function buildTable() {
    const W = L.W, H = L.H;
    const y0 = L.tableY;
    const th = H - y0;
    // 1x 解像度で木目を作る
    const sw = Math.ceil(W / 1.5), sh = Math.ceil(th / 1.5);
    const sc = G.canvas(sw, sh);
    const sg = sc.getContext('2d');
    const id = sg.createImageData(sw, sh);
    const d = id.data;
    const base = [238, 216, 178];
    for (let y = 0; y < sh; y++) {
      const z = y / sh;
      const pz = 0.22 + z;
      const s = (1 / pz) * 5.0;
      for (let x = 0; x < sw; x++) {
        const wx = ((x / sw) - 0.5) / pz * 2.2;
        // 年輪のゆらぎ（板ごとに少し違う）
        const warp = 0.9 * G.fbm(wx * 0.55 + 4.0, s * 0.22, 4) + 0.25 * G.noise2(wx * 2.5, s * 0.8);
        const t = s * 1.15 + warp;
        const ring = t * 3.1 - Math.floor(t * 3.1);
        const line = Math.exp(-Math.pow((ring - 0.5) / 0.06, 2)) * (0.45 + 0.55 * G.noise2(wx * 0.9 + 11, s * 0.5));
        const late = G.smooth((ring - 0.2) / 0.3) * (1 - G.smooth((ring - 0.5) / 0.1));
        const fiber = G.noise2(wx * 55, s * 26);
        const blot = G.fbm(wx * 0.5, s * 0.18 + 9, 3);
        let k = 1 - 0.09 * line - 0.025 * late - 0.035 * (fiber - 0.5) - 0.07 * (blot - 0.5);
        k *= 0.94 + 0.08 * (1 - z);
        const i = (y * sw + x) * 4;
        d[i] = base[0] * k + 3 * line;
        d[i + 1] = base[1] * k - 2 * line;
        d[i + 2] = base[2] * k - 8 * line;
        d[i + 3] = 255;
      }
    }
    sg.putImageData(id, 0, 0);
    const c = G.canvas(W * L.dpr, (th + 4) * L.dpr);
    const g = ctx2(c);
    g.imageSmoothingQuality = 'high';
    g.drawImage(sc, 0, 2, W, th + 2);
    // 奥の影
    const ao = g.createLinearGradient(0, 0, 0, H * 0.06);
    ao.addColorStop(0, 'rgba(80,60,30,0.28)');
    ao.addColorStop(1, 'rgba(80,60,30,0)');
    g.fillStyle = ao;
    g.fillRect(0, 2, W, H * 0.06);
    // 天板のふち
    g.fillStyle = 'rgba(255,248,232,0.85)';
    g.fillRect(0, 0, W, 2.2);
    g.fillStyle = 'rgba(120,90,50,0.25)';
    g.fillRect(0, 2.2, W, 1);
    // 手前はほんのり暗く
    const fg = g.createLinearGradient(0, 0, 0, th + 4);
    fg.addColorStop(0, 'rgba(110,80,45,0.06)');
    fg.addColorStop(1, 'rgba(110,80,45,0.16)');
    g.fillStyle = fg;
    g.fillRect(0, 0, W, th + 4);
    layers.table = c;
    layers.tableY = y0 - 2;
  }

  function buildSun() {
    const W = L.W, H = L.H;
    const y0 = L.tableY;
    const th = H - y0;
    const k = 6;
    const sc = G.canvas(W / k, th / k);
    const g = sc.getContext('2d');
    g.scale(1 / k, 1 / k);
    g.translate(0, -y0);
    g.fillStyle = 'rgb(255,240,212)';
    const quad = (p) => {
      const a = S.project(p.x0, p.y0), b = S.project(p.x1, p.y0), cc = S.project(p.x1, p.y1), dd = S.project(p.x0, p.y1);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.lineTo(cc.x, cc.y);
      g.lineTo(dd.x, dd.y);
      g.closePath();
      g.fill();
    };
    L.panes.forEach(quad);
    // 棒の影
    g.globalCompositeOperation = 'destination-out';
    g.strokeStyle = 'rgba(0,0,0,0.6)';
    g.lineWidth = L.rodR * 2.2;
    const a = S.project(L.rodX0, L.rodY), b = S.project(L.rodX1, L.rodY);
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.stroke();
    const c = G.canvas(W * L.dpr, th * L.dpr);
    const g2 = c.getContext('2d');
    g2.imageSmoothingQuality = 'high';
    g2.drawImage(sc, 0, 0, c.width, c.height);
    layers.sun = c;
  }

  // ---------------------------------------------------------------- ambient (動き続ける世界)
  const amb = {
    t: 0,
    wind: 0,          // 窓の外とつるした宝石にかかる風
    breeze: null,
    nextBreeze: 7,
    sun: 1,
    sunDip: null,
    nextSunDip: 55,
    bird: null,
    nextBird: 22,
  };
  S.amb = amb;

  S.update = function (dt, calm) {
    amb.t += dt;
    const t = amb.t;
    // そよ風
    if (!amb.breeze) {
      amb.nextBreeze -= dt;
      if (amb.nextBreeze <= 0 && !calm) {
        amb.breeze = { t: 0, dur: G.rr(4.5, 7), amp: G.rr(0.6, 1.0) * (Math.random() < 0.5 ? -1 : 1) };
      }
    } else {
      const b = amb.breeze;
      b.t += dt;
      if (b.t > b.dur) {
        amb.breeze = null;
        amb.nextBreeze = G.rr(9, 18);
      }
    }
    let w = 0.12 * Math.sin(t * 0.37) + 0.08 * Math.sin(t * 0.91 + 1.3);
    if (amb.breeze) {
      const b = amb.breeze;
      w += b.amp * G.bump(b.t / b.dur) * (0.8 + 0.2 * Math.sin(b.t * 3.1));
    }
    amb.wind = w;
    // 雲が太陽にかかる
    if (!amb.sunDip) {
      amb.nextSunDip -= dt;
      if (amb.nextSunDip <= 0) amb.sunDip = { t: 0, dur: G.rr(7, 11) };
    } else {
      amb.sunDip.t += dt;
      if (amb.sunDip.t > amb.sunDip.dur) {
        amb.sunDip = null;
        amb.nextSunDip = G.rr(50, 80);
      }
    }
    amb.sun = 1 - (amb.sunDip ? 0.3 * G.smooth(G.bump(amb.sunDip.t / amb.sunDip.dur) * 1.6) : 0);
    // 雲
    const ww = L.win.x1 - L.win.x0;
    layers.clouds.forEach((c) => {
      c.x += c.v * dt;
      if (c.x > ww + 10) c.x = -c.w - 10;
    });
    // 小鳥
    if (!amb.bird) {
      amb.nextBird -= dt;
      if (amb.nextBird <= 0 && !calm && !amb.breeze) startBird();
    } else updateBird(dt);
  };

  // ---------------------------------------------------------------- 小鳥（スズメ）
  function startBird() {
    const br = layers.branch;
    const wh = L.win.y1 - L.win.y0;
    amb.bird = {
      t: 0, phase: 'in',
      x: (L.win.x1 - L.win.x0) + 40, y: -wh * 0.1,
      tx: br.perch[0], ty: br.perch[1],
      face: -1, flap: 0, hop: 0, stay: G.rr(4.5, 6.5), chirped: 0,
    };
  }
  function updateBird(dt) {
    const b = amb.bird;
    b.t += dt;
    b.flap += dt * 22;
    if (b.phase === 'in') {
      const k = G.easeInOutSine(b.t / 1.6);
      b.cx = G.lerp((L.win.x1 - L.win.x0) + 40, b.tx, k);
      b.cy = G.lerp(-(L.win.y1 - L.win.y0) * 0.1, b.ty, k) - Math.sin(k * Math.PI) * 20;
      b.flying = true;
      if (b.t >= 1.6) { b.phase = 'stay'; b.t = 0; }
    } else if (b.phase === 'stay') {
      b.flying = false;
      b.cx = b.tx; b.cy = b.ty;
      const hopT = (b.t % 1.7);
      b.hop = hopT < 0.25 ? Math.sin(hopT / 0.25 * Math.PI) : 0;
      if (b.t > 1.7 && b.t < 1.9) b.face = 1;
      if (b.t > 3.3 && b.t < 3.5) b.face = -1;
      if (b.chirped < 2 && b.t > 0.6 + b.chirped * 1.9) { b.chirped++; G.Audio.chirp(); }
      if (b.t > b.stay) { b.phase = 'out'; b.t = 0; b.face = -1; }
    } else {
      const k = G.easeInCubic(b.t / 1.8);
      b.flying = true;
      b.cx = G.lerp(b.tx, -60, k);
      b.cy = b.ty - Math.sin(k * Math.PI * 0.7) * (L.win.y1 - L.win.y0) * 0.5;
      if (b.t >= 1.8) { amb.bird = null; amb.nextBird = G.rr(35, 60); }
    }
  }
  function drawBird(g, b) {
    const s = L.W * 0.014;
    g.save();
    g.translate(b.cx, b.cy - (b.hop || 0) * s * 0.6);
    g.scale(b.face * s / 10, s / 10);
    // 尾
    g.fillStyle = '#5d4632';
    g.beginPath();
    g.moveTo(8, -1);
    g.lineTo(19, 4);
    g.lineTo(18, 7);
    g.lineTo(7, 3);
    g.closePath();
    g.fill();
    // 体
    const bg = g.createLinearGradient(0, -8, 0, 8);
    bg.addColorStop(0, '#8b6a48');
    bg.addColorStop(0.55, '#a5876a');
    bg.addColorStop(1, '#e9dfcf');
    g.fillStyle = bg;
    g.beginPath();
    g.ellipse(0, 0, 10, 7.2, -0.15, 0, Math.PI * 2);
    g.fill();
    // 羽
    if (b.flying) {
      const f = Math.sin(b.flap);
      g.fillStyle = '#6e5038';
      g.beginPath();
      g.moveTo(-2, -3);
      g.quadraticCurveTo(6, -14 * f - 2, 12, -12 * f);
      g.quadraticCurveTo(7, -2, 2, 1);
      g.closePath();
      g.fill();
    } else {
      g.fillStyle = '#76563b';
      g.beginPath();
      g.ellipse(3, -1, 7, 4.2, -0.2, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(40,25,15,0.5)';
      g.lineWidth = 0.8;
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.moveTo(0 + i * 2.5, -3 + i * 0.5);
        g.lineTo(5 + i * 2.5, 1 + i * 0.5);
        g.stroke();
      }
    }
    // 頭
    g.fillStyle = '#7b4a2b';
    g.beginPath();
    g.arc(-8, -5, 5.3, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#f1ebe0';
    g.beginPath();
    g.ellipse(-9, -3, 3.8, 2.6, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#2b211b';
    g.beginPath();
    g.arc(-8.2, -2.4, 0.9, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(-11.5, 0, 1.5, 1.6, 0, 0, Math.PI * 2);
    g.fill();
    // 目
    g.fillStyle = '#111';
    g.beginPath();
    g.arc(-10.6, -5.6, 1.05, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath();
    g.arc(-10.9, -5.9, 0.35, 0, Math.PI * 2);
    g.fill();
    // くちばし
    g.fillStyle = '#3a3330';
    g.beginPath();
    g.moveTo(-13, -5.2);
    g.lineTo(-16, -4.3);
    g.lineTo(-13, -3.4);
    g.closePath();
    g.fill();
    if (!b.flying) {
      g.strokeStyle = '#a07a60';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(-1, 6);
      g.lineTo(-2, 9);
      g.moveTo(2, 6);
      g.lineTo(2, 9);
      g.stroke();
    }
    g.restore();
  }

  // ---------------------------------------------------------------- 描画: 窓の外
  S.drawOutside = function (g) {
    const w = L.win;
    const ww = w.x1 - w.x0, wh = w.y1 - w.y0;
    g.save();
    g.beginPath();
    g.rect(w.x0, w.y0, ww, wh);
    g.clip();
    g.drawImage(layers.outside, w.x0, w.y0, ww, wh);
    g.save();
    g.translate(w.x0, w.y0);
    layers.clouds.forEach((c) => g.drawImage(c.c, c.x, c.y, c.w, c.h));
    // 枝と葉
    const br = layers.branch;
    const t = amb.t;
    const ang = amb.wind * 0.03 + Math.sin(t * 0.8) * 0.006;
    g.save();
    g.translate(br.ax, br.ay);
    g.rotate(ang);
    g.translate(-br.ax, -br.ay);
    g.strokeStyle = '#6b5440';
    g.lineCap = 'round';
    g.lineWidth = L.W * 0.007;
    g.beginPath();
    g.moveTo(br.pts[0][0], br.pts[0][1]);
    for (let i = 1; i < br.pts.length; i++) g.lineTo(br.pts[i][0], br.pts[i][1]);
    g.stroke();
    g.lineWidth = L.W * 0.0035;
    br.twigs.forEach((tw) => {
      const p = br.pts[tw.from];
      g.beginPath();
      g.moveTo(p[0], p[1]);
      g.lineTo(tw.to[0], tw.to[1]);
      g.stroke();
    });
    if (amb.bird) drawBird(g, amb.bird);
    br.clusters.forEach((cl, i) => {
      const fl = Math.sin(t * 2.1 + i * 1.7) * 0.05 * (0.3 + Math.abs(amb.wind)) + amb.wind * 0.04;
      const sz = cl.size * cl.s;
      g.save();
      g.translate(cl.x, cl.y);
      g.rotate(fl);
      g.drawImage(cl.c, -sz / 2, -sz / 2, sz, sz);
      g.restore();
    });
    g.restore();
    g.drawImage(layers.glassFx, 0, 0, ww, wh);
    g.restore();
    g.restore();
  };

  S.drawWall = function (g) {
    g.drawImage(layers.wall, 0, 0, L.W, L.tableY + 6);
  };

  S.drawCurtains = function (g) {
    const t = amb.t;
    const sway = amb.wind * 0.018 + Math.sin(t * 0.6) * 0.004;
    const cl = layers.curtainL, cr = layers.curtainR;
    const lx = L.win.x0 - L.F - L.W * 0.075;
    const rx = L.win.x1 + L.F + L.W * 0.075 - cr.w;
    g.save();
    g.translate(lx, cl.top);
    g.transform(1, 0, sway, 1, 0, 0);
    g.drawImage(cl.c, 0, 0, cl.w, cl.h);
    g.restore();
    g.save();
    g.translate(rx, cr.top);
    g.transform(1, 0, sway * 0.8, 1, 0, 0);
    g.drawImage(cr.c, 0, 0, cr.w, cr.h);
    g.restore();
  };

  S.drawTable = function (g) {
    g.drawImage(layers.table, 0, layers.tableY, L.W, L.H - L.tableY + 4);
  };

  S.drawSun = function (g) {
    g.save();
    g.globalCompositeOperation = 'screen';
    g.globalAlpha = 0.62 * amb.sun;
    g.drawImage(layers.sun, 0, L.tableY, L.W, L.H - L.tableY);
    g.restore();
  };

  // ---------------------------------------------------------------- マーカー
  S.markerRect = function (i) {
    const m = L.markers;
    const rh = L.markerRowH;
    return { x: m.x, y: m.y + i * rh, w: m.w, h: rh };
  };
  S.markerAt = function (x, y) {
    const m = L.markers;
    if (x < 0 || x > m.x + m.w + L.W * 0.03) return -1;
    if (y < m.y - L.markerRowH * 0.3 || y > m.y + m.h + L.markerRowH * 0.3) return -1;
    return G.clamp(Math.floor((y - m.y) / L.markerRowH), 0, G.PALETTE.length - 1);
  };

  S.drawMarkers = function (g, sel, selAnim) {
    const n = G.PALETTE.length;
    for (let i = 0; i < n; i++) {
      const r = S.markerRect(i);
      const col = G.PALETTE[i];
      const a = i === sel ? G.easeOutBack(selAnim) : 0;
      const len = r.w * 0.82;
      const th = r.h * 0.46;
      const x = r.x + a * r.w * 0.08;
      const y = r.y + r.h * 0.5 - a * th * 0.18;
      const tilt = (i % 2 ? -1 : 1) * 0.02;
      g.save();
      g.translate(x, y);
      g.rotate(tilt);
      // 影
      g.fillStyle = 'rgba(70,50,25,' + (0.2 - a * 0.05) + ')';
      g.beginPath();
      g.ellipse(len * 0.5 + 3, th * 0.55 + a * th * 0.25, len * 0.52, th * 0.32, 0, 0, Math.PI * 2);
      g.fill();
      const capL = len * 0.3;
      const bodyL = len - capL;
      // 本体
      const bx = 0, by = -th / 2;
      g.save();
      G.roundRect(g, bx, by, bodyL + capL * 0.12, th, th * 0.32);
      g.clip();
      cyl(g, bx, by, bodyL + capL * 0.12, th, ['#ffffff', '#f6f6f3', '#dcdcd6', '#b9b9b2'], false);
      // 色帯
      g.fillStyle = G.rgb(col);
      g.fillRect(bx + bodyL * 0.22, by, bodyL * 0.36, th);
      cyl(g, bx + bodyL * 0.22, by, bodyL * 0.36, th, ['rgba(255,255,255,0.45)', 'rgba(255,255,255,0.05)', 'rgba(0,0,0,0.05)', 'rgba(0,0,0,0.25)'], false);
      // 尻の色
      g.fillStyle = G.rgb(col);
      g.fillRect(bx, by, th * 0.35, th);
      g.restore();
      // ペン先側
      if (a > 0.01) {
        // キャップをはずした状態：円すい＋フェルト
        const nx = bodyL + capL * 0.1;
        const cone = capL * 0.32;
        g.fillStyle = '#d8d8d2';
        g.beginPath();
        g.moveTo(nx, by + th * 0.1);
        g.lineTo(nx + cone, by + th * 0.34);
        g.lineTo(nx + cone, by + th * 0.66);
        g.lineTo(nx, by + th * 0.9);
        g.closePath();
        g.fill();
        g.fillStyle = G.rgb(G.shade(col, 0.85));
        g.beginPath();
        g.moveTo(nx + cone, by + th * 0.36);
        g.lineTo(nx + cone + th * 0.42, by + th * 0.48);
        g.lineTo(nx + cone + th * 0.42, by + th * 0.54);
        g.lineTo(nx + cone, by + th * 0.64);
        g.closePath();
        g.fill();
        // はずしたキャップ（下に転がっている）
        g.save();
        g.translate(bodyL + capL * 0.55, th * 0.9);
        g.rotate(0.25);
        g.globalAlpha = Math.min(1, a * 1.5);
        g.fillStyle = 'rgba(70,50,25,0.18)';
        g.beginPath();
        g.ellipse(capL * 0.1, th * 0.45, capL * 0.55, th * 0.22, 0, 0, Math.PI * 2);
        g.fill();
        G.roundRect(g, -capL * 0.4, -th * 0.42, capL * 0.95, th * 0.84, th * 0.3);
        g.save();
        g.clip();
        cyl(g, -capL * 0.4, -th * 0.42, capL * 0.95, th * 0.84, [G.rgb(G.mix3(col, [255, 255, 255], 0.45)), G.rgb(col), G.rgb(G.shade(col, 0.8)), G.rgb(G.shade(col, 0.6))], false);
        g.restore();
        g.restore();
      } else {
        // キャップ
        const cx = bodyL;
        g.save();
        G.roundRect(g, cx, by - th * 0.04, capL, th * 1.08, th * 0.36);
        g.clip();
        cyl(g, cx, by - th * 0.04, capL, th * 1.08, [G.rgb(G.mix3(col, [255, 255, 255], 0.45)), G.rgb(col), G.rgb(G.shade(col, 0.82)), G.rgb(G.shade(col, 0.6))], false);
        g.fillStyle = 'rgba(0,0,0,0.12)';
        g.fillRect(cx, by - th * 0.04, 1.2, th * 1.08);
        g.restore();
        // クリップ
        g.fillStyle = 'rgba(255,255,255,0.35)';
        G.roundRect(g, cx + capL * 0.15, by + th * 0.08, capL * 0.6, th * 0.16, th * 0.08);
        g.fill();
      }
      g.restore();
    }
  };

  // ---------------------------------------------------------------- オーブントースター
  // st: {door 0..1, heat 0..1, lamp 0..1, gl: canvas|null, interior: fn(g)}
  S.drawOven = function (g, st) {
    const o = L.oven, d = L.door, gl = L.glass, op = L.opening;
    const heat = st.heat || 0;
    // 机への影
    g.save();
    g.fillStyle = 'rgba(60,40,20,0.22)';
    g.beginPath();
    g.ellipse(o.x + o.w * 0.5, o.y + o.h * 0.985, o.w * 0.53, o.h * 0.07, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    // 脚
    g.fillStyle = '#3d3a36';
    const fh = o.h * 0.05;
    G.roundRect(g, o.x + o.w * 0.06, o.y + o.h * 0.94, o.w * 0.08, fh, 3);
    g.fill();
    G.roundRect(g, o.x + o.w * 0.86, o.y + o.h * 0.94, o.w * 0.08, fh, 3);
    g.fill();
    // 本体
    const bodyH = o.h * 0.95;
    G.roundRect(g, o.x, o.y, o.w, bodyH, o.w * 0.045);
    const bg = g.createLinearGradient(0, o.y, 0, o.y + bodyH);
    bg.addColorStop(0, '#fffdf8');
    bg.addColorStop(0.08, '#f6f1e8');
    bg.addColorStop(0.9, '#e7e0d4');
    bg.addColorStop(1, '#d6cdbf');
    g.fillStyle = bg;
    g.fill();
    g.save();
    g.clip();
    // 天面のハイライト
    g.fillStyle = 'rgba(255,255,255,0.8)';
    g.fillRect(o.x, o.y + 1, o.w, o.h * 0.012);
    // 窓の光が当たる（左側が明るい）
    const lg = g.createLinearGradient(o.x, 0, o.x + o.w, 0);
    lg.addColorStop(0, 'rgba(255,250,235,0.25)');
    lg.addColorStop(1, 'rgba(120,100,70,0.1)');
    g.fillStyle = lg;
    g.fillRect(o.x, o.y, o.w, bodyH);
    // 通気口
    g.fillStyle = 'rgba(80,70,60,0.22)';
    for (let i = 0; i < 6; i++) {
      G.roundRect(g, o.x + o.w * (0.76 + i * 0.03), o.y + o.h * 0.03, o.w * 0.012, o.h * 0.045, 2);
      g.fill();
    }
    g.restore();
    g.strokeStyle = 'rgba(120,105,85,0.35)';
    g.lineWidth = 1;
    G.roundRect(g, o.x + 0.5, o.y + 0.5, o.w - 1, bodyH - 1, o.w * 0.045);
    g.stroke();

    // 操作パネル
    const px = o.x + o.w * 0.735, pw = o.w * 0.225;
    const py = o.y + o.h * 0.1, ph = o.h * 0.76;
    G.roundRect(g, px, py, pw, ph, o.w * 0.02);
    const pg = g.createLinearGradient(px, 0, px + pw, 0);
    pg.addColorStop(0, '#ece6dc');
    pg.addColorStop(1, '#ddd5c8');
    g.fillStyle = pg;
    g.fill();
    g.strokeStyle = 'rgba(110,95,75,0.3)';
    g.stroke();
    // ランプ
    const lx = px + pw * 0.5, ly = py + ph * 0.1;
    const lamp = Math.max(heat, st.lamp || 0);
    g.fillStyle = lamp > 0.02 ? 'rgb(' + (180 + 75 * lamp) + ',' + (110 + 40 * lamp) + ',60)' : '#9a8f80';
    g.beginPath();
    g.arc(lx, ly, o.w * 0.014, 0, Math.PI * 2);
    g.fill();
    if (lamp > 0.02) {
      const rg = g.createRadialGradient(lx, ly, 0, lx, ly, o.w * 0.05);
      rg.addColorStop(0, 'rgba(255,170,70,' + 0.6 * lamp + ')');
      rg.addColorStop(1, 'rgba(255,170,70,0)');
      g.fillStyle = rg;
      g.beginPath();
      g.arc(lx, ly, o.w * 0.05, 0, Math.PI * 2);
      g.fill();
    }
    // つまみ×2（目盛りだけ、文字なし）
    [0.4, 0.74].forEach((fy, k) => {
      const kx = px + pw * 0.5, ky = py + ph * fy, kr = pw * 0.3;
      g.strokeStyle = 'rgba(90,80,70,0.5)';
      g.lineWidth = 1;
      for (let i = 0; i < 9; i++) {
        const a = Math.PI * (0.75 + i * 0.1875);
        g.beginPath();
        g.moveTo(kx + Math.cos(a) * kr * 1.12, ky + Math.sin(a) * kr * 1.12);
        g.lineTo(kx + Math.cos(a) * kr * 1.3, ky + Math.sin(a) * kr * 1.3);
        g.stroke();
      }
      g.fillStyle = 'rgba(60,45,30,0.25)';
      g.beginPath();
      g.arc(kx + 1.5, ky + 2.5, kr, 0, Math.PI * 2);
      g.fill();
      const kg = g.createRadialGradient(kx - kr * 0.35, ky - kr * 0.4, kr * 0.1, kx, ky, kr);
      kg.addColorStop(0, '#fafafa');
      kg.addColorStop(0.6, '#cfcfcf');
      kg.addColorStop(1, '#8e8e8e');
      g.fillStyle = kg;
      g.beginPath();
      g.arc(kx, ky, kr, 0, Math.PI * 2);
      g.fill();
      const rot = k === 0 ? -0.6 + heat * 1.9 + (st.timer || 0) : 0.9;
      g.strokeStyle = '#5a5045';
      g.lineWidth = Math.max(2, kr * 0.16);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(kx, ky);
      g.lineTo(kx + Math.cos(rot - Math.PI / 2) * kr * 0.75, ky + Math.sin(rot - Math.PI / 2) * kr * 0.75);
      g.stroke();
    });

    // 庫内
    g.save();
    g.beginPath();
    g.rect(op.x, op.y, op.w, op.h);
    g.clip();
    const ig = g.createLinearGradient(0, op.y, 0, op.y + op.h);
    ig.addColorStop(0, '#5a5049');
    ig.addColorStop(1, '#3a332e');
    g.fillStyle = ig;
    g.fillRect(op.x, op.y, op.w, op.h);
    // 奥の壁と側面
    g.fillStyle = 'rgba(255,255,255,0.06)';
    g.beginPath();
    g.moveTo(op.x, op.y);
    g.lineTo(op.x + op.w * 0.1, op.y + op.h * 0.12);
    g.lineTo(op.x + op.w * 0.1, op.y + op.h * 0.62);
    g.lineTo(op.x, op.y + op.h);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(0,0,0,0.1)';
    g.beginPath();
    g.moveTo(op.x + op.w, op.y);
    g.lineTo(op.x + op.w * 0.9, op.y + op.h * 0.12);
    g.lineTo(op.x + op.w * 0.9, op.y + op.h * 0.62);
    g.lineTo(op.x + op.w, op.y + op.h);
    g.closePath();
    g.fill();
    // ヒーター管（上）
    const gls = L.glass;
    const tubes = [gls.y + gls.h * 0.07, gls.y + gls.h * 0.17];
    tubes.forEach((ty, i) => {
      const tx0 = op.x + op.w * (0.06 + i * 0.03), tx1 = op.x + op.w * (0.94 - i * 0.03);
      const tr = op.h * (0.022 - i * 0.004);
      if (heat > 0.01) {
        const glow = g.createLinearGradient(0, ty - tr * 6, 0, ty + tr * 6);
        glow.addColorStop(0, 'rgba(255,120,40,0)');
        glow.addColorStop(0.5, 'rgba(255,130,50,' + 0.45 * heat + ')');
        glow.addColorStop(1, 'rgba(255,120,40,0)');
        g.fillStyle = glow;
        g.fillRect(tx0 - tr * 4, ty - tr * 6, tx1 - tx0 + tr * 8, tr * 12);
      }
      const tg = g.createLinearGradient(0, ty - tr, 0, ty + tr);
      const cold = ['#c9c4bd', '#8d8780', '#5d5852'];
      const hot = ['#fff2b0', '#ffae45', '#e0521c'];
      for (let k = 0; k < 3; k++) {
        const c0 = cold[k].match(/\w\w/g).map((h) => parseInt(h, 16));
        const c1 = hot[k].match(/\w\w/g).map((h) => parseInt(h, 16));
        tg.addColorStop(k / 2, G.rgb(G.mix3(c0, c1, heat)));
      }
      g.fillStyle = tg;
      G.roundRect(g, tx0, ty - tr, tx1 - tx0, tr * 2, tr);
      g.fill();
    });
    // 下のヒーターの照り返し
    if (heat > 0.01) {
      const bgl = g.createLinearGradient(0, op.y + op.h * 0.75, 0, op.y + op.h);
      bgl.addColorStop(0, 'rgba(255,110,30,0)');
      bgl.addColorStop(1, 'rgba(255,120,40,' + 0.55 * heat + ')');
      g.fillStyle = bgl;
      g.fillRect(op.x, op.y + op.h * 0.75, op.w, op.h * 0.25);
    }
    // トレイとプラ板（WebGL）
    if (st.gl) g.drawImage(st.gl, op.x, op.y, op.w, op.h);
    if (st.interior) st.interior(g);
    if (heat > 0.01) {
      g.globalCompositeOperation = 'screen';
      g.fillStyle = 'rgba(255,120,40,' + 0.16 * heat + ')';
      g.fillRect(op.x, op.y, op.w, op.h);
      g.globalCompositeOperation = 'source-over';
    }
    g.restore();

    // 扉
    drawDoor(g, st.door || 0, heat);
  };

  function drawDoorFace(g, w, h, heat, shade) {
    // 局所座標: x -w/2..w/2, y -h..0（下がちょうつがい）
    const gx = -w / 2 + w * 0.07, gy = -h + h * 0.24, gw = w * 0.86, gh = h * 0.68;
    // 枠
    g.beginPath();
    G.roundRect(g, -w / 2, -h, w, h, w * 0.035);
    g.rect(gx + gw, gy, -gw, gh);
    const fg = g.createLinearGradient(0, -h, 0, 0);
    fg.addColorStop(0, '#fbf8f2');
    fg.addColorStop(1, '#e4ddd1');
    g.fillStyle = fg;
    g.fill('evenodd');
    g.strokeStyle = 'rgba(110,95,75,0.35)';
    g.lineWidth = 1;
    G.roundRect(g, -w / 2 + 0.5, -h + 0.5, w - 1, h - 1, w * 0.035);
    g.stroke();
    // ガラス
    g.fillStyle = 'rgba(30,22,16,' + (0.3 - heat * 0.1) + ')';
    g.fillRect(gx, gy, gw, gh);
    g.save();
    g.beginPath();
    g.rect(gx, gy, gw, gh);
    g.clip();
    const rg = g.createLinearGradient(gx, gy, gx + gw * 0.7, gy + gh);
    rg.addColorStop(0, 'rgba(255,255,255,0.22)');
    rg.addColorStop(0.3, 'rgba(255,255,255,0.05)');
    rg.addColorStop(0.55, 'rgba(255,255,255,0.0)');
    rg.addColorStop(0.62, 'rgba(255,255,255,0.12)');
    rg.addColorStop(0.7, 'rgba(255,255,255,0.0)');
    g.fillStyle = rg;
    g.fillRect(gx, gy, gw, gh);
    g.restore();
    g.strokeStyle = 'rgba(60,50,40,0.45)';
    g.lineWidth = 1.5;
    g.strokeRect(gx, gy, gw, gh);
    // 取っ手
    const hy = -h + h * 0.1, hx0 = -w * 0.36, hx1 = w * 0.36, hr = h * 0.035;
    g.fillStyle = 'rgba(60,45,30,0.25)';
    G.roundRect(g, hx0, hy + hr * 0.8, hx1 - hx0, hr * 1.6, hr);
    g.fill();
    g.fillStyle = '#b8b2a8';
    g.fillRect(hx0 + 2, hy - hr * 0.3, w * 0.03, hr * 1.8);
    g.fillRect(hx1 - 2 - w * 0.03, hy - hr * 0.3, w * 0.03, hr * 1.8);
    g.save();
    G.roundRect(g, hx0, hy - hr, hx1 - hx0, hr * 2, hr);
    g.clip();
    cyl(g, hx0, hy - hr, hx1 - hx0, hr * 2, ['#ffffff', '#e2e0dc', '#a9a6a0', '#7f7c77'], false);
    g.restore();
    if (shade > 0) {
      g.fillStyle = 'rgba(40,30,20,' + shade + ')';
      G.roundRect(g, -w / 2, -h, w, h, w * 0.035);
      g.fill();
    }
  }

  function drawDoorInner(g, w, h) {
    // 開いた扉の内側（ステンレスの板とガラス）
    g.beginPath();
    G.roundRect(g, -w / 2, -h, w, h, w * 0.035);
    const ig = g.createLinearGradient(0, -h, 0, 0);
    ig.addColorStop(0, '#e9e6e0');
    ig.addColorStop(1, '#cfcac1');
    g.fillStyle = ig;
    g.fill();
    g.strokeStyle = 'rgba(110,95,75,0.4)';
    g.lineWidth = 1;
    g.stroke();
    const ix = -w / 2 + w * 0.06, iy = -h + h * 0.08, iw = w * 0.88, ih = h * 0.84;
    const mg = g.createLinearGradient(ix, 0, ix + iw, 0);
    mg.addColorStop(0, '#b9b8b5');
    mg.addColorStop(0.5, '#dcdcda');
    mg.addColorStop(1, '#b3b2ae');
    g.fillStyle = mg;
    G.roundRect(g, ix, iy, iw, ih, w * 0.02);
    g.fill();
    g.fillStyle = 'rgba(120,135,145,0.35)';
    g.fillRect(-w / 2 + w * 0.12, -h + h * 0.24, w * 0.76, h * 0.6);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(-w / 2 + w * 0.12, -h + h * 0.24, w * 0.76, h * 0.06);
  }

  function drawDoor(g, open, heat) {
    const d = L.door;
    const a = open * Math.PI / 2;
    const sy = Math.cos(a) - 0.42 * Math.sin(a);
    const sx = 1 + 0.05 * Math.sin(a);
    g.save();
    g.translate(d.x + d.w / 2, L.hingeY);
    if (open > 0.001) {
      // 開いた扉の影
      g.fillStyle = 'rgba(50,35,20,' + 0.18 * Math.sin(a) + ')';
      g.beginPath();
      g.ellipse(0, d.h * 0.42 * Math.sin(a) * 0.6 + 6, d.w * 0.52, d.h * 0.2 * Math.sin(a), 0, 0, Math.PI * 2);
      g.fill();
    }
    g.scale(sx, sy);
    if (sy > 0) drawDoorFace(g, d.w, d.h, heat, 0.25 * (1 - Math.cos(a)));
    else drawDoorInner(g, d.w, d.h);
    g.restore();
    // 熱いときのガラスのにじみ
    if (heat > 0.02 && open < 0.05) {
      const gl = L.glass;
      g.save();
      g.globalCompositeOperation = 'lighter';
      const cx = gl.x + gl.w / 2, cy = gl.y + gl.h / 2;
      const rg = g.createRadialGradient(cx, cy, gl.w * 0.2, cx, cy, gl.w * 0.75);
      rg.addColorStop(0, 'rgba(255,120,40,' + 0.12 * heat + ')');
      rg.addColorStop(1, 'rgba(255,120,40,0)');
      g.fillStyle = rg;
      g.fillRect(gl.x - gl.w * 0.3, gl.y - gl.h * 0.4, gl.w * 1.6, gl.h * 1.8);
      g.restore();
    }
  }

  S.drawGlint = function (g, x, y, size, alpha, rot) {
    if (alpha <= 0.01) return;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = Math.min(1, alpha);
    g.translate(x, y);
    if (rot) g.rotate(rot);
    g.drawImage(layers.glint, -size / 2, -size / 2, size, size);
    g.restore();
  };
})();
