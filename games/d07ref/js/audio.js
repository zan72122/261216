'use strict';
/* やさしい音：波のざわめき、砂鉄のしゃらしゃら、山を落とすさらさら */
const Snd = (() => {
  let ctx = null, out = null, ok = false;
  let surfG, surfF, hissG, tickBus, noise;
  let surfEnv = 0, lastTick = 0, lastUpd = 0;

  function init() {
    if (ctx) {
      if (ctx.state !== 'running') { try { ctx.resume(); } catch (e) { /* noop */ } }
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC(); } catch (e) { ctx = null; return; }
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 4;
    comp.attack.value = 0.01; comp.release.value = 0.3;
    comp.connect(ctx.destination);
    out = ctx.createGain();
    out.gain.value = 0;
    out.gain.setTargetAtTime(0.55, ctx.currentTime, 0.8);
    out.connect(comp);

    const sr = ctx.sampleRate, n = Math.floor(sr * 4);
    const wb = ctx.createBuffer(1, n, sr), bb = ctx.createBuffer(1, n, sr);
    const w = wb.getChannelData(0), b = bb.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) {
      const v = Math.random() * 2 - 1;
      w[i] = v;
      last = (last + 0.02 * v) / 1.02;
      b[i] = last * 3.5;
    }
    // ループのつなぎ目をなめらかに
    const fade = Math.floor(sr * 0.05);
    for (let i = 0; i < fade; i++) {
      const a = i / fade;
      w[n - fade + i] = w[n - fade + i] * (1 - a) + w[i] * a;
      b[n - fade + i] = b[n - fade + i] * (1 - a) + b[i] * a;
    }
    noise = wb;

    const s1 = ctx.createBufferSource(); s1.buffer = bb; s1.loop = true;
    surfF = ctx.createBiquadFilter(); surfF.type = 'lowpass'; surfF.frequency.value = 380; surfF.Q.value = 0.3;
    surfG = ctx.createGain(); surfG.gain.value = 0;
    s1.connect(surfF); surfF.connect(surfG); surfG.connect(out); s1.start();

    const s2 = ctx.createBufferSource(); s2.buffer = wb; s2.loop = true;
    const hf = ctx.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 2300; hf.Q.value = 0.5;
    const hl = ctx.createBiquadFilter(); hl.type = 'lowpass'; hl.frequency.value = 5000;
    hissG = ctx.createGain(); hissG.gain.value = 0;
    s2.connect(hf); hf.connect(hl); hl.connect(hissG); hissG.connect(out); s2.start(0, 1.7);

    tickBus = ctx.createBiquadFilter(); tickBus.type = 'bandpass'; tickBus.frequency.value = 4800; tickBus.Q.value = 0.9;
    const tl = ctx.createBiquadFilter(); tl.type = 'lowpass'; tl.frequency.value = 7500;
    tickBus.connect(tl); tl.connect(out);

    // iOS のロック解除用に無音を鳴らす
    const sb = ctx.createBufferSource(); sb.buffer = ctx.createBuffer(1, 1, sr); sb.connect(out); sb.start();
    ok = true;
    bgmInit();
    if (ctx.state !== 'running') { try { ctx.resume(); } catch (e) { /* noop */ } }
  }

  function waves(land, swash, dt) {
    if (!ok) return;
    surfEnv = Math.max(surfEnv * Math.exp(-dt / 2.4), land);
    const t = ctx.currentTime;
    if (t - lastUpd < 0.06) return;
    lastUpd = t;
    surfG.gain.setTargetAtTime(0.06 + 0.17 * surfEnv, t, 0.25);
    surfF.frequency.setTargetAtTime(280 + 520 * surfEnv, t, 0.3);
    hissG.gain.setTargetAtTime(0.008 + 0.05 * swash, t, 0.3);
  }

  function tick(strength) {
    if (!ok) return;
    const t = ctx.currentTime;
    if (t - lastTick < 0.022) return;
    lastTick = t;
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.playbackRate.value = 0.7 + Math.random() * 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.06 * strength, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0004, t + 0.035);
    s.connect(g); g.connect(tickBus);
    s.start(t, Math.random() * 3, 0.05);
  }

  function pour(v) {
    if (!ok) return;
    const t = ctx.currentTime;
    v = Math.min(1, v);
    const s = ctx.createBufferSource(); s.buffer = noise;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1300; f.Q.value = 0.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.11 * v, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.75);
    s.connect(f); f.connect(g); g.connect(out);
    s.start(t, Math.random() * 3, 0.8);
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.16);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(0.07 * v, t + 0.01);
    og.gain.exponentialRampToValueAtTime(0.0005, t + 0.2);
    o.connect(og); og.connect(out); o.start(t); o.stop(t + 0.22);
  }

  function pat() {
    if (!ok) return;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = noise;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.14);
    s.connect(f); f.connect(g); g.connect(out);
    s.start(t, Math.random() * 3, 0.16);
  }

  function suspend(b) {
    if (!ctx) return;
    try { if (b) ctx.suspend(); else ctx.resume(); } catch (e) { /* noop */ }
  }

  // ---- Lyria 4 参照生成 BGM（追加レイヤー。既存の合成音は変更しない） ----
  // 音量階層は効果音＞BGM。バス上限は BIBLE の目安（通常 0.035／乾く砂 0.028）、
  // 大波の間は 0.012 前後までダッキング。ループ点は mp3 デコード波形の実測で
  // 静かな窓に置いた（通常 9.75/130.25、乾く砂 8.75/96.0）。
  const BGM = {
    bus: null, bufs: {}, gains: {}, started: {},
    mode: 'normal', tideMult: 1,
    base: { normal: 0.035, dry: 0.028 },
    loop: { normal: [9.75, 130.25], dry: [8.75, 96.0] },
    temp: [], bigEntry: null, lastCheck: 0
  };
  function bgmInit() {
    if (BGM.bus || !ctx) return;
    BGM.bus = ctx.createGain();
    BGM.bus.gain.value = 1.0;
    BGM.bus.connect(out);
    bgmLoad('normal', 'audio/bgm_normal.mp3');
    bgmLoad('dry', 'audio/bgm_dry.mp3');
  }
  function bgmLoad(name, url) {
    fetch(url).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b))
      .then((buf) => { BGM.bufs[name] = buf; bgmStart(name); }).catch(() => {});
  }
  function bgmStart(name) {
    if (BGM.started[name] || !BGM.bufs[name] || !ctx || !BGM.bus) return;
    BGM.started[name] = true;
    const s = ctx.createBufferSource();
    s.buffer = BGM.bufs[name];
    s.loop = true;
    s.loopStart = BGM.loop[name][0];
    s.loopEnd = BGM.loop[name][1];
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    s.connect(g); g.connect(BGM.bus);
    s.start(0, 0);
    BGM.gains[name] = g;
    if (name === BGM.mode) {
      const t = ctx.currentTime;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(BGM.base[name] * BGM.tideMult, t + 1.8);
    }
  }
  function bgmSetMode(mode, fadeSec) {
    if (BGM.mode === mode) return;
    BGM.mode = mode;
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const name of ['normal', 'dry']) {
      const g = BGM.gains[name];
      if (!g) continue;
      const target = name === mode ? BGM.base[name] * BGM.tideMult : 0.0001;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
      g.gain.exponentialRampToValueAtTime(target, t + fadeSec);
    }
  }
  function bgmApplyTide() {
    if (!ctx) return;
    const g = BGM.gains[BGM.mode];
    if (!g) return;
    const t = ctx.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
    g.gain.exponentialRampToValueAtTime(BGM.base[BGM.mode] * BGM.tideMult, t + 1.2);
  }
  function bgmApplyDuck(rampSec) {
    if (!BGM.bus || !ctx) return;
    const t = ctx.currentTime;
    let target = 1.0;
    for (let i = BGM.temp.length - 1; i >= 0; i--) {
      if (BGM.temp[i].until <= t) BGM.temp.splice(i, 1);
      else target = Math.min(target, BGM.temp[i].level);
    }
    BGM.bus.gain.cancelScheduledValues(t);
    BGM.bus.gain.setValueAtTime(Math.max(0.0001, BGM.bus.gain.value), t);
    BGM.bus.gain.exponentialRampToValueAtTime(Math.max(0.0001, target), t + Math.max(0.01, rampSec || 0.15));
  }
  // main.js の step から毎フレーム呼ばれる場面レポーター（内部で 0.5 秒に間引き）
  function bgmScene(beach) {
    if (!ctx || !BGM.bus || !beach) return;
    const t = ctx.currentTime;
    if (t - BGM.lastCheck < 0.5) return;
    BGM.lastCheck = t;
    // 乾く砂の判定（BIBLE：潮位が 0.72 未満へ低下を続けている引き潮の後半）
    const tide = beach.tideAt(beach.t);
    const drying = beach.t >= 68 && tide < 0.72 && beach.tideAt(beach.t + 1) <= tide + 1e-4;
    if (drying && BGM.mode === 'normal') bgmSetMode('dry', 2.5);
    else if (!drying && BGM.mode === 'dry') bgmSetMode('normal', 2.0);
    // 満ち潮では控えめに（潮位連動のレイヤー増減）
    const m = tide >= 0.80 ? 0.45 : tide >= 0.60 ? 0.70 : 1.0;
    if (m !== BGM.tideMult) { BGM.tideMult = m; bgmApplyTide(); }
    // 大波の間は強くダッキング（持続エントリで管理）
    let big = false;
    const ws = beach.waves || [];
    for (let i = 0; i < ws.length; i++) {
      const w = ws[i];
      if (w.big && w.st && w.st.ph >= 1 && w.st.ph <= 3) { big = true; break; }
    }
    if (big) {
      if (!BGM.bigEntry) { BGM.bigEntry = { level: 0.34, until: Infinity, release: 0.8 }; BGM.temp.push(BGM.bigEntry); bgmApplyDuck(0.25); }
    } else if (BGM.bigEntry) {
      const ci = BGM.temp.indexOf(BGM.bigEntry); if (ci >= 0) BGM.temp.splice(ci, 1);
      BGM.bigEntry = null; bgmApplyDuck(0.8);
    }
    // ダッキングの自己回復（期限切れ掃除と再ランプ）
    if (BGM.temp.length || Math.abs(BGM.bus.gain.value - 1) > 0.01) bgmApplyDuck(0.4);
  }
  // 検証用：現在の BGM 状態を返す
  function bgmDebug() {
    const o = { mode: BGM.mode, tideMult: BGM.tideMult, loaded: {}, started: {}, gains: {} };
    for (const name of ['normal', 'dry']) {
      o.loaded[name] = !!BGM.bufs[name];
      o.started[name] = !!BGM.started[name];
      o.gains[name] = BGM.gains[name] ? +BGM.gains[name].gain.value.toFixed(4) : null;
    }
    o.duck = BGM.bus ? +BGM.bus.gain.value.toFixed(3) : null;
    return o;
  }

  return { init, waves, tick, pour, pat, suspend, bgmScene, bgmDebug, get ok() { return ok; } };
})();
