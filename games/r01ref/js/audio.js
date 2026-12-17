'use strict';
// 音：すべて WebAudio で合成（外部ファイルなし）
// 【sfx_only 版】短時間の効果音だけを残し、生成音楽（ペンタトニック自動演奏）と
// 環境音ループ（池の水音・鳥・虫・しずく）は分離して除去した。マスター段と効果音は原設計のまま。
var Sound = (function () {
  var S = {};
  var ctx = null, master, sfx, revIn;
  var started = false, stage = 0, muted = false;
  var noiseBuf = null;
  // ド・レ・ミ・ソ・ラ（ペンタトニック）— どの音を重ねても濁らない
  var SCALE = [261.63, 293.66, 329.63, 392.0, 440.0];
  function note(i) {
    var oct = Math.floor(i / 5), k = ((i % 5) + 5) % 5;
    return SCALE[k] * Math.pow(2, oct);
  }
  S.note = note;

  function makeImpulse(sec, decay) {
    var len = Math.floor(ctx.sampleRate * sec);
    var buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }
  function makeNoise(sec, brown) {
    var len = Math.floor(ctx.sampleRate * sec);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0), last = 0;
    for (var i = 0; i < len; i++) {
      var w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return buf;
  }

  S.init = function () {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC(); } catch (e) { ctx = null; return; }
    master = ctx.createGain(); master.gain.value = 0.85;
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 3.5; comp.attack.value = 0.005; comp.release.value = 0.2;
    master.connect(comp); comp.connect(ctx.destination);
    var conv = ctx.createConvolver(); conv.buffer = makeImpulse(3.0, 2.8);
    revIn = ctx.createGain(); revIn.gain.value = 1;
    var revOut = ctx.createGain(); revOut.gain.value = 0.32;
    revIn.connect(conv); conv.connect(revOut); revOut.connect(master);
    sfx = ctx.createGain(); sfx.gain.value = 0.9; sfx.connect(master);
    noiseBuf = makeNoise(2.0, false);
    bgmInit();
  };

  S.unlock = function () {
    if (!ctx) S.init();
    if (!ctx) return;
    bgmInit();
    if (ctx.state !== 'running') { try { ctx.resume(); } catch (e) { } }
    if (!started) {
      started = true;
      var b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource();
      s.buffer = b; s.connect(ctx.destination); s.start(0);
    }
  };
  S.isRunning = function () { return !!ctx && ctx.state === 'running'; };

  // ---- 楽器 ----
  function env(g, t, a, peak, dec) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }
  // ハープ／オルゴールのような はじく音
  function pluck(freq, t, vol, dur, bus, wet, bright) {
    if (!ctx) return;
    var o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), g2 = ctx.createGain(), f = ctx.createBiquadFilter();
    o1.type = 'sine'; o1.frequency.value = freq;
    o2.type = 'triangle'; o2.frequency.value = freq * 2.003;
    g2.gain.value = 0.18 * (bright || 1);
    f.type = 'lowpass'; f.frequency.setValueAtTime(Math.min(12000, freq * 7 * (bright || 1)), t);
    f.frequency.exponentialRampToValueAtTime(Math.max(300, freq * 1.5), t + dur);
    o1.connect(g); o2.connect(g2); g2.connect(g); g.connect(f);
    f.connect(bus || sfx);
    if (wet) { var w = ctx.createGain(); w.gain.value = wet; f.connect(w); w.connect(revIn); }
    env(g, t, 0.004, vol, dur);
    o1.start(t); o2.start(t); o1.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }
  // きらきらしたベル（FM）
  function bell(freq, t, vol, dur, wet) {
    if (!ctx) return;
    var c = ctx.createOscillator(), m = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
    c.type = 'sine'; c.frequency.value = freq;
    m.type = 'sine'; m.frequency.value = freq * 3.5;
    mg.gain.setValueAtTime(freq * 1.2, t); mg.gain.exponentialRampToValueAtTime(1, t + dur * 0.8);
    m.connect(mg); mg.connect(c.frequency); c.connect(g); g.connect(sfx);
    var w = ctx.createGain(); w.gain.value = wet === undefined ? 0.6 : wet; g.connect(w); w.connect(revIn);
    env(g, t, 0.003, vol, dur);
    c.start(t); m.start(t); c.stop(t + dur + 0.05); m.stop(t + dur + 0.05);
  }
  // やわらかい和音（パッド）
  function pad(freqs, t, dur, vol, bus) {
    if (!ctx) return;
    var g = ctx.createGain(), f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 1400; f.Q.value = 0.4;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.35);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    g.connect(f); f.connect(bus || sfx);
    var w = ctx.createGain(); w.gain.value = 0.8; f.connect(w); w.connect(revIn);
    freqs.forEach(function (fr) {
      [-4, 4].forEach(function (det) {
        var o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = fr; o.detune.value = det;
        o.connect(g); o.start(t); o.stop(t + dur + 0.05);
      });
    });
  }
  // 水に落ちる「ぽちゃん」
  function plop(t, vol, pitch) {
    if (!ctx) return;
    pitch = pitch || 1;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(260 * pitch, t);
    o.frequency.exponentialRampToValueAtTime(1100 * pitch, t + 0.07);
    o.frequency.exponentialRampToValueAtTime(700 * pitch, t + 0.14);
    o.connect(g); g.connect(sfx);
    var w = ctx.createGain(); w.gain.value = 0.35; g.connect(w); w.connect(revIn);
    env(g, t, 0.005, vol, 0.16);
    o.start(t); o.stop(t + 0.25);
    // しぶきの さらさら
    var n = ctx.createBufferSource(), nf = ctx.createBiquadFilter(), ng = ctx.createGain();
    n.buffer = noiseBuf; nf.type = 'bandpass'; nf.frequency.value = 2400 * pitch; nf.Q.value = 0.8;
    n.connect(nf); nf.connect(ng); ng.connect(sfx);
    env(ng, t, 0.003, vol * 0.25, 0.09);
    n.start(t, Math.random()); n.stop(t + 0.15);
  }
  function bubble(t, vol, pitch) {
    if (!ctx) return;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(380 * pitch, t);
    o.frequency.exponentialRampToValueAtTime(1500 * pitch, t + 0.06);
    o.connect(g); g.connect(sfx);
    env(g, t, 0.004, vol, 0.07);
    o.start(t); o.stop(t + 0.12);
  }
  function whoosh(t, dur, vol, f0, f1) {
    if (!ctx) return;
    var n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = noiseBuf; n.loop = true;
    f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(f0 || 300, t);
    f.frequency.exponentialRampToValueAtTime(f1 || 2600, t + dur);
    n.connect(f); f.connect(g); g.connect(sfx);
    var w = ctx.createGain(); w.gain.value = 0.5; g.connect(w); w.connect(revIn);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.start(t); n.stop(t + dur + 0.05);
  }
  // ---- 生成音楽・環境音は分離済み（sfx_only） ----
  // 原設計では S.update がビートスケジューラで音楽を自動演奏し、鳥・虫・しずくと
  // 池の水音ループを鳴らしていた。ここでは何も鳴らさない（呼び出し口だけ残す）。
  S.update = function () { bgmTick(); };
  S.setStage = function (s) { stage = s; bgmSetStage(s); };
  S.pause = function () { if (ctx && ctx.state === 'running') { try { ctx.suspend(); } catch (e) { } } };
  S.resume = function () { if (ctx && started && ctx.state !== 'running') { try { ctx.resume(); } catch (e) { } } };

  // ---- 効果音 ----
  function T() { return ctx ? ctx.currentTime + 0.01 : 0; }
  var SIZE_NOTE = { s: 17, m: 14, l: 11 };
  S.grab = function (size) {
    if (!ctx) return; var t = T();
    bubble(t, 0.11, size === 's' ? 1.3 : size === 'm' ? 1.0 : 0.8);
  };
  S.drop = function (big) {
    if (!ctx) return; plop(T(), big ? 0.16 : 0.12, big ? 0.75 : 1.0);
  };
  S.nest = function (sizes) {
    if (!ctx) return; var t = T();
    plop(t, 0.09, 1.2);
    sizes.forEach(function (s, i) { pluck(note(SIZE_NOTE[s] || 12), t + 0.05 + i * 0.09, 0.2, 1.2, sfx, 0.5, 1.2); });
  };
  S.bloom = function () {
    if (!ctx) return; var t = T();
    bgmDuck(0.55, 1.8);
    [10, 12, 14, 15, 17, 19].forEach(function (n, i) { pluck(note(n), t + i * 0.075, 0.16, 1.6, sfx, 0.6, 1.1); });
    [20, 22, 24, 22, 25].forEach(function (n, i) { bell(note(n), t + 0.35 + i * 0.07, 0.045, 1.2, 0.7); });
    pad([note(10), note(12), note(14)], t, 2.4, 0.05);
  };
  S.merge = function (tier) {
    if (!ctx) return; var t = T();
    bgmDuck(0.50, 2.2);
    whoosh(t, 0.7, 0.12, 250, 3200);
    for (var i = 0; i < 9; i++) pluck(note(7 + i + tier), t + 0.08 + i * 0.055, 0.14, 1.4, sfx, 0.6, 1.1);
    var r = 5 + tier;
    pad([note(r), note(r + 2), note(r + 4), note(r + 5)], t + 0.45, 3.2, 0.08);
    [r + 15, r + 17, r + 19].forEach(function (n, i) { bell(note(n), t + 0.6 + i * 0.1, 0.05, 1.8, 0.8); });
    plop(t + 0.5, 0.16, 0.6);
  };
  S.stageUp = function (s) {
    if (!ctx) return; var t = T() + 0.2;
    bgmDuck(0.45, 3.5);
    var root = [5, 5, 6, 3, 2][s] || 5;
    pad([note(root), note(root + 2), note(root + 4), note(root + 6)], t, 5.0, 0.1);
    for (var i = 0; i < 12; i++) bell(note(root + 10 + i), t + 0.4 + i * 0.09, 0.04, 1.6, 0.9);
    whoosh(t, 2.2, 0.06, 200, 1800);
  };
  S.tapWater = function () { if (!ctx) return; plop(T(), 0.10, 1.3 + Math.random() * 0.3); };
  S.tapPiece = function (tier, size) {
    if (!ctx) return; var t = T();
    if (tier >= 1) {
      var base = 12 - tier;
      [0, 2, 4].forEach(function (k, i) { pluck(note(base + k), t + i * 0.06, 0.14, 1.4, sfx, 0.6, 1.0); });
      bell(note(base + 15), t + 0.2, 0.04, 1.0, 0.7);
    } else {
      pluck(note(SIZE_NOTE[size] || 12), t, 0.18, 1.1, sfx, 0.5, 1.2);
    }
  };
  S.spawn = function () { if (!ctx) return; var t = T(); bubble(t, 0.05, 0.9); bubble(t + 0.09, 0.04, 1.2); };
  S.koi = function () { if (!ctx) return; plop(T(), 0.08, 0.9); };
  S.finale = function () {
    if (!ctx) return; var t = T() + 0.3;
    bgmDuck(0.40, 6.0);
    pad([note(5), note(7), note(9), note(11)], t, 7, 0.12);
    for (var i = 0; i < 20; i++) bell(note(12 + (i * 3) % 13), t + 0.3 + i * 0.12, 0.04, 2.0, 0.9);
  };

  // ---- Lyria 4 参照生成 BGM（追加レイヤー。既存の合成音は変更しない） ----
  // 音量階層は効果音＞BGM。バス上限は BIBLE の目安（昼の池 0.100／夕焼け 0.095／夜 0.090）。
  // 場面切替は BIBLE のステージ定義（0–2＝昼の池、3＝夕焼け、4＝夜）で 3.0 秒クロスフェード。
  // ループ点は mp3 デコード波形の実測で静かな窓に置いた
  // （昼の池 8.5/72.0、夕焼け 8.5/175.0、夜 4.0/92.0）。
  // イベントダッキング：bloom ×0.55／merge ×0.50／stageUp ×0.45／finale ×0.40、
  // 期限切れは S.update（毎フレーム）からの bgmTick で自己回復する。
  var BGM = {
    bus: null, bufs: {}, gains: {}, started: {},
    mode: 'normal',
    base: { normal: 0.100, sunset: 0.095, night: 0.090 },
    loop: { normal: [8.5, 71.999], sunset: [8.5, 175.0], night: [4.0, 92.0] },
    temp: [], lastTick: 0
  };
  var BGM_NAMES = ['normal', 'sunset', 'night'];
  function bgmModeForStage(s) { return s >= 4 ? 'night' : (s === 3 ? 'sunset' : 'normal'); }
  function bgmInit() {
    if (BGM.bus || !ctx) return;
    BGM.bus = ctx.createGain();
    BGM.bus.gain.value = 1.0;
    BGM.bus.connect(master);
    BGM.mode = bgmModeForStage(stage);
    bgmLoad('normal', 'audio/bgm_normal.mp3');
    bgmLoad('sunset', 'audio/bgm_sunset.mp3');
    bgmLoad('night', 'audio/bgm_night.mp3');
  }
  function bgmLoad(name, url) {
    fetch(url).then(function (r) { return r.arrayBuffer(); }).then(function (b) { return ctx.decodeAudioData(b); })
      .then(function (buf) { BGM.bufs[name] = buf; bgmStart(name); }).catch(function () { });
  }
  function bgmStart(name) {
    if (BGM.started[name] || !BGM.bufs[name] || !ctx || !BGM.bus) return;
    BGM.started[name] = true;
    var s = ctx.createBufferSource();
    s.buffer = BGM.bufs[name];
    s.loop = true;
    s.loopStart = BGM.loop[name][0];
    s.loopEnd = BGM.loop[name][1];
    var g = ctx.createGain();
    g.gain.value = 0.0001;
    s.connect(g); g.connect(BGM.bus);
    s.start(0, 0);
    BGM.gains[name] = g;
    if (name === BGM.mode) {
      var t = ctx.currentTime;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(BGM.base[name], t + 1.8);
    }
  }
  function bgmSetStage(s) {
    var mode = bgmModeForStage(s);
    if (BGM.mode === mode) { BGM.mode = mode; return; }
    BGM.mode = mode;
    if (!ctx || !BGM.bus) return;
    var t = ctx.currentTime;
    BGM_NAMES.forEach(function (name) {
      var g = BGM.gains[name];
      if (!g) return;
      var target = name === mode ? BGM.base[name] : 0.0001;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
      g.gain.exponentialRampToValueAtTime(target, t + 3.0);
    });
  }
  function bgmApplyDuck(rampSec) {
    if (!BGM.bus || !ctx) return;
    var t = ctx.currentTime;
    var target = 1.0;
    for (var i = BGM.temp.length - 1; i >= 0; i--) {
      if (BGM.temp[i].until <= t) BGM.temp.splice(i, 1);
      else target = Math.min(target, BGM.temp[i].level);
    }
    BGM.bus.gain.cancelScheduledValues(t);
    BGM.bus.gain.setValueAtTime(Math.max(0.0001, BGM.bus.gain.value), t);
    BGM.bus.gain.exponentialRampToValueAtTime(Math.max(0.0001, target), t + Math.max(0.01, rampSec || 0.15));
  }
  function bgmDuck(level, durSec) {
    if (!BGM.bus || !ctx) return;
    BGM.temp.push({ level: level, until: ctx.currentTime + durSec });
    bgmApplyDuck(0.15);
  }
  function bgmTick() {
    if (!ctx || !BGM.bus) return;
    var t = ctx.currentTime;
    if (t - BGM.lastTick < 0.2) return;
    BGM.lastTick = t;
    // ダッキングの自己回復（期限切れ掃除と目標値への再ランプ）
    var target = 1.0, dirty = false;
    for (var i = BGM.temp.length - 1; i >= 0; i--) {
      if (BGM.temp[i].until <= t) { BGM.temp.splice(i, 1); dirty = true; }
      else target = Math.min(target, BGM.temp[i].level);
    }
    if (dirty || Math.abs(BGM.bus.gain.value - target) > 0.01) bgmApplyDuck(0.4);
  }
  // 検証用：現在の BGM 状態を返す
  S.bgmDebug = function () {
    var o = { stage: stage, mode: BGM.mode, loaded: {}, started: {}, gains: {} };
    BGM_NAMES.forEach(function (name) {
      o.loaded[name] = !!BGM.bufs[name];
      o.started[name] = !!BGM.started[name];
      o.gains[name] = BGM.gains[name] ? +BGM.gains[name].gain.value.toFixed(4) : null;
    });
    o.duck = BGM.bus ? +BGM.bus.gain.value.toFixed(3) : null;
    return o;
  };
  return S;
})();
