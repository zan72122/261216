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
    startLyria();
    if (ctx.state !== 'running') { try { ctx.resume(); } catch (e) { /* noop */ } }
  }

  function waves(land, swash, dt, tide) {
    if (!ok) return;
    surfEnv = Math.max(surfEnv * Math.exp(-dt / 2.4), land);
    const t = ctx.currentTime;
    if (t - lastUpd < 0.06) return;
    lastUpd = t;
    surfG.gain.setTargetAtTime(0.06 + 0.17 * surfEnv, t, 0.25);
    surfF.frequency.setTargetAtTime(280 + 520 * surfEnv, t, 0.3);
    hissG.gain.setTargetAtTime(0.008 + 0.05 * swash, t, 0.3);
    // Lyria BGM の潮位連動（満ち潮では控えめに）
    if (L && tide !== undefined) {
      const m = tide >= 0.80 ? 0.45 : tide >= 0.60 ? 0.70 : 1.0;
      if (m !== tideMult) {
        tideMult = m;
        if (!L.islandDuck) L.bgmGain.gain.setTargetAtTime(bgmTarget(), t, 0.6);
      }
    }
  }

  // ---- Lyria 4 生成音源（追加レイヤー。既存の合成音は変更しない） ----
  let L = null, bgmStarted = false, dryWanted = false, dryTimer = null, tideMult = 1;
  function bgmTarget() { return (dryWanted ? 0.018 : 0.035) * tideMult; }
  function lLoad(name) {
    return fetch('audio/' + name + '.mp3')
      .then((r) => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); })
      .then((ab) => ctx.decodeAudioData(ab));
  }
  function startLyria() {
    if (bgmStarted || !ctx) return;
    bgmStarted = true;
    L = { islandDuck: false };
    L.bgmGain = ctx.createGain(); L.bgmGain.gain.value = 0; L.bgmGain.connect(out);
    L.sceneGain = ctx.createGain(); L.sceneGain.gain.value = 0; L.sceneGain.connect(out);
    L.sfxGain = ctx.createGain(); L.sfxGain.gain.value = 0.178; L.sfxGain.connect(out);
    lLoad('d07_bgm').then((buf) => {
      L.bgmBuf = buf;
      const s = ctx.createBufferSource();
      s.buffer = buf; s.loop = true; s.loopStart = 0; s.loopEnd = 49.45;
      s.connect(L.bgmGain); s.start(ctx.currentTime + 0.05); L.bgmSrc = s;
      L.bgmGain.gain.setTargetAtTime(bgmTarget(), ctx.currentTime, 2.8);
    }).catch(() => {});
    lLoad('d07_scene').then((buf) => { L.sceneBuf = buf; if (dryWanted) applyDry(); }).catch(() => {});
    lLoad('d07_sfx1').then((buf) => { L.sfxBuf = buf; }).catch(() => {});
  }
  function applyDry() {
    if (!L) return;
    const t = ctx.currentTime;
    if (dryWanted) {
      if (!L.sceneBuf || L.sceneSrc) return;
      const s = ctx.createBufferSource();
      s.buffer = L.sceneBuf; s.loop = true; s.loopStart = 0; s.loopEnd = L.sceneBuf.duration;
      s.connect(L.sceneGain); s.start(t + 0.02); L.sceneSrc = s;
      L.sceneGain.gain.setTargetAtTime(0.028, t, 0.90);
      if (!L.islandDuck) L.bgmGain.gain.setTargetAtTime(bgmTarget(), t, 0.90);
    } else {
      L.sceneGain.gain.setTargetAtTime(0, t, 0.60);
      const sc = L.sceneSrc; L.sceneSrc = null;
      if (sc) setTimeout(() => { try { sc.stop(); } catch (e) {} }, 3200);
      if (!L.islandDuck) L.bgmGain.gain.setTargetAtTime(bgmTarget(), t, 0.80);
    }
  }
  function setDrying(on) {
    if (!L || on === dryWanted) return;
    dryWanted = on;
    clearTimeout(dryTimer);
    dryTimer = setTimeout(applyDry, 400);
  }
  function islandChord() {
    if (!L || !L.sfxBuf) return;
    const t = ctx.currentTime;
    L.islandDuck = true;
    L.bgmGain.gain.setTargetAtTime(0.012, t, 0.25);
    L.sceneGain.gain.setTargetAtTime(0.010, t, 0.25);
    setTimeout(() => {
      if (!L) return;
      L.islandDuck = false;
      const tt = ctx.currentTime;
      L.bgmGain.gain.setTargetAtTime(bgmTarget(), tt, 0.90);
      L.sceneGain.gain.setTargetAtTime(dryWanted ? 0.028 : 0, tt, 0.90);
    }, 3500);
    const s = ctx.createBufferSource(); s.buffer = L.sfxBuf;
    const eg = ctx.createGain();
    eg.gain.setValueAtTime(0, t + 0.80);
    eg.gain.linearRampToValueAtTime(1, t + 1.10);
    eg.gain.setValueAtTime(1, t + 6.80);
    eg.gain.linearRampToValueAtTime(0, t + 8.00);
    s.connect(eg); eg.connect(L.sfxGain);
    s.start(t + 0.80); s.stop(t + 8.05);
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

  return { init, waves, tick, pour, pat, suspend, setDrying, islandChord, get ok() { return ok; }, get lyria() { return L ? { bgm: L.bgmGain.gain.value, scene: L.sceneGain.gain.value } : null; } };
})();
