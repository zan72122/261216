/* q01 音（WebAudio で合成。音声ファイルなし） */
(function () {
  'use strict';
  const Q = window.Q;
  const A = (Q.audio = { ctx: null, master: null });

  A.unlock = function () {
    try {
      if (!A.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        A.ctx = new AC();
        const comp = A.ctx.createDynamicsCompressor();
        comp.threshold.value = -18;
        comp.ratio.value = 4;
        A.master = A.ctx.createGain();
        A.master.gain.value = 0.6;
        A.master.connect(comp);
        comp.connect(A.ctx.destination);
        const len = A.ctx.sampleRate * 2;
        A.noise = A.ctx.createBuffer(1, len, A.ctx.sampleRate);
        const d = A.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        setupLoops();
        // iOS の無音解除
        const b = A.ctx.createBuffer(1, 1, 22050);
        const s = A.ctx.createBufferSource();
        s.buffer = b;
        s.connect(A.ctx.destination);
        s.start(0);
      }
      if (A.ctx.state !== 'running') A.ctx.resume();
    } catch (e) {
      /* 音なしでも遊べる */
    }
  };

  function setupLoops() {
    const c = A.ctx;
    // 注ぐ音：ノイズ→バンドパス、ゆらぎで「とくとく」
    const src = c.createBufferSource();
    src.buffer = A.noise;
    src.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 500;
    bp.Q.value = 3;
    const g = c.createGain();
    g.gain.value = 0;
    const lfo = c.createOscillator();
    lfo.frequency.value = 6;
    const lfoG = c.createGain();
    lfoG.gain.value = 0;
    lfo.connect(lfoG);
    lfoG.connect(g.gain);
    src.connect(bp);
    bp.connect(g);
    g.connect(A.master);
    src.start();
    lfo.start();
    A.pour = { bp, g, lfo, lfoG };
    // ぷるぷるの緊張音
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = 400;
    const og = c.createGain();
    og.gain.value = 0;
    const vib = c.createOscillator();
    vib.frequency.value = 9;
    const vibG = c.createGain();
    vibG.gain.value = 18;
    vib.connect(vibG);
    vibG.connect(o.frequency);
    o.connect(og);
    og.connect(A.master);
    o.start();
    vib.start();
    A.tension = { o, og, vib };
  }

  A.setPour = function (rate, level, dome) {
    if (!A.ctx || !A.pour) return;
    const t = A.ctx.currentTime;
    const p = A.pour;
    const vol = rate > 0.02 ? 0.06 + 0.22 * Math.min(1, rate) : 0;
    p.g.gain.setTargetAtTime(vol, t, 0.05);
    p.lfoG.gain.setTargetAtTime(vol * 0.7, t, 0.05);
    p.bp.frequency.setTargetAtTime(320 + Math.min(level, 1.2) * 1150, t, 0.1);
    p.lfo.frequency.setTargetAtTime(4 + Math.min(level, 1.2) * 6, t, 0.1);
    const tv = dome > 0.02 && rate > 0.02 ? 0.025 + 0.06 * dome : 0;
    A.tension.og.gain.setTargetAtTime(tv, t, 0.08);
    A.tension.o.frequency.setTargetAtTime(520 + dome * 520, t, 0.1);
    A.tension.vib.frequency.setTargetAtTime(7 + dome * 10, t, 0.1);
  };

  function env(g, t0, a, peak, dur) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  }

  A.tone = function (freq, dur, opt) {
    if (!A.ctx) return;
    opt = opt || {};
    const c = A.ctx;
    const t0 = c.currentTime + (opt.delay || 0);
    const o = c.createOscillator();
    o.type = opt.type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (opt.to) o.frequency.exponentialRampToValueAtTime(opt.to, t0 + dur * (opt.toAt || 1));
    const g = c.createGain();
    env(g, t0, opt.attack || 0.008, opt.vol || 0.2, dur);
    o.connect(g);
    g.connect(A.master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  };

  A.noiseBurst = function (dur, opt) {
    if (!A.ctx) return;
    opt = opt || {};
    const c = A.ctx;
    const t0 = c.currentTime + (opt.delay || 0);
    const s = c.createBufferSource();
    s.buffer = A.noise;
    const f = c.createBiquadFilter();
    f.type = opt.ftype || 'lowpass';
    f.frequency.setValueAtTime(opt.freq || 1200, t0);
    if (opt.freqTo) f.frequency.exponentialRampToValueAtTime(opt.freqTo, t0 + dur);
    f.Q.value = opt.q || 1;
    const g = c.createGain();
    env(g, t0, opt.attack || 0.01, opt.vol || 0.2, dur);
    s.connect(f);
    f.connect(g);
    g.connect(A.master);
    s.start(t0, Math.random() * 1.5);
    s.stop(t0 + dur + 0.05);
  };

  const PENTA = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5, 1568.0, 1760.0, 2093.0];
  A.penta = PENTA;

  A.chime = function (level) {
    // level: 0=ふつう 1=キラキラ 2=にじ
    const seqs = [
      [0, 2, 5],
      [0, 2, 4, 5, 7],
      [0, 2, 4, 5, 7, 9, 10],
    ];
    const seq = seqs[level] || seqs[0];
    seq.forEach((n, i) => {
      A.tone(PENTA[n], 0.9, { delay: i * 0.09, vol: 0.14, type: 'sine' });
      A.tone(PENTA[n] * 2, 0.5, { delay: i * 0.09, vol: 0.04, type: 'triangle' });
    });
    if (level >= 1) A.noiseBurst(1.2, { ftype: 'highpass', freq: 6000, vol: 0.04, delay: 0.05 });
  };
  A.ting = function (freq, vol) {
    A.tone(freq, 1.1, { vol: vol || 0.12 });
    A.tone(freq * 2.76, 0.4, { vol: (vol || 0.12) * 0.25 });
  };
  A.plip = function (vol) {
    A.tone(Q.rand(900, 1500), 0.12, { to: 420, vol: vol || 0.06 });
  };
  A.splash = function (size) {
    size = size || 1;
    A.noiseBurst(0.35 + 0.2 * size, { freq: 1500, freqTo: 300, vol: 0.12 * size });
    A.tone(Q.rand(500, 700), 0.15, { to: 200, vol: 0.05 * size, delay: 0.02 });
  };
  A.boing = function () {
    A.tone(260, 0.35, { to: 520, toAt: 0.5, vol: 0.1, type: 'triangle' });
  };
  A.meow = function (p) {
    if (!A.ctx) return;
    p = p || 1;
    const c = A.ctx;
    const t0 = c.currentTime;
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(650 * p, t0);
    o.frequency.linearRampToValueAtTime(980 * p, t0 + 0.13);
    o.frequency.linearRampToValueAtTime(560 * p, t0 + 0.55);
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(1400, t0);
    f.frequency.linearRampToValueAtTime(2200, t0 + 0.15);
    f.frequency.linearRampToValueAtTime(1000, t0 + 0.55);
    f.Q.value = 4;
    const g = c.createGain();
    env(g, t0, 0.05, 0.22, 0.6);
    o.connect(f);
    f.connect(g);
    g.connect(A.master);
    o.start(t0);
    o.stop(t0 + 0.7);
  };
  A.purr = function () {
    if (!A.ctx) return;
    const c = A.ctx;
    const t0 = c.currentTime;
    const s = c.createBufferSource();
    s.buffer = A.noise;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 260;
    const g = c.createGain();
    g.gain.value = 0;
    const am = c.createOscillator();
    am.frequency.value = 23;
    const amg = c.createGain();
    amg.gain.value = 0.12;
    am.connect(amg);
    amg.connect(g.gain);
    const g2 = c.createGain();
    env(g2, t0, 0.2, 0.9, 1.6);
    s.connect(f);
    f.connect(g);
    g.connect(g2);
    g2.connect(A.master);
    s.start(t0);
    am.start(t0);
    s.stop(t0 + 1.7);
    am.stop(t0 + 1.7);
  };
  A.moo = function () {
    if (!A.ctx) return;
    const c = A.ctx;
    const t0 = c.currentTime;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(400, t0);
    f.frequency.linearRampToValueAtTime(900, t0 + 0.4);
    f.frequency.linearRampToValueAtTime(350, t0 + 1.3);
    const g = c.createGain();
    env(g, t0, 0.15, 0.3, 1.4);
    f.connect(g);
    g.connect(A.master);
    [1, 1.007].forEach((m) => {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(105 * m, t0);
      o.frequency.linearRampToValueAtTime(140 * m, t0 + 0.35);
      o.frequency.linearRampToValueAtTime(92 * m, t0 + 1.3);
      o.connect(f);
      o.start(t0);
      o.stop(t0 + 1.5);
    });
  };
  A.chirp = function () {
    for (let i = 0; i < 3; i++) A.tone(2600, 0.07, { to: 3800, vol: 0.05, delay: i * 0.11 });
  };
  A.whoosh = function () {
    A.noiseBurst(0.6, { ftype: 'bandpass', freq: 400, freqTo: 2200, q: 2, vol: 0.12, attack: 0.15 });
  };
  A.clink = function () {
    A.tone(1800, 0.2, { vol: 0.05 });
    A.tone(2700, 0.15, { vol: 0.03 });
  };
  A.pop = function () {
    A.tone(700, 0.1, { to: 1400, vol: 0.08, type: 'triangle' });
  };
})();
