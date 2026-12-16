'use strict';
// 効果音はすべて WebAudio で合成（外部ファイルなし）
(function () {
  const PENTA = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0];
  const A = Q.Snd = {
    ac: null, out: null, noiseBuf: null, rainG: null, last: {},

    unlock() {
      try {
        if (!this.ac) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          this.ac = new AC();
          const comp = this.ac.createDynamicsCompressor();
          comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
          this.out = this.ac.createGain();
          this.out.gain.value = 0.55;
          this.out.connect(comp); comp.connect(this.ac.destination);
          const len = Math.floor(this.ac.sampleRate * 2);
          const buf = this.ac.createBuffer(1, len, this.ac.sampleRate);
          const d = buf.getChannelData(0);
          for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
          this.noiseBuf = buf;
          // 雨音ループ
          const src = this.ac.createBufferSource(); src.buffer = buf; src.loop = true;
          const f = this.ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 0.35;
          const f2 = this.ac.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 5000;
          const g = this.ac.createGain(); g.gain.value = 0;
          src.connect(f); f.connect(f2); f2.connect(g); g.connect(this.out); src.start();
          this.rainG = g;
        }
        if (this.ac.state !== 'running') this.ac.resume();
        const b = this.ac.createBuffer(1, 1, 22050);
        const s = this.ac.createBufferSource(); s.buffer = b; s.connect(this.ac.destination); s.start(0);
      } catch (e) { /* 音が出なくても遊べる */ }
    },
    ready() { return !!(this.ac && this.ac.state === 'running'); },
    gap(key, sec) {
      const t = this.ac.currentTime;
      if (this.last[key] !== undefined && t - this.last[key] < sec) return false;
      this.last[key] = t; return true;
    },
    tone(f, dur, o = {}) {
      if (!this.ready()) return;
      const type = o.type || 'sine', vol = o.vol || 0.2, at = o.at || 0, attack = o.attack || 0.008;
      const t0 = this.ac.currentTime + at;
      const osc = this.ac.createOscillator(); osc.type = type;
      osc.frequency.setValueAtTime(f, t0);
      if (o.slide) osc.frequency.exponentialRampToValueAtTime(o.slide, t0 + (o.slideT || dur));
      const g = this.ac.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(this.out);
      osc.start(t0); osc.stop(t0 + dur + 0.03);
    },
    noise(dur, o = {}) {
      if (!this.ready()) return;
      const at = o.at || 0, t0 = this.ac.currentTime + at;
      const src = this.ac.createBufferSource(); src.buffer = this.noiseBuf;
      const f = this.ac.createBiquadFilter(); f.type = o.ftype || 'bandpass';
      f.frequency.setValueAtTime(o.freq || 1000, t0); f.Q.value = o.q || 1;
      if (o.slide) f.frequency.exponentialRampToValueAtTime(o.slide, t0 + dur);
      const g = this.ac.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(o.vol || 0.2, t0 + (o.attack || 0.005));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(this.out);
      src.start(t0, Math.random() * 1.5); src.stop(t0 + dur + 0.03);
    },

    // ---- ゲーム内の音 ----
    pop(mass) {
      if (!this.ready() || !this.gap('pop', 0.05)) return;
      const base = 900 / Math.pow(Math.max(1, mass), 0.32);
      this.tone(base * 0.6, 0.16, { slide: base * 1.3, slideT: 0.1, vol: 0.28 });
      this.tone(base * 2, 0.1, { type: 'triangle', vol: 0.06, at: 0.02 });
      if (mass >= 8) this.sparkle(0.08);
    },
    thud(v) {
      if (!this.ready() || !this.gap('thud', 0.05)) return;
      this.tone(170, 0.14, { slide: 70, vol: Math.min(0.22, 0.05 + v * 0.2) });
      this.noise(0.05, { freq: 600, q: 0.8, vol: Math.min(0.06, v * 0.05) });
    },
    pick() { if (this.ready() && this.gap('pick', 0.05)) this.tone(520, 0.09, { slide: 860, vol: 0.12 }); },
    toss() { if (this.ready() && this.gap('toss', 0.08)) this.tone(700, 0.14, { slide: 380, vol: 0.08, type: 'triangle' }); },
    hop() { if (this.ready() && this.gap('hop', 0.06)) this.tone(380, 0.16, { slide: 820, slideT: 0.12, vol: 0.15 }); },
    tiny() { if (this.ready() && this.gap('tiny', 0.12)) this.tone(Q.pick(PENTA) * 1.5, 0.08, { vol: 0.035 }); },
    chomp() {
      if (!this.ready() || !this.gap('chomp', 0.07)) return;
      this.noise(0.06, { freq: 1100, q: 2.2, vol: 0.22 });
      this.noise(0.07, { freq: 800, q: 2.0, vol: 0.18, at: 0.09 });
      this.tone(260, 0.08, { slide: 170, type: 'triangle', vol: 0.06 });
    },
    sparkle(at = 0) {
      if (!this.ready() || !this.gap('spk', 0.12)) return;
      const n = [1567.98, 2093, 2637, 3136];
      for (let i = 0; i < 4; i++) this.tone(n[i], 0.22, { vol: 0.045, at: at + i * 0.055 });
    },
    sprout() {
      if (!this.ready() || !this.gap('sprout', 0.2)) return;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, 0.25, { type: 'triangle', vol: 0.09, at: i * 0.08 }));
    },
    fanfare() {
      if (!this.ready() || !this.gap('fan', 1)) return;
      [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) =>
        this.tone(f, 0.3, { type: 'triangle', vol: 0.09, at: i * 0.11 }));
    },
    happy() {
      if (!this.ready() || !this.gap('happy', 0.5)) return;
      [659.25, 783.99, 1046.5, 1318.51, 1567.98].forEach((f, i) => this.tone(f, 0.28, { vol: 0.08, at: i * 0.07 }));
    },
    rustle() {
      if (!this.ready() || !this.gap('rustle', 0.1)) return;
      this.noise(0.4, { ftype: 'highpass', freq: 2600, q: 0.5, vol: 0.1, attack: 0.04 });
    },
    squeak(kind) {
      if (!this.ready() || !this.gap('sq' + kind, 0.12)) return;
      if (kind === 'bear') { this.tone(230, 0.22, { slide: 170, type: 'triangle', vol: 0.16 }); }
      else if (kind === 'bird') { this.tone(2400, 0.07, { slide: 3400, vol: 0.08 }); this.tone(2600, 0.07, { slide: 3600, vol: 0.07, at: 0.09 }); }
      else if (kind === 'squirrel') { this.tone(1500, 0.08, { slide: 2100, vol: 0.09 }); this.tone(1700, 0.08, { slide: 2300, vol: 0.07, at: 0.1 }); }
      else { this.tone(900, 0.12, { slide: 1400, vol: 0.1 }); }
    },
    chirp() {
      if (!this.ready()) return;
      const b = 2200 + Math.random() * 1200;
      const n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) this.tone(b, 0.06, { slide: b * 1.4, vol: 0.025, at: i * 0.09 });
    },
    cricket() {
      if (!this.ready()) return;
      for (let i = 0; i < 3; i++) this.tone(4300, 0.035, { vol: 0.012, at: i * 0.06 });
    },
    drip() { if (this.ready() && this.gap('drip', 0.09)) this.tone(1200 + Math.random() * 600, 0.07, { slide: 500, vol: 0.03 }); },
    ground() { if (this.ready() && this.gap('ground', 0.08)) this.tone(Q.pick(PENTA), 0.2, { type: 'triangle', vol: 0.06 }); },
    sun() { if (this.ready() && this.gap('sun', 0.3)) [783.99, 1046.5, 1318.51].forEach((f, i) => this.tone(f, 0.35, { vol: 0.06, at: i * 0.06 })); },
    setRain(v) { if (this.rainG && this.ac) this.rainG.gain.setTargetAtTime(Math.min(0.2, v * 0.16), this.ac.currentTime, 0.6); },
  };
})();
