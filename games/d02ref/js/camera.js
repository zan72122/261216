import * as THREE from 'three';
import * as T from './terrain.js';
import * as B from './buildings.js';

const V = THREE.Vector3;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (t) => t * t * (3 - 2 * t);
const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);

export const state = { mode: 'high', lowness: 0, focus: new V(0, 0, -0.08), shake: 0 };
let camera;
const cur = { pos: new V(), tgt: new V(), fov: 45 };
let trans = null;
const low = { hero: null, alpha: 0, D: 0.2, D0: 0.2, Dmin: 0.12, t: 0, alphaV: 0, DV: 0, hSm: 0, userT: 0 };

export function init(cam) { camera = cam; Object.assign(cur, highPose()); }

function hfovToV(hdeg) {
  const a = camera.aspect || 1.43;
  return clamp(2 * Math.atan(Math.tan(hdeg * Math.PI / 360) / a) * 180 / Math.PI, 28, 60);
}

export function highPose() {
  // 4:3 に近い画面では、トレイの両はしが切れないよう少し広く
  const a = camera.aspect || 1.43;
  return { pos: new V(0, 0.66, 0.97), tgt: new V(0, 0.0, -0.06), fov: hfovToV(47 + Math.max(0, 1.43 - a) * 32) };
}

// 低い目線の、主役の建物に対する位置
function lowPoseFor(h, alpha, D, hOff = 0.0062) {
  const x = h.x + Math.sin(alpha) * D, z = h.z + Math.cos(alpha) * D;
  const p = new V(x, 0, z);
  avoidBuildings(p, h);
  p.y = T.heightAt(p.x, p.z) + hOff;
  const tgt = new V(h.x, h.y + h.H * 0.5 * h.sy + 0.004, h.z);
  return { pos: p, tgt, fov: hfovToV(76) };
}

function avoidBuildings(p, hero) {
  for (let it = 0; it < 3; it++) {
    for (const b of B.list) {
      const dx = p.x - b.x, dz = p.z - b.z;
      const d = Math.hypot(dx, dz);
      const minD = b.R * b.sy + 0.016;
      if (d < minD && d > 1e-5) { p.x = b.x + dx / d * minD; p.z = b.z + dz / d * minD; }
    }
  }
  void hero;
}

// 主役の建物を選ぶ（階段のすぐ奥にある建物が一番）
function chooseHero() {
  const alive = B.list.filter((b) => !b.collapsing);
  if (!alive.length) return null;
  let best = null, bs = 1e9;
  for (const b of alive) {
    let s = Math.hypot(b.x - 0.0, (b.z - 0.0) * 1.3);
    if (Math.abs(b.x) > 0.13 || b.z > 0.11) s += 0.25;
    s -= b.age < 20 ? 0.03 : 0;
    if (s < bs) { bs = s; best = b; }
  }
  return best;
}

function chooseAlpha(h) {
  // 手前(+z)から。ほかの建物にぶつからない向き
  let best = 0, bs = -1e9;
  for (let k = -8; k <= 8; k++) {
    const a = k * 0.09;
    const p = new V(h.x + Math.sin(a) * low.D0, 0, h.z + Math.cos(a) * low.D0);
    let s = -Math.abs(a) * 0.4;
    for (const b of B.list) {
      if (b === h) continue;
      // 視線をさえぎる建物
      const vx = h.x - p.x, vz = h.z - p.z;
      const L = Math.hypot(vx, vz);
      const t = clamp(((b.x - p.x) * vx + (b.z - p.z) * vz) / (L * L), 0, 1);
      const d = Math.hypot(p.x + vx * t - b.x, p.z + vz * t - b.z);
      if (d < b.R + 0.01 && t < 0.85) s -= 1;
      if (Math.hypot(p.x - b.x, p.z - b.z) < b.R + 0.02) s -= 2;
    }
    if (h.z + low.D0 * Math.cos(a) > 0.31) s -= 1;
    if (s > bs) { bs = s; best = a; }
  }
  return best;
}

export function canDescend() { return state.mode === 'high' && !trans && !!chooseHero(); }

export function descend() {
  const h = chooseHero();
  if (!h) return false;
  low.hero = h;
  const onStairs = Math.abs(h.x) < 0.13 && h.z < 0.11 && h.z > -0.2;
  low.D0 = onStairs ? clamp(0.215 - h.z, 0.16, 0.30) : Math.max(0.14, h.R + 0.1);
  low.Dmin = h.R + 0.085 + h.H * 0.25;
  low.alpha = onStairs ? -Math.atan2(h.x, 0.6) * 0.3 : chooseAlpha(h);
  low.D = low.D0;
  low.t = 0; low.alphaV = 0; low.DV = 0; low.userT = 0;
  const to = lowPoseFor(h, low.alpha, low.D);
  low.hSm = to.pos.y;
  trans = { kind: 'down', from: { pos: cur.pos.clone(), tgt: cur.tgt.clone(), fov: cur.fov }, to, t: 0, dur: 5.2 };
  state.mode = 'toLow';
  return true;
}

export function ascend() {
  if (state.mode !== 'low') return false;
  trans = { kind: 'up', from: { pos: cur.pos.clone(), tgt: cur.tgt.clone(), fov: cur.fov }, to: highPose(), t: 0, dur: 4.2 };
  state.mode = 'toHigh';
  return true;
}

export function userDrag(dx, dy) {
  // dx, dy: 画面の割合
  if (state.mode !== 'low') return;
  low.alphaV += -dx * 2.2;
  low.DV += dy * 0.25;
  low.userT = 0;
}

