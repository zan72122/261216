'use strict';
/*
  U字磁石（赤い本体・銀色の極）
  ローカル座標：曲がりの中心が原点、極は +x 方向（先端 x=73、腕は y=±26..±58）
  画面上では k 倍の大きさ。指でつかんだ点（gx,gy）が指についていく。
*/
const MAG = {
  RO: 58, RI: 26, TIP: 73, SIL: 43,
  BX0: -66, BY0: -66, BW: 150, BH: 132
};

function magUPath(g) {
  const { RO, RI, TIP } = MAG;
  g.beginPath();
  g.moveTo(TIP, -RO);
  g.lineTo(0, -RO);
  g.arc(0, 0, RO, -Math.PI / 2, Math.PI / 2, true);
  g.lineTo(TIP, RO);
  g.lineTo(TIP, RI);
  g.lineTo(0, RI);
  g.arc(0, 0, RI, Math.PI / 2, -Math.PI / 2, false);
  g.lineTo(TIP, -RI);
  g.closePath();
}

function makeMagnetSprites(scale) {
  const { BX0, BY0, BW, BH, RO, RI, TIP, SIL } = MAG;
  const mk = (pad) => {
    const c = document.createElement('canvas');
    c.width = Math.ceil((BW + pad * 2) * scale);
    c.height = Math.ceil((BH + pad * 2) * scale);
    const g = c.getContext('2d');
    g.scale(scale, scale);
    g.translate(-BX0 + pad, -BY0 + pad);
    return [c, g];
  };
  // 本体
  const [body, g] = mk(0);
  // 側面（厚み）
  g.save(); g.translate(2.2, 3.2); magUPath(g); g.fillStyle = '#7a0f14'; g.fill(); g.restore();
  g.save(); g.translate(2.2, 3.2); magUPath(g); g.clip();
  g.fillStyle = '#6e7379';
  g.fillRect(SIL, -RO - 2, TIP - SIL + 4, RO - RI + 4);
  g.fillRect(SIL, RI - 2, TIP - SIL + 4, RO - RI + 4);
  g.restore();
  // 上面
  magUPath(g);
  const lg = g.createLinearGradient(-50, -55, 60, 60);
  lg.addColorStop(0, '#ec3f42');
  lg.addColorStop(0.45, '#d4252b');
  lg.addColorStop(1, '#b0161d');
  g.fillStyle = lg;
  g.fill();
  // 銀色の極
  g.save();
  magUPath(g); g.clip();
  for (const s of [-1, 1]) {
    const y0 = s < 0 ? -RO : RI;
    const sg = g.createLinearGradient(SIL, 0, TIP, 0);
    sg.addColorStop(0, '#b7bdc4');
    sg.addColorStop(0.25, '#eef1f4');
    sg.addColorStop(0.55, '#c9ced4');
    sg.addColorStop(1, '#a2a9b1');
    g.fillStyle = sg;
    g.fillRect(SIL, y0, TIP - SIL + 2, RO - RI);
    // こまかい磨き目
    for (let k = 0; k < 14; k++) {
      g.fillStyle = k % 2 ? 'rgba(255,255,255,0.10)' : 'rgba(90,95,105,0.07)';
      g.fillRect(SIL, y0 + k * (RO - RI) / 14, TIP - SIL + 2, 1);
    }
  }
  g.fillStyle = 'rgba(70,20,20,0.55)';
  g.fillRect(SIL - 0.8, -RO, 1.6, RO - RI);
  g.fillRect(SIL - 0.8, RI, 1.6, RO - RI);
  // ふちの光と影（左上から光）
  g.lineWidth = 3;
  g.save(); g.translate(1.6, 1.6); magUPath(g); g.strokeStyle = 'rgba(255,215,205,0.55)'; g.stroke(); g.restore();
  g.save(); g.translate(-1.6, -1.6); magUPath(g); g.strokeStyle = 'rgba(60,0,5,0.35)'; g.stroke(); g.restore();
  // つや
  g.lineCap = 'round';
  g.beginPath(); g.arc(0, 0, 47, Math.PI * 1.02, Math.PI * 1.42);
  g.strokeStyle = 'rgba(255,255,255,0.30)'; g.lineWidth = 6; g.stroke();
  g.beginPath(); g.arc(0, 0, 47, Math.PI * 1.08, Math.PI * 1.30);
  g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 2.2; g.stroke();
  g.beginPath(); g.moveTo(4, -48); g.lineTo(36, -48);
  g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 4; g.stroke();
  g.beginPath(); g.moveTo(SIL + 4, -50); g.lineTo(TIP - 3, -50);
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 2; g.stroke();
  g.restore();

  // 影（ぼかし）
  const shadow = (blur, alpha, pad) => {
    const [c, s] = mk(pad);
    s.shadowColor = `rgba(40,30,20,${alpha})`;
    s.shadowBlur = blur * scale;
    s.shadowOffsetX = 2000 * scale;
    s.translate(-2000, 0);
    magUPath(s);
    s.fillStyle = '#000';
    s.fill();
    return { c, pad };
  };
  const soft = shadow(14, 0.55, 26);
  const contact = shadow(3, 0.6, 8);

  // 極を覆う砂鉄のかたまり（2段階）
  const coat = (n, rmin, rmax, spill, seed) => {
    const [c, s] = mk(0);
    const r = U.mulberry32(seed);
    for (const p of [-1, 1]) {
      for (let k = 0; k < n; k++) {
        const u = Math.pow(r(), 0.55);
        const x = SIL + 2 + u * (TIP - SIL - 2 + spill);
        const yy = RI - spill * 0.5 + r() * (RO - RI + spill);
        const rad = rmin + r() * (rmax - rmin);
        const sh = r();
        s.fillStyle = sh < 0.6 ? '#17171a' : sh < 0.9 ? '#29292e' : '#55575e';
        s.beginPath(); s.arc(x, p * yy, rad, 0, Math.PI * 2); s.fill();
      }
    }
    return c;
  };
  const coat1 = coat(260, 0.7, 1.6, 2, 11);
  const coat2 = coat(320, 1.0, 2.4, 9, 12);
  return { body, soft, contact, coat1, coat2, scale };
}

