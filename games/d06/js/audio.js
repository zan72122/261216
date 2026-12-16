'use strict';
// やさしい音（WebAudio 合成）。最初のタップで初期化。
const SND = (() => {
  let ctx = null, master = null, noiseBuf = null;
  let lastPlay = {};
  // ---- Lyria 4 生成音源（追加レイヤー。既存の合成音は変更しない） ----
  let L = null, bgmStarted = false, shopMode = false, lastButter = 0;
  function lLoad(name) {
    return fetch('audio/' + name + '.mp3')
      .then((r) => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); })
      .then((ab) => ctx.decodeAudioData(ab));
  }
  function setMusic(b, s, tau) {
    if (!L) return;
    L.bgmLevel = b; L.sceneLevel = s;
    const t = ctx.currentTime;
    L.bgmGain.gain.setTargetAtTime(b * L.tempMult, t, tau);
    L.sceneGain.gain.setTargetAtTime(s * L.tempMult, t, tau);
  }
  function tempDuck(mult, dur, tau, upTau) {
    if (!L) return;
    L.tempMult = mult;
    const t = ctx.currentTime;
    L.bgmGain.gain.setTargetAtTime(L.bgmLevel * mult, t, tau || 0.05);
    L.sceneGain.gain.setTargetAtTime(L.sceneLevel * mult, t, tau || 0.05);
    clearTimeout(L.tempTimer);
    L.tempTimer = setTimeout(() => {
      if (!L) return;
      L.tempMult = 1;
      const tt = ctx.currentTime;
      L.bgmGain.gain.setTargetAtTime(L.bgmLevel, tt, upTau || 0.25);
      L.sceneGain.gain.setTargetAtTime(L.sceneLevel, tt, upTau || 0.25);
    }, dur * 1000);
  }

  function init() {
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.42;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass'; lp.frequency.value = 7000;
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -20; comp.ratio.value = 3;
        master.connect(lp); lp.connect(comp); comp.connect(ctx.destination);
        const len = ctx.sampleRate * 2;
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        let b = 0;
        for (let i = 0; i < len; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = (Math.random() * 2 - 1) * 0.6 + b * 2.5; }
        // iOS のロック解除用に無音を鳴らす
        const s = ctx.createBufferSource();
        s.buffer = ctx.createBuffer(1, 1, 22050);
        s.connect(ctx.destination); s.start(0);
      }
      if (ctx.state !== 'running') ctx.resume();
      startLyria();
    } catch (e) { /* 音なしで続行 */ }
  }
  function startLyria() {
    if (bgmStarted || !ctx) return;
    bgmStarted = true;
    L = { tempMult: 1, bgmLevel: 0, sceneLevel: 0, bgmGain: ctx.createGain(), sceneGain: ctx.createGain(), sfx1Gain: ctx.createGain(), sfx2Gain: ctx.createGain() };
    L.bgmGain.gain.value = 0; L.sceneGain.gain.value = 0;
    L.sfx1Gain.gain.value = 0.112; L.sfx2Gain.gain.value = 0.089;
    L.bgmGain.connect(master); L.sceneGain.connect(master); L.sfx1Gain.connect(master); L.sfx2Gain.connect(master);
    lLoad('d06_bgm').then((buf) => {
      L.bgmBuf = buf;
      const s = ctx.createBufferSource();
      s.buffer = buf; s.loop = true; s.loopStart = 0; s.loopEnd = 63.25;
      s.connect(L.bgmGain); s.start(ctx.currentTime + 0.05);
      L.bgmSrc = s;
      setMusic(0.112, 0, 2.2);
    }).catch(() => {});
    lLoad('d06_scene').then((buf) => { L.sceneBuf = buf; }).catch(() => {});
    lLoad('d06_sfx1').then((buf) => { L.sfx1Buf = buf; }).catch(() => {});
    lLoad('d06_sfx2').then((buf) => { L.sfx2Buf = buf; }).catch(() => {});
  }
  const ready = () => ctx && ctx.state === 'running';
  // 同じ音の鳴りすぎを防ぐ
  function gate(name, ms) {
    const t = performance.now();
    if (lastPlay[name] && t - lastPlay[name] < ms) return false;
    lastPlay[name] = t;
    return true;
  }

  function env(g, t0, a, peak, dur) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  }
  function tone(f0, f1, dur, peak, type, delay, attack) {
    if (!ready()) return;
    const t0 = ctx.currentTime + (delay || 0);
    const o = ctx.createOscillator();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = ctx.createGain();
    env(g, t0, attack || 0.01, peak, dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  function noise(dur, peak, ftype, f0, f1, q, delay, attack) {
    if (!ready()) return;
    const t0 = ctx.currentTime + (delay || 0);
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = ftype; f.Q.value = q || 1;
    f.frequency.setValueAtTime(f0, t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
    const g = ctx.createGain();
    env(g, t0, attack || 0.02, peak, dur);
    s.connect(f); f.connect(g); g.connect(master);
    const off = Math.random() * Math.max(0, 1.9 - dur);
    s.start(t0, off); s.stop(t0 + dur + 0.05);
  }

  return {
    init,
    // むにゅっ（押し込み）
    squish() {
      if (!gate('squish', 90)) return;
      noise(0.42, 0.09, 'bandpass', 700, 220, 1.6, 0, 0.04);
      tone(190, 110, 0.38, 0.05, 'sine', 0, 0.04);
    },
    // 深く沈んだ
    deep() {
      if (!gate('deep', 400)) return;
      tone(130, 85, 0.5, 0.05, 'sine', 0, 0.08);
      noise(0.5, 0.04, 'lowpass', 500, 160, 0.7, 0, 0.1);
    },
    // ぽよん（戻る）
    spring(depth) {
      if (!gate('spring', 120)) return;
      const f = 260 + (1 - depth) * 120;
      tone(f, f * 1.45, 0.32, 0.045, 'sine', 0.3, 0.03);
      tone(f * 2, f * 2.9, 0.22, 0.012, 'sine', 0.3, 0.03);
    },
    // ころん（器からとる）
    pick() {
      if (!gate('pick', 80)) return;
      tone(880, 760, 0.12, 0.035, 'triangle');
      tone(1180, 1000, 0.1, 0.025, 'triangle', 0.06);
    },
    // ぽこっ（具が生地にのる）
    place(kind) {
      if (!gate('place', 70)) return;
      const base = [620, 560, 470, 430, 360, 700][kind] || 520;
      tone(base, base * 0.7, 0.16, 0.06, 'sine');
      noise(0.12, 0.03, 'bandpass', 900, 400, 2.0);
    },
    // ぷちっ（発酵の泡）
    pop() {
      if (!gate('pop', 200)) return;
      tone(700, 1300, 0.06, 0.03, 'sine');
      noise(0.05, 0.015, 'highpass', 2500, 2000, 1.0);
    },
    // ぼふっ（新しい生地）
    plop() {
      noise(0.35, 0.10, 'lowpass', 600, 120, 0.8, 0, 0.01);
      tone(110, 62, 0.35, 0.09, 'sine', 0, 0.01);
    },
    // パリパリ＋ふわー（割れて湯気）
    crack() {
      for (let i = 0; i < 9; i++) {
        const d = i * 0.06 + Math.random() * 0.04;
        noise(0.05, 0.035 + Math.random() * 0.02, 'highpass', 2400 + Math.random() * 1500, 1800, 0.8, d, 0.003);
      }
      noise(1.8, 0.06, 'bandpass', 500, 1600, 0.5, 0.15, 0.6);
      const notes = [1046.5, 1318.5, 1568.0];
      notes.forEach((f, i) => {
        tone(f, f, 1.4, 0.022, 'sine', 0.45 + i * 0.16, 0.01);
        tone(f * 2, f * 2, 0.6, 0.006, 'sine', 0.45 + i * 0.16, 0.01);
      });
    },
    // ことん（棚に置く）
    shelf() {
      tone(180, 130, 0.22, 0.07, 'triangle');
      noise(0.08, 0.04, 'bandpass', 1200, 700, 2.5);
    },
    // ぽん（棚のパンにさわる）
    bounce() {
      if (!gate('bounce', 150)) return;
      tone(330, 520, 0.18, 0.045, 'sine');
    },
    // ふっ（台の粉）
    puff() {
      if (!gate('puff', 120)) return;
      noise(0.25, 0.035, 'bandpass', 1500, 600, 0.8, 0, 0.03);
    },
    // ふわっ（ちいさな湯気）
    whoosh() {
      if (!gate('whoosh', 2500)) return;
      noise(1.2, 0.018, 'bandpass', 700, 1200, 0.6, 0, 0.5);
    },
    // ---- Lyria 4 追加音源 ----
    startBgm() { startLyria(); },
    promoteToShopBgm() {
      if (!L || shopMode) return;
      if (!L.sceneBuf) { setTimeout(() => this.promoteToShopBgm(), 500); return; }
      shopMode = true;
      const s = ctx.createBufferSource();
      s.buffer = L.sceneBuf; s.loop = true; s.loopStart = 41.75; s.loopEnd = 107.43;
      s.connect(L.sceneGain); s.start(ctx.currentTime + 0.02, 41.75);
      L.sceneSrc = s;
      setMusic(0, 0.141, 1.6);
      const old = L.bgmSrc;
      if (old) setTimeout(() => { try { old.stop(); } catch (e) {} }, 6000);
    },
    butter() {
      if (!L || !L.sfx1Buf) return;
      const now = performance.now();
      if (now - lastButter < 250) return;
      lastButter = now;
      const offsets = [0, 0.95, 1.85, 2.75];
      const off = offsets[Math.floor(Math.random() * offsets.length)];
      const s = ctx.createBufferSource();
      s.buffer = L.sfx1Buf; s.connect(L.sfx1Gain);
      const t = ctx.currentTime + 0.01;
      s.start(t, off); s.stop(t + 0.95);
      tempDuck(0.79, 0.95, 0.03, 0.25);
    },
    newDough() {
      if (!L || !L.sfx2Buf || L.doughSrc) return;
      const s = ctx.createBufferSource();
      s.buffer = L.sfx2Buf; s.connect(L.sfx2Gain);
      s.onended = () => { if (L.doughSrc === s) L.doughSrc = null; };
      L.doughSrc = s;
      s.start(ctx.currentTime + 0.01);
      tempDuck(0.63, 19.92, 0.35, 0.80);
    },
    duckBgm(mult, tau) {
      if (!L) return;
      if (shopMode) setMusic(0, 0.141 * mult, tau); else setMusic(0.112 * mult, 0, tau);
    },
    suspend() { if (ctx && ctx.state === 'running') { try { ctx.suspend(); } catch (e) {} } },
    resume() { if (ctx && ctx.state !== 'running') { try { ctx.resume(); } catch (e) {} } },
    lyriaLevels() { return L ? { bgm: L.bgmGain.gain.value, scene: L.sceneGain.gain.value, started: bgmStarted, shop: shopMode } : null; },
  };
})();
