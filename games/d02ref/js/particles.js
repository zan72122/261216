import * as THREE from 'three';
import * as T from './terrain.js';
import { withDapple } from './shaders.js';

// こぼれる砂つぶ（落ちると地面に積もる）
const MAX = 1400;
let mesh;
const P = [];
const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const v = new THREE.Vector3();
const sc = new THREE.Vector3();
let colliders = () => [];

export function init(scene, getColliders) {
  colliders = getColliders;
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const f = 1 + 0.18 * Math.sin(x * 5.1 + y * 3.3) * Math.cos(z * 4.7);
    p.setXYZ(i, x * f, y * f * 0.8, z * f);
  }
  g.computeVertexNormals();
  const mat = withDapple(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), 'grain');
  mesh = new THREE.InstancedMesh(g, mat, MAX);
  mesh.count = 0;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const col = new THREE.Color();
  for (let i = 0; i < MAX; i++) {
    const r = Math.random();
    if (r < 0.7) col.setRGB(0.62, 0.48, 0.32); else if (r < 0.85) col.setRGB(0.75, 0.66, 0.52); else col.setRGB(0.48, 0.42, 0.36);
    col.multiplyScalar(0.85 + Math.random() * 0.3);
    mesh.setColorAt(i, col);
  }
  scene.add(mesh);
}

// 1つぶ（実際は小さなかたまり）を出す
export function emit(x, y, z, vx, vy, vz, size = 0.0012, wet = 0.6) {
  if (P.length >= MAX) P.shift();
  P.push({ x, y, z, vx, vy, vz, s: size * (0.6 + Math.random() * 0.8), rx: Math.random() * 6, ry: Math.random() * 6, w: wet, life: 0 });
}

export function burstAround(x, y, z, R, n, up = 0.15) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 0.03 + Math.random() * 0.12;
    emit(x + Math.cos(a) * R, y, z + Math.sin(a) * R, Math.cos(a) * sp, up * (0.4 + Math.random()), Math.sin(a) * sp, 0.0011);
  }
}

export function update(dt) {
  const cs = colliders();
  let n = 0;
  for (let i = P.length - 1; i >= 0; i--) {
    const p = P[i];
    p.life += dt;
    p.vy -= 9.8 * dt;
    p.vx *= 1 - 0.6 * dt; p.vz *= 1 - 0.6 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.rx += dt * 8; p.ry += dt * 6;
    // 建物の中に入らないように外へ押す
    for (const c of cs) {
      const dx = p.x - c.x, dz = p.z - c.z;
      const d = Math.hypot(dx, dz);
      if (p.y < c.y + c.h && d < c.r && d > 1e-5) {
        const k = c.r / d;
        p.x = c.x + dx * k; p.z = c.z + dz * k;
        const vn = (p.vx * dx + p.vz * dz) / d;
        if (vn < 0) { p.vx -= vn * dx / d * 1.3; p.vz -= vn * dz / d * 1.3; }
      }
    }
    const gy = T.heightAt(p.x, p.z);
    if (p.y <= gy + p.s * 0.4 || p.life > 4) {
      // 積もる（見た目のために少し多めに）
      T.deposit(p.x, p.z, p.s * 0.28, 0.0016 + p.s * 0.7);
      P.splice(i, 1);
      continue;
    }
  }
  for (const p of P) {
    if (n >= MAX) break;
    e.set(p.rx, p.ry, 0);
    q.setFromEuler(e);
    v.set(p.x, p.y, p.z);
    sc.set(p.s, p.s, p.s);
    m4.compose(v, q, sc);
    mesh.setMatrixAt(n++, m4);
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
}

export function count() { return P.length; }
