import * as THREE from 'three';
import * as T from './terrain.js';
import * as PT from './particles.js';
import { SHAPES, surfacePoint } from './shapes.js';
import { BUILD, TOWN, NEST } from './config.js';

export const list = [];
const reservations = []; // {x,z,r}
let scene;
let hooks = { crumble: () => {} };
const MAXB = 11;

export function init(sc, h) { scene = sc; Object.assign(hooks, h || {}); }

export function colliders() {
  return list.map((b) => ({ x: b.x, z: b.z, y: b.y, h: b.H * b.sy, r: b.R * 0.96 }));
}

export function add(type, mesh, x, y, z, yaw) {
  const sh = SHAPES[type];
  const b = {
    type, mesh, x, y, z, yaw,
    R: sh.R0, H: sh.H, sy: 1,
    wet: 1, age: 0, nextCrumb: 10 + Math.random() * 8,
    decor: 0, born: performance.now(), collapsing: 0, dead: false,
    id: Math.random().toString(36).slice(2),
  };
  mesh.userData.building = b;
  list.push(b);
  return b;
}

// 表面のランダムな点（ワールド）
const tmp = new THREE.Vector3();
export function worldSurfacePoint(b, th, u, out = new THREE.Vector3()) {
  const p = surfacePoint(b.type, th, u);
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
  // mesh.rotation.y = yaw  →  x' = x c + z s, z' = -x s + z c
  out.set(b.x + p.x * c + p.z * s, b.y + p.y * b.sy, b.z - p.x * s + p.z * c);
  return out;
}

export function crumbs(b, n, uMin = 0.55, uMax = 0.85, spread = 0.6) {
  const th0 = Math.random() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const th = th0 + (Math.random() - 0.5) * spread;
    const u = uMin + Math.random() * (uMax - uMin);
    worldSurfacePoint(b, th, u, tmp);
    const dx = tmp.x - b.x, dz = tmp.z - b.z, d = Math.hypot(dx, dz) || 1;
    const sp = 0.02 + Math.random() * 0.05;
    PT.emit(tmp.x + dx / d * 0.0015, tmp.y, tmp.z + dz / d * 0.0015, dx / d * sp, 0.01 + Math.random() * 0.04, dz / d * sp, 0.0009 + Math.random() * 0.0008);
  }
}

// 引き抜いた直後：口のまわりから少しこぼれる
export function spillBase(b, n) {
  for (let i = 0; i < n; i++) {
    const th = Math.random() * Math.PI * 2;
    worldSurfacePoint(b, th, Math.random() * 0.12, tmp);
    const dx = tmp.x - b.x, dz = tmp.z - b.z, d = Math.hypot(dx, dz) || 1;
    const sp = 0.03 + Math.random() * 0.05;
    PT.emit(tmp.x + dx / d * 0.002, tmp.y + 0.002, tmp.z + dz / d * 0.002, dx / d * sp, 0.02 + Math.random() * 0.05, dz / d * sp, 0.001);
  }
}

export function update(dt) {
  for (let i = list.length - 1; i >= 0; i--) {
    const b = list[i];
    b.age += dt;
    // 乾いていく（色が明るく）
    b.wet = Math.max(0.06, 1 - b.age / 160);
    const m = b.mesh.material;
    m.userData.uWet.value = b.wet;
    m.userData.uDry.value = Math.min(1, Math.max(0, (b.age - 120) / 200));
    // ときどき小さく崩れる（乾くほど）
    if (!b.collapsing && b.age > 25) {
      b.nextCrumb -= dt * (1.2 - b.wet);
      if (b.nextCrumb <= 0) {
        crumbs(b, 3 + Math.floor(Math.random() * 6));
        hooks.crumble(b);
        b.nextCrumb = 9 + Math.random() * 12;
      }
    }
    if (b.collapsing) {
      b.collapsing += dt;
      const t = Math.min(1, b.collapsing / 2.6);
      const sy = 1 - 0.86 * t * t;
      b.sy = sy;
      b.mesh.scale.set(1 + 0.18 * t, sy, 1 + 0.18 * t);
      if (Math.random() < 0.6) crumbs(b, 2, 0.2, 0.9, 6.3);
      T.mound(b.x, b.z, b.R * 1.15, b.H * 0.0042 * dt * 6);
      if (t >= 1) {
        scene.remove(b.mesh);
        b.mesh.material.dispose();
        b.dead = true;
        list.splice(i, 1);
        hooks.removed && hooks.removed(b);
      }
    }
  }
}