class Magnet {
  constructor(x, y, ang, k, dpr) {
    this.k = k;
    this.ang = ang;
    this.gx = 8; this.gy = 0;
    this.fx = x; this.fy = y; this.tx = x; this.ty = y;
    this.held = false; this.hop = null; this.lift = 0; this.settle = 0;
    this.load = 0; this.fill = 0;
    this.svx = 0; this.svy = 0;
    this.prevTips = null;
    this.events = [];
    this.tufts = Magnet.makeTufts();
    this.tipW = new Float32Array(this.tufts.length * 2);
    this.lsx = 0; this.lsy = 0;
    // 飛んでくる砂鉄
    this.FMAX = 420;
    this.fly = { n: 0, sx: new Float32Array(this.FMAX), sy: new Float32Array(this.FMAX), t: new Float32Array(this.FMAX),
      dur: new Float32Array(this.FMAX), tf: new Int16Array(this.FMAX), sz: new Float32Array(this.FMAX), cv: new Float32Array(this.FMAX) };
    // 落ちる砂鉄
    this.DMAX = 260;
    this.fall = { n: 0, x0: new Float32Array(this.DMAX), y0: new Float32Array(this.DMAX), x1: new Float32Array(this.DMAX),
      y1: new Float32Array(this.DMAX), t: new Float32Array(this.DMAX), dur: new Float32Array(this.DMAX), sz: new Float32Array(this.DMAX) };
    this.setScale(dpr);
    this.updateTips();
  }

  setScale(dpr) {
    this.dpr = dpr;
    this.sp = makeMagnetSprites(dpr * this.k);
  }

