/* d08 えきの でんしゃ — 小さな駅のホーム（3D枠 / Angelo 生成 GLB を使用）
 * 文字なし・タップとドラッグだけ・失敗なし。放置しても世界は動き続ける。
 * 座標：Three.js（Y 上）。ホームは z<0 側、線路は z≈1.6、カメラはホーム側(z<0)から線路を見る。
 */
(function () {
'use strict';
const T = window.THREE;
const Q = new URLSearchParams(location.search);
const FORCE_FALLBACK = Q.has('fallback');

// ---------------------------------------------------------------- utils
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
function dampAngle(a, b, k, dt) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * (1 - Math.exp(-k * dt));
}

// ---------------------------------------------------------------- world constants
const PLAT_Y = 0.5;          // ホーム上面
const EDGE_Z = 0.55;         // ホームの端（GLB の -0.2 から線路側へ延長）
const TRAIN_LIFT = 0.25;     // 電車の床をホームの高さに合わせる
const TRAIN_FLOOR = 0.45;    // 電車の床（ワールド）
const LANE_Z = -1.1;         // 動物が横に歩く通路
const WAIT_Z = -0.45;        // 待つ位置
const SEAT_Y = 0.88;         // ベンチの座面
const BENCH_LIFT = 0.28;
const BENCH_FRONT_Z = -3.42;  // ベンチの前（ホームの奥の端の手前）

// ---------------------------------------------------------------- renderer / scene / camera
const canvas = document.getElementById('c');
const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(pixelRatio);
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.toneMapping = T.NeutralToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
const MAX_ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());

const scene = new T.Scene();
const HORIZON = 0xe3f1fb;
scene.fog = new T.Fog(HORIZON, 28, 170);
scene.background = new T.Color(HORIZON);
const STATIC = new T.Group();   // 動かない飾り（最後に材質ごとにまとめる）
scene.add(STATIC);

const camera = new T.PerspectiveCamera(45, 1, 0.1, 500);
const CAM_POS = new T.Vector3(-0.2, 4.5, -11.4);
const CAM_TGT = new T.Vector3(-0.2, 1.65, 1.0);
camera.position.copy(CAM_POS);
camera.lookAt(CAM_TGT);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  const aspect = w / h;
  camera.aspect = aspect;
  const needTanH = 0.54;                     // 電車＋信号が横に収まる幅
  const tanV = Math.max(needTanH / aspect, 0.38);
  camera.fov = (2 * Math.atan(tanV) * 180) / Math.PI;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------- lights
const hemi = new T.HemisphereLight(0xd6ecff, 0x9cbf84, 1.05);
scene.add(hemi);
const sun = new T.DirectionalLight(0xfff1dc, 2.5);
sun.position.set(7.5, 14, -9);
sun.target.position.set(-1, 0, -0.5);
scene.add(sun, sun.target);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 11, bottom: -11, near: 1, far: 50 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.025;
sun.shadow.radius = 3;
const SUN_DIR = sun.position.clone().sub(sun.target.position).normalize();

try {
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new T.RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.42;
} catch (e) { /* 環境マップなしでも動く */ }

// ---------------------------------------------------------------- canvas textures
function canvasTex(w, h, draw, opt) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  if (!opt || opt.repeat !== false) { t.wrapS = t.wrapT = T.RepeatWrapping; }
  t.anisotropy = MAX_ANISO;
  return t;
}
function speckle(g, w, h, n, cols, rmin, rmax, alpha) {
  for (let i = 0; i < n; i++) {
    g.globalAlpha = alpha * rand(0.4, 1);
    g.fillStyle = pick(cols);
    const r = rand(rmin, rmax);
    const x = Math.random() * w, y = Math.random() * h;
    g.fillRect(x, y, r, r);
    // 継ぎ目が出ないように端をまたぐ点を反対側にも描く
    if (x + r > w) g.fillRect(x - w, y, r, r);
    if (y + r > h) g.fillRect(x, y - h, r, r);
  }
  g.globalAlpha = 1;
}
const TEX = {};
TEX.grass = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#72a24f'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 900, ['#679846', '#7fae5a', '#86b162', '#5a8a3e', '#8f9f55'], 10, 34, 0.35);
  g.lineCap = 'round';
  for (let i = 0; i < 7000; i++) {
    const x = Math.random() * w, y = Math.random() * h, l = rand(3, 9);
    g.strokeStyle = pick(['#7aab57', '#5f9444', '#8dbb69', '#517f39', '#98c272', '#a3a865']);
    g.globalAlpha = rand(0.35, 0.9);
    g.lineWidth = rand(1, 2);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + rand(-2, 2), y - l); g.stroke();
  }
  g.globalAlpha = 1;
});
TEX.concrete = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#d4cdc1'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 500, ['#c9c1b4', '#ddd7cc', '#cfc7ba'], 18, 60, 0.35);
  speckle(g, w, h, 9000, ['#a9a297', '#e9e4da', '#b8b0a3', '#8f887d'], 1, 2.4, 0.5);
  g.strokeStyle = 'rgba(120,112,100,0.35)'; g.lineWidth = 2;
  for (let k = 0; k <= 2; k++) {
    g.beginPath(); g.moveTo(0, k * h / 2); g.lineTo(w, k * h / 2); g.stroke();
    g.beginPath(); g.moveTo(k * w / 2, 0); g.lineTo(k * w / 2, h); g.stroke();
  }
});
TEX.ballast = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#7f7a73'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * w, y = Math.random() * h, r = rand(3, 8);
    const v = (rand(95, 175)) | 0;
    g.fillStyle = 'rgba(30,26,22,0.35)';
    g.beginPath(); g.ellipse(x + 1.5, y + 2, r, r * 0.75, 0, 0, 7); g.fill();
    g.fillStyle = `rgb(${v},${v - 4},${v - 9})`;
    g.beginPath(); g.ellipse(x, y, r, r * 0.75, rand(0, 3), 0, 7); g.fill();
  }
});
// ホームの端：白線・黄色い点字ブロック（v=0 が z=-0.2、v=1 が z=0.55）
TEX.edge = canvasTex(256, 512, (g, w, h) => {
  g.fillStyle = '#d4cdc1'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 3000, ['#a9a297', '#e9e4da', '#b8b0a3'], 1, 2.4, 0.5);
  const vz = (z) => h - ((z + 0.2) / 0.75) * h;     // canvas の上が v=1
  // 黄色い点字ブロック
  const y0 = vz(0.17), y1 = vz(-0.05);
  g.fillStyle = '#f2c230'; g.fillRect(0, y0, w, y1 - y0);
  g.fillStyle = '#e0ad1c';
  const n = 6, dx = w / n, dy = (y1 - y0) / 4;
  for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) {
    const cx = dx * (i + 0.5), cy = y0 + dy * (j + 0.5);
    g.beginPath(); g.arc(cx + 1.5, cy + 2, dx * 0.26, 0, 7); g.fill();
  }
  g.fillStyle = '#fbe07a';
  for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) {
    const cx = dx * (i + 0.5), cy = y0 + dy * (j + 0.5);
    g.beginPath(); g.arc(cx, cy, dx * 0.24, 0, 7); g.fill();
  }
  // 白線と縁
  g.fillStyle = '#f7f6f2'; g.fillRect(0, vz(0.5), w, vz(0.43) - vz(0.5));
  g.fillStyle = '#b3ab9f'; g.fillRect(0, 0, w, vz(0.52));
});
TEX.interior = canvasTex(128, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#fff6e0'); gr.addColorStop(0.55, '#efe1c4'); gr.addColorStop(0.78, '#cdbb9c'); gr.addColorStop(1, '#8f8170');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  // 座席と手すり
  g.fillStyle = '#4f8f84'; g.fillRect(0, h * 0.66, w, h * 0.16);
  g.fillStyle = '#c9ccd2'; g.fillRect(w * 0.18, 0, 6, h * 0.8);
  g.fillStyle = '#f9f3e4'; g.fillRect(0, 0, w, 10);
}, { repeat: false });
TEX.glass = canvasTex(128, 128, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.beginPath(); g.moveTo(w * 0.15, h); g.lineTo(w * 0.42, 0); g.lineTo(w * 0.55, 0); g.lineTo(w * 0.28, h); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.3)';
  g.beginPath(); g.moveTo(w * 0.6, h); g.lineTo(w * 0.82, 0); g.lineTo(w * 0.88, 0); g.lineTo(w * 0.66, h); g.fill();
}, { repeat: false });
TEX.leaf = canvasTex(64, 64, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#ffffff';
  g.beginPath(); g.moveTo(4, h / 2); g.quadraticCurveTo(w / 2, -6, w - 4, h / 2); g.quadraticCurveTo(w / 2, h + 6, 4, h / 2); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(6, h / 2); g.lineTo(w - 6, h / 2); g.stroke();
}, { repeat: false });
TEX.petal = canvasTex(64, 64, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  const gr = g.createRadialGradient(w / 2, h * 0.7, 2, w / 2, h / 2, w / 2);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#f2f2f2');
  g.fillStyle = gr;
  g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.3, h * 0.44, 0, 0, 7); g.fill();
}, { repeat: false });
TEX.glow = canvasTex(128, 128, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}, { repeat: false });
TEX.mark = canvasTex(256, 64, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#3fae7c';
  // 乗車位置の三角マーク（文字なし）
  g.beginPath(); g.moveTo(8, 8); g.lineTo(70, 32); g.lineTo(8, 56); g.fill();
  g.beginPath(); g.moveTo(w - 8, 8); g.lineTo(w - 70, 32); g.lineTo(w - 8, 56); g.fill();
  g.fillRect(100, 26, 56, 12);
}, { repeat: false });

// ---------------------------------------------------------------- materials
const MAT_CACHE = new Map();
function std(color, rough, extra) {
  const key = color + '|' + rough + '|' + (extra ? JSON.stringify(extra) : '');
  if (!extra && MAT_CACHE.has(key)) return MAT_CACHE.get(key);
  const m = new T.MeshStandardMaterial(Object.assign({ color, roughness: rough === undefined ? 0.85 : rough, metalness: 0 }, extra || {}));
  if (!extra) MAT_CACHE.set(key, m);
  return m;
}
const M = {
  grass: new T.MeshStandardMaterial({ map: TEX.grass, roughness: 0.97 }),
  concrete: new T.MeshStandardMaterial({ map: TEX.concrete, roughness: 0.9 }),
  concreteDark: new T.MeshStandardMaterial({ color: 0xa79f93, roughness: 0.95 }),
  edge: new T.MeshStandardMaterial({ map: TEX.edge, roughness: 0.85 }),
  ballast: new T.MeshStandardMaterial({ map: TEX.ballast, roughness: 1 }),
  sleeper: new T.MeshStandardMaterial({ color: 0x9d978e, roughness: 0.9 }),
  rail: new T.MeshStandardMaterial({ color: 0xa8aeb6, metalness: 0.85, roughness: 0.28 }),
  benchWood: new T.MeshStandardMaterial({ color: 0xb98049, roughness: 0.62 }),
  steel: new T.MeshStandardMaterial({ color: 0x59616b, metalness: 0.5, roughness: 0.45 }),
  roof: new T.MeshStandardMaterial({ color: 0x3d5d86, roughness: 0.55, metalness: 0.15 }),
  tube: new T.MeshBasicMaterial({ color: 0xfffdf4 }),
  trainRoof: new T.MeshStandardMaterial({ color: 0xc4c9cf, roughness: 0.5, metalness: 0.2 }),
  under: new T.MeshStandardMaterial({ color: 0x2f3236, roughness: 0.7, metalness: 0.3 }),
  bellows: new T.MeshStandardMaterial({ color: 0x3b3e43, roughness: 0.9 }),
  interior: new T.MeshBasicMaterial({ map: TEX.interior }),
  winInterior: new T.MeshStandardMaterial({ color: 0xf1e7d0, emissive: 0x6f6350, roughness: 0.9 }),
  seatBand: new T.MeshStandardMaterial({ color: 0x4f8f84, roughness: 0.95 }),
  glass: new T.MeshStandardMaterial({ map: TEX.glass, color: 0xd8efff, transparent: true, opacity: 0.55, roughness: 0.05, depthWrite: false }),
  darkGlass: new T.MeshStandardMaterial({ color: 0x1e2a36, roughness: 0.08, metalness: 0.3 }),
  doorGlass: new T.MeshStandardMaterial({ color: 0x9fc3d6, emissive: 0x3d5866, roughness: 0.06, metalness: 0.2 }),
  door: new T.MeshStandardMaterial({ color: 0xffb53a, roughness: 0.38, metalness: 0.05 }),
  headlight: new T.MeshBasicMaterial({ color: 0xfff4c8 }),
  trunk: new T.MeshStandardMaterial({ color: 0x6e4b2e, roughness: 1 }),
  leaf: new T.MeshStandardMaterial({ color: 0x4f9a3b, roughness: 0.9 }),
  leaf2: new T.MeshStandardMaterial({ color: 0x62ad45, roughness: 0.9 }),
  stem: new T.MeshStandardMaterial({ color: 0x4f9a3b, roughness: 0.8 }),
  cloud: new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdfe9f2, emissiveIntensity: 0.55, roughness: 1 }),
  cat: new T.MeshStandardMaterial({ color: 0xf2a04e, roughness: 0.92 }),
  white: std(0xffffff, 0.9),
  black: std(0x161618, 0.25),
  pink: std(0xff9fb3, 0.7),
  fallLeaf: new T.MeshStandardMaterial({ map: TEX.leaf, color: 0x7cb342, alphaTest: 0.5, side: T.DoubleSide, roughness: 0.9, transparent: true }),
};
const SIGNAL_RED = new T.Color(0xff3b2f), SIGNAL_GREEN = new T.Color(0x33ff7a);

// ---------------------------------------------------------------- geometry helpers
const GEO = {
  sph: new T.SphereGeometry(1, 16, 11),
  sphLo: new T.SphereGeometry(1, 10, 7),
  box: new T.BoxGeometry(1, 1, 1),
  cone: new T.ConeGeometry(1, 1, 14),
  cyl: new T.CylinderGeometry(1, 1, 1, 18),
  ico2: new T.IcosahedronGeometry(1, 2),
  plane: new T.PlaneGeometry(1, 1),
};
function P(parent, geo, mat, x, y, z, sx, sy, sz, rx, ry, rz) {
  const m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz);
  if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
  m.castShadow = Math.max(m.scale.x, m.scale.y, m.scale.z) > 0.05;
  parent.add(m);
  return m;
}
function forMeshes(obj, fn) { obj.traverse((o) => { if (o.isMesh) fn(o); }); }
// 世界座標で箱投影 UV を作る（GLB には UV がないため）
function worldUV(mesh, scale) {
  mesh.updateWorldMatrix(true, false);
  mesh.geometry = mesh.geometry.clone();          // 共有ジオメトリを書きかえないように
  const g = mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal;
  if (!nor) g.computeVertexNormals();
  const n3 = new T.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const uv = new Float32Array(pos.count * 2), v = new T.Vector3(), n = new T.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    n.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(n3);
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    let u, w;
    if (ay >= ax && ay >= az) { u = v.x; w = -v.z; } else if (ax >= az) { u = v.z; w = v.y; } else { u = v.x; w = v.y; }
    uv[i * 2] = u * scale; uv[i * 2 + 1] = w * scale;
  }
  g.setAttribute('uv', new T.BufferAttribute(uv, 2));
}
function smoothMesh(mesh) {
  let g = mesh.geometry;
  if (!T.mergeVertices) return;
  g = g.clone();
  g.deleteAttribute('normal');
  if (g.attributes.uv) g.deleteAttribute('uv');
  g = T.mergeVertices(g, 1e-4);
  g.computeVertexNormals();
  mesh.geometry = g;
}
function boxMesh(mat, x0, x1, y0, y1, z0, z1, parent) {
  const m = new T.Mesh(GEO.box, mat);
  m.scale.set(x1 - x0, y1 - y0, z1 - z0);
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  (parent || STATIC).add(m);
  return m;
}
function uvBox(mat, x0, x1, y0, y1, z0, z1, scale, parent) {
  // 箱を個別ジオメトリで作り、世界 UV を貼る
  const g = new T.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  const m = new T.Mesh(g, mat);
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  (parent || STATIC).add(m);
  worldUV(m, scale);
  return m;
}

