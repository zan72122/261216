'use strict';
// やさしい音（WebAudio 合成）。最初のタップで初期化。
const SND = (() => {
  let ctx = null, master = null, noiseBuf = null;
  let lastPlay = {};

  // ---- 参照生成 BGM レイヤー（追加レイヤー。既存の合成音は変更しない） ----
  // 通常曲（パン作り）とお店の曲（棚3個以上）の2曲をクロスフェードで切り替える。
  // 音量階層は BIBLE 準拠：バス上限は通常 0.112／お店 0.141、割れの瞬間は一時ダッキング。
  let B = null, bgmStarted = false;
  const BGM_LEVEL = { normal: 0.112, shop: 0.141 };
  const BGM_LOOP = { normal: [6.0, 78.5], shop: [7.5, 98.0] };
  function bLoad(name) {
    return fetch('audio/' + name + '.mp3')
      .then((r) => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); })
      .then((ab) => ctx.decodeAudioData(ab));
  }
  function bStartTrack(key) {
    const buf = B.bufs[key];
    if (!buf) return null;
    const s = ctx.createBufferSource();
    s.buffer = buf; s.loop = true;
    s.loopStart = BGM_LOOP[key][0]; s.loopEnd = BGM_LOOP[key][1];
    s.connect(key === 'normal' ? B.normalGain : B.shopGain);
    s.start(ctx.currentTime + 0.02, BGM_LOOP[key][0]);
    return s;
  }
  function bApplyLevels(tau) {
    if (!B) return;
    const t = ctx.currentTime;
    const duck = (B.duckUntil && t < B.duckUntil) ? B.duckMult : 1;
    B.normalGain.gain.setTargetAtTime((B.scene === 'normal' ? BGM_LEVEL.normal : 0) * duck, t, tau);
    B.shopGain.gain.setTargetAtTime((B.scene === 'shop' ? BGM_LEVEL.shop : 0) * duck, t, tau);
  }
  function startBgm() {
    if (bgmStarted || !ctx) return;
    bgmStarted = true;
    B = { scene: 'normal', duckMult: 1, duckUntil: 0,
          normalGain: ctx.createGain(), shopGain: ctx.createGain(), bufs: {}, srcs: {} };
    B.normalGain.gain.value = 0; B.shopGain.gain.value = 0;
    B.normalGain.connect(master); B.shopGain.connect(master);
    bLoad('bgm_normal').then((buf) => {
      B.bufs.normal = buf;
      B.srcs.normal = bStartTrack('normal');
      bApplyLevels(2.2);
    }).catch(() => {});
    bLoad('bgm_shop').then((buf) => { B.bufs.shop = buf; }).catch(() => {});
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
      startBgm();
    } catch (e) { /* 音なしで続行 */ }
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
    // ---- 参照生成 BGM の操作（main.js から毎フレーム／イベントで呼ばれる） ----
    // 場面レポート：棚に3個以上並んだらお店の曲へ、未満なら通常曲へクロスフェード。
    // ダッキングの期限切れもここで掃除する（setTimeout に依存しない自己回復）。
    bgmScene(shop) {
      if (!B) return;
      const want = shop ? 'shop' : 'normal';
      if (want !== B.scene) {
        B.scene = want;
        if (!B.srcs[want] && B.bufs[want]) B.srcs[want] = bStartTrack(want);
        bApplyLevels(1.6);
        const oldKey = want === 'shop' ? 'normal' : 'shop';
        const old = B.srcs[oldKey];
        if (old) { B.srcs[oldKey] = null; setTimeout(() => { try { old.stop(); } catch (e) {} }, 6000); }
      } else if (B.duckUntil && ctx.currentTime >= B.duckUntil) {
        B.duckUntil = 0; bApplyLevels(0.8);
      }
    },
    // 一時ダッキング（割れの瞬間に BGM を下げ、効果音のチャイムを立てる）
    duckBgmTemp(mult, dur) {
      if (!B) return;
      B.duckMult = mult; B.duckUntil = ctx.currentTime + dur;
      bApplyLevels(0.05);
    },
    suspend() { if (ctx && ctx.state === 'running') { try { ctx.suspend(); } catch (e) {} } },
    resume() { if (ctx && ctx.state !== 'running') { try { ctx.resume(); } catch (e) {} } },
    bgmDebug() {
      if (!B) return null;
      return { started: bgmStarted, scene: B.scene,
               normal: Math.round(B.normalGain.gain.value * 10000) / 10000,
               shop: Math.round(B.shopGain.gain.value * 10000) / 10000,
               duck: (B.duckUntil && ctx.currentTime < B.duckUntil) ? B.duckMult : 1,
               loaded: Object.keys(B.bufs) };
    },
  };
})();
