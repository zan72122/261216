import * as THREE from 'three';

// 容器の「内側の形」＝ 抜いたあとの砂の建物の形
// fn(theta, u) -> [r, y]   u: 0=口（地面）… 1=てっぺんの中心
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// ---- プリンカップ（溝が柱になる） ----
const PUD = { R0: 0.037, R1: 0.0275, H: 0.056, N: 18, fil: 0.0035 };
function pudding(th, u) {
  const { R0, R1, H, N, fil } = PUD;
  const hs = H - fil;
  if (u <= 0.72) {
    const t = u / 0.72;
    const y = t * hs;
    let r = lerp(R0, R1 + 0.0005, t);
    const plinth = 1 - smooth(0.07, 0.10, t);
    const capital = Math.exp(-(((t - 0.885) / 0.018) ** 2));
    const a = (1 - plinth) * (1 - smooth(0.83, 0.86, t)) ;
    const col = Math.pow(Math.abs(Math.cos(N * th / 2)), 0.45);
    r = r * (1 + 0.075 * a * (col - 0.72));
    r += 0.0016 * plinth + 0.0011 * capital + 0.0018 * Math.pow(1 - t, 14);
    // 柱の上下のくびれ
    r -= 0.0007 * Math.exp(-(((t - 0.115) / 0.012) ** 2));
    return [r, y];
  } else if (u <= 0.80) {
    const t = (u - 0.72) / 0.08;
    const ang = t * Math.PI / 2;
    return [R1 - fil + fil * Math.cos(ang) + 0.0005 * (1 - t), hs + fil * Math.sin(ang)];
  }
  const t = (u - 0.80) / 0.20;
  const r = (R1 - fil) * (1 - t);
  const ring = smooth(0.66 * R1, 0.61 * R1, r);
  return [r, H + 0.0011 * ring - 0.0005 * Math.exp(-(((r - 0.64 * R1) / 0.0012) ** 2))];
}

// ---- ゼリー型（花の形の王冠） ----
const JEL = { R0: 0.046, H: 0.05, N: 8 };
function jelly(th, u) {
  const { R0, H, N } = JEL;
  let r, y, A;
  if (u <= 0.42) {
    const t = u / 0.42;
    y = t * 0.025;
    r = R0 * (1 - 0.09 * t * t + 0.025 * Math.sin(t * Math.PI));
    A = 0.11;
  } else if (u <= 0.52) {
    const t = (u - 0.42) / 0.10;
    const ang = t * Math.PI / 2;
    r = lerp(0.91 * R0, 0.70 * R0, Math.sin(ang));
    y = 0.025 + 0.004 * (1 - Math.cos(ang));
    A = lerp(0.11, 0.08, t);
  } else if (u <= 0.93) {
    const t = (u - 0.52) / 0.41;
    const ang = t * Math.PI / 2;
    r = 0.70 * R0 * Math.cos(ang) * (1 - 0.1 * t) + 0.06 * R0 * t;
    y = 0.029 + 0.017 * Math.sin(ang);
    A = 0.08 * (1 - t * 0.85);
  } else {
    const t = (u - 0.93) / 0.07;
    r = 0.06 * R0 * Math.cos(t * Math.PI / 2);
    y = 0.046 + 0.004 * Math.sin(t * Math.PI / 2);
    A = 0;
  }
  const tw = th + 0.45 * u;
  const lobe = Math.pow(Math.abs(Math.cos(N * tw / 2)), 0.65);
  r *= 1 + A * (lobe - 0.6);
  r += 0.0012 * Math.pow(Math.max(0, 1 - u / 0.42), 12);
  return [r, y * (H / 0.05)];
}

// ---- お椀（まるい屋根） ----
const BOWL = { R0: 0.056, H: 0.043 };
function bowl(th, u) {
  const { R0, H } = BOWL;
  const a = u * Math.PI / 2;
  let r = R0 * Math.cos(a);
  let y = H * Math.pow(Math.sin(a), 0.82);
  r += 0.0012 * Math.pow(1 - u, 14);
  // ろくろ目（とても浅い）
  r += 0.00012 * Math.sin(y * 950) * (1 - u);
  return [Math.max(r, 0), y];
}