// 描画回数を減らすため、動かない部品を材質ごとに1つのメッシュへまとめる（exclude の部分木は残す）
function mergeByMaterial(root, exclude) {
  if (!T.mergeGeometries) return;
  exclude = exclude || new Set();
  root.updateMatrixWorld(true);
  const inv = new T.Matrix4().copy(root.matrixWorld).invert();
  const byMat = new Map(), removed = [];
  const rel = new T.Matrix4();
  (function walk(o) {
    o.children.forEach((c) => {
      if (exclude.has(c)) return;
      if (c.isMesh && !c.isInstancedMesh && !c.isSkinnedMesh && c.geometry.index && !Array.isArray(c.material) && !(c.userData && c.userData.keep)) {
        const g = c.geometry.clone();
        rel.multiplyMatrices(inv, c.matrixWorld);
        g.applyMatrix4(rel);
        Object.keys(g.attributes).forEach((k) => { if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k); });
        if (!g.attributes.uv) g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        g.morphAttributes = {};
        if (!byMat.has(c.material)) byMat.set(c.material, { geos: [], cast: false, recv: false, order: c.renderOrder });
        const e = byMat.get(c.material);
        e.geos.push(g); e.cast = e.cast || c.castShadow; e.recv = e.recv || c.receiveShadow;
        removed.push(c);
      }
      if (c.children.length && !c.isMesh) walk(c);
      else if (c.children.length && c.isMesh) walk(c);
    });
  })(root);
  if (!removed.length) return;
  removed.forEach((c) => {
    // 子に残すべきもの（exclude など）があれば親へ付け替える
    c.children.slice().forEach((k) => { if (!removed.includes(k)) root.attach(k); });
    c.parent.remove(c);
  });
  byMat.forEach((e, mat) => {
    const g = T.mergeGeometries(e.geos, false);
    if (!g) return;
    const m = new T.Mesh(g, mat);
    m.castShadow = e.cast; m.receiveShadow = e.recv; m.renderOrder = e.order || 0;
    root.add(m);
  });
}
// ---------------------------------------------------------------- sound (WebAudio：最初のタップで初期化、音量はやさしく)
const Snd = {
  ctx: null, out: null, noise: null, humGain: null, ok: false,
  init() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = new AC();
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -20; comp.ratio.value = 4;
      const out = ctx.createGain(); out.gain.value = 0.55;
      out.connect(comp); comp.connect(ctx.destination);
      this.out = out;
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
      // 走行音（ずっと流しておき、音量だけ変える）
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
      const hg = ctx.createGain(); hg.gain.value = 0;
      src.connect(lp); lp.connect(hg); hg.connect(out); src.start();
      this.humGain = hg;
      // iOS の無音解除
      const o = ctx.createOscillator(), g0 = ctx.createGain(); g0.gain.value = 0; o.connect(g0); g0.connect(out); o.start(); o.stop(ctx.currentTime + 0.05);
      if (ctx.state !== 'running') ctx.resume();
      this.ok = true;
      this.startBgm();
    } catch (e) { this.ctx = null; }
  },
  now() { return this.ctx ? this.ctx.currentTime : 0; },
  env(g, t0, a, peak, dur) {
    peak = Math.max(peak, 0.0002);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  },
  tone(f, t0, dur, vol, type, f2, a) {
    if (!this.ok || !(vol > 0.0003)) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur * 0.9);
    this.env(g, t0, a || 0.006, vol, dur);
    o.connect(g); g.connect(this.out);
    o.start(t0); o.stop(t0 + dur + 0.05);
  },
  bell(f, t0, dur, vol) {
    this.tone(f, t0, dur, vol, 'sine');
    this.tone(f * 2.01, t0, dur * 0.5, vol * 0.25, 'sine');
    this.tone(f * 3.98, t0, dur * 0.25, vol * 0.08, 'sine');
  },
  noiseBurst(t0, dur, vol, type, freq, q, freq2) {
    if (!this.ok || !(vol > 0.0003)) return;
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise;
    f.type = type; f.frequency.setValueAtTime(freq, t0); f.Q.value = q || 0.8;
    if (freq2) f.frequency.exponentialRampToValueAtTime(freq2, t0 + dur);
    this.env(g, t0, Math.min(0.05, dur * 0.3), vol, dur);
    s.connect(f); f.connect(g); g.connect(this.out);
    s.start(t0, Math.random()); s.stop(t0 + dur + 0.05);
  },
  // ---- 効果音
  doorChime() { const t = this.now(); this.bell(880, t, 0.6, 0.07); this.bell(698.5, t + 0.32, 0.9, 0.07); },
  pshh() { this.noiseBurst(this.now() + 0.05, 0.55, 0.05, 'bandpass', 2600, 0.7, 1200); },
  melody() {
    const t = this.now() + 0.05;
    const n = [784, 988, 1175, 988, 880, 1047, 1319, 1175];
    const d = [0.26, 0.26, 0.26, 0.26, 0.26, 0.26, 0.26, 0.6];
    let s = 0;
    n.forEach((f, i) => { this.bell(f, t + s, d[i] + 0.5, 0.055); s += d[i]; });
  },
  horn(soft) {
    if (!this.ok) return;
    const c = this.ctx, t = this.now() + 0.02, dur = soft ? 0.5 : 0.85;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(soft ? 0.035 : 0.05, t + 0.08);
    g.gain.setValueAtTime(soft ? 0.035 : 0.05, t + dur - 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    lp.connect(g); g.connect(this.out);
    [466, 587].forEach((f) => {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      o.connect(lp); o.start(t); o.stop(t + dur + 0.05);
    });
  },
  clack(vol) {
    const t = this.now();
    this.noiseBurst(t, 0.06, 0.05 * vol, 'bandpass', 900, 1.2);
    this.tone(110, t, 0.08, 0.05 * vol, 'sine', 70);
    this.noiseBurst(t + 0.11, 0.06, 0.045 * vol, 'bandpass', 800, 1.2);
    this.tone(100, t + 0.11, 0.08, 0.045 * vol, 'sine', 65);
  },
  hop(p) { this.tone(420 * (p || 1), this.now(), 0.13, 0.045, 'sine', 760 * (p || 1)); },
  squeak(p) { this.tone(900 * (p || 1), this.now(), 0.14, 0.04, 'triangle', 1350 * (p || 1)); },
  land() { this.tone(180, this.now(), 0.1, 0.05, 'sine', 90); },
  happy(p) { const t = this.now(); this.tone(660 * p, t, 0.1, 0.04, 'triangle'); this.tone(990 * p, t + 0.09, 0.14, 0.04, 'triangle'); },
  meow() {
    if (!this.ok) return;
    const c = this.ctx, t = this.now() + 0.02;
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(520, t); o.frequency.linearRampToValueAtTime(780, t + 0.18); o.frequency.linearRampToValueAtTime(470, t + 0.6);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(900, t); bp.frequency.linearRampToValueAtTime(1500, t + 0.2); bp.frequency.linearRampToValueAtTime(800, t + 0.6); bp.Q.value = 2.5;
    const g = c.createGain(); this.env(g, t, 0.05, 0.06, 0.65);
    o.connect(bp); bp.connect(g); g.connect(this.out); o.start(t); o.stop(t + 0.7);
  },
  chirp() { const t = this.now(); for (let i = 0; i < 3; i++) this.tone(rand(2800, 3300), t + i * 0.1, 0.07, 0.025, 'sine', rand(3800, 4400)); },
  rustle() { this.noiseBurst(this.now(), 0.5, 0.045, 'highpass', 2400, 0.5); },
  fuwa() { this.noiseBurst(this.now(), 0.7, 0.04, 'lowpass', 350, 0.7, 1400); this.tone(523, this.now() + 0.05, 0.5, 0.025, 'sine', 659, 0.08); },
  pon() { this.tone(740, this.now(), 0.14, 0.05, 'sine', 370); },
  ding() { this.bell(1319, this.now(), 0.5, 0.04); },
  setHum(v) { if (this.humGain) this.humGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1); },
  // ---- Lyria 4 生成音源（追加レイヤー。既存の合成音は変更しない） ----
  bgmBase: 0.100, bgmGainNode: null, sceneGainNode: null, sfx1GainNode: null, sfx2GainNode: null,
  bgmBuf: null, sceneBuf: null, sfx1Buf: null, sfx2Buf: null, postSrc: null, bgmStarted: false,
  _load(name, key) {
    fetch('audio/' + name + '.mp3')
      .then((r) => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); })
      .then((ab) => this.ctx.decodeAudioData(ab))
      .then((buf) => { this[key] = buf; })
      .catch(() => {});
  },
  startBgm() {
    if (this.bgmStarted || !this.ctx) return;
    this.bgmStarted = true;
    const mk = (v) => { const g = this.ctx.createGain(); g.gain.value = v; g.connect(this.out); return g; };
    this.bgmGainNode = mk(0);
    this.sceneGainNode = mk(this.bgmBase);
    this.sfx1GainNode = mk(0.112);
    this.sfx2GainNode = mk(0.126);
    fetch('audio/d08_bgm.mp3')
      .then((r) => { if (!r.ok) throw new Error('bgm'); return r.arrayBuffer(); })
      .then((ab) => this.ctx.decodeAudioData(ab))
      .then((buf) => {
        this.bgmBuf = buf;
        const s = this.ctx.createBufferSource();
        s.buffer = buf; s.loop = true; s.loopStart = 0; s.loopEnd = 73.25;
        s.connect(this.bgmGainNode); s.start(this.ctx.currentTime + 0.05);
        this.bgmGainNode.gain.setTargetAtTime(this.bgmBase, this.ctx.currentTime, 2.2);
      })
      .catch(() => {});
    this._load('d08_scene', 'sceneBuf');
    this._load('d08_sfx1', 'sfx1Buf');
    this._load('d08_sfx2', 'sfx2Buf');
  },
  duckBgm(mult, down, hold, up, rest) {
    if (!this.bgmGainNode || !this.ctx) return;
    const g = this.bgmGainNode.gain, t = this.ctx.currentTime, base = this.bgmBase;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(base * mult, t + (down || 0.2));
    const tHold = t + (down || 0.2) + (hold || 0);
    g.setValueAtTime(base * mult, tHold);
    g.linearRampToValueAtTime(base * (rest === undefined ? 1 : rest), tHold + (up || 1.5));
  },
  playPostlude() {
    if (!this.ctx || !this.sceneBuf || this.postSrc) return;
    const g = this.sceneGainNode.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(this.bgmBase, t);
    this.duckBgm(0.15, 0.8, 9.5, 2.5, 1.0);
    const s = this.ctx.createBufferSource();
    s.buffer = this.sceneBuf; s.connect(this.sceneGainNode);
    s.onended = () => { if (this.postSrc === s) this.postSrc = null; };
    this.postSrc = s; s.start(t + 0.02);
  },
  stopPostlude(fadeSec) {
    if (!this.postSrc || !this.ctx) return;
    const s = this.postSrc; this.postSrc = null;
    const f = fadeSec || 0.35;
    const g = this.sceneGainNode.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0, t + f);
    try { s.stop(t + f + 0.05); } catch (e) {}
    setTimeout(() => { if (this.sceneGainNode && !this.postSrc) this.sceneGainNode.gain.value = this.bgmBase; }, (f + 0.2) * 1000);
  },
  catStretch() {
    if (!this.ctx || !this.sfx1Buf) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this.sfx1Buf; s.connect(this.sfx1GainNode);
    s.start(this.ctx.currentTime + 0.01);
  },
  birdFlap() {
    if (!this.ctx || !this.sfx2Buf) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this.sfx2Buf; s.connect(this.sfx2GainNode);
    s.start(this.ctx.currentTime + 0.01);
  },
};

// ================================================================ GLB 読み込み失敗時のフォールバック（gen_scene.py と同じ配置の基本図形）
function buildFallbackScene() {
  const root = new T.Group();
  const mats = {};
  const mat = (name, hex) => (mats[name] || (mats[name] = Object.assign(new T.MeshStandardMaterial({ color: hex }), { name })));
  const box = new T.BoxGeometry(1, 1, 1);
  const ico = (r) => new T.SphereGeometry(r * 0.92, 24, 16);   // GLB の正二十面体を滑らかにしたものと同じ見た目
  function node(name, x, y, z, parts) {
    const ms = parts.map(([geo, m, px, py, pz, sx, sy, sz, ry]) => {
      const mesh = new T.Mesh(geo, m);
      mesh.position.set(px, py, pz); mesh.scale.set(sx, sy, sz);
      if (ry) mesh.rotation.y = ry;
      return mesh;
    });
    let n;
    if (ms.length === 1) { n = ms[0]; n.position.add(new T.Vector3(x, y, z)); }
    else { n = new T.Group(); n.position.set(x, y, z); ms.forEach((m) => n.add(m)); }
    n.name = name; root.add(n);
    return n;
  }
  // 単一パーツのノードは原点を GLB と同じにするため、ラップする
  function node1(name, x, y, z, part) { const g = new T.Group(); g.name = name; g.position.set(x, y, z); const [geo, m, px, py, pz, sx, sy, sz] = part; const mesh = new T.Mesh(geo, m); mesh.position.set(px, py, pz); mesh.scale.set(sx, sy, sz); g.add(mesh); root.add(g); return g; }
  const C = {
    Wood: mat('Wood', 0x8c5c2e), Window: mat('Window', 0xa6e0ff), Cat: mat('Cat', 0xff9940), Cloud: mat('Cloud', 0xffffff),
    Door: mat('Door', 0xffbf40), Leaf: mat('Leaf', 0x40a64d), Flower: mat('Flower', 0xff80b3), Grass: mat('Grass', 0x73bf61),
    Platform: mat('Platform', 0xd1c7b8), Roof: mat('Roof', 0x597399), Wheel: mat('Wheel', 0x26262b), SignalGreen: mat('SignalGreen', 0x33f266),
    Rail: mat('Rail', 0x999ea6), TrainBlue: mat('TrainBlue', 0x4080f2), TrainCream: mat('TrainCream', 0xffebbf), TrainRed: mat('TrainRed', 0xeb4038), Trunk: mat('Trunk', 0x734d29),
  };
  node1('Ground', 0, 0, 0, [box, C.Grass, 0, -0.25, 0, 18, 0.5, 11]);
  node1('Platform', 0, 0, 0, [box, C.Platform, 0, 0.25, -1.9, 15, 0.5, 3.4]);
  node('Track', 0, 0, 0, [[box, C.Wood, 0, 0.06, 1.6, 16, 0.12, 1.6], [box, C.Rail, 0, 0.16, 1.15, 16, 0.08, 0.12], [box, C.Rail, 0, 0.16, 2.05, 16, 0.08, 0.12]]);
  node('Roof', -3.5, 0, -2.6, [[box, C.Roof, 0, 2.6, 0, 6.5, 0.18, 2.6], [box, C.Wheel, -3, 1.3, 0.9, 0.18, 2.6, 0.18], [box, C.Wheel, 3, 1.3, 0.9, 0.18, 2.6, 0.18]]);
  node('Bench', 1.8, 0, -2.9, [[box, C.Wood, 0, 0.55, 0, 2.2, 0.1, 0.5], [box, C.Wood, 0, 0.95, -0.22, 2.2, 0.7, 0.1]]);
  node('Signal', 5.6, 0, -0.6, [[box, C.Wheel, 0, 1.1, 0, 0.14, 2.2, 0.14], [ico(0.22), C.SignalGreen, 0, 2.35, 0, 1, 1, 1]]);
  const car = (name, x, body, wins) => node(name, x, 0, 1.6, [
    [box, body, 0, 0.95, 0, 2.6, 1.5, 1.5], [box, C.Roof, 0, 1.95, 0, 2.7, 0.3, 1.6],
    [ico(0.42), C.Wheel, -0.8, 0.35, 0.55, 1, 1, 1], [ico(0.42), C.Wheel, 0.8, 0.35, 0.55, 1, 1, 1],
    ...wins.map(([wx, ww]) => [box, C.Window, wx, 1.15, -0.78, ww, 0.6, 0.06]),
  ]);
  car('TrainEngine', -4.6, C.TrainRed, [[0.45, 0.9]]);
  car('TrainCar1', -1.7, C.TrainBlue, [[-0.6, 0.7], [0.6, 0.7]]);
  car('TrainCar2', 1.2, C.TrainCream, [[-0.6, 0.7], [0.6, 0.7]]);
  [-4.6, -1.7, 1.2].forEach((x, i) => node1('Door_' + (i + 1), x, 0, 0.78, [box, C.Door, 0, 0.85, 0, 0.75, 1.35, 0.08]));
  [[-6.8, -3.6], [6.9, -3.4], [4.9, -4.2]].forEach(([x, z], i) => node('Tree_' + (i + 1), x, 0, z, [[box, C.Trunk, 0, 0.7, 0, 0.35, 1.4, 0.35], [ico(1.05), C.Leaf, 0, 2.0, 0, 1, 1, 1]]));
  const stem = new T.CylinderGeometry(0.02, 0.05, 0.5, 6);
  const fhead = new T.SphereGeometry(0.096, 16, 12);
  for (let i = 0; i < 5; i++) node('Flower_' + (i + 1), -6.5 + i * 1.3, 0, -(4.6 - (i % 2) * 0.5), [[stem, C.Leaf, 0, 0.25, 0, 1, 1, 1], [fhead, C.Flower, 0, 0.55, 0, 1, 1, 1]]);
  [[-4, 4.2, 3], [0.5, 4.8, 3.5], [5, 4.4, 2.8]].forEach(([x, y, z], i) => node('Cloud_' + (i + 1), x, y, z, [[ico(0.7), C.Cloud, 0, 0, 0, 1.4, 0.6, 0.9], [ico(0.5), C.Cloud, 0.7, 0.1, -0.1, 1, 1, 1]]));
  const ear = new T.CylinderGeometry(0.01, 0.07, 0.18, 5);
  node('Cat', 1.8, 0.6, -2.9, [[ico(0.28), C.Cat, 0, 0.25, 0, 1.1, 0.8, 0.8], [ico(0.18), C.Cat, 0.28, 0.5, 0, 1, 1, 1], [ear, C.Cat, 0.22, 0.68, -0.1, 1, 1, 1], [ear, C.Cat, 0.22, 0.68, 0.1, 1, 1, 1]]);
  const tail1 = new T.CylinderGeometry(0.02, 0.16, 0.5, 4), tail2 = new T.CylinderGeometry(0.02, 0.13, 0.4, 4);
  node('Bird_1', -1.5, 3.6, 3.0, [[ico(0.18), C.Window, 0, 0, 0, 1.3, 0.7, 0.8], [tail1, C.Window, -0.35, 0.05, -0.3, 1, 1, 1, 0.87]]);
  node('Bird_2', 2.8, 4.0, 3.4, [[ico(0.15), C.Window, 0, 0, 0, 1.3, 0.7, 0.8], [tail2, C.Window, -0.3, 0.05, -0.25, 1, 1, 1, 0.87]]);
  return root;
}

