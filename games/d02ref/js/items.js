import * as THREE from 'three';
import * as T from './terrain.js';
import * as B from './buildings.js';
import { withDapple } from './shaders.js';
import { HF, NEST, BUILD } from './config.js';

// 花びら（さくら）と小枝。落ちる → 地面にある → アリが運ぶ → 建物のそばに置かれる（たまっていく）
export const items = [];
const CAP = { petal: 420, twig: 140 };
let petalMesh, twigMesh;
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), pv = new THREE.Vector3(), sv = new THREE.Vector3(1, 1, 1);
let dirty = true;
let fallT = 4;
let twigT = 30;

function petalGeom() {
  const L = 0.0125, W = 0.0098;
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(L * 0.22, W * 0.42, L * 0.72, W * 0.64, L * 0.98, W * 0.2);
  s.quadraticCurveTo(L * 0.9, W * 0.05, L * 0.84, 0);
  s.quadraticCurveTo(L * 0.9, -W * 0.05, L * 0.98, -W * 0.2);
  s.bezierCurveTo(L * 0.72, -W * 0.64, L * 0.22, -W * 0.42, 0, 0);
  const g = new THREE.ShapeGeometry(s, 10);
  g.rotateX(-Math.PI / 2); // xz 平面へ（形の y → -z）
  g.translate(-L * 0.45, 0, 0);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const u = (x + L * 0.45) / L;
    p.setY(i, 0.0016 * (z / (W * 0.5)) ** 2 + 0.0008 * (u - 0.5) ** 2);
    const c0 = [0.93, 0.62, 0.72], c1 = [1.0, 0.92, 0.94];
    const t = Math.min(1, u * 1.4);
    col[i * 3] = c0[0] + (c1[0] - c0[0]) * t; col[i * 3 + 1] = c0[1] + (c1[1] - c0[1]) * t; col[i * 3 + 2] = c0[2] + (c1[2] - c0[2]) * t;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function twigGeom() {
  const pts = [new THREE.Vector3(-0.012, 0, 0), new THREE.Vector3(-0.004, 0.0004, 0.0008), new THREE.Vector3(0.004, 0.0002, -0.0004), new THREE.Vector3(0.013, 0, 0.0006)];
  const g1 = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.0008, 6, false);
  const bp = [new THREE.Vector3(0.002, 0.0002, 0), new THREE.Vector3(0.006, 0.0003, 0.003), new THREE.Vector3(0.008, 0.0002, 0.0055)];
  const g2 = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bp), 8, 0.0005, 5, false);
  const geoms = [g1, g2];
  const pos = [], nor = [], col = [], idx = [];
  let base = 0;
  for (const g of geoms) {
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i) + 0.0008, p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i));
      const k = 0.8 + Math.random() * 0.25;
      col.push(0.20 * k, 0.135 * k, 0.085 * k);
    }
    for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base);
    base += p.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

export function init(scene) {
  petalMesh = new THREE.InstancedMesh(petalGeom(), withDapple(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }), 'petal'), CAP.petal);
  twigMesh = new THREE.InstancedMesh(twigGeom(), withDapple(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), 'twig'), CAP.twig);
  for (const m of [petalMesh, twigMesh]) { m.castShadow = true; m.receiveShadow = true; m.count = 0; m.frustumCulled = false; scene.add(m); }
  const c = new THREE.Color();
  for (let i = 0; i < CAP.petal; i++) { c.setRGB(1, 0.94 + Math.random() * 0.06, 0.95 + Math.random() * 0.05); petalMesh.setColorAt(i, c); }
  // 最初から落ちているもの
  for (let i = 0; i < 7; i++) spawnLoose('petal');
  for (let i = 0; i < 9; i++) spawnLoose('twig', true);
}

function count(kind) { let n = 0; for (const it of items) if (it.kind === kind) n++; return n; }

function randomSpot(edge) {
  for (let k = 0; k < 30; k++) {
    const x = HF.x0 + 0.04 + Math.random() * (HF.x1 - HF.x0 - 0.08);
    const z = HF.z0 + 0.04 + Math.random() * (HF.z1 - HF.z0 - 0.08);
    if (edge && Math.abs(x) < 0.2 && z > -0.25 && z < 0.2) continue;
    if (insideBuilding(x, z, 0.006)) continue;
    return { x, z };
  }
  return { x: NEST.x, z: NEST.z + 0.05 };
}

function insideBuilding(x, z, m = 0) {
  for (const b of B.list) if (Math.hypot(x - b.x, z - b.z) < b.R + m) return b;
  return null;
}

function spawnLoose(kind, edge) {
  const s = randomSpot(edge);
  const it = { kind, x: s.x, z: s.z, y: T.heightAt(s.x, s.z), yaw: Math.random() * 6.28, tilt: (Math.random() - 0.5) * 0.3, roll: 0, state: 'loose', sc: kind === 'twig' ? (Math.random() < 0.55 ? 0.34 + Math.random() * 0.24 : 0.7 + Math.random() * 0.45) : 0.85 + Math.random() * 0.3, born: 0 };
  items.push(it);
  dirty = true;
  return it;
}

