'use strict';
/* ちぢんで、きらりん — 全体の流れ・入力・カメラ */
(function () {
  const cv = document.getElementById('c');
  const g = cv.getContext('2d');
  const params = new URLSearchParams(location.search);
  const S = G.Scene, I = G.Ink, M = G.Gems, A = G.Audio, R = G.GLSheet;

  let L = null;
  let dpr = Math.min(2, window.devicePixelRatio || 1);
  let now = 0;
  const STORE = 'd01_kirarin_gems_v1';

  const st = {
    mode: 'draw',            // draw | bake
    color: 0,
    colorChosen: false,
    selAnim: 0,
    lastHuman: 0,
    lastStrokeEnd: -1,
    sheetSince: 0,
    inkSince: -1,
    gemsMade: 0,
    autoSinceHuman: 0,
    hint: null,
    nextHint: 6,
    auto: null,
    oven: { door: 0, heat: 0, lamp: 0, antic: 0, wiggle: 0 },
    cam: { z: 1, fx: 0, fy: 0 },
    seq: null,
    chips: [],
    pending: [],             // 保存から復元待ちの宝石
  };
  G.state = st;

  // ------------------------------------------------------------ サイズ
  function resize() {
    const W = window.innerWidth, H = window.innerHeight;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px';
    cv.style.height = H + 'px';
    L = S.layout(W, H, dpr);
    I.layout();
    M.layout();
    st.cam.fx = W / 2;
    st.cam.fy = H / 2;
    if (R.ok) {
      const z = ovenZoom();
      R.setSize(L.opening.w * z * dpr, L.opening.h * z * dpr);
      R.render({ show: 0, heat: 0 });
    }
  }
  function ovenZoom() {
    return Math.min((L.W * 0.74) / L.opening.w, (L.H * 0.78) / L.opening.h);
  }

  // ------------------------------------------------------------ 保存
  function compactStrokes(strokes) {
    return strokes.map((s) => ({
      c: s.c,
      w: +s.w.toFixed(4),
      p: s.pts.map((v) => Math.round(v * 2000) / 2000),
      b: s.blobs.map((b) => b.map((v) => Math.round(v * 2000) / 2000)),
    }));
  }
  function expandStrokes(arr) {
    return arr.map((s) => ({ c: s.c, w: s.w, pts: s.p, blobs: s.b || [] }));
  }
  function save() {
    try {
      const hung = M.gems.map((gm) => ({ id: gm.id, s: compactStrokes(gm.strokes), a: gm.A }));
      const jar = M.jar.map((j) => ({ id: j.gem.id, s: compactStrokes(j.gem.strokes), a: j.gem.A, j: 1 }));
      const list = jar.concat(hung).sort((a, b) => a.id - b.id);
      localStorage.setItem(STORE, JSON.stringify(list.slice(-90)));
    } catch (e) { /* 保存できなくても遊べる */ }
  }
  function load() {
    if (params.has('fresh')) return;
    try {
      const raw = localStorage.getItem(STORE);
      if (!raw) return;
      const list = JSON.parse(raw);
      list.forEach((it) => st.pending.push({ id: it.id, strokes: expandStrokes(it.s), A: it.a || I.A(), jar: !!it.j }));
    } catch (e) { /* noop */ }
  }
  function gemFromStrokes(id, strokes, A) {
    const outline = I.outlineFor(strokes, A);
    const gem = { id, strokes, outline, A };
    M.makeSprite(gem, true);
    return gem;
  }
  function restoreStep() {
    // 1フレームに1つずつ復元して、つるす
    if (!st.pending.length) return;
    const it = st.pending.shift();
    const gem = gemFromStrokes(it.id, it.strokes, it.A);
    M.setIdSeq(it.id + 1);
    if (it.jar) {
      M.jarAdd(gem, M.jarPickCol(), true);
    } else {
      const slot = M.reserve(gem);
      if (slot) M.attach(gem, slot, { x: (Math.random() - 0.5) * 2, y: 0 }, true);
    }
    if (!st.pending.length) st.gemsMade = M.gems.length;
  }

  // ------------------------------------------------------------ 自動のらくがき
  function makeDoodle(rnd) {
    const A = I.A();
    const strokes = [];
    const kinds = ['spiral', 'flower', 'zigzag', 'loop', 'wave', 'dots', 'star'];
    const n = 1 + Math.floor(rnd() * 2);
    const cx0 = 0.35 + rnd() * 0.3, cy0 = A * (0.35 + rnd() * 0.3);
    let used = [];
    for (let k = 0; k < n; k++) {
      const kind = kinds[Math.floor(rnd() * kinds.length)];
      let c = Math.floor(rnd() * G.PALETTE.length);
      while (used.includes(c)) c = (c + 3) % G.PALETTE.length;
      used.push(c);
      const cx = cx0 + (k ? (rnd() - 0.5) * 0.2 : 0), cy = cy0 + (k ? (rnd() - 0.5) * 0.15 : 0);
      const sz = 0.1 + rnd() * 0.08;
      const pts = [];
      const add = (x, y) => pts.push(G.clamp(x, 0.03, 0.97), G.clamp(y, 0.03, A - 0.03));
      if (kind === 'spiral') {
        for (let i = 0; i <= 70; i++) {
          const t = i / 70, a = t * Math.PI * 5, r = sz * (0.15 + t);
          add(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        }
        strokes.push({ c, pts, blobs: [] });
      } else if (kind === 'flower') {
        for (let i = 0; i <= 90; i++) {
          const t = i / 90, a = t * Math.PI * 2, r = sz * (0.55 + 0.45 * Math.cos(a * 5));
          add(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        }
        strokes.push({ c, pts, blobs: [] });
        strokes.push({ c: (c + 2) % G.PALETTE.length, pts: [cx, cy], blobs: [[cx, cy, 0.035, 2]] });
      } else if (kind === 'zigzag') {
        for (let i = 0; i <= 8; i++) add(cx - sz * 1.4 + i * sz * 0.35, cy + (i % 2 ? -1 : 1) * sz * 0.5);
        strokes.push({ c, pts, blobs: [] });
      } else if (kind === 'loop') {
        for (let i = 0; i <= 80; i++) {
          const t = i / 80, a = t * Math.PI * 6;
          add(cx - sz * 1.3 + t * sz * 2.6 + Math.cos(a) * sz * 0.35, cy + Math.sin(a) * sz * 0.5);
        }
        strokes.push({ c, pts, blobs: [] });
      } else if (kind === 'wave') {
        for (let i = 0; i <= 60; i++) {
          const t = i / 60;
          add(cx - sz * 1.5 + t * sz * 3, cy + Math.sin(t * Math.PI * 3) * sz * 0.45);
        }
        strokes.push({ c, pts, blobs: [] });
      } else if (kind === 'dots') {
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + rnd();
          const x = cx + Math.cos(a) * sz * 0.8, y = cy + Math.sin(a) * sz * 0.8;
          strokes.push({ c: (c + i) % G.PALETTE.length, pts: [x, y], blobs: [[x, y, 0.03 + rnd() * 0.02, rnd() * 9]] });
        }
      } else {
        for (let i = 0; i <= 10; i++) {
          const aa = -Math.PI / 2 + (i * Math.PI) / 5;
          const r = i % 2 ? sz * 0.45 : sz;
          add(cx + Math.cos(aa) * r, cy + Math.sin(aa) * r);
        }
        strokes.push({ c, pts, blobs: [] });
      }
    }
    return strokes;
  }

  function startAuto() {
    const rnd = G.rng((Math.random() * 1e9) | 0);
    const strokes = makeDoodle(rnd);
    st.auto = { strokes, si: 0, pi: 0, t: 0, x: 0, y: 0, down: false, wait: 0.5, fade: 0 };
    st.hint = null;
  }
  function updateAuto(dt) {
    const a = st.auto;
    if (!a) return;
    a.fade = Math.min(1, a.fade + dt * 3);
    if (a.wait > 0) { a.wait -= dt; return; }
    const s = a.strokes[a.si];
    if (!s) {
      if (a.down) { I.end('auto'); a.down = false; }
      a.done = (a.done || 0) + dt;
      if (a.done > 0.8) st.auto = null;
      return;
    }
    if (!a.down) {
      I.begin('auto', s.pts[0], s.pts[1], s.c);
      a.down = true;
      a.pi = 2;
      a.x = s.pts[0]; a.y = s.pts[1];
      if (s.blobs.length) a.hold = 0.9;
      return;
    }
    if (a.hold > 0) {
      a.hold -= dt;
      if (a.hold <= 0) { I.end('auto'); a.down = false; a.si++; a.wait = 0.25; }
      return;
    }
    // 1秒あたり板の幅の0.55くらいの速さで描く
    let budget = dt * 0.55;
    while (budget > 0 && a.pi < s.pts.length) {
      const tx = s.pts[a.pi], ty = s.pts[a.pi + 1];
      const d = Math.hypot(tx - a.x, ty - a.y);
      if (d <= budget) {
        a.x = tx; a.y = ty; budget -= d; a.pi += 2;
      } else {
        a.x += ((tx - a.x) / d) * budget;
        a.y += ((ty - a.y) / d) * budget;
        budget = 0;
      }
      I.move('auto', a.x, a.y);
    }
    if (a.pi >= s.pts.length) {
      I.end('auto');
      a.down = false;
      a.si++;
      a.wait = 0.3;
    }
  }
  function cancelAuto() {
    if (st.auto) {
      if (st.auto.down) I.end('auto');
      st.auto = null;
    }
  }

  // ------------------------------------------------------------ 焼く流れ
  const T = {
    cut1: 0.75, drop1: 1.25, punch: 1.25, punch1: 1.55,
    fly0: 1.55, fly1: 2.95,
    close0: 2.95, close1: 3.35,
    heat0: 3.3, heat1: 4.0,
    shr0: 3.9, shr1: 8.7,
    off0: 8.7, ding: 8.95,
    open0: 9.25, open1: 9.75,
    out0: 9.75, out1: 11.2,
    kira0: 11.2, kira1: 12.7,
    hang0: 12.7, hang1: 14.6,
    sheet0: 14.0, end: 14.9,
  };

  function startBake() {
    if (st.mode !== 'draw' || !I.hasInk()) return;
    cancelAuto();
    st.hint = null;
    const pc = I.buildPiece();
    const ol = pc.outline;
    const gem = { id: M.newId(), strokes: pc.strokes, outline: ol, A: I.A() };
    M.makeSprite(gem);
    // WebGL 用の大きさ（最大辺 1.0）
    const dim = Math.max(ol.bbox.w, ol.bbox.h);
    const sw = (ol.bbox.w / dim) * 1.02, sh = (ol.bbox.h / dim) * 1.02 * 0.92;
    const seed = Math.random() * 6.28;
    st.seq = {
      t: 0, pc, gem, sw, sh, seed,
      phi: (Math.random() < 0.5 ? 0 : Math.PI / 2) + (Math.random() - 0.5) * 0.8,
      final: 0.3,
      crackT: 0,
      played: {},
      slot: null,
    };
    if (R.ok) R.setTexture(pc.tex);
    st.mode = 'bake';
    A.clack();
  }

  // 板の上の位置（WebGL の投影からワールド座標へ）
  function glRectFor(sw, sh, scale) {
    const op = L.opening;
    const pts = [[-sw / 2, -sh / 2], [sw / 2, -sh / 2], [sw / 2, sh / 2], [-sw / 2, sh / 2]].map((p) => {
      const q = R.ok ? R.project(p[0] * scale, p[1] * scale, 0) : { u: 0.5 + p[0] * scale * 0.5, v: 0.6 - p[1] * scale * 0.4 };
      return [op.x + q.u * op.w, op.y + q.v * op.h];
    });
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const w = ((pts[1][0] - pts[0][0]) + (pts[2][0] - pts[3][0])) / 2;
    const h = Math.max(...ys) - Math.min(...ys);
    return { cx, cy, w, h };
  }

  function play(seq, key, fn) {
    if (!seq.played[key]) { seq.played[key] = true; fn(); }
  }

  function updateSeq(dt) {
    const q = st.seq;
    q.t += dt;
    const t = q.t;
    const ov = st.oven;
    // 扉
    if (t < T.close0) ov.door = G.easeInOutCubic(G.inv(0.2, 0.8, t));
    else if (t < T.open0) ov.door = 1 - G.easeInOutCubic(G.inv(T.close0, T.close1, t));
    else if (t < T.kira0 + 0.2) ov.door = G.easeOutCubic(G.inv(T.open0, T.open1, t));
    else ov.door = 1 - G.easeInOutCubic(G.inv(T.kira0 + 0.2, T.kira0 + 0.8, t));
    if (t >= T.close1 - 0.05) play(q, 'close', () => A.clack());
    if (t >= T.kira0 + 0.75) play(q, 'close2', () => A.clack());
    // 熱
    if (t < T.off0) ov.heat = G.smooth(G.inv(T.heat0, T.heat1, t));
    else ov.heat = 1 - G.smooth(G.inv(T.off0, T.off0 + 0.7, t));
    if (t >= T.heat0) play(q, 'hum', () => A.humStart());
    if (t >= T.off0) play(q, 'humoff', () => A.humStop());
    if (t >= T.off0 - 0.35) play(q, 'sceneOff', () => A.bakeSceneStop());
    if (t >= T.ding) play(q, 'ding', () => A.ding());
    if (t >= T.punch) play(q, 'punch', () => A.punch());
    if (t >= T.fly0) play(q, 'whoosh', () => A.swish(0.03));
    if (t >= T.fly0) play(q, 'sceneOn', () => A.bakeSceneStart());
    if (t >= T.kira0 + 0.1) play(q, 'kira', () => A.kirarin());
    if (t >= T.hang0) play(q, 'bgmUp', () => A.bgmRestore(1.6));
    if (t >= T.hang0) play(q, 'whoosh2', () => A.swish(0.025));
    // ぱちぱち
    if (t > T.shr0 && t < T.shr0 + (T.shr1 - T.shr0) * 0.75) {
      q.crackT -= dt;
      if (q.crackT <= 0) { A.crackle(); q.crackT = G.rr(0.05, 0.3); }
    }
    // カメラ
    const Z = ovenZoom();
    const oc = { x: L.opening.x + L.opening.w / 2, y: L.opening.y + L.opening.h / 2 };
    let k = 0;
    if (t < T.out0) k = G.easeInOutCubic(G.inv(T.fly0, T.fly1, t));
    else k = 1 - G.easeInOutCubic(G.inv(T.out0, T.out1, t));
    // ちぢむにつれて、すこし寄る
    const push = 1 + 0.32 * G.smooth(G.inv(T.shr0 + 0.5, T.shr1 - 0.6, t)) * (1 - G.smooth(G.inv(T.open1, T.out0 + 0.6, t)));
    const Zp = Z * push;
    st.cam.z = Math.exp(G.lerp(0, Math.log(Zp), k));
    // ズームの中心は画面中央から庫内の中心へ
    const zk = (st.cam.z - 1) / (Zp - 1 || 1);
    const pc0 = glRectFor(q.sw, q.sh, 0.0001);
    const fx = G.lerp(oc.x, pc0.cx, push - 1 > 0 ? (push - 1) / 0.32 : 0);
    const fy = G.lerp(oc.y, pc0.cy, push - 1 > 0 ? (push - 1) / 0.32 : 0);
    st.cam.fx = G.lerp(L.W / 2, fx, zk);
    st.cam.fy = G.lerp(L.H / 2, fy, zk);
    // WebGL
    if (R.ok && t >= T.close0 - 0.2 && t < T.out1) {
      const sp = G.inv(T.shr0, T.shr1, t);
      const show = t < T.out0 + 0.05 ? G.smooth(G.inv(T.fly1 - 0.12, T.fly1 + 0.05, t)) : 0;
      R.render({ t: sp, heat: ov.heat, phi: q.phi, seed: q.seed, sw: q.sw, sh: q.sh, show, time: t, final: q.final });
    }
    if (t >= T.out1 && !q.glDone && R.ok) {
      q.glDone = true;
      R.render({ show: 0, heat: 0 });
    }
    // 吊るす場所
    if (t >= T.kira0 && !q.slot) q.slot = M.reserve(q.gem);
    if (t >= T.hang1 && !q.attached) {
      q.attached = true;
      M.attach(q.gem, q.slot, { x: G.rr(-2, 2), y: 0 });
      q.gem.tww = G.rr(-1.5, 1.5);
      q.gem.spr.big = null;
      A.tinkle(q.gem.id * 3, 0.06);
      // となりの宝石もちょっとゆれる
      M.gems.forEach((gm) => {
        if (gm !== q.gem && Math.abs(gm.cx - q.gem.cx) < L.W * 0.12) gm.cpx -= G.rr(-2, 2);
      });
      st.gemsMade++;
      save();
    }
    // 新しい板
    if (t >= T.sheet0 && !q.newSheet) {
      q.newSheet = true;
      I.clear();
      I.view.hidden = false;
    }
    if (q.newSheet) {
      const k2 = G.easeOutCubic(G.inv(T.sheet0, T.end, t));
      I.view.x = -(1 - k2) * L.W * 0.6;
      I.view.y = 0;
      I.view.alpha = G.smooth(k2 * 1.5);
    } else if (t > T.cut1) {
      I.view.hidden = true;
    }
    if (t >= T.end) {
      st.mode = 'draw';
      st.seq = null;
      I.view.x = 0; I.view.alpha = 1; I.view.hidden = false;
      st.cam.z = 1; st.cam.fx = L.W / 2; st.cam.fy = L.H / 2;
      st.sheetSince = now;
      st.inkSince = -1;
      st.lastStrokeEnd = -1;
      st.nextHint = 6;
    }
  }

  function drawSeqTable(gx) {
    // 机の上での演出（切りぬき・パンチ・板が飛ぶ）
    const q = st.seq;
    if (!q) return;
    const t = q.t;
    const s = L.sheet;
    const pc = q.pc, ol = pc.outline, b = ol.bbox;
    const pieceX = s.x + b.x * s.w, pieceY = s.y + b.y * s.w, pw = b.w * s.w, ph = b.h * s.w;
    // 残りの板が手前に落ちていく
    if (t < T.drop1 + 0.2) {
      const k = G.easeInCubic(G.inv(T.cut1 - 0.15, T.drop1, t));
      const pad = I.basePad;
      gx.save();
      gx.globalAlpha = 1 - G.smooth(G.inv(T.cut1, T.drop1, t));
      gx.drawImage(pc.scrap, s.x - pad - k * 30, s.y - pad + k * L.H * 0.5, s.w + pad * 2, s.h + pad * 2);
      gx.restore();
    }
    // はさみの光（輪郭をなぞる）
    if (t < T.cut1 + 0.2) {
      const pts = I.outlineScreen(ol);
      const k = G.inv(0.05, T.cut1, t);
      const n = Math.max(1, Math.floor(pts.length * k));
      gx.save();
      gx.lineCap = 'round';
      gx.lineJoin = 'round';
      gx.strokeStyle = 'rgba(255,255,255,0.95)';
      gx.lineWidth = 2;
      gx.shadowColor = 'rgba(255,255,255,0.9)';
      gx.shadowBlur = 8;
      gx.beginPath();
      for (let i = 0; i < n; i++) (i ? gx.lineTo : gx.moveTo).call(gx, pts[i][0], pts[i][1]);
      gx.stroke();
      gx.restore();
      if (k < 1) {
        const p = pts[Math.min(pts.length - 1, n - 1)];
        S.drawGlint(gx, p[0], p[1], 34, 0.9, t * 4);
      }
    }
    // 切りぬいた一枚
    if (t < T.fly1 + 0.15) {
      let x = pieceX, y = pieceY, w = pw, h = ph, alpha = 1, lift = 0;
      if (t >= T.fly0) {
        const k = G.easeInOutCubic(G.inv(T.fly0, T.fly1, t));
        const r0 = glRectFor(q.sw, q.sh, 1);
        x = G.lerp(pieceX + pw / 2, r0.cx, k);
        y = G.lerp(pieceY + ph / 2, r0.cy, k) - Math.sin(k * Math.PI) * L.H * 0.12;
        w = G.lerp(pw, r0.w, k);
        h = G.lerp(ph, r0.h, k);
        lift = Math.sin(k * Math.PI);
        alpha = 1 - G.smooth(G.inv(T.fly1 - 0.05, T.fly1 + 0.12, t));
        x -= w / 2; y -= h / 2;
      }
      gx.save();
      gx.globalAlpha = alpha;
      if (lift > 0.01) {
        gx.fillStyle = 'rgba(60,40,20,' + 0.12 * lift + ')';
        gx.beginPath();
        gx.ellipse(x + w / 2 + lift * 14, y + h / 2 + lift * 40, w * 0.45, h * 0.4, 0, 0, Math.PI * 2);
        gx.fill();
      }
      gx.drawImage(pc.piece, x, y, w, h);
      // 穴あけ
      if (t >= T.punch) {
        const hx = x + ((ol.hole.x - b.x) / b.w) * w, hy = y + ((ol.hole.y - b.y) / b.h) * h;
        const hr = (ol.hole.r / b.w) * w;
        gx.fillStyle = 'rgba(60,40,20,0.25)';
        gx.beginPath();
        gx.arc(hx, hy, hr, 0, Math.PI * 2);
        gx.fill();
        gx.strokeStyle = 'rgba(255,255,255,0.9)';
        gx.lineWidth = 1;
        gx.stroke();
      }
      gx.restore();
    }
    // 抜けた丸いかけら
    if (t >= T.punch && !q.chip) {
      const hx = s.x + ol.hole.x * s.w, hy = s.y + ol.hole.y * s.w;
      q.chip = { x: hx, y: hy, r: ol.hole.r * s.w, vx: G.rr(-60, 60), vy: -G.rr(60, 120), t: 0, rest: false };
      st.chips.push(q.chip);
      if (st.chips.length > 40) st.chips.shift();
    }
  }

  function drawChips(gx, dt) {
    for (const c of st.chips) {
      if (!c.rest) {
        c.t += dt;
        c.vy += 900 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        if (c.t > 0.25 && c.vy > 0) {
          c.rest = true;
          c.vy = 0;
        }
      }
      gx.save();
      gx.fillStyle = 'rgba(60,40,20,0.08)';
      gx.beginPath();
      gx.ellipse(c.x + 1, c.y + 1.5, c.r, c.r * 0.7, 0, 0, Math.PI * 2);
      gx.fill();
      gx.fillStyle = 'rgba(250,252,255,0.25)';
      gx.strokeStyle = 'rgba(255,255,255,0.95)';
      gx.lineWidth = 0.8;
      gx.beginPath();
      gx.ellipse(c.x, c.y, c.r, c.r * 0.72, 0, 0, Math.PI * 2);
      gx.fill();
      gx.stroke();
      gx.restore();
    }
  }

  function drawSeqGem(gx) {
    // オーブンから出た宝石 → きらりん → 窓へ
    const q = st.seq;
    if (!q || q.t < T.out0 || q.attached) return;
    const t = q.t, gem = q.gem;
    const sp = gem.spr;
    if (!sp) return;
    const kbBig = sp.k;
    const holeOff = { x: sp.hole.x * kbBig, y: sp.hole.y * kbBig };
    const cenBig = { x: sp.W * kbBig / 2, y: sp.H * kbBig / 2 };
    let x, y, scale = 1, squash = 1, rot = 0, tw = 0;
    const pres = { x: L.present.x, y: L.present.y };
    if (t < T.kira0) {
      const k = G.easeInOutCubic(G.inv(T.out0, T.out1, t));
      const r1 = glRectFor(q.sw, q.sh, R.lastScale || q.final);
      const s0 = r1.w / (sp.W * kbBig);
      scale = G.lerp(s0, 1, k);
      squash = G.lerp(r1.h / Math.max(1, r1.w) * (sp.W / sp.H), 1, G.smooth(k * 1.6));
      x = G.lerp(r1.cx, pres.x, k);
      y = G.lerp(r1.cy, pres.y, k) - Math.sin(k * Math.PI) * L.H * 0.1;
      rot = Math.sin(k * Math.PI) * 0.25;
    } else if (t < T.hang0) {
      const k = G.inv(T.kira0, T.kira1, t);
      x = pres.x;
      y = pres.y - Math.sin(k * Math.PI) * 6;
      tw = Math.sin(k * Math.PI * 2) * 0.35;
    } else {
      const k = G.easeInOutCubic(G.inv(T.hang0, T.hang1, t));
      const target = M.slotPos(q.slot);
      const ts = gem.wsize / gem.psize * q.slot.s.scale;
      scale = G.lerp(1, ts, k);
      // 穴の位置で考える
      const hx0 = pres.x + (holeOff.x - cenBig.x), hy0 = pres.y + (holeOff.y - cenBig.y);
      const cx1 = target.x - (holeOff.x - cenBig.x) * ts, cy1 = target.y - (holeOff.y - cenBig.y) * ts;
      void hx0;
      const mx = (pres.x + cx1) / 2 + L.W * 0.05, my = Math.min(pres.y, cy1) - L.H * 0.12;
      x = (1 - k) * (1 - k) * pres.x + 2 * (1 - k) * k * mx + k * k * cx1;
      y = (1 - k) * (1 - k) * pres.y + 2 * (1 - k) * k * my + k * k * cy1;
      rot = Math.sin(k * Math.PI) * 0.2;
      tw = Math.sin(k * Math.PI * 3) * 0.5 * (1 - k);
      // 糸
      if (k > 0.6) {
        const hxNow = x + (holeOff.x - cenBig.x) * scale, hyNow = y + (holeOff.y - cenBig.y) * scale;
        gx.save();
        gx.globalAlpha = G.smooth((k - 0.6) / 0.3);
        gx.strokeStyle = 'rgba(255,255,255,0.85)';
        gx.lineWidth = 1;
        gx.beginPath();
        const s = q.slot.s;
        const top = q.slot.level === 0 || q.slot.replace ? { x: s.x, y: s.ay } : s.nodes[q.slot.level - 1];
        gx.moveTo(top.x, top.y);
        gx.lineTo(hxNow, hyNow);
        gx.stroke();
        gx.restore();
      }
    }
    // 影（机の上にいるとき）
    if (t < T.hang0 + 0.4) {
      const a = t < T.hang0 ? G.smooth(G.inv(T.out0 + 0.6, T.out1, t)) : 1 - G.smooth(G.inv(T.hang0, T.hang0 + 0.4, t));
      gx.save();
      gx.fillStyle = 'rgba(60,40,20,' + 0.16 * a + ')';
      gx.beginPath();
      gx.ellipse(pres.x + 10, pres.y + gem.psize * 0.42, gem.psize * 0.42, gem.psize * 0.08, 0, 0, Math.PI * 2);
      gx.fill();
      gx.restore();
    }
    gx.save();
    gx.translate(x, y);
    gx.rotate(rot);
    gx.scale(Math.cos(tw) * scale, squash * scale);
    gx.drawImage(sp.big, -cenBig.x, -cenBig.y, sp.W * kbBig, sp.H * kbBig);
    gx.restore();
    // きらりん
    if (t >= T.kira0 && t < T.hang0 + 0.3) {
      const k = G.inv(T.kira0, T.kira1, t);
      // 光の帯がなでる
      if (k < 0.75) {
        const band = G.inv(0.02, 0.6, k);
        gx.save();
        gx.translate(x, y);
        gx.globalCompositeOperation = 'lighter';
        const w = sp.W * kbBig, h = sp.H * kbBig;
        const tmp = q.bandC || (q.bandC = G.canvas(sp.W, sp.H));
        const tg = tmp.getContext('2d');
        tg.setTransform(1, 0, 0, 1, 0, 0);
        tg.globalCompositeOperation = 'source-over';
        tg.clearRect(0, 0, sp.W, sp.H);
        const bx = G.lerp(-sp.W * 0.4, sp.W * 1.4, band);
        const lg = tg.createLinearGradient(bx - sp.W * 0.25, 0, bx + sp.W * 0.25, sp.H * 0.3);
        lg.addColorStop(0, 'rgba(255,255,255,0)');
        lg.addColorStop(0.5, 'rgba(255,255,255,0.75)');
        lg.addColorStop(1, 'rgba(255,255,255,0)');
        tg.fillStyle = lg;
        tg.fillRect(0, 0, sp.W, sp.H);
        tg.globalCompositeOperation = 'destination-in';
        tg.drawImage(sp.big, 0, 0);
        gx.drawImage(tmp, -w / 2, -h / 2, w, h);
        gx.restore();
      }
      const stars = [[0.25, -0.38, 0.12], [-0.4, 0.05, 0.3], [0.38, 0.3, 0.45], [-0.12, 0.42, 0.58]];
      stars.forEach((s, i) => {
        const kk = G.inv(s[2], s[2] + 0.35, k);
        if (kk <= 0 || kk >= 1) return;
        S.drawGlint(gx, x + s[0] * gem.psize, y + s[1] * gem.psize, gem.psize * (0.5 + 0.25 * (i % 2)) * (0.5 + G.bump(kk)), G.bump(kk), kk);
      });
    }
  }

  // ------------------------------------------------------------ 入力
  const ptrs = new Map();
  function toWorld(e) {
    const r = cv.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const z = st.cam.z;
    return { x: (sx - L.W / 2) / z + st.cam.fx, y: (sy - L.H / 2) / z + st.cam.fy };
  }
  function inWindow(p) {
    return p.x > L.win.x0 - L.W * 0.03 && p.x < L.win.x1 + L.W * 0.03 && p.y < L.win.y1 + L.H * 0.02;
  }
  function inOven(p) {
    const o = L.oven;
    return p.x > o.x && p.x < o.x + o.w && p.y > o.y - 10 && p.y < o.y + o.h + 10;
  }
  function nearSheet(p) {
    const s = L.sheet, m = L.W * 0.05;
    return p.x > s.x - m && p.x < s.x + s.w + m && p.y > s.y - m && p.y < s.y + s.h + m && p.y > L.tableY;
  }

  function onDown(e) {
    e.preventDefault();
    A.unlock();
    const p = toWorld(e);
    st.lastHuman = now;
    st.autoSinceHuman = 0;
    const info = { mode: 'none', x: p.x, y: p.y, sx: p.x, sy: p.y, t: now, moved: 0 };
    ptrs.set(e.pointerId, info);
    if (inWindow(p) && (st.mode === 'draw' || st.cam.z < 1.05)) {
      info.mode = 'swish';
      return;
    }
    if (st.mode !== 'draw') return;
    const mk = S.markerAt(p.x, p.y);
    if (mk >= 0 && p.x < L.sheet.x - L.W * 0.01) {
      if (st.color !== mk || !st.colorChosen) {
        st.color = mk;
        st.colorChosen = true;
        st.selAnim = 0;
        A.pop();
      }
      return;
    }
    if (inOven(p)) {
      if (I.hasInk()) startBake();
      else {
        st.oven.wiggle = 1;
        A.clack();
      }
      return;
    }
    if (nearSheet(p)) {
      if (st.auto) cancelAuto();
      st.hint = null;
      const u = I.toUnits(p.x, p.y);
      if (!st.colorChosen) {
        // まだ色を選んでいない時は、線ごとに色がかわる
        st.color = (st.strokeColorSeq = ((st.strokeColorSeq == null ? -1 : st.strokeColorSeq) + 1) % G.PALETTE.length);
      }
      I.begin(e.pointerId, u.x, u.y, st.color);
      info.mode = 'draw';
      if (st.inkSince < 0) st.inkSince = now;
    }
  }
  function onMove(e) {
    const info = ptrs.get(e.pointerId);
    if (!info) return;
    e.preventDefault();
    const p = toWorld(e);
    const dx = p.x - info.x, dy = p.y - info.y;
    info.moved += Math.hypot(dx, dy);
    st.lastHuman = now;
    if (info.mode === 'draw') {
      const u = I.toUnits(p.x, p.y);
      const d = I.move(e.pointerId, u.x, u.y);
      const dtp = Math.max(1 / 120, now - info.t);
      A.drawSound(d / dtp);
    } else if (info.mode === 'swish') {
      M.swish(info.x, info.y, p.x, p.y, now - info.t);
    }
    info.x = p.x;
    info.y = p.y;
    info.t = now;
  }
  function onUp(e) {
    const info = ptrs.get(e.pointerId);
    A.unlock();
    if (!info) return;
    ptrs.delete(e.pointerId);
    if (info.mode === 'draw') {
      I.end(e.pointerId);
      st.lastStrokeEnd = now;
      A.drawSound(0);
    } else if (info.mode === 'swish' && info.moved < 12) {
      M.tap(info.x, info.y);
    }
    st.lastHuman = now;
  }
  cv.addEventListener('pointerdown', onDown, { passive: false });
  window.addEventListener('pointermove', onMove, { passive: false });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  ['gesturestart', 'gesturechange', 'touchmove'].forEach((ev) =>
    document.addEventListener(ev, (e) => e.preventDefault(), { passive: false }));
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  // ------------------------------------------------------------ 描画のループ
  function updateDraw(dt) {
    I.update(dt);
    updateAuto(dt);
    const drawing = Array.from(ptrs.values()).some((p) => p.mode === 'draw');
    const ov = st.oven;
    ov.antic = 0;
    if (I.hasInk() && !drawing && !(st.auto && !st.auto.done && st.auto.si < st.auto.strokes.length)) {
      const since = now - Math.max(st.lastStrokeEnd, st.lastHuman);
      let th = 3.6;
      if (st.inkSince >= 0 && now - st.inkSince > 35) th = 1.8;
      if (st.lastStrokeEnd < 0 || st.autoMade) th = Math.min(th, 1.6);
      ov.antic = G.smooth(G.inv(th - 1.4, th, since));
      if (since > th) startBake();
    }
    // 何もしないときのヒントと自動のらくがき
    if (!I.hasInk() && !drawing && !st.auto && st.mode === 'draw') {
      const idle = now - Math.max(st.lastHuman, st.sheetSince);
      const sinceStart = now;
      const autoDelay = st.gemsMade === 0 ? 13 : (st.autoSinceHuman > 0 ? 36 : 20);
      if (idle > st.nextHint && !st.hint && idle < autoDelay - 2.5) {
        st.hint = { t: 0 };
        st.nextHint = idle + 8;
      }
      // 開始から一定時間たってもまだ宝石がないときは、必ず見せる
      const force = st.gemsMade === 0 && sinceStart > 30 && idle > 2.5;
      if (idle > autoDelay || force) {
        startAuto();
        st.autoSinceHuman++;
        st.autoMade = true;
      }
    }
    if (I.hasInk() && st.lastStrokeEnd > 0 && !st.auto) st.autoMade = false;
    if (st.hint) {
      st.hint.t += dt;
      if (st.hint.t > 2.6) st.hint = null;
    }
    ov.lamp = ov.antic;
    ov.heat = ov.antic * 0.35;
    if (ov.wiggle > 0) {
      ov.wiggle = Math.max(0, ov.wiggle - dt * 1.4);
      ov.door = Math.sin((1 - ov.wiggle) * Math.PI) * 0.18;
    } else ov.door = 0;
  }

  function drawHint(gx) {
    const h = st.hint;
    if (h) {
      const s = L.sheet;
      const k = G.inv(0.2, 2.2, h.t);
      const a = G.smooth(G.inv(0, 0.3, h.t)) * (1 - G.smooth(G.inv(2.1, 2.6, h.t)));
      const path = (u) => ({
        x: s.x + s.w * (0.38 + 0.26 * u),
        y: s.y + s.h * (0.5 + 0.12 * Math.sin(u * Math.PI * 2.2)),
      });
      gx.save();
      gx.globalAlpha = a * 0.55;
      gx.strokeStyle = 'rgba(255,255,255,0.9)';
      gx.lineWidth = 7;
      gx.lineCap = 'round';
      gx.setLineDash([2, 12]);
      gx.beginPath();
      for (let i = 0; i <= 30; i++) {
        const u = (i / 30) * k;
        const p = path(u);
        (i ? gx.lineTo : gx.moveTo).call(gx, p.x, p.y);
      }
      gx.stroke();
      gx.restore();
      drawFinger(gx, path(k), a, 1);
    }
    const au = st.auto;
    if (au && au.down) {
      const s = L.sheet;
      drawFinger(gx, { x: s.x + au.x * s.w, y: s.y + au.y * s.w }, au.fade, 1);
    }
  }
  function drawFinger(gx, p, a, press) {
    // 半透明の指先
    if (a <= 0.01) return;
    const r = L.W * 0.022;
    gx.save();
    gx.globalAlpha = a * 0.7;
    gx.fillStyle = 'rgba(70,50,30,0.18)';
    gx.beginPath();
    gx.ellipse(p.x + r * 0.35, p.y + r * 0.45, r * 0.95, r * 0.8, 0, 0, Math.PI * 2);
    gx.fill();
    const rg = gx.createRadialGradient(p.x - r * 0.3, p.y - r * 0.35, r * 0.1, p.x, p.y, r);
    rg.addColorStop(0, 'rgba(255,240,230,0.95)');
    rg.addColorStop(0.7, 'rgba(250,215,200,0.85)');
    rg.addColorStop(1, 'rgba(235,190,175,0.6)');
    gx.fillStyle = rg;
    gx.beginPath();
    gx.ellipse(p.x, p.y, r * 0.85, r * press, -0.3, 0, Math.PI * 2);
    gx.fill();
    gx.strokeStyle = 'rgba(255,255,255,0.8)';
    gx.lineWidth = 1.5;
    gx.stroke();
    gx.restore();
  }

  let last = performance.now();
  let perfAcc = 0, perfN = 0, perfChecked = false;
  function frame(ts) {
    requestAnimationFrame(frame);
    let dt = (ts - last) / 1000;
    last = ts;
    if (dt > 0.1) dt = 0.1;
    if (dt <= 0) dt = 0.001;
    now += dt;
    // 重いときは解像度を少し下げる
    if (!perfChecked && now > 3) {
      perfAcc += dt;
      perfN++;
      if (perfN === 120) {
        perfChecked = true;
        if (perfAcc / perfN > 0.026 && dpr > 1.4) {
          dpr = 1.5;
          resize();
        }
      }
    }
    restoreStep();
    if (st.selAnim < 1) st.selAnim = Math.min(1, st.selAnim + dt * 4);
    const calm = st.mode !== 'draw';
    S.update(dt, calm);
    M.update(dt, S.amb.wind, now, calm);
    if (st.mode === 'draw') updateDraw(dt);
    else updateSeq(dt);
    render(dt);
  }

  function render(dt) {
    const z = st.cam.z;
    g.setTransform(dpr * z, 0, 0, dpr * z, dpr * (L.W / 2 - st.cam.fx * z), dpr * (L.H / 2 - st.cam.fy * z));
    g.imageSmoothingEnabled = true;
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    // 窓の外 → 壁 → カーテン → つるした宝石
    S.drawOutside(g);
    S.drawWall(g);
    S.drawCurtains(g);
    M.drawStrands(g, true);
    M.drawStrands(g, false);
    M.drawJar(g);
    // 机
    S.drawTable(g);
    S.drawSun(g);
    M.drawLight(g, S.amb.sun);
    drawChips(g, dt);
    S.drawMarkers(g, st.colorChosen ? st.color : -1, st.selAnim);
    // 板（焼いている間はかくす）
    I.draw(g);
    // オーブン
    const ov = st.oven;
    S.drawOven(g, { door: ov.door, heat: ov.heat, lamp: ov.lamp, gl: R.ok ? R.canvas : null, interior: R.ok ? null : drawFallbackInterior });
    drawSeqTable(g);
    drawSeqGem(g);
    M.drawGlints(g);
    drawHint(g);
  }

  // WebGL が使えないときの簡単な代わり
  function drawFallbackInterior(gx) {
    const q = st.seq;
    const op = L.opening;
    gx.fillStyle = 'rgba(170,172,176,1)';
    gx.fillRect(op.x + op.w * 0.05, op.y + op.h * 0.45, op.w * 0.9, op.h * 0.5);
    if (!q || q.t < T.fly1 || q.t > T.out0) return;
    const sp = G.inv(T.shr0, T.shr1, q.t);
    const sc = G.lerp(1, q.final, G.smooth(G.inv(0.06, 0.82, sp)));
    const wob = G.bump(G.inv(0.08, 0.8, sp));
    const img = q.pc.piece;
    const w = op.w * 0.7 * sc, h = (w * img.height) / img.width * 0.6;
    const cx = op.x + op.w / 2, cy = op.y + op.h * 0.68;
    const n = 16;
    for (let i = 0; i < n; i++) {
      const sy = (i / n) * img.height, sh = img.height / n;
      const off = Math.sin(i * 0.9 + q.t * 6) * wob * h * 0.12;
      const ws = 1 - wob * 0.25 * Math.abs(Math.sin(i * 0.5 + q.t * 3));
      gx.drawImage(img, 0, sy, img.width, sh, cx - (w * ws) / 2, cy - h / 2 + (i / n) * h + off, w * ws, h / n + 1);
    }
  }

  // ------------------------------------------------------------ はじめる
  R.init();
  window.addEventListener('resize', () => {
    dpr = Math.min(perfChecked && dpr < 2 ? dpr : 2, window.devicePixelRatio || 1);
    resize();
  });
  resize();
  load();
  // 試験用: ?demo=12 で宝石を最初から吊るす
  if (params.has('demo')) {
    const n = Math.min(60, parseInt(params.get('demo'), 10) || 8);
    const rnd = G.rng(77);
    for (let i = 0; i < n; i++) {
      const strokes = makeDoodle(rnd).map((s) => ({ c: s.c, w: I.unitW, pts: s.pts, blobs: s.blobs }));
      st.pending.push({ id: 1000 + i, strokes, A: I.A() });
    }
  }
  G.debug = { st, startBake, startAuto, T, ovenZoom };
  requestAnimationFrame(frame);
})();
