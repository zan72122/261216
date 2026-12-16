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