export function collapseOldest() {
  const alive = list.filter((b) => !b.collapsing);
  if (alive.length < MAXB) return false;
  alive.sort((a, b) => b.age - a.age);
  alive[0].collapsing = 0.0001;
  hooks.collapse && hooks.collapse(alive[0]);
  return true;
}

// ---- 置き場所 ----
export function reserve(x, z, r) { const o = { x, z, r }; reservations.push(o); return o; }
export function release(o) { const k = reservations.indexOf(o); if (k >= 0) reservations.splice(k, 1); }

function blocked(x, z, R, ignore) {
  if (x < BUILD.x0 + R * 0.6 || x > BUILD.x1 - R * 0.6 || z < BUILD.z0 + R * 0.6 || z > BUILD.z1 - R * 0.5) return true;
  if (Math.hypot(x - NEST.x, z - NEST.z) < R + 0.025) return true;
  for (const b of list) if (!b.collapsing && Math.hypot(x - b.x, z - b.z) < R + b.R + 0.012) return true;
  for (const o of reservations) if (o !== ignore && Math.hypot(x - o.x, z - o.z) < R + o.r + 0.012) return true;
  return false;
}
export function isFree(x, z, R) { return !blocked(x, z, R); }

// 指定の場所に一番近い空き
export function nearestFree(x, z, R) {
  x = Math.min(BUILD.x1 - R * 0.6, Math.max(BUILD.x0 + R * 0.6, x));
  z = Math.min(BUILD.z1 - R * 0.5, Math.max(BUILD.z0 + R * 0.6, z));
  if (!blocked(x, z, R)) return { x, z };
  for (let rad = 0.01; rad < 0.5; rad += 0.008) {
    const n = Math.max(8, Math.round(rad * 140));
    const off = Math.random() * Math.PI * 2;
    for (let k = 0; k < n; k++) {
      const a = off + (k / n) * Math.PI * 2;
      const px = x + Math.cos(a) * rad, pz = z + Math.sin(a) * rad;
      if (!blocked(px, pz, R)) return { x: px, z: pz };
    }
  }
  return null;
}

// おまかせの場所：町の中心のまわりで、手前寄りの見やすいところ
export function autoSpot(R) {
  let cx = TOWN.x, cz = TOWN.z;
  if (list.length) {
    let sx = 0, sz = 0;
    for (const b of list) { sx += b.x; sz += b.z; }
    cx = (sx / list.length) * 0.5 + TOWN.x * 0.5; cz = (sz / list.length) * 0.5 + TOWN.z * 0.5;
  }
  let best = null, bestS = 1e9;
  for (let k = 0; k < 160; k++) {
    const a = Math.random() * Math.PI * 2, rad = Math.random() * 0.3;
    const x = cx + Math.cos(a) * rad * 1.25, z = cz + Math.sin(a) * rad * 0.8;
    if (blocked(x, z, R)) continue;
    // 近いほど・まわりに建物があるほど良い（ただし重ならない）
    let s = Math.hypot(x - cx, (z - cz) * 1.2);
    if (z > 0.1) s += 0.2; // 階段の上には置きにくく
    s += Math.random() * 0.02;
    if (s < bestS) { bestS = s; best = { x, z }; }
  }
  return best || nearestFree(cx, cz, R);
}

export function pickBuilding(obj) {
  let o = obj;
  while (o) { if (o.userData && o.userData.building) return o.userData.building; o = o.parent; }
  return null;
}