function loadGLB() {
  return new Promise((resolve) => {
    if (FORCE_FALLBACK || !T.GLTFLoader) { resolve({ root: buildFallbackScene(), fromGLB: false }); return; }
    const timer = setTimeout(() => resolve({ root: buildFallbackScene(), fromGLB: false, why: 'timeout' }), 12000);
    try {
      new T.GLTFLoader().load('assets/scene.glb', (gltf) => {
        clearTimeout(timer);
        resolve({ root: gltf.scene, fromGLB: true });
      }, undefined, (err) => {
        clearTimeout(timer);
        resolve({ root: buildFallbackScene(), fromGLB: false, why: String(err && err.message || err) });
      });
    } catch (e) { clearTimeout(timer); resolve({ root: buildFallbackScene(), fromGLB: false, why: String(e) }); }
  });
}
const NODE_NAMES = ['Ground', 'Platform', 'Track', 'Roof', 'Bench', 'Signal', 'TrainEngine', 'TrainCar1', 'TrainCar2', 'Door_1', 'Door_2', 'Door_3',
  'Tree_1', 'Tree_2', 'Tree_3', 'Flower_1', 'Flower_2', 'Flower_3', 'Flower_4', 'Flower_5', 'Cloud_1', 'Cloud_2', 'Cloud_3', 'Cat', 'Bird_1', 'Bird_2'];
function collectNodes(root) {
  const N = {};
  root.children.forEach((c) => { if (NODE_NAMES.includes(c.name) && !N[c.name]) N[c.name] = c; });
  // GLB に欠けたノードがあれば、その分だけフォールバックで補う
  const missing = NODE_NAMES.filter((n) => !N[n]);
  if (missing.length) {
    const fb = buildFallbackScene();
    missing.forEach((n) => { const o = fb.children.find((c) => c.name === n); if (o) { root.add(o); N[n] = o; } });
  }
  return N;
}
const matName = (m) => (m.material && m.material.name) || '';

// GLB の正二十面体（頂点12個）のかたまりを、同じ位置・大きさの滑らかな楕円体に置き換える。
// 箱や円すいのかたまりはそのまま残す（dropOthers のときは捨てる）。
const SPH_NI = new T.SphereGeometry(1, 22, 13).toNonIndexed();
function refineIco(mesh, opt) {
  opt = opt || {};
  if (!T.mergeVertices) return;
  let g = mesh.geometry.clone();
  Object.keys(g.attributes).forEach((k) => { if (k !== 'position') g.deleteAttribute(k); });
  g = T.mergeVertices(g, 1e-4);
  const pos = g.attributes.position, idx = g.index;
  if (!idx) return;
  const n = pos.count, parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[b] = a; };
  for (let t = 0; t < idx.count; t += 3) { uni(idx.getX(t), idx.getX(t + 1)); uni(idx.getX(t), idx.getX(t + 2)); }
  const comps = new Map();
  for (let i = 0; i < n; i++) { const r = find(i); if (!comps.has(r)) comps.set(r, { verts: [], tris: [] }); comps.get(r).verts.push(i); }
  for (let t = 0; t < idx.count; t += 3) comps.get(find(idx.getX(t))).tris.push(idx.getX(t), idx.getX(t + 1), idx.getX(t + 2));
  const P3 = [], N3 = [];
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), nn = new T.Vector3();
  const F = [0.894, 1.0, 0.851], mul = opt.mul || 0.92;
  let replaced = 0;
  for (const comp of comps.values()) {
    let isIco = false, cx = 0, cy = 0, cz = 0, rx = 1, ry = 1, rz = 1;
    if (comp.verts.length === 12) {
      const bb = new T.Box3();
      comp.verts.forEach((i) => bb.expandByPoint(a.fromBufferAttribute(pos, i)));
      cx = (bb.min.x + bb.max.x) / 2; cy = (bb.min.y + bb.max.y) / 2; cz = (bb.min.z + bb.max.z) / 2;
      rx = (bb.max.x - bb.min.x) / 2 / F[0]; ry = (bb.max.y - bb.min.y) / 2 / F[1]; rz = (bb.max.z - bb.min.z) / 2 / F[2];
      isIco = comp.verts.every((i) => {
        a.fromBufferAttribute(pos, i);
        const l = Math.hypot((a.x - cx) / rx, (a.y - cy) / ry, (a.z - cz) / rz);
        return Math.abs(l - 1) < 0.06;
      });
    }
    if (isIco) {
      replaced++;
      const sp = SPH_NI.attributes.position;
      for (let i = 0; i < sp.count; i++) {
        const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i);
        P3.push(cx + x * rx * mul, cy + y * ry * mul, cz + z * rz * mul);
        nn.set(x / rx, y / ry, z / rz).normalize();
        N3.push(nn.x, nn.y, nn.z);
      }
    } else if (!opt.dropOthers) {
      for (let t = 0; t < comp.tris.length; t += 3) {
        a.fromBufferAttribute(pos, comp.tris[t]); b.fromBufferAttribute(pos, comp.tris[t + 1]); c.fromBufferAttribute(pos, comp.tris[t + 2]);
        const n2 = new T.Vector3().subVectors(b, a).cross(new T.Vector3().subVectors(c, a)).normalize();
        [a, b, c].forEach((v) => { P3.push(v.x, v.y, v.z); N3.push(n2.x, n2.y, n2.z); });
      }
    }
  }
  if (!replaced && !opt.dropOthers) return;
  const ng = new T.BufferGeometry();
  ng.setAttribute('position', new T.Float32BufferAttribute(P3, 3));
  ng.setAttribute('normal', new T.Float32BufferAttribute(N3, 3));
  mesh.geometry = ng;
}

// ================================================================ 背景（空・遠くの丘・家・木立ち）
function buildBackdrop() {
  const skyMat = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new T.Color(0x5aa9ec) }, mid: { value: new T.Color(0x9fd2f7) }, bot: { value: new T.Color(HORIZON) },
      sunDir: { value: SUN_DIR.clone() },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform vec3 sunDir; varying vec3 vDir;\n' +
      'void main(){ vec3 d = normalize(vDir); float h = d.y; vec3 c = mix(bot, mid, smoothstep(0.0, 0.22, h)); c = mix(c, top, smoothstep(0.22, 0.75, h));\n' +
      ' float s = max(dot(d, normalize(sunDir)), 0.0); c += vec3(1.0,0.96,0.85) * (pow(s, 200.0) * 0.6 + pow(s, 8.0) * 0.08);\n' +
      ' gl_FragColor = vec4(c, 1.0);\n #include <tonemapping_fragment>\n #include <colorspace_fragment>\n}',
  });
  const sky = new T.Mesh(new T.SphereGeometry(320, 32, 16), skyMat);
  sky.renderOrder = -10; sky.userData.noPick = true;
  scene.add(sky);

  // 広い地面（GLB の Ground と同じ草の質感で継ぎ目なし）
  const far = new T.Mesh(new T.PlaneGeometry(600, 600), M.grass);
  far.rotation.x = -Math.PI / 2; far.position.y = -0.012;
  scene.add(far); worldUV(far, 0.35); far.receiveShadow = true;

  // 遠くの丘
  const hillMats = [std(0x86b77a, 1), std(0x79ab73, 1), std(0x93c084, 1)];
  [[-70, 120, 60, 16, 30], [10, 135, 80, 22, 34], [85, 115, 55, 14, 28], [-140, 150, 70, 20, 30], [150, 150, 70, 24, 32], [40, 100, 40, 9, 22]].forEach(([x, z, sx, sy, sz], i) => {
    const h = new T.Mesh(GEO.sph, hillMats[i % 3]);
    h.position.set(x, -2, z); h.scale.set(sx, sy, sz); STATIC.add(h);
  });
  // 木立ち（インスタンス）
  const treeGeo = new T.IcosahedronGeometry(1, 1);
  const nT = 90;
  const trees = new T.InstancedMesh(treeGeo, new T.MeshStandardMaterial({ roughness: 1, flatShading: false }), nT);
  const m4 = new T.Matrix4(), q = new T.Quaternion(), s3 = new T.Vector3(), p3 = new T.Vector3();
  for (let i = 0; i < nT; i++) {
    const row = i % 3;
    const x = -90 + (i / nT) * 180 + rand(-1.5, 1.5);
    const z = 30 + row * 9 + rand(-2, 2);
    if (Math.abs(x) < 9 && row === 0) { s3.set(0.001, 0.001, 0.001); }
    else { const r = rand(1.2, 2.3); s3.set(r, r * rand(1.1, 1.5), r); }
    p3.set(x, s3.y * 0.75, z);
    m4.compose(p3, q, s3); trees.setMatrixAt(i, m4);
    trees.setColorAt(i, new T.Color().setHSL(rand(0.25, 0.32), rand(0.28, 0.42), rand(0.38, 0.48)));
  }
  scene.add(trees);
  // 家
  const wallCols = [0xf4efe6, 0xe9dfcf, 0xf7f3ec, 0xdfe6ea], roofCols = [0x8a3b32, 0x3f5c7a, 0x5b5f66, 0x9c5a2e];
  const roofGeo = new T.CylinderGeometry(0.75, 0.75, 1, 3);
  [[-26, 19], [-17, 23], [-9, 26], [12, 21], [20, 18], [28, 24], [-35, 25], [36, 20]].forEach(([x, z], i) => {
    const g = new T.Group(); g.position.set(x, 0, z); g.rotation.y = rand(-0.25, 0.25);
    const w = rand(2.6, 3.6), d = rand(2.4, 3), h = rand(1.8, 2.4);
    boxMesh(std(wallCols[i % 4], 0.9), -w / 2, w / 2, 0, h, -d / 2, d / 2, g);
    const r = new T.Mesh(roofGeo, std(roofCols[i % 4], 0.7));
    r.rotation.order = 'ZYX'; r.rotation.set(0, Math.PI / 2, Math.PI / 2);
    r.scale.set(d * 0.85, w + 0.3, 0.8); r.position.y = h + 0.3;
    g.add(r);
    boxMesh(std(0x6f8fae, 0.2), -w * 0.25, w * 0.05, h * 0.45, h * 0.75, -d / 2 - 0.02, -d / 2 + 0.01, g);
    STATIC.add(g);
  });
  // 線路わきの柵と電柱（実在の駅らしさ）
  const poleMat = std(0x8f8a82, 0.9);
  for (let x = -60; x <= 60; x += 15) {
    const p = new T.Mesh(GEO.cyl, poleMat); p.scale.set(0.09, 5.2, 0.09); p.position.set(x + 3, 2.6, 3.8); STATIC.add(p);
    const arm = boxMesh(poleMat, x + 2.4, x + 3.6, 4.7, 4.8, 3.75, 3.85); arm.castShadow = false;
  }
  const wire = new T.MeshBasicMaterial({ color: 0x4a4f55 });
  [4.62, 4.4].forEach((y, k) => { const w = new T.Mesh(GEO.cyl, wire); w.scale.set(0.012, 130, 0.012); w.rotation.z = Math.PI / 2; w.position.set(0, y, 3.8 + (k ? 0.03 : -0.03)); STATIC.add(w); });
  const fenceMat = std(0xb9bec4, 0.5, { metalness: 0.4 });
  const nF = 63, fence = new T.InstancedMesh(GEO.box, fenceMat, nF), fm = new T.Matrix4();
  for (let i = 0; i < nF; i++) { fm.makeScale(0.06, 0.75, 0.06); fm.setPosition(-50 + i * 1.6, 0.375, 3.43); fence.setMatrixAt(i, fm); }
  scene.add(fence);
  [0.7, 0.4].forEach((y) => { const r = boxMesh(fenceMat, -50, 50, y, y + 0.05, 3.4, 3.47); r.castShadow = false; });
}

