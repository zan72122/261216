'use strict';
// 形状生成：生地グリッド、具（ブルーベリー・ラズベリー・アーモンド・くるみ・バター・花）、器、作業台まわり
const MESH = (() => {
  const { vnoise3 } = U;

  // 生地用グリッド（aUV のみ。高さは頂点シェーダでテクスチャから取る）
  function grid(n) {
    const uv = new Float32Array(n * n * 2);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = (j * n + i) * 2;
      uv[k] = (i + 0.5) / n; uv[k + 1] = (j + 0.5) / n;
    }
    const idx = new (n * n > 65535 ? Uint32Array : Uint16Array)((n - 1) * (n - 1) * 6);
    let p = 0;
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      // 対角線を交互にして見た目の偏りを減らす
      if ((i + j) & 1) { idx[p++] = a; idx[p++] = c; idx[p++] = b; idx[p++] = b; idx[p++] = c; idx[p++] = d; }
      else { idx[p++] = a; idx[p++] = c; idx[p++] = d; idx[p++] = a; idx[p++] = d; idx[p++] = b; }
    }
    return { attribs: { 0: { data: uv, size: 2 } }, idx };
  }

  // パラメトリック曲面 f(u,v)->[x,y,z]。法線は数値微分。ext(u,v) は追加属性。
  function param(nu, nv, f, ext, center) {
    const pos = new Float32Array(nu * nv * 3), nrm = new Float32Array(nu * nv * 3), uvs = new Float32Array(nu * nv * 2), ex = new Float32Array(nu * nv);
    const e = 1e-3;
    const c = center || [0, 0, 0];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const u = i / (nu - 1), v = j / (nv - 1);
      const p = f(u, v);
      const k = j * nu + i;
      pos[k * 3] = p[0]; pos[k * 3 + 1] = p[1]; pos[k * 3 + 2] = p[2];
      // 数値微分（端は内側へ）
      const vv = Math.min(Math.max(v, e * 2), 1 - e * 2);
      const pu1 = f(u + e, vv), pu0 = f(u - e, vv), pv1 = f(u, vv + e), pv0 = f(u, vv - e);
      const du = [pu1[0] - pu0[0], pu1[1] - pu0[1], pu1[2] - pu0[2]];
      const dv = [pv1[0] - pv0[0], pv1[1] - pv0[1], pv1[2] - pv0[2]];
      let n = U.v3.cross(du, dv);
      if (U.v3.len(n) < 1e-9) n = U.v3.sub(p, c);
      n = U.v3.norm(n);
      // 外向きにそろえる
      const out = U.v3.sub(p, c);
      if (U.v3.dot(n, out) < 0) n = U.v3.scale(n, -1);
      nrm[k * 3] = n[0]; nrm[k * 3 + 1] = n[1]; nrm[k * 3 + 2] = n[2];
      uvs[k * 2] = u; uvs[k * 2 + 1] = v;
      ex[k] = ext ? ext(u, v, p) : 0;
    }
    const idx = new Uint16Array((nu - 1) * (nv - 1) * 6);
    let q = 0;
    for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu - 1; i++) {
      const a = j * nu + i, b = a + 1, cc = a + nu, d = cc + 1;
      idx[q++] = a; idx[q++] = b; idx[q++] = d; idx[q++] = a; idx[q++] = d; idx[q++] = cc;
    }
    return { attribs: { 0: { data: pos, size: 3 }, 1: { data: nrm, size: 3 }, 2: { data: uvs, size: 2 }, 3: { data: ex, size: 1 } }, idx };
  }

  const sph = (u, v) => {
    const th = u * Math.PI * 2, ph = (1 - v) * Math.PI; // v=1 が上
    return [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)];
  };

  function berry() {
    return param(28, 18, (u, v) => { const p = sph(u, v); return [p[0], p[1] * 0.9, p[2]]; });
  }
  function rasp() {
    return param(28, 20, (u, v) => {
      const p = sph(u, v);
      const taper = 1 - 0.12 * Math.max(0, p[1]);
      return [p[0] * taper, p[1] * 1.08, p[2] * taper];
    });
  }
  function almond() {
    return param(30, 18, (u, v) => {
      const p = sph(u, v);
      const px = p[0];
      const tip = Math.max(0, px);
      return [px * (1 + 0.06 * px), p[1] * 0.4 * (1 - 0.3 * tip * tip), p[2] * 0.6 * (1 - 0.5 * Math.pow(tip, 1.6))];
    });
  }
  function walnut() {
    const disp = (p) => {
      const top = Math.max(0, p[1] + 0.25);
      const groove = -0.12 * Math.exp(-Math.pow(p[0] / 0.08, 2)) * Math.max(0, p[1]);
      const r1 = 1 - Math.abs(2 * vnoise3(p[0] * 3.2 + 5, p[1] * 3.2, p[2] * 3.2, 11) - 1);
      const r2 = vnoise3(p[0] * 7 + 1, p[1] * 7, p[2] * 7, 23);
      return groove + top * (0.16 * (r1 - 0.55) + 0.07 * (r2 - 0.5));
    };
    const f = (u, v) => {
      const p = sph(u, v);
      const d = disp(p);
      let y = p[1] * 0.62;
      if (y < 0) y *= 0.35;
      const s = 1 + d;
      return [p[0] * s, y * s + 0.0, p[2] * 0.8 * s];
    };
    return param(40, 28, f, (u, v) => disp(sph(u, v)));
  }
  function butter() {
    const sg = (x, m) => Math.sign(x) * Math.pow(Math.abs(x), m);
    return param(32, 22, (u, v) => {
      const w = u * Math.PI * 2 - Math.PI, eta = (v - 0.5) * Math.PI;
      const m = 0.28;
      const ce = sg(Math.cos(eta), m), se = sg(Math.sin(eta), m);
      return [ce * sg(Math.cos(w), m), se * 0.42, ce * sg(Math.sin(w), m) * 0.75];
    });
  }
  // 花びら 5 枚（パンジー風）。uv = (角度, 半径)
  function flower() {
    const lobe = (th) => {
      // 上の2枚を大きく、下3枚を少し小さく
      const k = 5;
      const a = ((th / (Math.PI * 2)) * k) % 1;
      const idx = Math.floor((th / (Math.PI * 2)) * k) % k;
      const big = (idx === 0 || idx === 1) ? 1.0 : 0.9;
      const shape = Math.pow(Math.sin(a * Math.PI), 0.55);
      return big * (0.55 + 0.45 * shape);
    };
    return param(90, 12, (u, v) => {
      const th = u * Math.PI * 2;
      const r = v * lobe(th);
      const y = 0.16 * r * r + 0.03 * Math.sin(th * 15) * r * r + 0.06 * (1 - v) * (1 - v) * 0.5;
      return [Math.cos(th) * r, y, Math.sin(th) * r];
    }, (u) => lobe(u * Math.PI * 2), [0, -1, 0]);
  }

  // 回転体（器）: profile = [[r,y],...] 外側の底中心→外壁→縁→内壁→内底中心
  function lathe(profile, seg) {
    const np = profile.length;
    const pos = [], nrm = [], uvs = [], ex = [];
    // 輪郭の 2D 法線
    const n2 = profile.map((p, i) => {
      const a = profile[Math.max(0, i - 1)], b = profile[Math.min(np - 1, i + 1)];
      const t = [b[0] - a[0], b[1] - a[1]];
      const l = Math.hypot(t[0], t[1]) || 1;
      return [t[1] / l, -t[0] / l];
    });
    for (let j = 0; j < np; j++) for (let i = 0; i <= seg; i++) {
      const ph = (i / seg) * Math.PI * 2;
      const c = Math.cos(ph), s = Math.sin(ph);
      const [r, y] = profile[j];
      pos.push(r * c, y, r * s);
      nrm.push(n2[j][0] * c, n2[j][1], n2[j][0] * s);
      uvs.push(i / seg, j / (np - 1));
      ex.push(j / (np - 1));
    }
    const idx = [];
    const w = seg + 1;
    for (let j = 0; j < np - 1; j++) for (let i = 0; i < seg; i++) {
      const a = j * w + i, b = a + 1, cc = a + w, d = cc + 1;
      idx.push(a, cc, d, a, d, b);
    }
    return {
      attribs: { 0: { data: new Float32Array(pos), size: 3 }, 1: { data: new Float32Array(nrm), size: 3 }, 2: { data: new Float32Array(uvs), size: 2 }, 3: { data: new Float32Array(ex), size: 1 } },
      idx: new Uint16Array(idx),
    };
  }

  function smoothProfile(pts, sub) {
    // Catmull-Rom で密にする
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      for (let k = 0; k < sub; k++) {
        const t = k / sub, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  function bowl() {
    const prof = smoothProfile([
      [0, 0.0], [0.38, 0.0], [0.44, 0.02], [0.47, 0.06], [0.62, 0.15], [0.8, 0.29], [0.93, 0.44], [0.99, 0.55],
      [0.985, 0.585], [0.955, 0.59], [0.925, 0.56], [0.86, 0.43], [0.72, 0.27], [0.5, 0.15], [0.25, 0.105], [0, 0.1],
    ], 3);
    return lathe(prof, 56);
  }
  function dish() {
    const prof = smoothProfile([
      [0, 0.0], [0.55, 0.0], [0.6, 0.025], [0.66, 0.05], [0.86, 0.1], [0.99, 0.16], [0.995, 0.185], [0.965, 0.19],
      [0.93, 0.165], [0.8, 0.12], [0.62, 0.085], [0.3, 0.075], [0, 0.072],
    ], 3);
    return lathe(prof, 56);
  }

  // 作業台・棚・壁（材質 ID を ext に）
  function scene(L) {
    const pos = [], nrm = [], ex = [], idx = [];
    const quad = (a, b, c, d, n, m) => {
      const base = pos.length / 3;
      for (const p of [a, b, c, d]) { pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); ex.push(m); }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    const { x0, x1, tableBack, tableFront, shelfTop, shelfBack, wallTop } = L;
    // 作業台の天板
    quad([x0, 0, tableFront], [x1, 0, tableFront], [x1, 0, tableBack], [x0, 0, tableBack], [0, 1, 0], 0);
    // 棚の前面
    quad([x0, 0, tableBack], [x1, 0, tableBack], [x1, shelfTop, tableBack], [x0, shelfTop, tableBack], [0, 0, 1], 1);
    // 棚の天板
    quad([x0, shelfTop, tableBack], [x1, shelfTop, tableBack], [x1, shelfTop, shelfBack], [x0, shelfTop, shelfBack], [0, 1, 0], 2);
    // 壁
    quad([x0, shelfTop, shelfBack], [x1, shelfTop, shelfBack], [x1, wallTop, shelfBack], [x0, wallTop, shelfBack], [0, 0, 1], 3);
    return {
      attribs: { 0: { data: new Float32Array(pos), size: 3 }, 1: { data: new Float32Array(nrm), size: 3 }, 3: { data: new Float32Array(ex), size: 1 } },
      idx: new Uint16Array(idx),
    };
  }

  return { grid, berry, rasp, almond, walnut, butter, flower, bowl, dish, scene };
})();