  static makeTufts() {
    const r = U.mulberry32(4242);
    const T = [];
    const add = (ax, ay, dx, dy, len, cx, cy) => {
      const l = Math.hypot(dx, dy); dx /= l; dy /= l;
      const n = Math.max(4, Math.round(len / 1.5));
      const g = [];
      for (let k = 0; k < n; k++) g.push({ t: (k + 0.5) / n, j: (r() - 0.5) * 1.8, rad: 1.55 - 0.85 * (k / n) + r() * 0.4, c: r() });
      T.push({ ax, ay, dx, dy, len, cx, cy, g, lf: 0.55 + 0.45 * r() });
    };
    for (const p of [1, -1]) {
      for (let k = 0; k < 9; k++) {
        const y = p * (28 + k * 3.75);
        add(MAG.TIP, y, 1, (y - p * 42) / 16 * 0.45 - p * 0.12, 13 + r() * 14, 0, -p * 0.3);
      }
      for (let k = 0; k < 6; k++) add(45 + k * 5.2, p * 59, 0.35, p, 6 + r() * 8, 0.25, 0);
      for (let k = 0; k < 4; k++) add(50 + k * 6, p * 25, 0.5, -p, 5 + r() * 5, 0.2, 0);
      add(MAG.TIP, p * 59, 0.9, p * 0.9, 15 + r() * 9, 0, -p * 0.2);
      add(MAG.TIP, p * 25, 1, -p * 0.6, 14 + r() * 8, 0, -p * 0.25);
    }
    return T;
  }

  l2w(lx, ly) {
    const c = Math.cos(this.ang) * this.k, s = Math.sin(this.ang) * this.k;
    const dx = lx - this.gx, dy = ly - this.gy;
    return [this.fx + c * dx - s * dy, this.fy + s * dx + c * dy];
  }
  w2l(wx, wy) {
    const c = Math.cos(this.ang) / this.k, s = Math.sin(this.ang) / this.k;
    const dx = wx - this.fx, dy = wy - this.fy;
    return [c * dx + s * dy + this.gx, -s * dx + c * dy + this.gy];
  }

  down(wx, wy) {
    const L = this.w2l(wx, wy);
    const m = 22 / this.k;
    if (L[0] > -60 - m && L[0] < 80 + m && L[1] > -60 - m && L[1] < 60 + m) {
      const cx = U.clamp(L[0], -56, 72), cy = U.clamp(L[1], -56, 56);
      const a = this.l2w(cx, cy);
      this.gx = cx; this.gy = cy; this.fx = a[0]; this.fy = a[1];
      this.tx = wx; this.ty = wy;
      this.held = true;
      this.events.push('grab');
    } else {
      const a = this.l2w(8, 0);
      this.gx = 8; this.gy = 0; this.fx = a[0]; this.fy = a[1];
      this.hop = { t: 0, dur: 0.36, x0: a[0], y0: a[1] };
      this.tx = wx; this.ty = wy;
      this.held = true;
    }
    this.prevTips = null;
  }
  move(wx, wy) { this.tx = wx; this.ty = wy; }
  up() {
    if (!this.held) return;
    this.held = false;
    this.events.push('release');
  }

  update(dt, vw, vh, seaY) {
    const px = this.fx, py = this.fy;
    if (this.hop) {
      const h = this.hop;
      h.t += dt;
      const s = Math.min(1, h.t / h.dur);
      const e = s < 0.5 ? 2 * s * s : 1 - 2 * (1 - s) * (1 - s);
      this.fx = h.x0 + (this.tx - h.x0) * e;
      this.fy = h.y0 + (this.ty - h.y0) * e;
      this.lift = Math.sin(Math.PI * s) * 0.9;
      if (s >= 1) { this.hop = null; this.events.push('land'); this.prevTips = null; }
    } else if (this.held) {
      const kk = 1 - Math.exp(-dt * 24);
      this.fx += (this.tx - this.fx) * kk;
      this.fy += (this.ty - this.fy) * kk;
      this.lift += (0.05 - this.lift) * Math.min(1, dt * 10);
    } else {
      this.lift += (0 - this.lift) * Math.min(1, dt * 10);
    }
    // 画面の外へ行きすぎない
    const mg = 20;
    this.fx = U.clamp(this.fx, mg, vw - mg);
    this.fy = U.clamp(this.fy, Math.max(mg, seaY * 0.6), vh - mg);
    const vx = (this.fx - px) / Math.max(dt, 1e-3), vy = (this.fy - py) / Math.max(dt, 1e-3);
    const a = Math.min(1, dt * 9);
    this.svx += (vx - this.svx) * a; this.svy += (vy - this.svy) * a;
    const sp = Math.hypot(this.svx, this.svy);
    if (sp > 45 && !this.hop) {
      const tgt = Math.atan2(this.svy, this.svx);
      const d = U.angWrap(tgt - this.ang);
      this.ang += d * Math.min(1, dt * (1.5 + 9 * Math.min(1, sp / 500)));
    }
    // ひげの揺れ（ローカル座標での慣性）
    const c = Math.cos(this.ang), s = Math.sin(this.ang);
    const lvx = c * this.svx + s * this.svy, lvy = -s * this.svx + c * this.svy;
    const tx = U.clamp(-lvx * 0.012, -6, 6), ty = U.clamp(-lvy * 0.012, -6, 6);
    this.lsx += (tx - this.lsx) * Math.min(1, dt * 8);
    this.lsy += (ty - this.lsy) * Math.min(1, dt * 8);
    // 見た目のひげの量
    const target = 1 - Math.exp(-this.load / 320);
    this.fill += (target - this.fill) * Math.min(1, dt * (target > this.fill ? 3 : 7));
    this.updateTips();
    this.updateParticles(dt);
  }