// ================================================================ 舞台の組み立て（GLB ノード名で処理）
const W = {};   // world refs
function setupWorld(N) {
  // ---- 地面
  forMeshes(N.Ground, (m) => { m.material = M.grass; worldUV(m, 0.35); m.receiveShadow = true; });

  // ---- ホーム（GLB の Platform ＋ 線路側の縁・左右の延長）
  forMeshes(N.Platform, (m) => { m.material = M.concrete; worldUV(m, 0.5); m.receiveShadow = true; });
  const edgeBody = boxMesh(M.concreteDark, -16, 16, 0, PLAT_Y - 0.002, -0.2, EDGE_Z); edgeBody.receiveShadow = true;
  TEX.edge.repeat.set(64, 1); TEX.edge.wrapT = T.ClampToEdgeWrapping;
  const edgeTop = new T.Mesh(new T.PlaneGeometry(32, EDGE_Z + 0.2), M.edge);
  const uva = edgeTop.geometry.attributes.uv;
  for (let i = 0; i < uva.count; i++) uva.setY(i, 1 - uva.getY(i));
  edgeTop.rotation.x = -Math.PI / 2; edgeTop.position.set(0, PLAT_Y + 0.001, (EDGE_Z - 0.2) / 2);
  edgeTop.receiveShadow = true; scene.add(edgeTop);
  [[7.5, 16], [-16, -7.5]].forEach(([a, b]) => { const e = uvBox(M.concrete, a, b, 0, PLAT_Y, -3.6, -0.2, 0.5); e.receiveShadow = true; });
  const markMat = new T.MeshStandardMaterial({ map: TEX.mark, transparent: true, roughness: 0.8, depthWrite: false });
  [-4.6, -1.7, 1.2].forEach((x) => { const mk = new T.Mesh(GEO.plane, markMat); mk.scale.set(0.95, 0.24, 1); mk.rotation.x = -Math.PI / 2; mk.position.set(x, PLAT_Y + 0.003, -0.32); mk.receiveShadow = true; STATIC.add(mk); });

  // ---- 線路（GLB の Track ＋ 両側へ延長、枕木）
  forMeshes(N.Track, (m) => {
    if (matName(m) === 'Rail') { m.material = M.rail; m.castShadow = true; }
    else { m.material = M.ballast; worldUV(m, 0.6); }
    m.receiveShadow = true;
  });
  [[-90, -8], [8, 90]].forEach(([a, b]) => {
    uvBox(M.ballast, a, b, 0, 0.12, 0.8, 2.4, 0.6).receiveShadow = true;
    [1.15, 2.05].forEach((z) => { const r = boxMesh(M.rail, a, b, 0.12, 0.2, z - 0.06, z + 0.06); r.castShadow = true; r.receiveShadow = true; });
  });
  uvBox(M.ballast, -90, 90, -0.01, 0.05, EDGE_Z, 3.2, 0.6).receiveShadow = true;
  const nS = 300, sl = new T.InstancedMesh(GEO.box, M.sleeper, nS), m4 = new T.Matrix4();
  for (let i = 0; i < nS; i++) { m4.makeScale(0.22, 0.05, 1.42); m4.setPosition(-90 + i * 0.6, 0.135, 1.6); sl.setMatrixAt(i, m4); }
  sl.receiveShadow = true; scene.add(sl);

  // ---- 屋根（少し高くして、ホームの奥の電車が隠れないようにする）
  N.Roof.scale.y = 1.35;
  forMeshes(N.Roof, (m) => { m.material = matName(m) === 'Roof' ? M.roof : M.steel; m.castShadow = true; m.receiveShadow = true; });
  [-2.05, -3.15].forEach((z) => {
    const tb = boxMesh(M.tube, -6.1, -0.9, 3.30, 3.35, z - 0.03, z + 0.03); tb.castShadow = false;
    const hd = boxMesh(M.steel, -6.15, -0.85, 3.35, 3.39, z - 0.05, z + 0.05); hd.castShadow = false;
  });

  // ---- ベンチ（島式ホームのように反対向きにし、脚をつけて座面を上げる）
  N.Bench.rotation.y = Math.PI;
  N.Bench.position.y += BENCH_LIFT;
  N.Bench.position.x = 3.3;          // 待っている動物がベンチの背に隠れない位置へ
  W.benchX = N.Bench.position.x;
  forMeshes(N.Bench, (m) => { m.material = M.benchWood; m.castShadow = true; m.receiveShadow = true; });
  const bx = N.Bench.position.x, bz = N.Bench.position.z;
  [-0.95, 0.95].forEach((dx) => {
    [-0.18, 0.18].forEach((dz) => boxMesh(M.steel, bx + dx - 0.035, bx + dx + 0.035, PLAT_Y, PLAT_Y + BENCH_LIFT + 0.002, bz + dz - 0.035, bz + dz + 0.035).castShadow = true);
    boxMesh(M.steel, bx + dx - 0.03, bx + dx + 0.03, PLAT_Y + BENCH_LIFT, PLAT_Y + BENCH_LIFT + 0.75, bz + 0.25, bz + 0.31).castShadow = true;
  });
  W.benchSeats = [{ x: bx - 0.78, owner: null }, { x: bx + 0.78, owner: null }];
  W.benchZ = bz - 0.05;

  // ---- 信号
  N.Signal.position.set(5.1, 0, -0.45);
  W.signal = { node: N.Signal, lampMat: new T.MeshStandardMaterial({ color: 0x2a0a08, emissive: SIGNAL_RED.clone(), emissiveIntensity: 1.4, roughness: 0.25 }), green: 0 };
  forMeshes(N.Signal, (m) => {
    if (matName(m) === 'SignalGreen') { refineIco(m); m.material = W.signal.lampMat; W.signal.lamp = m; }
    else { m.material = M.steel; }
    m.castShadow = true;
  });
  const sp = N.Signal.position;
  const plate = new T.Mesh(GEO.cyl, std(0x1d1f22, 0.6));
  plate.scale.set(0.34, 0.05, 0.34); plate.rotation.x = Math.PI / 2; plate.position.set(sp.x, 2.35, sp.z + 0.14); plate.castShadow = true; STATIC.add(plate);
  const hood = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 18, 1, true, -Math.PI / 2, Math.PI), std(0x1d1f22, 0.6, { side: T.DoubleSide }));
  hood.scale.set(0.27, 0.16, 0.27); hood.rotation.x = -Math.PI / 2; hood.rotation.z = 0; hood.position.set(sp.x, 2.39, sp.z + 0.0);
  W.signal.halo = new T.Sprite(new T.SpriteMaterial({ map: TEX.glow, color: SIGNAL_RED.clone(), blending: T.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.55 }));
  W.signal.halo.position.set(sp.x, 2.35, sp.z - 0.1); W.signal.halo.scale.setScalar(0.9); scene.add(W.signal.halo);
  W.signal.pos = new T.Vector3(sp.x, 2.35, sp.z);

  // ---- 電車（GLB の車体・ドアをひとつのリグにまとめる）
  setupTrain(N);

  // ---- 木
  // 木は線路の向こう側へ（画面に入り、ホームの手前をふさがない位置）
  N.Tree_1.position.set(-8.4, 0, 5.4);
  N.Tree_2.position.set(5.7, 0, 5.0);
  N.Tree_3.position.set(9.2, 0, 7.6);
  W.trees = ['Tree_1', 'Tree_2', 'Tree_3'].map((name, i) => {
    const node = N[name];
    forMeshes(node, (m) => {
      if (matName(m) === 'Leaf') { refineIco(m); m.material = M.leaf; } else { m.material = M.trunk; }
      m.castShadow = true; m.receiveShadow = true;
    });
    const own = new Set(node.children);
    [[0.62, 1.75, 0.25, 0.62], [-0.58, 1.85, -0.2, 0.66], [0.12, 2.55, -0.12, 0.6], [-0.2, 1.65, 0.55, 0.5]].forEach(([x, y, z, r]) => P(node, GEO.sph, M.leaf2, x, y, z, r, r * 0.9, r));
    mergeByMaterial(node, own);
    return { node, phase: rand(0, 6), shake: 0, baseRot: node.rotation.clone(), crownY: 2.0 };
  });

  // ---- 花
  const flowerCols = [0xff7aa8, 0xffd23f, 0xfafafa, 0xb58cff, 0xff7a4d];
  W.flowers = [1, 2, 3, 4, 5].map((k, i) => {
    const node = N['Flower_' + k];
    const pm = std(flowerCols[i], 0.65);
    const own = new Set(node.children);
    forMeshes(node, (m) => {
      if (matName(m) === 'Flower') { refineIco(m, { mul: 0.6 }); m.material = std(i === 1 ? 0xff9a3c : 0xffcf3a, 0.7); }
      else { m.material = M.stem; }
      m.castShadow = true;
    });
    const petals = new T.InstancedMesh(GEO.sphLo, pm, 7), pm4 = new T.Matrix4(), pq = new T.Quaternion(), pe = new T.Euler();
    for (let j = 0; j < 7; j++) {
      const a = (j / 7) * Math.PI * 2;
      pq.setFromEuler(pe.set(0, -a, 0.25));
      pm4.compose(new T.Vector3(Math.cos(a) * 0.15, 0.56, Math.sin(a) * 0.15), pq, new T.Vector3(0.11, 0.025, 0.06));
      petals.setMatrixAt(j, pm4);
    }
    petals.castShadow = true; node.add(petals);
    P(node, GEO.sph, M.stem, 0.08, 0.18, 0, 0.1, 0.02, 0.045, 0, 0, 0.4);
    P(node, GEO.sph, M.stem, -0.07, 0.28, 0.02, 0.09, 0.02, 0.04, 0, 0.3, -0.4);
    mergeByMaterial(node, own);
    return { node, phase: rand(0, 6), bob: 0, color: flowerCols[i] };
  });

  // ---- 雲（少し高く、遠くへ）
  W.clouds = ['Cloud_1', 'Cloud_2', 'Cloud_3'].map((name, i) => {
    const node = N[name];
    forMeshes(node, (m) => { refineIco(m); m.material = M.cloud; m.castShadow = false; });
    const own = new Set(node.children);
    [[-0.75, -0.05, 0.1, 0.55], [0.15, 0.35, 0.05, 0.6], [1.25, -0.1, -0.05, 0.42], [-0.2, -0.2, -0.3, 0.6]].forEach(([x, y, z, r]) => { const p = P(node, GEO.sph, M.cloud, x, y, z, r * 1.15, r * 0.85, r); p.castShadow = false; });
    mergeByMaterial(node, own);
    node.position.set([-7, 1.5, 8.5][i], [5.5, 6.0, 5.2][i], [11, 14, 9][i]);
    node.scale.setScalar([1.5, 1.8, 1.3][i]);
    return { node, base: node.position.clone(), scale: node.scale.x, speed: rand(0.12, 0.2), phase: rand(0, 6), squish: 0, held: false };
  });

  // ---- 猫（ベンチの上で眠っている）
  setupCat(N.Cat);

  // ---- 鳥
  W.birds = ['Bird_1', 'Bird_2'].map((name, i) => setupBird(N[name], i));
}

// ---------------------------------------------------------------- 電車
const train = { state: 'stopped', t: 0, x: 0, v: 0, idleT: 0, autoDelay: 11, bounce: 0, bounceV: 0, hornT: 0, clackD: 0, wasMoving: false };
const VMAX = 7.0, ACC = 0.75;
function setupTrain(N) {
  const rig = new T.Group(); rig.name = 'TrainRig';
  scene.add(rig);
  W.rig = rig;
  const cars = [N.TrainEngine, N.TrainCar1, N.TrainCar2];
  W.cars = cars;
  const stripeCols = [0xffffff, 0xffffff, 0xe0473d];
  cars.forEach((car, ci) => {
    rig.attach(car);
    car.children.forEach((c) => (c.userData.glb = true));
    forMeshes(car, (m) => {
      const mn = matName(m);
      if (mn === 'TrainRed' || mn === 'TrainBlue' || mn === 'TrainCream') {
        const c = m.material.color.clone();
        m.material = new T.MeshStandardMaterial({ color: c, roughness: 0.3, metalness: 0.08 });
      } else if (mn === 'Roof') { m.material = M.trainRoof; }
      else if (mn === 'Wheel') { m.visible = false; }          // 球の車輪は下に作り直す
      else if (mn === 'Window') { m.material = M.winInterior; }
      m.castShadow = true; m.receiveShadow = true;
    });
    // 台枠と車輪
    boxMesh(M.under, -1.15, 1.15, -0.04, 0.21, -0.6, 0.6, car).castShadow = true;
    [-0.95, -0.55, 0.55, 0.95].forEach((x) => [-0.64, 0.64].forEach((z) => {
      const w = P(car, GEO.cyl, M.under, x, 0.13, z, 0.18, 0.06, 0.18, Math.PI / 2, 0, 0);
      w.castShadow = false;
    }));
    // 帯
    boxMesh(std(stripeCols[ci], 0.35), -1.3, 1.3, 0.5, 0.58, -0.758, -0.75, car);
    boxMesh(std(stripeCols[ci], 0.35), -1.3, 1.3, 0.5, 0.58, 0.75, 0.758, car);
  });
  // 先頭の顔
  const eng = N.TrainEngine;
  boxMesh(M.darkGlass, -1.335, -1.29, 1.02, 1.5, -0.55, 0.55, eng);
  [-0.45, 0.45].forEach((z) => { const h = P(eng, GEO.sphLo, M.headlight, -1.31, 0.62, z, 0.085, 0.085, 0.085); h.castShadow = false; });
  boxMesh(M.under, -1.42, -1.3, 0.18, 0.32, -0.7, 0.7, eng);
  [-0.45, 0.45].forEach((z) => { const h = P(N.TrainCar2, GEO.sphLo, std(0xff3b30, 0.4, { emissive: 0xff2a1a, emissiveIntensity: 0.8 }), 1.31, 0.62, z, 0.06, 0.06, 0.06); h.castShadow = false; });
  // 連結部のほろ
  [-3.15, -0.25].forEach((x) => boxMesh(M.bellows, x - 0.17, x + 0.17, 0.45, 1.85, 0.98, 2.22, rig).castShadow = true);

  // 窓のガラス・座席の背・乗客の顔の場所（ドアに隠れない部分）
  const winSpans = [[[0.375, 0.9]], [[-0.95, -0.375], [0.375, 0.95]], [[-0.95, -0.375], [0.375, 0.95]]];
  W.slots = [];
  winSpans.forEach((spans, ci) => {
    const car = cars[ci];
    spans.forEach(([a, b]) => {
      const band = new T.Mesh(GEO.plane, M.seatBand); band.scale.set(b - a, 0.17, 1); band.rotation.y = Math.PI; band.position.set((a + b) / 2, 0.94, -0.8125); car.add(band);
      const gl = new T.Mesh(GEO.plane, M.glass); gl.scale.set(b - a, 0.6, 1); gl.rotation.y = Math.PI; gl.position.set((a + b) / 2, 1.15, -0.856); gl.renderOrder = 2; car.add(gl);
      const anchor = new T.Group(); anchor.position.set((a + b) / 2 + (ci === 0 ? 0.05 : 0), 1.0, -0.83); anchor.rotation.y = Math.PI; car.add(anchor);
      W.slots.push({ car: ci, door: ci, anchor, owner: null, head: null, pop: 0 });
    });
  });

  // ドア・戸袋の中（開いたら見える明るい車内）・ドア上の表示灯
  W.doors = [N.Door_1, N.Door_2, N.Door_3].map((node, i) => {
    rig.attach(node);
    forMeshes(node, (m) => { m.material = M.door; m.castShadow = true; m.receiveShadow = true; });
    boxMesh(M.doorGlass, -0.2, 0.2, 0.95, 1.4, -0.047, -0.04, node);
    boxMesh(std(0x8a8f96, 0.4, { metalness: 0.5 }), -0.025, 0.025, 0.7, 0.95, -0.06, -0.04, node);
    const x = node.position.x;
    const inner = new T.Mesh(GEO.plane, M.interior);
    inner.scale.set(0.75, 1.35, 1); inner.rotation.y = Math.PI; inner.position.set(x, 0.85, 0.785); rig.add(inner);
    const lampMat = new T.MeshStandardMaterial({ color: 0x5a3a10, emissive: 0xffa020, emissiveIntensity: 0, roughness: 0.4 });
    const lamp = boxMesh(lampMat, x - 0.11, x + 0.11, 1.585, 1.655, 0.818, 0.852, rig);
    return { node, lamp, closed: node.position.clone(), dir: i === 0 ? -1 : 1, open: 0, target: 0, x, lampMat, busy: null, slots: W.slots.filter((s) => s.door === i) };
  });
  // まとめる（GLB のノード・窓の顔の場所・表示灯はそのまま）
  cars.forEach((car) => mergeByMaterial(car, new Set(car.children.filter((c) => c.userData.glb || c.isGroup))));
  W.doors.forEach((d) => mergeByMaterial(d.node));
  mergeByMaterial(rig, new Set([...cars, ...W.doors.map((d) => d.node), ...W.doors.map((d) => d.lamp)]));
  rig.position.y = TRAIN_LIFT;
  rig.updateMatrixWorld(true);
}

// ---------------------------------------------------------------- 猫
const cat = { node: null, breathe: 0, awake: 0, stretch: 0, tail: null, eyesOpen: [], eyesShut: [], meowCd: 0 };
function setupCat(node) {
  cat.node = node;
  forMeshes(node, (m) => { refineIco(m); m.material = M.cat; m.castShadow = true; m.receiveShadow = true; });
  node.position.y += BENCH_LIFT;
  node.position.x = W.benchX;
  node.position.z -= 0.1;
  node.rotation.y = 0.95;                        // 顔をカメラ側へ 3/4
  cat.base = node.position.clone();
  // 顔（GLB の頭の位置 0.28,0.5,0 / 半径≈0.17）
  const hx = 0.28, hy = 0.5;
  const face = new T.Group(); face.position.set(hx, hy, 0); node.add(face);
  P(face, GEO.sph, std(0xfff1dc, 0.95), 0.12, -0.06, 0, 0.07, 0.055, 0.095);           // 口もと
  P(face, GEO.sph, M.pink, 0.17, -0.015, 0, 0.018, 0.014, 0.022);                     // 鼻
  [-1, 1].forEach((s) => {
    const shut = new T.Mesh(new T.TorusGeometry(0.034, 0.008, 6, 14, Math.PI), M.black);
    shut.position.set(0.135, 0.035, s * 0.07); shut.rotation.set(0, Math.PI / 2, Math.PI); face.add(shut); cat.eyesShut.push(shut);
    const open = P(face, GEO.sph, M.black, 0.14, 0.035, s * 0.07, 0.028, 0.034, 0.028);
    const hl = P(open, GEO.sphLo, new T.MeshBasicMaterial({ color: 0xffffff }), 0.6, 0.35, -0.2 * s, 0.3, 0.3, 0.3); hl.castShadow = false;
    open.visible = false; cat.eyesOpen.push(open);
    [0.0, 0.03].forEach((dy, k) => {   // ひげ
      const wsk = new T.Mesh(GEO.cyl, std(0xf8f4ec, 0.6)); wsk.scale.set(0.003, 0.12, 0.003);
      wsk.position.set(0.15, -0.045 + dy, s * 0.11); wsk.rotation.x = s * (Math.PI / 2 - 0.12 + k * 0.24); face.add(wsk);
    });
  });
  // 前足・しま模様
  [-1, 1].forEach((s) => P(node, GEO.sph, M.cat, 0.27, 0.06, s * 0.09, 0.07, 0.045, 0.05));
  const stripe = std(0xd9793a, 0.95);
  [-0.14, -0.02, 0.1].forEach((x) => { const f = Math.sqrt(1 - (x / 0.283) ** 2); P(node, GEO.sph, stripe, x, 0.25, 0, 0.025, 0.206 * f + 0.005, 0.206 * f + 0.005); });
  // しっぽ（関節つき）
  const tail = new T.Group(); tail.position.set(-0.28, 0.12, 0.05); node.add(tail);
  let parent = tail; cat.tail = [];
  for (let i = 0; i < 6; i++) {
    const seg = new T.Group(); seg.position.set(i === 0 ? 0 : -0.075, 0, 0); parent.add(seg);
    P(seg, GEO.sph, i === 5 ? std(0xd9793a, 0.95) : M.cat, -0.04, 0, 0, 0.055, 0.04, 0.04);
    seg.rotation.y = 0.32; cat.tail.push(seg); parent = seg;
  }
  mergeByMaterial(node, new Set([...cat.eyesOpen, ...cat.eyesShut, tail]));
}
function updateCat(dt, t) {
  const n = cat.node; if (!n) return;
  cat.meowCd -= dt;
  // 呼吸（いつも）
  const br = Math.sin(t * (Math.PI * 2 / 3.4));
  cat.awake = Math.max(0, cat.awake - dt);
  cat.stretch = Math.max(0, cat.stretch - dt);
  const st = cat.stretch > 0 ? Math.sin(Math.PI * (1 - cat.stretch / 1.6)) : 0;
  n.scale.set(1 + st * 0.22, 1 + br * 0.035 - st * 0.12, 1 + br * 0.02);
  n.position.y = cat.base.y;
  const awake = cat.awake > 0;
  cat.eyesOpen.forEach((e) => (e.visible = awake));
  cat.eyesShut.forEach((e) => (e.visible = !awake));
  cat.tail.forEach((s, i) => {
    const amp = awake ? 0.28 : 0.08;
    s.rotation.y = 0.3 + Math.sin(t * (awake ? 3.2 : 1.1) - i * 0.6) * amp;
    s.rotation.z = awake ? 0.15 + st * 0.2 : 0;
  });
}
function tapCat() {
  cat.awake = 3.2; cat.stretch = 1.6;
  if (cat.meowCd <= 0) { Snd.meow(); Snd.catStretch(); Snd.duckBgm(0.55, 0.10, 1.2, 1.2); cat.meowCd = 1.2; }
}

