'use strict';
// 手続き生成テクスチャ（土・氷の針・結晶・空・木の影・落ち葉・芽）
(function () {
  const D5 = window.D5;
  const { fbm, rng, clamp, smoothstep } = D5;

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  D5.canvas = canvas;

  // ---------- 土（関東ローム風の黒褐色の土：細かな団粒と小石） ----------
  D5.genSoil = function (S) {
    const R = rng(1234);
    const hgt = new Float32Array(S * S);
    const col = new Float32Array(S * S * 3);
    // 団粒（ボロノイ）：くり返しのある点の配置
    const G = 8, GN = S / G;
    const pts = [];
    for (let gy = 0; gy < GN; gy++)
      for (let gx = 0; gx < GN; gx++) {
        const n = 1 + Math.floor(R() * 2);
        for (let i = 0; i < n; i++) {
          pts.push({ x: (gx + R()) * G, y: (gy + R()) * G, c: R(), h: 0.5 + R() * 0.5, gx, gy });
        }
      }
    const grid = Array.from({ length: GN * GN }, () => []);
    for (const p of pts) grid[p.gy * GN + p.gx].push(p);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const gx = Math.floor(x / G), gy = Math.floor(y / G);
        let d1 = 1e9, d2 = 1e9, p1 = null;
        for (let oy = -1; oy <= 1; oy++)
          for (let ox = -1; ox <= 1; ox++) {
            const cx = (gx + ox + GN) % GN, cy = (gy + oy + GN) % GN;
            for (const p of grid[cy * GN + cx]) {
              let dx = p.x - x, dy = p.y - y;
              if (dx > S / 2) dx -= S; else if (dx < -S / 2) dx += S;
              if (dy > S / 2) dy -= S; else if (dy < -S / 2) dy += S;
              const d = dx * dx + dy * dy;
              if (d < d1) { d2 = d1; d1 = d; p1 = p; } else if (d < d2) d2 = d;
            }
          }
        const f1 = Math.sqrt(d1), f2 = Math.sqrt(d2);
        const edge = clamp((f2 - f1) / 2.2, 0, 1);
        const u = x / S, v = y / S;
        const n2 = fbm(u * 40, v * 40, 2, 40, 40, 7);
        const n3 = fbm(u * 3, v * 3, 3, 3, 3, 11);
        const k = y * S + x;
        const dome = Math.sqrt(edge);
        hgt[k] = dome * p1.h * 0.4 + n2 * 0.3 + fbm(u * 10, v * 10, 3, 10, 10, 13) * 0.4;
        const t = clamp((n3 - 0.3) * 2.0, 0, 1);
        const b = (0.86 + 0.2 * p1.c) * (0.74 + 0.26 * dome) * (0.88 + 0.24 * n2);
        col[k * 3] = (80 + 26 * t) * b;
        col[k * 3 + 1] = (58 + 20 * t) * b;
        col[k * 3 + 2] = (40 + 12 * t) * b;
      }
    function paint(cx, cy, r, el, ang, dh, c, mix) {
      const ir = Math.ceil(r) + 2;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      for (let oy = -ir; oy <= ir; oy++)
        for (let ox = -ir; ox <= ir; ox++) {
          const rx = (ox * ca + oy * sa) / r, ry = (-ox * sa + oy * ca) / (r * el);
          const wob = 1 + 0.18 * Math.sin(Math.atan2(ry, rx) * 3 + cx);
          const dd = (rx * rx + ry * ry) / (wob * wob);
          if (dd > 1) continue;
          const x = (((Math.floor(cx) + ox) % S) + S) % S, y = (((Math.floor(cy) + oy) % S) + S) % S;
          const k = y * S + x;
          const dome = Math.sqrt(1 - dd);
          hgt[k] = Math.max(hgt[k], dh * dome + 0.35);
          const sh = 0.75 + 0.35 * dome - 0.15 * (rx + ry) * 0.5;
          const m = mix * clamp((1 - dd) * 4, 0, 1);
          col[k * 3] += (c[0] * sh - col[k * 3]) * m;
          col[k * 3 + 1] += (c[1] * sh - col[k * 3 + 1]) * m;
          col[k * 3 + 2] += (c[2] * sh - col[k * 3 + 2]) * m;
        }
    }
    // 小石（いびつな形・くすんだ色）
    for (let i = 0; i < 12; i++) {
      const g = 78 + R() * 34, tint = R();
      paint(R() * S, R() * S, 3 + R() * 7, 0.55 + R() * 0.4, R() * 6.28, 0.8, [g * (1 + 0.12 * tint), g * 0.96, g * (0.86 - 0.1 * tint)], 0.92);
    }
    // 砂粒（ごく小さく）
    for (let i = 0; i < 700; i++) {
      const k = Math.floor(R() * S) + Math.floor(R() * S) * S;
      const g = 95 + R() * 45;
      col[k * 3] = g; col[k * 3 + 1] = g * 0.94; col[k * 3 + 2] = g * 0.86;
    }
    // 枯れ草のかけら・細い根
    for (let i = 0; i < 16; i++) {
      let x = R() * S, y = R() * S, a = R() * 6.28;
      const len = 14 + R() * 40;
      const c = R() < 0.5 ? [44, 32, 24] : [104, 84, 58];
      for (let s2 = 0; s2 < len; s2++) {
        a += (R() - 0.5) * 0.35;
        x += Math.cos(a); y += Math.sin(a);
        const k = ((((Math.floor(y)) % S) + S) % S) * S + ((((Math.floor(x)) % S) + S) % S);
        col[k * 3] = c[0]; col[k * 3 + 1] = c[1]; col[k * 3 + 2] = c[2];
        hgt[k] += 0.1;
      }
    }
    const alb = new Uint8ClampedArray(S * S * 4);
    const nor = new Uint8ClampedArray(S * S * 4);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const k = y * S + x;
        const hl = hgt[y * S + ((x - 1 + S) % S)], hr = hgt[y * S + ((x + 1) % S)];
        const hu = hgt[((y - 1 + S) % S) * S + x], hd = hgt[((y + 1) % S) * S + x];
        let nx = (hl - hr) * 1.6, nz = (hu - hd) * 1.6, ny = 1;
        const l = Math.hypot(nx, ny, nz);
        nx /= l; ny /= l; nz /= l;
        alb[k * 4] = col[k * 3];
        alb[k * 4 + 1] = col[k * 3 + 1];
        alb[k * 4 + 2] = col[k * 3 + 2];
        alb[k * 4 + 3] = 255 * clamp(fbm((x / S) * 2, (y / S) * 2, 3, 2, 2, 31), 0, 1);
        nor[k * 4] = (nx * 0.5 + 0.5) * 255;
        nor[k * 4 + 1] = (nz * 0.5 + 0.5) * 255;
        nor[k * 4 + 2] = ny * 255;
        nor[k * 4 + 3] = clamp(hgt[k] * 180, 0, 255);
      }
    return { alb, nor, size: S };
  };

  // ---------- 霜柱の氷の針（壁面用） ----------
  D5.genIce = function (S) {
    const R = rng(77);
    const data = new Uint8ClampedArray(S * S * 4);
    // 横方向：針の列
    const colB = new Float32Array(S), colW = new Float32Array(S);
    let x = 0;
    while (x < S) {
      const w = 2 + Math.floor(R() * 4);
      const b = 0.55 + R() * 0.45;
      for (let i = 0; i < w && x + i < S; i++) {
        const e = Math.sin(((i + 0.5) / w) * Math.PI);
        colB[x + i] = b * (0.45 + 0.55 * e);
        colW[x + i] = R();
      }
      x += w;
    }
    // 成長の層（夜ごとの薄い土の筋）
    const bands = [];
    for (let i = 0; i < 3; i++) bands.push([R() * S, 1.5 + R() * 2.5, 0.4 + R() * 0.5]);
    for (let y = 0; y < S; y++)
      for (let x2 = 0; x2 < S; x2++) {
        const k = (y * S + x2) * 4;
        const wav = fbm(x2 / S * 8, y / S * 2, 2, 8, 2, 5);
        let b = colB[x2] * (0.8 + 0.4 * wav);
        let band = 0;
        for (const bd of bands) {
          let d = Math.abs(y - bd[0] - (wav - 0.5) * 6);
          d = Math.min(d, S - d);
          band = Math.max(band, bd[2] * clamp(1 - d / bd[1], 0, 1));
        }
        const sp = R() < 0.012 ? 1 : 0;
        data[k] = clamp(b, 0, 1) * 255;
        data[k + 1] = band * 255;
        data[k + 2] = sp * 255;
        data[k + 3] = colW[x2] * 255;
      }
    return { data, size: S };
  };

  // ---------- 結晶（霜の粉・砕けた氷の粒） ----------
  D5.genCrystal = function (S) {
    const R = rng(555);
    const fr = new Float32Array(S * S), gr = new Float32Array(S * S), gh = new Float32Array(S * S);
    function put(arr, x, y, v, mode) {
      x = ((Math.round(x) % S) + S) % S; y = ((Math.round(y) % S) + S) % S;
      const k = y * S + x;
      arr[k] = mode ? Math.max(arr[k], v) : arr[k] + v;
    }
    // 霜：細かい針状の白い結晶
    for (let i = 0; i < 2600; i++) {
      let x = R() * S, y = R() * S;
      const a = R() * Math.PI, len = 2 + R() * 6, v = 0.4 + R() * 0.6;
      for (let s = 0; s < len; s++) put(fr, x + Math.cos(a) * s, y + Math.sin(a) * s, v * (1 - s / (len + 1)), 1);
      if (R() < 0.4) {
        const a2 = a + Math.PI / 3;
        for (let s = 0; s < len * 0.6; s++) put(fr, x + Math.cos(a2) * s, y + Math.sin(a2) * s, v * 0.7, 1);
      }
    }
    // 粒：角ばった氷のかけら
    for (let i = 0; i < 520; i++) {
      const cx = R() * S, cy = R() * S, r = 1.5 + R() * 4.5, v = 0.55 + R() * 0.45;
      const a = R() * 6.28, el = 0.6 + R() * 0.4;
      const ir = Math.ceil(r) + 1;
      for (let oy = -ir; oy <= ir; oy++)
        for (let ox = -ir; ox <= ir; ox++) {
          const rx = (ox * Math.cos(a) + oy * Math.sin(a)) / r, ry = (-ox * Math.sin(a) + oy * Math.cos(a)) / (r * el);
          const d = Math.abs(rx) + Math.abs(ry); // ひし形
          if (d > 1) continue;
          const x = (((Math.floor(cx) + ox) % S) + S) % S, y = (((Math.floor(cy) + oy) % S) + S) % S;
          const k = y * S + x;
          gr[k] = Math.max(gr[k], v * (0.7 + 0.3 * (1 - d)));
          gh[k] = Math.max(gh[k], 1 - d);
        }
    }
    const data = new Uint8ClampedArray(S * S * 4);
    for (let k = 0; k < S * S; k++) {
      data[k * 4] = clamp(fr[k], 0, 1) * 255;
      data[k * 4 + 1] = clamp(gr[k], 0, 1) * 255;
      data[k * 4 + 2] = R() * 255;
      data[k * 4 + 3] = clamp(gh[k], 0, 1) * 255;
    }
    return { data, size: S };
  };

  // ---------- 枝（木の枝のフラクタル） ----------
  function branch(ctx, x, y, a, len, w, depth, R, spread) {
    if (depth <= 0 || len < 2) return;
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const mx = (x + x2) / 2 + (R() - 0.5) * len * 0.15, my = (y + y2) / 2 + (R() - 0.5) * len * 0.15;
    ctx.quadraticCurveTo(mx, my, x2, y2);
    ctx.stroke();
    const n = depth > 3 ? 2 : 2 + (R() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const na = a + (R() - 0.5) * spread + (i - (n - 1) / 2) * spread * 0.6;
      branch(ctx, x2, y2, na, len * (0.62 + R() * 0.2), w * 0.66, depth - 1, R, spread);
    }
  }
  D5.branch = branch;

  // ---------- 空（水たまりに映る空：上半球の正距円筒） ----------
  D5.genSky = function (W, H, day) {
    const c = canvas(W, H), ctx = c.getContext('2d');
    // v=0: 地平線(画像下) … v=1: 天頂(画像上) とするため y を反転して描く
    const g = ctx.createLinearGradient(0, H, 0, 0);
    if (!day) {
      g.addColorStop(0, '#ffd9c2');
      g.addColorStop(0.18, '#f3d6d6');
      g.addColorStop(0.45, '#cdd3ec');
      g.addColorStop(1, '#a9bfe6');
    } else {
      g.addColorStop(0, '#eef5fb');
      g.addColorStop(0.2, '#cfe4f6');
      g.addColorStop(0.55, '#9cc6ee');
      g.addColorStop(1, '#79aee6');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // 雲
    const R = rng(day ? 91 : 19);
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const el = 1 - y / H;
        const n = fbm((x / W) * 6, (y / H) * 3, 5, 6, 0, day ? 3 : 8);
        let cl = smoothstep(0.52, 0.72, n) * (1 - el * 0.6);
        const k = (y * W + x) * 4;
        const cc = day ? [255, 255, 255] : [255, 236, 230];
        d[k] += (cc[0] - d[k]) * cl * 0.85;
        d[k + 1] += (cc[1] - d[k + 1]) * cl * 0.85;
        d[k + 2] += (cc[2] - d[k + 2]) * cl * 0.85;
      }
    ctx.putImageData(img, 0, 0);
    // 冬の裸木の枝（前方・上空にかかる）
    ctx.strokeStyle = day ? 'rgba(58,52,50,0.92)' : 'rgba(70,62,66,0.9)';
    ctx.lineCap = 'round';
    const R2 = rng(4242);
    branch(ctx, W * 0.30, H * 1.02, -Math.PI * 0.42, H * 0.36, 9, 7, R2, 0.9);
    branch(ctx, W * 0.62, H * 1.05, -Math.PI * 0.6, H * 0.34, 8, 7, R2, 0.95);
    branch(ctx, W * 0.47, -H * 0.02, Math.PI * 0.55, H * 0.25, 5, 6, R2, 1.0);
    return c;
  };

  // ---------- 木の影（地面のワールド座標マスク） ----------
  // R: 影の濃さ, G: 朝日の境界のギザギザ用ノイズ
  D5.genTreeShade = function (W, H, patch, Lh) {
    const c = canvas(W, H), ctx = c.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    const sx = W / patch.w, sz = H / patch.h;
    const toPx = (x, z) => [(x - patch.x0) * sx, (z - patch.z0) * sz];
    const R = rng(808);
    ctx.strokeStyle = '#fff';
    ctx.lineCap = 'round';
    // 影の進む方向（太陽と反対）
    const dx = -Lh[0], dz = -Lh[1];
    const ang = Math.atan2(dz * sz, dx * sx);
    // 幹の影：左奥の画面外から
    let [px, py] = toPx(-1.9, 2.05);
    branch(ctx, px, py, ang + 0.05, W * 0.42, 22, 7, R, 0.55);
    [px, py] = toPx(-1.75, 0.25);
    branch(ctx, px, py, ang + 0.35, W * 0.2, 9, 6, R, 0.8);
    [px, py] = toPx(0.45, 2.4);
    branch(ctx, px, py, ang - 0.15, W * 0.16, 6, 6, R, 0.9);
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    const m = new Float32Array(W * H);
    for (let k = 0; k < W * H; k++) m[k] = d[k * 4] / 255;
    // ぼかし（遠い木の影は柔らかい）
    const tmp = new Float32Array(W * H);
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          let s = 0, n = 0;
          for (let o = -2; o <= 2; o++) {
            const xx = x + o;
            if (xx < 0 || xx >= W) continue;
            s += m[y * W + xx]; n++;
          }
          tmp[y * W + x] = s / n;
        }
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          let s = 0, n = 0;
          for (let o = -2; o <= 2; o++) {
            const yy = y + o;
            if (yy < 0 || yy >= H) continue;
            s += tmp[yy * W + x]; n++;
          }
          m[y * W + x] = s / n;
        }
    }
    const out = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const k = y * W + x;
        out[k * 4] = clamp(m[k] * 1.25, 0, 1) * 255;
        out[k * 4 + 1] = fbm((x / W) * 9, (y / H) * 6, 4, 0, 0, 61) * 255;
        out[k * 4 + 2] = 0;
        out[k * 4 + 3] = 255;
      }
    return { data: out, w: W, h: H };
  };

  // ---------- 落ち葉 ----------
  // type: 0 ケヤキ, 1 サクラ, 2 イチョウ, 3 コナラ, 4 モミジ, 5 丸まった枯れ葉
  const LEAF_COLORS = [
    [[150, 96, 52], [112, 70, 38]],
    [[176, 84, 48], [128, 62, 40]],
    [[214, 170, 70], [176, 130, 52]],
    [[142, 104, 62], [104, 74, 44]],
    [[178, 62, 42], [124, 46, 34]],
    [[124, 88, 56], [86, 60, 40]],
  ];
  D5.drawLeaf = function (ctx, type, x, y, len, ang, R, opt) {
    opt = opt || {};
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    const L = len, Wd = len * (type === 2 ? 0.9 : type === 4 ? 0.95 : 0.48);
    const [c1, c2] = LEAF_COLORS[type];
    const v = 0.85 + R() * 0.3;
    const C1 = `rgb(${c1[0] * v | 0},${c1[1] * v | 0},${c1[2] * v | 0})`;
    const C2 = `rgb(${c2[0] * v | 0},${c2[1] * v | 0},${c2[2] * v | 0})`;
    const path = new Path2D();
    if (type === 2) {
      // イチョウ：扇形
      path.moveTo(0, L * 0.5);
      path.lineTo(-Wd * 0.1, L * 0.05);
      path.quadraticCurveTo(-Wd * 0.62, -L * 0.1, -Wd * 0.5, -L * 0.45);
      path.quadraticCurveTo(-Wd * 0.25, -L * 0.52, -Wd * 0.03, -L * 0.44);
      path.lineTo(0, -L * 0.36);
      path.lineTo(Wd * 0.03, -L * 0.44);
      path.quadraticCurveTo(Wd * 0.25, -L * 0.52, Wd * 0.5, -L * 0.45);
      path.quadraticCurveTo(Wd * 0.62, -L * 0.1, Wd * 0.1, L * 0.05);
      path.closePath();
    } else if (type === 4) {
      // モミジ：7裂
      const lobes = 7;
      for (let i = 0; i <= lobes; i++) {
        const a = -Math.PI / 2 + (i - lobes / 2) * (Math.PI * 1.45 / lobes);
        const rr = L * (0.5 - Math.abs(i - lobes / 2) * 0.045);
        const ai = a + (Math.PI * 1.45 / lobes) / 2;
        const tx = Math.cos(a) * rr, ty = Math.sin(a) * rr + L * 0.1;
        if (i === 0) path.moveTo(0, L * 0.12);
        path.lineTo(Math.cos(a - 0.08) * rr * 0.55, Math.sin(a - 0.08) * rr * 0.55 + L * 0.1);
        path.lineTo(tx, ty);
        if (i < lobes) path.lineTo(Math.cos(ai) * rr * 0.3, Math.sin(ai) * rr * 0.3 + L * 0.1);
      }
      path.closePath();
    } else {
      // 卵形・ギザギザ
      const n = 26;
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n; // 0: 付け根 → 1: 先端
        const yy = L * 0.5 - t * L;
        let wv = Math.sin(Math.pow(t, type === 3 ? 0.8 : 0.65) * Math.PI) * Wd * 0.5;
        if (type === 3) wv *= 1 + 0.18 * Math.sin(t * Math.PI * 7);
        else if (type !== 5) wv *= 1 + ((i % 2) ? 0.05 : -0.03);
        if (type === 5) wv *= 0.75;
        pts.push([wv, yy]);
      }
      path.moveTo(0, L * 0.5);
      for (const p of pts) path.lineTo(p[0], p[1]);
      for (let i = pts.length - 1; i >= 0; i--) path.lineTo(-pts[i][0] * (type === 5 ? 0.6 : 1), pts[i][1]);
      path.closePath();
    }
    if (opt.shadow) {
      ctx.save();
      ctx.shadowColor = 'rgba(20,12,6,0.55)';
      ctx.shadowBlur = len * 0.12;
      ctx.shadowOffsetX = len * 0.05;
      ctx.shadowOffsetY = len * 0.06;
      ctx.fillStyle = C2;
      ctx.fill(path);
      ctx.restore();
    }
    const g = ctx.createLinearGradient(-Wd * 0.5, -L * 0.5, Wd * 0.5, L * 0.5);
    g.addColorStop(0, C1);
    g.addColorStop(1, C2);
    ctx.fillStyle = g;
    ctx.fill(path);
    // 斑点・枯れ
    ctx.save();
    ctx.clip(path);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = `rgba(${60 + R() * 40 | 0},${40 + R() * 20 | 0},20,${0.12 + R() * 0.2})`;
      ctx.beginPath();
      ctx.arc((R() - 0.5) * Wd, (R() - 0.5) * L, len * (0.04 + R() * 0.1), 0, 6.28);
      ctx.fill();
    }
    // 縁の焦げ
    ctx.lineWidth = len * 0.06;
    ctx.strokeStyle = 'rgba(60,36,20,0.35)';
    ctx.stroke(path);
    // 葉脈
    ctx.strokeStyle = 'rgba(240,215,170,0.45)';
    ctx.lineWidth = Math.max(0.6, len * 0.018);
    ctx.beginPath();
    if (type === 2) {
      for (let i = -4; i <= 4; i++) {
        ctx.moveTo(0, L * 0.4);
        ctx.lineTo(Math.sin(i * 0.17) * L * 0.5, -L * 0.42);
      }
    } else if (type === 4) {
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI / 2 + (i - 3.5) * (Math.PI * 1.45 / 7);
        ctx.moveTo(0, L * 0.1);
        ctx.lineTo(Math.cos(a) * L * 0.45, Math.sin(a) * L * 0.45 + L * 0.1);
      }
    } else {
      ctx.moveTo(0, L * 0.5);
      ctx.lineTo(0, -L * 0.45);
      for (let i = 1; i < 8; i++) {
        const yy = L * 0.45 - i * L * 0.11;
        ctx.moveTo(0, yy);
        ctx.lineTo(Wd * 0.4, yy - L * 0.1);
        ctx.moveTo(0, yy);
        ctx.lineTo(-Wd * 0.4, yy - L * 0.1);
      }
    }
    ctx.stroke();
    // 丸まった葉の陰影
    if (type === 5) {
      const g2 = ctx.createLinearGradient(-Wd * 0.4, 0, Wd * 0.4, 0);
      g2.addColorStop(0, 'rgba(0,0,0,0.35)');
      g2.addColorStop(0.5, 'rgba(255,230,190,0.15)');
      g2.addColorStop(1, 'rgba(0,0,0,0.2)');
      ctx.fillStyle = g2;
      ctx.fillRect(-Wd, -L, Wd * 2, L * 2);
    }
    ctx.restore();
    // 葉柄
    ctx.strokeStyle = C2;
    ctx.lineWidth = Math.max(1, len * 0.03);
    ctx.beginPath();
    ctx.moveTo(0, L * 0.48);
    ctx.lineTo(len * 0.03, L * 0.62);
    ctx.stroke();
    ctx.restore();
  };

  // ---------- スプライト・アトラス（芽・どんぐり・ふきのとう・草・舞う葉） ----------
  // 各セル 128x128。登録した領域を返す
  D5.genAtlas = function () {
    const W = 1024, H = 512;
    const c = canvas(W, H), ctx = c.getContext('2d');
    const reg = {};
    const R = rng(2024);
    // 双葉の芽（どんぐりの芽ではなく、春の小さな双葉）
    (function sprout() {
      const x0 = 0, y0 = 0, w = 128, h = 192;
      ctx.save();
      ctx.translate(x0 + w / 2, y0 + h);
      // 茎
      const sg = ctx.createLinearGradient(-6, 0, 6, 0);
      sg.addColorStop(0, '#7fa848'); sg.addColorStop(0.5, '#c4e08a'); sg.addColorStop(1, '#6f9a3c');
      ctx.strokeStyle = sg;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -2);
      ctx.bezierCurveTo(4, -40, -6, -80, 0, -112);
      ctx.stroke();
      // 双葉
      function leaf(dir) {
        ctx.save();
        ctx.translate(0, -112);
        ctx.rotate(dir * 0.5);
        const lg = ctx.createLinearGradient(0, 0, dir * 56, -30);
        lg.addColorStop(0, '#5f9a2e'); lg.addColorStop(0.5, '#8cc84a'); lg.addColorStop(1, '#b6e070');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(dir * 10, -34, dir * 52, -40, dir * 58, -14);
        ctx.bezierCurveTo(dir * 52, 6, dir * 18, 8, 0, 0);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,220,0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(dir * 4, -2);
        ctx.quadraticCurveTo(dir * 30, -18, dir * 52, -14);
        ctx.stroke();
        // つや
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.beginPath();
        ctx.ellipse(dir * 30, -24, 12, 4, dir * -0.3, 0, 6.28);
        ctx.fill();
        ctx.restore();
      }
      leaf(-1); leaf(1);
      // しずく
      ctx.fillStyle = 'rgba(220,240,255,0.85)';
      ctx.beginPath(); ctx.arc(30, -128, 5, 0, 6.28); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath(); ctx.arc(28, -130, 1.8, 0, 6.28); ctx.fill();
      ctx.restore();
      reg.sprout = [x0, y0, w, h];
    })();
    // どんぐり（クヌギ／コナラ風・つやのある実と帽子）
    (function acorn() {
      const x0 = 128, y0 = 0, w = 128, h = 192;
      ctx.save();
      ctx.translate(x0 + w / 2, y0 + h - 4);
      ctx.rotate(0.12);
      const bg = ctx.createRadialGradient(-12, -70, 6, 0, -58, 48);
      bg.addColorStop(0, '#d79a52'); bg.addColorStop(0.45, '#9a5a26'); bg.addColorStop(1, '#5a3014');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(0, -150);
      ctx.bezierCurveTo(34, -146, 40, -60, 30, -24);
      ctx.bezierCurveTo(22, 2, -22, 2, -30, -24);
      ctx.bezierCurveTo(-40, -60, -34, -146, 0, -150);
      ctx.fill();
      // 縦すじ
      ctx.strokeStyle = 'rgba(70,36,14,0.35)';
      ctx.lineWidth = 2;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath(); ctx.moveTo(i * 9, -130); ctx.quadraticCurveTo(i * 13, -70, i * 7, -12); ctx.stroke();
      }
      // つや
      ctx.fillStyle = 'rgba(255,240,210,0.55)';
      ctx.beginPath(); ctx.ellipse(-14, -86, 6, 22, 0.1, 0, 6.28); ctx.fill();
      // 先端
      ctx.fillStyle = '#4a2a10';
      ctx.beginPath(); ctx.arc(0, -10, 4, 0, 6.28); ctx.fill();
      // 帽子
      const cg = ctx.createLinearGradient(-36, -170, 36, -130);
      cg.addColorStop(0, '#8a7a58'); cg.addColorStop(1, '#5e4e34');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.moveTo(-38, -134);
      ctx.bezierCurveTo(-40, -172, 40, -172, 38, -134);
      ctx.quadraticCurveTo(0, -124, -38, -134);
      ctx.fill();
      ctx.fillStyle = 'rgba(40,30,18,0.5)';
      for (let i = 0; i < 40; i++) {
        const a = R() * Math.PI, r = R() * 34;
        ctx.beginPath(); ctx.arc(Math.cos(a) * r, -134 - Math.sin(a) * r * 0.9, 2.5, 0, 6.28); ctx.fill();
      }
      ctx.fillStyle = 'rgba(220,210,180,0.35)';
      for (let i = 0; i < 30; i++) {
        const a = R() * Math.PI, r = R() * 32;
        ctx.beginPath(); ctx.arc(Math.cos(a) * r - 1, -135 - Math.sin(a) * r * 0.9, 1.4, 0, 6.28); ctx.fill();
      }
      ctx.restore();
      reg.acorn = [x0, y0, w, h];
    })();
    // ふきのとう（重なった苞につつまれた丸いつぼみ）
    (function fuki() {
      const x0 = 256, y0 = 0, w = 128, h = 192;
      ctx.save();
      ctx.translate(x0 + w / 2, y0 + h - 4);
      function bract(cx, by, bw, bh, rot, dark, light, edge) {
        ctx.save();
        ctx.translate(cx, by);
        ctx.rotate(rot);
        const g = ctx.createLinearGradient(0, 0, 0, -bh);
        g.addColorStop(0, dark); g.addColorStop(0.55, light); g.addColorStop(1, edge);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-bw * 0.5, 0);
        ctx.bezierCurveTo(-bw * 0.62, -bh * 0.55, -bw * 0.28, -bh, 0, -bh);
        ctx.bezierCurveTo(bw * 0.28, -bh, bw * 0.62, -bh * 0.55, bw * 0.5, 0);
        ctx.closePath();
        ctx.fill();
        // 葉脈とふち
        ctx.strokeStyle = 'rgba(70,90,40,0.35)';
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(0, -2); ctx.quadraticCurveTo(bw * 0.05, -bh * 0.5, 0, -bh * 0.92); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,230,0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-bw * 0.5, 0);
        ctx.bezierCurveTo(-bw * 0.62, -bh * 0.55, -bw * 0.28, -bh, 0, -bh);
        ctx.stroke();
        ctx.restore();
      }
      // 外側の苞（くすんだ緑〜紫がかった茶）
      bract(-30, 0, 46, 74, -0.42, '#5b5a3a', '#7d9450', '#a9bf78');
      bract(30, 0, 46, 74, 0.42, '#5b5a3a', '#7d9450', '#a9bf78');
      bract(-14, 0, 50, 92, -0.18, '#62703c', '#8fae58', '#c2d88e');
      bract(14, 0, 50, 92, 0.18, '#62703c', '#8fae58', '#c2d88e');
      bract(0, 0, 54, 104, 0, '#6d8442', '#a3c46a', '#d6e8a8');
      // 中心のつぼみ（花のかたまりがのぞく）
      const cg = ctx.createRadialGradient(-4, -96, 2, 0, -88, 22);
      cg.addColorStop(0, '#f4f7d2'); cg.addColorStop(0.6, '#d9e59a'); cg.addColorStop(1, '#a8c068');
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.ellipse(0, -88, 17, 15, 0, 0, 6.28); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,235,0.55)';
      for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(-9 + (i % 3) * 9 + R() * 2, -96 + Math.floor(i / 3) * 7, 2.2, 0, 6.28); ctx.fill(); }
      bract(-10, -40, 30, 62, -0.12, 'rgba(110,140,70,0.0)', '#9dbd62', '#cfe39c');
      bract(10, -40, 30, 62, 0.12, 'rgba(110,140,70,0.0)', '#9dbd62', '#cfe39c');
      // つや
      ctx.fillStyle = 'rgba(255,255,240,0.22)';
      ctx.beginPath(); ctx.ellipse(-12, -62, 5, 18, -0.15, 0, 6.28); ctx.fill();
      // 根もとの土
      const sg = ctx.createRadialGradient(0, 0, 4, 0, 0, 44);
      sg.addColorStop(0, 'rgba(60,40,26,0.85)'); sg.addColorStop(1, 'rgba(60,40,26,0)');
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.ellipse(0, -2, 48, 10, 0, 0, 6.28); ctx.fill();
      ctx.restore();
      reg.fuki = [x0, y0, w, h];
    })();
    // 霜のついた枯れ草の株
    (function grass() {
      const x0 = 384, y0 = 0, w = 256, h = 192;
      ctx.save();
      ctx.translate(x0 + w / 2, y0 + h);
      ctx.lineCap = 'round';
      for (let i = 0; i < 46; i++) {
        const a = -Math.PI / 2 + (R() - 0.5) * 1.6;
        const len = 60 + R() * 120;
        const green = R() < 0.3;
        ctx.strokeStyle = green ? `rgb(${80 + R() * 40 | 0},${110 + R() * 40 | 0},${50 + R() * 20 | 0})` : `rgb(${160 + R() * 50 | 0},${130 + R() * 40 | 0},${80 + R() * 30 | 0})`;
        ctx.lineWidth = 2 + R() * 2.5;
        const bx = (R() - 0.5) * 40;
        ctx.beginPath();
        ctx.moveTo(bx, 0);
        const ex = bx + Math.cos(a) * len, ey = Math.sin(a) * len;
        ctx.quadraticCurveTo(bx + Math.cos(a) * len * 0.5, ey * 0.55, ex + (R() - 0.5) * 30, ey);
        ctx.stroke();
        // 霜の白い縁
        ctx.strokeStyle = 'rgba(245,250,255,0.75)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();
      reg.grass = [x0, y0, w, h];
    })();
    // 舞う葉（6種）
    for (let t = 0; t < 6; t++) {
      const x0 = (t % 6) * 128, y0 = 256;
      D5.drawLeaf(ctx, t, x0 + 64, y0 + 64, 104, 0, R);
      reg['leaf' + t] = [x0, y0, 128, 128];
    }
    // 光の輪（ヒント用）
    (function ring() {
      const x0 = 768, y0 = 256, s = 128;
      const g = ctx.createRadialGradient(x0 + 64, y0 + 64, 34, x0 + 64, y0 + 64, 62);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.9)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x0, y0, s, s);
      reg.ring = [x0, y0, s, s];
    })();
    return { canvas: c, reg, W, H };
  };
})();
