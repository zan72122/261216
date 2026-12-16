'use strict';
/* やさしい音（WebAudio 合成のみ。最初のタップで初期化） */
(function () {
  const A = (G.Audio = {});
  let ac = null, out = null, revIn = null, noiseBuf = null;
  let drawSrc = null, drawGain = null, drawFilt = null;
  let humNodes = null;

  function impulse(dur, decay) {
    const len = Math.floor(ac.sampleRate * dur);
    const b = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }

  A.unlock = function () {
    try {
      if (!ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ac = new AC();
        out = ac.createGain();
        out.gain.value = 0.5;
        const comp = ac.createDynamicsCompressor();
        comp.threshold.value = -20;
        comp.ratio.value = 3;
        out.connect(comp);
        comp.connect(ac.destination);
        const rev = ac.createConvolver();
        rev.buffer = impulse(2.6, 3.0);
        revIn = ac.createGain();
        revIn.gain.value = 0.32;
        revIn.connect(rev);
        rev.connect(out);
        noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const sb = ac.createBuffer(1, 1, 22050);
        const s = ac.createBufferSource();
        s.buffer = sb;
        s.connect(ac.destination);
        s.start(0);
      }
      lyStart();
      if (ac.state !== 'running') ac.resume();
    } catch (e) { /* 音が出なくてもゲームは続く */ }
  };

  const ok = () => ac && ac.state === 'running';
  const now = () => ac.currentTime;

  // ベル（ガラス・金属の澄んだ音）
  A.bell = function (freq, vol, dur, when, wet) {
    if (!ok()) return;
    vol = vol == null ? 0.1 : vol;
    dur = dur || 1.6;
    wet = wet == null ? 0.6 : wet;
    const t = now() + (when || 0);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const parts = [[1, 1, 1], [2.0, 0.22, 0.6], [2.76, 0.14, 0.45], [5.4, 0.05, 0.25]];
    for (const p of parts) {
      if (freq * p[0] > 16000) continue;
      const o = ac.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq * p[0] * (1 + (Math.random() - 0.5) * 0.002);
      const pg = ac.createGain();
      pg.gain.setValueAtTime(p[1], t);
      pg.gain.exponentialRampToValueAtTime(0.0001, t + dur * p[2]);
      o.connect(pg);
      pg.connect(g);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    g.connect(out);
    const w = ac.createGain();
    w.gain.value = wet;
    g.connect(w);
    w.connect(revIn);
  };

  function noise(when, dur, vol, type, freq, q, attack) {
    if (!ok()) return;
    const t = now() + (when || 0);
    const s = ac.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    const f = ac.createBiquadFilter();
    f.type = type || 'bandpass';
    f.frequency.value = freq || 2000;
    f.Q.value = q || 1;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + (attack || 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(out);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.05);
    return { f, g, t };
  }

  function tone(freq, freq2, dur, vol, type, when) {
    if (!ok()) return;
    const t = now() + (when || 0);
    const o = ac.createOscillator();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (freq2) o.frequency.exponentialRampToValueAtTime(freq2, t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  const PENTA = [1046.5, 1174.7, 1318.5, 1568.0, 1760.0, 2093.0, 2349.3, 2637.0];

  A.tinkle = function (i, vol) {
    const f = PENTA[((i % PENTA.length) + PENTA.length) % PENTA.length];
    A.bell(f, vol == null ? 0.05 : vol, 1.3, 0, 0.8);
  };
  A.tinkleRandom = function (vol) {
    A.tinkle(Math.floor(Math.random() * PENTA.length), vol);
  };

  // マーカーのキャップを外す「ぽん」
  A.pop = function () {
    tone(720, 330, 0.09, 0.07, 'sine');
    noise(0, 0.03, 0.02, 'highpass', 3000, 0.7);
  };
  // パンチ「ぱちん」
  A.punch = function () {
    noise(0, 0.05, 0.06, 'bandpass', 2600, 1.2);
    tone(240, 120, 0.07, 0.05, 'sine');
  };
  // オーブンの扉「かたん」
  A.clack = function () {
    noise(0, 0.08, 0.05, 'lowpass', 900, 0.8);
    tone(170, 120, 0.1, 0.05, 'triangle');
  };
  // すべる音
  A.swish = function (vol) {
    if (!ok()) return;
    const n = noise(0, 0.5, vol || 0.025, 'bandpass', 700, 0.9, 0.12);
    if (n) n.f.frequency.exponentialRampToValueAtTime(2400, n.t + 0.45);
  };
  // トースターの「チン」
  A.ding = function () {
    A.bell(1975, 0.11, 2.4, 0, 0.5);
    A.bell(3950, 0.025, 1.4, 0.002, 0.5);
  };
  // きらりん
  A.kirarin = function () {
    lyDuckPulse(0.45, 1100);
    const notes = [1568, 2093, 2637, 3136, 4186];
    notes.forEach((f, i) => A.bell(f, 0.06 - i * 0.006, 1.6, i * 0.075, 0.9));
    A.bell(5274, 0.02, 1.8, 0.42, 1);
  };
  // プラ板がちぢむ「ぱちぱち」
  A.crackle = function () {
    noise(0, 0.025 + Math.random() * 0.02, 0.012 + Math.random() * 0.018, 'bandpass', 2500 + Math.random() * 4000, 2);
  };
  // 鳥のさえずり
  A.chirp = function () {
    if (!ok()) return;
    const base = 3200 + Math.random() * 600;
    tone(base, base * 1.35, 0.07, 0.022, 'sine', 0);
    tone(base * 1.1, base * 1.45, 0.06, 0.018, 'sine', 0.11);
  };

  // オーブンの「ぶーん」（あたため中）
  A.humStart = function () {
    if (!ok() || humNodes) return;
    const t = now();
    const s = ac.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    const f = ac.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 380;
    const o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.value = 100;
    const og = ac.createGain();
    og.gain.value = 0.25;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.6);
    s.connect(f);
    f.connect(g);
    o.connect(og);
    og.connect(g);
    g.connect(out);
    s.start(t);
    o.start(t);
    humNodes = { s, o, g };
  };
  A.humStop = function () {
    if (!humNodes || !ac) return;
    const t = now();
    const h = humNodes;
    humNodes = null;
    h.g.gain.cancelScheduledValues(t);
    h.g.gain.setValueAtTime(Math.max(0.0001, h.g.gain.value), t);
    h.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    h.s.stop(t + 0.6);
    h.o.stop(t + 0.6);
  };

  // ペンで描く音（ごく小さく。速さで変わる）
  A.drawSound = function (speed) {
    if (!ok()) return;
    if (!drawSrc) {
      drawSrc = ac.createBufferSource();
      drawSrc.buffer = noiseBuf;
      drawSrc.loop = true;
      drawFilt = ac.createBiquadFilter();
      drawFilt.type = 'bandpass';
      drawFilt.frequency.value = 2200;
      drawFilt.Q.value = 1.4;
      drawGain = ac.createGain();
      drawGain.gain.value = 0;
      drawSrc.connect(drawFilt);
      drawFilt.connect(drawGain);
      drawGain.connect(out);
      drawSrc.start();
    }
    const t = now();
    const v = G.clamp(speed / 1500, 0, 1);
    drawGain.gain.setTargetAtTime(v * 0.022, t, 0.05);
    drawFilt.frequency.setTargetAtTime(1600 + v * 2200, t, 0.08);
  };

  // ================= Lyria 4 生成音源（追加レイヤー。既存の合成音は一切変更しない） =================
  const LY = { started: false, bufs: {}, bgmGain: null, bgmDuck: null, duckBase: 1.0, sceneSrc: null, sceneGain: null, lastJar: 0, lastSpark: 0 };

  function lyLoad(name, url) {
    fetch(url).then((r) => r.arrayBuffer()).then((ab) => ac.decodeAudioData(ab))
      .then((b) => { LY.bufs[name] = b; }).catch(() => {});
  }
  function lyStart() {
    if (LY.started || !ac) return;
    LY.started = true;
    LY.bgmGain = ac.createGain();
    LY.bgmGain.gain.value = 0.0001;
    LY.bgmDuck = ac.createGain();
    LY.bgmDuck.gain.value = 1.0;
    LY.bgmGain.connect(LY.bgmDuck);
    LY.bgmDuck.connect(out);
    lyLoad('bgm', 'audio/d01_bgm.mp3');
    lyLoad('scene', 'audio/d01_scene.mp3');
    lyLoad('sfx1', 'audio/d01_sfx1.mp3');
    lyLoad('sfx2', 'audio/d01_sfx2.mp3');
    const iv = setInterval(() => {
      if (!LY.bufs.bgm) return;
      clearInterval(iv);
      const s = ac.createBufferSource();
      s.buffer = LY.bufs.bgm;
      s.loop = true;
      s.connect(LY.bgmGain);
      s.start();
      const t = ac.currentTime;
      LY.bgmGain.gain.cancelScheduledValues(t);
      LY.bgmGain.gain.setValueAtTime(0.0001, t);
      LY.bgmGain.gain.exponentialRampToValueAtTime(0.055, t + 1.5);
    }, 200);
    setTimeout(() => clearInterval(iv), 30000);
  }
  function lyDuckTo(level, sec) {
    if (!LY.bgmDuck || !ac) return;
    const t = ac.currentTime;
    const lv = Math.max(0.0001, level);
    LY.bgmDuck.gain.cancelScheduledValues(t);
    LY.bgmDuck.gain.setValueAtTime(Math.max(0.0001, LY.bgmDuck.gain.value), t);
    LY.bgmDuck.gain.exponentialRampToValueAtTime(lv, t + (sec || 0.3));
  }
  function lyDuckPulse(level, holdMs) {
    if (!LY.bgmDuck) return;
    const base = LY.duckBase;
    lyDuckTo(Math.min(base, level), 0.1);
    setTimeout(() => { if (LY.duckBase === base) lyDuckTo(base, 0.6); }, holdMs);
  }
  // 焼成シーン曲の開始（飛び出しと同時）と BGM ダッキング
  A.bakeSceneStart = function () {
    if (!ok() || !LY.bufs.scene) return;
    A.bakeSceneStop(0.05);
    const t = ac.currentTime;
    const s = ac.createBufferSource();
    s.buffer = LY.bufs.scene;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.075, t + 0.40);
    g.gain.setValueAtTime(0.075, t + 6.82);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 7.20);
    s.connect(g);
    g.connect(out);
    s.start(t);
    s.stop(t + 7.25);
    LY.sceneSrc = s;
    LY.sceneGain = g;
    LY.duckBase = 0.30;
    lyDuckTo(0.30, 0.8);
  };
  // 焼成シーン曲の停止（安全弁）
  A.bakeSceneStop = function (fadeSec) {
    if (!LY.sceneSrc || !ac) return;
    const s = LY.sceneSrc, g = LY.sceneGain;
    LY.sceneSrc = null;
    LY.sceneGain = null;
    try {
      const t = ac.currentTime, d = fadeSec || 0.35;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      s.stop(t + d + 0.05);
    } catch (e) { /* noop */ }
  };
  // BGM ダッキングの復帰
  A.bgmRestore = function (sec) {
    LY.duckBase = 1.0;
    lyDuckTo(1.0, sec || 1.6);
  };
  // ガラスびんに宝石が落ちたときのカスケード
  A.jarCascade = function () {
    if (!ok() || !LY.bufs.sfx1) return;
    const t = ac.currentTime;
    if (t - LY.lastJar < 0.55) return;
    LY.lastJar = t;
    const s = ac.createBufferSource();
    s.buffer = LY.bufs.sfx1;
    s.playbackRate.value = 0.977 + Math.random() * 0.047;
    const g = ac.createGain();
    g.gain.value = 0.32;
    s.connect(g);
    g.connect(out);
    s.start(t);
    lyDuckPulse(0.55, 250);
  };
  // シャンデリアをなでたときのきらめきグリッサンド
  A.swishSparkle = function () {
    if (!ok() || !LY.bufs.sfx2) return;
    const t = ac.currentTime;
    if (t - LY.lastSpark < 0.9) return;
    LY.lastSpark = t;
    const s = ac.createBufferSource();
    s.buffer = LY.bufs.sfx2;
    const n = (G.Gems && G.Gems.gems) ? G.Gems.gems.length : 0;
    s.playbackRate.value = 1.0 + Math.min(10, n) * 0.01;
    const g = ac.createGain();
    g.gain.value = 0.16;
    s.connect(g);
    g.connect(out);
    s.start(t);
  };
})();
