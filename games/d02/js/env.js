import * as THREE from 'three';
import { BOX, SUN_DIR } from './config.js';
import { withDapple } from './shaders.js';

// ---------- 空 ----------
const SKY_V = /* glsl */`
varying vec3 vDir;
void main(){
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;
const SKY_F = /* glsl */`
varying vec3 vDir;
uniform vec3 uSun;
float h21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),u.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*n2(p); p*=2.03; a*=0.5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float y = d.y;
  vec3 zen = vec3(0.16, 0.36, 0.78);
  vec3 hor = vec3(0.66, 0.80, 0.93);
  vec3 c = mix(hor, zen, pow(clamp(y, 0.0, 1.0), 0.6));
  c = mix(c, vec3(0.74, 0.80, 0.80), smoothstep(0.02, -0.15, y));
  float sd = max(dot(d, normalize(uSun)), 0.0);
  c += vec3(1.0, 0.92, 0.75) * (pow(sd, 900.0) * 6.0 + pow(sd, 40.0) * 0.25 + pow(sd, 6.0) * 0.08);
  if (y > 0.0) {
    vec2 uv = d.xz / (y + 0.15) * 1.6;
    float cl = fbm(uv + vec2(3.0, 1.0));
    cl = smoothstep(0.52, 0.78, cl) * smoothstep(0.0, 0.25, y);
    c = mix(c, vec3(0.97, 0.97, 0.98), cl * 0.85);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    vertexShader: SKY_V, fragmentShader: SKY_F,
    uniforms: { uSun: { value: new THREE.Vector3(...SUN_DIR).normalize() } },
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(30, 48, 24), mat);
  m.renderOrder = -10;
  m.frustumCulled = false;
  return m;
}

// ---------- 木のテクスチャ（キャンバスで描く） ----------
function woodCanvas() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#c49a6c';
  g.fillRect(0, 0, c.width, c.height);
  // 木目
  for (let i = 0; i < 140; i++) {
    const y = Math.random() * c.height;
    const a = 0.05 + Math.random() * 0.12;
    g.strokeStyle = Math.random() < 0.5 ? `rgba(120,80,45,${a})` : `rgba(235,205,160,${a})`;
    g.lineWidth = 0.6 + Math.random() * 2.2;
    g.beginPath();
    const ph = Math.random() * 6, amp = 1 + Math.random() * 5, fr = 0.002 + Math.random() * 0.01;
    for (let x = 0; x <= c.width; x += 8) {
      const yy = y + Math.sin(x * fr + ph) * amp + Math.sin(x * fr * 3.1 + ph) * amp * 0.3;
      if (x === 0) g.moveTo(x, yy); else g.lineTo(x, yy);
    }
    g.stroke();
  }
  // ふし
  for (let i = 0; i < 4; i++) {
    const x = Math.random() * c.width, y = Math.random() * c.height;
    const rg = g.createRadialGradient(x, y, 1, x, y, 12 + Math.random() * 10);
    rg.addColorStop(0, 'rgba(90,55,30,0.55)');
    rg.addColorStop(1, 'rgba(90,55,30,0)');
    g.fillStyle = rg;
    g.beginPath(); g.ellipse(x, y, 26, 12, 0, 0, Math.PI * 2); g.fill();
  }
  // 日焼け・汚れ
  for (let i = 0; i < 400; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,250,240' : '90,70,50'},${Math.random() * 0.05})`;
    g.fillRect(Math.random() * c.width, Math.random() * c.height, 2 + Math.random() * 30, 1 + Math.random() * 3);
  }
  return c;
}

function grassCanvas() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#6f9a3e';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * 512, y = Math.random() * 512;
    const l = 4 + Math.random() * 10;
    const hue = 70 + Math.random() * 40, li = 28 + Math.random() * 30;
    g.strokeStyle = `hsla(${hue},55%,${li}%,0.8)`;
    g.lineWidth = 1 + Math.random();
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 4, y - l); g.stroke();
  }
  return c;
}

