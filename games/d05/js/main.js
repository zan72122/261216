'use strict';
// ざくざく しもばしら — 進行・入力・粒子・芽・落ち葉
(function () {
  const D5 = window.D5;
  const { clamp, lerp, smoothstep, rng } = D5;
  const A = D5.audio;
  const DEG = Math.PI / 180;

  const cfg = { NX: 240, NZ: 160, dx: 0.013, seed: 7 };
  cfg.x0 = -(cfg.NX * cfg.dx) / 2;
  cfg.z0 = 0.16;
  // もともとある浅いくぼみ（朝日でとけた水がたまる）
  cfg.hollows = [
    [0.2, 0.8, 0.17],
    [-0.58, 1.3, 0.2],
    [0.8, 1.48, 0.17],
    [-0.1, 1.86, 0.15],
  ];
  const CAM = { h: 0.72, pitch: 46 * DEG };
  const SUN_DIR0 = [-0.8, 0.6];

  let sim, R3, canvas, assets;
  let VP, invVP, vfov, cssW = 1, cssH = 1, pScale = 1;
  const eye = [0, CAM.h, 0];
  let quality = 0.8, qTimer = 0, qAcc = 0, qN = 0, qUps = 0;
  let visCells = [];
  const DEBUG = /debug/.test(location.search);
  if (DEBUG) { const m = /q=([\d.]+)/.exec(location.search); quality = m ? parseFloat(m[1]) : 0.5; }

  // ---------- 状態 ----------
  const G = {
    t: 0,
    firstTouch: -1,
    sunriseAt: 30,
    sunriseSound: false,
    cloud: 0,
    cloudStart: -1,
    nextCloud: 1e9,
    nextSide: 1,
    items: [],
    itemSeq: 0,
    jewelSoundDone: false,
    lastItemT: -100,
    leaves: [],
    nextLeaf: 14,
    ripples: [],
    nextBird: 5,
    treeT: 0,
    lastStepT: -100,
    hintT: 0,
  };
  const env = { sunI: 0, elev: 14 * DEG, Lh: SUN_DIR0.slice(), qFront: 3, frontOn: true, grow: 0.0006 };
  const view = {};
  const parts = [];
  const beads = [];
  const jewels = [];
  const walkers = new Map();
  const R = rng(99);

  // ---------- 足あと（靴底の凹凸）と落ち葉の絵 ----------
  const marks = {};
  function buildMarks() {
    const W = 2048;
    const ppm = W / sim.W;
    const H = Math.round(sim.D * ppm);
    marks.W = W; marks.H = H; marks.ppm = ppm;
    marks.imp = new Uint8Array(W * H);
    const c = D5.canvas(W, H), ctx = c.getContext('2d');
    const RL = rng(31);
    const toPx = (x, z) => [(x - sim.x0) * ppm, (z - sim.z0) * ppm];
    // 小枝
    ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const [x, y] = toPx(lerp(-1.4, 1.4, RL()), lerp(0.25, 2.1, RL()));
      const a = RL() * 6.28, len = (0.06 + RL() * 0.1) * ppm;
      ctx.strokeStyle = 'rgba(20,12,6,0.4)';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x + 2, y + 3); ctx.lineTo(x + Math.cos(a) * len + 2, y + Math.sin(a) * len + 3); ctx.stroke();
      ctx.strokeStyle = `rgb(${96 + RL() * 30 | 0},${70 + RL() * 20 | 0},${48 + RL() * 10 | 0})`;
      ctx.lineWidth = 2.5 + RL() * 2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
      ctx.lineWidth = 1.5;
      const bx = x + Math.cos(a) * len * 0.5, by = y + Math.sin(a) * len * 0.5;
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(a + 0.6) * len * 0.3, by + Math.sin(a + 0.6) * len * 0.3); ctx.stroke();
    }
    // タンポポなどのロゼット（冬越しの葉）
    for (const [wx, wz] of [[-0.95, 0.75], [1.05, 0.95], [0.45, 1.95]]) {
      const [x, y] = toPx(wx, wz);
      const n = 11;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.28 + RL() * 0.3, len = (0.035 + RL() * 0.03) * ppm;
        ctx.save();
        ctx.translate(x, y); ctx.rotate(a);
        ctx.shadowColor = 'rgba(10,10,5,0.4)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
        const g = ctx.createLinearGradient(0, 0, len, 0);
        g.addColorStop(0, '#6a4a5a'); g.addColorStop(0.3, '#3f6b33'); g.addColorStop(1, '#5d8a3e');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        for (let s = 1; s <= 6; s++) ctx.lineTo((s / 6) * len, (s % 2 ? -1 : -0.4) * len * 0.12 * (1 - s / 7));
        ctx.lineTo(len, 0);
        for (let s = 6; s >= 1; s--) ctx.lineTo((s / 6) * len, (s % 2 ? 1 : 0.4) * len * 0.12 * (1 - s / 7));
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    // 落ち葉
    const types = [0, 0, 0, 1, 1, 2, 3, 3, 4, 5, 5];
    for (let i = 0; i < 64; i++) {
      const wx = lerp(-1.45, 1.45, RL()), wz = lerp(0.2, 2.15, RL());
      const [x, y] = toPx(wx, wz);
      const t = types[Math.floor(RL() * types.length)];
      D5.drawLeaf(ctx, t, x, y, (0.07 + RL() * 0.045) * ppm, RL() * 6.28, RL, { shadow: true });
    }
    marks.ctx = ctx;
    marks.decal = ctx.getImageData(0, 0, W, H).data;
    marks.canvas = c;
  }

  function stampMarks(px, pz, ang, side) {
    const { W, H, ppm, imp, decal } = marks;
    const fx = Math.sin(ang), fz = Math.cos(ang), rx = fz, rz = -fx;
    const cx = (px - sim.x0) * ppm, cz = (pz - sim.z0) * ppm, rp = Math.ceil(0.1 * ppm);
    const x0 = Math.max(0, Math.floor(cx - rp)), x1 = Math.min(W - 1, Math.ceil(cx + rp));
    const y0 = Math.max(0, Math.floor(cz - rp)), y1 = Math.min(H - 1, Math.ceil(cz + rp));
    if (x1 < x0 || y1 < y0) return;
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const subI = new Uint8Array(w * h), subD = new Uint8Array(w * h * 4);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const k = y * W + x;
        const wx = (x + 0.5) / ppm + sim.x0 - px, wz = (y + 0.5) / ppm + sim.z0 - pz;
        const u = wx * fx + wz * fz, v = (wx * rx + wz * rz) * -side;
        const sdf = D5.soleSDF(u, v);
        if (sdf < 0.003) {
          const cov = clamp(0.5 - sdf / 0.0028, 0, 1);
          const tr = D5.soleTread(u, v, sdf);
          imp[k] = imp[k] * (1 - cov) + tr * 255 * cov;
          if (decal[k * 4 + 3] > 0) {
            const f = 1 - 0.2 * cov;
            decal[k * 4] = Math.max(30, decal[k * 4] * f);
            decal[k * 4 + 1] = Math.max(22, decal[k * 4 + 1] * f);
            decal[k * 4 + 2] = Math.max(16, decal[k * 4 + 2] * f);
          }
        }
        const s = (y - y0) * w + (x - x0);
        subI[s] = imp[k];
        subD[s * 4] = decal[k * 4]; subD[s * 4 + 1] = decal[k * 4 + 1]; subD[s * 4 + 2] = decal[k * 4 + 2]; subD[s * 4 + 3] = decal[k * 4 + 3];
      }
    R3.subImage(R3.tImp, x0, y0, w, h, subI);
    R3.subImage(R3.tDecal, x0, y0, w, h, subD);
  }

  // 舞い落ちた葉を地面の絵に焼きこむ
  function bakeLeaf(lf) {
    const { W, H, ppm, decal } = marks;
    const len = lf.len * ppm;
    const S = Math.ceil(len * 1.6) + 8;
    const c = D5.canvas(S, S), ctx = c.getContext('2d');
    D5.drawLeaf(ctx, lf.type, S / 2, S / 2, len, lf.rot, rng(lf.seed), { shadow: true });
    const img = ctx.getImageData(0, 0, S, S).data;
    const cx = Math.round((lf.x - sim.x0) * ppm - S / 2), cy = Math.round((lf.z - sim.z0) * ppm - S / 2);
    const x0 = Math.max(0, cx), y0 = Math.max(0, cy), x1 = Math.min(W - 1, cx + S - 1), y1 = Math.min(H - 1, cy + S - 1);
    if (x1 < x0 || y1 < y0) return;
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const sub = new Uint8Array(w * h * 4);
    const wet = lf.wet ? 0.7 : 1;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const s = ((y - cy) * S + (x - cx)) * 4, k = (y * W + x) * 4;
        const a = img[s + 3] / 255;
        if (a > 0) {
          const da = decal[k + 3] / 255;
          const oa = a + da * (1 - a);
          for (let ch = 0; ch < 3; ch++) decal[k + ch] = (img[s + ch] * wet * a + decal[k + ch] * da * (1 - a)) / oa;
          decal[k + 3] = oa * 255;
        }
        const o = ((y - y0) * w + (x - x0)) * 4;
        sub[o] = decal[k]; sub[o + 1] = decal[k + 1]; sub[o + 2] = decal[k + 2]; sub[o + 3] = decal[k + 3];
      }
    R3.subImage(R3.tDecal, x0, y0, w, h, sub);
  }

  // ---------- カメラ ----------
  function setupCamera() {
    const aspect = cssW / cssH;
    vfov = Math.min(54 * DEG, 2 * Math.atan(Math.tan(37 * DEG) / aspect));
    const proj = D5.mat4.persp(vfov, aspect, 0.05, 30);
    const tgt = [0, CAM.h - Math.sin(CAM.pitch), Math.cos(CAM.pitch)];
    const vw = D5.mat4.lookAt(eye, tgt, [0, 1, 0]);
    // 右手系のまま +x を画面の右にする（左右反転）
    vw[0] = -vw[0]; vw[4] = -vw[4]; vw[8] = -vw[8]; vw[12] = -vw[12];
    VP = D5.mat4.mul(proj, vw);
    invVP = D5.mat4.invert(VP);
    // 画面に見えるセル（きらめきの抽選用）
    visCells = [];
    for (let j = 0; j < sim.NZ; j += 1)
      for (let i = 0; i < sim.NX; i += 1) {
        const k = j * sim.NX + i;
        const p = D5.mat4.xform(VP, sim.cx(i), 0.03, sim.cz(j), 1);
        const sx = p[0] / p[3], sy = p[1] / p[3];
        if (p[3] > 0 && sx > -0.97 && sx < 0.97 && sy > -0.97 && sy < 0.95) visCells.push(k);
      }
  }
  function project(x, y, z) {
    const p = D5.mat4.xform(VP, x, y, z, 1);
    return [(p[0] / p[3] * 0.5 + 0.5) * cssW, (0.5 - p[1] / p[3] * 0.5) * cssH, p[3]];
  }
  function screenToGround(sx, sy) {
    const nx = (sx / cssW) * 2 - 1, ny = 1 - (sy / cssH) * 2;
    const a = D5.mat4.xform(invVP, nx, ny, -1, 1), b = D5.mat4.xform(invVP, nx, ny, 1, 1);
    const p0 = [a[0] / a[3], a[1] / a[3], a[2] / a[3]], p1 = [b[0] / b[3], b[1] / b[3], b[2] / b[3]];
    const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    if (d[1] >= -1e-6) return null;
    let h = 0.03, x = 0, z = 0;
    for (let it = 0; it < 4; it++) {
      const t = (h - p0[1]) / d[1];
      x = p0[0] + d[0] * t; z = p0[2] + d[2] * t;
      h = sim.surfAt(clamp(x, sim.x0, sim.x0 + sim.W), clamp(z, sim.z0, sim.z0 + sim.D));
    }
    return [x, z];
  }

  // ---------- 光と時間 ----------
  function mix3(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function computeEnv() {
    const t = G.t;
    const sr = clamp((t - G.sunriseAt) / 8, 0, 1);
    const sweep = clamp((t - G.sunriseAt) / 7, 0, 1);
    const dayT = Math.max(0, t - G.sunriseAt);
    // 雲がときどき日をかくす（その間に霜がまた育つ）
    if (G.nextCloud === 1e9 && sr >= 1) G.nextCloud = t + 75;
    if (t >= G.nextCloud && G.cloudStart < 0) { G.cloudStart = t; A.playCloudCool(); }
    if (G.cloudStart >= 0) {
      const ct = t - G.cloudStart;
      const dur = 24;
      G.cloud = 0.78 * smoothstep(0, 5, ct) * (1 - smoothstep(dur - 6, dur, ct));
      if (ct > dur) { G.cloudStart = -1; G.cloud = 0; G.nextCloud = t + 55 + R() * 35; if (jewels.length >= 25) A.playJewelShimmer(); }
    }
    const cloud = G.cloud;
    const elev = (14 + 9 * (1 - Math.exp(-dayT / 240))) * DEG;
    let lx = -0.8 + 0.14 * (1 - Math.exp(-dayT / 300)), lz = 0.6;
    const ll = Math.hypot(lx, lz); lx /= ll; lz /= ll;
    env.sunI = smoothstep(0, 0.55, sr) * (1 - 0.82 * cloud);
    env.elev = elev;
    env.Lh = [lx, lz];
    const e = sweep * sweep * (3 - 2 * sweep);
    env.qFront = lerp(2.9, -1.5, e);
    env.frontOn = sweep < 1;
    env.grow = lerp(lerp(0.0006, 0.00045, sr), 0.0007, cloud);
    env.cloud = cloud;
    env.freeze = Math.max(1 - sr, cloud);
    env.sr = sr;
    env.dayT = dayT;
    const warm = clamp(dayT / 45, 0, 1);
    const sunCol = mix3([1.0, 0.74, 0.5], [1.0, 0.95, 0.9], warm).map((v) => v * lerp(2.4, 2.15, warm) * env.sunI);
    let amb = mix3([0.72, 0.74, 0.86], [0.62, 0.69, 0.86], sr);
    amb = mix3(amb, [0.86, 0.89, 0.96], cloud);
    const ke = 32 * DEG;
    const keyDir = [lx * Math.cos(ke), Math.sin(ke), lz * Math.cos(ke)];
    const kk = 0.85 * (1 - 0.6 * sr) + 0.3 * cloud;
    const keyCol = mix3([0.94, 0.87, 0.86], [0.9, 0.92, 1.0], cloud).map((v) => v * kk);
    view.sunDir = [lx * Math.cos(elev), Math.sin(elev), lz * Math.cos(elev)];
    view.sunCol = sunCol;
    view.amb = amb;
    view.keyDir = keyDir;
    view.keyCol = keyCol;
    view.day = smoothstep(0, 1, sr);
    view.rainbow = smoothstep(0.25, 0.9, sr) * (1 - 0.6 * cloud);
    view.frontQ = env.qFront;
    view.frontOn = env.frontOn;
    view.skyB = lerp(1.25, 1.55, sr) * (1 - 0.15 * cloud);
    view.expo = 1.28;
    view.Lh = env.Lh;
    view.shaft = smoothstep(0, 0.6, sr) * (1 - cloud) * (0.55 + 0.45 * Math.exp(-dayT / 25));
    view.cool = 1 - sr;
    view.ambLevel = (amb[0] + amb[1] + amb[2]) / 3 + kk * 0.5;
    view.treeOff = [dayT * 0.0005, -dayT * 0.0003];
    // 太陽の画面上の位置（光の帯の中心）
    const sp = D5.mat4.xform(VP, eye[0] + view.sunDir[0] * 50, eye[1] + view.sunDir[1] * 50, eye[2] + view.sunDir[2] * 50, 1);
    view.sunS = sp[3] > 0 ? [sp[0] / sp[3] * 0.5 + 0.5, sp[1] / sp[3] * 0.5 + 0.5] : [-0.5, 1.5];
  }

  // 粒子の明るさ（画面空間の色）
  function lightAt(x, z) {
    const k = sim.cellAt(x, z);
    const s = k >= 0 ? sim.sun[k] : 0;
    const a = view.ambLevel * 0.95;
    return [clamp(a + s * 0.55, 0, 1.35), clamp(a + s * 0.42, 0, 1.3), clamp(a * 1.04 + s * 0.3, 0, 1.3)];
  }

  // ---------- 踏む ----------
  function doStep(x, z, ang, side, sx) {
    if (x < sim.x0 + 0.02 || x > sim.x0 + sim.W - 0.02 || z < sim.z0 + 0.02 || z > sim.z0 + sim.D - 0.02) return;
    const waterBefore = sim.sampleArr(sim.water, x, z);
    const info = sim.stamp(x, z, ang, side);
    stampMarks(x, z, ang, side);
    const pan = clamp((sx / cssW) * 2 - 1, -1, 1) * 0.6;
    A.step(info, pan);
    G.lastStepT = G.t;
    // 靴のふちから飛ぶ氷のかけらと土
    const fx = Math.sin(ang), fz = Math.cos(ang);
    const nShard = Math.min(9, Math.round(info.crushed * 4 + info.pressed * 900));
    for (let i = 0; i < nShard; i++) {
      const a = R() * 6.28;
      const ex = x + Math.cos(a) * 0.035 + fx * (R() - 0.5) * 0.1, ez = z + Math.sin(a) * 0.035 + fz * (R() - 0.5) * 0.1;
      const sp = 0.15 + R() * 0.35;
      spawnPart(0, ex, sim.heightAt(ex, ez) + 0.006, ez, Math.cos(a) * sp, 0.35 + R() * 0.6, Math.sin(a) * sp, 0.003 + R() * 0.004);
    }
    const nCrumb = Math.min(4, Math.round(info.crushed * 2));
    for (let i = 0; i < nCrumb; i++) {
      const a = R() * 6.28, sp = 0.1 + R() * 0.25;
      spawnPart(1, x + Math.cos(a) * 0.04, sim.heightAt(x, z) + 0.006, z + Math.sin(a) * 0.04, Math.cos(a) * sp, 0.25 + R() * 0.4, Math.sin(a) * sp, 0.003 + R() * 0.003);
    }
    if (info.splash > 0.00002 || waterBefore > 0.0006) {
      const n = Math.min(14, 4 + Math.round(info.splash * 4000));
      for (let i = 0; i < n; i++) {
        const a = R() * 6.28, sp = 0.2 + R() * 0.4;
        spawnPart(2, x + Math.cos(a) * 0.05, sim.surfAt(x, z) + 0.004, z + Math.sin(a) * 0.05, Math.cos(a) * sp, 0.45 + R() * 0.7, Math.sin(a) * sp, 0.0025 + R() * 0.003);
      }
      addRipple(x, z, 1.0);
      addRipple(x + fx * 0.06, z + fz * 0.06, 0.6, 0.12);
    }
    // 芽やどんぐりは踏まれてもしなって戻る
    for (const it of G.items) {
      const dx = it.x - x, dz = it.z - z, d = Math.hypot(dx, dz);
      if (d < 0.14) {
        const p = project(it.x + 0.01, it.y, it.z);
        const q = project(it.x, it.y, it.z);
        const sdir = Math.sign(p[0] - q[0]) || 1;
        it.bendV += (dx > 0 ? 1 : -1) * sdir * (0.14 - d) * 18;
        if (d < 0.08) it.squash = Math.max(it.squash, 0.35);
      }
    }
  }

  function spawnPart(type, x, y, z, vx, vy, vz, size) {
    if (parts.length > 520) parts.shift();
    parts.push({ type, x, y, z, vx, vy, vz, size, rot: R(), rest: 0, life: 0, bounced: false, hue: R() });
  }

  function addRipple(x, z, amp, delay) {
    G.ripples.push({ x, z, t0: G.t + (delay || 0), amp });
    if (G.ripples.length > 8) G.ripples.shift();
  }

  // ---------- 入力 ----------
  function angLerp(a, b, t) {
    let d = b - a;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return a + d * t;
  }
  function onDown(e) {
    const p = screenToGround(e.clientX, e.clientY);
    if (!p) return;
    if (G.firstTouch < 0) {
      G.firstTouch = G.t;
      G.sunriseAt = Math.min(G.sunriseAt, G.t + 16);
    }
    const side = G.nextSide;
    G.nextSide = -side;
    const ang = (R() - 0.5) * 0.3;
    doStep(p[0], p[1], ang, side, e.clientX);
    walkers.set(e.pointerId, { x: p[0], z: p[1], side: -side, ang });
  }
  function onMove(e) {
    const w = walkers.get(e.pointerId);
    if (!w) return;
    const p = screenToGround(e.clientX, e.clientY);
    if (!p) return;
    let dx = p[0] - w.x, dz = p[1] - w.z, d = Math.hypot(dx, dz);
    const stride = 0.13;
    let n = 0;
    while (d >= stride && n < 4) {
      const ux = dx / d, uz = dz / d;
      w.ang = angLerp(w.ang, Math.atan2(ux, uz), 0.75);
      w.x += ux * stride; w.z += uz * stride;
      const rx = Math.cos(w.ang), rz = -Math.sin(w.ang);
      doStep(w.x + rx * w.side * 0.045, w.z + rz * w.side * 0.045, w.ang, w.side, e.clientX);
      w.side = -w.side;
      dx = p[0] - w.x; dz = p[1] - w.z; d = Math.hypot(dx, dz);
      n++;
    }
    if (n === 4 && d > stride) { w.x = p[0] - dx / d * stride * 0.5; w.z = p[1] - dz / d * stride * 0.5; }
  }
  function onUp(e) {
    walkers.delete(e.pointerId);
    A.init();
  }

  // ---------- 芽・どんぐり ----------
  const KINDS = ['sprout', 'acorn', 'fuki', 'sprout', 'acorn', 'sprout', 'fuki', 'acorn', 'sprout', 'acorn', 'fuki', 'sprout'];
  const SIZES = { sprout: [0.07, 0.105], acorn: [0.034, 0.051], fuki: [0.06, 0.09], grass: [0.26, 0.195] };
  function onScreen(x, z, mx, myTop, myBot) {
    const p = project(x, 0.02, z);
    return p[2] > 0 && p[0] > cssW * mx && p[0] < cssW * (1 - mx) && p[1] > cssH * myTop && p[1] < cssH * (1 - myBot);
  }
  function spawnItem(kind, x, z, decor) {
    const it = { kind, x, z, y: sim.heightAt(x, z), t0: G.t, bend: 0, bendV: 0, squash: 0, seed: R() * 10, decor: !!decor };
    G.items.push(it);
    if (!decor) {
      A.pop(clamp((project(x, 0, z)[0] / cssW) * 2 - 1, -1, 1) * 0.6);
      if (sim.sampleArr(sim.water, x, z) > 0.0004) { addRipple(x, z, 0.9); addRipple(x, z, 0.5, 0.25); }
      for (let i = 0; i < 7; i++) {
        const a = R() * 6.28, sp = 0.08 + R() * 0.15;
        spawnPart(1, x + Math.cos(a) * 0.012, it.y + 0.004, z + Math.sin(a) * 0.012, Math.cos(a) * sp, 0.3 + R() * 0.35, Math.sin(a) * sp, 0.0025 + R() * 0.002);
      }
      // 芽のまわりの土を少し持ち上げる
      const k = sim.cellAt(x, z);
      if (k >= 0) sim.lastT[k] = G.t;
    }
    return it;
  }
  function itemsDirector() {
    const dayT = G.t - G.sunriseAt;
    const real = G.items.filter((i) => !i.decor).length;
    if (dayT < 9 || real >= KINDS.length) return;
    const gap = real === 0 ? 0 : 8 + (real > 3 ? 6 : 0);
    if (G.t - G.lastItemT < gap) return;
    if (env.cloud > 0.3) return;
    let best = -1, bw = 0.0024;
    for (let n = 0; n < 260; n++) {
      const k = visCells[Math.floor(R() * visCells.length)];
      const wv = sim.water[k];
      if (wv > bw && sim.sun[k] > 0.25) {
        const x = sim.cx(k % sim.NX), z = sim.cz((k / sim.NX) | 0);
        if (!onScreen(x, z, 0.08, 0.12, 0.1)) continue;
        let ok = true;
        for (const it of G.items) if (Math.hypot(it.x - x, it.z - z) < 0.2) { ok = false; break; }
        if (ok) { best = k; bw = wv; }
      }
    }
    let x, z;
    if (best >= 0) {
      x = sim.cx(best % sim.NX) + (R() - 0.5) * 0.01;
      z = sim.cz((best / sim.NX) | 0) + (R() - 0.5) * 0.01;
    } else if (real === 0 && dayT > 16) {
      // まだ水たまりが小さくても、くぼみから顔を出す
      const h = cfg.hollows[0];
      x = h[0] + 0.03; z = h[1] - 0.02;
    } else return;
    spawnItem(KINDS[G.itemSeq % KINDS.length], x, z);
    G.itemSeq++;
    if ((G.itemSeq === 3 || G.itemSeq === 12) && env.cloud < 0.2) {
      const delay = G.itemSeq === 3 ? 650 : 500;
      setTimeout(() => A.playScenePhrase(), delay);
    }
    G.lastItemT = G.t;
  }

  // ---------- 落ち葉が舞う ----------
  function leafDirector(dt) {
    if (G.t > G.nextLeaf && G.leaves.length < 2) {
      G.nextLeaf = G.t + 16 + R() * 16;
      const z = lerp(0.55, 1.6, R());
      const x = sim.x0 + 0.05;
      const types = [0, 1, 2, 3, 4];
      G.leaves.push({ x, z, y: sim.heightAt(x, z) + 0.22 + R() * 0.1, vx: 0.2 + R() * 0.1, vz: (R() - 0.5) * 0.06, type: types[Math.floor(R() * types.length)], rot: R() * 6.28, spin: (R() - 0.5) * 4, flip: R() * 6.28, len: 0.075 + R() * 0.03, seed: Math.floor(R() * 1e6), t: 0 });
      A.setWind(1);
      setTimeout(() => A.setWind(0), 3500);
    }
    for (let i = G.leaves.length - 1; i >= 0; i--) {
      const l = G.leaves[i];
      l.t += dt;
      l.x += l.vx * dt;
      l.z += l.vz * dt;
      l.vx *= 1 - 0.12 * dt;
      l.y += (-0.06 + 0.07 * Math.sin(l.t * 3.1 + l.seed)) * dt;
      l.rot += l.spin * dt;
      l.flip += dt * 4.2;
      const g = sim.surfAt(clamp(l.x, sim.x0, sim.x0 + sim.W), l.z);
      if (l.y <= g + 0.004 || l.x > sim.x0 + sim.W - 0.05) {
        if (l.x < sim.x0 + sim.W - 0.05) {
          l.wet = sim.sampleArr(sim.water, l.x, l.z) > 0.0005;
          bakeLeaf(l);
          if (l.wet) { addRipple(l.x, l.z, 0.6); A.drip(0); } else A.rustle(0);
        }
        G.leaves.splice(i, 1);
      }
    }
  }

  // ---------- 更新 ----------
  function update(dt) {
    G.t += dt;
    computeEnv();
    // 朝日の音
    if (!G.sunriseSound && G.t >= G.sunriseAt + 0.5) { G.sunriseSound = true; A.sunrise(); }
    sim.update(dt, env);
    // 木の影がゆっくり動く
    G.treeT += dt;
    if (G.treeT > 2) { G.treeT = 0; sim.sampleTree(view.treeOff[0], view.treeOff[1]); }
    // 崩落イベント
    for (const ev of sim.events) {
      if (ev.type !== 'collapse') continue;
      const s0 = sim.plateStart[ev.p], s1 = sim.plateStart[ev.p + 1];
      const n = clamp(Math.round(ev.lost * ev.n * 0.6), 1, ev.gen === 0 ? 4 : 2);
      let ox = ev.x - ev.fx, oz = ev.z - ev.fz;
      const ol = Math.hypot(ox, oz) + 1e-4; ox /= ol; oz /= ol;
      for (let i = 0; i < n; i++) {
        const k = sim.plateCells[s0 + Math.floor(R() * (s1 - s0))];
        const x = sim.cx(k % sim.NX), z = sim.cz((k / sim.NX) | 0);
        const sp = 0.05 + R() * 0.2;
        spawnPart(0, x, sim.H[k] + 0.004, z, ox * sp + (R() - 0.5) * 0.15, 0.2 + R() * 0.45, oz * sp + (R() - 0.5) * 0.15, 0.0025 + R() * 0.0035);
      }
      const p = project(ev.x, 0, ev.z);
      A.collapse(ev, clamp((p[0] / cssW) * 2 - 1, -1, 1) * 0.6);
    }
    sim.events.length = 0;
    // とけた氷の水滴
    for (const k of sim.melts) {
      if (beads.length >= 70) break;
      beads.push({ x: sim.cx(k % sim.NX) + (R() - 0.5) * sim.dx, z: sim.cz((k / sim.NX) | 0) + (R() - 0.5) * sim.dx, size: 0, max: 0.0032 + R() * 0.0028, t: 0, life: 3 + R() * 3 });
    }
    sim.melts.length = 0;
    // 霜柱がまた育つ小さな音
    if (G.t - G.lastStepT > 8 && G.t - G.lastStepT < 50 && env.sunI < 0.5 && R() < dt * 0.35) A.regrow((R() - 0.5) * 0.8);
    updateParts(dt);
    updateBeads(dt);
    updateJewels(dt);
    if (!G.jewelSoundDone && jewels.length >= 25) { G.jewelSoundDone = true; A.playJewelShimmer(); }
    itemsDirector();
    updateItems(dt);
    leafDirector(dt);
    G.ripples = G.ripples.filter((r) => G.t - r.t0 < 3);
    if (A.ready && G.t > G.nextBird) {
      A.bird();
      G.nextBird = G.t + (G.t > G.sunriseAt ? 6 + R() * 9 : 12 + R() * 10);
    }
  }

  function updateParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life += dt;
      if (p.rest > 0) {
        p.rest += dt;
        p.y = sim.surfAt(p.x, p.z) + p.size * 0.3;
        if (p.rest > (p.type === 0 ? 1.6 : 1.0)) {
          const k = sim.cellAt(p.x, p.z);
          if (k >= 0) {
            if (p.type === 0) sim.grain[k] += 0.00008;
            if (p.type === 2) sim.water[k] += 0.00005;
          }
          parts.splice(i, 1);
        }
        continue;
      }
      p.vy -= 9.8 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const g = sim.surfAt(clamp(p.x, sim.x0, sim.x0 + sim.W), clamp(p.z, sim.z0, sim.z0 + sim.D));
      if (p.y <= g) {
        p.y = g;
        if (!p.bounced && p.vy < -0.4 && p.type !== 2) {
          p.vy *= -0.28; p.vx *= 0.4; p.vz *= 0.4; p.bounced = true;
        } else {
          p.rest = 0.0001;
          if (p.type === 2 && sim.sampleArr(sim.water, p.x, p.z) > 0.0006 && R() < 0.3) addRipple(p.x, p.z, 0.25);
        }
      }
      if (p.life > 4) parts.splice(i, 1);
    }
  }

  function updateBeads(dt) {
    for (let i = beads.length - 1; i >= 0; i--) {
      const b = beads[i];
      b.t += dt;
      if (b.t < 1.3) b.size = b.max * smoothstep(0, 1.3, b.t);
      else {
        const k = sim.cellAt(b.x, b.z);
        if (k < 0) { beads.splice(i, 1); continue; }
        const gx = sim.nx[k], gz = sim.nz[k], gl = Math.hypot(gx, gz);
        if (gl > 0.02) {
          const sp = clamp(gl * 0.12, 0.004, 0.05);
          b.x += (gx / gl) * sp * dt;
          b.z += (gz / gl) * sp * dt;
        }
        if (sim.water[k] > 0.0009) {
          addRipple(b.x, b.z, 0.3);
          const p = project(b.x, 0, b.z);
          A.drip(clamp((p[0] / cssW) * 2 - 1, -1, 1) * 0.6);
          sim.water[k] += 0.00004;
          beads.splice(i, 1);
          continue;
        }
        if (b.t > b.life) {
          b.size *= 1 - dt * 3;
          if (b.size < 0.0006) { sim.water[k] += 0.00003; beads.splice(i, 1); continue; }
        }
      }
    }
  }

  function updateJewels(dt) {
    for (let i = jewels.length - 1; i >= 0; i--) if (G.t - jewels[i].t0 > jewels[i].life) jewels.splice(i, 1);
    const sunny = env.sunI > 0.05;
    const max = sunny ? 120 : 10;
    if (jewels.length < max && visCells.length) {
      const probes = sunny ? 70 : 6;
      for (let n = 0; n < probes && jewels.length < max; n++) {
        const k = visCells[Math.floor(R() * visCells.length)];
        const g = sim.grain[k];
        let ok = false;
        if (sunny) ok = sim.sun[k] > 0.3 && ((g > 0.0004 && R() < 0.95) || (sim.bare[k] > 0.3 && R() < 0.2) || (sim.frost[k] > 0.75 && R() < 0.02));
        else ok = g > 0.0012 && R() < 0.2;
        if (!ok) continue;
        const x = sim.cx(k % sim.NX) + (R() - 0.5) * sim.dx, z = sim.cz((k / sim.NX) | 0) + (R() - 0.5) * sim.dx;
        jewels.push({ x, z, t0: G.t, life: 1.0 + R() * 1.8, size: (sunny ? 0.03 : 0.012) + R() * (sunny ? 0.03 : 0.012), hue: R(), rot: R() * 0.25 });
      }
    }
    if (sunny && jewels.length > 30 && env.sunI > 0.5 && R() < dt * 0.3) A.twinkle((R() - 0.5) * 1.2);
  }

  function updateItems(dt) {
    for (const it of G.items) {
      const target = sim.heightAt(it.x, it.z);
      it.y += (target - it.y) * Math.min(1, dt * 6);
      it.bendV += (-it.bend * 40 - it.bendV * 5) * dt;
      it.bend += it.bendV * dt;
      it.bend = clamp(it.bend, -0.9, 0.9);
      it.squash = Math.max(0, it.squash - dt * 1.2);
    }
  }

  // ---------- 描画データ ----------
  function camRight() {
    // スクリーンの右方向（ワールド）
    return [1, 0, 0];
  }
  function buildSprites() {
    R3.beginSprites();
    const reg = assets.atlas.reg, AW = assets.atlas.W, AH = assets.atlas.H;
    const up = [0, Math.cos(CAM.pitch), Math.sin(CAM.pitch)];
    const rt = camRight();
    // 遠いものから描く
    const list = G.items.slice().sort((a, b) => b.z - a.z);
    for (const it of list) {
      const rg = reg[it.kind];
      const uv = [rg[0] / AW, rg[1] / AH, (rg[0] + rg[2]) / AW, (rg[1] + rg[3]) / AH];
      const [w0, h0] = SIZES[it.kind];
      const age = G.t - it.t0;
      let sc = 1, yOff = 0, wob = 0;
      if (!it.decor) {
        const p = clamp(age / 0.9, 0, 1);
        const spring = 1 - Math.exp(-p * 5) * Math.cos(p * 9);
        if (it.kind === 'acorn') { yOff = lerp(-h0 * 0.9, -h0 * 0.28, spring); wob = Math.sin(age * 9) * Math.exp(-age * 2.5) * 0.25; }
        else sc = spring;
        if (it.kind === 'sprout') sc *= 1 + 0.25 * clamp(age / 150, 0, 1);
      }
      if (sc <= 0.01) continue;
      const w = w0 * sc, h = h0 * sc * (1 - it.squash);
      const sway = Math.sin(G.t * 1.6 + it.seed) * 0.04 + (it.decor ? Math.sin(G.t * 0.9 + it.seed) * 0.03 : 0);
      const bend = (it.bend + sway + wob) * h;
      const by = it.y + yOff - (it.kind === 'grass' ? 0.004 : 0.002);
      const bx = it.x, bz = it.z;
      const p0 = [bx - rt[0] * w / 2, by, bz];
      const p1 = [bx + rt[0] * w / 2, by, bz];
      const p2 = [bx + rt[0] * w / 2 + bend, by + up[1] * h, bz + up[2] * h];
      const p3 = [bx - rt[0] * w / 2 + bend, by + up[1] * h, bz + up[2] * h];
      const L = lightAt(bx, bz);
      R3.quad(p0, p1, p2, p3, uv, [L[0], L[1], L[2], 1]);
    }
    // 舞う葉
    for (const l of G.leaves) {
      const rg = assets.atlas.reg['leaf' + l.type];
      const uv = [rg[0] / AW, rg[1] / AH, (rg[0] + rg[2]) / AW, (rg[1] + rg[3]) / AH];
      const s = l.len * 1.25 / 2;
      const fl = Math.cos(l.flip);
      const c = Math.cos(l.rot), sn = Math.sin(l.rot);
      const ax = [c * s * fl, 0, 0], ay = [-sn * s, 0, 0];
      // 画面平面上で回転（right=x, up=カメラの上）
      const ux = (a, b) => [l.x + a * c * fl - b * sn, l.y + (a * sn * fl + b * c) * up[1], l.z + (a * sn * fl + b * c) * up[2]];
      const L = lightAt(l.x, l.z);
      R3.quad(ux(-s, -s), ux(s, -s), ux(s, s), ux(-s, s), uv, [L[0], L[1], L[2], 1]);
      void ax; void ay;
    }
    // はじめの「ここを踏んでね」の光の輪
    if (G.firstTouch < 0 && G.t > 3) {
      const ph = ((G.t - 3) % 2.2) / 2.2;
      const rr = 0.03 + ph * 0.09;
      const a = Math.sin(ph * Math.PI) * 0.85;
      const x = 0.0, z = 0.72;
      let y = -1;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) y = Math.max(y, sim.heightAt(x + i * rr, z + j * rr));
      y += 0.012;
      const rg = assets.atlas.reg.ring;
      const uv = [rg[0] / AW, rg[1] / AH, (rg[0] + rg[2]) / AW, (rg[1] + rg[3]) / AH];
      R3.quad([x - rr, y, z - rr], [x + rr, y, z - rr], [x + rr, y, z + rr], [x - rr, y, z + rr], uv, [a, a * 0.93, a * 0.72, -1.0]);
    }
  }

  function buildPoints() {
    R3.beginPoints();
    const rb = view.rainbow;
    for (const p of parts) {
      const L = lightAt(p.x, p.z);
      const fade = p.rest > 0 ? clamp(1 - (p.rest - (p.type === 0 ? 1.0 : 0.5)) / 0.6, 0, 1) : 1;
      if (p.type === 0) {
        let c = [0.86, 0.92, 1.0];
        if (rb > 0.1) {
          const h = D5.hue(p.hue + G.t * 0.3);
          const tw = 0.5 + 0.5 * Math.sin(G.t * 7 + p.hue * 40);
          c = [lerp(c[0], 0.5 + h[0] * 0.7, rb * 0.5 * tw), lerp(c[1], 0.5 + h[1] * 0.7, rb * 0.5 * tw), lerp(c[2], 0.5 + h[2] * 0.7, rb * 0.5 * tw)];
        }
        R3.point(p.x, p.y + p.size * 0.4, p.z, p.size, c[0] * L[0], c[1] * L[1], c[2] * L[2], 0.92 * fade, 0 + p.rot * 0.99);
      } else if (p.type === 1) {
        R3.point(p.x, p.y + p.size * 0.3, p.z, p.size, 0.34 * L[0], 0.25 * L[1], 0.19 * L[2], fade, 1 + p.rot * 0.99);
      } else {
        R3.point(p.x, p.y + p.size * 0.4, p.z, p.size, 0.62 * L[0], 0.74 * L[1], 0.86 * L[2], 0.85 * fade, 2);
      }
    }
    for (const b of beads) {
      const L = lightAt(b.x, b.z);
      R3.point(b.x, sim.surfAt(b.x, b.z) + b.size * 0.5, b.z, b.size * 1.6, 0.6 * L[0], 0.68 * L[1], 0.78 * L[2], 0.95, 2);
    }
    const sunny = env.sunI > 0.05;
    for (const j of jewels) {
      const t = (G.t - j.t0) / j.life;
      const e = Math.sin(t * Math.PI);
      const br = e * e * (sunny ? 1.5 * clamp(env.sunI * 1.3, 0, 1) : 0.35);
      const h = D5.hue(j.hue + G.t * 0.05);
      const c = [lerp(1, 0.35 + h[0] * 0.9, rb * 0.85), lerp(1, 0.35 + h[1] * 0.9, rb * 0.85), lerp(1, 0.35 + h[2] * 0.9, rb * 0.85)];
      const y = sim.heightAt(j.x, j.z) + 0.003;
      R3.point(j.x, y, j.z, j.size * (0.7 + 0.3 * e), c[0], c[1], c[2], br, 3 + j.rot);
    }
  }

  const ripArr = new Float32Array(32);
  function render() {
    buildSprites();
    buildPoints();
    let n = 0;
    for (const r of G.ripples) {
      if (G.t < r.t0) continue;
      ripArr[n * 4] = r.x; ripArr[n * 4 + 1] = r.z; ripArr[n * 4 + 2] = r.t0; ripArr[n * 4 + 3] = r.amp;
      n++;
      if (n >= 8) break;
    }
    R3.uploadSim();
    view.VP = VP;
    view.cam = eye;
    view.time = G.t;
    view.rip = ripArr;
    view.ripN = n;
    view.pScale = R3.H / (2 * Math.tan(vfov / 2));
    R3.draw(view);
  }

  // ---------- 画面サイズ ----------
  function resize() {
    cssW = Math.max(1, window.innerWidth);
    cssH = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const s = dpr * quality;
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    R3.resize(Math.round(cssW * s), Math.round(cssH * s));
    setupCamera();
  }

  // ---------- 起動 ----------
  let last = 0;
  function frame(now) {
    const dt = last ? clamp((now - last) / 1000, 0, 0.05) : 1 / 60;
    const raw = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    update(dt);
    render();
    // 端末の速さにあわせて描画解像度を調整
    qAcc += raw; qN++;
    qTimer += raw;
    if (qTimer > 2 && !DEBUG) {
      const avg = qAcc / qN;
      if (avg > 0.024 && quality > 0.5) { quality = Math.max(0.5, quality - 0.1); resize(); }
      else if (avg < 0.0175 && quality < 0.9 && qUps < 2) { quality = Math.min(0.9, quality + 0.05); qUps++; resize(); }
      qTimer = 0; qAcc = 0; qN = 0;
    }
    requestAnimationFrame(frame);
  }

  function start() {
    canvas = document.getElementById('c');
    sim = new D5.Sim(cfg);
    assets = {
      soil: D5.genSoil(512),
      ice: D5.genIce(256),
      crys: D5.genCrystal(256),
      sky0: D5.genSky(512, 256, false),
      sky1: D5.genSky(512, 256, true),
      atlas: D5.genAtlas(),
    };
    const ppx = Math.round(sim.NX * 2), ppz = Math.round(sim.NZ * 2);
    assets.tree = D5.genTreeShade(ppx, ppz, { x0: sim.x0, z0: sim.z0, w: sim.W, h: sim.D }, SUN_DIR0);
    sim.setTreeMask(assets.tree);
    try {
      R3 = new D5.Renderer(canvas, sim);
    } catch (err) {
      console.error(err);
      document.body.classList.add('nogl');
      return;
    }
    buildMarks();
    assets.imp = marks.imp;
    assets.decal = marks.decal;
    assets.impW = marks.W;
    assets.impH = marks.H;
    R3.setAssets(assets);
    resize();
    // 公園のはしの霜のついた草
    spawnItem('grass', -0.66, 0.4, true);
    spawnItem('grass', 1.32, 1.82, true);
    spawnItem('grass', -1.36, 1.95, true);
    window.addEventListener('resize', () => setTimeout(resize, 50));
    canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); A.init(); try { canvas.setPointerCapture(e.pointerId); } catch (_) {} onDown(e); }, { passive: false });
    canvas.addEventListener('pointermove', (e) => { e.preventDefault(); onMove(e); }, { passive: false });
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('touchend', () => A.init(), { passive: true });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('visibilitychange', () => { if (document.hidden) A.suspend(); else { A.resume(); last = 0; } });
    document.body.classList.add('ready');
    requestAnimationFrame(frame);

    // 確認用（?debug のときだけ）
    if (/debug/.test(location.search)) {
      window.D5DBG = {
        G, sim, env, view,
        advance(sec) { const n = Math.round(sec * 30); for (let i = 0; i < n; i++) update(1 / 30); render(); },
        tap(sx, sy) { onDown({ clientX: sx, clientY: sy, pointerId: 99 }); onUp({ pointerId: 99 }); },
        drag(pts) { onDown({ clientX: pts[0][0], clientY: pts[0][1], pointerId: 98 }); for (const p of pts.slice(1)) onMove({ clientX: p[0], clientY: p[1], pointerId: 98 }); onUp({ pointerId: 98 }); },
        setQuality(q) { quality = q; resize(); },
        info() { return { t: G.t, items: G.items.length, jewels: jewels.length, beads: beads.length, parts: parts.length, q: quality, W: R3.W, H: R3.H }; },
      };
    }
  }
  window.addEventListener('load', () => setTimeout(start, 30));
})();
