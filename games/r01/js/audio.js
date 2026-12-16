'use strict';
// 音：すべて WebAudio で合成（外部ファイルなし）
var Sound = (function () {
  var S = {};
  var ctx = null, master, sfx, music, amb, revIn, genDuck = null, bellBus = null;
  var started = false, stage = 0, muted = false;
  var nextBeat = 0, beat = 0, chordIdx = 0;
  var nextBird = 0, nextTrickle = 0, nextCricket = 0;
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
    music = ctx.createGain(); music.gain.value = 0.32;
    genDuck = ctx.createGain(); genDuck.gain.value = 1;
    music.connect(genDuck); genDuck.connect(master);
    amb = ctx.createGain(); amb.gain.value = 0.0; amb.connect(master);
    noiseBuf = makeNoise(2.0, false);
    startWater();
  };

  S.unlock = function () {
    if (!ctx) S.init();
    if (!ctx) return;
    if (ctx.state !== 'running') { try { ctx.resume(); } catch (e) { } }
    if (!started) {
      started = true;
      var b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource();
      s.buffer = b; s.connect(ctx.destination); s.start(0);
      nextBeat = ctx.currentTime + 0.4;
      nextBird = ctx.currentTime + 3;
      nextTrickle = ctx.currentTime + 1;
      nextCricket = ctx.currentTime + 1;
      amb.gain.setTargetAtTime(1.0, ctx.currentTime, 1.5);
      S.startLyria();
    }
  };
  S.setBellBus = function (node) { bellBus = node; };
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
    m.connect(mg); mg.connect(c.frequency); c.connect(g); g.connect(bellBus || sfx);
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
  function chirp(t, vol) {
    if (!ctx) return;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    var n = 2 + Math.floor(Math.random() * 4), base = 2600 + Math.random() * 1400;
    g.gain.setValueAtTime(0.0001, t);
    for (var i = 0; i < n; i++) {
      var tt = t + i * 0.11;
      o.frequency.setValueAtTime(base, tt);
      o.frequency.exponentialRampToValueAtTime(base * 1.45, tt + 0.05);
      g.gain.setValueAtTime(0.0001, tt);
      g.gain.exponentialRampToValueAtTime(vol, tt + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.07);
    }
    var p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (p) { p.pan.value = Math.random() * 1.6 - 0.8; o.connect(g); g.connect(p); p.connect(amb); }
    else { o.connect(g); g.connect(amb); }
    var w = ctx.createGain(); w.gain.value = 0.5; g.connect(w); w.connect(revIn);
    o.start(t); o.stop(t + n * 0.11 + 0.1);
  }
  function cricket(t, vol) {
    if (!ctx) return;
    var o = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.type = 'sine'; o.frequency.value = 4300 + Math.random() * 500;
    lfo.type = 'square'; lfo.frequency.value = 28; lg.gain.value = vol * 0.5;
    lfo.connect(lg); lg.connect(g.gain);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol * 0.5, t + 0.05);
    g.gain.linearRampToValueAtTime(0.0001, t + 0.45);
    o.connect(g); g.connect(amb);
    o.start(t); lfo.start(t); o.stop(t + 0.5); lfo.stop(t + 0.5);
  }

  // ---- 池の水音（ずっと鳴っている） ----
  var waterFilter = null;
  function startWater() {
    var b = makeNoise(4.0, true);
    var src = ctx.createBufferSource(); src.buffer = b; src.loop = true;
    waterFilter = ctx.createBiquadFilter(); waterFilter.type = 'lowpass'; waterFilter.frequency.value = 520;
    var g = ctx.createGain(); g.gain.value = 0.10;
    src.connect(waterFilter); waterFilter.connect(g); g.connect(amb);
    var lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 0.07; lg.gain.value = 180;
    lfo.connect(lg); lg.connect(waterFilter.frequency);
    src.start(); lfo.start();
  }

  // ---- 音楽（ゆっくり、ペンタトニックで自動演奏） ----
  var CHORDS = [[0, 2, 4], [4, 0, 2], [1, 4, 6], [3, 1, 4]]; // C / Am / D-A / G 風
  var STAGE_MUSIC = [
    { beat: 0.72, p: 0.34, lo: 7, hi: 14, vol: 0.20 },  // 朝もや
    { beat: 0.56, p: 0.52, lo: 8, hi: 16, vol: 0.22 },  // 日の出
    { beat: 0.50, p: 0.58, lo: 8, hi: 17, vol: 0.22 },  // 昼
    { beat: 0.62, p: 0.46, lo: 6, hi: 14, vol: 0.21 },  // 夕焼け
    { beat: 0.78, p: 0.36, lo: 6, hi: 13, vol: 0.19 }   // 夜
  ];
  S.update = function () {
    if (!ctx || !started || ctx.state !== 'running') return;
    var now = ctx.currentTime;
    var sm = STAGE_MUSIC[stage] || STAGE_MUSIC[0];
    if (nextBeat < now - 0.5) nextBeat = now + 0.05; // しばらく止まっていたら まとめて鳴らさない
    while (nextBeat < now + 0.25) {
      var t = nextBeat;
      if (beat % 8 === 0) {
        chordIdx = (beat / 8) % CHORDS.length;
        var ch = CHORDS[chordIdx];
        pluck(note(ch[0] + 0) * 0.5, t, sm.vol * 0.55, 2.6, music, 0.4, 0.6);
        pad([note(ch[0] + 5) * 0.5, note(ch[1] + 5) * 0.5, note(ch[2] + 5) * 0.5], t, sm.beat * 8, 0.022, music);
      }
      if (Math.random() < sm.p) {
        var cc = CHORDS[chordIdx];
        var deg = Math.random() < 0.7 ? cc[Math.floor(Math.random() * 3)] : Math.floor(Math.random() * 5);
        var oct = sm.lo + Math.floor(Math.random() * (sm.hi - sm.lo));
        var idx = Math.floor(oct / 5) * 5 + (deg % 5);
        if (idx < sm.lo) idx += 5; if (idx > sm.hi) idx -= 5;
        if (stage === 4) bell(note(idx), t + Math.random() * 0.03, sm.vol * 0.35, 1.6, 0.8);
        else pluck(note(idx), t + Math.random() * 0.03, sm.vol * (0.6 + Math.random() * 0.4), 1.8, music, 0.55, 1);
      }
      beat++;
      nextBeat += sm.beat;
    }
    // 環境音
    if (stage >= 1 && stage <= 3 && now > nextBird) {
      chirp(now + 0.05, 0.035 + Math.random() * 0.02);
      nextBird = now + 4 + Math.random() * 7;
    }
    if (stage === 4 && now > nextCricket) {
      cricket(now + 0.05, 0.02);
      nextCricket = now + 0.8 + Math.random() * 1.6;
    }
    if (now > nextTrickle) {
      plop(now + 0.02, 0.012 + Math.random() * 0.01, 1.6 + Math.random() * 0.8);
      nextTrickle = now + 1.2 + Math.random() * 3.5;
    }
  };
  S.setStage = function (s) { stage = s; };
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
    [10, 12, 14, 15, 17, 19].forEach(function (n, i) { pluck(note(n), t + i * 0.075, 0.16, 1.6, sfx, 0.6, 1.1); });
    [20, 22, 24, 22, 25].forEach(function (n, i) { bell(note(n), t + 0.35 + i * 0.07, 0.045, 1.2, 0.7); });
    pad([note(10), note(12), note(14)], t, 2.4, 0.05);
  };
  S.merge = function (tier) {
    if (!ctx) return; var t = T();
    whoosh(t, 0.7, 0.12, 250, 3200);
    for (var i = 0; i < 9; i++) pluck(note(7 + i + tier), t + 0.08 + i * 0.055, 0.14, 1.4, sfx, 0.6, 1.1);
    var r = 5 + tier;
    pad([note(r), note(r + 2), note(r + 4), note(r + 5)], t + 0.45, 3.2, 0.08);
    [r + 15, r + 17, r + 19].forEach(function (n, i) { bell(note(n), t + 0.6 + i * 0.1, 0.05, 1.8, 0.8); });
    plop(t + 0.5, 0.16, 0.6);
  };
  S.stageUp = function (s) {
    if (!ctx) return; var t = T() + 0.2;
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
    pad([note(5), note(7), note(9), note(11)], t, 7, 0.12);
    for (var i = 0; i < 20; i++) bell(note(12 + (i * 3) % 13), t + 0.3 + i * 0.12, 0.04, 2.0, 0.9);
  };

  // ---- Lyria 4 生成音源（追加レイヤー。生成音楽は常時BGMとして維持し、追加音源は行事のときだけ鳴る） ----
  var LYR = { started: false, finGain: null, birdGain: null, duck: null, buf: {}, src: {} };
  function lLoad(name, key) {
    fetch('audio/' + name + '.mp3')
      .then(function (r) { if (!r.ok) throw new Error(name); return r.arrayBuffer(); })
      .then(function (ab) { return ctx.decodeAudioData(ab); })
      .then(function (buf) { LYR.buf[key] = buf; })
      .catch(function () {});
  }
  S.startLyria = function () {
    if (LYR.started || !ctx) return;
    LYR.started = true;
    LYR.finGain = ctx.createGain(); LYR.finGain.gain.value = 0.100; LYR.finGain.connect(master);
    var finWet = ctx.createGain(); finWet.gain.value = 0.35; LYR.finGain.connect(finWet); finWet.connect(revIn);
    LYR.birdGain = ctx.createGain(); LYR.birdGain.gain.value = 0.112; LYR.birdGain.connect(master);
    var birdWet = ctx.createGain(); birdWet.gain.value = 0.30; LYR.birdGain.connect(birdWet); birdWet.connect(revIn);
    LYR.duck = ctx.createGain(); LYR.duck.gain.value = 0.126; LYR.duck.connect(master);
    S.setBellBus(LYR.duck);
    lLoad('r01_scene', 'scene');
    lLoad('r01_sfx1', 'sfx1');
    lLoad('r01_sfx2', 'sfx2');
  };
  function duckGen(mult, down, hold, up) {
    if (!genDuck || !ctx) return;
    var g = genDuck.gain, t = ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(mult, t + down);
    g.setValueAtTime(mult, t + down + hold);
    g.linearRampToValueAtTime(1, t + down + hold + up);
  }
  // フィナーレ専用曲（夜ステージ到達時）＋低音ロングトーン
  S.playFinale = function () {
    if (!ctx || !LYR.buf.scene || LYR.src.scene) return;
    duckGen(0.28, 0.6, 11.5, 2.5);
    var s = ctx.createBufferSource(); s.buffer = LYR.buf.scene; s.connect(LYR.finGain);
    s.onended = function () { if (LYR.src.scene === s) LYR.src.scene = null; };
    LYR.src.scene = s; s.start(ctx.currentTime + 0.05);
    if (LYR.buf.sfx2) {
      var s2 = ctx.createBufferSource(); s2.buffer = LYR.buf.sfx2; s2.connect(LYR.finGain);
      s2.start(ctx.currentTime + 0.05 + 3.0);
    }
  };
  // 夜明けの鳥の合唱（stage 0→1）
  S.dawnBirds = function () {
    if (!ctx || !LYR.buf.sfx1 || LYR.src.sfx1) return;
    duckGen(0.35, 0.4, 3.0, 1.2);
    var s = ctx.createBufferSource(); s.buffer = LYR.buf.sfx1; s.connect(LYR.birdGain);
    s.onended = function () { if (LYR.src.sfx1 === s) LYR.src.sfx1 = null; };
    LYR.src.sfx1 = s; s.start(ctx.currentTime + 0.05);
  };
  S.lyriaState = function () { return { started: LYR.started, genDuck: genDuck ? genDuck.gain.value : null, fin: LYR.finGain ? LYR.finGain.gain.value : null, bird: LYR.birdGain ? LYR.birdGain.gain.value : null }; };
  return S;
})();
