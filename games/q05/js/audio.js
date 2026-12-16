'use strict';
// =====================================================================
//  Snd : Web Audio で合成する音（外部ファイルなし）
// =====================================================================
window.Snd = (function () {
  const S = { ready: false };
  let ac = null, master = null, comp = null, noiseBuf = null;
  let fizzGain = null, fizzFilter = null, swishGain = null, ambGain = null;
  let crackleBudget = 0;
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

  function makeNoise(sec) {
    const n = Math.floor(ac.sampleRate * sec);
    const b = ac.createBuffer(1, n, ac.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  function loopNoise() {
    const s = ac.createBufferSource();
    s.buffer = noiseBuf; s.loop = true;
    s.loopStart = Math.random() * 0.5;
    s.start(0, Math.random() * 1.5);
    return s;
  }

  S.init = function () {
    if (ac) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
    } catch (e) { }
    try { ac = new AC(); } catch (e) { ac = null; return; }
    comp = ac.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 4;
    comp.attack.value = 0.004; comp.release.value = 0.25;
    master = ac.createGain(); master.gain.value = 0.75;
    master.connect(comp); comp.connect(ac.destination);
    noiseBuf = makeNoise(2.0);

    // しゅわしゅわ（つづく音）
    fizzFilter = ac.createBiquadFilter(); fizzFilter.type = 'bandpass'; fizzFilter.frequency.value = 5200; fizzFilter.Q.value = 0.6;
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2200;
    fizzGain = ac.createGain(); fizzGain.gain.value = 0;
    const n1 = loopNoise(); n1.connect(fizzFilter); fizzFilter.connect(hp); hp.connect(fizzGain); fizzGain.connect(master);

    // かきまぜ
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = 0.8;
    swishGain = ac.createGain(); swishGain.gain.value = 0;
    const n2 = loopNoise(); n2.connect(lp); lp.connect(swishGain); swishGain.connect(master);
    S._swishLP = lp;

    // ちゃぷちゃぷ（ごく小さい環境音）
    const lp2 = ac.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 380;
    ambGain = ac.createGain(); ambGain.gain.value = 0.0;
    const n3 = loopNoise(); n3.connect(lp2); lp2.connect(ambGain); ambGain.connect(master);
    const lfo = ac.createOscillator(); lfo.frequency.value = 0.13;
    const lfoG = ac.createGain(); lfoG.gain.value = 0.012;
    lfo.connect(lfoG); lfoG.connect(ambGain.gain); lfo.start();
    ambGain.gain.value = 0.02;
    S.ready = true;
    mInit();
  };
  S.unlock = function () {
    if (!ac) S.init();
    if (ac && ac.state !== 'running') { try { ac.resume(); } catch (e) { } }
  };
  function ok() { return ac && ac.state === 'running'; }

  function env(g, t, a, peak, d) {
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  // ぽちゃん
  S.plop = function (size) {
    if (!ok()) return;
    size = size || 1;
    const t = ac.currentTime + 0.005;
    const o = ac.createOscillator(); o.type = 'sine';
    const f0 = 520 / Math.sqrt(size);
    o.frequency.setValueAtTime(f0 * 0.55, t);
    o.frequency.exponentialRampToValueAtTime(f0 * 1.6, t + 0.07);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.9, t + 0.18);
    const g = ac.createGain(); env(g, t, 0.006, 0.32, 0.2);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.3);
    // しぶき
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.7;
    const g2 = ac.createGain(); env(g2, t, 0.004, 0.22 * size, 0.28);
    s.connect(bp); bp.connect(g2); g2.connect(master); s.start(t, Math.random()); s.stop(t + 0.4);
  };

  // ちゃぽ（小さい）
  S.plip = function () {
    if (!ok()) return;
    const t = ac.currentTime + 0.005;
    const o = ac.createOscillator(); o.type = 'sine';
    const f = 700 + Math.random() * 300;
    o.frequency.setValueAtTime(f * 0.7, t); o.frequency.exponentialRampToValueAtTime(f * 1.5, t + 0.05);
    const g = ac.createGain(); env(g, t, 0.004, 0.16, 0.09);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.15);
  };

  // しゅわしゅわの大きさ（0..1）
  S.fizz = function (level) {
    if (!ok()) return;
    mLastFizz = level; mActivity();
    const t = ac.currentTime;
    fizzGain.gain.setTargetAtTime(Math.min(0.10, level * 0.05), t, 0.08);
    fizzFilter.frequency.setTargetAtTime(4200 + Math.random() * 2600, t, 0.05);
    // ぱちぱち
    crackleBudget += level * 0.35;
    while (crackleBudget > 1) {
      crackleBudget -= 1;
      if (Math.random() < 0.55) crackle(Math.min(1, level));
    }
  };
  function crackle(lv) {
    const t = ac.currentTime + Math.random() * 0.03;
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    s.playbackRate.value = 0.8 + Math.random() * 1.5;
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3000 + Math.random() * 4000;
    const g = ac.createGain(); env(g, t, 0.001, 0.04 + 0.05 * lv * Math.random(), 0.012 + Math.random() * 0.02);
    s.connect(hp); hp.connect(g); g.connect(master); s.start(t, Math.random() * 1.8); s.stop(t + 0.05);
  }

  // ぱかっ（芯が割れる）
  S.crack = function () {
    if (!ok()) return;
    const t = ac.currentTime + 0.005;
    for (let i = 0; i < 3; i++) {
      const tt = t + i * 0.035;
      const s = ac.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 0.6;
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900 + i * 500; bp.Q.value = 1.4;
      const g = ac.createGain(); env(g, tt, 0.002, 0.25, 0.06);
      s.connect(bp); bp.connect(g); g.connect(master); s.start(tt, Math.random()); s.stop(tt + 0.1);
    }
    const o = ac.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(330, t + 0.06); o.frequency.exponentialRampToValueAtTime(660, t + 0.16);
    const g = ac.createGain(); env(g, t + 0.06, 0.01, 0.18, 0.25);
    o.connect(g); g.connect(master); o.start(t + 0.06); o.stop(t + 0.4);
  };

  // きらきら（花や貝が出る）
  S.twinkle = function (n, base) {
    if (!ok()) return;
    n = n || 4; base = base || 72;
    const t = ac.currentTime + 0.02;
    for (let i = 0; i < n; i++) {
      const note = base + PENTA[(Math.random() * 7) | 0];
      bell(t + i * 0.09 + Math.random() * 0.03, mtof(note), 0.09);
    }
  };
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function bell(t, f, vol, dur) {
    dur = dur || 1.2;
    const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const o2 = ac.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2.76;
    const g = ac.createGain(); env(g, t, 0.004, vol, dur);
    const g2 = ac.createGain(); env(g2, t, 0.002, vol * 0.3, dur * 0.4);
    o.connect(g); o2.connect(g2); g.connect(master); g2.connect(master);
    o.start(t); o2.start(t); o.stop(t + dur + 0.1); o2.stop(t + dur + 0.1);
  }

  // ぷちん（シャボン玉）
  S.pop = function (size) {
    if (!ok()) return;
    size = Math.max(0.3, Math.min(2.5, size || 1));
    const t = ac.currentTime + 0.003;
    const o = ac.createOscillator(); o.type = 'sine';
    const f = 900 / Math.sqrt(size);
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 2.2, t + 0.04);
    const g = ac.createGain(); env(g, t, 0.002, 0.16, 0.06);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.1);
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500;
    const g2 = ac.createGain(); env(g2, t, 0.001, 0.12, 0.03);
    s.connect(hp); hp.connect(g2); g2.connect(master); s.start(t, Math.random()); s.stop(t + 0.06);
  };

  // かきまぜ（速さ 0..1）
  S.swish = function (v) {
    if (!ok()) return;
    mLastSwish = v; mActivity();
    const t = ac.currentTime;
    swishGain.gain.setTargetAtTime(Math.min(0.20, v * 0.2), t, 0.06);
    S._swishLP.frequency.setTargetAtTime(400 + v * 900, t, 0.08);
  };

  // 大きな変化（ミルクの泡ぶろ）
  S.bloom = function () {
    if (!ok()) return;
    mStopSfx2(0.18);
    const t = ac.currentTime + 0.05;
    const chord = [60, 64, 67, 71, 74, 76, 79, 83, 86, 88];
    chord.forEach((m, i) => bell(t + i * 0.11, mtof(m), 0.08, 2.2));
    // やわらかいパッド
    [48, 55, 64, 71].forEach((m) => {
      const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = mtof(m);
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05, t + 1.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 6.5);
      o.connect(lp); lp.connect(g); g.connect(master); o.start(t); o.stop(t + 7);
    });
    // ふわーっ
    const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(400, t); bp.frequency.exponentialRampToValueAtTime(3500, t + 3.5);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.10, t + 1.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 5);
    s.connect(bp); bp.connect(g); g.connect(master); s.start(t); s.stop(t + 5.2);
  };

  // ぴょん（かごのバスボムが跳ねる）
  S.hop = function () {
    if (!ok()) return;
    const t = ac.currentTime + 0.005;
    const o = ac.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(380, t); o.frequency.exponentialRampToValueAtTime(760, t + 0.12);
    const g = ac.createGain(); env(g, t, 0.006, 0.10, 0.14);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.2);
  };

  // こつん（ぶつかる）
  S.bump = function () {
    if (!ok()) return;
    const t = ac.currentTime + 0.003;
    const o = ac.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(240 + Math.random() * 60, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
    const g = ac.createGain(); env(g, t, 0.003, 0.08, 0.08);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.12);
  };

  // =====================================================================
  //  Lyria 4 追加音源（DESIGN_q05）: 既存バスには触れず comp へ並列接続
  //  scene(0.055) -> actDuck -> evDuck -> comp / sfx は stingerBus 経由
  // =====================================================================
  let mSceneGain = null, mActDuck = null, mEvDuck = null, mStinger = null;
  let mSfx1Gain = null, mSfx1Fade = null, mSfx2Gain = null, mSfx2Fade = null;
  const mBuf = {};
  let mSceneSrc = null, mSfx1Src = null, mSfx2Src = null;
  let mSfx1Until = 0, mSfx2Last = -99, mLastFizz = 0, mLastSwish = 0, mEvTimer = 0;
  S.musicNodes = null;

  function mInit() {
    if (mSceneGain || !ac) return;
    mSceneGain = ac.createGain(); mSceneGain.gain.value = 0;
    mActDuck = ac.createGain(); mActDuck.gain.value = 1;
    mEvDuck = ac.createGain(); mEvDuck.gain.value = 1;
    mSceneGain.connect(mActDuck); mActDuck.connect(mEvDuck); mEvDuck.connect(comp);
    mStinger = ac.createGain(); mStinger.gain.value = 1; mStinger.connect(comp);
    mSfx1Gain = ac.createGain(); mSfx1Gain.gain.value = 0.110;
    mSfx1Fade = ac.createGain(); mSfx1Fade.gain.value = 1;
    mSfx1Gain.connect(mSfx1Fade); mSfx1Fade.connect(mStinger);
    mSfx2Gain = ac.createGain(); mSfx2Gain.gain.value = 0.095;
    mSfx2Fade = ac.createGain(); mSfx2Fade.gain.value = 1;
    mSfx2Gain.connect(mSfx2Fade); mSfx2Fade.connect(mStinger);
    S.musicNodes = { sceneGain: mSceneGain, actDuck: mActDuck, evDuck: mEvDuck, sfx1Gain: mSfx1Gain, sfx2Gain: mSfx2Gain, buffers: mBuf };
    [['scene', 'audio/q05_scene.mp3'], ['sfx1', 'audio/q05_sfx1.mp3'], ['sfx2', 'audio/q05_sfx2.mp3']].forEach(([k, url]) => {
      fetch(url).then(r => r.arrayBuffer()).then(ab => ac.decodeAudioData(ab)).then(b => { mBuf[k] = b; }).catch(() => { });
    });
  }
  function mActivity() {
    if (!mActDuck || !ac) return;
    const act = Math.max(Math.min(1, mLastFizz / 1.6), Math.min(1, mLastSwish));
    mActDuck.gain.setTargetAtTime(1 - 0.4 * act, ac.currentTime, act > 0.05 ? 0.10 : 0.50);
  }
  function mDuckScene(factor, holdSec, relTau) {
    if (!mEvDuck || !ac) return;
    const t = ac.currentTime;
    mEvDuck.gain.cancelScheduledValues(t);
    mEvDuck.gain.setTargetAtTime(factor, t, 0.013);
    if (mEvTimer) clearTimeout(mEvTimer);
    mEvTimer = setTimeout(() => { if (mEvDuck && ac) mEvDuck.gain.setTargetAtTime(1, ac.currentTime, relTau); }, holdSec * 1000);
  }
  function mStopSfx2(fadeSec) {
    if (!mSfx2Src || !ac) return;
    const src = mSfx2Src, fd = mSfx2Fade; mSfx2Src = null;
    try {
      fd.gain.cancelScheduledValues(ac.currentTime);
      fd.gain.setTargetAtTime(0.0001, ac.currentTime, Math.max(0.02, fadeSec / 3));
      src.stop(ac.currentTime + fadeSec + 0.1);
    } catch (e) { }
    setTimeout(() => { if (mSfx2Fade) mSfx2Fade.gain.value = 1; }, (fadeSec + 0.3) * 1000);
  }
  S.startBathScene = function () {
    mInit();
    if (!ac || mSceneSrc || !mBuf.scene) return;
    const src = ac.createBufferSource(); src.buffer = mBuf.scene; src.loop = true;
    src.loopStart = 0; src.loopEnd = mBuf.scene.duration;
    src.connect(mSceneGain); src.start();
    mSceneSrc = src;
    const t = ac.currentTime;
    mSceneGain.gain.cancelScheduledValues(t);
    mSceneGain.gain.setValueAtTime(0.0001, t);
    mSceneGain.gain.linearRampToValueAtTime(0.055, t + 2.5);
  };
  S.playSplitSfx = function () {
    mInit();
    if (!ac || !mBuf.sfx1) return;
    mStopSfx2(0.18);
    const t = ac.currentTime + 0.55;
    if (mSfx1Src) { try { mSfx1Src.stop(); } catch (e) { } }
    const src = ac.createBufferSource(); src.buffer = mBuf.sfx1;
    src.connect(mSfx1Gain); src.start(t);
    mSfx1Src = src; mSfx1Until = t + mBuf.sfx1.duration;
    mDuckScene(0.14, 4.40, 0.40);
  };
  S.playLandSfx = function () {
    mInit();
    if (!ac || !mBuf.sfx2) return;
    const now = ac.currentTime;
    if (now < mSfx1Until) { mDuckScene(0.55, 0.35, 0.13); return; }
    if (now - mSfx2Last < 6.0) { mDuckScene(0.55, 0.35, 0.13); return; }
    mSfx2Last = now;
    const src = ac.createBufferSource(); src.buffer = mBuf.sfx2;
    src.connect(mSfx2Gain); src.start(now + 0.22);
    mSfx2Src = src;
    src.onended = () => { if (mSfx2Src === src) mSfx2Src = null; };
    mDuckScene(0.16, 5.50, 0.33);
  };
  S.musicStopSfx2 = function () { mStopSfx2(0.18); };

  return S;
})();
