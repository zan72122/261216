'use strict';
/* 宝石（ちぢんだプラ板）の見た目づくりと、窓辺のシャンデリア */
(function () {
  const M = (G.Gems = {});
  let L;
  M.gems = [];
  M.strands = [];
  M.falling = [];
  M.sparkles = [];
  let nextTwinkle = 3;
  let tinkleCool = 0;
  let idSeq = 1;

  M.newId = () => idSeq++;
  M.setIdSeq = (v) => { idSeq = Math.max(idSeq, v); };

  M.sizeFor = (dim) => L.W * G.lerp(0.046, 0.082, G.smooth((dim - 0.12) / 0.8));

  // ------------------------------------------------------------ 宝石の絵をつくる
  // smallOnly: 窓につるすだけの宝石（復元時）は小さく作って軽くする
  M.makeSprite = function (gem, smallOnly) {
    L = G.L;
    const ol = gem.outline;
    const b = ol.bbox;
    const dim = Math.max(b.w, b.h);
    gem.dim = dim;
    gem.wsize = M.sizeFor(dim);
    gem.psize = Math.min(L.W * 0.2, gem.wsize * 2.9);
    const resSize = smallOnly ? Math.min(gem.psize, gem.wsize * 1.35) : gem.psize;
    // k: 絵の 1px が「みせる大きさ (psize)」で何 CSS px か
    const kpx = gem.psize / resSize / L.dpr;
    const sc = (resSize * L.dpr) / dim;
    const pad = Math.ceil(5 * L.dpr * resSize / gem.psize) + 1;
    const W = Math.ceil(b.w * sc) + pad * 2, H = Math.ceil(b.h * sc) + pad * 2;
    const ox = b.x - pad / sc, oy = b.y - pad / sc;
    // かたち
    const mask = G.canvas(W, H);
    const mg = mask.getContext('2d');
    mg.fillStyle = '#fff';
    G.Ink.pathPoly(mg, ol.poly, sc, ox, oy);
    mg.fill();
    mg.globalCompositeOperation = 'destination-out';
    const hx = (ol.hole.x - ox) * sc, hy = (ol.hole.y - oy) * sc, hr = ol.hole.r * sc;
    mg.beginPath();
    mg.arc(hx, hy, hr, 0, Math.PI * 2);
    mg.fill();
    // インク
    // ちぢむと線がぎゅっとつまって太く濃くなる
    const thick = gem.strokes.map((st) => ({
      c: st.c, w: st.w * 1.65, pts: st.pts,
      blobs: st.blobs.map((b) => [b[0], b[1], b[2] * 1.25, b[3]]),
    }));
    const inkC = G.canvas(W, H);
    G.Ink.renderStrokes(inkC.getContext('2d'), thick, sc, ox, oy, W, H);
    const avg = avgColor(gem.strokes);
    const tint = [G.lerp(0.97, avg[0] / 255, 0.22), G.lerp(0.985, avg[1] / 255, 0.22), G.lerp(1.0, avg[2] / 255, 0.22)];
    const md = mg.getImageData(0, 0, W, H).data;
    const id = inkC.getContext('2d').getImageData(0, 0, W, H).data;
    const N = W * H;
    // 距離変換
    const dist = new Float32Array(N);
    for (let i = 0; i < N; i++) dist[i] = md[i * 4 + 3] > 127 ? 1e6 : 0;
    const D1 = 1, D2 = 1.4142;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (dist[i] === 0) continue;
        let d = dist[i];
        if (x > 0) d = Math.min(d, dist[i - 1] + D1);
        else d = Math.min(d, D1);
        if (y > 0) {
          d = Math.min(d, dist[i - W] + D1);
          if (x > 0) d = Math.min(d, dist[i - W - 1] + D2);
          if (x < W - 1) d = Math.min(d, dist[i - W + 1] + D2);
        } else d = Math.min(d, D1);
        dist[i] = d;
      }
    }
    for (let y = H - 1; y >= 0; y--) {
      for (let x = W - 1; x >= 0; x--) {
        const i = y * W + x;
        if (dist[i] === 0) continue;
        let d = dist[i];
        if (x < W - 1) d = Math.min(d, dist[i + 1] + D1);
        if (y < H - 1) {
          d = Math.min(d, dist[i + W] + D1);
          if (x < W - 1) d = Math.min(d, dist[i + W + 1] + D2);
          if (x > 0) d = Math.min(d, dist[i + W - 1] + D2);
        }
        dist[i] = d;
      }
    }
    // 高さ（ふちが丸くなった厚み）
    const B = Math.max(3, 0.13 * Math.max(W - pad * 2, H - pad * 2));
    let h = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const t = Math.min(dist[i] / B, 1);
      h[i] = dist[i] > 0 ? B * 0.6 * Math.sqrt(1 - (1 - t) * (1 - t)) : 0;
    }
    const tmp = new Float32Array(N);
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 1; y < H - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
          const i = y * W + x;
          tmp[i] = (h[i - 1] + h[i] + h[i + 1]) / 3;
        }
      }
      for (let y = 1; y < H - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
          const i = y * W + x;
          h[i] = dist[i] > 0 ? (tmp[i - W] + tmp[i] + tmp[i + W]) / 3 : 0;
        }
      }
    }
    // 光
    const nl = (x, y, z) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
    const Lt = nl(-0.45, -0.62, 0.64);
    const H1 = nl(Lt[0], Lt[1], Lt[2] + 1);
    const L2 = nl(0.5, -0.35, 0.8);
    const H2 = nl(L2[0], L2[1], L2[2] + 1);
    const out = mg.createImageData(W, H);
    const o = out.data;
    let best = -1, bx = W * 0.3, by = H * 0.3;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const m = md[i * 4 + 3] / 255;
        if (m <= 0) continue;
        const ia = id[i * 4 + 3] / 255;
        let ir = id[i * 4] / 255, ig = id[i * 4 + 1] / 255, ib = id[i * 4 + 2] / 255;
        const pa = 0.2;
        let a = ia + pa * (1 - ia);
        let r = (ir * ia + tint[0] * pa * (1 - ia)) / a;
        let g = (ig * ia + tint[1] * pa * (1 - ia)) / a;
        let bb = (ib * ia + tint[2] * pa * (1 - ia)) / a;
        if (ia > 0.02) {
          const lum = 0.3 * r + 0.59 * g + 0.11 * bb;
          const k = 1 + 0.3 * ia;
          r = G.clamp(lum + (r - lum) * k, 0, 1) * (1 - 0.06 * ia);
          g = G.clamp(lum + (g - lum) * k, 0, 1) * (1 - 0.06 * ia);
          bb = G.clamp(lum + (bb - lum) * k, 0, 1) * (1 - 0.06 * ia);
        }
        const xm = x > 0 ? x - 1 : x, xp = x < W - 1 ? x + 1 : x;
        const ym = y > 0 ? y - 1 : y, yp = y < H - 1 ? y + 1 : y;
        const hx2 = h[y * W + xp] - h[y * W + xm];
        const hy2 = h[yp * W + x] - h[ym * W + x];
        const n = nl(-hx2 * 0.9, -hy2 * 0.9, 1);
        const diff = Math.max(0, n[0] * Lt[0] + n[1] * Lt[1] + n[2] * Lt[2]);
        const fres = Math.pow(1 - n[2], 1.2);
        const shade = 0.86 + 0.24 * diff;
        r *= shade; g *= shade; bb *= shade;
        const ek = G.clamp(fres * 0.75, 0, 0.85);
        a = a + ek * (1 - a) * 0.85;
        const er = ia > 0.3 ? r * 0.5 : 0.58, eg = ia > 0.3 ? g * 0.5 : 0.64, eb = ia > 0.3 ? bb * 0.5 : 0.72;
        r = r * (1 - ek) + er * ek;
        g = g * (1 - ek) + eg * ek;
        bb = bb * (1 - ek) + eb * ek;
        const sky = Math.max(0, -n[1]) * 0.3 * (1 - ia);
        r = r * (1 - sky) + 0.88 * sky;
        g = g * (1 - sky) + 0.95 * sky;
        bb = bb * (1 - sky) + 1.0 * sky;
        const d1 = Math.max(0, n[0] * H1[0] + n[1] * H1[1] + n[2] * H1[2]);
        const d2 = Math.max(0, n[0] * H2[0] + n[1] * H2[1] + n[2] * H2[2]);
        const s = Math.pow(d1, 70) * 1.1 + Math.pow(d2, 10) * 0.1;
        const s1 = Math.pow(d1, 70);
        if (s1 > best && fres > 0.05) { best = s1; bx = x; by = y; }
        const A = Math.min(1, a + s * 0.8);
        o[i * 4] = G.clamp((r * a + s) / A, 0, 1) * 255;
        o[i * 4 + 1] = G.clamp((g * a + s) / A, 0, 1) * 255;
        o[i * 4 + 2] = G.clamp((bb * a + s * 0.95) / A, 0, 1) * 255;
        o[i * 4 + 3] = A * m * 255;
      }
    }
    const big = G.canvas(W, H);
    big.getContext('2d').putImageData(out, 0, 0);
    // 窓用の小さい絵
    let small = big;
    if (!smallOnly) {
      const ks = gem.wsize / gem.psize;
      small = G.canvas(Math.max(2, Math.round(W * ks * 1.25)), Math.max(2, Math.round(H * ks * 1.25)));
      const sg = small.getContext('2d');
      sg.imageSmoothingQuality = 'high';
      sg.drawImage(big, 0, 0, small.width, small.height);
    }
    // ふち（ねじれた時の厚み）
    const edge = G.canvas(small.width, small.height);
    const eg2 = edge.getContext('2d');
    eg2.drawImage(mask, 0, 0, edge.width, edge.height);
    eg2.globalCompositeOperation = 'source-in';
    eg2.fillStyle = G.rgba(G.mix3(avg, [80, 90, 100], 0.55), 0.75);
    eg2.fillRect(0, 0, edge.width, edge.height);
    // 机に落ちる色の光（小さく描いてから大きくして、ぼかす）
    const lw = 18, lh = Math.max(6, Math.round(18 * H / W));
    const lpad = 7;
    const lc = G.canvas(lw + lpad * 2, lh + lpad * 2);
    const lg = lc.getContext('2d');
    lg.fillStyle = '#fff';
    lg.fillRect(0, 0, lc.width, lc.height);
    // 透明なところも、ほんのり色づく
    const tm = G.canvas(lw, lh);
    const tmg = tm.getContext('2d');
    tmg.drawImage(mask, 0, 0, lw, lh);
    tmg.globalCompositeOperation = 'source-in';
    tmg.fillStyle = G.rgb(G.mix3([255, 255, 255], avg, 0.28));
    tmg.fillRect(0, 0, lw, lh);
    lg.drawImage(tm, lpad, lpad);
    const ink2 = G.canvas(lw, lh);
    const i2 = ink2.getContext('2d');
    i2.drawImage(inkC, 0, 0, lw, lh);
    i2.globalCompositeOperation = 'destination-in';
    i2.drawImage(mask, 0, 0, lw, lh);
    lg.globalAlpha = 0.95;
    lg.drawImage(ink2, lpad, lpad);
    lg.globalAlpha = 0.5;
    lg.drawImage(ink2, lpad, lpad);
    const lightM = softUp(lc, 96);
    const glow = G.canvas(lw + lpad * 2, lh + lpad * 2);
    const gg = glow.getContext('2d');
    gg.drawImage(ink2, lpad, lpad);
    gg.drawImage(ink2, lpad, lpad);
    // 厚みのあるふちが光を集める（明るいふち）
    const cg = gg.createRadialGradient(glow.width / 2, glow.height / 2, 0, glow.width / 2, glow.height / 2, Math.max(lw, lh) * 0.35);
    cg.addColorStop(0, 'rgba(255,250,235,0.55)');
    cg.addColorStop(1, 'rgba(255,250,235,0)');
    gg.fillStyle = cg;
    gg.fillRect(0, 0, glow.width, glow.height);
    const lightG = softUp(glow, 96);

    gem.spr = {
      big: smallOnly ? null : big, small, edge, lightM, lightG,
      W, H, pad, k: kpx,
      hole: { x: hx, y: hy, r: hr },
      spec: { x: bx, y: by },
      avg,
    };
    // 穴から重心へのむき
    const cx = (ol.centroid.x - ox) * sc, cy = (ol.centroid.y - oy) * sc;
    gem.baseAng = -Math.atan2(cx - hx, cy - hy);
    gem.r = Math.hypot(cx - hx, cy - hy) * kpx * (gem.wsize / gem.psize);
    gem.down = (H - pad - hy) * kpx * (gem.wsize / gem.psize);
    return gem;
  };

  // 小さな絵をぼかしてから、何段階かに分けて大きくする（にじんだ光）
  function softUp(src, outW) {
    const w = src.width, h = src.height;
    const g0 = src.getContext('2d');
    const id = g0.getImageData(0, 0, w, h);
    const d = id.data;
    const tmp = new Float32Array(d.length);
    const R = 2;
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          for (let c = 0; c < 4; c++) {
            let s2 = 0, n = 0;
            for (let k = -R; k <= R; k++) {
              const xx = pass === 0 ? Math.min(w - 1, Math.max(0, x + k)) : x;
              const yy = pass === 1 ? Math.min(h - 1, Math.max(0, y + k)) : y;
              s2 += d[(yy * w + xx) * 4 + c];
              n++;
            }
            tmp[(y * w + x) * 4 + c] = s2 / n;
          }
        }
      }
      for (let i = 0; i < d.length; i++) d[i] = tmp[i];
    }
    const a = G.canvas(w, h);
    a.getContext('2d').putImageData(id, 0, 0);
    let cur = a;
    while (cur.width * 2 < outW) {
      const nx = G.canvas(cur.width * 2, cur.height * 2);
      const ng = nx.getContext('2d');
      ng.imageSmoothingQuality = 'high';
      ng.drawImage(cur, 0, 0, nx.width, nx.height);
      cur = nx;
    }
    const out = G.canvas(outW, Math.round((outW * h) / w));
    const og = out.getContext('2d');
    og.imageSmoothingQuality = 'high';
    og.drawImage(cur, 0, 0, out.width, out.height);
    return out;
  }

  function avgColor(strokes) {
    let r = 0, g = 0, b = 0, n = 0;
    strokes.forEach((st) => {
      const c = G.PALETTE[st.c];
      const w = st.pts.length + st.blobs.length * 10;
      r += c[0] * w; g += c[1] * w; b += c[2] * w; n += w;
    });
    return n ? [r / n, g / n, b / n] : [200, 210, 220];
  }

  // 宝石を描く（cx,cy = 穴の位置）
  M.drawGemAt = function (g, gem, x, y, scale, rot, tw, alpha, big) {
    const sp = gem.spr;
    if (!sp) return;
    const img = big && sp.big ? sp.big : sp.small;
    // kb: 絵の 1px が画面で何 CSS px になるか
    const kb = sp.k * scale * (big ? 1 : gem.wsize / gem.psize);
    g.save();
    g.translate(x, y);
    g.rotate(rot || 0);
    const ct = Math.cos(tw || 0);
    const st = Math.sin(tw || 0);
    const sx = Math.abs(ct) < 0.08 ? (ct < 0 ? -0.08 : 0.08) : ct;
    g.scale(sx, 1);
    g.rotate(-gem.baseAng);
    g.globalAlpha = (alpha == null ? 1 : alpha) * (0.78 + 0.22 * Math.abs(ct));
    const hw = sp.hole.x * kb, hh = sp.hole.y * kb;
    const dw = sp.W * kb, dh = sp.H * kb;
    if (Math.abs(st) > 0.05) {
      // ねじれたときに見える厚み
      const thick = dw * 0.07 * st / Math.max(0.3, Math.abs(sx));
      g.drawImage(sp.edge, -hw + thick, -hh, dw, dh);
    }
    g.drawImage(img, -hw, -hh, dw, dh);
    g.restore();
  };

  // ------------------------------------------------------------ シャンデリア
  M.layout = function () {
    L = G.L;
    const w = L.win;
    const ww = w.x1 - w.x0;
    const ay = L.rodY + L.rodR * 0.5;
    const old = M.gems.slice();
    M.strands = [];
    const nF = 9;
    for (let i = 0; i < nF; i++) {
      const bell = Math.cos(((i - (nF - 1) / 2) / ((nF - 1) / 2)) * Math.PI / 2);
      M.strands.push({
        x: w.x0 + ((i + 0.5) / nF) * ww, ay, back: false, scale: 1,
        L1: L.H * (0.014 + 0.03 * bell),
        maxD: (w.y1 - 10 - ay) * (0.5 + 0.5 * bell),
        nodes: [], gems: [], order: Math.abs(i - (nF - 1) / 2) + (i < nF / 2 ? 0 : 0.1),
      });
    }
    const nB = 8;
    for (let i = 0; i < nB; i++) {
      const bell = Math.cos(((i - (nB - 1) / 2) / ((nB - 1) / 2)) * Math.PI / 2);
      M.strands.push({
        x: w.x0 + ((i + 1) / (nF)) * ww, ay, back: true, scale: 0.86,
        L1: L.H * (0.05 + 0.03 * bell),
        maxD: (w.y1 - 14 - ay) * (0.42 + 0.48 * bell),
        nodes: [], gems: [], order: 100 + Math.abs(i - (nB - 1) / 2) + (i < nB / 2 ? 0 : 0.1),
      });
    }
    M.order = M.strands.slice().sort((a, b) => a.order - b.order);
    // ぶらさがっていた宝石を同じ順でつけなおす
    M.gems = [];
    old.forEach((gm) => {
      if (gm.spr) M.makeSprite(gm, true);
      const slot = M.reserve(gm);
      if (slot) M.attach(gm, slot, null);
    });
  };

  function chainBottom(s) {
    let y = s.ay;
    s.nodes.forEach((n) => (y += n.len));
    const last = s.gems[s.gems.length - 1];
    return { y, lastDown: last ? last.down * s.scale : 0 };
  }

  M.reserve = function (gem) {
    for (const back of [false, true]) {
      for (let level = 0; level < 12; level++) {
        for (const s of M.order) {
          if (s.back !== back || s.nodes.length !== level) continue;
          const cb = chainBottom(s);
          const len = level === 0 ? s.L1 : cb.lastDown + L.H * 0.012;
          const bottom = cb.y + len + gem.down * s.scale - s.ay;
          if (bottom <= s.maxD) return { s, level, len, replace: null };
        }
      }
    }
    // いっぱい → いちばん古い宝石と入れかわる（古い宝石は窓台へ）
    let oldest = null;
    M.gems.forEach((gm) => { if (!oldest || gm.id < oldest.id) oldest = gm; });
    if (!oldest) return null;
    return { s: oldest.strand, level: oldest.level, len: null, replace: oldest };
  };

  // 宝石の穴がつく位置（いまの物理状態）
  M.slotPos = function (slot) {
    const s = slot.s;
    if (slot.replace) {
      const n = s.nodes[slot.level];
      return { x: n.x, y: n.y };
    }
    if (slot.level === 0) return { x: s.x, y: s.ay + slot.len };
    const n = s.nodes[slot.level - 1];
    return { x: n.x, y: n.y + slot.len };
  };

  M.attach = function (gem, slot, vel, instant) {
    const s = slot.s;
    if (slot.replace) {
      const old = slot.replace;
      const i = M.gems.indexOf(old);
      if (i >= 0) M.gems.splice(i, 1);
      if (instant) M.jarAdd(old, M.jarPickCol(), true);
      else M.falling.push({ gem: old, x: old.cx, y: old.cy, vy: -60, rot: old.drawRot || 0, tw: 0, t: 0, col: M.jarPickCol() });
      s.gems[slot.level] = gem;
      // 次の糸の長さを合わせる
      if (s.nodes[slot.level + 1]) s.nodes[slot.level + 1].len = gem.down * s.scale + L.H * 0.012;
    } else {
      const p = M.slotPos(slot);
      s.nodes.push({ x: p.x, y: p.y, px: p.x - (vel ? vel.x : 0), py: p.y - (vel ? vel.y : 0), len: slot.len });
      s.gems.push(gem);
    }
    const n = s.nodes[slot.level];
    gem.strand = s;
    gem.level = slot.level;
    const r = gem.r * s.scale;
    gem.cx = n.x;
    gem.cy = n.y + r;
    gem.cpx = gem.cx - (vel ? vel.x : 0);
    gem.cpy = gem.cy - (vel ? vel.y : 0);
    gem.tw = gem.tw || 0;
    gem.tww = gem.tww || (Math.random() - 0.5) * 1.2;
    gem.gl = (Math.random() < 0.5 ? -1 : 1) * G.rr(0.35, 0.9);
    gem.glint = 0;
    gem.tinkle = 0;
    gem.phase = Math.random() * 10;
    gem.nx = n.x;
    gem.ny = n.y;
    M.gems.push(gem);
  };

  // ------------------------------------------------------------ 物理
  M.update = function (dt, wind, t, calm) {
    if (!L) return;
    const grav = 1500 * (L.H / 834);
    const sub = 3;
    const h = dt / sub;
    const windF = wind * 260 * (L.W / 1194);
    for (let k = 0; k < sub; k++) {
      for (const s of M.strands) {
        if (!s.nodes.length) continue;
        for (let j = 0; j < s.nodes.length; j++) {
          const n = s.nodes[j];
          const vx = (n.x - n.px) * 0.996, vy = (n.y - n.py) * 0.996;
          n.px = n.x; n.py = n.y;
          n.x += vx + windF * 0.3 * h * h;
          n.y += vy + grav * h * h;
        }
        for (const gm of s.gems) {
          if (!gm) continue;
          const local = windF * (0.85 + 0.3 * Math.sin(t * 1.3 + gm.phase));
          const vx = (gm.cx - gm.cpx) * 0.996, vy = (gm.cy - gm.cpy) * 0.996;
          gm.cpx = gm.cx; gm.cpy = gm.cy;
          gm.cx += vx + local * h * h;
          gm.cy += vy + grav * h * h;
        }
        for (let it = 0; it < 6; it++) {
          for (let j = 0; j < s.nodes.length; j++) {
            const n = s.nodes[j];
            const ax = j === 0 ? s.x : s.nodes[j - 1].x;
            const ay = j === 0 ? s.ay : s.nodes[j - 1].y;
            const dx = n.x - ax, dy = n.y - ay;
            const d = Math.hypot(dx, dy) || 0.001;
            const diff = (d - n.len) / d;
            if (j === 0) {
              n.x -= dx * diff;
              n.y -= dy * diff;
            } else {
              const p = s.nodes[j - 1];
              n.x -= dx * diff * 0.5; n.y -= dy * diff * 0.5;
              p.x += dx * diff * 0.5; p.y += dy * diff * 0.5;
            }
          }
          for (let j = 0; j < s.nodes.length; j++) {
            const gm = s.gems[j];
            if (!gm) continue;
            const n = s.nodes[j];
            const r = gm.r * s.scale;
            const dx = gm.cx - n.x, dy = gm.cy - n.y;
            const d = Math.hypot(dx, dy) || 0.001;
            const diff = (d - r) / d;
            const wn = 0.3, wg = 0.7;
            n.x += dx * diff * wn; n.y += dy * diff * wn;
            gm.cx -= dx * diff * wg; gm.cy -= dy * diff * wg;
          }
        }
      }
    }
    // ねじれ・きらめき
    nextTwinkle -= dt;
    tinkleCool -= dt;
    for (const gm of M.gems) {
      const n = gm.strand.nodes[gm.level];
      gm.nx = n.x;
      gm.ny = n.y;
      gm.drawRot = -Math.atan2(gm.cx - n.x, gm.cy - n.y);
      const torque = wind * 1.5 * Math.sin(t * 0.7 + gm.phase) + 0.22 * Math.sin(t * 0.43 + gm.phase * 2.1);
      gm.tww += (-1.3 * gm.tw - 0.42 * gm.tww + torque) * dt;
      gm.tw += gm.tww * dt;
      const gl = Math.pow(Math.max(0, Math.cos(gm.tw - gm.gl)), 140);
      gm.glint = Math.max(gm.glint * Math.pow(0.02, dt), gl);
      gm.tinkle -= dt;
      // 風が強いとき、ちりん
      const sp = Math.hypot(gm.cx - gm.cpx, gm.cy - gm.cpy) / Math.max(1e-3, dt / sub);
      if (sp > 160 && gm.tinkle <= 0 && tinkleCool <= 0 && Math.abs(wind) > 0.35) {
        G.Audio.tinkle(gm.id * 3 + gm.level, 0.022);
        gm.tinkle = 1.2;
        tinkleCool = 0.35;
      }
    }
    if (nextTwinkle <= 0 && M.gems.length && !calm) {
      const gm = G.pick(M.gems);
      gm.glint = Math.max(gm.glint, 1);
      nextTwinkle = G.rr(1.2, 4.5) / Math.sqrt(Math.max(1, M.gems.length / 4));
    }
    // 古い宝石は窓台のガラスびんへ（積もって、ときどきくずれる）
    const J = M.jarGeom();
    for (let i = M.falling.length - 1; i >= 0; i--) {
      const f = M.falling[i];
      f.t += dt;
      f.vy += grav * 0.6 * dt;
      f.x += (J.cx - f.x) * Math.min(1, dt * 2.2);
      f.y += f.vy * dt;
      f.rot += dt * 2;
      const land = M.jarLandY(f);
      if (f.y >= land) {
        M.falling.splice(i, 1);
        M.jarAdd(f.gem, f.col);
        G.Audio.tinkle(1, 0.035);
        G.Audio.jarCascade();
      }
    }
    for (const j of M.jar) {
      j.y += (j.ty - j.y) * Math.min(1, dt * 8);
      j.rot += (j.trot - j.rot) * Math.min(1, dt * 6);
    }
    for (let i = M.sparkles.length - 1; i >= 0; i--) {
      const s = M.sparkles[i];
      s.t += dt;
      if (s.t > s.dur) M.sparkles.splice(i, 1);
    }
  };

  // ------------------------------------------------------------ さわる
  M.swish = function (x0, y0, x1, y1, dt) {
    const vx = (x1 - x0), vy = (y1 - y0);
    const sp = Math.hypot(vx, vy);
    if (sp < 0.5) return;
    dt = Math.max(1 / 120, dt || 1 / 60);
    // 指の速さ (px/秒) → 1サブステップあたりの移動量
    const pvx = G.clamp(vx / dt, -1400, 1400), pvy = G.clamp(vy / dt, -1000, 1000);
    const hsub = 1 / 180;
    let hitCount = 0;
    for (const gm of M.gems) {
      const s = gm.strand;
      const rad = gm.wsize * s.scale * 0.55 + 14;
      const d = G.distSeg(gm.cx, gm.cy, x0, y0, x1, y1);
      if (d < rad) {
        hitCount++;
        const k = Math.min(1, sp / 30);
        const cvx = (gm.cx - gm.cpx), cvy = (gm.cy - gm.cpy);
        const tvx = pvx * 0.35 * hsub, tvy = pvy * 0.2 * hsub;
        // いまの速さとの差だけ押す（押しすぎない）
        gm.cpx -= G.clamp(tvx - cvx, -3, 3);
        gm.cpy -= G.clamp(tvy - cvy, -2, 2);
        gm.tww += (vx > 0 ? 1 : -1) * (1.5 + 2.5 * k) * (Math.random() < 0.3 ? -1 : 1);
        if (gm.tinkle <= 0) {
          G.Audio.tinkle(gm.id * 3 + gm.level + Math.floor(gm.cx / 40), 0.05);
          gm.tinkle = 0.25;
          gm.glint = 1;
        }
      }
    }
    if (hitCount >= 2 || (hitCount >= 1 && sp > 18 && M.gems.length >= 3)) G.Audio.swishSparkle();
  };

  M.tap = function (x, y) {
    let best = null, bd = 1e9;
    for (const gm of M.gems) {
      const d = Math.hypot(gm.cx - x, gm.cy - y);
      if (d < bd) { bd = d; best = gm; }
    }
    if (best && bd < best.wsize * best.strand.scale * 0.8 + 20) {
      best.tww += (Math.random() < 0.5 ? -1 : 1) * G.rr(5, 8);
      best.cpx -= (Math.random() - 0.5) * 8;
      best.glint = 1;
      G.Audio.tinkle(best.id * 3 + best.level, 0.06);
      M.sparkles.push({ x: best.cx, y: best.cy, t: 0, dur: 0.7, size: best.wsize * 1.2 });
      return true;
    }
    return false;
  };

  // ------------------------------------------------------------ 描画
  M.drawStrands = function (g, back) {
    for (const s of M.strands) {
      if (s.back !== back || !s.nodes.length) continue;
      // 糸
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(s.x, s.ay);
      s.nodes.forEach((n) => g.lineTo(n.x, n.y));
      g.strokeStyle = 'rgba(120,110,100,0.35)';
      g.lineWidth = 1.7;
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.85)';
      g.lineWidth = 0.9;
      g.stroke();
      // 結び目
      g.fillStyle = 'rgba(250,248,240,0.95)';
      g.beginPath();
      g.arc(s.x, s.ay + 1, 1.8, 0, Math.PI * 2);
      g.fill();
      for (let j = 0; j < s.nodes.length; j++) {
        const gm = s.gems[j];
        if (!gm || !gm.spr) continue;
        const n = s.nodes[j];
        M.drawGemAt(g, gm, n.x, n.y, s.scale, gm.drawRot, gm.tw, back ? 0.92 : 1, false);
        // 穴を通る糸
        g.strokeStyle = 'rgba(255,255,255,0.9)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(n.x, n.y - 3);
        g.lineTo(n.x + Math.sin(-gm.drawRot) * 2, n.y + 2);
        g.stroke();
      }
    }
  };

  M.drawGlints = function (g) {
    for (const gm of M.gems) {
      if (gm.glint < 0.03) continue;
      const sp = gm.spr;
      const s = gm.strand;
      // ハイライトの位置（ざっくり）
      const kb = sp.k * s.scale * (gm.wsize / gm.psize);
      const lx = (sp.spec.x - sp.hole.x) * kb * Math.cos(gm.tw), ly = (sp.spec.y - sp.hole.y) * kb;
      const rot = gm.drawRot - gm.baseAng;
      const x = gm.nx + lx * Math.cos(rot) - ly * Math.sin(rot);
      const y = gm.ny + lx * Math.sin(rot) + ly * Math.cos(rot);
      G.Scene.drawGlint(g, x, y, gm.wsize * s.scale * 0.95 * (0.6 + 0.4 * gm.glint), gm.glint * 0.95, 0);
    }
    for (const sk of M.sparkles) {
      const k = sk.t / sk.dur;
      G.Scene.drawGlint(g, sk.x, sk.y, sk.size * (0.6 + 0.6 * G.bump(k)), G.bump(k), k * 0.8);
    }
    for (const f of M.falling) {
      M.drawGemAt(g, f.gem, f.x, f.y - f.gem.r, 0.6, f.rot, 0, 1, false);
    }
  };

  // ------------------------------------------------------------ 窓台のガラスびん
  M.jar = [];
  const JCOLS = 5;
  M.jarGeom = function () {
    const w = L.W * 0.075, h = L.H * 0.1;
    const cx = L.win.x0 + L.W * 0.052;
    const bottom = L.sillY + L.sillH * 0.4;
    return { cx, bottom, w, h, x0: cx - w / 2, top: bottom - h };
  };
  function colHeights() {
    const hs = new Array(JCOLS).fill(0);
    for (const j of M.jar) hs[j.col] = Math.max(hs[j.col], j.h);
    return hs;
  }
  M.jarPickCol = function () {
    const hs = colHeights();
    let best = 0;
    for (let i = 1; i < JCOLS; i++) if (hs[i] + Math.random() * 6 < hs[best]) best = i;
    return best;
  };
  M.jarLandY = function (f) {
    const J = M.jarGeom();
    const hs = colHeights();
    return J.bottom - 4 - hs[f.col] - f.gem.wsize * 0.25;
  };
  M.jarAdd = function (gem, col, instant) {
    const J = M.jarGeom();
    const hs = colHeights();
    const size = gem.wsize * 0.6;
    const h = hs[col] + size * 0.55;
    const x = J.x0 + J.w * ((col + 0.5) / JCOLS) + (Math.random() - 0.5) * J.w * 0.08;
    const y = J.bottom - 4 - h + size * 0.3;
    M.jar.push({ gem, col, h, x, y: instant ? y : y - 20, ty: y, rot: Math.random() * 6, trot: (Math.random() - 0.5) * 1.2 });
    // あふれたら一番下（古いもの）がぬけて、山がくずれる
    if (Math.max(...colHeights()) > J.h * 0.85) {
      M.jar.shift();
      const nh = new Array(JCOLS).fill(0);
      M.jar.forEach((j) => {
        const sz = j.gem.wsize * 0.6;
        j.h = nh[j.col] + sz * 0.55;
        nh[j.col] = j.h;
        j.ty = J.bottom - 4 - j.h + sz * 0.3;
        j.trot += (Math.random() - 0.5) * 0.6;
      });
    }
    // となりも少しずれる
    M.jar.forEach((j) => { if (Math.abs(j.col - col) <= 1) j.trot += (Math.random() - 0.5) * 0.25; });
  };
  M.drawJar = function (g) {
    const J = M.jarGeom();
    const r = J.w * 0.12;
    // 影
    g.fillStyle = 'rgba(70,55,35,0.14)';
    g.beginPath();
    g.ellipse(J.cx + 4, J.bottom - 1, J.w * 0.55, J.h * 0.06, 0, 0, Math.PI * 2);
    g.fill();
    // びんの奥側
    g.save();
    G.roundRect(g, J.x0, J.top, J.w, J.h, r);
    g.fillStyle = 'rgba(225,238,240,0.22)';
    g.fill();
    g.clip();
    for (const j of M.jar) M.drawGemAt(g, j.gem, j.x, j.y - j.gem.r * 0.6, 0.6, j.rot, 0, 0.95, false);
    g.restore();
    // ガラスの光
    g.save();
    G.roundRect(g, J.x0, J.top, J.w, J.h, r);
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 1.6;
    g.stroke();
    g.strokeStyle = 'rgba(110,130,135,0.35)';
    g.lineWidth = 0.8;
    g.stroke();
    const lg = g.createLinearGradient(J.x0, 0, J.x0 + J.w, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0.0)');
    lg.addColorStop(0.15, 'rgba(255,255,255,0.45)');
    lg.addColorStop(0.24, 'rgba(255,255,255,0.0)');
    lg.addColorStop(0.8, 'rgba(255,255,255,0.0)');
    lg.addColorStop(0.88, 'rgba(255,255,255,0.25)');
    lg.addColorStop(1, 'rgba(255,255,255,0.0)');
    g.fillStyle = lg;
    G.roundRect(g, J.x0, J.top, J.w, J.h, r);
    g.fill();
    // 口のふち
    g.fillStyle = 'rgba(235,245,248,0.6)';
    g.beginPath();
    g.ellipse(J.cx, J.top + 2, J.w * 0.44, J.h * 0.045, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 1.2;
    g.stroke();
    g.restore();
  };

  // 机に落ちる色の光
  M.drawLight = function (g, sun) {
    if (!M.gems.length) return;
    // 宝石が増えて光が重なりすぎないように、数に応じて少しずつ淡くする
    const crowd = 1 / (1 + Math.max(0, M.gems.length - 8) * 0.022);
    g.save();
    for (const gm of M.gems) {
      const sp = gm.spr;
      if (!sp) continue;
      const p = G.Scene.project(gm.cx, gm.cy);
      const s = gm.strand;
      const size = gm.wsize * s.scale * (1.45 + 0.75 * p.k);
      const ct = Math.abs(Math.cos(gm.tw));
      const w = size * Math.max(0.22, ct) * 1.05;
      const hh = size * (sp.lightM.height / sp.lightM.width) * 1.35;
      const a = sun * (0.5 + 0.35 * ct) * (s.back ? 0.75 : 1) * crowd;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(-(gm.drawRot || 0) * 0.8);
      g.globalCompositeOperation = 'multiply';
      g.globalAlpha = a;
      g.drawImage(sp.lightM, -w / 2, -hh / 2, w, hh);
      g.globalCompositeOperation = 'screen';
      g.globalAlpha = a * 0.75;
      g.drawImage(sp.lightG, -w / 2, -hh / 2, w, hh);
      g.restore();
    }
    g.restore();
  };
})();