// ---------------------------------------------------------------- 鳥
function setupBird(node, i) {
  const cols = [[0x8a6a4a, 0xf1e6d2], [0x2b3a5c, 0xf6f3ee]][i];
  const body = std(cols[0], 0.8), belly = std(cols[1], 0.85);
  forMeshes(node, (m) => { refineIco(m, { dropOthers: true }); m.material = body; m.castShadow = true; });
  const pivot = new T.Group(); scene.add(pivot);
  pivot.position.copy(node.position);
  node.position.set(0, 0, 0); pivot.add(node);
  const r = i === 0 ? 0.18 : 0.15;
  P(node, GEO.sph, body, r * 0.95, r * 0.45, 0, r * 0.6, r * 0.58, r * 0.56);              // 頭
  P(node, GEO.sph, belly, r * 0.2, -r * 0.2, 0, r * 0.95, r * 0.45, r * 0.62);              // おなか
  const beak = P(node, GEO.cone, std(0xe8a040, 0.5), r * 1.55, r * 0.4, 0, r * 0.12, r * 0.35, r * 0.12, 0, 0, -Math.PI / 2);
  [-1, 1].forEach((s) => P(node, GEO.sphLo, M.black, r * 1.22, r * 0.58, s * r * 0.36, r * 0.09, r * 0.1, r * 0.09));
  const tail = P(node, GEO.sph, body, -r * 1.35, r * 0.05, 0, r * 0.6, r * 0.08, r * 0.28, 0, 0, 0.25);
  const wings = [-1, 1].map((s) => {
    const w = new T.Group(); w.position.set(0, r * 0.3, s * r * 0.45); node.add(w);
    P(w, GEO.sph, body, -r * 0.1, 0, s * r * 0.75, r * 0.7, r * 0.08, r * 0.8);
    return w;
  });
  void beak; void tail;
  mergeByMaterial(node, new Set(wings));
  const b = { pivot, node, wings, mode: 'fly', t: 0, phase: rand(0, 6), speed: 2.2, flap: 0, perch: null, from: new T.Vector3(), to: new T.Vector3(), ctrl: new T.Vector3(), dur: 1, k: 0, loop: 0, chirpCd: rand(4, 9), r };
  b.center = new T.Vector3(i === 0 ? -2 : 2.5, i === 0 ? 4.6 : 5.0, i === 0 ? 6 : 8);
  b.rad = new T.Vector3(i === 0 ? 7 : 6, 0.9, 3);
  b.flyT = rand(6, 12);
  return b;
}

// ================================================================ 動物の乗客
// 足もとが y=0、前が +z。body（はねる・つぶれる）→ head（首をかしげる）
const HL = new T.MeshBasicMaterial({ color: 0xffffff });
function eye(head, x, y, z, r) {
  const e = P(head, GEO.sphLo, M.black, x, y, z, r, r * 1.15, r * 0.8);
  const h = P(e, GEO.sphLo, HL, 0.35, 0.4, 0.75, 0.3, 0.3, 0.3); h.castShadow = false;
  return e;
}
function blush(head, x, y, z) { const b = P(head, GEO.sphLo, std(0xff9fae, 0.9), x, y, z, 0.03, 0.018, 0.01); b.castShadow = false; return b; }
const KINDS = {
  rabbit: {
    pitch: 1.25, h: 0.75,
    body(b, c) {
      P(b, GEO.sph, c.main, 0, 0.21, 0, 0.19, 0.21, 0.17);
      [-1, 1].forEach((s) => { P(b, GEO.sph, c.main, s * 0.08, 0.035, 0.07, 0.06, 0.035, 0.09); P(b, GEO.sph, c.main, s * 0.14, 0.27, 0.08, 0.045, 0.06, 0.045); });
      P(b, GEO.sph, c.main, 0, 0.18, -0.17, 0.065, 0.065, 0.065);
      return 0.43;
    },
    head(h, c) {
      P(h, GEO.sph, c.main, 0, 0.06, 0, 0.16, 0.145, 0.145);
      [-1, 1].forEach((s) => {
        const ear = new T.Group(); ear.position.set(s * 0.06, 0.17, -0.01); ear.rotation.z = -s * 0.16; h.add(ear);
        P(ear, GEO.sph, c.main, 0, 0.13, 0, 0.045, 0.14, 0.03);
        P(ear, GEO.sph, M.pink, 0, 0.13, 0.017, 0.027, 0.1, 0.015);
      });
      const eyes = [eye(h, -0.06, 0.08, 0.128, 0.022), eye(h, 0.06, 0.08, 0.128, 0.022)];
      P(h, GEO.sphLo, M.pink, 0, 0.03, 0.143, 0.017, 0.013, 0.012);
      blush(h, -0.095, 0.02, 0.115); blush(h, 0.095, 0.02, 0.115);
      return eyes;
    },
    colors: () => ({ main: std(0xf6f3ee, 0.95) }),
  },
  bear: {
    pitch: 0.8, h: 0.72,
    body(b, c) {
      P(b, GEO.sph, c.main, 0, 0.22, 0, 0.21, 0.22, 0.19);
      P(b, GEO.sph, c.light, 0, 0.21, 0.115, 0.13, 0.14, 0.08);
      [-1, 1].forEach((s) => { P(b, GEO.sph, c.main, s * 0.09, 0.045, 0.06, 0.07, 0.045, 0.09); P(b, GEO.sph, c.main, s * 0.17, 0.28, 0.05, 0.055, 0.08, 0.055); });
      return 0.44;
    },
    head(h, c) {
      P(h, GEO.sph, c.main, 0, 0.08, 0, 0.18, 0.165, 0.165);
      [-1, 1].forEach((s) => { P(h, GEO.sph, c.main, s * 0.125, 0.22, -0.01, 0.06, 0.06, 0.04); P(h, GEO.sphLo, c.light, s * 0.125, 0.22, 0.017, 0.035, 0.035, 0.02); });
      P(h, GEO.sph, c.light, 0, 0.03, 0.135, 0.075, 0.058, 0.05);
      P(h, GEO.sphLo, M.black, 0, 0.06, 0.18, 0.03, 0.022, 0.02);
      const eyes = [eye(h, -0.065, 0.11, 0.145, 0.022), eye(h, 0.065, 0.11, 0.145, 0.022)];
      return eyes;
    },
    colors: () => ({ main: std(0x9c6b3e, 0.95), light: std(0xdcb58a, 0.95) }),
  },
  penguin: {
    pitch: 1.1, h: 0.7,
    body(b, c) {
      P(b, GEO.sph, c.main, 0, 0.25, 0, 0.19, 0.25, 0.17);
      P(b, GEO.sph, c.white, 0, 0.23, 0.075, 0.15, 0.21, 0.11);
      [-1, 1].forEach((s) => { P(b, GEO.sph, c.main, s * 0.18, 0.28, 0, 0.035, 0.14, 0.07, 0, 0, s * 0.25); P(b, GEO.sph, c.orange, s * 0.07, 0.02, 0.08, 0.06, 0.02, 0.08); });
      return 0.48;
    },
    head(h, c) {
      P(h, GEO.sph, c.main, 0, 0.05, 0, 0.15, 0.14, 0.14);
      P(h, GEO.sph, c.white, 0, 0.035, 0.065, 0.11, 0.09, 0.085);
      P(h, GEO.cone, c.orange, 0, 0.02, 0.16, 0.03, 0.07, 0.03, Math.PI / 2, 0, 0);
      return [eye(h, -0.05, 0.065, 0.135, 0.02), eye(h, 0.05, 0.065, 0.135, 0.02)];
    },
    colors: () => ({ main: std(0x2e3846, 0.7), white: std(0xfafafa, 0.85), orange: std(0xf5a623, 0.6) }),
  },
  chick: {
    pitch: 1.5, h: 0.55,
    body(b, c) {
      P(b, GEO.sph, c.main, 0, 0.18, 0, 0.18, 0.18, 0.17);
      [-1, 1].forEach((s) => { P(b, GEO.sph, c.main, s * 0.16, 0.2, 0, 0.04, 0.08, 0.09, 0, 0, s * 0.3); P(b, GEO.sph, c.orange, s * 0.06, 0.015, 0.07, 0.05, 0.015, 0.07); });
      return 0.33;
    },
    head(h, c) {
      P(h, GEO.sph, c.main, 0, 0.05, 0, 0.135, 0.125, 0.125);
      P(h, GEO.sph, c.main, 0, 0.19, 0, 0.02, 0.05, 0.02, 0, 0, 0.3);
      P(h, GEO.sph, c.main, 0.02, 0.185, 0, 0.018, 0.04, 0.018, 0, 0, -0.4);
      P(h, GEO.cone, c.orange, 0, 0.03, 0.135, 0.028, 0.06, 0.028, Math.PI / 2, 0, 0);
      blush(h, -0.08, 0.02, 0.1); blush(h, 0.08, 0.02, 0.1);
      return [eye(h, -0.05, 0.07, 0.11, 0.02), eye(h, 0.05, 0.07, 0.11, 0.02)];
    },
    colors: () => ({ main: std(0xffd84a, 0.9), orange: std(0xf59a23, 0.6) }),
  },
  panda: {
    pitch: 0.9, h: 0.72,
    body(b, c) {
      P(b, GEO.sph, c.white, 0, 0.22, 0, 0.21, 0.22, 0.19);
      [-1, 1].forEach((s) => { P(b, GEO.sph, c.black, s * 0.17, 0.28, 0.05, 0.06, 0.09, 0.06); P(b, GEO.sph, c.black, s * 0.09, 0.05, 0.06, 0.075, 0.055, 0.095); });
      P(b, GEO.sph, c.black, 0, 0.36, 0, 0.215, 0.05, 0.195);
      return 0.44;
    },
    head(h, c) {
      P(h, GEO.sph, c.white, 0, 0.08, 0, 0.18, 0.16, 0.16);
      [-1, 1].forEach((s) => { P(h, GEO.sph, c.black, s * 0.125, 0.21, 0, 0.055, 0.055, 0.04); P(h, GEO.sph, c.black, s * 0.065, 0.095, 0.13, 0.045, 0.055, 0.03, 0, 0, s * 0.45); });
      P(h, GEO.sph, c.white, 0, 0.03, 0.13, 0.06, 0.045, 0.04);
      P(h, GEO.sphLo, c.black, 0, 0.05, 0.165, 0.025, 0.018, 0.015);
      const eyes = [-1, 1].map((s) => { const w = P(h, GEO.sphLo, HL, s * 0.068, 0.1, 0.155, 0.02, 0.022, 0.012); const pu = P(w, GEO.sphLo, M.black, 0, -0.05, 0.6, 0.62, 0.62, 0.6); pu.castShadow = false; return w; });
      return eyes;
    },
    colors: () => ({ white: std(0xf7f6f1, 0.95), black: std(0x2a2a2e, 0.9) }),
  },
  shiba: {
    pitch: 1.0, h: 0.72,
    body(b, c) {
      P(b, GEO.sph, c.main, 0, 0.22, 0, 0.18, 0.22, 0.19);
      P(b, GEO.sph, c.cream, 0, 0.24, 0.11, 0.11, 0.15, 0.08);
      [-1, 1].forEach((s) => { P(b, GEO.sph, c.main, s * 0.075, 0.1, 0.1, 0.045, 0.1, 0.045); P(b, GEO.sph, c.cream, s * 0.075, 0.02, 0.12, 0.05, 0.025, 0.06); });
      const tail = new T.Mesh(new T.TorusGeometry(0.06, 0.03, 8, 16), c.main); tail.position.set(0, 0.34, -0.17); tail.rotation.y = Math.PI / 2; tail.castShadow = true; b.add(tail);
      return 0.44;
    },
    head(h, c) {
      P(h, GEO.sph, c.main, 0, 0.07, 0, 0.16, 0.145, 0.145);
      P(h, GEO.sph, c.cream, 0, 0.02, 0.115, 0.08, 0.06, 0.07);
      [-1, 1].forEach((s) => {
        P(h, GEO.sph, c.cream, s * 0.075, 0.025, 0.09, 0.06, 0.05, 0.05);
        P(h, GEO.cone, c.main, s * 0.09, 0.2, -0.01, 0.055, 0.1, 0.03, 0, 0, -s * 0.28);
        P(h, GEO.cone, c.cream, s * 0.088, 0.195, 0.008, 0.032, 0.065, 0.012, 0, 0, -s * 0.28);
        P(h, GEO.sphLo, c.cream, s * 0.055, 0.135, 0.13, 0.014, 0.01, 0.008);
      });
      P(h, GEO.sphLo, M.black, 0, 0.05, 0.185, 0.023, 0.017, 0.017);
      return [eye(h, -0.062, 0.1, 0.13, 0.02), eye(h, 0.062, 0.1, 0.13, 0.02)];
    },
    colors: () => ({ main: std(0xd9893b, 0.92), cream: std(0xfbefdc, 0.95) }),
  },
  pig: {
    pitch: 0.95, h: 0.68,
    body(b, c) {
      P(b, GEO.sph, c.main, 0, 0.21, 0, 0.2, 0.2, 0.19);
      [-1, 1].forEach((s) => { P(b, GEO.sph, c.dark, s * 0.09, 0.04, 0.06, 0.06, 0.04, 0.07); P(b, GEO.sph, c.main, s * 0.17, 0.25, 0.06, 0.05, 0.07, 0.05); });
      const tail = new T.Mesh(new T.TorusGeometry(0.035, 0.012, 6, 14), c.dark); tail.position.set(0, 0.25, -0.19); tail.rotation.y = Math.PI / 2; b.add(tail);
      return 0.41;
    },
    head(h, c) {
      P(h, GEO.sph, c.main, 0, 0.07, 0, 0.16, 0.15, 0.15);
      P(h, GEO.cyl, c.dark, 0, 0.04, 0.15, 0.06, 0.04, 0.045, Math.PI / 2, 0, 0);
      [-1, 1].forEach((s) => {
        P(h, GEO.sphLo, std(0x9c4a5a, 0.8), s * 0.022, 0.04, 0.172, 0.01, 0.014, 0.006);
        P(h, GEO.cone, c.main, s * 0.1, 0.2, 0.02, 0.05, 0.07, 0.03, 0.5, 0, -s * 0.45);
      });
      return [eye(h, -0.068, 0.1, 0.13, 0.02), eye(h, 0.068, 0.1, 0.13, 0.02)];
    },
    colors: () => ({ main: std(0xffbcc6, 0.9), dark: std(0xf192a4, 0.85) }),
  },
};
const KIND_NAMES = Object.keys(KINDS);
const ANIMAL_SCALE = 1.25;

