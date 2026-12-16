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

  return { init, waves, tick, pour, pat, suspend, get ok() { return ok; } };
})();