// ---- 城バケツ（ぎざぎざの城壁・レンガ・窓・とびら） ----
const BUCK = { R0: 0.058, R1: 0.047, HS: 0.084, MH: 0.013, N: 8, door: Math.PI / 2 };
function merlon(th) {
  const f = ((th / TAU) * BUCK.N % 1 + 1) % 1;
  return smooth(0.0, 0.035, f) * (1 - smooth(0.465, 0.5, f));
}
function angDist(a, b) { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
function archMask(dx, y, y0, y1, hw) {
  // y0..y1 の長方形＋上に半円
  const yc = y1;
  const inRect = smooth(hw, hw - 0.0012, Math.abs(dx)) * smooth(y0 - 0.0006, y0 + 0.0006, y) * (y <= yc ? 1 : 0);
  const rr = Math.hypot(dx, y - yc);
  const inArc = y > yc ? smooth(hw, hw - 0.0012, rr) : 0;
  return Math.max(inRect, inArc);
}
function bucket(th, u) {
  const { R0, R1, HS, MH } = BUCK;
  const m = merlon(th);
  const topY = HS + MH * m;
  const rs = (y) => lerp(R0, R1, clamp(y / HS, 0, 1));
  if (u <= 0.76) {
    const t = u / 0.76;
    const y = t * topY;
    let r = rs(y);
    // レンガ
    const row = Math.floor(y / 0.0082);
    const yy = y - row * 0.0082;
    const mortarH = Math.exp(-(((yy - 0.0041) / 0.0042) ** 8)) ; // 1 中央, 0 目地
    const nb = 22;
    const ph = (th / TAU) * nb + (row % 2) * 0.5;
    const fx = ph - Math.floor(ph);
    const mortarV = Math.exp(-(((fx - 0.5) / 0.47) ** 8));
    const brick = mortarH * mortarV;
    const bz = (y < topY - 0.0018 && y > 0.004) ? 1 : 0;
    r -= 0.00075 * (1 - brick) * bz;
    // 窓（2つ）ととびら
    const R = r;
    const dW1 = angDist(th, BUCK.door + Math.PI * 0.62) * R;
    const dW2 = angDist(th, BUCK.door - Math.PI * 0.62) * R;
    const dW3 = angDist(th, BUCK.door + Math.PI) * R;
    const dD = angDist(th, BUCK.door) * R;
    const w = Math.max(archMask(dW1, y, 0.046, 0.059, 0.0055), archMask(dW2, y, 0.046, 0.059, 0.0055), archMask(dW3, y, 0.050, 0.062, 0.0050));
    const d = archMask(dD, y, -0.01, 0.021, 0.0095);
    r -= 0.0026 * w + 0.0034 * d;
    // 根元のすそ
    r += 0.0016 * Math.pow(1 - t, 16);
    return [r, y];
  } else if (u <= 0.82) {
    const t = (u - 0.76) / 0.06;
    return [rs(HS) - 0.0095 * t, topY + 0.0008 * Math.sin(t * Math.PI)];
  } else if (u <= 0.87) {
    const t = (u - 0.82) / 0.05;
    return [rs(HS) - 0.0095 - 0.0008 * t, lerp(topY, HS - 0.004, t)];
  }
  const t = (u - 0.87) / 0.13;
  const r0 = rs(HS) - 0.0103;
  return [r0 * (1 - t), HS - 0.004 + 0.0012 * smooth(0.5, 1.0, t)];
}

export const SHAPES = {
  pudding: { fn: pudding, R0: PUD.R0 + 0.0016, H: PUD.H, Nt: 216, Nu: 120, thick: 0.0011 },
  jelly: { fn: jelly, R0: JEL.R0 * 1.03, H: JEL.H, Nt: 192, Nu: 100, thick: 0.0009 },
  bowl: { fn: bowl, R0: BOWL.R0 + 0.0012, H: BOWL.H, Nt: 128, Nu: 64, thick: 0.0035 },
  bucket: { fn: bucket, R0: BUCK.R0 + 0.0016, H: BUCK.HS + BUCK.MH, Nt: 264, Nu: 170, thick: 0.0021, door: BUCK.door },
};
export const ORDER = ['pudding', 'jelly', 'bowl', 'bucket'];

// 回転体（θ方向に変形あり）のジオメトリ
function surfaceGeom(fn, Nt, Nu, offset = 0, withCap = true) {
  const pos = [];
  for (let j = 0; j <= Nu; j++) {
    const u = j / Nu;
    for (let i = 0; i < Nt; i++) {
      const th = (i / Nt) * TAU;
      const [r, y] = fn(th, u);
      pos.push(r * Math.cos(th), y, r * Math.sin(th));
    }
  }
  const index = [];
  for (let j = 0; j < Nu; j++) for (let i = 0; i < Nt; i++) {
    const a = j * Nt + i, b = j * Nt + (i + 1) % Nt, c = (j + 1) * Nt + i, d = (j + 1) * Nt + (i + 1) % Nt;
    index.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  if (offset !== 0) {
    const p = g.attributes.position, n = g.attributes.normal;
    for (let k = 0; k < p.count; k++) {
      p.setXYZ(k, p.getX(k) + n.getX(k) * offset, p.getY(k) + n.getY(k) * offset, p.getZ(k) + n.getZ(k) * offset);
    }
    g.computeVertexNormals();
  }
  if (!withCap) return g;
  // 口の面（砂の底）：別の頂点で下向き
  const capPos = [0, -0.0014, 0];
  for (let i = 0; i < Nt; i++) { capPos.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); }
  const capIdx = [];
  for (let i = 0; i < Nt; i++) capIdx.push(0, 1 + i, 1 + ((i + 1) % Nt));
  const cg = new THREE.BufferGeometry();
  cg.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3));
  cg.setIndex(capIdx);
  cg.computeVertexNormals();
  return mergeGeoms([g, cg]);
}