class Animal {
  constructor(kind) {
    const K = KINDS[kind];
    this.kind = kind; this.K = K;
    this.colors = K.colors();
    this.root = new T.Group();
    this.body = new T.Group(); this.root.add(this.body);
    const neck = K.body(this.body, this.colors);
    this.head = new T.Group(); this.head.position.y = neck; this.body.add(this.head);
    this.eyes = K.head(this.head, this.colors);
    mergeByMaterial(this.body, new Set([this.head]));
    mergeByMaterial(this.head, new Set(this.eyes));
    this.root.userData.ia = { kind: 'animal', ref: this };
    this.root.scale.setScalar(ANIMAL_SCALE);
    scene.add(this.root);
    this.pos = this.root.position;
    this.yaw = Math.PI; this.root.rotation.y = this.yaw; this.yawT = this.yaw;
    this.state = 'free'; this.plan = []; this.step = null;
    this.walkPh = rand(0, 6); this.squashT = 0; this.blinkT = rand(1, 4); this.blink = 0;
    this.baseY = PLAT_Y; this.hopY = 0;
    this.idleT = rand(3, 7); this.jumpT = 0; this.spin = 0;
    this.spot = null; this.slot = null; this.seat = null; this.door = null;
    this.speed = rand(1.15, 1.4);
    this.lookYaw = 0;
  }
  setPlan(steps) { this.plan = steps.slice(); this.step = null; }
  busy() { return this.plan.length > 0 || this.step; }
  update(dt, t) {
    // ---- 計画の実行
    if (!this.step && this.plan.length) { this.step = this.plan.shift(); this.step.t = 0; this.step.from = this.pos.clone(); this.step.fromY = this.baseY; }
    const s = this.step;
    let moving = false;
    if (s) {
      s.t += dt;
      if (s.type === 'walk') {
        const dx = s.x - this.pos.x, dz = s.z - this.pos.z, d = Math.hypot(dx, dz);
        const sp = this.speed * (s.fast ? 1.4 : 1);
        if (d < sp * dt + 0.005) { this.pos.x = s.x; this.pos.z = s.z; this.step = null; }
        else { this.pos.x += (dx / d) * sp * dt; this.pos.z += (dz / d) * sp * dt; this.yawT = Math.atan2(dx, dz); moving = true; }
        this.baseY = s.y !== undefined ? s.y : groundY(this.pos.x, this.pos.z);
      } else if (s.type === 'hop') {
        const k = clamp(s.t / s.dur, 0, 1);
        if (!s.snd) { s.snd = true; Snd.hop(this.K.pitch); }
        const dx = s.x - s.from.x, dz = s.z - s.from.z;
        if (Math.hypot(dx, dz) > 0.01) this.yawT = Math.atan2(dx, dz);
        this.pos.x = lerp(s.from.x, s.x, k); this.pos.z = lerp(s.from.z, s.z, k);
        this.baseY = lerp(s.fromY, s.y, k) + Math.sin(Math.PI * k) * s.h;
        if (k >= 1) { this.baseY = s.y; this.squashT = 0.28; this.step = null; }
      } else if (s.type === 'wait') { if (s.t >= s.dur) this.step = null; }
      else if (s.type === 'until') { if (s.fn()) this.step = null; }
      else if (s.type === 'face') { this.yawT = s.yaw; if (s.t >= (s.dur || 0.25)) this.step = null; }
      else if (s.type === 'do') { this.step = null; s.fn(); }
    }
    // ---- 見た目
    this.yaw = dampAngle(this.yaw, this.yawT, 9, dt);
    this.root.rotation.y = this.yaw + this.spin;
    if (this.spin) { this.spin = Math.max(0, this.spin - dt * 9); }
    if (moving) { this.walkPh += dt * this.speed * 9; this.hopY = Math.abs(Math.sin(this.walkPh)) * 0.07; this.body.rotation.z = Math.sin(this.walkPh) * 0.09; }
    else { this.hopY = damp(this.hopY, 0, 12, dt); this.body.rotation.z = damp(this.body.rotation.z, 0, 8, dt); }
    // その場ジャンプ（タップされたとき・ときどき）
    let jy = 0;
    if (this.jumpT > 0) { this.jumpT = Math.max(0, this.jumpT - dt); const k = 1 - this.jumpT / 0.55; jy = Math.sin(Math.PI * k) * 0.32; if (this.jumpT === 0) this.squashT = 0.25; }
    this.pos.y = this.baseY + this.hopY + jy;
    // つぶれ・呼吸
    let sy = 1 + Math.sin(t * 2.4 + this.walkPh) * 0.015, sxz = 1;
    if (this.squashT > 0) { this.squashT = Math.max(0, this.squashT - dt); const q = Math.sin(Math.PI * (this.squashT / 0.28)) * 0.2; sy -= q; sxz += q * 0.55; }
    if (this.state === 'held') { sy = 1.06 + Math.sin(t * 10) * 0.03; sxz = 0.96; }
    this.body.scale.set(sxz, sy, sxz);
    // まばたき
    this.blinkT -= dt;
    if (this.blinkT < 0) { this.blink = 0.13; this.blinkT = rand(2, 5); }
    if (this.blink > 0) this.blink -= dt;
    const ey = this.blink > 0 ? 0.12 : 1;
    this.eyes.forEach((e) => (e.scale.y = e.userData.sy0 ? e.userData.sy0 * ey : (e.userData.sy0 = e.scale.y) * ey));
    // 首（きょろきょろ）
    this.head.rotation.y = damp(this.head.rotation.y, this.lookYaw, 4, dt);
    this.head.rotation.z = Math.sin(t * 1.3 + this.walkPh) * 0.04;
  }
}
function groundY(x, z) {
  if (z <= EDGE_Z && z >= -3.6 && Math.abs(x) <= 16) return PLAT_Y;
  return 0;
}

// ---------------------------------------------------------------- 乗客の管理
const animals = [];
const spots = [];
[-4.6, -1.7, 1.2].forEach((dx) => [-0.42, 0.42].forEach((o) => spots.push({ x: dx + o, z: WAIT_Z, owner: null })));
function releaseSpot(a) { if (a.spot) { a.spot.owner = null; a.spot = null; } }
function releaseSeat(a) { if (a.seat) { a.seat.owner = null; a.seat = null; } }
function freeSpotNear(x) {
  let best = null, bd = 1e9;
  spots.forEach((s) => { if (!s.owner) { const d = Math.abs(s.x - x) + Math.random() * 1.5; if (d < bd) { bd = d; best = s; } } });
  return best;
}
function kindForNew() {
  const present = new Set(animals.map((a) => a.kind));
  const fresh = KIND_NAMES.filter((k) => !present.has(k));
  return pick(fresh.length ? fresh : KIND_NAMES);
}
function makeWindowHead(a) {
  const g = new T.Group();
  const eyes = a.K.head(g, a.colors);
  void eyes;
  const sh = new T.Mesh(GEO.sph, Object.values(a.colors)[0]); sh.position.set(0, -0.17, -0.02); sh.scale.set(0.2, 0.1, 0.12); g.add(sh);
  mergeByMaterial(g);
  g.scale.set(0.8, 0.8, 0.16);
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return g;
}
function seatInSlot(a, slot) {
  slot.owner = a; a.slot = slot; a.state = 'ride';
  a.root.visible = false;
  if (slot.head) slot.anchor.remove(slot.head);
  slot.head = makeWindowHead(a); slot.anchor.add(slot.head);
  slot.pop = 0.001;
}
function leaveSlot(a) {
  const slot = a.slot; if (!slot) return;
  if (slot.head) { slot.anchor.remove(slot.head); slot.head = null; }
  slot.owner = null; a.slot = null;
}
function removeAnimal(a) {
  releaseSpot(a); releaseSeat(a); leaveSlot(a);
  scene.remove(a.root);
  const i = animals.indexOf(a); if (i >= 0) animals.splice(i, 1);
}
function goWait(a, spot) {
  a.state = 'wait'; a.idleT = rand(2, 5);
  if (spot) { spot.owner = a; a.spot = spot; }
  a.setPlan([{ type: 'face', yaw: Math.PI + rand(-0.4, 0.4), dur: 0.3 }]);
}
function walkIn(a) {
  const side = Math.random() < 0.5 ? -1 : 1;
  const lz = LANE_Z + rand(-0.25, 0.25);
  a.pos.set(side * 10.5, PLAT_Y, lz); a.baseY = PLAT_Y;
  a.yaw = a.yawT = side > 0 ? -Math.PI / 2 : Math.PI / 2;
  const spot = freeSpotNear(rand(-5, 2));
  a.state = 'enter';
  if (spot) { spot.owner = a; a.spot = spot; }
  const tx = spot ? spot.x : rand(-4, 2), tz = spot ? spot.z : rand(-1.0, -0.6);
  a.setPlan([
    { type: 'walk', x: tx, z: lz },
    { type: 'walk', x: tx, z: tz },
    { type: 'do', fn: () => goWait(a, null) },
  ]);
}
function leaveStation(a) {
  releaseSpot(a); releaseSeat(a);
  a.state = 'leave';
  const side = a.pos.x > -0.5 ? 1 : -1;
  const lz = LANE_Z + rand(-0.3, 0.1);
  a.setPlan([
    { type: 'walk', x: a.pos.x + rand(-0.2, 0.2), z: lz },
    { type: 'walk', x: side * 10.5, z: lz },
    { type: 'do', fn: () => removeAnimal(a) },
  ]);
}
function goBench(a) {
  const seat = W.benchSeats.find((s) => !s.owner);
  if (!seat) { leaveStation(a); return; }
  seat.owner = a; a.seat = seat; a.state = 'toBench';
  const ax = W.benchX - 1.4;          // ベンチの横を回って、前から座る（ベンチはカメラ側を向いている）
  a.setPlan([
    { type: 'walk', x: a.pos.x, z: LANE_Z },
    { type: 'walk', x: ax, z: LANE_Z - 0.5 },
    { type: 'walk', x: ax, z: BENCH_FRONT_Z },
    { type: 'walk', x: seat.x, z: BENCH_FRONT_Z },
    { type: 'face', yaw: 0, dur: 0.2 },
    { type: 'hop', x: seat.x, y: SEAT_Y, z: W.benchZ, h: 0.3, dur: 0.5 },
    { type: 'face', yaw: Math.PI, dur: 0.3 },
    { type: 'do', fn: () => { a.state = 'bench'; a.sitT = rand(12, 22); } },
  ]);
}
function leaveBench(a) {
  a.state = 'leave';
  const sx = a.pos.x;
  const ax = W.benchX - 1.4;
  a.setPlan([
    { type: 'hop', x: sx, y: PLAT_Y, z: BENCH_FRONT_Z, h: 0.2, dur: 0.45 },
    { type: 'walk', x: ax, z: BENCH_FRONT_Z },
    { type: 'walk', x: ax, z: LANE_Z - 0.5 },
    { type: 'do', fn: () => leaveStation(a) },
  ]);
}
// 乗る（ドアの前 → 待つ → ぴょんと乗る → 窓に顔が出る）
function sendToBoard(a, door) {
  const slot = door.slots.find((s) => !s.owner && !s.reserved);
  if (!slot) return false;
  slot.reserved = a;
  releaseSpot(a); releaseSeat(a);
  a.state = 'toDoor'; a.door = door;
  const qx = door.x + rand(-0.12, 0.12);
  a.setPlan([
    { type: 'walk', x: qx, z: -0.12 },
    { type: 'until', fn: () => door.busy === null && door.open > 0.95 },
    { type: 'do', fn: () => { door.busy = a; a.state = 'board'; } },
    { type: 'walk', x: door.x, z: 0.3 },
    { type: 'hop', x: door.x, y: TRAIN_FLOOR, z: 1.02, h: 0.3, dur: 0.5 },
    { type: 'walk', x: door.x, z: 1.55, y: TRAIN_FLOOR },
    { type: 'do', fn: () => { door.busy = null; slot.reserved = null; seatInSlot(a, slot); } },
  ]);
  return true;
}
// 降りる（車内から現れて、ホームへぴょん）
function sendAlight(a, door) {
  leaveSlot(a);
  door.busy = a;
  a.root.visible = true; a.state = 'alight';
  a.pos.set(door.x, TRAIN_FLOOR, 1.55); a.baseY = TRAIN_FLOOR; a.yaw = a.yawT = Math.PI;
  a.setPlan([
    { type: 'walk', x: door.x, z: 1.0, y: TRAIN_FLOOR },
    { type: 'hop', x: door.x + rand(-0.08, 0.08), y: PLAT_Y, z: 0.28, h: 0.3, dur: 0.5 },
    { type: 'do', fn: () => { door.busy = null; if (Math.random() < 0.55 && W.benchSeats.some((s) => !s.owner)) goBench(a); else leaveStation(a); } },
  ]);
}
function addRider(kind, slotIdx) { const a = new Animal(kind); animals.push(a); seatInSlot(a, W.slots[slotIdx]); return a; }
function addWaiting(kind, spotIdx) {
  const a = new Animal(kind); animals.push(a);
  const sp = spots[spotIdx]; a.pos.set(sp.x, PLAT_Y, sp.z); a.baseY = PLAT_Y;
  goWait(a, sp); a.yaw = a.yawT = Math.PI + rand(-0.3, 0.3);
  return a;
}
let spawnT = 5;
function updatePassengers(dt, t) {
  spawnT -= dt;
  if (spawnT <= 0) {
    spawnT = rand(7, 12);
    const waiting = animals.filter((a) => a.state === 'wait' || a.state === 'enter').length;
    if (waiting < 2 && animals.length < 9) { const a = new Animal(kindForNew()); animals.push(a); walkIn(a); }
  }
  animals.slice().forEach((a) => {
    if (a.state === 'ride') return;
    a.update(dt, t);
    // 待っている間：きょろきょろ、ときどきぴょん、電車が動いていれば電車を見る
    if (a.state === 'wait' && !a.busy()) {
      a.idleT -= dt;
      if (train.v > 0.5 && Math.abs(train.x) < 30) {
        const ang = Math.atan2(train.x - a.pos.x, 1.6 - a.pos.z) - a.yaw;
        a.lookYaw = clamp(Math.atan2(Math.sin(ang), Math.cos(ang)), -1.0, 1.0);
      } else if (a.idleT < 0) {
        a.idleT = rand(3, 7);
        const r = Math.random();
        if (r < 0.3) a.jumpT = 0.55;
        else a.lookYaw = rand(-0.8, 0.8);
        if (Math.random() < 0.3) a.yawT = Math.PI + rand(-0.5, 0.5);
      }
    } else if (a.state === 'bench' && !a.busy()) {
      a.sitT -= dt;
      a.lookYaw = Math.sin(t * 0.4 + a.walkPh) * 0.5;
      if (a.sitT < 0) leaveBench(a);
    } else if (a.state !== 'held') {
      a.lookYaw = damp(a.lookYaw, 0, 3, dt);
    }
  });
  // 窓の顔：ぽんと出る・ゆれる
  W.slots.forEach((s, i) => {
    if (!s.head) return;
    if (s.pop > 0 && s.pop < 1) s.pop = Math.min(1, s.pop + dt * 3);
    const k = s.pop >= 1 ? 1 : 1 + Math.sin(s.pop * Math.PI) * 0.25 - (1 - s.pop) * 0.6;
    const sway = train.v > 0.3 ? Math.sin(t * 6 + i) * 0.02 : Math.sin(t * 1.5 + i * 1.7) * 0.012;
    s.head.position.y = sway + (k - 1) * 0.1;
    s.head.rotation.z = sway * 2;
    s.head.scale.set(0.8 * k, 0.8 * k, 0.16);
  });
}