export function spawnFalling(kind = 'petal', x, z) {
  if (count(kind) >= CAP[kind]) return null;
  const s = x !== undefined ? { x, z } : { x: BUILD.x0 + Math.random() * (BUILD.x1 - BUILD.x0), z: BUILD.z0 + Math.random() * (BUILD.z1 - BUILD.z0) };
  const it = { kind, x: s.x - 0.05, z: s.z - 0.03, y: 0.33 + Math.random() * 0.1, yaw: Math.random() * 6.28, tilt: 0, roll: 0, state: 'falling', vy: kind === 'petal' ? -0.055 : -0.25, ph: Math.random() * 6, sc: kind === 'twig' ? (Math.random() < 0.6 ? 0.36 + Math.random() * 0.22 : 0.7 + Math.random() * 0.4) : 0.85 + Math.random() * 0.3, tx: s.x, tz: s.z };
  items.push(it);
  dirty = true;
  return it;
}

export function loose() { return items.filter((it) => it.state === 'loose' && !it.claimed); }
export function markDirty() { dirty = true; }

// 建物のそばに置く（だんだん花壇のようになる）
export function placeAt(it, x, y, z, yaw, lean) {
  it.state = 'placed'; it.x = x; it.y = y; it.z = z; it.yaw = yaw; it.tilt = lean; it.roll = 0;
  it.carrier = null;
  dirty = true;
}

export function update(dt, quiet) {
  // ときどき花びらが落ちてくる
  fallT -= dt;
  if (fallT <= 0 && !quiet) {
    const nLoose = items.filter((it) => it.state === 'loose' || it.state === 'falling').length;
    if (nLoose < 22) spawnFalling('petal');
    fallT = 6 + Math.random() * 6;
  }
  twigT -= dt;
  if (twigT <= 0) {
    const nl = items.filter((it) => it.kind === 'twig' && it.state === 'loose').length;
    if (nl < 6) spawnLoose('twig', true);
    twigT = 35 + Math.random() * 30;
  }
  for (const it of items) {
    if (it.state === 'falling') {
      it.ph += dt;
      it.y += it.vy * dt;
      it.x += (it.tx - it.x) * dt * 0.25 + Math.sin(it.ph * 1.7) * 0.012 * dt;
      it.z += (it.tz - it.z) * dt * 0.25 + Math.cos(it.ph * 1.3) * 0.008 * dt;
      it.yaw += dt * 0.8;
      it.tilt = Math.sin(it.ph * 2.3) * 0.7;
      it.roll = Math.cos(it.ph * 1.9) * 0.5;
      let gy = T.heightAt(it.x, it.z);
      const b = insideBuilding(it.x, it.z, 0.002);
      if (b) {
        // 建物の上に乗ることもある
        const top = b.y + b.H * b.sy;
        if (Math.hypot(it.x - b.x, it.z - b.z) < b.R * 0.55 && it.y > top - 0.004) gy = top - 0.001;
        else { const dx = it.x - b.x, dz = it.z - b.z, d = Math.hypot(dx, dz) || 1; it.x = b.x + dx / d * (b.R + 0.004); it.z = b.z + dz / d * (b.R + 0.004); gy = T.heightAt(it.x, it.z); }
      }
      if (it.y <= gy + 0.0005) {
        it.y = gy; it.tilt = (Math.random() - 0.5) * 0.25; it.roll = (Math.random() - 0.5) * 0.2;
        it.state = b && it.y > b.y + 0.01 ? 'placed' : 'loose';
      }
      dirty = true;
    } else if (it.state === 'loose') {
      // 地面が変わったら追従
      const gy = T.heightAt(it.x, it.z);
      if (Math.abs(gy - it.y) > 0.0003) { it.y += (gy - it.y) * Math.min(1, dt * 6); dirty = true; }
    } else if (it.state === 'carried') dirty = true;
  }
  if (dirty) writeMatrices();
}

function writeMatrices() {
  let np = 0, nt = 0;
  for (const it of items) {
    e.set(it.tilt, it.yaw, it.roll, 'YXZ');
    q.setFromEuler(e);
    if (it.mat) { m4.copy(it.mat); }
    else {
      pv.set(it.x, it.y, it.z);
      sv.set(it.sc, it.sc, it.sc);
      m4.compose(pv, q, sv);
    }
    if (it.kind === 'petal') { if (np < CAP.petal) petalMesh.setMatrixAt(np++, m4); }
    else if (nt < CAP.twig) twigMesh.setMatrixAt(nt++, m4);
  }
  petalMesh.count = np; twigMesh.count = nt;
  petalMesh.instanceMatrix.needsUpdate = true; twigMesh.instanceMatrix.needsUpdate = true;
  dirty = false;
}
