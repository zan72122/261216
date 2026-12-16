'use strict';
(function () {
  const glc = document.getElementById('gl');
  const ovc = document.getElementById('ov');
  const ov = ovc.getContext('2d');
  const params = new URLSearchParams(location.search);
  const DEBUG = params.has('debug');

  let vw = 0, vh = 0, dpr = 1, glScale = 1;
  let beach = null, magnet = null;
  const R = new Renderer(glc);
  let T = 0;
  let paused = false;
  let prevBox = null;
  let tickAcc = 0;
  let shown = false;

  function setup() {
    vw = Math.max(320, window.innerWidth);
    vh = Math.max(240, window.innerHeight);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    glScale = dpr;
    beach = new Beach(vw, vh, 20261216);
    const k = U.clamp(Math.min(vw / 1194, vh / 834), 0.62, 1.3);
    if (magnet) {
      magnet.fx = U.clamp(magnet.fx, 40, vw - 40); magnet.fy = U.clamp(magnet.fy, 40, vh - 40);
      magnet.k = k; magnet.setScale(dpr); magnet.load = 0;
    } else {
      magnet = new Magnet(vw * 0.5, vh * 0.64, -Math.PI / 2, k, dpr);
    }
    R.resize(vw, vh, glScale);
    R.setupField(beach.W, beach.H, beach.cell);
    ovc.width = Math.round(vw * dpr); ovc.height = Math.round(vh * dpr);
    ovc.style.width = vw + 'px'; ovc.style.height = vh + 'px';
    prevBox = null;
    ov.setTransform(1, 0, 0, 1, 0, 0);
    ov.clearRect(0, 0, ovc.width, ovc.height);
  }

  // ---------- 入力（タップとドラッグだけ） ----------
  let activeId = null;
  function pDown(e) {
    e.preventDefault();
    Snd.init();
    if (activeId !== null) return;
    activeId = e.pointerId;
    try { glc.setPointerCapture(e.pointerId); } catch (_) { /* noop */ }
    magnet.down(e.clientX, e.clientY);
  }
  function pMove(e) {
    if (e.pointerId !== activeId) return;
    e.preventDefault();
    magnet.move(e.clientX, e.clientY);
  }
  function pUp(e) {
    Snd.init();
    if (e.pointerId !== activeId) return;
    activeId = null;
    magnet.up();
  }
  glc.addEventListener('pointerdown', pDown);
  glc.addEventListener('pointermove', pMove);
  glc.addEventListener('pointerup', pUp);
  glc.addEventListener('pointercancel', pUp);
  glc.addEventListener('lostpointercapture', pUp);
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('touchend', () => Snd.init(), { passive: true });
  document.addEventListener('visibilitychange', () => Snd.suspend(document.hidden));

  // ---------- 1コマ分の世界の更新 ----------
  const CAP = 1500;
  function step(dt) {
    T += dt;
    const seaY = beach.seaFrac(beach.t) * vh;
    magnet.update(dt, vw, vh, seaY);
    const k = magnet.k;
    const settling = magnet.settle > 0 && !magnet.held && !magnet.hop;
    if ((magnet.held && !magnet.hop) || settling) {
      const c = magnet.l2w(58, 0);
      const got = beach.collect(c[0], c[1], 105 * k, dt, (x, y) => magnet.spawnFly(x, y));
      magnet.load += got;
      tickAcc += got * 0.5;
      if (tickAcc > 1) { Snd.tick(Math.min(1, 0.35 + got * 0.04)); tickAcc = 0; }
      const tips = [magnet.l2w(62, 42), magnet.l2w(62, -42)];
      if (magnet.prevTips && !settling) {
        const shed = magnet.load > 40 ? 0.014 : 0;
        const sa = Math.sin(magnet.ang), ca = Math.cos(magnet.ang);
        for (let j = 0; j < 2; j++) {
          const sg = j === 0 ? 1 : -1;
          const used = beach.plow(magnet.prevTips[j][0], magnet.prevTips[j][1], tips[j][0], tips[j][1], 12 * k, 23 * k, shed, -sa * sg, ca * sg);
          magnet.load = Math.max(0, magnet.load - used * 0.5);
        }
      }
      magnet.prevTips = tips;
      if (magnet.load > CAP) {
        const a = magnet.drop(900, beach);
        if (a > 0) Snd.pour(0.5 + a / 1800);
      }
    }
    // タップだけのとき：着地してしばらく砂鉄を吸い寄せ、そのあと落とす
    if (magnet.settle > 0) {
      magnet.settle -= dt;
      if (magnet.held) magnet.settle = 0;
      else if (magnet.settle <= 0) {
        const a = magnet.drop(magnet.load, beach);
        if (a > 0) Snd.pour(0.3 + a / 1500);
      }
    }
    while (magnet.events.length) {
      const ev = magnet.events.shift();
      if (ev === 'land') {
        Snd.pat();
        const c = magnet.l2w(20, 0);
        beach.stamp(c[0], c[1], 22 * k, 34 * k, 0);
        if (!magnet.held) magnet.settle = 1.1;
      } else if (ev === 'release') {
        if (magnet.hop) continue;
        const a = magnet.drop(magnet.load, beach);
        if (a > 0) Snd.pour(0.35 + a / 1500);
        magnet.prevTips = null;
      }
    }
    beach.update(dt);
    Snd.waves(beach.landEvt, beach.swashAct, dt, beach.tideAt(beach.t));
    Snd.setDrying(beach.isDryingPhase());
    if (beach.afterBigWaveEvt) { beach.afterBigWaveEvt = false; Snd.islandChord(); }
    beach.landEvt = 0;
  }

  // ---------- 描画 ----------
  function render() {
    R.upload(beach);
    R.draw(beach, beach.t);
    const b = magnet.bounds();
    let x0 = b[0], y0 = b[1], x1 = b[2], y1 = b[3];
    if (prevBox) { x0 = Math.min(x0, prevBox[0]); y0 = Math.min(y0, prevBox[1]); x1 = Math.max(x1, prevBox[2]); y1 = Math.max(y1, prevBox[3]); }
    prevBox = b;
    ov.setTransform(1, 0, 0, 1, 0, 0);
    ov.clearRect(Math.floor(x0 * dpr) - 2, Math.floor(y0 * dpr) - 2, Math.ceil((x1 - x0) * dpr) + 4, Math.ceil((y1 - y0) * dpr) + 4);
    magnet.draw(ov, dpr, beach);
    if (!shown) {
      shown = true;
      glc.classList.add('on'); ovc.classList.add('on');
    }
  }

  // ---------- ループ ----------
  let last = performance.now();
  let ema = 16, slowT = 0;
  function frame(now) {
    // 120Hz の画面でも 60fps 相当で動かす（電池と発熱をおさえる）
    if (now - last < 12) { requestAnimationFrame(frame); return; }
    let dt = (now - last) / 1000;
    last = now;
    if (!(dt > 0)) dt = 1 / 60;
    const real = dt;
    dt = Math.min(dt, 1 / 20);
    if (!paused) step(dt);
    render();
    // 重いときは描画解像度を少し下げる
    if (!DEBUG && !paused && real < 0.25) {
      ema += (real * 1000 - ema) * 0.05;
      if (ema > 23 && glScale > 1.01) {
        slowT += real;
        if (slowT > 2.5) {
          glScale = Math.max(1, glScale - 0.25);
          R.resize(vw, vh, glScale);
          slowT = 0; ema = 16;
        }
      } else slowT = 0;
    }
    requestAnimationFrame(frame);
  }

  let rsT = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rsT);
    rsT = setTimeout(() => {
      if (Math.abs(window.innerWidth - vw) > 40 || Math.abs(window.innerHeight - vh) > 40) setup();
    }, 300);
  });

  setup();
  if (!R.ok) {
    // WebGL が使えないときは、やさしい色だけ出しておく
    document.body.style.background = '#efe7d6';
  }
  requestAnimationFrame((t) => { last = t; frame(t); });

  // 調整・撮影用の操作口
  window.D07 = {
    get beach() { return beach; }, get magnet() { return magnet; }, get renderer() { return R; },
    pause(b) { paused = !!b; },
    advance(sec, h) {
      h = h || 1 / 30;
      let n = Math.round(sec / h);
      while (n-- > 0) step(h);
      render();
    },
    down(x, y) { magnet.down(x, y); }, move(x, y) { magnet.move(x, y); }, up() { magnet.up(); },
    render
  };
})();
