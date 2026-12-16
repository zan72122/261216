'use strict';
// むくむく パンのえくぼ — 本体
(() => {
  const { m4, v3, clamp, lerp, smoothstep, easeInOut, easeOut, easeIn, easeOutBack } = U;
  const canvas = document.getElementById('c');
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
  if (!gl) { document.body.classList.add('nogl'); return; }

  // ---------- 配置 ----------
  const L = { x0: -9, x1: 9, tableBack: -1.45, tableFront: 8, shelfTop: 0.42, shelfBack: -2.55, wallTop: 7 };
  const LOAF_X = -0.5, LOAF_Z = 0.28;
  const SHELF_Z = -2.0, SHELF_SCALE = 0.42, SLOTS = 5;
  const BU_GEO = 0.6; // 溶けバターを形に反映する割合（残りは色とつやで見せる）
  const SLOT_X0 = -2.4, SLOT_DX = 1.2;
  const FLOUR = { x: -4.6, z: -1.45, w: 9.2, h: 4.6, W: 220, H: 110 };
  const FLOWER_PAL = [
    [[0.48, 0.24, 0.80], [1.0, 0.86, 0.25]],
    [[1.0, 0.80, 0.18], [1.0, 0.52, 0.10]],
    [[0.96, 0.52, 0.74], [1.0, 0.97, 0.93]],
  ];

  // ---------- GPU 資源 ----------
  const progScene = GLU.program(gl, SH.sceneVS, SH.sceneFS, 'scene');
  const progLoaf = GLU.program(gl, SH.loafVS, SH.loafFS, 'loaf');
  const progItem = GLU.program(gl, SH.itemVS, SH.itemFS, 'item');
  const progPart = GLU.program(gl, SH.partVS, SH.partFS, 'part');

  const mk = g => GLU.vao(gl, g.attribs, g.idx);
  const meshScene = mk(MESH.scene(L));
  const meshGrid = mk(MESH.grid(SIM_N));
  const meshGridLo = mk(MESH.grid(84));
  const itemMeshes = [mk(MESH.berry()), mk(MESH.rasp()), mk(MESH.almond()), mk(MESH.walnut()), mk(MESH.butter()), mk(MESH.flower())];
  const meshBowl = mk(MESH.bowl());
  const meshDish = mk(MESH.dish());

  // ノイズ（タイル可能）: R 低周波, G 中, B 高, A セル（気泡）
  function makeNoise() {
    const S = 256, d = new Uint8Array(S * S * 4);
    const cells = 16, cs = S / cells;
    const pts = [];
    for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) pts.push([(i + U.hash2(i, j, 91)) * cs, (j + U.hash2(i, j, 92)) * cs]);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const k = (y * S + x) * 4;
      d[k] = U.fbm(x / 64, y / 64, 3, 5, 4) * 255;
      d[k + 1] = U.fbm(x / 16, y / 16, 5, 4, 16) * 255;
      d[k + 2] = U.fbm(x / 8, y / 8, 7, 3, 32) * 255;
      const ci = Math.floor(x / cs), cj = Math.floor(y / cs);
      let best = 1e9;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const ii = U.mod(ci + a, cells), jj = U.mod(cj + b, cells);
        const p = pts[jj * cells + ii];
        const px = p[0] + (ci + a - ii) * cs, py = p[1] + (cj + b - jj) * cs;
        const dd = (x - px) ** 2 + (y - py) ** 2;
        if (dd < best) best = dd;
      }
      d[k + 3] = clamp(Math.sqrt(best) / (cs * 0.75), 0, 1) * 255;
    }
    return GLU.texture(gl, S, S, { data: d, wrap: gl.REPEAT, mipmap: true });
  }
  const texNoise = makeNoise();

  function makeSprite() {
    const S = 128, d = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const k = (y * S + x) * 4;
      const dx = (x + 0.5) / S * 2 - 1, dy = (y + 0.5) / S * 2 - 1;
      const r = Math.sqrt(dx * dx + dy * dy);
      const n = U.fbm(x / 22, y / 22, 13, 4, 0);
      let a = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.5);
      a = Math.pow(a, 1.4) * (0.55 + 0.6 * n);
      d[k] = d[k + 1] = d[k + 2] = 255; d[k + 3] = clamp(a, 0, 1) * 255;
    }
    return GLU.texture(gl, S, S, { data: d, mipmap: true });
  }
  const texSprite = makeSprite();

  // 台の打ち粉
  const flourData = new Uint8Array(FLOUR.W * FLOUR.H * 2);
  for (let j = 0; j < FLOUR.H; j++) for (let i = 0; i < FLOUR.W; i++) {
    const x = FLOUR.x + (i + 0.5) / FLOUR.W * FLOUR.w, z = FLOUR.z + (j + 0.5) / FLOUR.H * FLOUR.h;
    const dl = Math.hypot((x - LOAF_X) / 1.6, (z - LOAF_Z) / 1.3);
    const n = U.fbm(x * 1.3 + 3, z * 1.3, 41, 4);
    let f = clamp((n - 0.5) * 2.2, 0, 1) * smoothstep(1.6, 0.6, dl) * 0.7;
    f += clamp((U.fbm(x * 0.6, z * 0.6 + 5, 43, 3) - 0.62) * 2, 0, 1) * 0.35;
    flourData[(j * FLOUR.W + i) * 2] = clamp(f, 0, 1) * 255;
  }
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const texFlour = GLU.texture(gl, FLOUR.W, FLOUR.H, { internal: gl.RG8, format: gl.RG, data: flourData });
  let flourDirty = false;

  // 粒子バッファ
  const MAXP = 420;
  const partPos = new Float32Array(MAXP * 18), partCol = new Float32Array(MAXP * 18), partUV = new Float32Array(MAXP * 12), partA = new Float32Array(MAXP * 6);
  const meshPart = GLU.vao(gl, { 0: { data: partPos, size: 3 }, 1: { data: partCol, size: 3 }, 2: { data: partUV, size: 2 }, 3: { data: partA, size: 1 } }, null, true);

  // ---------- カメラ ----------
  const cam = { eye: [0, 3.1, 3.65], target: [0, 0, 0.2], fov: 40 * Math.PI / 180 };
  const proj = m4.create(), view = m4.create(), vp = m4.create(), invVP = m4.create();
  let cssW = 1, cssH = 1, renderScale = Math.min(window.devicePixelRatio || 1, 1.7);
  function resize() {
    cssW = window.innerWidth; cssH = window.innerHeight;
    canvas.width = Math.round(cssW * renderScale); canvas.height = Math.round(cssH * renderScale);
    const aspect = cssW / cssH;
    let fov = cam.fov;
    const want = 1.42;
    if (aspect < want) fov = 2 * Math.atan(Math.tan(cam.fov / 2) * want / aspect);
    m4.perspective(proj, fov, aspect, 0.1, 60);
    m4.lookAt(view, cam.eye, cam.target, [0, 1, 0]);
    m4.mul(vp, proj, view);
    m4.invert(invVP, vp);
  }
  window.addEventListener('resize', resize);
  resize();

  function ray(px, py) {
    const x = px / cssW * 2 - 1, y = 1 - py / cssH * 2;
    const a = m4.xform(invVP, x, y, -1, 1), b = m4.xform(invVP, x, y, 1, 1);
    const p0 = [a[0] / a[3], a[1] / a[3], a[2] / a[3]], p1 = [b[0] / b[3], b[1] / b[3], b[2] / b[3]];
    return { o: p0, d: v3.norm(v3.sub(p1, p0)) };
  }
  function rayPlane(r, y) {
    if (Math.abs(r.d[1]) < 1e-6) return null;
    const t = (y - r.o[1]) / r.d[1];
    if (t < 0) return null;
    return v3.add(r.o, v3.scale(r.d, t));
  }
  function project(p) {
    const c = m4.xform(vp, p[0], p[1], p[2], 1);
    return [(c[0] / c[3] * 0.5 + 0.5) * cssW, (1 - (c[1] / c[3] * 0.5 + 0.5)) * cssH];
  }

  // ---------- 器 ----------
  const bowls = [
    { x: 1.42, z: -0.9, s: 0.36, dish: false, glaze: [0.96, 0.95, 0.92], rim: [0.24, 0.36, 0.64], kinds: [KIND.BLUE, KIND.RASP] },
    { x: 1.48, z: 0.02, s: 0.38, dish: false, glaze: [0.80, 0.87, 0.78], rim: [0.50, 0.60, 0.46], kinds: [KIND.ALMOND, KIND.WALNUT] },
    { x: 1.44, z: 0.9, s: 0.4, dish: true, glaze: [0.97, 0.94, 0.88], rim: [0.78, 0.55, 0.36], kinds: [KIND.BUTTER] },
    { x: 1.34, z: 1.66, s: 0.38, dish: false, glaze: [0.88, 0.91, 0.97], rim: [0.56, 0.64, 0.86], kinds: [KIND.FLOWER] },
  ];
  const rngB = U.rng(77);
  for (const b of bowls) {
    b.jig = 9; b.pile = [];
    const n = b.dish ? 2 : 8;
    for (let i = 0; i < n; i++) {
      const kind = b.kinds[i % b.kinds.length];
      let lx, lz, ly;
      if (b.dish) { lx = (i - 0.5) * 0.36; lz = (i - 0.5) * 0.12; ly = 0.12; }
      else if (i === 0) { lx = 0; lz = 0; ly = 0.42; }
      else { const a = i / (n - 1) * Math.PI * 2 + rngB(); lx = Math.cos(a) * 0.42; lz = Math.sin(a) * 0.42; ly = 0.30; }
      b.pile.push({ kind, variant: (rngB() * 3) | 0, lx, ly, lz, yaw: rngB() * 6.28, tilt: [(rngB() - 0.5) * 0.5, 1, (rngB() - 0.5) * 0.5] });
    }
  }

  // ---------- 状態 ----------
  const S = {
    time: 0, loaf: null, phase: 'wait', pt: 0.3, ct: 0, cycle: -1, crackAt: 0, bakeAtCrack: 0,
    shelf: [], moving: null, items: [], parts: [], lastInput: -999, nextBubble: 6, steamAcc: 0,
    sizeAtCrack: [1, 1], moveFrom: null, moveSlot: 0,
  };
  const pointers = new Map();
  let seedCounter = 1;

  function newLoaf() {
    const loaf = new Loaf(gl, 1000 + seedCounter++ * 7919);
    loaf.cx = LOAF_X; loaf.cz = LOAF_Z; loaf.cy = 2.6;
    loaf.computeModel();
    S.loaf = loaf; S.phase = 'plop'; S.pt = 0; S.ct = 0; S.cycle++;
    S.nextBubble = 7;
  }
  const crackTime = () => (S.cycle === 0 ? 30 : 37);
  const interactive = () => S.loaf && ((S.phase === 'plop' && S.pt > 0.45) || S.phase === 'proof' || S.phase === 'crack' || S.phase === 'baked');

  // ---------- 粒子 ----------
  function addPart(p) { if (S.parts.length < MAXP) S.parts.push(p); }
  function steam(pos, big) {
    addPart({
      kind: 'steam', x: pos[0] + (Math.random() - 0.5) * 0.05, y: pos[1] + 0.06, z: pos[2] + (Math.random() - 0.5) * 0.05,
      vx: (Math.random() - 0.5) * 0.06, vy: big ? 0.55 + Math.random() * 0.35 : 0.3 + Math.random() * 0.2, vz: (Math.random() - 0.5) * 0.06,
      size: big ? 0.2 : 0.11, grow: big ? 0.6 : 0.3, life: big ? 2.6 + Math.random() : 2.4 + Math.random() * 1.2, age: 0,
      amax: big ? 0.3 : 0.26, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.6, col: [1, 1, 1], ph: Math.random() * 6,
    });
  }
  function flourPuff(x, z, count, spread) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, sp = (0.3 + Math.random() * 0.9) * spread;
      addPart({
        kind: 'grain', x: x + Math.cos(a) * 0.05, y: 0.03, z: z + Math.sin(a) * 0.05,
        vx: Math.cos(a) * sp, vy: 0.6 + Math.random() * 0.9, vz: Math.sin(a) * sp,
        size: 0.012 + Math.random() * 0.016, grow: 0, life: 3, age: 0, amax: 0.9, rot: 0, vr: 0, col: [0.99, 0.98, 0.96],
      });
    }
    for (let i = 0; i < Math.max(2, count / 6); i++) {
      const a = Math.random() * Math.PI * 2;
      addPart({
        kind: 'dust', x: x + Math.cos(a) * 0.12 * spread, y: 0.06, z: z + Math.sin(a) * 0.12 * spread,
        vx: Math.cos(a) * 0.25 * spread, vy: 0.2 + Math.random() * 0.2, vz: Math.sin(a) * 0.25 * spread,
        size: 0.1 * spread + 0.06, grow: 0.35 * spread, life: 1.2 + Math.random() * 0.6, age: 0, amax: 0.4, rot: Math.random() * 6, vr: 0.4, col: [0.98, 0.97, 0.94],
      });
    }
  }
  function depositFlour(x, z, amt, ch) {
    ch = ch || 0;
    const fi = (x - FLOUR.x) / FLOUR.w * FLOUR.W, fj = (z - FLOUR.z) / FLOUR.h * FLOUR.H;
    const i0 = Math.round(fi), j0 = Math.round(fj);
    for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) {
      if (i < 0 || j < 0 || i >= FLOUR.W || j >= FLOUR.H) continue;
      const w = (i === i0 && j === j0) ? 1 : 0.4;
      const k = (j * FLOUR.W + i) * 2 + ch;
      flourData[k] = Math.min(255, flourData[k] + amt * w * 255);
    }
    flourDirty = true;
  }
  function clearFlourUnder(loaf) {
    for (let j = 0; j < FLOUR.H; j++) for (let i = 0; i < FLOUR.W; i++) {
      const x = FLOUR.x + (i + 0.5) / FLOUR.W * FLOUR.w, z = FLOUR.z + (j + 0.5) / FLOUR.H * FLOUR.h;
      const dx = x - loaf.cx, dz = z - loaf.cz;
      const c = Math.cos(loaf.rot), s = Math.sin(loaf.rot);
      const u = (c * dx - s * dz) / (loaf.sh * LOAF_WS), v = (s * dx + c * dz) / (loaf.sh * LOAF_WS);
      const e = loaf.ellipseE(u, v);
      if (e < 1.0) flourData[(j * FLOUR.W + i) * 2] *= 0.2 + 0.8 * smoothstep(0.85, 1.0, e);
    }
    flourDirty = true;
  }

  function updateParts(dt) {
    const loaf = S.loaf;
    for (let i = S.parts.length - 1; i >= 0; i--) {
      const p = S.parts[i];
      p.age += dt;
      if (p.age >= p.life) { S.parts.splice(i, 1); continue; }
      if (p.kind === 'steam') {
        p.ph += dt;
        p.vx += Math.sin(p.ph * 1.3 + p.y * 2) * 0.05 * dt;
        p.vy *= 1 - 0.25 * dt;
        p.vx *= 1 - 0.4 * dt; p.vz *= 1 - 0.4 * dt;
      } else if (p.kind === 'grain') {
        p.vy -= 3.2 * dt;
        p.vx *= 1 - 2.2 * dt; p.vz *= 1 - 2.2 * dt; p.vy *= 1 - 1.2 * dt;
        if (p.y < 0 && p.vy < 0) {
          let onLoaf = false;
          if (loaf) {
            const l = U.m4.xform(loaf.inv, p.x, 0, p.z, 1);
            onLoaf = loaf.ellipseE(l[0], l[2]) < 1.0;
          }
          if (!onLoaf) depositFlour(p.x, p.z, 0.05);
          S.parts.splice(i, 1);
          continue;
        }
      } else {
        p.vx *= 1 - 2.5 * dt; p.vz *= 1 - 2.5 * dt; p.vy *= 1 - 2 * dt;
      }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.size += p.grow * dt;
      p.rot += p.vr * dt;
    }
  }

  // ---------- 具の置き場所 ----------
  function autoTarget(loaf) {
    const r = Math.random;
    let best = null, bs = -1e9;
    const d0 = loaf.deepestDimple();
    for (let i = 0; i < 40; i++) {
      let u, v;
      if (i < 4 && d0 && d0.depth > 0.03) { u = d0.u + (r() - 0.5) * 0.05; v = d0.v + (r() - 0.5) * 0.05; }
      else {
        const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * 0.72;
        u = Math.cos(a) * rr * loaf.rx; v = Math.sin(a) * rr * loaf.rz;
      }
      let md = 1;
      for (const t of loaf.toppings) md = Math.min(md, Math.hypot(t.u - u, t.v - v));
      const dip = Math.min(0.08, Math.max(0, -loaf.sample(loaf.P, u, v)));
      // 空いている窪みが一番。ほかの具のすぐ隣には重ねない
      const score = dip * 8 + Math.min(md, 0.3) * 1.5 - (md < 0.13 ? 1 : 0) + r() * 0.15 - (Math.abs(v) > 0.32 ? 0.25 : 0);
      if (score > bs) { bs = score; best = [u, v]; }
    }
    return best;
  }
  function clampToDough(loaf, u, v, lim) {
    const e = loaf.ellipseE(u, v);
    if (e > lim) { u *= lim / e; v *= lim / e; }
    return [u, v];
  }

  // ---------- 具の動き（運ぶ・飛ぶ・戻る） ----------
  function bowlTop(b) { return [b.x, b.s * 0.62, b.z]; }
  function itemSize(kind) { return KIND_INFO[kind].size * 1.18; }
  function spawnItem(b) {
    const kind = b.kinds[(Math.random() * b.kinds.length) | 0];
    const it = {
      kind, variant: (Math.random() * 3) | 0, bowl: b, pos: bowlTop(b), state: 'carry', t: 0,
      yaw: Math.random() * 6.28, target: bowlTop(b), from: null, to: null, tu: 0, tv: 0, spin: 0,
    };
    b.jig = 0;
    S.items.push(it);
    return it;
  }
  function flyTo(it, u, v) {
    it.state = 'fly'; it.t = 0; it.from = it.pos.slice(); it.tu = u; it.tv = v;
    it.dur = 0.55 + Math.min(0.25, v3.len(v3.sub(it.pos, [S.loaf.cx, 0, S.loaf.cz])) * 0.06);
  }
  function sendBack(it) {
    it.state = 'back'; it.t = 0; it.from = it.pos.slice(); it.dur = 0.45;
  }
  function landItem(it) {
    const loaf = S.loaf;
    if (loaf && interactive() && loaf.toppings.length < 80) {
      loaf.addTopping(it.kind, it.variant, it.tu, it.tv);
      SND.place(it.kind);
      return true;
    }
    return false;
  }
  function updateItems(dt) {
    const loaf = S.loaf;
    for (let i = S.items.length - 1; i >= 0; i--) {
      const it = S.items[i];
      it.t += dt;
      if (it.state === 'carry') {
        const k = Math.min(1, dt * 16);
        it.pos = v3.lerp(it.pos, it.target, k);
      } else if (it.state === 'fly' || it.state === 'drop') {
        if (!loaf || !interactive()) { sendBack(it); continue; }
        const h = loaf.heightAt(it.tu, it.tv);
        const to = loaf.localToWorld(it.tu, h, it.tv);
        const x = Math.min(1, it.t / it.dur);
        if (it.state === 'fly') {
          const e = easeInOut(x);
          it.pos = v3.lerp(it.from, to, e);
          it.pos[1] += Math.sin(Math.PI * x) * 0.9;
          it.spin += dt * 5;
        } else {
          const e = easeIn(x);
          it.pos = v3.lerp(it.from, to, e);
        }
        if (x >= 1) {
          if (!landItem(it)) { sendBack(it); continue; }
          S.items.splice(i, 1);
        }
      } else if (it.state === 'back') {
        const x = Math.min(1, it.t / it.dur);
        const to = bowlTop(it.bowl);
        it.pos = v3.lerp(it.from, to, easeInOut(x));
        it.pos[1] += Math.sin(Math.PI * x) * 0.4;
        if (x >= 1) { it.bowl.jig = 0; S.items.splice(i, 1); }
      }
    }
  }

  // ---------- 入力 ----------
  function canvasXY(e) {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  function loafHit(px, py) {
    const loaf = S.loaf;
    if (!loaf || !interactive()) return null;
    const r = ray(px, py);
    const hit = loaf.intersect(r.o, r.d);
    if (!hit) return null;
    const e = loaf.ellipseE(hit.u, hit.v);
    if (!hit.onDough && e > 1.3) return null;
    const [u, v] = clampToDough(loaf, hit.u, hit.v, 0.9);
    return { u, v };
  }
  function shelfHit(px, py) {
    for (const s of S.shelf) {
      const c = project(s.loaf.localToWorld(0, s.loaf.bmax * 0.6, 0));
      const e = project(s.loaf.localToWorld(s.loaf.rx, 0, 0));
      const rad = Math.max(30, Math.hypot(e[0] - c[0], e[1] - c[1]) * 1.1);
      if (Math.hypot(px - c[0], py - c[1]) < rad) return s;
    }
    return null;
  }
  function bowlHit(px, py) {
    let best = null, bd = 1e9;
    for (const b of bowls) {
      const c = project([b.x, b.s * 0.35, b.z]);
      const e = project([b.x + b.s, b.s * 0.35, b.z]);
      const rad = Math.hypot(e[0] - c[0], e[1] - c[1]) * 1.3;
      const d = Math.hypot(px - c[0], py - c[1]);
      if (d < rad && d < bd) { bd = d; best = b; }
    }
    return best;
  }
  function carryTarget(px, py) {
    const r = ray(px, py - 46);
    const lift = S.loaf ? S.loaf.bmax * S.loaf.sv * LOAF_WS + 0.3 : 0.7;
    const p = rayPlane(r, lift);
    return p || [LOAF_X, lift, LOAF_Z];
  }

  function onDown(e) {
    e.preventDefault();
    SND.init();
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* noop */ }
    S.lastInput = S.time;
    const [px, py] = canvasXY(e);
    const ptr = { id: e.pointerId, x: px, y: py, x0: px, y0: py, t0: S.time, mode: 'none', item: null };
    pointers.set(e.pointerId, ptr);
    const sh = shelfHit(px, py);
    if (sh) { sh.bounce = 0; SND.bounce(); ptr.mode = 'shelf'; return; }
    const b = bowlHit(px, py);
    if (b) {
      const it = spawnItem(b);
      it.target = carryTarget(px, py);
      ptr.mode = 'carry'; ptr.item = it;
      SND.pick();
      return;
    }
    const h = loafHit(px, py);
    if (h) {
      S.loaf.pressStart(e.pointerId, h.u, h.v, 'finger');
      ptr.mode = 'press';
      SND.squish();
      return;
    }
    const p = rayPlane(ray(px, py), 0);
    if (p) { flourPuff(p[0], p[2], 10, 0.5); SND.puff(); }
    ptr.mode = 'table';
  }
  function onMove(e) {
    const ptr = pointers.get(e.pointerId);
    if (!ptr) return;
    e.preventDefault();
    const [px, py] = canvasXY(e);
    ptr.x = px; ptr.y = py;
    S.lastInput = S.time;
    if (ptr.mode === 'press') {
      const h = loafHit(px, py);
      if (h && S.loaf) S.loaf.pressMove(ptr.id, h.u, h.v);
    } else if (ptr.mode === 'carry' && ptr.item) {
      ptr.item.target = carryTarget(px, py);
    }
  }
  function onUp(e) {
    const ptr = pointers.get(e.pointerId);
    if (!ptr) return;
    pointers.delete(e.pointerId);
    S.lastInput = S.time;
    SND.init();
    if (ptr.mode === 'press') {
      if (S.loaf) S.loaf.pressEnd(ptr.id);
    } else if (ptr.mode === 'carry' && ptr.item) {
      const it = ptr.item;
      const moved = Math.hypot(ptr.x - ptr.x0, ptr.y - ptr.y0);
      const loaf = S.loaf;
      if (!loaf || !interactive() || loaf.toppings.length >= 80) { sendBack(it); return; }
      if (moved < 24 && S.time - ptr.t0 < 0.5) {
        const t = autoTarget(loaf);
        flyTo(it, t[0], t[1]);
        return;
      }
      const l = U.m4.xform(loaf.inv, it.pos[0], 0, it.pos[2], 1);
      if (loaf.ellipseE(l[0], l[2]) < 1.12) {
        const [u, v] = clampToDough(loaf, l[0], l[2], 0.86);
        it.state = 'drop'; it.t = 0; it.from = it.pos.slice(); it.tu = u; it.tv = v; it.dur = 0.2;
      } else sendBack(it);
    }
  }
  canvas.addEventListener('pointerdown', onDown, { passive: false });
  canvas.addEventListener('pointermove', onMove, { passive: false });
  canvas.addEventListener('pointerup', onUp, { passive: false });
  canvas.addEventListener('pointercancel', onUp, { passive: false });
  canvas.addEventListener('lostpointercapture', onUp, { passive: false });
  const stop = e => e.preventDefault();
  for (const ev of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange', 'contextmenu', 'dblclick']) {
    document.addEventListener(ev, stop, { passive: false });
  }
  document.addEventListener('touchend', () => SND.init(), { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) SND.suspend(); else SND.resume(); });

  // ---------- 時間の流れ ----------
  function slotPos(i) { return [SLOT_X0 + i * SLOT_DX, L.shelfTop, SHELF_Z]; }

  function update(dt) {
    S.time += dt;
    S.pt += dt;
    const loaf = S.loaf;
    if (loaf) S.ct += dt;

    switch (S.phase) {
      case 'wait':
        if (S.pt > 0.35) newLoaf();
        break;
      case 'plop': {
        const t = S.pt;
        if (t < 0.38) {
          const x = t / 0.38;
          loaf.cy = 2.6 * (1 - easeIn(x));
          loaf.sv = 1.12; loaf.sh = 0.94;
        } else {
          if (!S.plopped) { S.plopped = true; SND.plop(); SND.startBgm(); flourPuff(loaf.cx, loaf.cz, 46, 1.6); }
          loaf.cy = 0;
          const x = t - 0.38;
          const wob = Math.exp(-x * 5.5) * Math.cos(x * 13);
          loaf.sv = 1 - 0.32 * wob; loaf.sh = 1 + 0.12 * wob;
        }
        if (t > 1.6) { S.phase = 'proof'; S.pt = 0; S.plopped = false; }
        break;
      }
      case 'proof': {
        const ctc = crackTime();
        const rise = smoothstep(1.2, ctc - 1.5, S.ct);
        const br = Math.sin(S.ct * Math.PI * 2 / 4.2);
        loaf.sh = (1 + 0.17 * rise) * (1 + 0.007 * br);
        loaf.sv = (1 + 0.5 * rise) * (1 + 0.035 * br);
        loaf.bake = 0.58 * Math.pow(smoothstep(2, ctc, S.ct), 0.9);
        loaf.seep = S.ct > 5;
        // 湯気（ひとすじずつ）
        if (loaf.bake > 0.16) {
          S.steamAcc += dt * (0.5 + 1.1 * smoothstep(0.16, 0.58, loaf.bake));
          while (S.steamAcc > 1) {
            S.steamAcc -= 1;
            const a = Math.random() * 6.28, rr = Math.sqrt(Math.random()) * 0.5;
            const u = Math.cos(a) * rr * loaf.rx, v = Math.sin(a) * rr * loaf.rz;
            steam(loaf.localToWorld(u, loaf.heightAt(u, v), v), false);
          }
        }
        // 放っておくと発酵の泡がぷくっ
        if (S.time - S.lastInput > 4 && S.ct > S.nextBubble && S.ct < ctc - 3) {
          if (!loaf.presses.some(p => p.kind === 'bubble')) loaf.spawnBubble();
          S.nextBubble = S.ct + 3.5 + Math.random() * 2.5;
        }
        const hold = loaf.holding() && S.ct < ctc + 5;
        if (S.ct >= ctc && !hold && S.items.every(it => it.state !== 'fly' && it.state !== 'drop')) {
          loaf.startCrack();
          loaf.mode = 'elastic';
          loaf.seep = false;
          for (const p of loaf.presses) if (p.kind === 'bubble') p.t = 2.6;
          S.phase = 'crack'; S.pt = 0;
          S.sizeAtCrack = [loaf.sh, loaf.sv];
          S.bakeAtCrack = loaf.bake;
          SND.duckBgm(0.56, 0.05);
          setTimeout(() => SND.duckBgm(1.0, 0.8), 2900);
          SND.crack();
        }
        break;
      }
      case 'crack': {
        const t = S.pt;
        const k = easeOutBack(Math.min(1, t / 1.3), 1.4);
        loaf.sh = lerp(S.sizeAtCrack[0], 1.4, k);
        loaf.sv = lerp(S.sizeAtCrack[1], 1.95, k);
        loaf.crackOpen = easeOutBack(Math.min(1, t / 1.1), 1.2);
        loaf.bake = lerp(S.bakeAtCrack, 1, smoothstep(0, 3.0, t));
        // 割れ目からふわーっと湯気（はじめの 0.8 秒にまとめて）
        if (t > 0.1 && t < 0.9) {
          S.burstAcc = (S.burstAcc || 0) + dt * 30;
          const path = loaf.crackPath;
          while (S.burstAcc > 1) {
            S.burstAcc -= 1;
            const p = path[(Math.random() * path.length) | 0];
            steam(loaf.localToWorld(p[0], loaf.heightAt(p[0], p[1]), p[1]), true);
          }
        }
        if (t > 0.12) crackSteam(loaf, dt, 6);
        if (t > 2.6) { S.phase = 'baked'; S.pt = 0; }
        break;
      }
      case 'baked': {
        loaf.bake = lerp(S.bakeAtCrack, 1, smoothstep(0, 3.0, S.pt + 2.6));
        loaf.crackOpen = 1;
        const br = Math.sin(S.ct * Math.PI * 2 / 4.2);
        loaf.sv = 1.95 * (1 + 0.006 * br);
        crackSteam(loaf, dt, lerp(4, 1.5, smoothstep(0, 8, S.pt)));
        if ((S.pt > 8.5 && !loaf.holding() && !S.items.some(it => it.state === 'fly' || it.state === 'drop')) || S.pt > 16) startMove();
        break;
      }
      case 'move': {
        const t = Math.min(1, S.pt / 2.6);
        const mv = S.moving;
        const e = easeInOut(t);
        const to = slotPos(S.moveSlot);
        loaf.cx = lerp(mv.from[0], to[0], e);
        loaf.cz = lerp(mv.from[2], to[2], e);
        loaf.cy = lerp(0, to[1], e) + Math.sin(Math.PI * Math.min(1, t * 1.05)) * 1.0;
        const sc = lerp(1, SHELF_SCALE, easeInOut(smoothstep(0.1, 0.9, t)));
        loaf.sh = mv.sh * sc; loaf.sv = mv.sv * sc;
        loaf.rot = lerp(mv.rot, mv.rot * 0.3, e);
        crackSteam(loaf, dt, 1.2);
        if (t >= 1) {
          loaf.cx = to[0]; loaf.cy = to[1]; loaf.cz = to[2];
          loaf.freeze();
          S.shelf.push({ loaf, slot: S.moveSlot, x: to[0], bounce: 0.4 });
          SND.shelf();
          S.loaf = null; S.moving = null;
          S.phase = 'wait'; S.pt = 0;
        }
        break;
      }
    }

    if (S.loaf) {
      S.loaf.computeModel();
      S.loaf.update(dt);
      for (const ev of S.loaf.events) {
        if (ev.type === 'spring') SND.spring(ev.depth);
        else if (ev.type === 'deep') SND.deep();
        else if (ev.type === 'pop') SND.pop();
        else if (ev.type === 'butter') { if (S.phase !== 'crack') SND.butter(); }
      }
      S.loaf.events.length = 0;
      // 生地のすそから台へ垂れたバター → 台に油じみ
      for (const d of S.loaf.drips) {
        const w = S.loaf.localToWorld(d.u * 1.06, 0, d.v * 1.06);
        depositFlour(w[0], w[2], Math.min(0.2, d.amt * 12), 1);
      }
      S.loaf.drips.length = 0;
    }

    // 棚：はみだしたら左へ送る
    for (let i = S.shelf.length - 1; i >= 0; i--) {
      const s = S.shelf[i];
      const tx = slotPos(s.slot)[0];
      s.x += (tx - s.x) * Math.min(1, dt * 3);
      s.loaf.cx = s.x;
      s.bounce += dt;
      const b = s.bounce < 1 ? Math.exp(-s.bounce * 5) * Math.sin(s.bounce * 22) : 0;
      s.loaf.sv = s.baseSv * (1 - 0.12 * b);
      s.loaf.sh = s.baseSh * (1 + 0.05 * b);
      s.loaf.computeModel();
      if (s.slot < 0 && Math.abs(s.x - tx) < 0.05) { s.loaf.dispose(); S.shelf.splice(i, 1); }
    }

    // 台の油じみは少しずつ乾いて薄くなる
    S.greaseT = (S.greaseT || 0) + dt;
    if (S.greaseT > 0.4) {
      S.greaseT = 0;
      let any = false;
      for (let k = 1; k < flourData.length; k += 2) if (flourData[k] > 0) { flourData[k]--; any = true; }
      if (any) flourDirty = true;
    }
    for (const b of bowls) b.jig += dt;
    updateItems(dt);
    updateParts(dt);
  }

  function crackSteam(loaf, dt, rate) {
    S.steamAcc += dt * rate;
    while (S.steamAcc > 1) {
      S.steamAcc -= 1;
      const path = loaf.crackPath;
      if (!path) break;
      const p = path[(Math.random() * path.length) | 0];
      steam(loaf.localToWorld(p[0], loaf.heightAt(p[0], p[1]), p[1]), false);
    }
  }

  function startMove() {
    if (S.shelf.length >= 3) SND.promoteToShopBgm();
    else SND.newDough();
    const loaf = S.loaf;
    S.phase = 'move'; S.pt = 0;
    S.moving = { from: [loaf.cx, 0, loaf.cz], sh: loaf.sh, sv: loaf.sv, rot: loaf.rot };
    // 棚がいっぱいなら左へずらして右端を空ける
    if (S.shelf.filter(s => s.slot >= 0).length >= SLOTS) {
      for (const s of S.shelf) s.slot -= 1;
      S.moveSlot = SLOTS - 1;
    } else S.moveSlot = S.shelf.filter(s => s.slot >= 0).length;
    clearFlourUnder(loaf);
  }

  // ---------- 描画 ----------
  const tmpM = m4.create();
  const shA = new Float32Array(80), shB = new Float32Array(80);
  let shN = 0;
  function addShadow(cx, cz, rx, rz, rot, soft, str, y) {
    if (shN >= 20) return;
    const o = shN * 4;
    shA[o] = cx; shA[o + 1] = cz; shA[o + 2] = Math.max(0.01, rx); shA[o + 3] = Math.max(0.01, rz);
    shB[o] = rot; shB[o + 1] = soft; shB[o + 2] = str; shB[o + 3] = y;
    shN++;
  }
  const LOFF = [0.611, 0.555];
  function loafShadows(loaf, planeY, fade) {
    const hW = loaf.bmax * loaf.sv * LOAF_WS;
    const lift = Math.max(0, loaf.cy - planeY);
    const f = fade * clamp(1 - lift / 1.6, 0, 1);
    if (f <= 0.01) return;
    const off = hW * 0.55 + lift;
    const grow = 1 + lift * 0.35;
    addShadow(loaf.cx + LOFF[0] * off, loaf.cz + LOFF[1] * off, loaf.rx * loaf.sh * LOAF_WS * 1.04 * grow, loaf.rz * loaf.sh * LOAF_WS * 1.04 * grow, loaf.rot, 0.32 + lift * 0.3, 0.45 * f, planeY);
    if (lift < 0.05) addShadow(loaf.cx + 0.01, loaf.cz + 0.01, loaf.rx * loaf.sh * LOAF_WS, loaf.rz * loaf.sh * LOAF_WS, loaf.rot, 0.07, 0.38 * f, planeY);
  }

  function buildShadows() {
    shN = 0;
    for (const b of bowls) {
      addShadow(b.x + 0.611 * b.s * 0.35, b.z + 0.555 * b.s * 0.35, b.s * 1.0, b.s * 1.0, 0, 0.3, 0.38, 0);
      addShadow(b.x, b.z, b.s * 0.5, b.s * 0.5, 0, 0.25, 0.3, 0);
    }
    if (S.loaf) {
      const l = S.loaf;
      if (S.phase === 'move') {
        const t = smoothstep(0.55, 1.0, S.pt / 2.6);
        loafShadows(l, 0, 1 - t);
        loafShadows(l, L.shelfTop, t);
      } else loafShadows(l, 0, 1);
    }
    for (const s of S.shelf) loafShadows(s.loaf, L.shelfTop, 1);
    for (const it of S.items) {
      const r = itemSize(it.kind);
      const h = Math.max(0, it.pos[1]);
      addShadow(it.pos[0] + LOFF[0] * h * 0.3, it.pos[2] + LOFF[1] * h * 0.3, r * (1 + h * 0.4), r * (1 + h * 0.4), 0, 0.5, 0.35, 0);
    }
  }

  function drawScene() {
    const p = progScene;
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.uVP, false, vp);
    gl.uniform3fv(p.u.uCamPos, cam.eye);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texNoise); gl.uniform1i(p.u.uNoise, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texFlour); gl.uniform1i(p.u.uFlour, 1);
    gl.uniform4f(p.u.uFlourRect, FLOUR.x, FLOUR.z, FLOUR.w, FLOUR.h);
    gl.uniform4fv(p.u.uShA, shA); gl.uniform4fv(p.u.uShB, shB); gl.uniform1i(p.u.uShN, shN);
    gl.uniform1f(p.u.uTableBack, L.tableBack);
    GLU.draw(gl, meshScene);
  }

  let spot = [0, 0, 0.01, 0];
  function drawLoaf(loaf, lo, glow) {
    const p = progLoaf;
    gl.uniformMatrix4fv(p.u.uModel, false, loaf.model);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, loaf.tex1); gl.uniform1i(p.u.uTex1, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, loaf.tex2); gl.uniform1i(p.u.uTex2, 1);
    gl.uniform1f(p.u.uTexel, 1 / loaf.N);
    gl.uniform1f(p.u.uBuGeo, BU_GEO);
    gl.uniform2f(p.u.uScale, loaf.sh, loaf.sv);
    gl.uniform2f(p.u.uRot, Math.cos(loaf.rot), Math.sin(loaf.rot));
    gl.uniform1f(p.u.uBake, loaf.bake);
    gl.uniform1f(p.u.uSeed, (loaf.seed % 97) / 97);
    gl.uniform1f(p.u.uHmax, loaf.bmax);
    gl.uniform1f(p.u.uGlow, glow);
    GLU.draw(gl, lo ? meshGridLo : meshGrid);
  }
  function drawLoaves() {
    const p = progLoaf;
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.uVP, false, vp);
    gl.uniform3fv(p.u.uCamPos, cam.eye);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texNoise); gl.uniform1i(p.u.uNoise, 2);
    gl.uniform4f(p.u.uSpot, 0, 0, 0.01, 0);
    for (const s of S.shelf) drawLoaf(s.loaf, true, 0);
    if (S.loaf) {
      gl.uniform4fv(p.u.uSpot, spot);
      drawLoaf(S.loaf, S.phase === 'move' && S.pt > 1.3, S.phase === 'crack' ? 1 : S.phase === 'baked' ? 1 - smoothstep(0, 8, S.pt) : 0);
    }
  }

  const nm3 = new Float32Array(9);
  function setItemUniforms(kind, variant, model, basis, opt) {
    const p = progItem;
    gl.uniformMatrix4fv(p.u.uModel, false, model);
    nm3[0] = basis[0][0]; nm3[1] = basis[0][1]; nm3[2] = basis[0][2];
    nm3[3] = basis[1][0]; nm3[4] = basis[1][1]; nm3[5] = basis[1][2];
    nm3[6] = basis[2][0]; nm3[7] = basis[2][1]; nm3[8] = basis[2][2];
    gl.uniformMatrix3fv(p.u.uNM, false, nm3);
    gl.uniform1i(p.u.uKind, kind);
    if (kind === KIND.FLOWER) {
      const pal = FLOWER_PAL[variant % 3];
      gl.uniform3fv(p.u.uColA, pal[0]); gl.uniform3fv(p.u.uColB, pal[1]);
    } else if (opt.colA) { gl.uniform3fv(p.u.uColA, opt.colA); gl.uniform3fv(p.u.uColB, opt.colB); }
    gl.uniform1f(p.u.uBake, opt.bake || 0);
    gl.uniform1f(p.u.uMelt, opt.melt || 0);
    gl.uniform1f(p.u.uSeed, opt.seed || 0);
    gl.uniform1f(p.u.uSurfY, opt.surfY === undefined ? -10 : opt.surfY);
    gl.uniform1f(p.u.uSize, opt.size || 0.1);
    gl.uniform1f(p.u.uFade, 1);
  }

  function toppingDraw(loaf, t) {
    const info = KIND_INFO[t.kind];
    const h = loaf.heightAt(t.u, t.v);
    const n = loaf.worldNormal(t.u, t.v);
    const up = v3.norm(v3.lerp([0, 1, 0], n, t.kind === KIND.FLOWER ? 0.9 : 0.7));
    const surf = loaf.localToWorld(t.u, h, t.v);
    const R = t.size * loaf.sh * LOAF_WS;
    let sy = 1, sxz = 1;
    if (t.kind === KIND.BUTTER) { const m = t.melt; sy = 1 - 0.72 * m; sxz = 1 - 0.45 * m * m + 0.12 * Math.sin(Math.min(1, m * 3) * Math.PI); }
    if (t.land < 0.7) { const q = Math.exp(-t.land * 8) * Math.cos(t.land * 26); sy *= 1 - 0.24 * q; sxz *= 1 + 0.12 * q; }
    if (t.kind === KIND.BLUE && loaf.bake > 0.7) sy *= 1 - 0.12 * smoothstep(0.7, 1, loaf.bake);
    const total = (info.top + info.bot) * R * sy;
    const off = info.bot * R * sy - t.embed * total;
    const pos = v3.add(surf, v3.scale(up, off));
    // バターだまりに沈んで見えなくならないよう、半分は表に出す
    if (loaf.BuS) {
      const bu = loaf.sample(loaf.BuS, t.u, t.v) * BU_GEO;
      if (bu > 1e-4) {
        const by = loaf.localToWorld(t.u, h + bu, t.v)[1];
        const topY = pos[1] + up[1] * info.top * R * sy;
        const need = by + 0.5 * total - topY;
        if (need > 0) pos[1] += Math.min(need, total * 0.7);
      }
    }
    const basis = U.basisFromUp(up, t.yaw);
    m4.fromBasis(tmpM, basis[0], basis[1], basis[2], pos, R * sxz, R * sy, R * sxz);
    setItemUniforms(t.kind, t.variant, tmpM, basis, { bake: loaf.bake, melt: t.melt, seed: t.seed, surfY: surf[1], size: R });
    GLU.draw(gl, itemMeshes[t.kind]);
  }

  function drawItems() {
    const p = progItem;
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.uVP, false, vp);
    gl.uniform3fv(p.u.uCamPos, cam.eye);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texNoise); gl.uniform1i(p.u.uNoise, 0);
    const loaves = S.shelf.map(s => s.loaf);
    if (S.loaf) loaves.push(S.loaf);
    for (const l of loaves) for (const t of l.toppings) toppingDraw(l, t);

    // 器
    for (const b of bowls) {
      const jig = b.jig < 0.8 ? Math.exp(-b.jig * 6) * Math.sin(b.jig * 30) : 0;
      const sy = b.s * (1 - 0.05 * jig), sxz = b.s * (1 + 0.025 * jig);
      const basis = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      m4.fromBasis(tmpM, basis[0], basis[1], basis[2], [b.x, 0, b.z], sxz, sy, sxz);
      setItemUniforms(b.dish ? 7 : 6, 0, tmpM, basis, { colA: b.glaze, colB: b.rim, size: 0.6, seed: b.x });
      GLU.draw(gl, b.dish ? meshDish : meshBowl);
      for (const it of b.pile) {
        const R = itemSize(it.kind);
        const up = v3.norm(it.tilt);
        const bs = U.basisFromUp(up, it.yaw);
        const pos = [b.x + it.lx * sxz, it.ly * sy + R * 0.3 + jig * 0.02, b.z + it.lz * sxz];
        m4.fromBasis(tmpM, bs[0], bs[1], bs[2], pos, R, R, R);
        setItemUniforms(it.kind, it.variant, tmpM, bs, { size: R, surfY: b.s * 0.16, seed: it.yaw });
        GLU.draw(gl, itemMeshes[it.kind]);
      }
    }
    // 運んでいる具
    for (const it of S.items) {
      const R = itemSize(it.kind) * (it.state === 'carry' ? 1.12 : 1);
      const bs = U.basisFromUp([0, 1, 0], it.yaw + it.spin);
      m4.fromBasis(tmpM, bs[0], bs[1], bs[2], it.pos, R, R, R);
      setItemUniforms(it.kind, it.variant, tmpM, bs, { size: R, seed: it.yaw });
      GLU.draw(gl, itemMeshes[it.kind]);
    }
  }

  function drawParts() {
    if (!S.parts.length) return;
    const right = [view[0], view[4], view[8]], up = [view[1], view[5], view[9]];
    const ez = cam.eye;
    const list = S.parts.slice().sort((a, b) => ((b.x - ez[0]) ** 2 + (b.y - ez[1]) ** 2 + (b.z - ez[2]) ** 2) - ((a.x - ez[0]) ** 2 + (a.y - ez[1]) ** 2 + (a.z - ez[2]) ** 2));
    let n = 0;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    const uvs = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];
    for (const p of list) {
      const x = p.age / p.life;
      let a;
      if (p.kind === 'steam') a = p.amax * smoothstep(0, 0.25, x) * Math.pow(1 - x, 1.6);
      else if (p.kind === 'dust') a = p.amax * smoothstep(0, 0.1, x) * (1 - x);
      else a = p.amax;
      if (a < 0.004) continue;
      const c = Math.cos(p.rot), s = Math.sin(p.rot);
      for (let k = 0; k < 6; k++) {
        const cx = corners[k][0], cy = corners[k][1];
        const rx = (cx * c - cy * s) * p.size, ry = (cx * s + cy * c) * p.size;
        const o = (n * 6 + k);
        partPos[o * 3] = p.x + right[0] * rx + up[0] * ry;
        partPos[o * 3 + 1] = p.y + right[1] * rx + up[1] * ry;
        partPos[o * 3 + 2] = p.z + right[2] * rx + up[2] * ry;
        partCol[o * 3] = p.col[0]; partCol[o * 3 + 1] = p.col[1]; partCol[o * 3 + 2] = p.col[2];
        partUV[o * 2] = uvs[k][0]; partUV[o * 2 + 1] = uvs[k][1];
        partA[o] = a;
      }
      n++;
    }
    if (!n) return;
    const b = meshPart.bufs;
    gl.bindBuffer(gl.ARRAY_BUFFER, b[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, partPos, 0, n * 18);
    gl.bindBuffer(gl.ARRAY_BUFFER, b[1]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, partCol, 0, n * 18);
    gl.bindBuffer(gl.ARRAY_BUFFER, b[2]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, partUV, 0, n * 12);
    gl.bindBuffer(gl.ARRAY_BUFFER, b[3]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, partA, 0, n * 6);
    const p = progPart;
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.uVP, false, vp);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texSprite); gl.uniform1i(p.u.uSprite, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.bindVertexArray(meshPart.vao);
    gl.drawArrays(gl.TRIANGLES, 0, n * 6);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  function render() {
    if (flourDirty && (frameNo & 3) === 0) {
      gl.bindTexture(gl.TEXTURE_2D, texFlour);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, FLOUR.W, FLOUR.H, gl.RG, gl.UNSIGNED_BYTE, flourData);
      flourDirty = false;
    }
    // 運んでいる具の影を生地にも落とす
    const carried = S.items.find(it => it.state === 'carry' || it.state === 'drop');
    spot = carried ? [carried.pos[0], carried.pos[2], itemSize(carried.kind) * 1.8, 0.35] : [0, 0, 0.01, 0];
    buildShadows();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.93, 0.91, 0.87, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    drawScene();
    drawLoaves();
    drawItems();
    drawParts();
  }

  // ---------- ループ ----------
  let last = performance.now(), frameNo = 0, perfAcc = 0, perfN = 0;
  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (window.__pan && window.__pan.paused) { requestAnimationFrame(frame); return; }
    if (!(dt > 0)) dt = 1 / 60;
    perfAcc += dt; perfN++;
    if (perfN >= 90) {
      const avg = perfAcc / perfN;
      if (avg > 1 / 45 && renderScale > 1.0) { renderScale = Math.max(1.0, renderScale - 0.2); resize(); }
      perfAcc = 0; perfN = 0;
    }
    dt = Math.min(dt, 1 / 20);
    frameNo++;
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  // 棚に着いたパンのばね基準
  const origPush = S.shelf.push.bind(S.shelf);
  S.shelf.push = (s) => {
    s.baseSh = s.loaf.sh; s.baseSv = s.loaf.sv;
    return origPush(s);
  };

  // 検証用フック（画面には出ない）
  window.__pan = {
    S, bowls, project, ray,
    advance(sec, step = 1 / 30) { for (let t = 0; t < sec; t += step) update(step); render(); },
    render,
  };

  requestAnimationFrame(frame);
})();
