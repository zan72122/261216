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
          this.initMusic();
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
      this._evDuck(0.55, 0.05, 0.6, 0.8);
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, 0.25, { type: 'triangle', vol: 0.09, at: i * 0.08 }));
    },
    fanfare() {
      if (!this.ready() || !this.gap('fan', 1)) return;
      [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) =>
        this.tone(f, 0.3, { type: 'triangle', vol: 0.09, at: i * 0.11 }));
    },
    happy() {
      if (!this.ready() || !this.gap('happy', 0.5)) return;
      this._evDuck(0.30, 0.05, 1.0, 1.2);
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
    sun() { if (this.ready() && this.gap('sun', 0.3)) { this._evDuck(0.55, 0.05, 0.6, 0.8); [783.99, 1046.5, 1318.51].forEach((f, i) => this.tone(f, 0.35, { vol: 0.06, at: i * 0.06 })); } },
    setRain(v) {
      if (this.rainG && this.ac) this.rainG.gain.setTargetAtTime(Math.min(0.2, v * 0.16), this.ac.currentTime, 0.6);
      // Lyria: 雨ダッキング（rainV は呼び出し側で max(rainAmt, local*0.6) 済み）
      if (this.wDuckG && this.ac) this.wDuckG.gain.setTargetAtTime(1 - 0.5 * Math.min(1, v), this.ac.currentTime, 0.6);
    },

    // ---- Lyria 4 追加音源（DESIGN_q03）: 既存 out/comp には触れず musicBus から destination へ並列接続 ----
    initMusic() {
      if (this._mReady || !this.ac) return;
      this._mReady = true;
      const ac = this.ac;
      const g = (v) => { const n = ac.createGain(); n.gain.value = v; return n; };
      this.musicBus = g(1); this.musicBus.connect(ac.destination);
      this.evDuckG = g(1); this.evDuckG.connect(this.musicBus);
      this.wDuckG = g(1); this.wDuckG.connect(this.evDuckG);
      this.xDay = g(1); this.xDay.connect(this.wDuckG);
      this.xNight = g(0); this.xNight.connect(this.wDuckG);
      this.bgmFade = g(0); this.bgmFade.connect(this.xDay);
      this.sceneFade = g(0); this.sceneFade.connect(this.xNight);
      this.sfx1G = g(0.165); this.sfx1G.connect(this.musicBus);
      this.sfx2G = g(0.155); this.sfx2G.connect(this.musicBus);
      this._mBuf = {}; this._mNight = false; this._sfx1Until = 0; this._sfx1Cool = 0; this._ev = [];
      const files = { bgm: 'audio/q03_bgm.mp3', scene: 'audio/q03_scene.mp3', sfx1: 'audio/q03_sfx1.mp3', sfx2: 'audio/q03_sfx2.mp3' };
      for (const k in files) {
        fetch(files[k]).then(r => r.arrayBuffer()).then(ab => ac.decodeAudioData(ab)).then(buf => {
          this._mBuf[k] = buf;
          if (k === 'bgm') this._startBgm();
          if (k === 'scene' && this._mNight) this._startScene();
        }).catch(() => {});
      }
    },
    _startBgm() {
      if (this._bgmSrc || !this._mBuf.bgm) return;
      const s = this.ac.createBufferSource();
      s.buffer = this._mBuf.bgm; s.loop = true; s.connect(this.bgmFade); s.start();
      this._bgmSrc = s;
      if (!this._mNight) this.bgmFade.gain.setTargetAtTime(0.095, this.ac.currentTime, 0.67);
    },
    _startScene() {
      if (!this._mBuf.scene) return;
      if (this._sceneSrc) { try { this._sceneSrc.stop(); } catch (e) {} this._sceneSrc = null; }
      const s = this.ac.createBufferSource();
      s.buffer = this._mBuf.scene; s.loop = true; s.connect(this.sceneFade); s.start();
      this._sceneSrc = s;
      if (this._mNight) this.sceneFade.gain.setTargetAtTime(0.075, this.ac.currentTime, 1.17);
    },
    _evDuck(val, att, hold, rel) {
      if (!this._mReady) return;
      this._ev.push({ val, until: this.ac.currentTime + hold, rel, att });
      this._applyEv();
      setTimeout(() => this._applyEv(), (hold + rel * 4 + 0.1) * 1000);
    },
    _applyEv() {
      if (!this.evDuckG) return;
      const now = this.ac.currentTime;
      this._ev = this._ev.filter(e => now < e.until + e.rel * 4);
      let target = 1, tau = 0.4;
      for (const e of this._ev) if (now < e.until && e.val < target) { target = e.val; tau = Math.max(0.01, e.att / 3); }
      if (target === 1) { let rel = 1.2; for (const e of this._ev) rel = Math.max(rel, e.rel); tau = rel / 3; }
      this.evDuckG.gain.setTargetAtTime(target, now, tau);
    },
    updateNight(night) {
      if (!this._mReady) return;
      const now = this.ac.currentTime;
      if (!this._mNight && night >= 0.55) {
        this._mNight = true;
        this.xDay.gain.setTargetAtTime(0, now, 1.17);
        this.xNight.gain.setTargetAtTime(1, now, 1.17);
        this._startScene();
      } else if (this._mNight && night <= 0.45) {
        this._mNight = false;
        this.xDay.gain.setTargetAtTime(1, now, 1.17);
        this.xNight.gain.setTargetAtTime(0, now, 1.17);
        if (this._sceneSrc) { const s = this._sceneSrc; this._sceneSrc = null; try { s.stop(now + 4); } catch (e) {} }
      }
    },
    playSfx1() {
      if (!this._mReady || !this._mBuf.sfx1) return;
      const now = this.ac.currentTime;
      if (now < this._sfx1Cool) return; // 12秒クールダウン
      this._sfx1Cool = now + 12.0;
      const fg = this.ac.createGain(); fg.gain.value = 1; fg.connect(this.sfx1G);
      const s = this.ac.createBufferSource(); s.buffer = this._mBuf.sfx1; s.connect(fg);
      s.start(now + 0.80); // 既存 fanfare の合図を先に聴かせる
      this._sfx1Src = s; this._sfx1Fade = fg; this._sfx1Until = now + 0.80 + 11.45;
      this._evDuck(0.22, 0.05, 8.8, 2.0);
    },
    stopSfx1Early() {
      if (this._sfx1Fade && this.ac) {
        const now = this.ac.currentTime;
        this._sfx1Fade.gain.cancelScheduledValues(now);
        this._sfx1Fade.gain.setTargetAtTime(0, now, 0.12); // 約0.35秒で消す
        if (this._sfx1Src) { try { this._sfx1Src.stop(now + 0.5); } catch (e) {} }
        this._sfx1Until = 0;
      }
    },
    playSfx2(delay) {
      if (!this._mReady || !this._mBuf.sfx2) return;
      const now = this.ac.currentTime;
      if (now < this._sfx1Until) return; // sfx1 再生中は見送る
      const s = this.ac.createBufferSource(); s.buffer = this._mBuf.sfx2; s.connect(this.sfx2G);
      s.start(now + (delay || 0));
      this._evDuck(0.25, 0.20, 6.2, 2.0);
    },
  };
})();