export function mergeGeoms(list) {
  const pos = [], nor = [], col = [], idx = [];
  let base = 0;
  const hasCol = list.every((g) => g.attributes.color);
  for (const g0 of list) {
    const g = g0;
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      if (hasCol) { const c = g.attributes.color; col.push(c.getX(i), c.getY(i), c.getZ(i)); }
    }
    if (g.index) { for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base); }
    else { for (let i = 0; i < p.count; i++) idx.push(i + base); }
    base += p.count;
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  m.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (hasCol) m.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  m.setIndex(idx);
  return m;
}

// 口のふち（輪）
function rimGeom(fn, Nt, radius, out, y = 0, flange = 0) {
  const pts = [];
  for (let i = 0; i < Nt; i++) {
    const th = (i / Nt) * TAU;
    const [r] = fn(th, 0);
    pts.push([th, r + out]);
  }
  const seg = 10;
  const pos = [], idx = [];
  for (let i = 0; i < Nt; i++) {
    const [th, r] = pts[i];
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * TAU;
      const rr = r + Math.cos(a) * (radius + flange * Math.max(0, Math.cos(a)));
      const yy = y + Math.sin(a) * radius * 0.8;
      pos.push(rr * Math.cos(th), yy, rr * Math.sin(th));
    }
  }
  for (let i = 0; i < Nt; i++) for (let k = 0; k < seg; k++) {
    const a = i * seg + k, b = ((i + 1) % Nt) * seg + k, c = i * seg + (k + 1) % seg, d = ((i + 1) % Nt) * seg + (k + 1) % seg;
    idx.push(a, b, c, c, b, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const cache = {};
export function getGeoms(type) {
  if (cache[type]) return cache[type];
  const sh = SHAPES[type];
  const sand = surfaceGeom(sh.fn, sh.Nt, sh.Nu, 0, true);
  sand.computeBoundingSphere();
  const shellOuter = surfaceGeom(sh.fn, Math.min(sh.Nt, 192), Math.min(sh.Nu, 110), sh.thick, false);
  const inner = surfaceGeom(sh.fn, Math.min(sh.Nt, 160), Math.min(sh.Nu, 90), 0.0004, false);
  const parts = [shellOuter];
  if (type === 'pudding') parts.push(rimGeom(sh.fn, 96, 0.0011, sh.thick * 0.5, 0.0004, 0.0024));
  if (type === 'jelly') parts.push(rimGeom(sh.fn, 128, 0.0009, sh.thick * 0.5, 0.0003, 0.0055));
  if (type === 'bowl') parts.push(rimGeom(sh.fn, 96, 0.0019, sh.thick * 0.5, 0.0, 0));
  if (type === 'bucket') parts.push(rimGeom(sh.fn, 128, 0.0022, sh.thick * 0.5, 0.0005, 0.001));
  if (type === 'bowl') {
    // 高台（外側の底の輪）
    const fh = 0.013 + sh.thick;
    const foot = new THREE.CylinderGeometry(0.026, 0.0285, fh, 48, 1, true);
    foot.translate(0, BOWL.H + sh.thick + 0.007 - fh / 2, 0);
    const ring = new THREE.RingGeometry(0.0248, 0.0262, 48);
    ring.rotateX(-Math.PI / 2);
    ring.translate(0, BOWL.H + sh.thick + 0.007, 0);
    parts.push(foot, ring);
  }
  const shell = mergeGeoms(parts);
  shell.computeBoundingSphere();
  cache[type] = { sand, shell, inner };
  return cache[type];
}

// 表面の1点（ワールド変換前）：パーティクルの出どころなど
export function surfacePoint(type, th, u) {
  const [r, y] = SHAPES[type].fn(th, u);
  return new THREE.Vector3(r * Math.cos(th), y, r * Math.sin(th));
}
// 高さ y での半径の目安
export function radiusAtHeight(type, y) {
  const sh = SHAPES[type];
  let best = 0;
  for (let k = 0; k <= 40; k++) {
    const u = k / 40;
    const [r, yy] = sh.fn(0.3, u);
    if (yy <= y + 0.002) best = Math.max(best, r);
    if (yy > y) { return Math.max(best, r); }
  }
  return best;
}

// ---- バケツの持ち手 ----
export function bucketHandle() {
  const R = SHAPES.bucket.R0 + 0.006;
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI;
    pts.push(new THREE.Vector3(Math.cos(a) * R, -Math.sin(a) * R * 0.95, 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const g = new THREE.TubeGeometry(curve, 48, 0.0018, 8, false);
  return g;
}

// ---- プラスチックのフォーク ----
export function forkGeom() {
  const s = new THREE.Shape();
  // 長さ方向 = +x（歯の先が +x）, 幅 = y
  const hw = 0.0058;
  s.moveTo(-0.085, -0.0042);
  s.quadraticCurveTo(-0.092, 0, -0.085, 0.0042);
  s.lineTo(-0.02, 0.0036);
  s.quadraticCurveTo(-0.004, hw * 0.9, 0.004, hw * 1.05);
  // 歯
  const tines = [hw * 1.05, hw * 0.52, 0.0, -hw * 0.52, -hw * 1.05];
  const tipX = 0.032;
  const tw = 0.0009;
  s.lineTo(tipX, tines[0]);
  s.lineTo(tipX, tines[0] - tw * 1.6);
  for (let k = 1; k < 4; k++) {
    const yv = (tines[k - 1] + tines[k]) / 2;
    s.lineTo(0.012, yv + tw);
    s.lineTo(0.012, yv - tw);
    s.lineTo(tipX, tines[k] + tw * 0.8);
    s.lineTo(tipX, tines[k] - tw * 0.8);
  }
  const yv = (tines[3] + tines[4]) / 2;
  s.lineTo(0.012, yv + tw);
  s.lineTo(0.012, yv - tw);
  s.lineTo(tipX, tines[4] + tw * 1.6);
  s.lineTo(tipX, tines[4]);
  s.lineTo(0.004, -hw * 1.05);
  s.quadraticCurveTo(-0.004, -hw * 0.9, -0.02, -0.0036);
  s.lineTo(-0.085, -0.0042);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.0016, bevelEnabled: true, bevelThickness: 0.0004, bevelSize: 0.0004, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, -0.0008);
  // 寝かせる：幅を z、厚みを y に
  g.rotateX(-Math.PI / 2);
  // 少しそらせる
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    p.setY(i, p.getY(i) + 0.00002 * (x * 100) ** 2 * (x < 0 ? 1 : 0.6));
  }
  g.computeVertexNormals();
  return g;
}
