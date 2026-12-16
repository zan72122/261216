// どんぐりの海 — 粒（どんぐり）と大きな実の 2D 位置ベース物理
// 箱のローカル座標で計算する。x: 0..W（内側の幅）、y: 0（ガラス上端）..H（底）。上方向はマイナス。
(function (G) {
  'use strict';
  const D03 = G.D03 || (G.D03 = {});

  const SUB_DT = 1 / 240;

  class Sim {
    constructor(W, H, cap) {
      this.W = W; this.H = H; this.cap = cap;
      this.n = 0;
      this.x = new Float64Array(cap); this.y = new Float64Array(cap);
      this.px = new Float64Array(cap); this.py = new Float64Array(cap);
      this.r = new Float64Array(cap); this.im = new Float64Array(cap);
      this.ang = new Float64Array(cap); this.kind = new Int16Array(cap);
      this.hit = new Float64Array(cap); // 直近の衝突の強さ（音用）
      this.bigs = [];
      this.gx = 0; this.gy = 2000;
      this.ceil = -260;
      this.cell = 40;
      this.top = 320; // グリッドの上方向の余白
      this.cols = Math.ceil(W / this.cell) + 2;
      this.rows = Math.ceil((H + this.top) / this.cell) + 2;
      this.ncell = this.cols * this.rows;
      this.cstart = new Int32Array(this.ncell + 1);
      this.ccount = new Int32Array(this.ncell);
      this.cidx = new Int32Array(cap);
      this.sorted = new Int32Array(cap);
      this.musS = 0.55; this.musK = 0.35; // 粒どうしの摩擦
      this.wallMuS = 0.6; this.wallMuK = 0.4;
      this.damp = 0.9992;
      this.impact = 0; // 1フレームの衝突エネルギー（音用）
      this.maxStep = 5.5; // 1サブステップの最大移動量
    }

    add(x, y, r, kind) {
      const i = this.n++;
      this.x[i] = x; this.y[i] = y; this.px[i] = x; this.py[i] = y;
      this.r[i] = r; this.im[i] = 1 / (r * r); this.kind[i] = kind;
      this.ang[i] = Math.random() * Math.PI * 2;
      return i;
    }

    addBig(x, y, r, opts) {
      const b = Object.assign({
        x, y, px: x, py: y, r, im: 1 / (r * r * 1.0), gscale: 1,
        nudgeX: 0, nudgeY: 0, solid: true, tilt: 0, vtilt: 0,
      }, opts || {});
      this.bigs.push(b);
      return b;
    }

    // 大きな実を置く前に、重なる粒をそっと押しのける（速度は足さない）
    clearRoom(x, y, r) {
      for (let i = 0; i < this.n; i++) {
        const dx = this.x[i] - x, dy = this.y[i] - y, rr = r + this.r[i];
        const d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2) || 0.01, push = rr - d;
        let nx = dx / d, ny = dy / d;
        if (ny > 0.2) ny = 0.2; // 下へはあまり押さない
        this.x[i] += nx * push; this.y[i] += ny * push - push * 0.3;
        this.px[i] = this.x[i]; this.py[i] = this.y[i];
      }
    }

    removeBig(b) {
      const k = this.bigs.indexOf(b);
      if (k >= 0) this.bigs.splice(k, 1);
    }

    // 粒 i に速度（px/s）を与える
    kick(i, vx, vy) {
      this.px[i] = this.x[i] - vx * SUB_DT;
      this.py[i] = this.y[i] - vy * SUB_DT;
    }
    addVel(i, vx, vy) {
      this.px[i] -= vx * SUB_DT;
      this.py[i] -= vy * SUB_DT;
    }
    vel(i) {
      return [(this.x[i] - this.px[i]) / SUB_DT, (this.y[i] - this.py[i]) / SUB_DT];
    }

    buildGrid() {
      const n = this.n, cs = this.cell, cols = this.cols, rows = this.rows;
      const cc = this.ccount; cc.fill(0);
      for (let i = 0; i < n; i++) {
        let cx = ((this.x[i] / cs) | 0) + 1; let cy = (((this.y[i] + this.top) / cs) | 0) + 1;
        if (cx < 0) cx = 0; else if (cx >= cols) cx = cols - 1;
        if (cy < 0) cy = 0; else if (cy >= rows) cy = rows - 1;
        const c = cx + cy * cols;
        this.cidx[i] = c; cc[c]++;
      }
      const st = this.cstart; let acc = 0;
      for (let c = 0; c < this.ncell; c++) { st[c] = acc; acc += cc[c]; }
      st[this.ncell] = acc;
      cc.fill(0);
      for (let i = 0; i < n; i++) { const c = this.cidx[i]; this.sorted[st[c] + cc[c]++] = i; }
    }

    contact(i, j, friction) {
      const x = this.x, y = this.y;
      const dx = x[j] - x[i], dy = y[j] - y[i];
      const rr = this.r[i] + this.r[j];
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr || d2 < 1e-12) return;
      const d = Math.sqrt(d2), pen = rr - d, nx = dx / d, ny = dy / d;
      if (friction) {
        const an = ((x[j] - this.px[j]) - (x[i] - this.px[i])) * nx + ((y[j] - this.py[j]) - (y[i] - this.py[i])) * ny;
        if (an < -0.5) { const e = -an; this.impact += e; if (e > this.hit[i]) this.hit[i] = e; }
      }
      const wi = this.im[i], wj = this.im[j], ws = wi + wj;
      const ci = pen * wi / ws, cj = pen * wj / ws;
      x[i] -= nx * ci; y[i] -= ny * ci; x[j] += nx * cj; y[j] += ny * cj;
      if (friction) {
        const rvx = (x[j] - this.px[j]) - (x[i] - this.px[i]);
        const rvy = (y[j] - this.py[j]) - (y[i] - this.py[i]);
        const rn = rvx * nx + rvy * ny;
        const tx = rvx - rn * nx, ty = rvy - rn * ny;
        const tl = Math.sqrt(tx * tx + ty * ty);
        if (tl > 1e-9) {
          const f = tl < this.musS * pen ? 1 : Math.min(this.musK * pen / tl, 1);
          const fx = tx * f, fy = ty * f;
          x[i] += fx * wi / ws; y[i] += fy * wi / ws;
          x[j] -= fx * wj / ws; y[j] -= fy * wj / ws;
        }
      }
    }

    contactBig(b, i, friction) {
      const x = this.x, y = this.y;
      const dx = x[i] - b.x, dy = y[i] - b.y;
      const rr = b.r + this.r[i];
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr || d2 < 1e-12) return;
      const d = Math.sqrt(d2), pen = rr - d, nx = dx / d, ny = dy / d;
      const wb = b.im, wi = this.im[i], ws = wb + wi;
      const cb = pen * wb / ws, ci = pen * wi / ws;
      b.x -= nx * cb; b.y -= ny * cb; x[i] += nx * ci; y[i] += ny * ci;
      if (friction) {
        const rvx = (x[i] - this.px[i]) - (b.x - b.px);
        const rvy = (y[i] - this.py[i]) - (b.y - b.py);
        const rn = rvx * nx + rvy * ny;
        const tx = rvx - rn * nx, ty = rvy - rn * ny;
        const tl = Math.sqrt(tx * tx + ty * ty);
        if (tl > 1e-9) {
          const f = tl < this.musS * pen ? 1 : Math.min(this.musK * pen / tl, 1);
          const fx = tx * f, fy = ty * f;
          b.x += fx * wb / ws; b.y += fy * wb / ws;
          x[i] -= fx * wi / ws; y[i] -= fy * wi / ws;
        }
      }
    }

    contactBigBig(a, b) {
      const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr || d2 < 1e-12) return;
      const d = Math.sqrt(d2), pen = rr - d, nx = dx / d, ny = dy / d;
      let wa = a.im, wb = b.im;
      if (wa + wb <= 0) { wa = 1; wb = 1; }
      const ws = wa + wb;
      a.x -= nx * pen * wa / ws; a.y -= ny * pen * wa / ws;
      b.x += nx * pen * wb / ws; b.y += ny * pen * wb / ws;
    }

    walls(i) {
      const r = this.r[i], W = this.W, H = this.H;
      let x = this.x[i], y = this.y[i];
      if (y > H - r) {
        const pen = y - (H - r); y = H - r;
        const t = x - this.px[i];
        if (Math.abs(t) < this.wallMuS * pen) x = this.px[i];
        else x -= Math.sign(t) * Math.min(this.wallMuK * pen, Math.abs(t));
        const e = (y - this.py[i]); if (e > 0.6) this.impact += e * 0.5;
      }
      if (x < r) {
        const pen = r - x; x = r;
        const t = y - this.py[i];
        if (Math.abs(t) < this.wallMuS * pen * 0.6) y = this.py[i];
        else y -= Math.sign(t) * Math.min(this.wallMuK * pen * 0.6, Math.abs(t));
      } else if (x > W - r) {
        const pen = x - (W - r); x = W - r;
        const t = y - this.py[i];
        if (Math.abs(t) < this.wallMuS * pen * 0.6) y = this.py[i];
        else y -= Math.sign(t) * Math.min(this.wallMuK * pen * 0.6, Math.abs(t));
      }
      if (y < this.ceil + r) y = this.ceil + r;
      this.x[i] = x; this.y[i] = y;
    }

    wallsBig(b) {
      const r = b.r;
      if (b.y > this.H - r) { b.y = this.H - r; b.x += (b.px - b.x) * 0.3; }
      if (b.x < r) b.x = r; else if (b.x > this.W - r) b.x = this.W - r;
      if (b.y < this.ceil + r) b.y = this.ceil + r;
    }

    step(iters) {
      const dt = SUB_DT, dt2 = dt * dt, n = this.n;
      const gx = this.gx * dt2, gy = this.gy * dt2, damp = this.damp, ms = this.maxStep;
      for (let i = 0; i < n; i++) {
        let vx = (this.x[i] - this.px[i]) * damp, vy = (this.y[i] - this.py[i]) * damp;
        const v2 = vx * vx + vy * vy;
        if (v2 > ms * ms) { const s = ms / Math.sqrt(v2); vx *= s; vy *= s; }
        this.px[i] = this.x[i]; this.py[i] = this.y[i];
        this.x[i] += vx + gx; this.y[i] += vy + gy;
      }
      for (const b of this.bigs) {
        const bd = b.damp != null ? b.damp : 0.999;
        let vx = (b.x - b.px) * bd, vy = (b.y - b.py) * bd;
        if (b.im === 0) { vx = 0; vy = 0; } // 運動学モード：押されても動かず、自分の速度も持たない
        const v2 = vx * vx + vy * vy, mb = 2.2;
        if (v2 > mb * mb) { const s = mb / Math.sqrt(v2); vx *= s; vy *= s; }
        b.px = b.x; b.py = b.y;
        if (b.im !== 0) { b.x += vx + gx * b.gscale; b.y += vy + gy * b.gscale; }
        // 運動学的な押し上げ（速度は変えない）
        const kx = b.nudgeX * dt, ky = b.nudgeY * dt;
        b.x += kx; b.px += kx; b.y += ky; b.py += ky;
      }
      this.buildGrid();
      const cols = this.cols, st = this.cstart, so = this.sorted, cs = this.cell;
      for (let it = 0; it < iters; it++) {
        const fr = it === iters - 1;
        for (let i = 0; i < n; i++) {
          const c = this.cidx[i];
          const cx = c % cols, cy = (c / cols) | 0;
          for (let oy = -1; oy <= 1; oy++) {
            const yy = cy + oy; if (yy < 0 || yy >= this.rows) continue;
            for (let ox = -1; ox <= 1; ox++) {
              const xx = cx + ox; if (xx < 0 || xx >= cols) continue;
              const cc = xx + yy * cols;
              for (let k = st[cc], e = st[cc + 1]; k < e; k++) {
                const j = so[k];
                if (j > i) this.contact(i, j, fr);
              }
            }
          }
        }
        const bigs = this.bigs;
        for (let a = 0; a < bigs.length; a++) {
          const b = bigs[a];
          if (!b.solid) continue;
          const reach = b.r + 24;
          for (let i = 0; i < n; i++) {
            if (Math.abs(this.x[i] - b.x) > reach || Math.abs(this.y[i] - b.y) > reach) continue;
            this.contactBig(b, i, fr);
          }
          for (let c = a + 1; c < bigs.length; c++) if (bigs[c].solid) this.contactBigBig(b, bigs[c]);
        }
        for (let i = 0; i < n; i++) this.walls(i);
        for (const b of bigs) this.wallsBig(b);
      }
      // 念のため：壊れた値を直す
      for (let i = 0; i < n; i++) {
        if (!(Number.isFinite(this.x[i]) && Number.isFinite(this.y[i]))) {
          this.x[i] = this.px[i] = this.r[i] + Math.random() * (this.W - this.r[i] * 2);
          this.y[i] = this.py[i] = -60;
        }
      }
      for (const b of this.bigs) {
        if (!(Number.isFinite(b.x) && Number.isFinite(b.y))) { b.x = b.px = this.W / 2; b.y = b.py = 0; }
      }
      // 見た目の回転（転がり）
      for (let i = 0; i < n; i++) {
        const dx = this.x[i] - this.px[i];
        this.ang[i] += dx / this.r[i] * 0.85;
      }
      void cs;
    }

    // 平均の速さ（px/s）
    meanSpeed() {
      let s = 0; const n = this.n;
      if (!n) return 0;
      for (let i = 0; i < n; i++) {
        const vx = this.x[i] - this.px[i], vy = this.y[i] - this.py[i];
        s += Math.sqrt(vx * vx + vy * vy);
      }
      return s / n / SUB_DT;
    }
  }

  D03.Sim = Sim;
  D03.SUB_DT = SUB_DT;
})(typeof window !== 'undefined' ? window : globalThis);