// ---------------------------------------------------------------- 電車の運行
const ex = { phase: 'alight', t: 0, idle: 0 };
function setTrainState(s) {
  train.state = s; train.t = 0;
  if (s === 'opening') { W.doors.forEach((d) => (d.target = 1)); Snd.doorChime(); Snd.duckBgm(0.45, 0.15, 1.0, 1.0); Snd.stopPostlude(0.35); setTimeout(() => Snd.pshh(), 250); }
  else if (s === 'exchange') {
    ex.phase = 'alight'; ex.t = 0; ex.idle = 0;
    W.doors.forEach((d) => { d.riders = d.slots.filter((sl) => sl.owner).map((sl) => sl.owner); });
  } else if (s === 'melody') { Snd.melody(); Snd.duckBgm(0.18, 0.20, 6.8, 1.8, 0.65); }
  else if (s === 'closing') { Snd.doorChime(); Snd.duckBgm(0.45, 0.15, 1.0, 1.0); setTimeout(() => Snd.pshh(), 200); W.doors.forEach((d) => (d.target = 0)); }
  else if (s === 'signal') { W.signal.target = 1; Snd.ding(); }
  else if (s === 'departing') { Snd.horn(false); train.v = 0; train.clackD = 0; train.postludeDone = false; }
  else if (s === 'arriving') { train.x = 52; train.v = VMAX; train.hornDone = false; Snd.stopPostlude(0.35); }
  else if (s === 'stopped') { train.idleT = 0; train.autoDelay = 16; train.v = 0; Snd.pshh(); Snd.duckBgm(0.45, 0.15, 1.0, 1.0); }
}
function startCycle() {
  if (train.state !== 'stopped') return false;
  setTrainState('opening');
  return true;
}
function updateTrain(dt, t) {
  train.t += dt;
  const st = train.state;
  if (st === 'stopped') {
    train.idleT += dt;
    if (train.idleT > train.autoDelay) startCycle();
  } else if (st === 'opening') {
    if (train.t > 1.0) setTrainState('exchange');
  } else if (st === 'exchange') {
    ex.t += dt;
    if (ex.phase === 'alight') {
      if (ex.t > 0.3) W.doors.forEach((d) => { if (!d.busy && d.riders.length) sendAlight(d.riders.shift(), d); });
      const pending = W.doors.some((d) => d.riders.length) || animals.some((a) => a.state === 'alight');
      if (!pending) ex.phase = 'board';
    } else {
      animals.forEach((a) => {
        if (a.state !== 'wait') return;
        const ds = W.doors.slice().sort((p, q) => Math.abs(p.x - a.pos.x) - Math.abs(q.x - a.pos.x));
        for (const d of ds) if (sendToBoard(a, d)) break;
      });
      const moving = animals.some((a) => a.state === 'toDoor' || a.state === 'board' || a.state === 'alight');
      if (!moving) { ex.idle += dt; if (ex.idle > 1.0 && ex.t > 2.0) setTrainState('melody'); } else ex.idle = 0;
    }
    if (ex.t > 40 && !animals.some((a) => a.state === 'board' || a.state === 'alight')) {
      animals.forEach((a) => { if (a.state === 'toDoor') { W.slots.forEach((s) => { if (s.reserved === a) s.reserved = null; }); goWait(a, null); } });
      setTrainState('melody');
    }
  } else if (st === 'melody') {
    if (train.t > 3.0) setTrainState('closing');
  } else if (st === 'closing') {
    if (train.t > 1.2) setTrainState('signal');
  } else if (st === 'signal') {
    if (train.t > 1.4) setTrainState('departing');
  } else if (st === 'departing') {
    train.v = Math.min(VMAX, train.v + ACC * dt);
    train.x -= train.v * dt;
    if (!train.postludeDone && train.x < -22) { train.postludeDone = true; Snd.playPostlude(); }
    if (train.x < -14 && W.signal.target === 1) W.signal.target = 0;
    if (train.x < -52) setTrainState('away');
  } else if (st === 'away') {
    if (train.t > 3.5) setTrainState('arriving');
  } else if (st === 'arriving') {
    const s = Math.max(train.x, 0);
    let v = Math.min(VMAX, Math.sqrt(2 * ACC * s));
    if (s > 0.001) v = Math.max(v, 0.18);
    train.v = v;
    train.x -= v * dt;
    if (!train.hornDone && train.x < 34) { train.hornDone = true; Snd.horn(true); Snd.duckBgm(0.45, 0.15, 1.0, 1.0); }
    if (train.x <= 0) { train.x = 0; setTrainState('stopped'); }
  }
  // ドア
  W.doors.forEach((d) => {
    d.open = d.target > d.open ? Math.min(d.target, d.open + dt / 0.9) : Math.max(d.target, d.open - dt / 0.9);
    const o = d.open;
    const out = smooth(o / 0.3) * 0.05, slide = smooth((o - 0.25) / 0.75) * 0.78 * d.dir;
    d.node.position.set(d.closed.x + slide, d.closed.y, d.closed.z - out);
    // ドア上の表示灯：開いている間は点灯、閉まる時は点滅、止まって待っている時はゆっくり光ってタップをさそう
    let li = 0;
    if (train.state === 'closing') li = Math.sin(train.t * 18) > 0 ? 2.2 : 0.2;
    else if (o > 0.05) li = 2.0;
    else if (train.state === 'stopped' && train.idleT > 2.5) li = 0.4 + 0.9 * (0.5 + 0.5 * Math.sin(t * 3.2));
    d.lampMat.emissiveIntensity = li;
  });
  // 揺れ
  train.bounceV += (-90 * train.bounce - 9 * train.bounceV) * dt;
  train.bounce += train.bounceV * dt;
  const vib = train.v > 0.05 ? Math.sin(t * 31) * 0.004 * Math.min(1, train.v / 2) : 0;
  W.rig.position.set(train.x, TRAIN_LIFT + train.bounce + vib, 0);
  // 音
  const prox = clamp(1 - Math.abs(train.x) / 48, 0, 1);
  if (train.v > 0.2) {
    train.clackD += train.v * dt;
    if (train.clackD > 2.4) { train.clackD = 0; Snd.clack(clamp(train.v / 3, 0.25, 1) * prox); }
  }
  Snd.setHum(0.05 * clamp(train.v / VMAX, 0, 1) * prox);
  // 猫：電車が近くを通るとちょっと目をあける
  if (train.v > 1 && Math.abs(train.x) < 7) cat.awake = Math.max(cat.awake, 0.8);
  // 信号
  const sg = W.signal;
  sg.green = damp(sg.green, sg.target || 0, 6, dt);
  sg.lampMat.emissive.copy(SIGNAL_RED).lerp(SIGNAL_GREEN, sg.green);
  sg.flash = Math.max(0, (sg.flash || 0) - dt);
  sg.lampMat.emissiveIntensity = 1.3 + sg.green * 1.6 + sg.flash * 2;
  sg.halo.material.color.copy(sg.lampMat.emissive);
  sg.halo.material.opacity = 0.45 + sg.green * 0.4 + sg.flash * 0.4;
  sg.halo.scale.setScalar(0.85 + sg.green * (0.55 + Math.sin(t * 4) * 0.12) + sg.flash * 0.5);
}
function tapTrain() {
  if (startCycle()) return;
  train.bounceV += 0.5;
  if (train.v > 0.5) { if (t_now - (train.hornAt || -9) > 1.5) { train.hornAt = t_now; Snd.horn(true); } }
  else Snd.ding();
}
let t_now = 0;

// ---------------------------------------------------------------- 鳥の動き
const PERCHES = [
  { p: new T.Vector3(-5.2, 3.64, -1.45), owner: null },
  { p: new T.Vector3(-2.0, 3.64, -1.45), owner: null },
  { p: new T.Vector3(5.1, 2.57, -0.45), owner: null, sig: true },
  { p: new T.Vector3(4.05, 1.6, -2.68), owner: null, bench: true },
  { p: new T.Vector3(-3.0, 4.63, 3.8), owner: null },
  { p: new T.Vector3(1.8, 4.63, 3.8), owner: null },
];
const _v = new T.Vector3(), _v2 = new T.Vector3();
function birdPathPoint(b, ph, out) {
  return out.set(b.center.x + Math.cos(ph) * b.rad.x, b.center.y + Math.sin(ph * 2) * b.rad.y, b.center.z + Math.sin(ph) * b.rad.z);
}
function bezier(a, c, b, k, out) {
  const u = 1 - k;
  return out.set(u * u * a.x + 2 * u * k * c.x + k * k * b.x, u * u * a.y + 2 * u * k * c.y + k * k * b.y, u * u * a.z + 2 * u * k * c.z + k * k * b.z);
}
function startBirdLeg(b, to, mode, dur) {
  b.from.copy(b.pivot.position); b.to.copy(to);
  b.ctrl.copy(b.from).add(b.to).multiplyScalar(0.5); b.ctrl.y = Math.max(b.from.y, b.to.y) + 1.2;
  b.k = 0; b.dur = dur; b.mode = mode;
}
function updateBird(b, dt, t) {
  const pv = b.pivot;
  const prev = _v2.copy(pv.position);
  let flying = true;
  if (b.mode === 'fly') {
    b.phase += dt * b.speed / b.rad.x * (b.burst > 0 ? 1.8 : 1);
    birdPathPoint(b, b.phase, pv.position);
    b.flyT -= dt;
    if (b.flyT < 0) {
      const free = PERCHES.filter((p) => !p.owner && !(p.p.z > 3 && Math.abs(train.x) < 12 && false));
      if (free.length) {
        const pr = pick(free); pr.owner = b; b.perch = pr;
        startBirdLeg(b, _v.copy(pr.p).add(new T.Vector3(0, b.r * 0.75, 0)), 'toPerch', 2.2);
      } else b.flyT = rand(4, 8);
    }
  } else if (b.mode === 'toPerch' || b.mode === 'toFly') {
    b.k = Math.min(1, b.k + dt / b.dur);
    bezier(b.from, b.ctrl, b.to, smooth(b.k) * 0.3 + b.k * 0.7, pv.position);
    if (b.k >= 1) {
      if (b.mode === 'toPerch') { b.mode = 'perch'; b.perchT = rand(6, 11); b.yawT = rand(-2.4, -0.7); }
      else { b.mode = 'fly'; b.flyT = rand(10, 18); }
    }
  } else if (b.mode === 'perch') {
    flying = false;
    b.perchT -= dt; b.chirpCd -= dt;
    if (b.chirpCd < 0) { b.chirpCd = rand(5, 10); if (Math.random() < 0.5) Snd.chirp(); b.peck = 0.4; }
    if (b.perchT < 0 || b.scare) {
      b.scare = false;
      if (b.perch) { b.perch.owner = null; b.perch = null; }
      b.phase = Math.atan2((pv.position.z - b.center.z) / b.rad.z, (pv.position.x - b.center.x) / b.rad.x) + 0.6;
      startBirdLeg(b, birdPathPoint(b, b.phase + 0.9, _v), 'toFly', 2.0);
      b.phase += 0.9;
    }
  }
  b.burst = Math.max(0, (b.burst || 0) - dt);
  // 向き・羽
  const dx = pv.position.x - prev.x, dy = pv.position.y - prev.y, dz = pv.position.z - prev.z;
  if (flying && (Math.abs(dx) + Math.abs(dz)) > 1e-5) b.yawT = Math.atan2(-dz, dx);
  b.yaw = dampAngle(b.yaw || 0, b.yawT || 0, 6, dt);
  const pitch = flying ? clamp(Math.atan2(dy, Math.hypot(dx, dz) + 1e-6), -0.5, 0.5) : 0;
  b.loop = Math.max(0, (b.loop || 0) - dt * 1.4);
  b.peck = Math.max(0, (b.peck || 0) - dt);
  pv.rotation.order = 'YZX';
  pv.rotation.set(0, b.yaw, pitch + (b.loop > 0 ? (1 - b.loop) * Math.PI * 2 : 0) - (b.peck > 0 ? Math.sin(b.peck * 15) * 0.25 : 0));
  b.flap += dt * (flying ? 20 : 0);
  const fa = flying ? Math.sin(b.flap) * 0.9 : 0.05;
  b.wings[0].rotation.x = -fa; b.wings[1].rotation.x = fa;
  if (!flying) { b.wings[0].rotation.x = 0.15; b.wings[1].rotation.x = -0.15; }
}
function tapBird(b) {
  Snd.chirp();
  Snd.birdFlap();
  if (b.mode === 'perch') b.scare = true;
  else { b.loop = 1; b.burst = 1.2; }
}

// ---------------------------------------------------------------- 雲（ゆっくり流れる。タップでふわっ、ちぎれた小さな雲が消えていく）
const puffs = [];
function updateClouds(dt, t) {
  W.clouds.forEach((c) => {
    if (!c.held) {
      c.base.x -= c.speed * dt;
      if (c.base.x < -24) c.base.x = 24;
      c.node.position.x = damp(c.node.position.x, c.base.x, 3, dt);
      c.node.position.y = damp(c.node.position.y, c.base.y + Math.sin(t * 0.35 + c.phase) * 0.15, 3, dt);
    }
    c.squish = Math.max(0, c.squish - dt * 0.8);
    const w = Math.sin(t * 9) * c.squish * 0.12;
    const br = Math.sin(t * 0.5 + c.phase) * 0.02;
    c.node.scale.set(c.scale * (1 + br + w), c.scale * (1 - br - w * 1.2), c.scale * (1 + br));
  });
  for (let i = puffs.length - 1; i >= 0; i--) {
    const p = puffs[i];
    p.age += dt;
    const k = p.age / p.life;
    p.mesh.position.addScaledVector(p.vel, dt);
    p.vel.multiplyScalar(1 - dt * 0.5);
    p.mesh.scale.setScalar(p.s0 * (1 + k * 1.6));
    p.mesh.material.opacity = 0.95 * (1 - smooth(k));
    if (k >= 1) { scene.remove(p.mesh); p.mesh.material.dispose(); puffs.splice(i, 1); }
  }
}
function tapCloud(c) {
  c.squish = 1; Snd.fuwa();
  if (puffs.length > 12) return;
  for (let i = 0; i < 3; i++) {
    const m = new T.Mesh(GEO.sph, M.cloud.clone()); m.material.transparent = true; m.material.depthWrite = false;
    m.position.copy(c.node.position).add(new T.Vector3(rand(-1.2, 1.2) * c.scale, rand(-0.3, 0.4), rand(-0.3, 0.3)));
    const s0 = rand(0.25, 0.4) * c.scale;
    m.scale.setScalar(s0); scene.add(m);
    puffs.push({ mesh: m, vel: new T.Vector3(rand(-0.6, 0.6), rand(0.15, 0.5), rand(-0.2, 0.2)), age: 0, life: rand(4, 6), s0 });
  }
}

// ---------------------------------------------------------------- 木の葉・花びら（落ちて、積もって、しばらく残り、電車の風で舞う）
const bits = [];
const MAX_BITS = 48;
function dropBit(pos, color, petal) {
  if (bits.length >= MAX_BITS) { const old = bits.find((b) => b.state === 'rest'); if (old) old.life = Math.min(old.life, old.age + 0.5); else return; }
  const mat = new T.MeshStandardMaterial({ map: petal ? TEX.petal : TEX.leaf, color, alphaTest: 0.4, transparent: true, side: T.DoubleSide, roughness: 0.85 });
  const m = new T.Mesh(GEO.plane, mat);
  m.scale.set(petal ? 0.14 : 0.3, petal ? 0.11 : 0.18, 1);
  m.position.copy(pos);
  m.castShadow = true;
  scene.add(m);
  bits.push({ m, state: 'fall', vel: new T.Vector3(rand(-0.3, 0.3), petal ? -0.35 : -0.5, rand(-0.2, 0.25)), ph: rand(0, 6), spin: new T.Vector3(rand(-3, 3), rand(-3, 3), rand(-3, 3)), age: 0, life: rand(45, 65), off: rand(0.003, 0.012) });
}
function updateBits(dt, t) {
  for (let i = bits.length - 1; i >= 0; i--) {
    const b = bits[i], m = b.m;
    if (b.state === 'fall') {
      b.vel.y = Math.max(b.vel.y - dt * 0.6, -0.65);
      m.position.x += (b.vel.x + Math.sin(t * 2.2 + b.ph) * 0.45) * dt;
      m.position.y += b.vel.y * dt;
      m.position.z += (b.vel.z + Math.cos(t * 1.7 + b.ph) * 0.2) * dt;
      b.vel.x *= 1 - dt * 0.8;
      m.rotation.x += b.spin.x * dt; m.rotation.y += b.spin.y * dt; m.rotation.z += b.spin.z * dt;
      const gy = groundY(m.position.x, m.position.z) + b.off;
      if (m.position.y <= gy) {
        m.position.y = gy; b.state = 'rest'; b.age = 0;
        m.rotation.set(-Math.PI / 2, 0, rand(0, Math.PI * 2));
      }
    } else {
      b.age += dt;
      // 電車が通ると、ホームの端の葉が風で舞いあがる
      if (train.v > 2 && m.position.z > -1.2 && Math.abs(m.position.x - train.x) < 5) {
        b.state = 'fall'; b.vel.set(-train.v * 0.25, rand(0.6, 1.1), rand(-0.6, -0.2));
      }
      const fade = clamp((b.life - b.age) / 6, 0, 1);
      m.material.opacity = fade;
      if (b.age > b.life) { scene.remove(m); m.material.dispose(); bits.splice(i, 1); }
    }
  }
}
const LEAF_COLS = [0x7cb342, 0x8bc34a, 0x9ccc65, 0xc0ca33, 0x6fa83a];
function updateTrees(dt, t) {
  W.trees.forEach((tr) => {
    tr.shake = Math.max(0, tr.shake - dt * 0.9);
    tr.node.rotation.z = tr.baseRot.z + Math.sin(t * 0.8 + tr.phase) * 0.012 + Math.sin(t * 24) * tr.shake * 0.05;
    tr.node.rotation.x = tr.baseRot.x + Math.sin(t * 0.6 + tr.phase * 1.3) * 0.008 + Math.cos(t * 21) * tr.shake * 0.03;
  });
  W.flowers.forEach((f) => {
    f.bob = Math.max(0, f.bob - dt * 0.8);
    f.node.rotation.z = Math.sin(t * 1.4 + f.phase) * 0.05 + Math.sin(t * 14) * f.bob * 0.25;
    f.node.rotation.x = Math.cos(t * 1.1 + f.phase) * 0.04;
  });
  W.leafT = (W.leafT === undefined ? 6 : W.leafT) - dt;
  if (W.leafT < 0) {           // 放っておいても、ときどき葉が一枚落ちる
    W.leafT = rand(7, 13);
    const tr = pick(W.trees);
    dropBit(crownPoint(tr), pick(LEAF_COLS), false);
  }
}
function crownPoint(tr) {
  const p = tr.node.position;
  return new T.Vector3(p.x + rand(-0.8, 0.8), tr.crownY + rand(-0.4, 0.3), p.z + rand(-0.5, 0.7));
}
function tapTree(tr) {
  tr.shake = 1; Snd.rustle();
  const n = 3 + ((Math.random() * 2) | 0);
  for (let i = 0; i < n; i++) dropBit(crownPoint(tr), pick(LEAF_COLS), false);
}
function tapFlower(f) {
  f.bob = 1; Snd.pon();
  const p = f.node.position;
  for (let i = 0; i < 2; i++) dropBit(new T.Vector3(p.x + rand(-0.1, 0.1), 0.62, p.z + rand(-0.1, 0.1)), f.color, true);
}

