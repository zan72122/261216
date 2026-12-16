import * as THREE from 'three';
import * as T from './terrain.js';
import * as B from './buildings.js';
import * as IT from './items.js';
import { withDapple } from './shaders.js';
import { NEST, HF, TOWN } from './config.js';
import { mergeGeoms } from './shapes.js';

// かわいいアリ（丸い頭とおしり、つやつや）。建物のあいだを行進して花びらや小枝を運ぶ
const S = 0.00125; // mm → m（少し大きめのクロオオアリ）
const MAX = 26;
const STAIRS = { x: 0.032, zb: 0.198, zt: 0.088 };
export const ants = [];
let bodyMesh, legMesh, antRMesh, antLMesh;
let route = null, routeSig = '';
let spawnT = 0;
let hooks = {};

// ---------- 形 ----------
function ellipsoid(cx, cy, cz, rx, ry, rz, col, tiltZ = 0) {
  const g = new THREE.SphereGeometry(1, 20, 14);
  g.scale(rx, ry, rz);
  if (tiltZ) g.rotateZ(tiltZ);
  g.translate(cx, cy, cz);
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = col[0]; c[i * 3 + 1] = col[1]; c[i * 3 + 2] = col[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
function bodyGeom() {
  const body = [0.13, 0.055, 0.026], gaster = [0.10, 0.045, 0.022], eye = [0.012, 0.010, 0.012];
  const parts = [
    ellipsoid(-2.95, 1.6, 0, 1.8, 1.35, 1.4, gaster, 0.18),
    ellipsoid(-1.05, 1.35, 0, 0.45, 0.5, 0.42, body),
    ellipsoid(0.1, 1.45, 0, 1.38, 0.68, 0.64, body, 0.12),
    ellipsoid(1.35, 1.6, 0, 0.35, 0.35, 0.35, body),
    ellipsoid(2.1, 1.78, 0, 1.08, 1.0, 1.1, body, -0.1),
    ellipsoid(2.35, 2.05, 0.8, 0.4, 0.42, 0.34, eye),
    ellipsoid(2.35, 2.05, -0.8, 0.4, 0.42, 0.34, eye),
    ellipsoid(3.15, 1.38, 0.32, 0.38, 0.16, 0.16, body, -0.3),
    ellipsoid(3.15, 1.38, -0.32, 0.38, 0.16, 0.16, body, -0.3),
  ];
  // おしりのしま（少し明るい帯）
  parts.push(ellipsoid(-2.6, 1.62, 0, 0.22, 1.37, 1.42, [0.16, 0.075, 0.035], 0.18));
  const g = mergeGeoms(parts);
  g.scale(S, S, S);
  return g;
}
function tube(points, r0, r1, seg = 10) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, seg, 1, 6, false);
  // 太さを先へ行くほど細く
  const p = g.attributes.position;
  const centers = curve.getSpacedPoints(seg);
  const per = 7;
  for (let i = 0; i <= seg; i++) {
    const r = r0 + (r1 - r0) * (i / seg);
    const c = centers[i];
    for (let k = 0; k < per; k++) {
      const idx = i * per + k;
      if (idx >= p.count) continue;
      const v = new THREE.Vector3(p.getX(idx), p.getY(idx), p.getZ(idx)).sub(c).multiplyScalar(r).add(c);
      p.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  g.computeVertexNormals();
  return g;
}
function legGeom() {
  const g = tube([[0, 0, 0], [0, 0.5, 0.7], [0, 0.72, 1.35], [0, -0.1, 1.95], [0, -1.12, 2.45]], 0.27, 0.17, 14);
  g.scale(S, S, S);
  return g;
}
function antennaGeom(side) {
  const g = tube([[0, 0, 0], [0.35, 0.6, 0.25 * side], [0.7, 1.2, 0.5 * side], [1.4, 1.25, 0.8 * side], [2.1, 1.0, 1.05 * side], [2.5, 0.75, 1.15 * side]], 0.17, 0.24, 16);
  g.scale(S, S, S);
  return g;
}

const HIPS = [
  { p: [0.85, 1.2, 0.42], a: 0.62, g: 0 }, { p: [0.1, 1.15, 0.48], a: -0.08, g: 1 }, { p: [-0.6, 1.15, 0.42], a: -0.78, g: 0 },
  { p: [0.85, 1.2, -0.42], a: Math.PI - 0.62, g: 1, L: 1 }, { p: [0.1, 1.15, -0.48], a: Math.PI + 0.08, g: 0, L: 1 }, { p: [-0.6, 1.15, -0.42], a: Math.PI + 0.78, g: 1, L: 1 },
];
const ATTACH = [2.75, 2.45, 0.35];

export function init(scene, h) {
  hooks = h || {};
  const bodyMat = withDapple(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.18 }), 'antbody');
  const legMat = withDapple(new THREE.MeshStandardMaterial({ color: 0x2a160c, roughness: 0.45 }), 'antleg');
  bodyMesh = new THREE.InstancedMesh(bodyGeom(), bodyMat, MAX);
  legMesh = new THREE.InstancedMesh(legGeom(), legMat, MAX * 6);
  antRMesh = new THREE.InstancedMesh(antennaGeom(1), legMat, MAX);
  antLMesh = new THREE.InstancedMesh(antennaGeom(-1), legMat, MAX);
  for (const m of [bodyMesh, legMesh, antRMesh, antLMesh]) { m.count = 0; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }
}

