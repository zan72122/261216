// やさしい音（WebAudio で合成）。最初のタッチで初期化する。
(function (G) {
  'use strict';
  const D03 = G.D03 || (G.D03 = {});
  let ctx = null, master = null, noiseBuf = null;
  let clickBudget = 0, lastT = 0;

  function init() {
    if (ctx) { if (ctx.state !== 'running') ctx.resume(); return; }
    const AC = G.AudioContext || G.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC(); } catch (e) { ctx = null; return; }
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(comp); comp.connect(ctx.destination);
    bgmBaseGain = ctx.createGain(); bgmBaseGain.gain.value = 0.0001;
    bgmDuckGain = ctx.createGain(); bgmDuckGain.gain.value = 1.0;
    bgmBaseGain.connect(bgmDuckGain); bgmDuckGain.connect(master);
    lyLoad('bgm', 'audio/d03_bgm.mp3'); lyLoad('scene', 'audio/d03_scene.mp3');
    lyLoad('sfx1', 'audio/d03_sfx1.mp3'); lyLoad('sfx2', 'audio/d03_sfx2.mp3');
    const len = ctx.sampleRate * 1;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // iOS のロック解除用の無音
    const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource();
    s.buffer = b; s.connect(ctx.destination); s.start(0);
    if (ctx.state !== 'running') ctx.resume();
  }
  function ok() { return ctx && ctx.state === 'running'; }
  function now() { return ctx.currentTime; }

  function panner(x) {
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-0.8, Math.min(0.8, x || 0)); p.connect(master); return p; }
    return master;
  }
  function env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  function tone(type, f0, f1, t, a, peak, d, pan, glide) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + (glide || a + d * 0.6));
    env(g, t, a, peak, d);
    o.connect(g); g.connect(panner(pan));
    o.start(t); o.stop(t + a + d + 0.05);
    return o;
  }
  function noise(t, dur, freq, q, peak, a, pan, f1) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); env(g, t, a || 0.002, peak, dur);
    s.connect(f); f.connect(g); g.connect(panner(pan));
    s.start(t, Math.random() * 0.6); s.stop(t + dur + 0.05);
  }

  const stats = { clicks: 0, events: 0 };
  const A = {
    stats,
    init,
    ready: ok,
    // どんぐりが ころころ当たる音（i: 0..1）
    click(intensity, pan, delay) {
      if (!ok()) return;
      stats.clicks++;
      const t = now() + (delay || 0);
      const f = 1500 + Math.random() * 2600;
      noise(t, 0.022 + Math.random() * 0.02, f, 7, 0.04 + intensity * 0.07, 0.001, pan);
      tone('sine', 900 + Math.random() * 900, 0, t, 0.002, 0.012 + intensity * 0.025, 0.05, pan);
    },
    // 当たりの強さ impact（1 サブステップあたり）から、ころころ音の数を決める
    clatter(impact, dt, pan) {
      if (!ok()) return;
      if (impact > 1.5) {
        if (!LY.clatterEntry) { LY.clatterEntry = { level: 0.65, until: Infinity, release: 0.5 }; tempDucks.push(LY.clatterEntry); applyDuck(0.12); }
      } else if (LY.clatterEntry) {
        const ci = tempDucks.indexOf(LY.clatterEntry); if (ci >= 0) tempDucks.splice(ci, 1);
        LY.clatterEntry = null; applyDuck(0.50);
      }
      const rate = Math.min(26, Math.max(0, (impact - 0.5) * 12));
      clickBudget = Math.min(3, clickBudget + rate * dt);
      while (clickBudget >= 1) {
        clickBudget -= 1;
        A.click(Math.min(1, impact / 10), (pan || 0) + (Math.random() - 0.5) * 1.2, Math.random() * 0.035);
      }
    },
    knock(pan) {
      if (!ok()) return; const t = now();
      tone('sine', 175, 160, t, 0.004, 0.22, 0.2, pan);
      tone('sine', 420, 400, t, 0.003, 0.08, 0.09, pan);
      noise(t, 0.04, 900, 1.2, 0.06, 0.001, pan);
    },
    pop(pan) {
      if (!ok()) return; const t = now();
      tone('sine', 230, 700, t, 0.01, 0.24, 0.16, pan, 0.09);
      tone('sine', 420, 980, t + 0.07, 0.01, 0.1, 0.12, pan, 0.07);
    },
    chirp(voice, pan, n) {
      if (!ok()) return; const t = now();
      const f = 820 * (voice || 1);
      const k = n || 2;
      for (let i = 0; i < k; i++) {
        const tt = t + i * 0.13;
        tone('triangle', f * (1 + i * 0.12), f * (1.28 + i * 0.12), tt, 0.012, 0.07, 0.09, pan, 0.07);
        tone('sine', f * 2 * (1 + i * 0.12), f * 2.5 * (1 + i * 0.12), tt, 0.012, 0.025, 0.07, pan, 0.07);
      }
    },
    giggle(voice, pan) {
      if (!ok()) return; const t = now();
      const f = 900 * (voice || 1);
      for (let i = 0; i < 3; i++) tone('triangle', f * (1.2 - i * 0.07), f * (1.05 - i * 0.07), t + i * 0.1, 0.01, 0.06, 0.07, pan, 0.06);
    },
    hop(pan) {
      if (!ok()) return; const t = now();
      tone('sine', 360, 860, t, 0.02, 0.12, 0.22, pan, 0.2);
    },
    land(pan) {
      if (!ok()) return; const t = now();
      tone('sine', 250, 220, t, 0.003, 0.16, 0.13, pan);
      tone('sine', 610, 580, t, 0.002, 0.05, 0.06, pan);
      noise(t, 0.03, 1400, 1.5, 0.04, 0.001, pan);
    },
    sneezePre(voice, pan) {
      if (!ok()) return; const t = now();
      noise(t, 0.28, 900, 1.4, 0.05, 0.2, pan, 1400);
      tone('sine', 520 * voice, 600 * voice, t + 0.05, 0.12, 0.025, 0.16, pan);
    },
    sneeze(voice, pan) {
      if (!ok()) return; const t = now();
      noise(t, 0.3, 3200, 1.1, 0.16, 0.004, pan, 1100);
      tone('triangle', 760 * voice, 520 * voice, t, 0.005, 0.07, 0.16, pan, 0.14);
    },
    splash(pan) {
      if (!ok()) return; const t = now();
      tone('sine', 130, 90, t, 0.005, 0.18, 0.25, pan);
      for (let i = 0; i < 12; i++) {
        const tt = t + 0.02 + Math.random() * 0.45;
        noise(tt, 0.03, 1400 + Math.random() * 2500, 6, 0.06 + Math.random() * 0.05, 0.001, pan + (Math.random() - 0.5) * 0.6);
      }
    },
    dig(pan) {
      if (!ok()) return; const t = now();
      for (let i = 0; i < 4; i++) noise(t + Math.random() * 0.25, 0.04, 800 + Math.random() * 1200, 3, 0.035, 0.002, pan);
    },
    roll(pan) {
      if (!ok()) return; const t = now();
      tone('sine', 300, 260, t, 0.004, 0.08, 0.1, pan);
      tone('sine', 260, 230, t + 0.16, 0.004, 0.08, 0.12, pan);
    },
    bubble(pan) {
      if (!ok()) return; const t = now();
      tone('sine', 1500, 1900, t, 0.002, 0.05, 0.04, pan, 0.03);
    },
    yawn(voice, pan) {
      if (!ok()) return; const t = now();
      tone('sine', 640 * voice, 380 * voice, t, 0.15, 0.03, 0.5, pan, 0.6);
    },
    chime(i, pan) {
      if (!ok()) return; const t = now();
      const notes = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66];
      const f = notes[i % notes.length];
      tone('triangle', f, 0, t, 0.006, 0.07, 0.7, pan);
      tone('sine', f * 2, 0, t, 0.004, 0.025, 0.5, pan);
    },
  };

  // ---- Lyria 4 生成音源（追加レイヤー。既存の合成音は変更しない） ----
  let bgmBaseGain = null, bgmDuckGain = null;
  const LY = { bufs: {}, bgmStarted: false, motif: null, clatterEntry: null };
  const MOTIFS = {
    squirrel: { buf: 'sfx1', off: 1.95, dur: 1.90, gain: 0.050 },
    dormouse: { buf: 'sfx1', off: 4.00, dur: 1.80, gain: 0.042 },
    mouse: { buf: 'sfx1', off: 5.95, dur: 1.85, gain: 0.038 },
    rabbit: { buf: 'sfx2', off: 11.35, dur: 1.90, gain: 0.046 },
    tanuki: { buf: 'sfx2', off: 1.50, dur: 2.00, gain: 0.042 },
    bear: { buf: 'sfx2', off: 7.50, dur: 1.95, gain: 0.048 },
  };
  function lyLoad(name, url) {
    fetch(url).then((r) => r.arrayBuffer()).then((ab) => ctx.decodeAudioData(ab))
      .then((b) => { LY.bufs[name] = b; if (name === 'bgm') lyBgmStart(); }).catch(() => {});
  }
  function lyBgmStart() {
    if (LY.bgmStarted || !LY.bufs.bgm || !ctx || !bgmBaseGain) return;
    LY.bgmStarted = true;
    const s = ctx.createBufferSource();
    s.buffer = LY.bufs.bgm;
    s.loop = true;
    s.connect(bgmBaseGain);
    s.start();
    const t = ctx.currentTime;
    bgmBaseGain.gain.setValueAtTime(0.0001, t);
    bgmBaseGain.gain.exponentialRampToValueAtTime(0.065, t + 1.8);
  }
  let eventDuck = 1.0;
  const tempDucks = [];
  function applyDuck(rampSec) {
    if (!bgmDuckGain || !ctx) return;
    const t = ctx.currentTime;
    let target = eventDuck;
    for (let i = tempDucks.length - 1; i >= 0; i--) {
      if (tempDucks[i].until <= t) tempDucks.splice(i, 1);
      else target = Math.min(target, tempDucks[i].level);
    }
    bgmDuckGain.gain.cancelScheduledValues(t);
    bgmDuckGain.gain.setValueAtTime(Math.max(0.0001, bgmDuckGain.gain.value), t);
    bgmDuckGain.gain.exponentialRampToValueAtTime(Math.max(0.0001, target), t + Math.max(0.01, rampSec || 0.15));
  }
  function tempDuck(level, attack, holdSec, release) {
    const e = { level, until: ctx.currentTime + holdSec, release: release || 0.8 };
    tempDucks.push(e);
    applyDuck(attack);
    setTimeout(() => applyDuck(e.release), holdSec * 1000 + 40);
  }
  A.setEventDuck = function (level, ramp) {
    eventDuck = level;
    applyDuck(ramp);
  };
  A.critterMotif = function (key, pan) {
    if (!ok()) return;
    const m = MOTIFS[key];
    if (!m || !LY.bufs[m.buf]) return;
    if (LY.motif) {
      const old = LY.motif; LY.motif = null;
      try {
        old.g.gain.cancelScheduledValues(now());
        old.g.gain.setTargetAtTime(0.0001, now(), 0.03);
        old.s.stop(now() + 0.12);
      } catch (e) { /* noop */ }
    }
    const t = now();
    const s = ctx.createBufferSource();
    s.buffer = LY.bufs[m.buf];
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(m.gain, t + 0.04);
    g.gain.setValueAtTime(m.gain, t + 0.55);
    g.gain.exponentialRampToValueAtTime(m.gain * 0.65, t + 0.62);
    g.gain.setValueAtTime(m.gain * 0.65, t + 0.80);
    g.gain.exponentialRampToValueAtTime(m.gain, t + 0.88);
    g.gain.setValueAtTime(m.gain, t + Math.max(0.90, m.dur - 0.30));
    g.gain.exponentialRampToValueAtTime(0.0001, t + m.dur);
    s.connect(g); g.connect(panner(pan));
    s.start(t, m.off, m.dur + 0.05);
    LY.motif = { s, g };
  };
  A.playCelebrate = function () {
    if (!ok() || !LY.bufs.scene) return;
    tempDuck(0.15, 0.18, 5.2, 2.0);
    const t = now();
    const s = ctx.createBufferSource();
    s.buffer = LY.bufs.scene;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.095, t + 0.08);
    g.gain.setValueAtTime(0.095, t + 5.95);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 6.55);
    s.connect(g); g.connect(master);
    s.start(t);
    s.stop(t + 6.6);
  };
  D03.audio = A;
})(typeof window !== 'undefined' ? window : globalThis);
