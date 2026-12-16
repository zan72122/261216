// render.js — WebGL2 で砂浜・海・飾り・粒を描く
import { NX, NZ, C, X0, N, BEND_D, CRAB_A, CRAB_B, BLOB, K_SAND, K_WATER, K_SLIDE, K_WIND, K_SPARK, K_SPRAY } from './sim.js';

const DEG = Math.PI / 180;
export const SKY_FRAC = 0.085;

const COMMON = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform mat4 uVP;
uniform float uBendD, uBendK, uTime, uSea;
const vec3 SUN = vec3(-0.6025, 0.7531, 0.2645);
const vec3 SKYC = vec3(0.66, 0.80, 0.95);
const vec3 HAZE = vec3(0.86, 0.93, 0.98);
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash12(i), hash12(i+vec2(1.0,0.0)), u.x), mix(hash12(i+vec2(0.0,1.0)), hash12(i+vec2(1.0,1.0)), u.x), u.y); }
float fbm3(vec2 p){ float s = 0.0, a = 0.5; for (int k = 0; k < 3; k++){ s += a*vnoise(p); p = p*2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
float baseAt(float d){ float s = d - 7.0; float b = s >= 1.0 ? s : (s > -1.0 ? (s+1.0)*(s+1.0)*0.25 : 0.0); return -0.07*b - 0.008*d; }
vec3 bendP(vec3 p){ float e = max(0.0, -p.z - uBendD); p.y += uBendK*e*e; return p; }
float waveH(vec2 xd, float t){
  float h = 0.5*sin(xd.y*2.0 + t*1.7 + 0.6*sin(xd.x*0.35 + t*0.2));
  h += 0.35*sin(xd.y*3.3 - xd.x*1.1 + t*2.3);
  h += 0.25*sin(xd.x*2.7 + xd.y*1.9 - t*1.9);
  h += 0.5*vnoise(xd*vec2(2.5, 4.0) + vec2(t*0.3, t*1.2));
  return h;
}
vec3 waterN(vec2 xd, float t, float s){
  float e = 0.04;
  float h0 = waveH(xd, t);
  float hx = waveH(xd + vec2(e, 0.0), t);
  float hd = waveH(xd + vec2(0.0, e), t);
  return normalize(vec3(-(hx - h0)/e*s, 1.0, (hd - h0)/e*s));
}
float glitter(vec2 xd, float sc){
  vec2 q = xd*vec2(sc, sc*1.6);
  vec2 c = floor(q); vec2 f = fract(q) - 0.5;
  float h = hash12(c);
  float on = step(0.93, h)*smoothstep(0.85, 1.0, sin(uTime*3.5 + h*90.0));
  return on*smoothstep(0.22, 0.0, length(f));
}
vec3 waterCol(float depth, vec3 n, vec3 V){
  vec3 shallow = vec3(0.50, 0.89, 0.87);
  vec3 deep = vec3(0.07, 0.42, 0.64);
  vec3 c = mix(shallow, deep, smoothstep(0.0, 0.5, depth));
  float ndv = max(dot(n, V), 0.0);
  float fres = 0.03 + 0.97*pow(1.0 - ndv, 5.0);
  c = mix(c, SKYC*1.05, clamp(fres*0.85, 0.0, 0.7));
  c *= 0.82 + 0.25*max(dot(n, SUN), 0.0);
  float sp = pow(max(dot(reflect(-SUN, n), V), 0.0), 60.0);
  c += vec3(1.0, 0.96, 0.88)*sp*0.9;
  return c;
}
`;

const TERRAIN_VS = COMMON + `
uniform sampler2D uH;
uniform vec4 uGrid;
in vec2 aIJ;
out vec3 vPos; out vec3 vN; out vec2 vUV;
void main(){
  bool skirt = aIJ.y < -0.5;
  ivec2 ij = ivec2(int(aIJ.x), skirt ? 0 : int(aIJ.y));
  ivec2 mx = ivec2(int(uGrid.x) - 1, int(uGrid.y) - 1);
  float h = texelFetch(uH, ij, 0).r;
  float hl = texelFetch(uH, ivec2(max(ij.x-1, 0), ij.y), 0).r;
  float hr = texelFetch(uH, ivec2(min(ij.x+1, mx.x), ij.y), 0).r;
  float hn = texelFetch(uH, ivec2(ij.x, max(ij.y-1, 0)), 0).r;
  float hf = texelFetch(uH, ivec2(ij.x, min(ij.y+1, mx.y)), 0).r;
  float c = uGrid.z;
  vN = normalize(vec3(-(hr - hl)/(2.0*c), 1.0, (hf - hn)/(2.0*c)));
  vec3 p = vec3(uGrid.w + aIJ.x*c, skirt ? h - 4.0 : h, skirt ? 0.0 : -aIJ.y*c);
  vPos = p;
  vUV = (vec2(ij) + 0.5)/uGrid.xy;
  gl_Position = uVP*vec4(bendP(p), 1.0);
}`;

const TERRAIN_FS = COMMON + `
uniform sampler2D uCol, uAux, uFront;
uniform vec3 uCam;
uniform float uWind;
in vec3 vPos; in vec3 vN; in vec2 vUV;
out vec4 o;
void main(){
  vec4 cw = texture(uCol, vUV);
  vec4 ax = texture(uAux, vUV);
  vec3 sand = cw.rgb;
  float wet = cw.a, trail = ax.r, shadow = ax.g, rip = ax.b, foam = ax.a;
  vec2 xd = vec2(vPos.x, -vPos.z);
  float d = xd.y;
  vec3 n = normalize(vN);
  float wv = smoothstep(0.05, 0.95, wet);
  // 風もん
  vec2 wd = vec2(cos(uWind), sin(uWind));
  float ph = dot(xd, wd)*23.0 + vnoise(xd*1.3)*6.0;
  float rp = rip*(1.0 - wv*0.8)*0.17;
  n = normalize(n + vec3(-wd.x*cos(ph)*rp, 0.0, wd.y*cos(ph)*rp));
  // 粒の感じ
  float g1 = hash12(floor(xd*80.0));
  float g2 = vnoise(xd*6.0);
  sand *= 0.93 + 0.07*g1 + 0.06*(g2 - 0.5);
  // 斜面の流れもよう（斜面の向きにのびる）
  vec2 slope = vec2(n.x, -n.z);
  float sl = length(slope);
  vec2 fd = sl > 0.001 ? slope/sl : vec2(0.0, 1.0);
  vec2 fq = vec2(dot(xd, fd), dot(xd, vec2(-fd.y, fd.x)));
  float flowTex = vnoise(vec2(fq.x*3.0, fq.y*26.0));
  sand *= 1.0 - 0.07*smoothstep(0.25, 0.6, sl)*(flowTex - 0.5);
  // 崩れた筋（下の しめった砂が 出てくる）
  float tr = smoothstep(0.03, 0.85, trail);
  float streak = 0.7 + 0.3*vnoise(vec2(fq.x*4.0, fq.y*30.0));
  float trw = 0.25 + 0.55*smoothstep(0.15, 0.5, sl);
  sand = mix(sand, sand*vec3(0.76, 0.69, 0.62), tr*trw*streak);
  // ぬれ
  sand = mix(sand, sand*vec3(0.68, 0.62, 0.58), wv);
  // 光
  float ndl = clamp((dot(n, SUN) + 0.3)/1.3, 0.0, 1.0);
  float cloud = 1.0 - 0.28*smoothstep(0.52, 0.72, fbm3(xd*0.06 + vec2(uTime*0.010, uTime*0.004)));
  float sh = (1.0 - 0.45*shadow)*cloud;
  vec3 sunC = vec3(1.0, 0.95, 0.86);
  vec3 col = sand*(sunC*ndl*sh*0.92 + SKYC*(0.36 + 0.14*n.y));
  vec3 V = normalize(uCam - vPos);
  col += SKYC*wv*(0.02 + 0.10*smoothstep(0.85, 1.0, wet));
  float spec = pow(max(dot(reflect(-SUN, n), V), 0.0), 40.0);
  col += vec3(1.0, 0.97, 0.9)*spec*wv*0.35*sh;
  // きらきら（かわいた砂）
  vec2 cell = floor(xd*55.0);
  float sp = hash12(cell + 7.0);
  if (sp > 0.994) { float tw = sin(uTime*3.0 + sp*900.0); col += vec3(1.0)*max(tw, 0.0)*0.55*(1.0 - wv)*sh; }
  // 水
  float F = texture(uFront, vec2(vUV.x, 0.5)).r;
  float wY = uSea;
  float fe = d - F;
  if (fe > 0.0) wY = max(wY, baseAt(d) + 0.11*smoothstep(0.0, 0.9, fe));
  float depth = wY - vPos.y;
  if (depth > 0.0) {
    vec3 wn = waterN(xd, uTime, 0.05);
    float a = clamp(0.30 + depth*3.5, 0.0, 0.96);
    float ca = vnoise(xd*4.0 + vec2(uTime*0.6, -uTime*0.4))*vnoise(xd*5.3 - vec2(uTime*0.5, uTime*0.3));
    col += vec3(0.35)*ca*(1.0 - a)*sh;
    vec3 wc = waterCol(depth, wn, V);
    col = mix(col, wc, a);
    col += vec3(1.0)*glitter(xd, 14.0)*0.8*smoothstep(0.02, 0.15, depth);
    // 波打ちぎわの泡
    float fb = (1.0 - smoothstep(0.0, 0.32, fe))*step(0.0, fe);
    float fnz = vnoise(xd*vec2(9.0, 15.0) + vec2(0.0, uTime*0.8))*0.6 + vnoise(xd*vec2(23.0, 31.0))*0.4;
    col = mix(col, vec3(0.97, 0.99, 1.0), fb*smoothstep(0.25, 0.55, fnz + fb*0.35));
  }
  // 泡のあと
  if (foam > 0.01) {
    float fn2 = vnoise(xd*13.0)*0.55 + vnoise(xd*29.0 + 3.0)*0.45;
    float m = smoothstep(0.62, 0.8, fn2 + foam*0.45)*smoothstep(0.0, 0.25, foam);
    col = mix(col, vec3(0.95, 0.97, 1.0), m*0.9);
  }
  o = vec4(col, 1.0);
}`;

const SEA_VS = COMMON + `
in vec2 aXD;
out vec3 vPos;
void main(){
  vec3 p = vec3(aXD.x, uSea, -aXD.y);
  vPos = p;
  gl_Position = uVP*vec4(bendP(p), 1.0);
}`;
const SEA_FS = COMMON + `
uniform vec3 uCam;
in vec3 vPos;
out vec4 o;
void main(){
  vec2 xd = vec2(vPos.x, -vPos.z);
  float d = xd.y;
  float s = 0.06*(1.0 - smoothstep(18.0, 70.0, d)*0.6);
  vec3 n = waterN(xd, uTime, s);
  vec3 V = normalize(uCam - vPos);
  float depth = uSea - baseAt(d);
  vec3 c = waterCol(depth, n, V);
  c += vec3(1.0)*glitter(xd, 9.0)*0.75*(1.0 - smoothstep(12.0, 14.0, d));
  c = mix(c, HAZE, smoothstep(11.8, 14.5, d)*0.7);
  o = vec4(c, 1.0);
}`;

const RIB_VS = COMMON + `
uniform vec4 uW;
uniform vec2 uWP;
in vec2 aXU;
out vec3 vPos; out float vU; out float vX; out vec3 vN;
float prof(float u){ float v = pow(u, 1.45); float s = sin(3.14159*v); return s*s; }
vec3 rp(float x, float u){
  float curve = 0.35*sin(x*0.33 + uWP.x) + 0.18*sin(x*0.81 + uWP.y);
  float width = 1.3 + uW.y*2.4;
  float d = uW.x + curve + (0.55 - u)*width;
  float a = uW.y*(0.85 + 0.15*sin(x*1.3 + uTime*1.5 + uWP.x));
  return vec3(x, uSea + a*prof(u) - 0.012, -d);
}
void main(){
  float x = aXU.x, u = aXU.y;
  vec3 p = rp(x, u);
  vec3 pu = rp(x, u + 0.02);
  vec3 px = rp(x + 0.05, u);
  vN = normalize(cross(pu - p, px - p));
  vPos = p; vU = u; vX = x;
  gl_Position = uVP*vec4(bendP(p), 1.0);
}`;
const RIB_FS = COMMON + `
uniform vec4 uW;
uniform vec3 uCam;
in vec3 vPos; in float vU; in float vX; in vec3 vN;
out vec4 o;
void main(){
  vec2 xd = vec2(vPos.x, -vPos.z);
  vec3 n = normalize(vN + waterN(xd, uTime, 0.04) - vec3(0.0, 1.0, 0.0));
  vec3 V = normalize(uCam - vPos);
  float hgt = (vPos.y - uSea)/max(uW.y, 0.01);
  vec3 c = waterCol(0.32 - hgt*0.22, n, V);
  // 光がすける波の上のほう
  c = mix(c, vec3(0.40, 0.90, 0.86), smoothstep(0.35, 0.95, hgt)*smoothstep(0.35, 0.8, vU)*0.6);
  // 泡：峰の上と、くずれる前の面
  float fz = uW.z*(0.55 + 0.45*uW.w)*smoothstep(0.25, 0.6, vU)*(1.0 - smoothstep(0.88, 1.0, vU));
  vec2 fq = vec2(vX*(3.2 - uW.w) + sin(vPos.y*3.0)*0.3, vPos.y*(10.0 - 3.0*uW.w) - uTime*1.2);
  float nz = vnoise(fq)*0.55 + vnoise(fq*2.7 + 5.0)*0.3 + vnoise(fq*6.1)*0.15;
  float crest = smoothstep(0.6, 0.95, hgt);
  float lace = 1.0 - smoothstep(0.0, 0.09, abs(vnoise(vec2(vX*3.5, vPos.y*9.0 + uTime*0.6)) - 0.5));
  float foam = smoothstep(0.62, 0.78, nz + crest*0.45 + fz*0.35)*clamp(fz*1.4 + crest*uW.z, 0.0, 1.0);
  foam = max(foam, lace*fz*0.55);
  c = mix(c, vec3(0.97, 0.99, 1.0), clamp(foam, 0.0, 1.0));
  float alpha = smoothstep(0.0, 0.3, vU)*(1.0 - smoothstep(0.88, 1.0, vU))*smoothstep(0.0, 0.04, uW.y);
  c = mix(c, HAZE, smoothstep(11.8, 14.5, xd.y)*0.7);
  float a = alpha*0.95;
  o = vec4(c*a, a);
}`;

const DECO_VS = COMMON + `
in vec3 aPos; in vec2 aUV; in vec4 aCol;
out vec2 vUV; out vec4 vCol;
void main(){ vUV = aUV; vCol = aCol; gl_Position = uVP*vec4(bendP(aPos), 1.0); }`;
const DECO_FS = COMMON + `
uniform sampler2D uAtlas;
in vec2 vUV; in vec4 vCol;
out vec4 o;
void main(){
  vec4 t = texture(uAtlas, vUV);
  float a = t.a*vCol.a;
  if (a < 0.03) discard;
  o = vec4(t.rgb*vCol.rgb*vCol.a, a);
}`;

const PART_VS = COMMON + `
uniform float uPx;
in vec3 aPos; in vec4 aCol; in float aSize;
out vec4 vCol; out float vStar;
void main(){
  vec4 p = uVP*vec4(bendP(aPos), 1.0);
  gl_Position = p;
  vStar = aCol.a > 1.5 ? 1.0 : 0.0;
  vCol = vec4(aCol.rgb, aCol.a > 1.5 ? aCol.a - 2.0 : aCol.a);
  gl_PointSize = max(aSize*uPx/p.w, 1.5);
}`;
const PART_FS = COMMON + `
in vec4 vCol; in float vStar;
out vec4 o;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c);
  float a;
  if (vStar > 0.5) {
    float st = max(0.0, 1.0 - abs(c.x*c.y)*90.0 - r*1.9);
    a = clamp(st*1.6 + smoothstep(0.22, 0.0, r), 0.0, 1.0);
  } else a = smoothstep(0.5, 0.3, r);
  a *= vCol.a;
  if (a < 0.01) discard;
  o = vec4(vCol.rgb*a, a);
}`;

const SKY_VS = `#version 300 es
in vec2 aP;
void main(){ gl_Position = vec4(aP, 0.0, 1.0); }`;
const SKY_FS = COMMON + `
uniform vec2 uRes;
uniform float uSkyFrac;
out vec4 o;
void main(){
  vec2 uv = gl_FragCoord.xy/uRes;
  float t = 1.0 - uv.y;
  float h0 = uSkyFrac;
  float a = 1.0 - smoothstep(h0 - 0.02, h0 + 0.002, t);
  if (a <= 0.0) discard;
  vec3 zen = vec3(0.40, 0.68, 0.95);
  vec3 c = mix(zen, HAZE, smoothstep(0.0, h0, t));
  float asp = uRes.x/uRes.y;
  vec2 q = vec2(uv.x*asp*2.6 + uTime*0.008, t*16.0);
  float cl = fbm3(q) + 0.25*fbm3(q*2.7);
  c = mix(c, vec3(1.0), smoothstep(0.55, 0.85, cl)*0.85*(1.0 - smoothstep(h0*0.55, h0, t)));
  float sg = exp(-length((uv - vec2(0.03, 1.03))*vec2(asp, 1.0))*4.0);
  c += vec3(1.0, 0.94, 0.78)*sg*0.55;
  o = vec4(c*a, a);
}`;

function compile(gl, vsSrc, fsSrc) {
  const mk = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      console.error(log, src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n'));
      throw new Error('shader: ' + log);
    }
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
  const u = {};
  const nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let k = 0; k < nu; k++) { const info = gl.getActiveUniform(p, k); u[info.name] = gl.getUniformLocation(p, info.name); }
  const at = {};
  const na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
  for (let k = 0; k < na; k++) { const info = gl.getActiveAttrib(p, k); at[info.name] = gl.getAttribLocation(p, info.name); }
  return { p, u, at };
}

// 列優先の行列
function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}
function lookAt(e, c, up) {
  let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2];
  let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
    -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1,
  ]);
}
function mul(a, b) {
  const o = new Float32Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
    o[i * 4 + j] = s;
  }
  return o;
}
function xform(m, p) {
  const x = p[0], y = p[1], z = p[2];
  return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]];
}

export class Renderer {
  constructor(canvas, atlasCanvas, opts = {}) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, depth: true, preserveDrawingBuffer: !!opts.preserve, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2');
    this.gl = gl;
    this.pT = compile(gl, TERRAIN_VS, TERRAIN_FS);
    this.pS = compile(gl, SEA_VS, SEA_FS);
    this.pR = compile(gl, RIB_VS, RIB_FS);
    this.pD = compile(gl, DECO_VS, DECO_FS);
    this.pP = compile(gl, PART_VS, PART_FS);
    this.pK = compile(gl, SKY_VS, SKY_FS);
    this.bendK = 0;
    this.buildMeshes();
    this.buildTextures(atlasCanvas);
    this.colU8 = new Uint8ClampedArray(N * 4);
    this.auxU8 = new Uint8ClampedArray(N * 4);
    this.decoData = new Float32Array(600 * 6 * 9);
    this.partData = new Float32Array(9000 * 8);
  }

  buildMeshes() {
    const gl = this.gl;
    // 地面
    // 1 行目は手前のふち（下へたらしたスカート）
    const ij = new Float32Array(NX * (NZ + 1) * 2);
    let k = 0;
    for (let j = -1; j < NZ; j++) for (let i = 0; i < NX; i++) { ij[k++] = i; ij[k++] = j; }
    const idx = new Uint16Array((NX - 1) * NZ * 6);
    k = 0;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX - 1; i++) {
      const a = j * NX + i;
      idx[k++] = a; idx[k++] = a + NX; idx[k++] = a + 1;
      idx[k++] = a + 1; idx[k++] = a + NX; idx[k++] = a + NX + 1;
    }
    this.vaoT = gl.createVertexArray(); gl.bindVertexArray(this.vaoT);
    let b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, ij, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(this.pT.at.aIJ); gl.vertexAttribPointer(this.pT.at.aIJ, 2, gl.FLOAT, false, 0, 0);
    b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    this.nT = idx.length;
    // 海
    const SX = 60, SD = 80;
    const xd = new Float32Array((SX + 1) * (SD + 1) * 2);
    k = 0;
    for (let j = 0; j <= SD; j++) {
      const d = 14.3 + (98 - 14.3) * Math.pow(j / SD, 1.9);
      for (let i = 0; i <= SX; i++) { xd[k++] = -80 + 160 * i / SX; xd[k++] = d; }
    }
    const sidx = new Uint16Array(SX * SD * 6);
    k = 0;
    for (let j = 0; j < SD; j++) for (let i = 0; i < SX; i++) {
      const a = j * (SX + 1) + i;
      sidx[k++] = a; sidx[k++] = a + SX + 1; sidx[k++] = a + 1;
      sidx[k++] = a + 1; sidx[k++] = a + SX + 1; sidx[k++] = a + SX + 2;
    }
    this.vaoS = gl.createVertexArray(); gl.bindVertexArray(this.vaoS);
    b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, xd, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(this.pS.at.aXD); gl.vertexAttribPointer(this.pS.at.aXD, 2, gl.FLOAT, false, 0, 0);
    b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sidx, gl.STATIC_DRAW);
    this.nS = sidx.length;
    // 波の峰
    const RX = 160, RU = 16;
    const xu = new Float32Array((RX + 1) * (RU + 1) * 2);
    k = 0;
    for (let j = 0; j <= RU; j++) for (let i = 0; i <= RX; i++) { xu[k++] = -18 + 36 * i / RX; xu[k++] = j / RU; }
    const ridx = new Uint16Array(RX * RU * 6);
    k = 0;
    for (let j = 0; j < RU; j++) for (let i = 0; i < RX; i++) {
      const a = j * (RX + 1) + i;
      ridx[k++] = a; ridx[k++] = a + RX + 1; ridx[k++] = a + 1;
      ridx[k++] = a + 1; ridx[k++] = a + RX + 1; ridx[k++] = a + RX + 2;
    }
    this.vaoR = gl.createVertexArray(); gl.bindVertexArray(this.vaoR);
    b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, xu, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(this.pR.at.aXU); gl.vertexAttribPointer(this.pR.at.aXU, 2, gl.FLOAT, false, 0, 0);
    b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ridx, gl.STATIC_DRAW);
    this.nR = ridx.length;
    // 飾り（毎フレーム作り直す）
    this.vaoD = gl.createVertexArray(); gl.bindVertexArray(this.vaoD);
    this.bufD = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.bufD);
    gl.bufferData(gl.ARRAY_BUFFER, 600 * 6 * 9 * 4, gl.DYNAMIC_DRAW);
    const aD = this.pD.at;
    gl.enableVertexAttribArray(aD.aPos); gl.vertexAttribPointer(aD.aPos, 3, gl.FLOAT, false, 36, 0);
    gl.enableVertexAttribArray(aD.aUV); gl.vertexAttribPointer(aD.aUV, 2, gl.FLOAT, false, 36, 12);
    gl.enableVertexAttribArray(aD.aCol); gl.vertexAttribPointer(aD.aCol, 4, gl.FLOAT, false, 36, 20);
    // 粒
    this.vaoP = gl.createVertexArray(); gl.bindVertexArray(this.vaoP);
    this.bufP = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.bufP);
    gl.bufferData(gl.ARRAY_BUFFER, 9000 * 8 * 4, gl.DYNAMIC_DRAW);
    const aP = this.pP.at;
    gl.enableVertexAttribArray(aP.aPos); gl.vertexAttribPointer(aP.aPos, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(aP.aCol); gl.vertexAttribPointer(aP.aCol, 4, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(aP.aSize); gl.vertexAttribPointer(aP.aSize, 1, gl.FLOAT, false, 32, 28);
    // 空
    this.vaoK = gl.createVertexArray(); gl.bindVertexArray(this.vaoK);
    b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(this.pK.at.aP); gl.vertexAttribPointer(this.pK.at.aP, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  buildTextures(atlasCanvas) {
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const mk = (fmt, w, h, type, ifmt, filter, data) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    this.texH = mk(gl.RED, NX, NZ, gl.FLOAT, gl.R32F, gl.NEAREST, new Float32Array(N));
    this.texC = mk(gl.RGBA, NX, NZ, gl.UNSIGNED_BYTE, gl.RGBA8, gl.LINEAR, new Uint8Array(N * 4));
    this.texA = mk(gl.RGBA, NX, NZ, gl.UNSIGNED_BYTE, gl.RGBA8, gl.LINEAR, new Uint8Array(N * 4));
    this.texF = mk(gl.RED, NX, 1, gl.FLOAT, gl.R16F, gl.LINEAR, new Float32Array(NX));
    // 飾りの絵
    this.texAt = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texAt);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  resize(cssW, cssH, scale) {
    this.cssW = cssW; this.cssH = cssH;
    const w = Math.max(1, Math.round(cssW * scale)), h = Math.max(1, Math.round(cssH * scale));
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    this.w = w; this.h = h;
    this.setupCamera();
  }

  setupCamera() {
    const aspect = this.cssW / this.cssH;
    const tanY = Math.min(Math.tan(19 * DEG), Math.tan(27.5 * DEG) / aspect);
    this.tanY = tanY; this.tanX = tanY * aspect;
    const fov = 2 * Math.atan(tanY);
    const pitch = 40 * DEG, Yc = 8.4;
    const bottom = pitch + fov / 2;
    const horiz = Yc / Math.tan(bottom);
    this.eye = [0, Yc, -1.0 + horiz];
    this.fwd = [0, -Math.sin(pitch), -Math.cos(pitch)];
    this.right = [1, 0, 0];
    this.up = [0, Math.cos(pitch), -Math.sin(pitch)];
    const c = [this.eye[0] + this.fwd[0], this.eye[1] + this.fwd[1], this.eye[2] + this.fwd[2]];
    this.view = lookAt(this.eye, c, [0, 1, 0]);
    this.proj = perspective(fov, aspect, 0.3, 300);
    this.vp = mul(this.proj, this.view);
    this.px = this.h / (2 * tanY);
    // 遠景は曲げない（空の帯が水平線になる）
    this.bendK = 0;
  }

  // 画面の点（CSS px）→ ワールドのレイ
  ray(sx, sy) {
    const nx = sx / this.cssW * 2 - 1, ny = 1 - sy / this.cssH * 2;
    const f = this.fwd, r = this.right, u = this.up;
    let dx = f[0] + r[0] * nx * this.tanX + u[0] * ny * this.tanY;
    let dy = f[1] + r[1] * nx * this.tanX + u[1] * ny * this.tanY;
    let dz = f[2] + r[2] * nx * this.tanX + u[2] * ny * this.tanY;
    const l = Math.hypot(dx, dy, dz);
    return { o: this.eye.slice(), d: [dx / l, dy / l, dz / l] };
  }
  // ワールド → 画面（CSS px）
  project(p, bendK) {
    const d = -p[2];
    const e = d - BEND_D;
    const y = p[1] + (e > 0 ? bendK * e * e : 0);
    const q = xform(this.vp, [p[0], y, p[2]]);
    return [(q[0] / q[3] * 0.5 + 0.5) * this.cssW, (0.5 - q[1] / q[3] * 0.5) * this.cssH];
  }

  upload(world) {
    const gl = this.gl;
    const col = this.colU8, aux = this.auxU8;
    const CR = world.CR, CG = world.CG, CB = world.CB, W = world.W, T = world.T, S = world.S, R = world.R, F = world.F;
    for (let a = 0, k = 0; a < N; a++, k += 4) {
      col[k] = CR[a] * 255; col[k + 1] = CG[a] * 255; col[k + 2] = CB[a] * 255; col[k + 3] = W[a] * 255;
      aux[k] = T[a] * 255; aux[k + 1] = S[a] * 255; aux[k + 2] = R[a] * 255; aux[k + 3] = F[a] * 255;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.texH);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NX, NZ, gl.RED, gl.FLOAT, world.H);
    gl.bindTexture(gl.TEXTURE_2D, this.texC);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NX, NZ, gl.RGBA, gl.UNSIGNED_BYTE, col);
    gl.bindTexture(gl.TEXTURE_2D, this.texA);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NX, NZ, gl.RGBA, gl.UNSIGNED_BYTE, aux);
    gl.bindTexture(gl.TEXTURE_2D, this.texF);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NX, 1, gl.RED, gl.FLOAT, world.front);
  }

  common(p, world) {
    const gl = this.gl;
    gl.useProgram(p.p);
    const u = p.u;
    if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, this.vp);
    if (u.uBendD) gl.uniform1f(u.uBendD, BEND_D);
    if (u.uBendK) gl.uniform1f(u.uBendK, this.bendK);
    if (u.uTime) gl.uniform1f(u.uTime, world.time);
    if (u.uSea) gl.uniform1f(u.uSea, world.sea);
    if (u.uCam) gl.uniform3fv(u.uCam, this.eye);
  }

  buildDecos(world) {
    const out = this.decoData;
    let n = 0;
    const t = world.time;
    const list = world.decos.slice().sort((a, b) => b.gj - a.gj);
    const put = (x, y, z, u, v, r, g, b, a) => {
      out[n++] = x; out[n++] = y; out[n++] = z; out[n++] = u; out[n++] = v;
      out[n++] = r; out[n++] = g; out[n++] = b; out[n++] = a;
    };
    const quad = (p0, p1, p2, p3, cell, sh, a) => {
      const u0 = (cell % 4) / 4, v0 = ((cell / 4) | 0) / 4, u1 = u0 + 0.25, v1 = v0 + 0.25;
      // p0:左上 p1:右上 p2:右下 p3:左下
      put(...p0, u0, v0, sh, sh, sh, a); put(...p3, u0, v1, sh, sh, sh, a); put(...p1, u1, v0, sh, sh, sh, a);
      put(...p1, u1, v0, sh, sh, sh, a); put(...p3, u0, v1, sh, sh, sh, a); put(...p2, u1, v1, sh, sh, sh, a);
    };
    const flat = (dc, cell, size, lift, sh, a, offx, rot) => {
      const gi = dc.gi + offx / C, gj = dc.gj;
      const x = X0 + gi * C, z = -gj * C;
      const h = world.hGrid(gi, gj);
      const hl = world.hGrid(gi - 1, gj), hr = world.hGrid(gi + 1, gj), hn = world.hGrid(gi, gj - 1), hf = world.hGrid(gi, gj + 1);
      let nx = -(hr - hl) / (2 * C), ny = 1, nz = (hf - hn) / (2 * C);
      let l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      let ex = Math.cos(rot), ey = 0, ez = Math.sin(rot);
      const dt = ex * nx + ey * ny + ez * nz;
      ex -= nx * dt; ey -= ny * dt; ez -= nz * dt;
      l = Math.hypot(ex, ey, ez); ex /= l; ey /= l; ez /= l;
      // e2 = n × e1
      const fx = ny * ez - nz * ey, fy = nz * ex - nx * ez, fz = nx * ey - ny * ex;
      const s = size / 2;
      const cx = x + nx * lift, cy = h + ny * lift, cz = z + nz * lift;
      const P = (a1, b1) => [cx + ex * a1 * s + fx * b1 * s, cy + ey * a1 * s + fy * b1 * s, cz + ez * a1 * s + fz * b1 * s];
      // テクスチャの上(v0)が +e2（奥）方向
      quad(P(-1, 1), P(1, 1), P(1, -1), P(-1, -1), cell, sh, a);
    };
    const shade = (dc) => 1 - 0.4 * world.S[world.idx(dc.gi, dc.gj)];
    // 山のうしろに かくれたかどうか（数フレームごとに しらべる）
    const eye = this.eye;
    this.visTick = (this.visTick || 0) + 1;
    for (let q = 0; q < list.length; q++) {
      const dc = list[q];
      if (dc.vis === undefined) { dc.vis = 1; dc.visT = 1; dc.visK = (Math.random() * 6) | 0; }
      if ((this.visTick + dc.visK) % 6 === 0) {
        const x = X0 + dc.gi * C, z = -dc.gj * C;
        const y = world.hGrid(dc.gi, dc.gj) + dc.size * (dc.upright ? 0.5 : 0.15);
        let dx = x - eye[0], dy = y - eye[1], dz = z - eye[2];
        const dist = Math.hypot(dx, dy, dz);
        dx /= dist; dy /= dist; dz /= dist;
        const h = world.raycast(eye, [dx, dy, dz]);
        dc.visT = (h && h.t < dist - 0.3) ? 0 : 1;
      }
      dc.vis += (dc.visT - dc.vis) * 0.25;
    }
    const pop = (dc) => {
      const age = t - dc.born;
      if (age < 0 || age > 0.5) return 1;
      const u = age / 0.5;
      const c1 = 1.70158, c3 = c1 + 1;
      return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
    };
    // 影
    for (const dc of list) {
      const s = pop(dc) * dc.size;
      if (s <= 0.01) continue;
      const va = dc.alpha * dc.vis;
      if (va < 0.02) continue;
      if (dc.upright) flat(dc, BLOB, s * 0.55, 0.015, 1, 0.55 * va, 0.12, 0);
      else flat(dc, BLOB, s * 1.05, 0.012, 1, 0.45 * va, 0.06, 0);
    }
    this.nDecoShadow = n / 9;
    const g = world.g;
    const wx = Math.cos(world.windAng);
    for (const dc of list) {
      const s = pop(dc) * dc.size;
      if (s <= 0.01) continue;
      const sh = shade(dc);
      const va = dc.alpha * dc.vis;
      if (va < 0.02) continue;
      if (dc.upright) {
        const x = X0 + dc.gi * C, z = -dc.gj * C;
        const y = world.hGrid(dc.gi, dc.gj) - 0.04;
        const w = s * 0.85, hgt = s;
        const sway = Math.sin(t * 2.1 + dc.phase) * 0.035 + g * (0.1 + 0.06 * Math.sin(t * 9 + dc.phase)) * wx;
        const lean = hgt * 0.38;
        quad([x - w / 2 + sway, y + hgt, z + lean], [x + w / 2 + sway, y + hgt, z + lean], [x + w / 2, y, z], [x - w / 2, y, z], dc.a, sh, va);
      } else if (dc.isCrab) {
        const hop = dc.hop > 0 ? Math.abs(Math.sin(dc.hop * 9)) * 0.12 : 0;
        flat(dc, dc.a, s, 0.03 + hop, sh, va, 0, 0);
      } else {
        flat(dc, dc.a, s, 0.05, sh, va, 0, dc.rot);
      }
    }
    this.nDeco = n / 9 - this.nDecoShadow;
    return n;
  }

  buildParticles(world) {
    const P = world.P, out = this.partData;
    let n = 0;
    const t = world.time;
    for (let i = 0; i < P.n; i++) {
      const k = P.k[i];
      let a = 1, star = 0;
      const lf = P.life[i] / P.max[i];
      if (k === K_SAND) a = 1;
      else if (k === K_WATER) a = 0.85;
      else if (k === K_SLIDE) a = Math.min(1, lf * 2.5) * 0.95;
      else if (k === K_WIND) a = Math.min(1, lf * 2) * Math.min(1, (1 - lf) * 6) * 0.75;
      else if (k === K_SPRAY) a = Math.min(1, lf * 2) * 0.85;
      else if (k === K_SPARK) { a = lf * (0.65 + 0.35 * Math.sin(t * 25 + i)); star = 2; }
      out[n++] = P.x[i]; out[n++] = P.y[i]; out[n++] = P.z[i];
      out[n++] = P.r[i]; out[n++] = P.g[i]; out[n++] = P.b[i]; out[n++] = a + star;
      out[n++] = P.s[i] * (k === K_SPARK ? 1.6 + 0.4 * Math.sin(t * 17 + i) : 1);
    }
    return n / 8;
  }

  draw(world) {
    const gl = this.gl;
    this.upload(world);
    gl.viewport(0, 0, this.w, this.h);
    gl.clearColor(0.86, 0.93, 0.98, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CW);

    // 地面
    const pT = this.pT;
    this.common(pT, world);
    gl.uniform4f(pT.u.uGrid, NX, NZ, C, X0);
    gl.uniform1f(pT.u.uWind, world.windAng);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.texH); gl.uniform1i(pT.u.uH, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.texC); gl.uniform1i(pT.u.uCol, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.texA); gl.uniform1i(pT.u.uAux, 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.texF); gl.uniform1i(pT.u.uFront, 3);
    gl.bindVertexArray(this.vaoT);
    gl.drawElements(gl.TRIANGLES, this.nT, gl.UNSIGNED_SHORT, 0);

    // 海
    this.common(this.pS, world);
    gl.bindVertexArray(this.vaoS);
    gl.drawElements(gl.TRIANGLES, this.nS, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.CULL_FACE);

    // 飾り
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const nf = this.buildDecos(world);
    if (nf > 0) {
      const pD = this.pD;
      this.common(pD, world);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.texAt); gl.uniform1i(pD.u.uAtlas, 4);
      gl.bindVertexArray(this.vaoD);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufD);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.decoData.subarray(0, nf));
      // 見え隠れは自分で判定しているので、地面とは深度比較しない
      gl.depthFunc(gl.ALWAYS);
      gl.depthMask(false);
      gl.drawArrays(gl.TRIANGLES, 0, this.nDecoShadow);
      gl.depthMask(true);
      gl.drawArrays(gl.TRIANGLES, this.nDecoShadow, this.nDeco);
      gl.depthFunc(gl.LEQUAL);
    }

    // 波の峰
    gl.depthMask(false);
    if (world.crests.length) {
      const pR = this.pR;
      this.common(pR, world);
      gl.bindVertexArray(this.vaoR);
      for (const cr of world.crests) {
        if (cr.amp < 0.005) continue;
        gl.uniform4f(pR.u.uW, cr.d, cr.amp, cr.foam, cr.big ? 1 : 0);
        gl.uniform2f(pR.u.uWP, cr.p1, cr.p2);
        gl.drawElements(gl.TRIANGLES, this.nR, gl.UNSIGNED_SHORT, 0);
      }
    }

    // 粒
    const np = this.buildParticles(world);
    if (np > 0) {
      const pP = this.pP;
      this.common(pP, world);
      gl.uniform1f(pP.u.uPx, this.px);
      gl.bindVertexArray(this.vaoP);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufP);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.partData.subarray(0, np * 8));
      gl.drawArrays(gl.POINTS, 0, np);
    }

    // 空
    gl.disable(gl.DEPTH_TEST);
    const pK = this.pK;
    this.common(pK, world);
    gl.uniform2f(pK.u.uRes, this.w, this.h);
    gl.uniform1f(pK.u.uSkyFrac, SKY_FRAC);
    gl.bindVertexArray(this.vaoK);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }
}
