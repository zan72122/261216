// 手続き的な絵づくり：どんぐり・大きな木の実・動物・木箱・部屋
// すべて読み込み時にピクセル単位で光を計算して作る（左上の窓から光が入る想定）。
(function (G) {
  'use strict';
  const D03 = G.D03 || (G.D03 = {});
  const N = D03.makeNoise(7);
  const N2 = D03.makeNoise(31);

  // ---- 共通 ----
  function norm3(x, y, z) { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; }
  const LIGHT = norm3(-0.5, -0.72, 0.62);
  const HALF = norm3(LIGHT[0], LIGHT[1], LIGHT[2] + 1);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
    return c;
  }

  // 1 ピクセルずつ色を決めてキャンバスを作る。fn(x, y, out) は out[0..3]（0..255、アルファ 0..1）を書く
  function pixels(w, h, fn) {
    const c = canvas(w, h), ctx = c.getContext('2d');
    const img = ctx.createImageData(c.width, c.height), d = img.data;
    const out = [0, 0, 0, 0];
    let k = 0;
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++, k += 4) {
        out[3] = 0;
        fn(x + 0.5, y + 0.5, out);
        const a = out[3];
        if (a <= 0) { d[k + 3] = 0; continue; }
        d[k] = out[0] < 0 ? 0 : out[0] > 255 ? 255 : out[0];
        d[k + 1] = out[1] < 0 ? 0 : out[1] > 255 ? 255 : out[1];
        d[k + 2] = out[2] < 0 ? 0 : out[2] > 255 ? 255 : out[2];
        d[k + 3] = (a > 1 ? 1 : a) * 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  // 光の計算（アルベド 0..255、法線は画面座標・z は手前向き）
  function light(out, ar, ag, ab, nx, ny, nz, m) {
    const ndl = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];
    const w = m.wrap || 0;
    const diff = Math.max(0, (ndl + w) / (1 + w));
    const amb = (m.amb != null ? m.amb : 0.4) + 0.12 * Math.max(0, -ny) + 0.05 * nz;
    const kd = m.kd != null ? m.kd : 0.78;
    const shade = amb + kd * diff;
    let r = ar * shade, g = ag * shade, b = ab * shade;
    if (m.ks) {
      const ndh = Math.max(0, nx * HALF[0] + ny * HALF[1] + nz * HALF[2]);
      const s = m.ks * Math.pow(ndh, m.shin || 30) * 255;
      r += s; g += s * 0.97; b += s * 0.9;
    }
    if (m.rim) {
      const rr = m.rim * Math.pow(1 - Math.max(0, nz), 2.2) * Math.max(0, 0.3 - ny * 0.7 - nx * 0.4);
      r += 255 * rr; g += 236 * rr; b += 200 * rr;
    }
    out[0] = r; out[1] = g; out[2] = b;
  }

  // 細長い回転体（どんぐり）の断面プロファイル。s: 先端0..頭1
  function betaProfile(a, b) {
    const sm = a / (a + b);
    const mx = Math.pow(sm, a) * Math.pow(1 - sm, b);
    return function (s) {
      if (s <= 0 || s >= 1) return 0;
      return Math.pow(s, a) * Math.pow(1 - s, b) / mx;
    };
  }

  // ---- どんぐり（小さい粒） ----
  // r: 当たり判定の半径。L, W は r に対する比
  const ACORN_TYPES = [
    { name: 'konara', r: 17, L: 2.5, W: 1.45, a: 1.05, b: 0.55, col: [150, 92, 44], stripe: 0.07, ks: 0.5, cap: 0 },
    { name: 'konaraCap', r: 17, L: 2.45, W: 1.45, a: 1.0, b: 0.5, col: [156, 100, 50], stripe: 0.07, ks: 0.5, cap: 0.27 },
    { name: 'konaraDark', r: 16.5, L: 2.45, W: 1.45, a: 1.1, b: 0.55, col: [114, 66, 34], stripe: 0.08, ks: 0.55, cap: 0 },
    { name: 'konaraFresh', r: 17, L: 2.4, W: 1.5, a: 1.0, b: 0.55, col: [170, 128, 70], stripe: 0.06, ks: 0.4, cap: 0, fresh: 1 },
    { name: 'kunugi', r: 19.5, L: 2.0, W: 1.85, a: 0.75, b: 0.55, col: [138, 86, 44], stripe: 0.13, ks: 0.45, cap: 0 },
    { name: 'shii', r: 13.5, L: 2.35, W: 1.4, a: 1.25, b: 0.6, col: [74, 48, 34], stripe: 0.04, ks: 0.65, cap: 0 },
    { name: 'konaraCap2', r: 16.5, L: 2.45, W: 1.42, a: 1.05, b: 0.5, col: [128, 78, 40], stripe: 0.07, ks: 0.5, cap: 0.28 },
    { name: 'mateba', r: 16, L: 2.7, W: 1.35, a: 0.95, b: 0.45, col: [126, 84, 52], stripe: 0.05, ks: 0.35, cap: 0, bloom: 1 },
    { name: 'konaraCap3', r: 17.5, L: 2.4, W: 1.5, a: 1.0, b: 0.52, col: [164, 106, 54], stripe: 0.06, ks: 0.5, cap: 0.26, fresh: 1 },
    { name: 'konara2', r: 18, L: 2.35, W: 1.55, a: 0.95, b: 0.55, col: [140, 82, 40], stripe: 0.09, ks: 0.5, cap: 0 },
  ];
  const NA = 24;

  function acornPixelFn(T, theta, RS, size, noiseOff) {
    const r = T.r, L = T.L * r, hl = L / 2, Wh = T.W * r / 2;
    const f = betaProfile(T.a, T.b);
    const sinT = Math.sin(theta), cosT = Math.cos(theta);
    const capS = T.cap ? 1 - T.cap : 2; // s 以上が帽子
    const uCap = capS * L - hl;
    const rhoCapRim = T.cap ? Wh * f(capS) * 1.07 + 0.9 : 0;
    const capLen = T.cap ? (hl - uCap) + 0.1 * L : 0;
    const cx = size / 2, cy = size / 2;
    const rho = (u) => Wh * f((u + hl) / L);
    const bodyM = { amb: 0.36, kd: 0.82, ks: T.ks, shin: 38, rim: 0.12 };
    const capM = { amb: 0.4, kd: 0.8, ks: 0.05, shin: 8, rim: 0.1 };
    return function (px, py, out) {
      const sx = (px - cx) / RS, sy = (py - cy) / RS;
      const u = sx * sinT - sy * cosT;
      const v = sx * cosT + sy * sinT;
      // 帽子
      if (T.cap && u >= uCap - 0.9) {
        const w = Math.max(0, (u - uCap) / capLen);
        const rc = w < 1 ? rhoCapRim * Math.sqrt(1 - w * w) : 0;
        const av = Math.abs(v);
        if (rc > 0 && av < rc + 0.6 / RS * 2) {
          const dist = (rc - av) * RS;
          let alpha = clamp(dist + 0.5, 0, 1);
          if (u < uCap) alpha *= clamp((u - uCap + 0.9) * RS, 0, 1);
          if (alpha > 0) {
            const zc = Math.sqrt(Math.max(0, rc * rc - v * v));
            const w2 = Math.min(0.999, w + 0.01);
            const drc = (rhoCapRim * Math.sqrt(1 - w2 * w2) - rc) / (0.01 * capLen);
            let nu = -rc * drc, nv = v, nz = zc;
            const phi = Math.asin(clamp(v / Math.max(rc, 0.01), -1, 1));
            const rows = 4.6, cols = 7.5;
            const wr = w * rows + N.n2(phi * 2.5 + noiseOff, w * 3) * 0.22;
            const k = Math.floor(wr), fw = wr - k;
            const col = (phi / Math.PI + 0.5) * cols + (k % 2) * 0.5 + N.n2(k * 1.7 + noiseOff, phi * 2) * 0.25;
            const fc = col - Math.floor(col);
            const dd = Math.pow((fc - 0.5) / 0.5, 2) + Math.pow((fw - 0.55) / 0.62, 2);
            let sh = 0.68 + 0.42 * (1 - smooth(0.45, 1.05, dd)) + 0.1 * smooth(0.55, 0.95, fw) * (1 - smooth(0.6, 1, dd));
            const edge = Math.min(fc, 1 - fc);
            nv += (0.5 - fc) * 0.6 * rc * 0.2; nu += (fw - 0.5) * 0.4 * rc * 0.15;
            const nl = Math.hypot(nu, nv, nz) || 1;
            nu /= nl; nv /= nl; nz /= nl;
            const nx = nu * sinT + nv * cosT, ny = -nu * cosT + nv * sinT;
            const nn = N.n2(px * 0.6 + noiseOff, py * 0.6) * 0.06;
            if (u < uCap + 0.8) sh *= 1.08; // 縁は少し明るい
            light(out, 132 * (sh + nn), 116 * (sh + nn), 88 * (sh + nn), nx, ny, nz, capM);
            out[3] = alpha;
            return;
          }
        }
      }
      // 本体
      if (u <= -hl || u >= hl) return;
      const rh = rho(u);
      const av = Math.abs(v);
      if (av >= rh + 1 / RS) return;
      const alpha = clamp((rh - av) * RS + 0.5, 0, 1);
      if (alpha <= 0) return;
      const z = Math.sqrt(Math.max(0, rh * rh - v * v));
      const drh = (rho(u + 0.05) - rho(u - 0.05)) / 0.1;
      let nu = -rh * drh, nv = v, nz = z + 0.001;
      const nl = Math.hypot(nu, nv, nz);
      nu /= nl; nv /= nl; nz /= nl;
      const s = (u + hl) / L;
      const phi = Math.asin(clamp(v / Math.max(rh, 0.01), -1, 1));
      // しま模様と細かいムラ
      const stripe = 1 + T.stripe * Math.sin(phi * 9 + N.n2(u * 0.25 + noiseOff, 3.1) * 3) + N.n2(u * 0.6 + noiseOff, phi * 3) * 0.05;
      let cr = T.col[0] * stripe, cg = T.col[1] * stripe, cb = T.col[2] * stripe;
      if (s < 0.1) { const t = 1 - s / 0.1; cr *= 1 - 0.35 * t; cg *= 1 - 0.4 * t; cb *= 1 - 0.4 * t; }
      if (s < 0.025) { cr = 70; cg = 50; cb = 38; }
      if (T.cap) {
        // 帽子の下の白っぽい帯
        const t = smooth(capS - 0.14, capS, s);
        if (T.fresh) { cr = mix(cr, 196, t * 0.7); cg = mix(cg, 176, t * 0.7); cb = mix(cb, 110, t * 0.7); }
        else { cr = mix(cr, 186, t * 0.5); cg = mix(cg, 156, t * 0.5); cb = mix(cb, 104, t * 0.5); }
      } else {
        // 帽子が取れたあと（へそ）
        const t = smooth(0.93, 0.975, s);
        const nn = N.n2(px * 0.9 + noiseOff, py * 0.9) * 0.1;
        cr = mix(cr, 188 * (1 + nn), t); cg = mix(cg, 168 * (1 + nn), t); cb = mix(cb, 128 * (1 + nn), t);
        if (T.fresh) { const t2 = smooth(0.8, 0.93, s) * (1 - t); cr = mix(cr, 190, t2 * 0.5); cg = mix(cg, 172, t2 * 0.5); cb = mix(cb, 104, t2 * 0.5); }
      }
      if (T.bloom) { const bl = 0.12 + 0.1 * N.n2(px * 0.3 + noiseOff, py * 0.3); cr = mix(cr, 180, bl); cg = mix(cg, 168, bl); cb = mix(cb, 150, bl); }
      const nx = nu * sinT + nv * cosT, ny = -nu * cosT + nv * sinT;
      light(out, cr, cg, cb, nx, ny, nz, s > 0.93 && !T.cap ? capM : bodyM);
      out[3] = alpha;
    };
  }

  function makeAcorns(RS) {
    const list = [];
    ACORN_TYPES.forEach((T, ti) => {
      const ext = (T.L * T.r) / 2 + (T.cap ? T.L * T.r * 0.12 : 0) + 2;
      const size = Math.ceil(ext * 2 * RS) + 2;
      const frames = [];
      for (let a = 0; a < NA; a++) {
        const th = (a / NA) * Math.PI * 2;
        frames.push(pixels(size, size, acornPixelFn(T, th, RS, size, ti * 17.3)));
      }
      list.push({ T, frames, size: size / RS, r: T.r });
    });
    return list;
  }

  // ---- 大きな木の実 ----
  // 縦向きの回転体。prof(s) は 0..1、s は下0..上1。
  function revolve(R, hlK, wK, prof, RS, matFn, pad) {
    const hl = R * hlK, Wh = R * wK;
    const ext = Math.max(hl, Wh) + (pad || 4);
    const size = Math.ceil(ext * 2 * RS) + 2;
    const cx = size / 2, cy = size / 2;
    const rho = (u) => Wh * prof((u + hl) / (2 * hl));
    const cv = canvas(size, size);
    const c = pixels(size, size, function (px, py, out) {
      const sx = (px - cx) / RS, sy = (py - cy) / RS;
      const u = -sy, v = sx;
      if (u <= -hl || u >= hl) { if (matFn.outside) matFn.outside(sx, sy, out, px, py); return; }
      const s = (u + hl) / (2 * hl);
      let rh = rho(u);
      if (matFn.edgeMod) rh *= matFn.edgeMod(s);
      const av = Math.abs(v);
      if (av >= rh + 1.5 / RS) { if (matFn.outside) matFn.outside(sx, sy, out, px, py); return; }
      const alpha = clamp((rh - av) * RS + 0.5, 0, 1);
      const z = Math.sqrt(Math.max(0, rh * rh - v * v));
      const drh = (rho(u + 0.2) - rho(u - 0.2)) / 0.4;
      let nu = -rh * drh, nv = v, nz = z + 0.001;
      const nl = Math.hypot(nu, nv, nz);
      nu /= nl; nv /= nl; nz /= nl;
      const phi = Math.asin(clamp(v / Math.max(rh, 0.01), -1, 1));
      // 画面の法線（上向きが u）
      matFn(out, { sx, sy, u, v, s, phi, rh, nx: nv, ny: -nu, nz, px, py, R });
      out[3] = alpha;
    });
    void cv;
    return { canvas: c, size: size / RS };
  }

  function makeWalnut(R, RS) {
    const prof = betaProfile(0.55, 0.62);
    const m = { amb: 0.44, kd: 0.72, ks: 0.04, shin: 8, rim: 0.08 };
    const hfun = (phi, u) => {
      const h = N.ridged(phi * 1.15 + 3, u / R * 1.35 + 1, 3);
      return Math.pow(h, 2.0);
    };
    return revolve(R, 1.06, 1.0, prof, RS, function (out, p) {
      const h = hfun(p.phi, p.u);
      const e = 0.02;
      const hx = (hfun(p.phi + e, p.u) - h) / e;
      const hy = (hfun(p.phi, p.u + e * R) - h) / e;
      // 縫い目（まんなかの稜線）
      const seam = Math.exp(-Math.pow(p.phi / 0.09, 2));
      const seamD = -2 * p.phi / (0.09 * 0.09) * seam;
      let nx = p.nx - (hx * 0.35 + seamD * 0.03) * p.nz;
      let ny = p.ny + hy * 0.32 * p.nz;
      let nz = p.nz;
      const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      const hh = Math.max(h, seam * 0.9);
      const t = smooth(0.12, 0.62, hh);
      const nn = N2.n2(p.px * 0.5, p.py * 0.5) * 0.05;
      const cr = mix(112, 200, t) * (1 + nn), cg = mix(76, 158, t) * (1 + nn), cb = mix(48, 108, t) * (1 + nn);
      let s = p.s;
      if (s > 0.94) { nx *= 0.9; }
      light(out, cr, cg, cb, nx, ny, nz, m);
    });
  }

  function makePinecone(R, RS, opt) {
    opt = opt || {};
    const prof = betaProfile(0.42, opt.top || 0.75);
    const m = { amb: 0.4, kd: 0.8, ks: 0.1, shin: 10, rim: 0.12 };
    const n1 = opt.n1 || 13, n2 = opt.n2 || 8, rowsA = opt.rows || 6.5;
    const scaleH = (phi, s) => {
      const A = phi * n1 / (2 * Math.PI) + s * rowsA;
      const B = -phi * n2 / (2 * Math.PI) + s * rowsA * 1.35;
      const fa = A - Math.floor(A), fb = B - Math.floor(B);
      const d = Math.max(Math.abs(fa - 0.5), Math.abs(fb - 0.5)) * 2;
      return { h: 1 - d, fa, fb };
    };
    const base = opt.col || [148, 94, 50];
    const tip = opt.tip || [192, 146, 92];
    return revolve(R, opt.hl || 1.22, opt.w || 0.94, prof, RS, Object.assign(function (out, p) {
      const sc = scaleH(p.phi, p.s);
      const e = 0.015;
      const hX = scaleH(p.phi + e, p.s).h, hY = scaleH(p.phi, p.s + e).h;
      const gx = (hX - sc.h) / e, gy = (hY - sc.h) / e;
      // うろこの面：下側が手前にせり出す
      const lip = smooth(0.1, 0.9, sc.h);
      let nx = p.nx - gx * 0.12 * p.nz;
      let ny = p.ny + gy * 0.018 * p.nz - 0.25 * lip * p.nz;
      let nz = p.nz;
      const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      const crev = smooth(0.02, 0.2, sc.h);
      const tipT = smooth(0.45, 0.95, sc.h) * 0.8;
      const nn = 1 + N.n2(p.px * 0.4, p.py * 0.4) * 0.07;
      let cr = mix(base[0], tip[0], tipT) * nn, cg = mix(base[1], tip[1], tipT) * nn, cb = mix(base[2], tip[2], tipT) * nn;
      cr = mix(46, cr, crev); cg = mix(28, cg, crev); cb = mix(16, cb, crev);
      // うろこの先の小さな突起（へそ）
      if (sc.h > 0.86) { cr *= 0.8; cg *= 0.78; cb *= 0.76; }
      if (p.s < 0.05) { cr *= 0.75; cg *= 0.7; cb *= 0.7; }
      light(out, cr, cg, cb, nx, ny, nz, m);
    }, {
      edgeMod: function (s) {
        // 縁がうろこでぎざぎざ
        const sc = scaleH(Math.PI / 2 * 0.98, s);
        const sc2 = scaleH(-Math.PI / 2 * 0.98, s);
        return 0.9 + 0.12 * Math.max(sc.h, sc2.h);
      },
    }), 8);
  }

  function makeChestnut(R, RS) {
    const prof = betaProfile(0.34, 0.6);
    const m = { amb: 0.36, kd: 0.8, ks: 0.6, shin: 42, rim: 0.1 };
    const mb = { amb: 0.42, kd: 0.8, ks: 0.04, shin: 6, rim: 0.08 };
    return revolve(R, 1.0, 1.06, prof, RS, function (out, p) {
      const baseEdge = 0.24 + N.n2(p.phi * 3, 1.7) * 0.035;
      const st = 1 + 0.07 * Math.sin(p.phi * 26 + N.n2(p.u * 0.08, 2) * 2) + N.n2(p.px * 0.25, p.py * 0.05) * 0.05;
      if (p.s < baseEdge) {
        const nn = 1 + N.n2(p.px * 1.2, p.py * 1.2) * 0.1;
        const t = smooth(baseEdge - 0.03, baseEdge, p.s);
        light(out, mix(198, 120, t) * nn, mix(172, 60, t) * nn, mix(132, 30, t) * nn, p.nx, p.ny, p.nz, mb);
        return;
      }
      if (p.s > 0.93) {
        const nn = 1 + N.n2(p.px * 1.4, p.py * 1.4) * 0.15;
        light(out, 196 * nn, 176 * nn, 146 * nn, p.nx, p.ny, p.nz, mb);
        return;
      }
      const dark = smooth(0.7, 0.93, p.s) * 0.2;
      light(out, 118 * st * (1 - dark), 58 * st * (1 - dark), 28 * st * (1 - dark), p.nx, p.ny, p.nz, m);
    });
  }

  function makeTochi(R, RS) {
    const prof = (s) => (s <= 0 || s >= 1) ? 0 : Math.sqrt(s * (1 - s)) * 2;
    const m = { amb: 0.34, kd: 0.8, ks: 0.75, shin: 60, rim: 0.12 };
    const mb = { amb: 0.44, kd: 0.78, ks: 0.04, shin: 6, rim: 0.08 };
    return revolve(R, 0.97, 1.03, prof, RS, function (out, p) {
      const dx = p.sx + R * 0.05, dy = p.sy - R * 0.42;
      const blob = Math.hypot(dx / 0.78, dy / 0.6) / R + N.n2(p.sx * 0.05, p.sy * 0.05) * 0.12;
      const t = smooth(0.66, 0.72, blob);
      const sw = 1 + 0.08 * Math.sin(N.fbm(p.px * 0.012, p.py * 0.012, 3) * 14);
      const nn = 1 + N.n2(p.px * 1.1, p.py * 1.1) * 0.08;
      if (t < 1) {
        const o = [0, 0, 0];
        light(o, 208 * nn, 184 * nn, 142 * nn, p.nx, p.ny, p.nz, mb);
        const o2 = [0, 0, 0];
        light(o2, 124 * sw, 60 * sw, 30 * sw, p.nx, p.ny, p.nz, m);
        out[0] = mix(o[0], o2[0], t); out[1] = mix(o[1], o2[1], t); out[2] = mix(o[2], o2[2], t);
        return;
      }
      light(out, 124 * sw, 60 * sw, 30 * sw, p.nx, p.ny, p.nz, m);
    });
  }

  function makeKunugiBig(R, RS) {
    // クヌギ：まるい実が、ちぢれた長いうろこの帽子に半分くるまれている
    const prof = betaProfile(0.72, 0.6);
    const hl = R * 0.9, Wh = R * 0.98;
    const capS = 0.5;
    const capBot = capS * 2 * hl - hl;
    const rc0 = Wh * prof(capS) * 1.13;
    const capH = hl - capBot + R * 0.16;
    const lip = R * 0.07;
    const m = { amb: 0.36, kd: 0.82, ks: 0.5, shin: 34, rim: 0.1 };
    const capM = { amb: 0.44, kd: 0.78, ks: 0.05, shin: 6, rim: 0.16 };
    const ext = R * 1.42;
    const size = Math.ceil(ext * 2 * RS) + 2, cx = size / 2, cy = size / 2;
    const rho = (u) => Wh * prof((u + hl) / (2 * hl));
    const base = pixels(size, size, function (px, py, out) {
      const sx = (px - cx) / RS, sy = (py - cy) / RS;
      const u = -sy, v = sx;
      // 帽子
      if (u >= capBot - lip) {
        const w = Math.max(0, (u - capBot) / capH);
        if (w <= 1) {
          let rc = rc0 * Math.sqrt(1 - w * w);
          if (u < capBot) rc = rc0 * (1 - 0.06 * (capBot - u) / lip);
          const av = Math.abs(v);
          if (av < rc + 1 / RS) {
            let alpha = clamp((rc - av) * RS + 0.5, 0, 1);
            if (u < capBot) alpha *= clamp((u - capBot + lip) * RS, 0, 1);
            const z = Math.sqrt(Math.max(0, rc * rc - v * v));
            const phi = Math.asin(clamp(v / Math.max(rc, 0.01), -1, 1));
            const q = phi * 30 / Math.PI + w * 7 + N.n2(phi * 4, w * 5) * 0.7;
            const fq = q - Math.floor(q);
            const ridge = 1 - Math.abs(fq - 0.5) * 2;
            const q2 = phi * 52 / Math.PI - w * 5 + N2.n2(phi * 9, w * 9) * 0.6;
            const ridge2 = 1 - Math.abs(q2 - Math.floor(q2) - 0.5) * 2;
            let nx = v / rc + (fq - 0.5) * 0.45, ny = -0.2 - w * 0.6 + (ridge2 - 0.5) * 0.2, nz = z / rc + 0.25;
            const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
            const sh = 0.7 + 0.32 * smooth(0.1, 0.9, ridge) * (0.7 + 0.3 * ridge2) + N.n2(px * 0.5, py * 0.5) * 0.05;
            const tip = smooth(0.35, 0.0, w);
            const cr = mix(138, 196, tip) * sh, cg = mix(122, 180, tip) * sh, cb = mix(92, 146, tip) * sh;
            light(out, cr, cg, cb, nx, ny, nz, capM);
            out[3] = alpha;
            return;
          }
        }
      }
      if (u <= -hl || u >= capBot) return;
      const rh = rho(u), av = Math.abs(v);
      if (av >= rh + 1 / RS) return;
      const alpha = clamp((rh - av) * RS + 0.5, 0, 1);
      const z = Math.sqrt(Math.max(0, rh * rh - v * v));
      const drh = (rho(u + 0.2) - rho(u - 0.2)) / 0.4;
      let nu = -rh * drh, nv = v, nz = z + 0.001;
      const nl = Math.hypot(nu, nv, nz); nu /= nl; nv /= nl; nz /= nl;
      const s = (u + hl) / (2 * hl);
      const phi = Math.asin(clamp(v / Math.max(rh, 0.01), -1, 1));
      const st = 1 + 0.1 * Math.sin(phi * 12 + N.n2(u * 0.05, 5) * 3) + N.n2(px * 0.3, py * 0.08) * 0.04;
      let cr = 156 * st, cg = 102 * st, cb = 54 * st;
      const near = smooth(capS - 0.1, capS, s);
      cr = mix(cr, 196, near * 0.55); cg = mix(cg, 168, near * 0.55); cb = mix(cb, 110, near * 0.55);
      if (s < 0.045) { cr = 92; cg = 66; cb = 44; }
      else if (s < 0.1) { const t = 1 - (s - 0.045) / 0.055; cr *= 1 - 0.3 * t; cg *= 1 - 0.32 * t; cb *= 1 - 0.32 * t; }
      light(out, cr, cg, cb, nv, -nu, nz, m);
      out[3] = alpha;
    });
    // 縁のちぢれたうろこ（外へくるん）
    const x = base.getContext('2d');
    const rnd = D03.makeRand(9);
    x.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < 46; i++) {
        const t = i / 45;
        const ang = Math.PI * (0.02 + 0.96 * t);
        const bx = -Math.cos(ang) * rc0 * (0.96 + rnd() * 0.06);
        const byy = -(capBot + Math.sin(ang) * capH * 0.35 * rnd());
        const side = bx < 0 ? -1 : 1;
        const len = R * (0.12 + rnd() * 0.12);
        const ex = bx + side * len * (0.6 + rnd() * 0.5), ey = byy + len * (0.1 + rnd() * 0.5);
        const kx = ex + side * len * 0.15, ky = ey - len * (0.35 + rnd() * 0.3);
        x.strokeStyle = pass === 0 ? 'rgba(80,66,48,0.9)' : `rgba(${196 + rnd() * 30},${182 + rnd() * 26},${150 + rnd() * 20},0.95)`;
        x.lineWidth = (pass === 0 ? 3.2 : 1.7) * RS;
        x.beginPath();
        x.moveTo(cx + bx * RS, cy + byy * RS);
        x.quadraticCurveTo(cx + ex * RS, cy + ey * RS, cx + kx * RS, cy + ky * RS);
        x.stroke();
      }
    }
    return { canvas: base, size: size / RS };
  }

  const NUT_TYPES = {
    walnut: (R, RS) => makeWalnut(R, RS),
    pinecone: (R, RS) => makePinecone(R, RS),
    pinecone2: (R, RS) => makePinecone(R, RS, { hl: 1.3, w: 0.9, col: [122, 76, 42], tip: [176, 128, 80], n1: 15, n2: 9, rows: 7.5, top: 0.6 }),
    chestnut: (R, RS) => makeChestnut(R, RS),
    tochi: (R, RS) => makeTochi(R, RS),
    kunugi: (R, RS) => makeKunugiBig(R, RS),
  };

  // ---- 動物（ふわふわの高さ場） ----
  function smax(a, b, k) {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.max(a, b) + h * h * k * 0.25;
  }

  // parts: { x, y, rx, ry, rot, z, zr, col, kind:'solid'|'dent'|'paint', fur, ks, shin, soft, alpha }
  function blob(spec, RS) {
    const w = Math.ceil(spec.w * RS) + 2, h = Math.ceil(spec.h * RS) + 2;
    const ox = spec.ox, oy = spec.oy; // 論理座標でのスプライト左上
    const parts = spec.parts.map((p) => Object.assign({ rot: 0, z: 0, zr: Math.min(p.rx, p.ry), kind: 'solid', fur: 1, soft: 0.35 }, p, {
      c: Math.cos(p.rot || 0), s: Math.sin(p.rot || 0),
    }));
    const solids = parts.filter((p) => p.kind === 'solid');
    const dents = parts.filter((p) => p.kind === 'dent');
    const paints = parts.filter((p) => p.kind === 'paint');
    const furAmp = spec.furAmp != null ? spec.furAmp : 0.14;
    const furEdge = spec.furEdge != null ? spec.furEdge : 1.6;
    const seed = spec.seed || 0;
    const K = spec.k || 5;
    function height(lx, ly) {
      let H = -1e9;
      for (let i = 0; i < solids.length; i++) {
        const p = solids[i];
        const dx = lx - p.x, dy = ly - p.y;
        const ex = dx * p.c + dy * p.s, ey = -dx * p.s + dy * p.c;
        const q = 1 - (ex * ex / (p.rx * p.rx) + ey * ey / (p.ry * p.ry));
        const z = p.z + p.zr * (q > 0 ? Math.sqrt(q) : -Math.sqrt(-q) * 0.6);
        H = H < -1e8 ? z : smax(H, z, K);
      }
      for (let i = 0; i < dents.length; i++) {
        const p = dents[i];
        const dx = lx - p.x, dy = ly - p.y;
        const ex = dx * p.c + dy * p.s, ey = -dx * p.s + dy * p.c;
        const q = 1 - (ex * ex / (p.rx * p.rx) + ey * ey / (p.ry * p.ry));
        if (q > 0) H += p.zr * Math.sqrt(q);
      }
      return H;
    }
    const d = 1 / RS;
    return {
      canvas: pixels(w, h, function (px, py, out) {
        const lx = px / RS + ox, ly = py / RS + oy;
        // 覆い（縁の毛羽立ちつき）
        let cov = 0, best = null, bestZ = -1e9;
        let wsum = 0, cr = 0, cg = 0, cb = 0, ksum = 0, shsum = 0, fsum = 0;
        const fz = (N.n2(lx * 0.95 + seed, ly * 0.95) * 0.7 + N.n2(lx * 2.6 + seed, ly * 2.6) * 0.45);
        const zs = [];
        for (let i = 0; i < solids.length; i++) {
          const p = solids[i];
          const dx = lx - p.x, dy = ly - p.y;
          const ex = dx * p.c + dy * p.s, ey = -dx * p.s + dy * p.c;
          const rr = Math.sqrt(ex * ex / (p.rx * p.rx) + ey * ey / (p.ry * p.ry));
          const e = (1 - rr) * Math.min(p.rx, p.ry) + fz * furEdge * p.fur;
          const cv = clamp(e * RS * 0.8 + 0.5, 0, 1);
          if (cv > cov) cov = cv;
          const q = 1 - rr * rr;
          if (q > -0.08) {
            const z = p.z + p.zr * Math.sqrt(Math.max(q, 0));
            zs.push([z, p, Math.max(cv, q > 0 ? 1 : 0)]);
            if (z > bestZ) { bestZ = z; best = p; }
          }
        }
        if (cov <= 0.01 || !best) return;
        for (let i = 0; i < zs.length; i++) {
          const [z, p, cv] = zs[i];
          const wgt = Math.exp((z - bestZ) / 1.6) * cv;
          wsum += wgt; cr += p.col[0] * wgt; cg += p.col[1] * wgt; cb += p.col[2] * wgt;
          ksum += (p.ks || 0.05) * wgt; shsum += (p.shin || 8) * wgt; fsum += p.fur * wgt;
        }
        cr /= wsum; cg /= wsum; cb /= wsum; const ks = ksum / wsum, shin = shsum / wsum, fur = fsum / wsum;
        for (let i = 0; i < paints.length; i++) {
          const p = paints[i];
          const dx = lx - p.x, dy = ly - p.y;
          const ex = dx * p.c + dy * p.s, ey = -dx * p.s + dy * p.c;
          const q = 1 - (ex * ex / (p.rx * p.rx) + ey * ey / (p.ry * p.ry));
          if (q <= 0) continue;
          const t = smooth(0, p.soft, q + N.n2(lx * 0.7 + 9, ly * 0.7) * 0.08 * p.fur) * (p.alpha != null ? p.alpha : 1);
          cr = mix(cr, p.col[0], t); cg = mix(cg, p.col[1], t); cb = mix(cb, p.col[2], t);
        }
        const H0 = height(lx, ly), Hx = height(lx + d, ly), Hy = height(lx, ly + d);
        let nx = -(Hx - H0) / d, ny = -(Hy - H0) / d, nz = 1;
        const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
        // 毛の流れ（下向きの細かい筋）
        const fn = (N2.n2(lx * 1.3 + seed, ly * 0.32) * 0.6 + N2.n2(lx * 3.4 + seed, ly * 0.8) * 0.4) * furAmp * fur;
        const ao = 1 - 0.18 * smooth(0.25, 0, nz) * fur;
        light(out, cr * (1 + fn) * ao, cg * (1 + fn) * ao, cb * (1 + fn) * ao, nx, ny, nz,
          { amb: 0.46, kd: 0.7, wrap: 0.45, ks, shin, rim: 0.28 * fur + 0.05 });
        out[3] = cov;
      }),
      ox, oy, w: spec.w, h: spec.h,
    };
  }

  // ---- 動物の設計図 ----
  const ANIMALS = {
    squirrel: {
      fur: [156, 98, 58], light: [238, 224, 204], inner: [214, 158, 140], nose: [66, 44, 40],
      head: { rx: 31, ry: 28 }, eye: { x: 12.5, y: -3, r: 3.7 }, nut: 'walnut', nutR: 50,
      ears: { x: 17, y: -22, rx: 7.5, ry: 15, rot: 0.28, tuft: [78, 62, 56] },
      muzzle: { y: 9, rx: 15, ry: 11 }, cheek: 13, voice: 1.25, tail: 'bushy',
    },
    dormouse: {
      fur: [208, 170, 112], light: [244, 230, 202], inner: [226, 180, 160], nose: [140, 96, 90],
      head: { rx: 28, ry: 25 }, eye: { x: 11.5, y: -2, r: 4.2 }, nut: 'pinecone', nutR: 48,
      ears: { x: 17, y: -17, rx: 8.5, ry: 9, rot: 0.35 }, stripe: [96, 70, 46],
      muzzle: { y: 8, rx: 13, ry: 9.5 }, cheek: 12, voice: 1.5, tail: 'flat',
    },
    mouse: {
      fur: [180, 112, 62], light: [246, 240, 228], inner: [230, 168, 160], nose: [206, 124, 122],
      head: { rx: 26, ry: 24 }, eye: { x: 10.5, y: -3, r: 4.1 }, nut: 'chestnut', nutR: 46,
      ears: { x: 18, y: -16, rx: 13, ry: 14, rot: 0.4, thin: 1 },
      muzzle: { y: 9, rx: 12, ry: 9 }, cheek: 11, voice: 1.7, tail: 'thin',
    },
    rabbit: {
      fur: [200, 180, 152], light: [248, 244, 236], inner: [228, 172, 164], nose: [196, 120, 118],
      head: { rx: 29, ry: 26 }, eye: { x: 13.5, y: -3, r: 3.9 }, nut: 'tochi', nutR: 48,
      ears: { x: 9, y: -24, rx: 8.5, ry: 29, rot: 0.12, tuft: [96, 84, 76], long: 1 },
      muzzle: { y: 9, rx: 13, ry: 9 }, cheek: 13, voice: 1.1, tail: 'cotton',
    },
    bear: {
      fur: [74, 58, 50], light: [190, 160, 126], inner: [128, 102, 92], nose: [40, 30, 28],
      head: { rx: 34, ry: 30 }, eye: { x: 13, y: -4, r: 3.6 }, nut: 'kunugi', nutR: 52,
      ears: { x: 25, y: -20, rx: 11, ry: 10, rot: 0.5 },
      muzzle: { y: 10, rx: 15, ry: 11.5 }, cheek: 0, voice: 0.75, tail: 'none', crescent: 1,
    },
    tanuki: {
      fur: [156, 138, 112], light: [232, 220, 200], inner: [150, 128, 112], nose: [44, 36, 32],
      head: { rx: 31, ry: 27 }, eye: { x: 12, y: -2, r: 3.6 }, nut: 'pinecone2', nutR: 52,
      ears: { x: 20, y: -20, rx: 9.5, ry: 10, rot: 0.42, tuft: [74, 62, 54] },
      muzzle: { y: 10, rx: 14, ry: 10 }, cheek: 13, voice: 0.95, tail: 'tanuki', mask: [70, 58, 50],
    },
  };

  function makeAnimal(key, RS) {
    const A = ANIMALS[key];
    const hr = A.head;
    const furCol = A.fur, lt = A.light;
    const sprites = {};
    // 頭
    const hp = [
      { x: 0, y: 0, rx: hr.rx, ry: hr.ry, zr: hr.ry * 0.9, col: furCol },
      { x: 0, y: A.muzzle.y, rx: A.muzzle.rx, ry: A.muzzle.ry, z: hr.ry * 0.45, zr: 8, col: lt },
      { x: 0, y: A.muzzle.y - 5.5, rx: 3.6, ry: 2.7, z: hr.ry * 0.45 + 7.5, zr: 2.2, col: A.nose, ks: 0.6, shin: 50, fur: 0 },
    ];
    if (A.cheek) {
      hp.push({ x: -A.cheek, y: A.muzzle.y - 1, rx: 11, ry: 9, z: hr.ry * 0.25, zr: 7, col: mixCol(furCol, lt, 0.75) });
      hp.push({ x: A.cheek, y: A.muzzle.y - 1, rx: 11, ry: 9, z: hr.ry * 0.25, zr: 7, col: mixCol(furCol, lt, 0.75) });
    }
    if (A.stripe) hp.push({ kind: 'paint', x: 0, y: -hr.ry * 0.75, rx: 4, ry: hr.ry * 0.55, col: A.stripe, soft: 0.6 });
    if (A.mask) {
      hp.push({ kind: 'paint', x: -A.eye.x - 2, y: A.eye.y + 4, rx: 11, ry: 7.5, rot: 0.5, col: A.mask, soft: 0.9, alpha: 0.85 });
      hp.push({ kind: 'paint', x: A.eye.x + 2, y: A.eye.y + 4, rx: 11, ry: 7.5, rot: -0.5, col: A.mask, soft: 0.9, alpha: 0.85 });
      hp.push({ kind: 'paint', x: 0, y: -hr.ry * 0.55, rx: 9, ry: 7, col: lt, soft: 0.6, alpha: 0.6 });
    }
    // ほっぺの赤み
    hp.push({ kind: 'paint', x: -(A.eye.x + 5), y: A.muzzle.y + 1, rx: 6, ry: 4, col: [236, 150, 140], soft: 1, alpha: key === 'bear' ? 0.15 : 0.32, fur: 0 });
    hp.push({ kind: 'paint', x: (A.eye.x + 5), y: A.muzzle.y + 1, rx: 6, ry: 4, col: [236, 150, 140], soft: 1, alpha: key === 'bear' ? 0.15 : 0.32, fur: 0 });
    const pad = 6;
    sprites.head = blob({ w: hr.rx * 2 + pad * 2, h: hr.ry * 2 + pad * 2, ox: -hr.rx - pad, oy: -hr.ry - pad, parts: hp, seed: 3 }, RS);
    // 耳（左右）
    const E = A.ears;
    for (const side of [-1, 1]) {
      const ep = [
        { x: 0, y: -E.ry * 0.85, rx: E.rx, ry: E.ry, zr: E.thin ? 3 : Math.min(E.rx, E.ry) * 0.7, col: furCol },
        { kind: 'dent', x: side * 0.6, y: -E.ry * 0.8, rx: E.rx * 0.62, ry: E.ry * 0.68, zr: E.thin ? -1.5 : -Math.min(E.rx, E.ry) * 0.35 },
        { kind: 'paint', x: side * 0.6, y: -E.ry * 0.8, rx: E.rx * 0.62, ry: E.ry * 0.68, col: A.inner, soft: 0.5, fur: 0.5 },
      ];
      if (E.tuft) ep.push({ kind: 'paint', x: 0, y: -E.ry * 1.6, rx: E.rx * 1.2, ry: E.ry * 0.45, col: E.tuft, soft: 0.6 });
      if (key === 'squirrel') ep.push({ x: 0, y: -E.ry * 1.72, rx: 3.2, ry: 6, z: 1, zr: 2, col: E.tuft });
      const ew = E.rx * 2 + 10, eh = E.ry * 2 + 16;
      sprites[side < 0 ? 'earL' : 'earR'] = blob({ w: ew, h: eh, ox: -ew / 2, oy: -eh + 4, parts: ep, seed: side * 5 + 11, furEdge: E.thin ? 0.5 : 1.2 }, RS);
    }
    // からだ（尻もちをついて木の実を抱く）
    const R = A.nutR;
    const bw = R * 0.95, bh = R * 1.05;
    const bp = [
      { x: 0, y: -bh, rx: bw, ry: bh, zr: bw * 0.8, col: furCol },
      { kind: 'paint', x: 0, y: -bh * 0.95, rx: bw * 0.62, ry: bh * 0.8, col: lt, soft: 0.6 },
      { x: -R * 0.62, y: -9, rx: key === 'rabbit' ? 17 : 13, ry: 8, z: 10, zr: 7, col: mixCol(furCol, lt, 0.4) },
      { x: R * 0.62, y: -9, rx: key === 'rabbit' ? 17 : 13, ry: 8, z: 10, zr: 7, col: mixCol(furCol, lt, 0.4) },
      // 腕
      { x: -R * 0.78, y: -R * 1.55, rx: 11, ry: 20, rot: -0.5, z: 6, zr: 9, col: furCol },
      { x: R * 0.78, y: -R * 1.55, rx: 11, ry: 20, rot: 0.5, z: 6, zr: 9, col: furCol },
    ];
    if (A.crescent) bp.push({ kind: 'paint', x: 0, y: -bh * 1.72, rx: bw * 0.6, ry: 9, col: [236, 230, 216], soft: 0.5 });
    if (key === 'bear') bp[1].alpha = 0;
    sprites.body = blob({ w: bw * 2 + 40, h: bh * 2 + 20, ox: -bw - 20, oy: -bh * 2 - 8, parts: bp, seed: 7 }, RS);
    // 前足（左右）
    for (const side of [-1, 1]) {
      const pp = [
        { x: 0, y: 0, rx: 8.5, ry: 7, zr: 6, col: key === 'bear' ? furCol : mixCol(furCol, lt, 0.35) },
        { x: -4, y: 4.5, rx: 2.6, ry: 2.4, z: 2, zr: 2, col: key === 'bear' ? furCol : mixCol(furCol, lt, 0.45) },
        { x: 0, y: 5.5, rx: 2.6, ry: 2.4, z: 2, zr: 2, col: key === 'bear' ? furCol : mixCol(furCol, lt, 0.45) },
        { x: 4, y: 4.5, rx: 2.6, ry: 2.4, z: 2, zr: 2, col: key === 'bear' ? furCol : mixCol(furCol, lt, 0.45) },
      ];
      sprites[side < 0 ? 'pawL' : 'pawR'] = blob({ w: 26, h: 24, ox: -13, oy: -11, parts: pp, seed: side * 3 + 20, furEdge: 0.8 }, RS);
    }
    // しっぽ
    sprites.tail = makeTail(A, key, RS);
    return { key, A, sprites };
  }

  function mixCol(a, b, t) { return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]; }

  function makeTail(A, key, RS) {
    const R = A.nutR;
    const parts = [];
    if (key === 'squirrel') {
      // S 字にふくらんだ大きなしっぽ（体の右後ろから頭の上へ）
      const pts = [[R * 0.7, -R * 0.4, 16], [R * 1.05, -R * 0.85, 22], [R * 1.2, -R * 1.45, 26], [R * 1.12, -R * 2.05, 27], [R * 0.85, -R * 2.55, 25], [R * 0.5, -R * 2.78, 20], [R * 0.25, -R * 2.7, 15]];
      pts.forEach((p, i) => parts.push({ x: p[0], y: p[1], rx: p[2], ry: p[2] * 1.05, zr: p[2] * 0.7, col: i > 4 ? mixCol(A.fur, [110, 74, 50], 0.3) : A.fur, z: -i }));
      return blob({ w: R * 1.8 + 30, h: R * 3.4, ox: R * 0.2 - 30, oy: -R * 3.2, parts, seed: 41, furEdge: 3.2, furAmp: 0.22, k: 9 }, RS);
    }
    if (key === 'dormouse') {
      const pts = [[R * 0.7, -R * 0.3, 10], [R * 1.0, -R * 0.55, 12], [R * 1.18, -R * 0.95, 13], [R * 1.2, -R * 1.35, 13], [R * 1.05, -R * 1.7, 11]];
      pts.forEach((p) => parts.push({ x: p[0], y: p[1], rx: p[2], ry: p[2], zr: p[2] * 0.6, col: mixCol(A.fur, [150, 112, 70], 0.3) }));
      return blob({ w: R * 1.1 + 30, h: R * 2.2, ox: R * 0.4, oy: -R * 2.1, parts, seed: 43, furEdge: 2.6, k: 8 }, RS);
    }
    if (key === 'mouse') {
      for (let i = 0; i < 16; i++) {
        const t = i / 15;
        parts.push({ x: R * (0.6 + 0.85 * t), y: -R * 0.15 - Math.sin(t * 3.2) * R * 0.45, rx: 3.4 - t * 1.4, ry: 3.4 - t * 1.4, zr: 2, col: [196, 150, 130], fur: 0.2 });
      }
      return blob({ w: R * 1.6 + 20, h: R * 1.0, ox: R * 0.5, oy: -R * 0.8, parts, seed: 44, furEdge: 0.3, k: 4 }, RS);
    }
    if (key === 'tanuki') {
      const pts = [[R * 0.75, -R * 0.25, 14], [R * 1.05, -R * 0.4, 16], [R * 1.32, -R * 0.62, 16], [R * 1.5, -R * 0.92, 14]];
      pts.forEach((p, i) => parts.push({ x: p[0], y: p[1], rx: p[2], ry: p[2] * 0.95, zr: p[2] * 0.6, col: i === 3 ? [70, 58, 50] : i === 1 ? mixCol(A.fur, [90, 76, 64], 0.4) : A.fur }));
      return blob({ w: R * 1.3 + 30, h: R * 1.4, ox: R * 0.45, oy: -R * 1.3, parts, seed: 45, furEdge: 2.8, k: 8 }, RS);
    }
    if (key === 'rabbit') {
      parts.push({ x: R * 0.82, y: -R * 0.32, rx: 11, ry: 10, zr: 8, col: A.light });
      return blob({ w: 40, h: 40, ox: R * 0.82 - 20, oy: -R * 0.32 - 20, parts, seed: 46, furEdge: 2.4 }, RS);
    }
    return null;
  }

  // ---- 木目 ----
  function woodColor(lx, ly, dir, base, n) {
    // dir 0: 横木目, 1: 縦木目
    const a = dir ? ly : lx, b = dir ? lx : ly;
    const warp = n.fbm(a * 0.004, b * 0.02, 3) * 26;
    const ring = Math.sin((b + warp) * 0.42 + n.n2(a * 0.01, b * 0.05) * 2.5);
    const fine = n.n2(a * 0.05, b * 1.1) * 0.5 + n.n2(a * 0.02, b * 0.4) * 0.5;
    const big = n.fbm(a * 0.0035 + 5, b * 0.01, 2);
    const t = 0.5 + 0.18 * ring + 0.1 * fine + 0.18 * big;
    return [base[0] * (0.84 + 0.26 * t), base[1] * (0.8 + 0.3 * t), base[2] * (0.76 + 0.34 * t)];
  }

  // 箱の前枠。座標は箱ローカル（外枠の左上を 0,0）
  function makeFrame(B, RS) {
    const n = D03.makeNoise(101);
    const W = B.outerW, H = B.outerH;
    const pad = 4;
    const base = [222, 178, 124];
    const m = { amb: 0.5, kd: 0.6, ks: 0.08, shin: 14, rim: 0.05 };
    const bevel = 5;
    // 部材の矩形: [x, y, w, h, dir]
    const pieces = [
      [0, B.rimTopFace, B.post, H - B.rimTopFace, 1], // 左柱
      [W - B.post, B.rimTopFace, B.post, H - B.rimTopFace, 1], // 右柱
      [B.post, H - B.bottomBar, W - B.post * 2, B.bottomBar, 0], // 底板
      [0, B.rimTopFace, W, B.rimBar, 0], // 上の縁
    ];
    return pixels((W + pad * 2) * RS, (H + pad * 2) * RS, function (px, py, out) {
      const lx = px / RS - pad, ly = py / RS - pad;
      // 上の縁の天面（少し見える）
      if (ly < B.rimTopFace && ly >= 0 && lx >= 0 && lx <= W) {
        const c = woodColor(lx, ly * 3, 0, base, n);
        const t = ly / B.rimTopFace;
        const e = Math.min(lx, W - lx);
        const shade = 1.12 - 0.08 * t;
        out[0] = c[0] * shade + 12; out[1] = c[1] * shade + 10; out[2] = c[2] * shade + 6;
        out[3] = clamp(Math.min(e * RS, (ly) * RS + 0.5), 0, 1);
        return;
      }
      for (let k = pieces.length - 1; k >= 0; k--) {
        const [x0, y0, w, h, dir] = pieces[k];
        if (lx < x0 || lx > x0 + w || ly < y0 || ly > y0 + h) continue;
        const dl = lx - x0, dr = x0 + w - lx, dt = ly - y0, db = y0 + h - ly;
        let nx = 0, ny = 0;
        if (dl < bevel) nx -= (1 - dl / bevel) * 0.8;
        if (dr < bevel) nx += (1 - dr / bevel) * 0.8;
        if (dt < bevel) ny -= (1 - dt / bevel) * 0.8;
        if (db < bevel) ny += (1 - db / bevel) * 0.8;
        // 隣の部材と接するところは面取りしない
        if (k === 3) { if (db < bevel && lx > B.post && lx < W - B.post) ny = ny; }
        const nz = 1;
        const nl = Math.hypot(nx, ny, nz);
        const c = woodColor(lx + k * 300, ly + k * 70, dir, base, n);
        light(out, c[0], c[1], c[2], nx / nl, ny / nl, nz / nl, m);
        // 継ぎ目の線
        const seamA = Math.min(dl, dr, dt, db);
        if (seamA < 0.8) { out[0] *= 0.75; out[1] *= 0.72; out[2] *= 0.7; }
        // くぎ
        if (dir === 1) {
          const ny0 = [B.rimTopFace + B.rimBar * 0.5, H - B.bottomBar * 0.5];
          for (const yy of ny0) {
            const dd = Math.hypot(lx - (x0 + w / 2), ly - yy);
            if (dd < 2.6) { const s = 0.55 + 0.45 * (1 - dd / 2.6); out[0] = 120 * s + 40; out[1] = 116 * s + 36; out[2] = 108 * s + 30; }
          }
        }
        out[3] = clamp(Math.min(dl, dr, dt, db) * RS + 0.5, 0, 1);
        return;
      }
    });
  }

  // 箱の内側（奥の板）。ぼんやりでよいので低解像度
  function makeInterior(B) {
    const n = D03.makeNoise(202);
    const S = 1;
    const W = B.innerW, H = B.innerH;
    return pixels(W * S, H * S, function (px, py, out) {
      const lx = px / S, ly = py / S;
      const c = woodColor(lx, ly, 0, [196, 154, 104], n);
      // 上の縁の影と、左右の壁の影
      const top = smooth(0, 70, ly);
      const left = smooth(0, 60, lx), right = smooth(0, 40, W - lx);
      const sh = (0.62 + 0.38 * top) * (0.78 + 0.22 * left) * (0.86 + 0.14 * right) * (0.92 + 0.08 * (1 - ly / H));
      out[0] = c[0] * sh; out[1] = c[1] * sh; out[2] = c[2] * sh; out[3] = 1;
    });
  }

  // テーブル（低解像度で十分）
  function makeTable(w, h) {
    const n = D03.makeNoise(303);
    return pixels(w, h, function (px, py, out) {
      const t = py / h;
      // 遠近：奥ほど木目が詰まる
      const b = py / (0.25 + t * 0.9) * 1.6;
      const a = (px - w / 2) / (0.5 + t * 0.7);
      const warp = n.fbm(a * 0.0025, b * 0.012, 3) * 9;
      const ring = Math.sin((b + warp) * 0.55);
      const fine = n.n2(a * 0.02, b * 0.9) * 0.6 + n.n2(a * 0.006, b * 0.25) * 0.4;
      const big = n.fbm(a * 0.002 + 9, b * 0.006, 2);
      const k = 0.5 + 0.1 * ring + 0.1 * fine + 0.16 * big;
      const sh = 0.95 + 0.08 * t;
      out[0] = 236 * (0.86 + 0.22 * k) * sh; out[1] = 202 * (0.83 + 0.26 * k) * sh; out[2] = 154 * (0.8 + 0.3 * k) * sh; out[3] = 1;
      if (py < 3) { const q = 0.82 + py * 0.06; out[0] *= q; out[1] *= q; out[2] *= q; }
    });
  }

  // 奥にぎっしり詰まったどんぐり（すきまから見える奥の層）
  function makeHeapTile(acorns, T) {
    const c = canvas(T, T), x = c.getContext('2d');
    x.fillStyle = '#3a2413'; x.fillRect(0, 0, T, T);
    const rnd = D03.makeRand(55);
    for (let i = 0; i < 150; i++) {
      const sp = acorns[(rnd() * acorns.length) | 0];
      const f = sp.frames[(rnd() * sp.frames.length) | 0];
      const s = sp.size * 0.95, px = rnd() * T, py = rnd() * T;
      for (const ox of [-T, 0, T]) for (const oy of [-T, 0, T]) {
        const xx = px + ox, yy = py + oy;
        if (xx < -s || yy < -s || xx > T + s || yy > T + s) continue;
        x.drawImage(f, xx - s / 2, yy - s / 2, s, s);
      }
    }
    x.fillStyle = 'rgba(34,18,6,0.5)'; x.fillRect(0, 0, T, T);
    return c;
  }

  D03.art = {
    LIGHT, clamp, smooth, mix, canvas, pixels, light,
    ACORN_TYPES, NA, makeAcorns,
    NUT_TYPES, ANIMALS, makeAnimal,
    makeFrame, makeInterior, makeTable, makeHeapTile,
  };
})(typeof window !== 'undefined' ? window : globalThis);
