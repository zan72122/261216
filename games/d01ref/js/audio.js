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
      if (ac.state !== 'running') ac.resume();
      bgmStart();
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
    bgmTinkleDuck();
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
    bgmDuckPulse(0.45, 1100, 0.1, 0.6);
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

  // ================= Lyria 4 参照生成 BGM（追加レイヤー。既存の合成音は一切変更しない） =================
  // 通常曲「Afternoon Craft」（第1テイク）を基本にループ再生し、焼くシーケンス中は
  // 焼き曲「Baked Gems」（第2テイク）へ切り替える。音量階層は効果音 ＞ BGM（BIBLE.md）。
  // 通常 BGM の上限 0.055・焼成中の通常曲 0.30 倍・kirarin 時の 0.45／1.1秒パルスは
  // 現行版の Lyria 配置で実績のある値を踏襲する。
  const BG = {
    started: false, bufs: {}, mode: 'normal',
    master: null, duck: null, duckBase: 1.0,
    normalSrc: null, bakeSrc: null, bakeGain: null,
    lastTinkleDuck: 0, hidden: false,
  };
  const BGM_NORMAL_LEVEL = 0.055;
  const BGM_BAKE_LEVEL = 0.075;
  // ループ点は波形実測で調整（通常：末尾は −75 dB 級の無音、焼き：冒頭の最静窓 7.75秒／末尾フェードの同レベル点 125.0秒、いずれも RMS −69 dB 級）
  const LOOP = {
    normal: { start: 4.0, end: 102.25 },
    bake: { start: 7.75, end: 125.0 },
  };

  function bgmLoad(name, url) {
    fetch(url).then((r) => r.arrayBuffer()).then((ab) => ac.decodeAudioData(ab))
      .then((b) => { BG.bufs[name] = b; }).catch(() => {});
  }
  function bgmStart() {
    if (BG.started || !ac) return;
    BG.started = true;
    BG.master = ac.createGain();
    BG.master.gain.value = 0.0001;
    BG.duck = ac.createGain();
    BG.duck.gain.value = 1.0;
    BG.master.connect(BG.duck);
    BG.duck.connect(out);
    bgmLoad('normal', 'audio/bgm_normal.mp3');
    bgmLoad('bake', 'audio/bgm_bake.mp3');
    const iv = setInterval(() => {
      if (!BG.bufs.normal) return;
      clearInterval(iv);
      const s = ac.createBufferSource();
      s.buffer = BG.bufs.normal;
      s.loop = true;
      s.loopStart = LOOP.normal.start;
      s.loopEnd = LOOP.normal.end;
      s.connect(BG.master);
      s.start();
      BG.normalSrc = s;
      const t = ac.currentTime;
      BG.master.gain.cancelScheduledValues(t);
      BG.master.gain.setValueAtTime(0.0001, t);
      BG.master.gain.exponentialRampToValueAtTime(BG.hidden ? 0.0001 : BGM_NORMAL_LEVEL, t + 1.5);
    }, 200);
    setTimeout(() => clearInterval(iv), 30000);
  }
  function bgmDuckTo(level, sec) {
    if (!BG.duck || !ac) return;
    const t = ac.currentTime;
    const lv = Math.max(0.0001, level);
    BG.duck.gain.cancelScheduledValues(t);
    BG.duck.gain.setValueAtTime(Math.max(0.0001, BG.duck.gain.value), t);
    BG.duck.gain.exponentialRampToValueAtTime(lv, t + (sec || 0.3));
  }
  function bgmDuckPulse(level, holdMs, attackSec, returnSec) {
    if (!BG.started || !BG.duck) return;
    const base = BG.duckBase;
    bgmDuckTo(Math.min(base, level), attackSec || 0.1);
    setTimeout(() => { if (BG.duckBase === base) bgmDuckTo(base, returnSec || 0.6); }, holdMs);
  }
  // tinkle が続く区間は BGM を −3dB だけ緩やかに引く（スロットル付き）
  function bgmTinkleDuck() {
    if (!BG.started || !ac) return;
    const t = ac.currentTime;
    if (t - BG.lastTinkleDuck < 1.5) return;
    BG.lastTinkleDuck = t;
    bgmDuckPulse(0.70, 500, 0.35, 0.9);
  }
  // 焼き曲の開始（板の飛び出しと同時）と通常曲のダッキング
  A.bakeSceneStart = function () {
    if (!ok() || !BG.bufs.bake) return;
    A.bakeSceneStop(0.05);
    const t = ac.currentTime;
    const s = ac.createBufferSource();
    s.buffer = BG.bufs.bake;
    s.loop = true;
    s.loopStart = LOOP.bake.start;
    s.loopEnd = LOOP.bake.end;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(BG.hidden ? 0.0001 : BGM_BAKE_LEVEL, t + 0.40);
    s.connect(g);
    g.connect(out);
    s.start(t);
    BG.bakeSrc = s;
    BG.bakeGain = g;
    BG.mode = 'bake';
    BG.duckBase = 0.30;
    bgmDuckTo(0.30, 0.8);
  };
  // 焼き曲の停止（ding の直前に静けさを作る）
  A.bakeSceneStop = function (fadeSec) {
    if (!BG.bakeSrc || !ac) return;
    const s = BG.bakeSrc, g = BG.bakeGain;
    BG.bakeSrc = null;
    BG.bakeGain = null;
    if (BG.mode === 'bake') BG.mode = 'normal';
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
    BG.duckBase = 1.0;
    bgmDuckTo(1.0, sec || 1.6);
  };
  // 検証用：BGM の状態を返す
  A.bgmState = function () {
    return {
      started: BG.started,
      loaded: { normal: !!BG.bufs.normal, bake: !!BG.bufs.bake },
      mode: BG.mode,
      normalPlaying: !!BG.normalSrc,
      bakePlaying: !!BG.bakeSrc,
      duck: BG.duck ? BG.duck.gain.value : null,
      ctxState: ac ? ac.state : null,
    };
  };
  // タブが隠れたら BGM を止め、戻ったら復帰する
  document.addEventListener('visibilitychange', () => {
    BG.hidden = document.hidden;
    if (!BG.started || !ac) return;
    const t = ac.currentTime;
    if (BG.master) {
      BG.master.gain.cancelScheduledValues(t);
      BG.master.gain.setValueAtTime(Math.max(0.0001, BG.master.gain.value), t);
      BG.master.gain.exponentialRampToValueAtTime(BG.hidden ? 0.0001 : BGM_NORMAL_LEVEL, t + 0.3);
    }
    if (BG.bakeGain) {
      BG.bakeGain.gain.cancelScheduledValues(t);
      BG.bakeGain.gain.setValueAtTime(Math.max(0.0001, BG.bakeGain.gain.value), t);
      BG.bakeGain.gain.exponentialRampToValueAtTime(BG.hidden ? 0.0001 : BGM_BAKE_LEVEL, t + 0.3);
    }
  });
})();