  tuftCurve(T, f) {
    const L = T.len * (0.35 + 0.65 * f);
    const sw = L / 20;
    const p2x = T.ax + T.dx * L + T.cx * L + this.lsx * sw;
    const p2y = T.ay + T.dy * L + T.cy * L + this.lsy * sw;
    const p1x = T.ax + T.dx * L * 0.55 + this.lsx * sw * 0.3;
    const p1y = T.ay + T.dy * L * 0.55 + this.lsy * sw * 0.3;
    return [p1x, p1y, p2x, p2y];
  }
  tuftFill(T) { return U.clamp(this.fill * 1.25 - (1 - T.lf) * 0.35, 0, 1); }

  updateTips() {
    for (let i = 0; i < this.tufts.length; i++) {
      const T = this.tufts[i];
      const f = Math.max(0.15, this.tuftFill(T));
      const cv = this.tuftCurve(T, f);
      const w = this.l2w(cv[2], cv[3]);
      this.tipW[i * 2] = w[0]; this.tipW[i * 2 + 1] = w[1];
    }
  }

  spawnFly(x, y) {
    const F = this.fly;
    if (F.n >= this.FMAX) return;
    const i = F.n++;
    F.sx[i] = x; F.sy[i] = y; F.t[i] = 0; F.dur[i] = 0.26 + Math.random() * 0.3;
    F.tf[i] = (Math.random() * this.tufts.length) | 0;
    F.sz[i] = 0.7 + Math.random() * 0.8;
    F.cv[i] = (Math.random() - 0.5) * 34;
  }

  // 落とす：前方に山をつくる
  drop(amount, beach) {
    amount = Math.min(amount, this.load);
    if (amount < 15) { this.load -= amount; return 0; }
    this.load -= amount;
    const vol = amount * 0.28;
    const k = this.k;
    const pts = [[94, 0, 0.7], [84, 46, 0.15], [84, -46, 0.15]];
    for (const [lx, ly, fr] of pts) {
      const w = this.l2w(lx, ly);
      beach.addPour(w[0], w[1], vol * fr, 0.45, 7 * k);
    }
    const D = this.fall;
    const n = Math.min(120, 24 + amount * 0.12);
    for (let j = 0; j < n && D.n < this.DMAX; j++) {
      const ti = (Math.random() * this.tufts.length) | 0;
      const p = pts[Math.random() < 0.7 ? 0 : (Math.random() < 0.5 ? 1 : 2)];
      const w = this.l2w(p[0] + (Math.random() - 0.5) * 18, p[1] + (Math.random() - 0.5) * 18);
      const i = D.n++;
      D.x0[i] = this.tipW[ti * 2]; D.y0[i] = this.tipW[ti * 2 + 1];
      D.x1[i] = w[0]; D.y1[i] = w[1];
      D.t[i] = -Math.random() * 0.2; D.dur[i] = 0.22 + Math.random() * 0.2; D.sz[i] = 1 + Math.random() * 1.3;
    }
    return amount;
  }

