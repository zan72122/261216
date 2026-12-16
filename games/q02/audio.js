// audio.js — Web Audio で作る音（さらさら・ざざー・波・風・ころん）
export class Sound {
  constructor() { this.ctx = null; this.ready = false; }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC(); } catch (e) { return; }
      this.build();
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    // iOS 用：無音を一回鳴らす
    if (!this.primed) {
      this.primed = true;
      const b = this.ctx.createBuffer(1, 1, 22050);
      const s = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.ctx.destination); s.start(0);
    }
  }

  build() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    comp.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = 0.85; this.master.connect(comp);
    const loop = (filterType, freq, q) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      src.playbackRate.value = 0.7 + Math.random() * 0.6;
      const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(0, Math.random() * 1.5);
      return { src, f, g };
    };
    this.sea = loop('lowpass', 420, 0.6);
    this.hiss = loop('bandpass', 2600, 0.5);
    this.pour = loop('bandpass', 4600, 0.9);
    this.pour2 = loop('highpass', 7000, 0.7);
    this.wind = loop('bandpass', 520, 2.5);
    this.water = loop('bandpass', 1300, 1.2);
    this.ready = true;
  }

  // 毎フレーム：つづく音の大きさ
  update(w) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    // 波：寄せる時ふくらみ、引く時しゅわしゅわ
    let rush = 0, back = 0;
    for (const wv of w.waves) {
      if (wv.t > wv.ta && wv.t < wv.ta + wv.tu) rush = Math.max(rush, (wv.big ? 1 : 0.55) * (1 - (wv.t - wv.ta) / wv.tu));
      else if (wv.t >= wv.ta + wv.tu && wv.t < wv.ta + wv.tu + wv.tb) back = Math.max(back, (wv.big ? 0.9 : 0.5) * (1 - (wv.t - wv.ta - wv.tu) / wv.tb));
      else if (wv.t <= wv.ta) rush = Math.max(rush, (wv.big ? 0.5 : 0.15) * wv.t / wv.ta);
    }
    this.sea.g.gain.setTargetAtTime(0.10 + rush * 0.55, t, 0.15);
    this.hiss.g.gain.setTargetAtTime(0.012 + back * 0.09, t, 0.2);
    // さらさら：ゆらぎのある細かい音
    const pl = Math.min(1.6, w.pourLevel);
    const jit = 0.55 + Math.random() * 0.9;
    this.pour.g.gain.setTargetAtTime(pl * 0.16 * jit, t, 0.015);
    this.pour2.g.gain.setTargetAtTime(pl * 0.05 * (0.4 + Math.random()), t, 0.01);
    this.pour.f.frequency.setTargetAtTime(3800 + Math.random() * 1800, t, 0.02);
    // 水
    const wl = Math.min(1.6, w.waterLevel);
    this.water.g.gain.setTargetAtTime(wl * 0.12 * (0.6 + Math.random() * 0.8), t, 0.02);
    // 風
    this.wind.g.gain.setTargetAtTime(w.g * 0.22, t, 0.25);
    this.wind.f.frequency.setTargetAtTime(380 + w.g * 520 + Math.sin(w.time * 1.7) * 90, t, 0.3);
  }

  burst(dur, type, f0, f1, vol, q = 0.8, attack = 0.04) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random() * 1.0); src.stop(t + dur + 0.05);
  }

  tone(freq, dur, vol, type = 'sine', delay = 0, slide = 1) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide !== 1) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  event(e) {
    if (!this.ready) return;
    const pent = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.7, 1318.5];
    const pick = () => pent[(Math.random() * pent.length) | 0];
    switch (e.type) {
      case 'avalanche': {
        const s = Math.min(1, e.size / 14);
        this.burst(0.9 + s * 0.9, 'bandpass', 2400, 700, 0.10 + s * 0.12, 0.7, 0.06);
        this.burst(0.7 + s * 0.6, 'lowpass', 900, 300, 0.05 + s * 0.05, 0.5, 0.05);
        break;
      }
      case 'crash': this.burst(1.8, 'lowpass', 1400, 300, 0.12 + Math.min(0.12, e.A * 0.05), 0.5, 0.12); break;
      case 'bigcome': this.burst(4.6, 'lowpass', 200, 700, 0.13, 0.6, 3.4); break;
      case 'bigcrash':
        this.burst(3.6, 'lowpass', 1800, 220, 0.32, 0.5, 0.08);
        this.burst(2.5, 'bandpass', 3000, 900, 0.16, 0.6, 0.1);
        for (let k = 0; k < 6; k++) this.tone(pick() * 0.5, 0.25, 0.05, 'sine', 1.2 + k * 0.25, 1.4);
        break;
      case 'gift':
        [0, 2, 4, 7].forEach((k, i) => this.tone(pent[k], 0.5, 0.09, 'triangle', 0.5 + i * 0.13));
        break;
      case 'gust': this.burst(1.4, 'bandpass', 300, 900, 0.06, 3, 0.6); break;
      case 'shell': {
        const f = pick();
        this.tone(f, 0.22, 0.16, 'triangle');
        this.tone(f * 1.5, 0.3, 0.09, 'sine', 0.07);
        break;
      }
      case 'flower': {
        const f = pick();
        this.tone(f, 0.18, 0.12, 'sine', 0, 1.25);
        this.tone(f * 2, 0.4, 0.06, 'sine', 0.05);
        this.tone(f * 3, 0.5, 0.03, 'sine', 0.1);
        break;
      }
      case 'crab': this.tone(1500, 0.06, 0.04, 'square', 0); this.tone(1700, 0.06, 0.04, 'square', 0.09); break;
      case 'crabhop': [0, 1, 2].forEach(k => this.tone(900 + k * 300, 0.08, 0.06, 'triangle', k * 0.07)); break;
      case 'drop': this.tone(500 + Math.random() * 500, 0.12, 0.05, 'sine', 0, 0.5); break;
    }
  }
}
