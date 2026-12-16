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
    bgmDuck = ctx.createGain(); bgmDuck.gain.value = 1.0;
    bgmDuck.connect(master);
    bgmLoad('normal', 'audio/bgm_normal.mp3');
    bgmLoad('contemplation', 'audio/bgm_contemplation.mp3');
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
      // ゆすりが強い間は BGM を一歩引く（BIBLE：clatter が強い間 BGM は前に出ない）
      if (impact > 1.5) {
        if (!BGM.clatterEntry) { BGM.clatterEntry = { level: 0.6, until: Infinity, release: 0.5 }; BGM.temp.push(BGM.clatterEntry); bgmApplyDuck(0.12); }
      } else if (BGM.clatterEntry) {
        const ci = BGM.temp.indexOf(BGM.clatterEntry); if (ci >= 0) BGM.temp.splice(ci, 1);
        BGM.clatterEntry = null; bgmApplyDuck(0.5);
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
      bgmTempDuck(0.56, 0.05, 0.45, 0.6); // 出現の瞬間は BGM を −5dB（BIBLE）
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
  // ---- Lyria 4 参照生成 BGM（追加レイヤー。既存の合成音は変更しない） ----
  // 通常曲（Gentle Steps／88 BPM）と眺める曲（Gentle Steps／64 BPM）の2曲を
  // クロスフェードで切り替える。場面定義は BIBLE.md：無操作が約20秒続き、
  // 縁に子が1匹以上いる時間が「眺める」。音量階層は効果音＞BGM。
  let bgmDuck = null;
  const BGM = {
    bufs: {}, started: {}, mode: 'normal', gains: {}, temp: [], clatterEntry: null,
    base: { normal: 0.065, contemplation: 0.048 }, // 現行 Lyria 配置の bgmBase 0.065 を上限目安。眺めるは一段静かに
    loop: { normal: [13.25, 133.92], contemplation: [6.75, 68.84] }, // 波形実測の静かな窓
    lastCheck: 0,
  };
  function bgmLoad(name, url) {
    fetch(url).then((r) => r.arrayBuffer()).then((ab) => ctx.decodeAudioData(ab))
      .then((b) => { BGM.bufs[name] = b; bgmStart(name); }).catch(() => {});
  }
  function bgmStart(name) {
    if (BGM.started[name] || !BGM.bufs[name] || !ctx || !bgmDuck) return;
    BGM.started[name] = true;
    const s = ctx.createBufferSource();
    s.buffer = BGM.bufs[name];
    s.loop = true;
    s.loopStart = BGM.loop[name][0];
    s.loopEnd = BGM.loop[name][1];
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    s.connect(g); g.connect(bgmDuck);
    s.start();
    BGM.gains[name] = g;
    if (name === BGM.mode) {
      const t = ctx.currentTime;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(BGM.base[name], t + 1.8);
    }
  }
  function bgmSetMode(mode, fadeSec) {
    if (BGM.mode === mode) return;
    BGM.mode = mode;
    if (!ctx) return;
    const t = ctx.currentTime, f = fadeSec || 2.5;
    for (const name of ['normal', 'contemplation']) {
      const g = BGM.gains[name];
      if (!g) continue;
      const target = name === mode ? BGM.base[name] : 0.0001;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
      g.gain.exponentialRampToValueAtTime(target, t + f);
    }
  }
  function bgmApplyDuck(rampSec) {
    if (!bgmDuck || !ctx) return;
    const t = ctx.currentTime;
    let target = 1.0;
    for (let i = BGM.temp.length - 1; i >= 0; i--) {
      if (BGM.temp[i].until <= t) BGM.temp.splice(i, 1);
      else target = Math.min(target, BGM.temp[i].level);
    }
    bgmDuck.gain.cancelScheduledValues(t);
    bgmDuck.gain.setValueAtTime(Math.max(0.0001, bgmDuck.gain.value), t);
    bgmDuck.gain.exponentialRampToValueAtTime(Math.max(0.0001, target), t + Math.max(0.01, rampSec || 0.15));
  }
  function bgmTempDuck(level, attack, holdSec, release) {
    if (!ctx || !bgmDuck) return;
    const e = { level, until: ctx.currentTime + holdSec, release: release || 0.8 };
    BGM.temp.push(e);
    bgmApplyDuck(attack);
    setTimeout(() => bgmApplyDuck(e.release), holdSec * 1000 + 40);
  }
  // game.js のメインループから毎フレーム呼ばれる場面レポーター（内部で 0.5 秒に間引き）
  A.bgmScene = function (idleSec, hasRim) {
    if (!ctx) return;
    const t = ctx.currentTime;
    if (t - BGM.lastCheck < 0.5) return;
    BGM.lastCheck = t;
    if (BGM.mode === 'normal' && idleSec >= 20 && hasRim) bgmSetMode('contemplation', 2.5);
    else if (BGM.mode === 'contemplation' && idleSec < 2) bgmSetMode('normal', 1.5);
  };
  // お祝いの間は BGM を −5dB ダッキングし、チャイム階梯を山として聞かせる（BIBLE）
  A.bgmCelebrate = function () { bgmTempDuck(0.56, 0.15, 3.4, 1.8); };
  // 検証用：現在の BGM 状態を返す
  A.bgmDebug = function () {
    const o = { mode: BGM.mode, loaded: {}, started: {}, gains: {} };
    for (const name of ['normal', 'contemplation']) {
      o.loaded[name] = !!BGM.bufs[name];
      o.started[name] = !!BGM.started[name];
      o.gains[name] = BGM.gains[name] ? +BGM.gains[name].gain.value.toFixed(4) : null;
    }
    o.duck = bgmDuck ? +bgmDuck.gain.value.toFixed(3) : null;
    return o;
  };
  D03.audio = A;
})(typeof window !== 'undefined' ? window : globalThis);