// ---------- 道 ----------
function buildRoute() {
  const bs = B.list.filter((b) => !b.collapsing);
  const pts = [];
  const nest = new THREE.Vector2(NEST.x, NEST.z);
  if (!bs.length) {
    const cx = (NEST.x + TOWN.x) / 2, cz = (NEST.z + TOWN.z) / 2;
    pts.push(nest.clone());
    for (let k = 1; k < 6; k++) {
      const a = Math.atan2(NEST.z - cz, NEST.x - cx) + (k / 6) * Math.PI * 2;
      pts.push(new THREE.Vector2(cx + Math.cos(a) * 0.13, cz + Math.sin(a) * 0.09));
    }
  } else {
    // 巣から近い順にまわる
    const rest = bs.slice();
    let cur = new THREE.Vector2(STAIRS.x, STAIRS.zt);
    const order = [];
    while (rest.length) {
      let bi = 0, bd = 1e9;
      rest.forEach((b, i) => { const d = Math.hypot(b.x - cur.x, b.z - cur.y); if (d < bd) { bd = d; bi = i; } });
      const b = rest.splice(bi, 1)[0];
      order.push(b); cur = new THREE.Vector2(b.x, b.z);
    }
    pts.push(nest.clone());
    // 大階段を通る
    const sb = new THREE.Vector2(STAIRS.x, STAIRS.zb), st = new THREE.Vector2(STAIRS.x, STAIRS.zt);
    pts.push(new THREE.Vector2(STAIRS.x + 0.06, STAIRS.zb + 0.01), sb, st);
    for (let i = 0; i < order.length; i++) {
      const b = order[i];
      const prev = i === 0 ? st : new THREE.Vector2(order[i - 1].x, order[i - 1].z);
      const next = i === order.length - 1 ? nest : new THREE.Vector2(order[i + 1].x, order[i + 1].z);
      const r = b.R + 0.011;
      let a0 = Math.atan2(prev.y - b.z, prev.x - b.x), a1 = Math.atan2(next.y - b.z, next.x - b.x);
      let d = a1 - a0; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
      // 建物のまわりを半分ほど回る
      const sweep = d >= 0 ? -(Math.PI * 2 - d) : (Math.PI * 2 + d);
      const use = Math.abs(sweep) > Math.PI * 1.3 ? d : sweep * 0.5;
      const n = 3;
      for (let k = 0; k <= n; k++) {
        const a = a0 + (use * k) / n;
        pts.push(new THREE.Vector2(b.x + Math.cos(a) * r, b.z + Math.sin(a) * r));
      }
    }
  }
  // 建物を突き抜けないように回り道
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], c = pts[(i + 1) % pts.length];
      for (const b of bs) {
        const vx = c.x - a.x, vz = c.y - a.y;
        const L2 = vx * vx + vz * vz || 1e-9;
        const t = Math.max(0, Math.min(1, ((b.x - a.x) * vx + (b.z - a.y) * vz) / L2));
        const px = a.x + vx * t, pz = a.y + vz * t;
        const dd = Math.hypot(px - b.x, pz - b.z);
        if (dd < b.R + 0.007 && t > 0.02 && t < 0.98) {
          let nx = px - b.x, nz = pz - b.z;
          if (dd < 1e-4) { nx = -vz; nz = vx; }
          const nl = Math.hypot(nx, nz);
          pts.splice(i + 1, 0, new THREE.Vector2(b.x + nx / nl * (b.R + 0.013), b.z + nz / nl * (b.R + 0.013)));
          break;
        }
      }
    }
  }
  for (const p of pts) { p.x = Math.max(HF.x0 + 0.02, Math.min(HF.x1 - 0.02, p.x)); p.y = Math.max(HF.z0 + 0.02, Math.min(HF.z1 - 0.02, p.y)); }
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, 0, p.y)), true, 'centripetal');
  const L = curve.getLength();
  const n = Math.max(40, Math.round(L / 0.003));
  const sp = curve.getSpacedPoints(n);
  const px = new Float32Array(n), pz = new Float32Array(n);
  for (let i = 0; i < n; i++) { px[i] = sp[i].x; pz[i] = sp[i].z; }
  return { px, pz, n, L, ds: L / n };
}
function routeAt(s, out) {
  const r = route;
  let f = (s / r.ds) % r.n; if (f < 0) f += r.n;
  const i = Math.floor(f), j = (i + 1) % r.n, t = f - i;
  out.x = r.px[i] + (r.px[j] - r.px[i]) * t;
  out.z = r.pz[i] + (r.pz[j] - r.pz[i]) * t;
  return out;
}
function nearestS(x, z) {
  let best = 0, bd = 1e9;
  for (let i = 0; i < route.n; i++) { const d = (route.px[i] - x) ** 2 + (route.pz[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
  return best * route.ds;
}
function sigOf() { return B.list.filter((b) => !b.collapsing).map((b) => b.id).join(','); }

// ---------- アリ ----------
function spawn() {
  const dir = ants.length % 3 === 2 ? -1 : 1;
  const a = {
    x: NEST.x, z: NEST.z, y: 0, hx: Math.random() - 0.5, hz: Math.random() - 0.5,
    speed: 0.019 + Math.random() * 0.006, dir, lat: (dir > 0 ? 1 : -1) * (0.0012 + Math.random() * 0.0012),
    s: 0, state: 'emerge', t: 0, item: null, phase: Math.random() * 6.28, ph2: Math.random() * 6.28,
    rise: 0, wave: 0, lookT: Math.random(), stampT: 0, pause: 0, target: null, climb: null, cool: 0,
  };
  const hl = Math.hypot(a.hx, a.hz) || 1; a.hx /= hl; a.hz /= hl;
  a.s = route ? nearestS(NEST.x, NEST.z) : 0;
  ants.push(a);
}

const tmp = { x: 0, z: 0 };
const eye = { x: 0, z: 0, r: 0 };
export function setEye(x, z, r) { eye.x = x; eye.z = z; eye.r = r; }

function steerTo(a, tx, tz, dt, speed) {
  const dx = tx - a.x, dz = tz - a.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) return d;
  // 向きをなめらかに
  const tx1 = dx / d, tz1 = dz / d;
  const k = Math.min(1, dt * 7);
  a.hx += (tx1 - a.hx) * k; a.hz += (tz1 - a.hz) * k;
  const hl = Math.hypot(a.hx, a.hz) || 1; a.hx /= hl; a.hz /= hl;
  const step = Math.min(d, speed * dt);
  a.x += a.hx * step; a.z += a.hz * step;
  // 建物をよける
  for (const b of B.list) {
    const ex = a.x - b.x, ez = a.z - b.z, ed = Math.hypot(ex, ez);
    const m = b.R + 0.0035;
    if (ed < m && ed > 1e-6 && a.state !== 'climb') { a.x = b.x + ex / ed * m; a.z = b.z + ez / ed * m; }
  }
  // 低い視点のとき、カメラ（見ている目）の足もとはよけて通る
  if (eye.r > 0) {
    const ex = a.x - eye.x, ez = a.z - eye.z, ed = Math.hypot(ex, ez);
    if (ed < eye.r && ed > 1e-6) {
      const push = Math.min(eye.r - ed, dt * 0.03);
      a.x += ex / ed * push; a.z += ez / ed * push;
    }
  }
  return d;
}

function slotNear(b, a) {
  b.decor = (b.decor || 0) + 1;
  const ang = Math.atan2(a.z - b.z, a.x - b.x) + (Math.random() - 0.5) * 0.9;
  const ring = Math.floor((b.decor - 1) / 14);
  const r = b.R + 0.0045 + ring * 0.0055 + Math.random() * 0.002;
  return { x: b.x + Math.cos(ang) * r, z: b.z + Math.sin(ang) * r, ang, b };
}

const up = new THREE.Vector3(), fw = new THREE.Vector3(), rt = new THREE.Vector3(), pos = new THREE.Vector3();
const Tb = new THREE.Matrix4();
const M = new THREE.Matrix4(), Mi = new THREE.Matrix4(), Ml = new THREE.Matrix4(), R1 = new THREE.Matrix4(), R2 = new THREE.Matrix4(), Tm = new THREE.Matrix4();
const qv = new THREE.Quaternion();

function groundFrame(a) {
  const e = 0.003;
  const hx = T.heightAt(a.x + e, a.z) - T.heightAt(a.x - e, a.z);
  const hz = T.heightAt(a.x, a.z + e) - T.heightAt(a.x, a.z - e);
  up.set(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
  fw.set(a.hx, 0, a.hz);
  rt.crossVectors(fw, up).normalize();
  fw.crossVectors(up, rt).normalize();
  pos.set(a.x, T.heightAt(a.x, a.z), a.z);
}

export function update(dt, time, D, quiet) {
  if (!route || sigOf() !== routeSig) {
    routeSig = sigOf();
    route = buildRoute();
    for (const a of ants) if (a.state === 'route') { a.state = 'rejoin'; }
  }
  // 少しずつ増える
  const start = 13;
  if (D.t > start) {
    const want = Math.min(MAX, 3 + Math.floor((D.t - start) / 4.5));
    spawnT -= dt;
    if (ants.length < want && spawnT <= 0) { spawn(); spawnT = 1.6 + Math.random(); }
  }
  const looseItems = IT.loose();
  for (const a of ants) {
    a.t += dt;
    a.cool = Math.max(0, a.cool - dt);
    let moving = true;
    if (a.wave > 0) { a.wave -= dt; moving = false; }
    if (a.pause > 0) { a.pause -= dt; moving = false; }
    if (moving) {
      switch (a.state) {
        case 'emerge': {
          a.rise = Math.min(1, a.rise + dt * 1.4);
          if (a.rise >= 1) { a.state = 'rejoin'; }
          steerTo(a, NEST.x + a.hx * 0.004, NEST.z + a.hz * 0.004, dt, a.speed * 0.4);
          break;
        }
        case 'rejoin': {
          const s = nearestS(a.x, a.z);
          routeAt(s, tmp);
          const d0 = Math.hypot(tmp.x - a.x, tmp.z - a.z);
          routeAt(s + a.dir * 0.008, tmp);
          steerTo(a, tmp.x, tmp.z, dt, a.speed);
          if (d0 < 0.005) { a.state = 'route'; a.s = s; }
          break;
        }
        case 'route': {
          a.s += a.dir * a.speed * dt;
          routeAt(a.s + a.dir * 0.006, tmp);
          // 右側通行（すれちがえるように）
          const nx = -a.hz, nz = a.hx;
          const wob = Math.sin(a.t * 2.3 + a.ph2) * 0.0012;
          steerTo(a, tmp.x + nx * (a.lat + wob), tmp.z + nz * (a.lat + wob), dt, a.speed * 1.08);
          a.lookT -= dt;
          if (a.lookT <= 0) {
            a.lookT = 0.4 + Math.random() * 0.3;
            if (!a.item && a.cool <= 0) {
              let best = null, bd = 0.065;
              for (const it of looseItems) {
                if (it.claimed) continue;
                if (it.kind === 'twig' && it.sc > 0.62) continue; // 大きすぎる枝は運ばない
                const d = Math.hypot(it.x - a.x, it.z - a.z);
                if (d < bd) { bd = d; best = it; }
              }
              if (best) { best.claimed = a; a.target = best; a.state = 'toItem'; }
            } else if (a.item && a.cool <= 0) {
              const alive = B.list.filter((b) => !b.collapsing);
              let tb = null;
              for (const b of alive) if (Math.hypot(a.x - b.x, a.z - b.z) < b.R + 0.024) tb = b;
              if (tb) {
                if (a.item.kind === 'petal' && !tb.flag && Math.random() < 0.5 && tb.H > 0.03) {
                  a.climb = { b: tb, th: Math.atan2(a.z - tb.z, a.x - tb.x), u: 0, up: true };
                  tb.flag = a.item;
                  const sl = { x: tb.x + Math.cos(a.climb.th) * (tb.R + 0.002), z: tb.z + Math.sin(a.climb.th) * (tb.R + 0.002) };
                  a.target = sl; a.state = 'toClimb';
                } else { a.target = slotNear(tb, a); a.state = 'toDrop'; }
              } else if (!alive.length && Math.hypot(a.x - NEST.x, a.z - NEST.z) < 0.035) {
                const ang = Math.atan2(a.z - NEST.z, a.x - NEST.x) + (Math.random() - 0.5);
                const r = 0.017 + Math.random() * 0.008;
                a.target = { x: NEST.x + Math.cos(ang) * r, z: NEST.z + Math.sin(ang) * r, ang, b: null };
                a.state = 'toDrop';
              }
            }
          }
          break;
        }
        case 'toItem': {
          const it = a.target;
          if (!it || it.state !== 'loose') { a.state = 'rejoin'; a.target = null; break; }
          const d = steerTo(a, it.x, it.z, dt, a.speed);
          if (d < 0.0035) {
            a.pause = 0.5;
            it.state = 'carried'; it.claimed = null; a.item = it; a.target = null;
            a.state = 'rejoin'; a.cool = 1.5;
            hooks.pick && hooks.pick(a);
          }
          break;
        }
        case 'toDrop': {
          const sl = a.target;
          const d = steerTo(a, sl.x, sl.z, dt, a.speed);
          if (d < 0.003 || (sl.b && sl.b.dead)) {
            a.pause = 0.55;
            const it = a.item;
            if (it) {
              const gy = T.heightAt(sl.x, sl.z);
              const lean = it.kind === 'petal' ? -0.25 - Math.random() * 0.35 : -0.15;
              const yaw = it.kind === 'petal' ? -sl.ang + Math.PI / 2 + (Math.random() - 0.5) * 0.8 : -sl.ang + (Math.random() - 0.5) * 0.4;
              it.mat = null;
              IT.placeAt(it, sl.x, gy + 0.0002, sl.z, yaw, lean);
              hooks.drop && hooks.drop(a);
            }
            a.item = null; a.target = null; a.state = 'rejoin'; a.cool = 2.5;
          }
          break;
        }
        case 'toClimb': {
          const sl = a.target;
          const c = a.climb;
          if (!c || c.b.dead || c.b.collapsing) { if (c) c.b.flag = null; a.climb = null; a.state = 'toDrop'; a.target = c ? slotNear(c.b, a) : { x: a.x, z: a.z, ang: 0, b: null }; break; }
          const d = steerTo(a, sl.x, sl.z, dt, a.speed);
          if (d < 0.003) { a.state = 'climb'; c.u = 0.0; }
          break;
        }
        case 'climb': {
          const c = a.climb;
          if (c.b.dead || c.b.collapsing) { c.b.flag = null; a.climb = null; a.state = 'rejoin'; break; }
          const len = c.b.H + c.b.R;
          c.u += (c.up ? 1 : -1) * (a.speed * 0.8 / len) * dt;
          if (c.up && c.u >= 0.97) {
            c.u = 0.97; c.up = false; a.pause = 0.8;
            const it = a.item;
            if (it) {
              it.mat = null;
              IT.placeAt(it, c.b.x, c.b.y + c.b.H * c.b.sy - 0.0005, c.b.z, Math.random() * 6.28, 0);
              it.roll = 1.3; it.y += 0.0045 * it.sc;
              IT.markDirty();
              hooks.flag && hooks.flag(a, c.b);
            }
            a.item = null;
          }
          if (!c.up && c.u <= 0) { a.climb = null; a.state = 'rejoin'; a.cool = 3; a.x = c.b.x + Math.cos(c.th) * (c.b.R + 0.004); a.z = c.b.z + Math.sin(c.th) * (c.b.R + 0.004); }
          break;
        }
      }
      a.phase += dt * a.speed / 0.0048 * Math.PI * 2;
    }
    // 足あと（道がだんだん濃くなる）
    a.stampT -= dt;
    if (a.stampT <= 0 && a.state !== 'climb' && a.state !== 'emerge') { T.trailStamp(a.x, a.z, 0.028); a.stampT = 0.16; }
  }
  writeMatrices(time);
}

function climbFrame(a) {
  const c = a.climb;
  const b = c.b;
  const p0 = B.worldSurfacePoint(b, c.th, Math.max(0, c.u - 0.01), new THREE.Vector3());
  const p1 = B.worldSurfacePoint(b, c.th, Math.min(1, c.u + 0.01), new THREE.Vector3());
  const ps = B.worldSurfacePoint(b, c.th + 0.02, c.u, new THREE.Vector3());
  const pc = B.worldSurfacePoint(b, c.th, c.u, new THREE.Vector3());
  fw.subVectors(p1, p0).normalize();
  const side = ps.sub(pc).normalize();
  up.crossVectors(side, fw).normalize();
  // 外向きにする
  const out = new THREE.Vector3(pc.x - b.x, 0.3, pc.z - b.z);
  if (up.dot(out) < 0) up.negate();
  if (!c.up) fw.negate();
  rt.crossVectors(fw, up).normalize();
  fw.crossVectors(up, rt).normalize();
  pos.copy(pc);
  a.x = pc.x; a.z = pc.z;
}

function writeMatrices(time) {
  let n = 0, nl = 0;
  for (const a of ants) {
    if (a.state === 'climb') climbFrame(a); else groundFrame(a);
    const sink = a.state === 'emerge' ? (1 - a.rise) * 0.006 : 0;
    pos.addScaledVector(up, -sink);
    M.makeBasis(fw, up, rt);
    // 立ち上がって手をふる（触角をふる）
    if (a.wave > 0) { R1.makeRotationZ(0.35 * Math.min(1, a.wave * 3)); M.multiply(R1); }
    if (a.pause > 0 && !a.item) { R1.makeRotationZ(-0.12); M.multiply(R1); }
    M.setPosition(pos);
    bodyMesh.setMatrixAt(n, M);
    // 足
    for (let k = 0; k < 6; k++) {
      const h = HIPS[k];
      const ps = a.phase + (h.g ? Math.PI : 0);
      const moving = a.pause <= 0 && a.wave <= 0;
      const sw = moving ? Math.sin(ps) * 0.32 : 0;
      const lift = moving ? Math.max(0, Math.cos(ps)) * 0.38 : 0;
      const alpha = h.a + (h.L ? -sw : sw);
      Tm.makeTranslation(h.p[0] * S, h.p[1] * S, h.p[2] * S);
      R1.makeRotationY(alpha);
      R2.makeRotationX(-lift);
      Ml.copy(M).multiply(Tm).multiply(R1).multiply(R2);
      legMesh.setMatrixAt(nl++, Ml);
    }
    // 触角
    const amp = a.wave > 0 ? 0.55 : 0.18;
    for (const side of [1, -1]) {
      Tm.makeTranslation(ATTACH[0] * S, ATTACH[1] * S, ATTACH[2] * S * side);
      R1.makeRotationZ(Math.sin(time * 6.5 + a.ph2 + side) * amp - 0.1);
      R2.makeRotationY(Math.sin(time * 4.3 + a.ph2 * 2 + side * 0.7) * amp * 0.8 * side);
      Ml.copy(M).multiply(Tm).multiply(R2).multiply(R1);
      (side > 0 ? antRMesh : antLMesh).setMatrixAt(n, Ml);
    }
    // 運んでいるもの
    if (a.item) {
      const it = a.item;
      const sc = it.sc;
      Tm.makeTranslation(3.4 * S, 1.6 * S, 0);
      if (it.kind === 'petal') {
        // 葉を運ぶアリのように、花びらを帆のように立てて運ぶ（根もとをくわえる）
        R1.makeRotationZ(1.75 + Math.sin(time * 3 + a.ph2) * 0.07);
        R2.makeRotationX(Math.PI / 2);
        Tb.makeTranslation(0.0125 * 0.45 * sc, 0, 0);
      } else {
        // 小枝ははしをくわえて、背中の上へななめに
        R1.makeRotationZ(-0.28 + Math.sin(time * 3 + a.ph2) * 0.04);
        R2.makeRotationY(0.12);
        Tb.makeTranslation(-0.0125 * sc, -0.0008 * sc, 0);
      }
      if (!it.mat) it.mat = new THREE.Matrix4();
      it.mat.copy(M).multiply(Tm).multiply(R1).multiply(R2).multiply(Tb);
      it.mat.scale(new THREE.Vector3(sc, sc, sc));
      it.x = a.x; it.z = a.z;
    }
    n++;
  }
  bodyMesh.count = n; antRMesh.count = n; antLMesh.count = n; legMesh.count = nl;
  for (const m of [bodyMesh, legMesh, antRMesh, antLMesh]) m.instanceMatrix.needsUpdate = true;
}

// 画面の近くのアリを探す（タップで触角をふる）
export function pick(camera, sx, sy, w, h, radius) {
  let best = null, bd = radius;
  const v = new THREE.Vector3();
  for (const a of ants) {
    v.set(a.x, T.heightAt(a.x, a.z) + 0.002, a.z).project(camera);
    if (v.z > 1) continue;
    const px = (v.x + 1) / 2 * w, py = (1 - v.y) / 2 * h;
    const d = Math.hypot(px - sx, py - sy);
    if (d < bd) { bd = d; best = a; }
  }
  if (best) { best.wave = 1.4; }
  return best;
}
export function count() { return ants.length; }
