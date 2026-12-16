'use strict';
(function (Q) {
  const A = Q.audio = { ctx: null, ready: false, last: {} };
  const PENTA = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];

  A.unlock = function () {
    try {
      if (!A.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const c = A.ctx = new AC();
        const comp = c.createDynamicsCompressor();
        comp.threshold.value = -16; comp.ratio.value = 5;
        A.comp = comp;
        A.master = c.createGain(); A.master.gain.value = 0.6;
        A.master.connect(comp); comp.connect(c.destination);
        const len = Math.floor(c.sampleRate * 2);
        const b = c.createBuffer(1, len, c.sampleRate);
        const d = b.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        A.noiseBuf = b;
        const s = c.createBufferSource();
        s.buffer = c.createBuffer(1, 1, c.sampleRate);
        s.connect(c.destination); s.start(0);
        startAmbient();
        mInit();
        A.ready = true;
      }
      if (A.ctx.state === 'suspended') A.ctx.resume();
    } catch (e) { /* audio is optional */ }
  };

  function ok(name, gap) {
    if (!A.ready || !A.ctx || A.ctx.state !== 'running') return false;
    const now = performance.now();
    if (name && A.last[name] && now - A.last[name] < gap * 1000) return false;
    if (name) A.last[name] = now;
    return true;
  }

  function tone(type, f0, f1, dur, vol, delay, attack) {
    const c = A.ctx, t0 = c.currentTime + (delay || 0);
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const g = c.createGain();
    const at = attack || 0.006;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + at);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
    o.connect(g); g.connect(A.master);
    o.start(t0); o.stop(t0 + at + dur + 0.05);
  }

  function noise(dur, vol, type, f0, f1, q, delay, attack) {
    const c = A.ctx, t0 = c.currentTime + (delay || 0);
    const s = c.createBufferSource(); s.buffer = A.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t0);
    f.frequency.exponentialRampToValueAtTime(f1, t0 + dur * 0.5);
    f.frequency.exponentialRampToValueAtTime(Math.max(80, f0 * 0.7), t0 + dur);
    const g = c.createGain();
    const at = attack || 0.05;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + at);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(A.master);
    s.start(t0, Math.random() * 1.5); s.stop(t0 + dur + 0.1);
  }

  function startAmbient() {
    const c = A.ctx;
    const s = c.createBufferSource(); s.buffer = A.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380; f.Q.value = 0.4;
    const g = c.createGain(); g.gain.value = 0.035;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.11;
    const lg = c.createGain(); lg.gain.value = 0.022;
    lfo.connect(lg); lg.connect(g.gain);
    s.connect(f); f.connect(g); g.connect(A.master);
    s.start(); lfo.start();
  }

  A.surge = function (big) {
    if (!ok('surge', 0.6)) return;
    mSurgeDuck(big);
    if (big) {
      noise(3.6, 0.55, 'bandpass', 220, 1300, 0.6, 0, 0.9);
      noise(3.0, 0.25, 'lowpass', 120, 300, 0.5, 0.2, 0.6);
    } else {
      noise(2.0, 0.2, 'bandpass', 300, 1100, 0.7, 0, 0.35);
    }
  };
  A.plop = function () {
    if (!ok('plop', 0.08)) return;
    tone('sine', 560, 150, 0.16, 0.32);
    tone('sine', Q.rand(900, 1200), Q.rand(1500, 1900), 0.06, 0.08, 0.09);
    noise(0.25, 0.08, 'highpass', 2000, 3000, 0.5, 0.0, 0.01);
  };
  A.bubble = function () {
    if (!ok('bubble', 0.07)) return;
    tone('sine', Q.rand(650, 950), Q.rand(1300, 1800), 0.06, 0.07);
  };
  A.tok = function () {
    if (!ok('tok', 0.09)) return;
    tone('triangle', Q.rand(1250, 1450), 850, 0.05, 0.14);
  };
  A.sparkle = function (n) {
    if (!ok('sparkle', 0.25)) return;
    n = n || 4;
    const base = Q.randi(0, 3);
    for (let i = 0; i < n; i++) tone('sine', PENTA[(base + i) % PENTA.length] * (i >= 4 ? 2 : 1), 0, 0.22, 0.09, i * 0.075, 0.004);
  };
  A.hop = function () {
    if (!ok('hop', 0.15)) return;
    tone('sine', 300, 780, 0.18, 0.22);
    tone('triangle', 600, 1200, 0.12, 0.06, 0.03);
  };
  A.squeak = function () {
    if (!ok('squeak', 0.15)) return;
    tone('sine', 880, 1500, 0.1, 0.14);
    tone('sine', 1500, 1100, 0.08, 0.08, 0.1);
  };
  A.pon = function () {
    if (!ok('pon', 0.2)) return;
    const i = Q.randi(0, 4);
    tone('sine', PENTA[i], 0, 0.3, 0.14);
    tone('sine', PENTA[i + 2], 0, 0.35, 0.12, 0.11);
  };
  A.pop = function () {
    if (!ok('pop', 0.08)) return;
    tone('sine', 380, 900, 0.08, 0.16);
    noise(0.12, 0.05, 'highpass', 1500, 2500, 0.6, 0, 0.005);
  };
  A.splash = function () {
    if (!ok('splash', 0.2)) return;
    noise(0.35, 0.14, 'bandpass', 1200, 2600, 0.8, 0, 0.01);
  };
  A.chime = function () {
    if (!ok('chime', 1.5)) return;
    for (let i = 0; i < 6; i++) tone('sine', PENTA[i] * 1, 0, 0.5, 0.07, i * 0.12, 0.01);
  };

  // =====================================================================
  //  Lyria 4 追加音源（DESIGN_q06）: A.master と並列に A.comp へ合流
  //  bgm/scene (各 0.065 × 昼夜係数) -> musicDuckGain -> comp
  //  sfx1 (0.105) / sfx2 (0.085) -> stingerBus -> comp
  // =====================================================================
  let mBgmGain = null, mSceneGain = null, mDuck = null, mStinger = null;
  let mSfx1Gain = null, mSfx2Gain = null, mSfx2Fade = null;
  const mBuf = {};
  let mBgmSrc = null, mSceneSrc = null, mSfx1Src = null, mSfx2Src = null;
  let mNight = 0, mSfx1Until = 0, mSfx2Last = -99, mDuckTimer = 0;
  A.musicNodes = null;

  function mInit() {
    if (mDuck || !A.ctx) return;
    const c = A.ctx;
    mDuck = c.createGain(); mDuck.gain.value = 1; mDuck.connect(A.comp);
    mBgmGain = c.createGain(); mBgmGain.gain.value = 0.065; mBgmGain.connect(mDuck);
    mSceneGain = c.createGain(); mSceneGain.gain.value = 0; mSceneGain.connect(mDuck);
    mStinger = c.createGain(); mStinger.gain.value = 1; mStinger.connect(A.comp);
    mSfx1Gain = c.createGain(); mSfx1Gain.gain.value = 0.105; mSfx1Gain.connect(mStinger);
    mSfx2Gain = c.createGain(); mSfx2Gain.gain.value = 0.085;
    mSfx2Fade = c.createGain(); mSfx2Fade.gain.value = 1;
    mSfx2Gain.connect(mSfx2Fade); mSfx2Fade.connect(mStinger);
    A.musicNodes = { bgmGain: mBgmGain, sceneGain: mSceneGain, duck: mDuck, sfx1Gain: mSfx1Gain, sfx2Gain: mSfx2Gain, buffers: mBuf };
    [['bgm', 'audio/q06_bgm.mp3'], ['scene', 'audio/q06_scene.mp3'], ['sfx1', 'audio/q06_sfx1.mp3'], ['sfx2', 'audio/q06_sfx2.mp3']].forEach(([k, url]) => {
      fetch(url).then(r => r.arrayBuffer()).then(ab => c.decodeAudioData(ab)).then(b => {
        mBuf[k] = b;
        if (k === 'bgm') mStartBgm();
      }).catch(() => { });
    });
  }
  function mStartBgm() {
    if (!A.ctx || mBgmSrc || !mBuf.bgm) return;
    const src = A.ctx.createBufferSource(); src.buffer = mBuf.bgm; src.loop = true;
    src.loopStart = 0; src.loopEnd = mBuf.bgm.duration;
    src.connect(mBgmGain); src.start();
    mBgmSrc = src;
  }
  function mDuckTo(factor, attackTau, holdSec, relTau) {
    if (!mDuck || !A.ctx) return;
    const t = A.ctx.currentTime;
    mDuck.gain.cancelScheduledValues(t);
    mDuck.gain.setTargetAtTime(factor, t, attackTau);
    if (mDuckTimer) clearTimeout(mDuckTimer);
    mDuckTimer = setTimeout(() => { if (mDuck && A.ctx) mDuck.gain.setTargetAtTime(1, A.ctx.currentTime, relTau); }, (attackTau * 3 + holdSec) * 1000);
  }
  function mSurgeDuck(big) {
    if (!mDuck) return;
    if (big) mDuckTo(0.12, 0.35, 5.2, 0.60);
    else mDuckTo(0.62, 0.30, 0.80, 0.37);
  }
  A.setNight = function (night) {
    if (!mDuck || !A.ctx) return;
    mNight = night;
    const t = A.ctx.currentTime;
    mBgmGain.gain.setTargetAtTime(0.065 * (1 - night), t, 0.4);
    mSceneGain.gain.setTargetAtTime(0.065 * night, t, 0.4);
    if (night > 0 && mBuf.scene && !mSceneSrc) {
      const src = A.ctx.createBufferSource(); src.buffer = mBuf.scene; src.loop = true;
      src.loopStart = 0; src.loopEnd = mBuf.scene.duration;
      src.connect(mSceneGain); src.start();
      mSceneSrc = src;
    }
    if (night <= 0 && mSceneSrc) {
      const src = mSceneSrc; mSceneSrc = null;
      setTimeout(() => { try { src.stop(); } catch (e) { } }, 2500);
    }
  };
  function mStopSfx2() {
    if (!mSfx2Src || !A.ctx) return;
    const src = mSfx2Src; mSfx2Src = null;
    try {
      mSfx2Fade.gain.cancelScheduledValues(A.ctx.currentTime);
      mSfx2Fade.gain.setTargetAtTime(0.0001, A.ctx.currentTime, 0.07);
      src.stop(A.ctx.currentTime + 0.3);
    } catch (e) { }
    setTimeout(() => { if (mSfx2Fade) mSfx2Fade.gain.value = 1; }, 600);
  }
  A.playMoveSfx = function () {
    if (!A.ctx || !mBuf.sfx1) return;
    mStopSfx2();
    const t = A.ctx.currentTime + 0.38;
    const src = A.ctx.createBufferSource(); src.buffer = mBuf.sfx1;
    src.connect(mSfx1Gain); src.start(t);
    mSfx1Src = src; mSfx1Until = t + mBuf.sfx1.duration;
    mDuckTo(0.30, 0.08, 4.30, 0.33);
  };
  A.playWelcomeSfx = function () {
    if (!A.ctx || !mBuf.sfx2) return;
    const now = A.ctx.currentTime;
    if (now < mSfx1Until) return;
    if (now - mSfx2Last < 5.0) return;
    mSfx2Last = now;
    const src = A.ctx.createBufferSource(); src.buffer = mBuf.sfx2;
    src.connect(mSfx2Gain); src.start(now + 0.32);
    mSfx2Src = src;
    src.onended = () => { if (mSfx2Src === src) mSfx2Src = null; };
    mDuckTo(0.42, 0.08, 4.00, 0.30);
  };
})(window.Q6);