function bez(p0, p1, p2, p3, t, out) {
  const u = 1 - t;
  out.set(0, 0, 0)
    .addScaledVector(p0, u * u * u).addScaledVector(p1, 3 * u * u * t)
    .addScaledVector(p2, 3 * u * t * t).addScaledVector(p3, t * t * t);
  return out;
}

const tmpP = new V(), tmpT = new V();
export function update(dt, time) {
  if (state.mode === 'high' && !trans) {
    const hp = highPose();
    cur.pos.lerp(hp.pos, 1 - Math.exp(-dt * 3)); cur.tgt.lerp(hp.tgt, 1 - Math.exp(-dt * 3)); cur.fov += (hp.fov - cur.fov) * (1 - Math.exp(-dt * 3));
  }
  if (state.mode === 'low' || (trans && trans.kind === 'down')) {
    const h = low.hero;
    if (h && (h.dead || h.collapsing)) {
      const nh = chooseHero();
      if (nh) low.hero = nh;
    }
  }
  if (state.mode === 'low') {
    low.t += dt; low.userT += dt;
    const h = low.hero;
    // ゆっくり階段をのぼるように近づき、まわりこむ
    const autoK = clamp((low.userT - 2) / 3, 0, 1);
    const dTarget = low.Dmin + (low.D0 - low.Dmin) * (1 - smoother(clamp(low.t / 26, 0, 1)));
    low.D += ((dTarget - low.D) * 0.6 * dt) * autoK + low.DV * dt;
    low.D = clamp(low.D, low.Dmin * 0.92, 0.34);
    low.alpha += (low.t > 12 ? 0.035 * autoK : 0) * dt + low.alphaV * dt;
    low.alphaV *= Math.exp(-dt * 3); low.DV *= Math.exp(-dt * 3);
    const lp = lowPoseFor(h, low.alpha, low.D, 0);
    low.hSm += (lp.pos.y + 0.0062 - low.hSm) * (1 - Math.exp(-dt * 4));
    lp.pos.y = low.hSm + Math.sin(time * 1.7) * 0.0004;
    lp.tgt.y += Math.sin(time * 0.5) * 0.002;
    cur.pos.lerp(lp.pos, 1 - Math.exp(-dt * 5));
    cur.tgt.lerp(lp.tgt, 1 - Math.exp(-dt * 4));
    cur.fov += (lp.fov - cur.fov) * (1 - Math.exp(-dt * 2));
  }
  if (trans) {
    trans.t += dt / trans.dur;
    const t = Math.min(1, trans.t);
    const f = trans.from, to = trans.kind === 'down' ? lowPoseFor(low.hero, low.alpha, low.D) : highPose();
    if (trans.kind === 'down') {
      const e = smoother(t);
      const p1 = new V(f.pos.x * 0.3 + to.pos.x * 0.7, Math.max(0.42, f.pos.y * 0.8), Math.min(f.pos.z, to.pos.z + 0.16));
      const p2 = new V(to.pos.x, to.pos.y + 0.05, to.pos.z + 0.06);
      bez(f.pos, p1, p2, to.pos, e, tmpP);
      const et = smoother(clamp(t * 1.15 - 0.1, 0, 1));
      tmpT.lerpVectors(f.tgt, to.tgt, et);
      cur.pos.copy(tmpP); cur.tgt.copy(tmpT);
      cur.fov = f.fov + (to.fov - f.fov) * smoother(clamp(t * 1.3 - 0.3, 0, 1));
      low.hSm = to.pos.y;
    } else {
      const e = smoother(t);
      const p1 = new V(f.pos.x, f.pos.y + 0.06, f.pos.z + 0.05);
      const p2 = new V(to.pos.x * 0.7 + f.pos.x * 0.3, Math.max(0.45, to.pos.y * 0.9), Math.min(to.pos.z, f.pos.z + 0.18));
      bez(f.pos, p1, p2, to.pos, e, tmpP);
      tmpT.lerpVectors(f.tgt, to.tgt, smoother(clamp(t * 1.2, 0, 1)));
      cur.pos.copy(tmpP); cur.tgt.copy(tmpT);
      cur.fov = f.fov + (to.fov - f.fov) * smoother(clamp(t * 1.5, 0, 1));
    }
    if (t >= 1) {
      state.mode = trans.kind === 'down' ? 'low' : 'high';
      trans = null;
    }
  }
  // 地面の下にもぐらない
  const gy = T.heightAt(cur.pos.x, cur.pos.z);
  if (cur.pos.y < gy + 0.0035) cur.pos.y = gy + 0.0035;

  // カメラへ反映
  let sx = 0, sy = 0;
  if (state.shake > 0) {
    state.shake = Math.max(0, state.shake - dt * 2.2);
    const a = state.shake * state.shake * 0.0018 * Math.max(0.15, 1 - state.lowness * 0.0);
    sx = Math.sin(time * 61) * a; sy = Math.cos(time * 53) * a;
  }
  camera.position.set(cur.pos.x + sx, cur.pos.y + sy, cur.pos.z);
  camera.lookAt(cur.tgt);
  const hAbove = cur.pos.y - gy;
  state.lowness = clamp(1 - (hAbove - 0.01) / 0.12, 0, 1);
  camera.near = clamp(hAbove * 0.06, 0.00025, 0.02);
  camera.fov = cur.fov;
  camera.updateProjectionMatrix();
  // 影の範囲
  state.focus.set(cur.tgt.x, 0, cur.tgt.z);
  if (state.lowness < 0.5) state.focus.set(0, 0, -0.08);
}

export function hero() { return low.hero; }
export function lowInfo() { return low; }
export function isTransitioning() { return !!trans; }
