// やさしい音（すべてその場で合成）。最初のタップで初期化する
let ctx = null, master = null, noiseBuf = null;
let pullG = null, scratchG = null, scratchF = null;
let birdT = 6;

export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
    master.connect(comp); comp.connect(ctx.destination);
    master.gain.setTargetAtTime(0.32, ctx.currentTime, 0.4);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = w * 0.6 + b * 2.2; }
    // 無音を鳴らして iOS のロックを外す
    const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0);
    // 引き抜きの「しゃー」
    pullG = loopNoise(1700, 1.2, 0);
    // フォークの「さりさり」
    const r = loopNoise(3200, 0.9, 0, true);
    scratchG = r.g; scratchF = r.f;
    lyInit();
  }
  if (ctx.state !== 'running') ctx.resume();
}
export const ready = () => !!ctx && ctx.state === 'running';

function loopNoise(freq, q, gain, retFilter) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.value = gain;
  src.connect(f); f.connect(g); g.connect(master); src.start();
  return retFilter ? { g, f } : g;
}

function env(g, t, a, peak, d) {
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function tone(freq, t, a, peak, d, type = 'sine', bend = 0) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (bend) o.frequency.exponentialRampToValueAtTime(freq * bend, t + a + d);
  const g = ctx.createGain(); env(g, t, a, peak, d);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + a + d + 0.05);
}
function noise(t, dur, freq, q, peak, type = 'bandpass', sweepTo = 0) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  s.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const g = ctx.createGain(); env(g, t, Math.min(0.02, dur * 0.2), peak, dur);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.1);
}

export function thunk(big = 1) {
  if (!ready()) return;
  const t = ctx.currentTime;
  tone(95 * (1.1 - 0.2 * big), t, 0.005, 0.5, 0.22, 'sine', 0.55);
  noise(t, 0.12, 500, 0.8, 0.35, 'lowpass');
}
export function lift() { if (!ready()) return; noise(ctx.currentTime, 0.25, 900, 1.2, 0.06, 'bandpass', 1800); }
export function pullLevel(v) {
  if (!ready()) return;
  pullG.gain.setTargetAtTime(Math.min(0.22, v * 0.12), ctx.currentTime, 0.05);
}
export function scratch(v) {
  if (!ready()) return;
  scratchG.gain.setTargetAtTime(Math.min(0.08, v * 0.25), ctx.currentTime, 0.04);
  scratchF.frequency.setTargetAtTime(2600 + Math.min(2000, v * 3000), ctx.currentTime, 0.05);
}
export function pop() {
  if (!ready()) return;
  const t = ctx.currentTime;
  tone(320, t, 0.004, 0.22, 0.09, 'sine', 2.1);
}
const SCALE = { pudding: [523.25, 659.25], jelly: [587.33, 783.99], bowl: [659.25, 880.0], bucket: [392.0, 523.25, 659.25, 783.99] };
function marimba(f, t, peak) {
  tone(f, t, 0.004, peak, 0.9, 'sine');
  tone(f * 4.0, t, 0.002, peak * 0.12, 0.18, 'sine');
  tone(f * 2.0, t, 0.003, peak * 0.18, 0.4, 'triangle');
}
export function chime(type) {
  if (!ready()) return;
  const t = ctx.currentTime + 0.05;
  const notes = SCALE[type] || SCALE.pudding;
  notes.forEach((f, i) => marimba(f, t + i * 0.13, 0.22));
}
export function poke() {
  if (!ready()) return;
  const t = ctx.currentTime;
  tone(240, t, 0.003, 0.18, 0.08, 'sine', 0.6);
  noise(t, 0.06, 1200, 1, 0.08);
}
export function trickle() {
  if (!ready()) return;
  const t = ctx.currentTime;
  for (let i = 0; i < 6; i++) noise(t + i * 0.05 + Math.random() * 0.04, 0.05, 3500 + Math.random() * 2000, 3, 0.025);
}
export function whoosh(down = true) {
  if (!ready()) return;
  const t = ctx.currentTime;
  lyWhoosh(down);
  noise(t, 3.2, down ? 2400 : 300, 1.4, 0.07, 'bandpass', down ? 260 : 2200);
  const chord = down ? [261.63, 329.63, 392.0, 493.88] : [293.66, 369.99, 440.0, 587.33];
  chord.forEach((f, i) => {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.045, t + 1.2 + i * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 4.5 + i * 0.2);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 5);
  });
}
export function pip() {
  if (!ready()) return;
  const t = ctx.currentTime;
  tone(1500, t, 0.003, 0.06, 0.05, 'sine', 1.3);
  tone(1900, t + 0.07, 0.003, 0.05, 0.05, 'sine', 1.2);
}
export function place() {
  if (!ready()) return;
  const t = ctx.currentTime;
  tone(1250, t, 0.003, 0.035, 0.12, 'sine');
}
function bird() {
  const t = ctx.currentTime;
  const n = 2 + Math.floor(Math.random() * 3);
  const base = 2600 + Math.random() * 1200;
  for (let i = 0; i < n; i++) {
    const o = ctx.createOscillator(); o.type = 'sine';
    const st = t + i * (0.13 + Math.random() * 0.05);
    o.frequency.setValueAtTime(base, st);
    o.frequency.exponentialRampToValueAtTime(base * (1.25 + Math.random() * 0.3), st + 0.06);
    o.frequency.exponentialRampToValueAtTime(base * 0.9, st + 0.1);
    const g = ctx.createGain(); env(g, st, 0.01, 0.018, 0.09);
    o.connect(g); g.connect(master); o.start(st); o.stop(st + 0.15);
  }
}
export function update(dt, quiet) {
  if (!ready()) return;
  birdT -= dt;
  if (birdT <= 0) { if (!quiet) bird(); birdT = 10 + Math.random() * 16; }
}