  updateParticles(dt) {
    const F = this.fly;
    for (let i = 0; i < F.n; i++) {
      F.t[i] += dt / F.dur[i];
      if (F.t[i] >= 1) {
        const j = --F.n;
        F.sx[i] = F.sx[j]; F.sy[i] = F.sy[j]; F.t[i] = F.t[j]; F.dur[i] = F.dur[j]; F.tf[i] = F.tf[j]; F.sz[i] = F.sz[j]; F.cv[i] = F.cv[j];
        i--;
      }
    }
    const D = this.fall;
    for (let i = 0; i < D.n; i++) {
      D.t[i] += dt / D.dur[i];
      if (D.t[i] >= 1) {
        const j = --D.n;
        D.x0[i] = D.x0[j]; D.y0[i] = D.y0[j]; D.x1[i] = D.x1[j]; D.y1[i] = D.y1[j]; D.t[i] = D.t[j]; D.dur[i] = D.dur[j]; D.sz[i] = D.sz[j];
        i--;
      }
    }
  }

  bounds() {
    const r = 230 * this.k;
    return [this.fx - r, this.fy - r, this.fx + r, this.fy + r];
  }

  // 地面の砂鉄が磁力線にそって立ち上がる
  drawBristles(ctx, dpr, b) {
    const k = this.k;
    const N = this.l2w(60, 42), S = this.l2w(60, -42);
    const mx = (N[0] + S[0]) / 2, my = (N[1] + S[1]) / 2;
    const R = 140 * k;
    const { W, H, cell, pile, scat } = b;
    const x0 = Math.max(0, Math.floor((mx - R) / cell)), x1 = Math.min(W - 1, Math.ceil((mx + R) / cell));
    const y0 = Math.max(0, Math.floor((my - R) / cell)), y1 = Math.min(H - 1, Math.ceil((my + R) / cell));
    const R2 = R * R;
    const k2 = 1100 * k * k;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const main = new Path2D(), shad = new Path2D();
    let cnt = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * W + x;
        const dens = Math.min(1, pile[i] * 7 + Math.max(0, scat[i] - 0.2) * 1.3);
        if (dens < 0.06) continue;
        const px = (x + 0.5) * cell + (U.hash2(x, y) - 0.5) * cell * 0.9;
        const py = (y + 0.5) * cell + (U.hash2(y + 77, x) - 0.5) * cell * 0.9;
        if ((px - mx) * (px - mx) + (py - my) * (py - my) > R2) continue;
        const ax = px - N[0], ay = py - N[1], bx = px - S[0], by = py - S[1];
        const ra2 = ax * ax + ay * ay + 40, rb2 = bx * bx + by * by + 40;
        const ra3 = ra2 * Math.sqrt(ra2), rb3 = rb2 * Math.sqrt(rb2);
        let Bx = ax / ra3 - bx / rb3, By = ay / ra3 - by / rb3;
        const str = Math.min(1, (1 / ra2 + 1 / rb2) * k2);
        const len = dens * str * 11 * k * (0.7 + 0.6 * U.hash2(x + 5, y + 9));
        if (len < 1.1) continue;
        const bl = Math.hypot(Bx, By) || 1;
        Bx /= bl; By /= bl;
        const nx = ra2 < rb2 ? ax : bx, ny = ra2 < rb2 ? ay : by;
        if (Bx * nx + By * ny > 0) { Bx = -Bx; By = -By; }
        main.moveTo(px, py); main.lineTo(px + Bx * len, py + By * len);
        shad.moveTo(px + 0.6, py + 0.8); shad.lineTo(px + Bx * len * 0.4 + len * 0.55, py + By * len * 0.4 + len * 0.65);
        cnt++;
      }
    }
    if (!cnt) return;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(70,58,44,0.20)';
    ctx.lineWidth = 1.5;
    ctx.stroke(shad);
    ctx.strokeStyle = 'rgba(18,18,21,0.92)';
    ctx.lineWidth = 1.35;
    ctx.stroke(main);
  }

  draw(ctx, dpr, b) {
    const k = this.k, sp = this.sp;
    const { BX0, BY0, BW, BH } = MAG;
    this.drawBristles(ctx, dpr, b);
    const L = this.lift;
    const c = Math.cos(this.ang), s = Math.sin(this.ang);
    const ck = c * k, sk = s * k;
    const ox = this.fx - (ck * this.gx - sk * this.gy), oy = this.fy - (sk * this.gx + ck * this.gy);
    // 影
    const sox = (3 + 16 * L) * k, soy = (4 + 18 * L) * k;
    ctx.setTransform(dpr * ck, dpr * sk, -dpr * sk, dpr * ck, dpr * (ox + sox), dpr * (oy + soy));
    ctx.globalAlpha = 0.5 * (1 - 0.35 * L);
    ctx.drawImage(sp.soft.c, BX0 - sp.soft.pad, BY0 - sp.soft.pad, BW + sp.soft.pad * 2, BH + sp.soft.pad * 2);
    const ca = Math.max(0, 0.55 - L * 2.5);
    if (ca > 0.01) {
      ctx.setTransform(dpr * ck, dpr * sk, -dpr * sk, dpr * ck, dpr * (ox + 1.4 * k), dpr * (oy + 1.8 * k));
      ctx.globalAlpha = ca;
      ctx.drawImage(sp.contact.c, BX0 - sp.contact.pad, BY0 - sp.contact.pad, BW + sp.contact.pad * 2, BH + sp.contact.pad * 2);
    }
    ctx.globalAlpha = 1;
    // 落ちていく砂鉄
    this.drawFall(ctx, dpr);
    // 本体（持ち上げると少し大きく）
    const sc = 1 + 0.07 * L;
    const cx = this.fx, cy = this.fy;
    const bx = cx + (ox - cx) * sc, by = cy + (oy - cy) * sc;
    ctx.setTransform(dpr * ck * sc, dpr * sk * sc, -dpr * sk * sc, dpr * ck * sc, dpr * bx, dpr * by);
    ctx.drawImage(sp.body, BX0, BY0, BW, BH);
    // 極についた砂鉄
    const f = this.fill;
    const a1 = U.smoothstep(0.03, 0.4, f), a2 = U.smoothstep(0.35, 0.9, f);
    if (a1 > 0.01) { ctx.globalAlpha = a1; ctx.drawImage(sp.coat1, BX0, BY0, BW, BH); }
    if (a2 > 0.01) { ctx.globalAlpha = a2; ctx.drawImage(sp.coat2, BX0, BY0, BW, BH); }
    ctx.globalAlpha = 1;
    if (f > 0.02) this.drawTufts(ctx);
    // 飛んでくる砂鉄
    this.drawFly(ctx, dpr);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  drawTufts(ctx) {
    const p0 = new Path2D(), p1 = new Path2D(), p2 = new Path2D(), p3 = new Path2D();
    const sp1 = new Path2D(), sp2 = new Path2D();
    const paths = [p0, p1, p2];
    for (const T of this.tufts) {
      const f = this.tuftFill(T);
      if (f <= 0.01) continue;
      const [q1x, q1y, q2x, q2y] = this.tuftCurve(T, f);
      const nx = -T.dy, ny = T.dx;
      const vis = f * 1.15;
      // ひげの芯（細い線）
      const te = Math.min(1, vis);
      const ue = 1 - te;
      const ex = ue * ue * T.ax + 2 * ue * te * q1x + te * te * q2x, ey = ue * ue * T.ay + 2 * ue * te * q1y + te * te * q2y;
      const mx = (T.ax + ex) * 0.5, my = (T.ay + ey) * 0.5;
      sp1.moveTo(T.ax, T.ay); sp1.quadraticCurveTo(q1x * te + T.ax * ue, q1y * te + T.ay * ue, ex, ey);
      sp2.moveTo(T.ax, T.ay); sp2.lineTo(mx, my);
      for (const g of T.g) {
        if (g.t > vis) break;
        const t = g.t, u = 1 - t;
        const x = u * u * T.ax + 2 * u * t * q1x + t * t * q2x + nx * g.j * (1 - 0.5 * t);
        const y = u * u * T.ay + 2 * u * t * q1y + t * t * q2y + ny * g.j * (1 - 0.5 * t);
        const r = g.rad;
        const P = g.c < 0.55 ? p0 : g.c < 0.88 ? p1 : p2;
        P.moveTo(x + r, y); P.arc(x, y, r, 0, Math.PI * 2);
        if (g.c > 0.93) { p3.moveTo(x - r * 0.3 + 0.6, y - r * 0.3); p3.arc(x - r * 0.3, y - r * 0.3, 0.6, 0, Math.PI * 2); }
      }
    }
    // 極と極のあいだに渡る砂鉄の橋
    const f = this.fill;
    const bb = [5, 10, 15, 21, 27];
    for (let k = 0; k < bb.length; k++) {
      const vis = U.clamp((f - 0.22 - k * 0.12) * 4, 0, 1);
      if (vis <= 0) continue;
      const b = bb[k];
      const n = 26;
      for (let j = 0; j <= n; j++) {
        const t = j / n;
        if (Math.abs(t - 0.5) * 2 > vis) continue;
        const u = 1 - t;
        const x = u * u * (MAG.TIP - 1) + 2 * u * t * (MAG.TIP + 2 * b + this.lsx) + t * t * (MAG.TIP - 1);
        const y = u * u * 27 + 2 * u * t * this.lsy + t * t * -27;
        const h = U.hash2(j * 13 + k, k * 7);
        const r = 1.1 + 0.9 * h;
        const P = paths[h < 0.6 ? 0 : h < 0.9 ? 1 : 2];
        const jx = (U.hash2(j, k + 40) - 0.5) * 1.8;
        P.moveTo(x + jx + r, y); P.arc(x + jx, y, r, 0, Math.PI * 2);
      }
    }
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 2.4; ctx.stroke(sp2);
    ctx.lineWidth = 1.1; ctx.stroke(sp1);
    ctx.fillStyle = '#141417'; ctx.fill(p0);
    ctx.fillStyle = '#26262b'; ctx.fill(p1);
    ctx.fillStyle = '#45474e'; ctx.fill(p2);
    ctx.fillStyle = 'rgba(200,205,215,0.85)'; ctx.fill(p3);
  }

  drawFly(ctx, dpr) {
    const F = this.fly;
    if (!F.n) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const pm = new Path2D(), ps = new Path2D();
    for (let i = 0; i < F.n; i++) {
      const t = F.t[i];
      const e = Math.pow(t, 1.7);
      const tf = F.tf[i];
      const tx = this.tipW[tf * 2], ty = this.tipW[tf * 2 + 1];
      const dx = tx - F.sx[i], dy = ty - F.sy[i];
      const dl = Math.hypot(dx, dy) || 1;
      const arc = Math.sin(Math.PI * t) * F.cv[i] * Math.min(1, dl / 80);
      const x = F.sx[i] + dx * e - dy / dl * arc;
      const y = F.sy[i] + dy * e + dx / dl * arc;
      const z = Math.sin(Math.PI * Math.min(1, t * 1.3)) * 0.8;
      const r = F.sz[i] * (1 + 0.3 * z);
      pm.moveTo(x + r, y); pm.arc(x, y, r, 0, Math.PI * 2);
      const sx = x + z * 6, sy = y + z * 7;
      ps.moveTo(sx + r, sy); ps.arc(sx, sy, r, 0, Math.PI * 2);
    }
    ctx.fillStyle = 'rgba(60,48,36,0.16)'; ctx.fill(ps);
    ctx.fillStyle = '#1a1a1e'; ctx.fill(pm);
  }

  drawFall(ctx, dpr) {
    const D = this.fall;
    if (!D.n) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const pm = new Path2D(), ps = new Path2D();
    for (let i = 0; i < D.n; i++) {
      const t = Math.max(0, D.t[i]);
      const e = t * t;
      const x = D.x0[i] + (D.x1[i] - D.x0[i]) * e, y = D.y0[i] + (D.y1[i] - D.y0[i]) * e;
      const z = 1 - e;
      const r = D.sz[i] * (1 + 0.4 * z);
      pm.moveTo(x + r, y); pm.arc(x, y, r, 0, Math.PI * 2);
      const sx = D.x1[i] + (x - D.x1[i]) * 0.3 + z * 5, sy = D.y1[i] + (y - D.y1[i]) * 0.3 + z * 6;
      ps.moveTo(sx + r, sy); ps.arc(sx, sy, r, 0, Math.PI * 2);
    }
    ctx.fillStyle = 'rgba(60,48,36,0.16)'; ctx.fill(ps);
    ctx.fillStyle = '#1a1a1e'; ctx.fill(pm);
  }
}
