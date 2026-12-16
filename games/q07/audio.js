'use strict';
// q07 ビニール傘の雨遊び — すべての音を Web Audio で合成する（音声ファイルなし）
window.Sound = (() => {
  let ac = null, master = null, noiseBuf = null;
  let bedGain = null, windGain = null, windBP = null;
  let tokens = 0, tokT = 0;
  let lastDrip = 0, lastPing = 0, lastFlick = 0, lastPlop = 0;
  const PENTA = [1047, 1175, 1319, 1568, 1760, 2093, 2349, 2637];
  const r = (a, b) => a + Math.random() * (b - a);

  function init() {
    if (ac) {
      if (ac.state !== 'running' && ac.resume) ac.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ac = new AC(); } catch (e) { ac = null; return; }

    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4;
    comp.attack.value = 0.003; comp.release.value = 0.25;
    master = ac.createGain(); master.gain.value = 0.85;
    master.connect(comp); comp.connect(ac.destination);

    const len = Math.floor(ac.sampleRate * 2);
    noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;

    // 遠くの雨音（ざーっ）
    const bed = ac.createBufferSource(); bed.buffer = noiseBuf; bed.loop = true;
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 300;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
    bedGain = ac.createGain(); bedGain.gain.value = 0;
    bed.connect(hp); hp.connect(lp); lp.connect(bedGain); bedGain.connect(master);
    bed.start(0);

    // 風（ひゅう）
    const wind = ac.createBufferSource(); wind.buffer = noiseBuf; wind.loop = true;
    windBP = ac.createBiquadFilter(); windBP.type = 'bandpass'; windBP.frequency.value = 480; windBP.Q.value = 0.9;
    windGain = ac.createGain(); windGain.gain.value = 0;
    wind.connect(windBP); windBP.connect(windGain); windGain.connect(master);
    wind.start(0, 0.83);

    // iOS のロック解除用の無音
    const b = ac.createBuffer(1, 1, 22050);
    const s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start(0);
    if (ac.resume) ac.resume().catch(() => {});
    tokT = ac.currentTime;
    mInit();
  }

  const ready = () => !!ac && ac.state === 'running';

  function out(pan) {
    if (pan == null || typeof ac.createStereoPanner !== 'function') return master;
    const p = ac.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(master);
    return p;
  }

  function env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  function noise(t, dur, type, f, q, peak, dest) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = ac.createGain(); env(g, t, 0.002, peak, dur);
    s.connect(fl); fl.connect(g); g.connect(dest);
    s.start(t, Math.random() * 1.6); s.stop(t + dur + 0.06);
  }

  function osc(t, type, f0, f1, dur, peak, dest, a) {
    const att = a == null ? 0.004 : a;
    const o = ac.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + att + dur * 0.9);
    const g = ac.createGain(); env(g, t, att, peak, dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + att + dur + 0.06);
  }

  // 雨粒がビニールに当たる「ぽつ・ぱた」
  function patter(size, pan) {
    if (!ready()) return;
    const now = ac.currentTime;
    tokens = Math.min(5, tokens + (now - tokT) * 34); tokT = now;
    if (tokens < 1) return;
    tokens -= 1;
    const t = now + Math.random() * 0.012;
    const o = out(pan * 0.8);
    noise(t, 0.02 + size * 0.03, 'bandpass', r(1500, 3600), 3.2, 0.035 + size * 0.06, o);
    osc(t, 'sine', r(480, 820) * (1.15 - size * 0.35), null, 0.03, 0.025 + size * 0.045, o, 0.001);
  }

  // 傘を裏から弾く「ぽよん」
  function flick(pan) {
    if (!ready()) return;
    const now = ac.currentTime;
    if (now - lastFlick < 0.06) return;
    lastFlick = now;
    const o = out(pan * 0.6);
    osc(now, 'sine', 200, 82, 0.24, 0.42, o, 0.003);
    osc(now, 'triangle', 430, 300, 0.09, 0.1, o, 0.002);
    noise(now, 0.06, 'bandpass', 950, 1.3, 0.16, o);
    noise(now + 0.03, 0.24, 'highpass', 3600, 0.7, 0.06, o);
    duckMusic(0.65, 0.02, 0.35); duckMusicScene(0.60, 0.02, 0.35); duckSfx1(0.70, 0.02, 0.30);
  }

  // ふちから落ちるしずく「ぴちょん」
  function drip(pan) {
    if (!ready()) return;
    const now = ac.currentTime;
    if (now - lastDrip < 0.07) return;
    lastDrip = now;
    const o = out(pan);
    const f = r(750, 1100);
    osc(now, 'sine', f, f * r(1.7, 2.1), 0.07, 0.08, o, 0.002);
  }

  // 枝からの大つぶ「ぼちゃっ」
  function plop(pan) {
    if (!ready()) return;
    const now = ac.currentTime;
    if (now - lastPlop < 0.12) return;
    lastPlop = now;
    const o = out(pan);
    osc(now, 'sine', 280, 720, 0.13, 0.3, o, 0.002);
    noise(now, 0.12, 'lowpass', 900, 0.7, 0.2, o);
    noise(now + 0.02, 0.3, 'highpass', 3000, 0.7, 0.07, o);
    duckMusic(0.55, 0.02, 0.45); duckMusicScene(0.55, 0.02, 0.45); duckSfx1(0.70, 0.02, 0.30);
  }

  // 日が差したときのきらきら
  function chime() {
    if (!ready()) return;
    const now = ac.currentTime;
    const seq = [0, 2, 4, 5, 7, 6];
    seq.forEach((k, i) => {
      const t = now + i * 0.13;
      const f = PENTA[k];
      osc(t, 'triangle', f, null, 1.4, 0.07, master, 0.005);
      osc(t, 'sine', f * 2, null, 0.9, 0.03, master, 0.005);
    });
    // ふわっと広がる和音
    [523, 659, 784].forEach((f) => osc(now, 'sine', f, null, 2.6, 0.045, master, 0.6));
    noise(now, 1.6, 'highpass', 6000, 0.5, 0.025, master);
    playSunSfx();
  }

  // 水滴が乾いて消える「ちりっ」
  function ping(pan) {
    if (!ready()) return;
    const now = ac.currentTime;
    if (now - lastPing < 0.11) return;
    lastPing = now;
    const f = PENTA[(Math.random() * PENTA.length) | 0] * 1.5;
    osc(now, 'sine', f, f * 1.01, 0.28, 0.028, out(pan), 0.003);
  }

  // 日なたで弾いたときのきらきら
  function sparkle(pan) {
    if (!ready()) return;
    const now = ac.currentTime;
    const o = out(pan);
    const base = (Math.random() * 3) | 0;
    for (let i = 0; i < 4; i++) {
      const f = PENTA[base + i + 1] * 1.0;
      osc(now + i * 0.06, 'triangle', f, null, 0.45, 0.05, o, 0.003);
    }
    duckMusic(0.75, 0.02, 0.40); duckMusicScene(0.72, 0.02, 0.40);
  }

  // 枝をゆらしたときの「さわさわ」
  function rustle(pan) {
    if (!ready()) return;
    const now = ac.currentTime;
    const o = out(pan);
    for (let i = 0; i < 4; i++) noise(now + i * 0.05, 0.12, 'bandpass', r(2500, 5000), 1.5, 0.05, o);
  }

  function update(rain01, wind01, phase, sun, sunTime) {
    if (!ready()) return;
    const now = ac.currentTime;
    bedGain.gain.setTargetAtTime(0.008 + 0.07 * rain01, now, 0.6);
    windGain.gain.setTargetAtTime(0.004 + 0.07 * wind01 * wind01, now, 0.5);
    windBP.frequency.setTargetAtTime(380 + 500 * wind01, now, 0.8);
    if (mAddMaster && phase !== undefined) {
      const sceneOn = phase === 'sunny' && sunTime >= 3.8 && sunTime < 15.0;
      const bgmOn = sun > 0.35 && (phase === 'shower' || (phase === 'sunny' && sunTime >= 15.0));
      mSceneEnv.gain.setTargetAtTime(sceneOn ? 0.18 : 0, now, sceneOn ? 0.55 : 0.65);
      mBgmEnv.gain.setTargetAtTime(bgmOn ? (phase === 'shower' ? 0.128 : 0.16) : 0, now, bgmOn ? 0.65 : 0.75);
    }
  }

  function suspend() { if (ac && ac.state === 'running' && ac.suspend) ac.suspend().catch(() => {}); }
  function resume() { if (ac && ac.state !== 'running' && ac.resume) ac.resume().catch(() => {}); }

  // =====================================================================
  //  Lyria 4 追加音源（DESIGN_q07）: addMaster(1.0) 経由で既存 master へ合流
  //  bgm: bgmEnvGain -> bgmDuckGain / scene: sceneEnvGain -> sceneDuckGain
  //  sfx1 (0.22) / sfx2 (0.14)
  // =====================================================================
  let mAddMaster = null, mBgmEnv = null, mBgmDuck = null, mSceneEnv = null, mSceneDuck = null;
  let mSfx1Gain = null, mSfx2Gain = null;
  const mBuf = {};
  let mSfx1Until = 0, mLastEvap = -99;
  const musicNodes = {};

  function mInit() {
    if (mAddMaster || !ac) return;
    mAddMaster = ac.createGain(); mAddMaster.gain.value = 1.0; mAddMaster.connect(master);
    mBgmEnv = ac.createGain(); mBgmEnv.gain.value = 0;
    mBgmDuck = ac.createGain(); mBgmDuck.gain.value = 1;
    mBgmEnv.connect(mBgmDuck); mBgmDuck.connect(mAddMaster);
    mSceneEnv = ac.createGain(); mSceneEnv.gain.value = 0;
    mSceneDuck = ac.createGain(); mSceneDuck.gain.value = 1;
    mSceneEnv.connect(mSceneDuck); mSceneDuck.connect(mAddMaster);
    mSfx1Gain = ac.createGain(); mSfx1Gain.gain.value = 0.22; mSfx1Gain.connect(mAddMaster);
    mSfx2Gain = ac.createGain(); mSfx2Gain.gain.value = 0.14; mSfx2Gain.connect(mAddMaster);
    musicNodes.bgmEnv = mBgmEnv; musicNodes.bgmDuck = mBgmDuck;
    musicNodes.sceneEnv = mSceneEnv; musicNodes.sceneDuck = mSceneDuck;
    musicNodes.sfx1Gain = mSfx1Gain; musicNodes.sfx2Gain = mSfx2Gain; musicNodes.buffers = mBuf;
    [['bgm', 'audio/q07_bgm.mp3', mBgmDuck], ['scene', 'audio/q07_scene.mp3', mSceneDuck]].forEach(([k, url, dest]) => {
      fetch(url).then(r => r.arrayBuffer()).then(ab => ac.decodeAudioData(ab)).then(b => {
        mBuf[k] = b;
        const src = ac.createBufferSource(); src.buffer = b; src.loop = true;
        src.loopStart = 0; src.loopEnd = b.duration;
        src.connect(dest); src.start();
      }).catch(() => { });
    });
    [['sfx1', 'audio/q07_sfx1.mp3'], ['sfx2', 'audio/q07_sfx2.mp3']].forEach(([k, url]) => {
      fetch(url).then(r => r.arrayBuffer()).then(ab => ac.decodeAudioData(ab)).then(b => { mBuf[k] = b; }).catch(() => { });
    });
  }
  function mDuckNode(node, factor, att, rel) {
    if (!node || !ac) return;
    const t = ac.currentTime;
    node.gain.cancelScheduledValues(t);
    node.gain.setValueAtTime(node.gain.value, t);
    node.gain.linearRampToValueAtTime(factor, t + Math.max(0.005, att));
    node.gain.setTargetAtTime(1, t + Math.max(0.005, att), Math.max(0.02, rel / 3));
  }
  function duckMusic(f, a, r) { mDuckNode(mBgmDuck, f, a, r); }
  function duckMusicScene(f, a, r) { mDuckNode(mSceneDuck, f, a, r); }
  function duckSfx1(f, a, r) {
    if (!mSfx1Gain || !ac) return;
    const t = ac.currentTime;
    mSfx1Gain.gain.cancelScheduledValues(t);
    mSfx1Gain.gain.setValueAtTime(mSfx1Gain.gain.value, t);
    mSfx1Gain.gain.linearRampToValueAtTime(0.22 * f, t + Math.max(0.005, a));
    mSfx1Gain.gain.setTargetAtTime(0.22, t + Math.max(0.005, a), Math.max(0.02, r / 3));
  }
  function playSunSfx() {
    if (!ac || !mBuf.sfx1) return;
    const t = ac.currentTime + 1.40;
    const src = ac.createBufferSource(); src.buffer = mBuf.sfx1;
    src.connect(mSfx1Gain); src.start(t);
    mSfx1Until = t + mBuf.sfx1.duration;
  }
  function evapRing() {
    if (!ac || !mBuf.sfx2) return;
    const now = ac.currentTime;
    if (now - mLastEvap < 8.0) return;
    if (now < mSfx1Until) return;
    mLastEvap = now;
    const src = ac.createBufferSource(); src.buffer = mBuf.sfx2;
    src.connect(mSfx2Gain); src.start(now + 0.16);
    duckMusic(0.75, 0.05, 1.20); duckMusicScene(0.75, 0.05, 1.20);
  }

  return { init, patter, flick, drip, plop, chime, ping, sparkle, rustle, update, suspend, resume, evapRing, musicNodes };
})();