// ---------------------------------------------------------------- 何もない所をタップしたときの小さな波紋（すぐ消える）
const ripples = [];
const RING = new T.RingGeometry(0.16, 0.22, 40);
function addRipple(p) {
  const m = new T.Mesh(RING, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.copy(p); m.position.y += 0.01; scene.add(m);
  ripples.push({ m, age: 0 });
  Snd.tone(660, Snd.now(), 0.25, 0.025, 'sine', 880);
}
function updateRipples(dt) {
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i]; r.age += dt;
    const k = r.age / 1.1;
    r.m.scale.setScalar(1 + k * 3);
    r.m.material.opacity = 0.7 * (1 - k);
    if (k >= 1) { scene.remove(r.m); r.m.material.dispose(); ripples.splice(i, 1); }
  }
}

// ================================================================ 入力（タップとドラッグだけ。正確でなくてよい）
const raycaster = new T.Raycaster();
const ndc = new T.Vector2();
let pickables = [];
function setNdc(cx, cy) { ndc.set((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1); raycaster.setFromCamera(ndc, camera); }
function iaOf(o) { while (o) { if (o.userData && o.userData.ia) return o.userData.ia; o = o.parent; } return null; }
function iaUsable(ia) {
  if (!ia) return false;
  if (ia.kind === 'animal') return ia.ref.root.visible && ia.ref.state !== 'ride';
  return true;
}
function iaPoints(ia) {
  const pts = [];
  if (ia.kind === 'train') { W.cars.forEach((c) => pts.push(c.getWorldPosition(new T.Vector3()).add(new T.Vector3(0, 1.0, -0.6)))); }
  else if (ia.kind === 'animal') pts.push(ia.ref.pos.clone().add(new T.Vector3(0, 0.35, 0)));
  else if (ia.kind === 'cat') pts.push(cat.node.position.clone().add(new T.Vector3(0, 0.35, 0)));
  else if (ia.kind === 'bird') pts.push(ia.ref.pivot.position.clone());
  else if (ia.kind === 'cloud') pts.push(ia.ref.node.position.clone());
  else if (ia.kind === 'tree') pts.push(ia.ref.node.position.clone().add(new T.Vector3(0, 2.0, 0)));
  else if (ia.kind === 'flower') pts.push(ia.ref.node.position.clone().add(new T.Vector3(0, 0.5, 0)));
  else if (ia.kind === 'signal') pts.push(W.signal.pos.clone());
  return pts;
}
const IA_LIST = [];
function pickAt(cx, cy) {
  setNdc(cx, cy);
  pickables = scene.children.filter((o) => !o.userData.noPick);   // 動物は途中で増えるので毎回集める
  const hits = raycaster.intersectObjects(pickables, true);
  let groundHit = null;
  for (const h of hits) {
    if (!h.object.visible) continue;
    const ia = iaOf(h.object);                  // 子メッシュから親へたどる
    if (ia && iaUsable(ia)) return { ia, point: h.point };
    if (!groundHit && h.object.userData.ground) groundHit = h.point;
  }
  // 近くのものを探す（指が少しずれていても反応する）
  const R = Math.max(70, Math.min(window.innerWidth, window.innerHeight) * 0.11);
  let best = null, bd = R;
  const sp = new T.Vector3();
  IA_LIST.concat(animals.map((a) => a.root.userData.ia)).forEach((ia) => {
    if (!iaUsable(ia)) return;
    iaPoints(ia).forEach((p) => {
      sp.copy(p).project(camera);
      if (sp.z > 1) return;
      const x = (sp.x * 0.5 + 0.5) * window.innerWidth, y = (-sp.y * 0.5 + 0.5) * window.innerHeight;
      const d = Math.hypot(x - cx, y - cy);
      if (d < bd) { bd = d; best = ia; }
    });
  });
  if (best) return { ia: best, point: null };
  return { ia: null, point: groundHit };
}
function tapIA(ia) {
  if (ia.kind === 'train') tapTrain();
  else if (ia.kind === 'cat') tapCat();
  else if (ia.kind === 'bird') tapBird(ia.ref);
  else if (ia.kind === 'cloud') tapCloud(ia.ref);
  else if (ia.kind === 'tree') tapTree(ia.ref);
  else if (ia.kind === 'flower') tapFlower(ia.ref);
  else if (ia.kind === 'signal') { if (!startCycle()) { W.signal.flash = 0.6; Snd.ding(); } }
  else if (ia.kind === 'animal') { const a = ia.ref; a.jumpT = 0.55; a.spin = Math.PI * 2; Snd.happy(a.K.pitch); }
}
const DRAGGABLE_STATES = ['wait', 'free', 'enter', 'leave', 'bench'];
const pointers = new Map();
const planeH = new T.Plane(new T.Vector3(0, 1, 0), -(PLAT_Y + 0.45));
function onDown(e) {
  Snd.init();
  e.preventDefault();
  if (!W.ready) return;
  const r = pickAt(e.clientX, e.clientY);
  const pt = { id: e.pointerId, x0: e.clientX, y0: e.clientY, ia: r.ia, drag: null, tapped: false };
  pointers.set(e.pointerId, pt);
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  if (!r.ia) { if (r.point) addRipple(r.point); return; }
  const k = r.ia.kind;
  const draggable = (k === 'animal' && DRAGGABLE_STATES.includes(r.ia.ref.state) && !r.ia.ref.held) || (k === 'cloud' && !r.ia.ref.held);
  if (!draggable) { tapIA(r.ia); pt.tapped = true; }
}
function onMove(e) {
  const pt = pointers.get(e.pointerId);
  if (!pt || pt.tapped) return;
  e.preventDefault();
  if (!pt.drag) {
    if (Math.hypot(e.clientX - pt.x0, e.clientY - pt.y0) < 12) return;
    const ia = pt.ia;
    if (ia.kind === 'animal') {
      const a = ia.ref;
      if (!DRAGGABLE_STATES.includes(a.state)) { pt.tapped = true; return; }
      releaseSpot(a); releaseSeat(a);
      a.setPlan([]); a.state = 'held'; a.held = true; Snd.squeak(a.K.pitch);
      pt.drag = { kind: 'animal', a };
    } else if (ia.kind === 'cloud') {
      ia.ref.held = true; pt.drag = { kind: 'cloud', c: ia.ref, plane: new T.Plane(new T.Vector3(0, 0, -1), ia.ref.node.position.z) };
    }
  }
  setNdc(e.clientX, e.clientY);
  const d = pt.drag; if (!d) return;
  if (d.kind === 'animal') {
    const hit = raycaster.ray.intersectPlane(planeH, _v);
    if (hit) { d.tx = clamp(hit.x, -6.2, 5.0); d.tz = clamp(hit.z, -3.4, 1.2); }   // 画面の外へは置けない
  } else {
    const hit = raycaster.ray.intersectPlane(d.plane, _v);
    if (hit) { d.tx = clamp(hit.x, -20, 20); d.ty = clamp(hit.y, 3.6, 7.5); }
  }
}
function onUp(e) {
  Snd.init();
  const pt = pointers.get(e.pointerId);
  pointers.delete(e.pointerId);
  if (!pt) return;
  if (!pt.tapped && !pt.drag && pt.ia) { tapIA(pt.ia); return; }
  const d = pt.drag; if (!d) return;
  if (d.kind === 'cloud') { d.c.held = false; d.c.base.copy(d.c.node.position); d.c.base.y = clamp(d.c.base.y, 4, 7); d.c.squish = 0.6; return; }
  dropAnimal(d.a);
}
function dropAnimal(a) {
  a.held = false;
  const x = a.pos.x, z = a.pos.z;
  const atStation = ['stopped', 'opening', 'exchange'].includes(train.state);
  // 電車の上で離した → 近いドアの前へ。止まっている電車ならドアがあく
  if (z > EDGE_Z - 0.25) {
    const d = W.doors.slice().sort((p, q) => Math.abs(p.x - x) - Math.abs(q.x - x))[0];
    const tx = atStation ? d.x + rand(-0.25, 0.25) : x;
    a.state = 'fall';
    a.setPlan([{ type: 'hop', x: clamp(tx, -8, 8), y: PLAT_Y, z: atStation ? -0.1 : WAIT_Z, h: 0.12, dur: 0.4 },
      { type: 'do', fn: () => { Snd.land(); goWait(a, null); if (atStation) startCycle(); } }]);
    return;
  }
  // ベンチの上で離した → すわる
  const seat = W.benchSeats.find((s) => !s.owner && Math.abs(s.x - x) < 0.9);
  if (seat && z < W.benchZ + 0.5 && z > W.benchZ - 0.6) {
    seat.owner = a; a.seat = seat; a.state = 'fall';
    a.setPlan([{ type: 'hop', x: seat.x, y: SEAT_Y, z: W.benchZ, h: 0.1, dur: 0.4 }, { type: 'face', yaw: Math.PI, dur: 0.2 },
      { type: 'do', fn: () => { Snd.land(); a.state = 'bench'; a.sitT = rand(12, 20); } }]);
    return;
  }
  let tz = clamp(z, -3.3, 0.3);
  if (Math.abs(x - W.benchX) < 1.3 && tz < -2.45) tz = -2.3;      // ベンチにめりこまない
  a.state = 'fall';
  a.setPlan([{ type: 'hop', x, y: PLAT_Y, z: tz, h: 0.08, dur: 0.35 }, { type: 'do', fn: () => { Snd.land(); goWait(a, null); } }]);
}
function updateDrags(dt) {
  pointers.forEach((pt) => {
    const d = pt.drag; if (!d || d.tx === undefined) return;
    if (d.kind === 'animal') {
      const a = d.a;
      a.pos.x = damp(a.pos.x, d.tx, 14, dt); a.pos.z = damp(a.pos.z, d.tz, 14, dt);
      a.baseY = damp(a.baseY, PLAT_Y + 0.45, 10, dt);
      a.yawT = Math.PI;
    } else {
      const c = d.c.node.position;
      c.x = damp(c.x, d.tx, 10, dt); c.y = damp(c.y, d.ty, 10, dt);
    }
  });
}
canvas.addEventListener('pointerdown', onDown, { passive: false });
canvas.addEventListener('pointermove', onMove, { passive: false });
canvas.addEventListener('pointerup', onUp);
canvas.addEventListener('pointercancel', onUp);
window.addEventListener('touchend', () => Snd.init(), { passive: true });
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => {
  if (!Snd.ctx) return;
  if (document.hidden) Snd.ctx.suspend(); else Snd.ctx.resume();
});

// ================================================================ 起動とメインループ
let TIME_SCALE = 1;
let elapsed = 0;
function update(dt) {
  elapsed += dt; t_now = elapsed;
  updateTrain(dt, elapsed);
  updatePassengers(dt, elapsed);
  updateDrags(dt);
  updateCat(dt, elapsed);
  W.birds.forEach((b) => updateBird(b, dt, elapsed));
  updateClouds(dt, elapsed);
  updateTrees(dt, elapsed);
  updateBits(dt, elapsed);
  updateRipples(dt);
  camera.position.set(CAM_POS.x + Math.sin(elapsed * 0.13) * 0.06, CAM_POS.y + Math.sin(elapsed * 0.17) * 0.04, CAM_POS.z);
  camera.lookAt(CAM_TGT);
}
let last = performance.now(), perfAcc = 0, perfN = 0, perfT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = Math.min(0.1, (now - last) / 1000);
  last = now;
  const dt = Math.min(0.05, raw);
  for (let i = 0; i < TIME_SCALE; i++) update(dt);
  renderer.render(scene, camera);
  // 重いときは解像度を少し下げてなめらかさを保つ
  perfAcc += raw; perfN++; perfT += raw;
  if (perfT > 3) {
    const avg = perfAcc / perfN;
    if (avg > 0.026 && pixelRatio > 1) { pixelRatio = Math.max(1, pixelRatio - 0.25); renderer.setPixelRatio(pixelRatio); resize(); }
    perfAcc = 0; perfN = 0; perfT = 0;
    W.fps = 1 / avg;
  }
}

async function init() {
  buildBackdrop();
  const res = await loadGLB();
  scene.add(res.root);
  const N = collectNodes(res.root);
  setupWorld(N);
  mergeByMaterial(STATIC);
  W.fromGLB = res.fromGLB; W.loadNote = res.why || '';
  // 地面系は「何もない所」扱い
  [N.Ground, N.Platform, N.Track].forEach((n) => forMeshes(n, (m) => (m.userData.ground = true)));
  scene.traverse((o) => { if (o.isMesh && o.material === M.grass) o.userData.ground = true; if (o.isMesh && (o.material === M.concrete || o.material === M.edge)) o.userData.ground = true; });
  // タップできるもの（ルートに印をつけ、子メッシュから親へたどる）
  const reg = (obj, ia) => { obj.userData.ia = ia; IA_LIST.push(ia); };
  reg(W.rig, { kind: 'train' });
  const catIA = { kind: 'cat' };
  reg(cat.node, catIA); N.Bench.userData.ia = catIA;
  W.birds.forEach((b) => reg(b.pivot, { kind: 'bird', ref: b }));
  W.clouds.forEach((c) => reg(c.node, { kind: 'cloud', ref: c }));
  W.trees.forEach((tr) => reg(tr.node, { kind: 'tree', ref: tr }));
  W.flowers.forEach((f) => reg(f.node, { kind: 'flower', ref: f }));
  const sigIA = { kind: 'signal' };
  reg(N.Signal, sigIA); W.signal.halo.userData.ia = sigIA;
  pickables = scene.children.filter((o) => !o.userData.noPick);
  // 影
  scene.traverse((o) => { if (o.isMesh && o.userData.ground) { o.receiveShadow = true; } });
  // はじめの乗客：電車に2ひき、ホームに2ひき
  const kinds = KIND_NAMES.slice().sort(() => Math.random() - 0.5);
  addRider(kinds[0], 1); addRider(kinds[1], 3);
  addWaiting(kinds[2], 2); addWaiting(kinds[3], 5);
  W.ready = true;
  renderer.compile(scene, camera);
  requestAnimationFrame(frame);
  setTimeout(() => { const l = document.getElementById('load'); if (l) { l.classList.add('hide'); setTimeout(() => l.remove(), 900); } }, 120);
}
window.__d08 = {
  get state() { return train.state; }, train, animals, W, startCycle, cat,
  set speed(v) { TIME_SCALE = Math.max(1, v | 0); }, get speed() { return TIME_SCALE; },
  get elapsed() { return elapsed; },
  pickAt, tapIA,
  screenOf(kind, i) {
    const ia = (kind === 'animal' ? animals.filter((a) => a.root.visible).map((a) => a.root.userData.ia) : IA_LIST.filter((x) => x.kind === kind))[i || 0];
    if (!ia) return null; const p = iaPoints(ia)[0].project(camera);
    return [Math.round((p.x * 0.5 + 0.5) * innerWidth), Math.round((-p.y * 0.5 + 0.5) * innerHeight)];
  },
  // 検証用：描画せずにシミュレーションを進める
  advance(sec) { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) update(1 / 60); renderer.render(scene, camera); return elapsed; },
  info() { return { fromGLB: W.fromGLB, note: W.loadNote, state: train.state, x: train.x, fps: W.fps, animals: animals.map((a) => a.kind + ':' + a.state), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, pr: pixelRatio }; },
};
init().catch((e) => { console.error(e); window.__d08err = String(e && e.stack || e); });
})();