// ---- Lyria 4 生成音源（追加レイヤー。既存の合成音は変更しない） ----
let fileBus = null, bgmBus = null, sceneBus = null, sfxBus = null;
const LY = { bufs: {}, mode: 'high', bgmSrc: null, sceneSrc: null, lastFlag: 0 };
function lyInit() {
  if (fileBus || !ctx) return;
  fileBus = ctx.createGain(); fileBus.gain.value = 0.85; fileBus.connect(master);
  bgmBus = ctx.createGain(); bgmBus.gain.value = 0.36; bgmBus.connect(fileBus);
  sceneBus = ctx.createGain(); sceneBus.gain.value = 0.0001; sceneBus.connect(fileBus);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 1.0; sfxBus.connect(fileBus);
  const load = (name, url) => {
    fetch(url).then((r) => r.arrayBuffer()).then((ab) => ctx.decodeAudioData(ab))
      .then((b) => {
        LY.bufs[name] = b;
        if (name === 'bgm') lyBgmStart();
        if (name === 'scene' && LY.mode === 'low') lySceneStart();
      }).catch(() => {});
  };
  load('bgm', 'audio/d02_bgm.mp3');
  load('scene', 'audio/d02_scene.mp3');
  load('sfx1', 'audio/d02_sfx1.mp3');
  load('sfx2', 'audio/d02_sfx2.mp3');
}
function lyBgmStart() {
  if (LY.bgmSrc || !LY.bufs.bgm || !ctx) return;
  const s = ctx.createBufferSource();
  s.buffer = LY.bufs.bgm;
  s.loop = true;
  s.loopStart = 16.30;
  s.loopEnd = 97.30;
  s.connect(bgmBus);
  s.start(0, 0.15);
  LY.bgmSrc = s;
}
function lySceneStart() {
  if (LY.sceneSrc || !LY.bufs.scene || !ctx) return;
  const s = ctx.createBufferSource();
  s.buffer = LY.bufs.scene;
  s.loop = true;
  s.loopStart = 40.18;
  s.loopEnd = LY.bufs.scene.duration;
  s.connect(sceneBus);
  s.start(0, 8.78);
  LY.sceneSrc = s;
}
function lySceneStop() {
  const s = LY.sceneSrc;
  if (!s) return;
  LY.sceneSrc = null;
  try { s.stop(); } catch (e) { /* noop */ }
}
function lyWhoosh(down) {
  if (!fileBus) return;
  const t = ctx.currentTime;
  if (down) {
    LY.mode = 'toLow';
    bgmBus.gain.setTargetAtTime(0.13, t, 1.1);
    sceneBus.gain.setTargetAtTime(0.30, t, 0.9);
    lySceneStart();
    setTimeout(() => { if (LY.mode === 'toLow') LY.mode = 'low'; }, 3300);
  } else {
    LY.mode = 'toHigh';
    bgmBus.gain.setTargetAtTime(0.36, t, 1.3);
    sceneBus.gain.setTargetAtTime(0.0001, t, 0.5);
    const s = LY.sceneSrc;
    if (s) setTimeout(() => { if ((LY.mode === 'toHigh' || LY.mode === 'high') && LY.sceneSrc === s) lySceneStop(); }, 800);
    setTimeout(() => { if (LY.mode === 'toHigh') LY.mode = 'high'; }, 3300);
  }
}
export function setViewMode(mode) {
  LY.mode = mode;
  if (!fileBus || !ctx) return;
  const t = ctx.currentTime;
  bgmBus.gain.setTargetAtTime(mode === 'low' ? 0.13 : 0.36, t, 0.3);
  if (mode === 'low') {
    sceneBus.gain.setTargetAtTime(0.30, t, 0.3);
    lySceneStart();
  } else {
    sceneBus.gain.setTargetAtTime(0.0001, t, 0.3);
    lySceneStop();
  }
}
export function collapsePhrase() {
  if (!ready() || !LY.bufs.sfx1) return;
  const t = ctx.currentTime;
  const s = ctx.createBufferSource();
  s.buffer = LY.bufs.sfx1;
  s.connect(sfxBus);
  s.start(t);
  const g = bgmBus.gain;
  const base = (LY.mode === 'low' || LY.mode === 'toLow') ? 0.13 : 0.36;
  g.cancelScheduledValues(t);
  g.setValueAtTime(Math.max(0.0001, g.value), t);
  g.linearRampToValueAtTime(0.10, t + 0.05);
  g.setValueAtTime(0.10, t + 0.35);
  g.linearRampToValueAtTime(base, t + 0.35 + 1.1);
}
export function flagChime(lowness, built) {
  if (!ready() || !LY.bufs.sfx2) return;
  if (lowness <= 0.5) return;
  const t = ctx.currentTime;
  if (t - LY.lastFlag < 2.5) return;
  LY.lastFlag = t;
  const s = ctx.createBufferSource();
  s.buffer = LY.bufs.sfx2;
  s.playbackRate.value = 0.95 + 0.10 * (((built || 0) % 5) / 4);
  s.connect(sfxBus);
  s.start(t);
}