// 角の丸い角材
function beam(len, width, height, radius) {
  const shape = new THREE.Shape();
  const w = width / 2, h = height / 2, r = radius;
  shape.moveTo(-w + r, -h);
  shape.lineTo(w - r, -h); shape.quadraticCurveTo(w, -h, w, -h + r);
  shape.lineTo(w, h - r); shape.quadraticCurveTo(w, h, w - r, h);
  shape.lineTo(-w + r, h); shape.quadraticCurveTo(-w, h, -w, h - r);
  shape.lineTo(-w, -h + r); shape.quadraticCurveTo(-w, -h, -w + r, -h);
  const g = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 3, curveSegments: 4 });
  g.translate(0, 0, -len / 2);
  // UV を実寸にそろえる（木目は長さ方向）
  const p = g.attributes.position, n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (az > ax && az > ay) { uv[i * 2] = x * 2.2; uv[i * 2 + 1] = y * 2.2; }
    else { uv[i * 2] = z * 1.1; uv[i * 2 + 1] = (ax > ay ? y : x) * 2.2 + 0.3; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export function makeFrame(scene, renderer) {
  const tex = new THREE.CanvasTexture(woodCanvas());
  tex.wrapS = THREE.MirroredRepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const mat = withDapple(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78, bumpMap: tex, bumpScale: 1.2 }), 'wood');
  const B = BOX.beam, top = BOX.top, bot = -0.24, hgt = top - bot;
  const group = new THREE.Group();
  const add = (g, x, y, z, rotY) => {
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z); m.rotation.y = rotY;
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
  };
  const lenX = BOX.x1 - BOX.x0 + 2 * B;
  add(beam(lenX, B, hgt, 0.012), 0, (top + bot) / 2, BOX.z1 + B / 2, Math.PI / 2);
  add(beam(lenX, B, hgt, 0.012), 0, (top + bot) / 2, BOX.z0 - B / 2, Math.PI / 2);
  const lenZ = BOX.z1 - BOX.z0;
  add(beam(lenZ, B, hgt, 0.012), BOX.x0 - B / 2, (top + bot) / 2, (BOX.z0 + BOX.z1) / 2, 0);
  add(beam(lenZ, B, hgt, 0.012), BOX.x1 + B / 2, (top + bot) / 2, (BOX.z0 + BOX.z1) / 2, 0);
  scene.add(group);

  // 芝生
  const gt = new THREE.CanvasTexture(grassCanvas());
  gt.wrapS = gt.wrapT = THREE.RepeatWrapping;
  gt.repeat.set(60, 60);
  gt.colorSpace = THREE.SRGBColorSpace;
  gt.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), withDapple(new THREE.MeshStandardMaterial({ map: gt, roughness: 0.95 }), 'grass'));
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.03;
  grass.receiveShadow = true;
  scene.add(grass);
  return group;
}

// ---------- 遠くの木 ----------
function blobGeometry(r, seed, detail = 3) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
    const n = Math.sin(v.x * 9 + seed) * Math.sin(v.y * 11 + seed * 2) * Math.sin(v.z * 7 + seed * 3);
    v.multiplyScalar(1 + 0.12 * n);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function makeTree(kind, x, z, scale) {
  const grp = new THREE.Group();
  const bark = withDapple(new THREE.MeshStandardMaterial({ color: kind === 'sakura' ? 0x4a3328 : 0x5a4330, roughness: 0.9 }), 'bark');
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09 * scale, 0.16 * scale, 2.4 * scale, 10), bark);
  trunk.position.y = 1.2 * scale;
  trunk.castShadow = true;
  grp.add(trunk);
  const colA = kind === 'sakura' ? new THREE.Color(0xf6cdd8) : new THREE.Color(0x6e9c45);
  const colB = kind === 'sakura' ? new THREE.Color(0xfbe7ee) : new THREE.Color(0x8fb85a);
  for (let i = 0; i < 9; i++) {
    const r = (0.7 + Math.random() * 0.5) * scale;
    const c = colA.clone().lerp(colB, Math.random());
    const m = new THREE.Mesh(blobGeometry(r, i * 1.7 + x), withDapple(new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }), 'leaf'));
    const a = (i / 9) * Math.PI * 2;
    m.position.set(Math.cos(a) * 0.9 * scale, (2.5 + Math.random() * 0.9) * scale, Math.sin(a) * 0.7 * scale);
    m.castShadow = false;
    grp.add(m);
  }
  grp.position.set(x, 0, z);
  return grp;
}

export function makeTrees(scene) {
  scene.add(makeTree('sakura', -1.9, -2.4, 1.0));
  scene.add(makeTree('green', 1.4, -3.4, 1.15));
  scene.add(makeTree('green', -0.2, -4.6, 1.3));
  scene.add(makeTree('sakura', 3.2, -2.2, 0.9));
  scene.add(makeTree('green', -3.6, -1.2, 1.2));
}

// ---------- 光 ----------
export function makeLights(scene) {
  const hemi = new THREE.HemisphereLight(0xdcecff, 0xd8c09a, 1.35);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dc, 3.2);
  const d = new THREE.Vector3(...SUN_DIR).normalize();
  sun.position.copy(d).multiplyScalar(3);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.00012;
  sun.shadow.normalBias = 0.0004;
  sun.shadow.radius = 3;
  const cam = sun.shadow.camera;
  cam.left = -1.1; cam.right = 1.1; cam.top = 1.1; cam.bottom = -1.1; cam.near = 0.5; cam.far = 6;
  scene.add(sun); scene.add(sun.target);
  return { hemi, sun };
}

// 金属・プラスチックの映り込み用の環境マップ
export function makeEnvMap(renderer) {
  const s = new THREE.Scene();
  const sky = makeSky();
  sky.material.depthTest = false;
  s.add(sky);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(20, 32), new THREE.MeshBasicMaterial({ color: 0xcdb48a }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.5;
  s.add(ground);
  const green = new THREE.Mesh(new THREE.CylinderGeometry(15, 15, 3, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0x7da455, side: THREE.BackSide }));
  green.position.y = 0.6;
  s.add(green);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.02);
  pm.dispose();
  return rt.texture;
}
