import * as THREE from 'three';
import { SUN_DIR, HF } from './config.js';

// 全マテリアル共通の uniform
export const G = {
  uTime: { value: 0 },
  uSunDirW: { value: new THREE.Vector3(...SUN_DIR).normalize() },
  uDapple: { value: 1.0 },
};

// 霧（遠くのかすみ）は上限つきにして、遠景がうっすら見えるようにする
THREE.ShaderChunk.fog_fragment = /* glsl */`
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor * 0.82 );
#endif
`;

const COMMON_FRAG = /* glsl */`
varying vec3 vWorldPos;
uniform float uTime;
uniform vec3 uSunDirW;
uniform float uDapple;
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise2(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash12(i),hash12(i+vec2(1,0)),u.x), mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),u.x), u.y); }
// 木の葉のゆれる影（木漏れ日）。奥の左側だけにかかる
float dappleF(vec3 p){
  vec2 q = p.xz - p.y * uSunDirW.xz / max(uSunDirW.y, 0.2);
  vec2 sway = vec2(sin(uTime*0.31)+0.5*sin(uTime*0.77), cos(uTime*0.23)+0.5*sin(uTime*0.61)) * 0.008;
  vec2 w = (q + sway) * 7.0 + vec2(uTime*0.006, 0.0);
  float n = vnoise2(w) * 0.6 + vnoise2(w*2.3+7.1)*0.3 + vnoise2(w*5.1+3.)*0.1;
  float mask = smoothstep(-0.45, -0.95, q.x*0.6 + q.y);
  float shade = smoothstep(0.40, 0.62, n) * mask;
  return 1.0 - 0.38 * shade * uDapple;
}
`;

const LIGHTS_BEGIN = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= dappleF( vWorldPos );'
);

export function patchCommon(shader) {
  shader.uniforms.uTime = G.uTime;
  shader.uniforms.uSunDirW = G.uSunDirW;
  shader.uniforms.uDapple = G.uDapple;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPos;')
    .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
  {
    vec4 wpp = vec4( transformed, 1.0 );
    #ifdef USE_INSTANCING
    wpp = instanceMatrix * wpp;
    #endif
    vWorldPos = ( modelMatrix * wpp ).xyz;
  }`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + COMMON_FRAG)
    .replace('#include <lights_fragment_begin>', LIGHTS_BEGIN);
}

// 普通のマテリアルにも木漏れ日をかける
export function withDapple(mat, key) {
  mat.onBeforeCompile = (shader) => patchCommon(shader);
  mat.customProgramCacheKey = () => 'dap_' + (key || mat.type);
  return mat;
}

// ---------------- 砂 ----------------

const SAND_PARS_V = /* glsl */`
#ifdef HEIGHTFIELD
uniform sampler2D uHeight;
uniform vec4 uHFGrid; // x0, z0, s, -
uniform vec2 uHFSize; // W, D
#endif
`;

const SAND_PARS_F = /* glsl */`
uniform float uWet;
uniform float uDry;
#ifdef HEIGHTFIELD
uniform sampler2D uSurf;
uniform vec4 uHFGrid;
uniform vec2 uHFSize;
#endif
vec3 hash33(vec3 p3){
  p3 = fract(p3 * vec3(.1031, .1030, .0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}
float hash13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float vnoise3(vec3 p){
  vec3 i = floor(p), f = fract(p); vec3 u = f*f*(3.-2.*f);
  float a = hash13(i), b = hash13(i+vec3(1,0,0)), c = hash13(i+vec3(0,1,0)), d = hash13(i+vec3(1,1,0));
  float e = hash13(i+vec3(0,0,1)), f1 = hash13(i+vec3(1,0,1)), g = hash13(i+vec3(0,1,1)), h = hash13(i+vec3(1,1,1));
  return mix(mix(mix(a,b,u.x), mix(c,d,u.x), u.y), mix(mix(e,f1,u.x), mix(g,h,u.x), u.y), u.z);
}
// 砂つぶ：近くの8セルの球のうち、いちばん高く出ているものを選ぶ
// 戻り値 x=高さ(セル単位) y=粒の乱数 z=粒の乱数2 / gnT = 粒の法線(ワールド)
vec4 grainSph(vec3 q, vec3 n, out vec3 gnT){
  vec3 i = floor(q); vec3 f = q - i;
  vec3 b = i + step(0.5, f) - 1.0;
  float bestH = -9.0; vec3 bestR = vec3(0.0); vec3 bestN = n;
  for (int z = 0; z < 2; z++) for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
    vec3 c = b + vec3(float(x), float(y), float(z));
    vec3 r = hash33(c);
    vec3 dv = q - (c + 0.15 + 0.7 * r);
    float e = dot(dv, n);
    vec3 t = dv - n * e;
    float R = 0.40 + 0.26 * fract(r.z * 7.13);
    float tt = dot(t, t);
    float cap = sqrt(max(R * R - tt, 0.0));
    float h = cap - e;
    if (tt > R * R) h = -e - (sqrt(tt) - R) * 2.0;
    if (h > bestH) { bestH = h; bestR = r; bestN = (t + n * cap) / R; }
  }
  gnT = normalize(bestN);
  return vec4(bestH, bestR.x, bestR.y, 0.0);
}
vec3 sandPerturb(vec3 surf_pos, vec3 n, float H, float faceDir){
  vec3 dpx = dFdx(surf_pos), dpy = dFdy(surf_pos);
  vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);
  float det = dot(dpx, r1) * faceDir;
  float dBx = dFdx(H), dBy = dFdy(H);
  vec3 grad = sign(det) * (dBx * r1 + dBy * r2);
  return normalize(abs(det) * n - grad);
}
`;

const SAND_COLOR = /* glsl */`
const float GR = 0.00072;
vec3 sp = vWorldPos;
float fwp = max(length(fwidth(sp)), 1e-7);
float gratio = fwp / GR;
float gd = 1.0 - smoothstep(0.35, 1.4, gratio);
// マクロレンズのように、すぐ手前の粒はぼかす
float nearD = length(vViewPosition);
float nearBlur = 1.0 - smoothstep(0.016, 0.075, nearD);
gd *= 1.0 - 0.9 * nearBlur;
vec3 geoNW = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
vec3 grainNW;
#ifdef HEIGHTFIELD
  vec4 gc = grainSph(sp / GR, vec3(0.0, 1.0, 0.0), grainNW);
  grainNW = normalize(geoNW + (grainNW - vec3(0.0, 1.0, 0.0)) * 0.9);
#else
  vec4 gc = grainSph(sp / GR, geoNW, grainNW);
#endif
float gedge = smoothstep(-0.25, 0.45, gc.x);
float gh1 = gc.y, gh2 = gc.z;
vec3 gcol = vec3(0.86, 0.775, 0.63) * (0.92 + 0.16 * gh2);
if (gh1 > 0.62) gcol = vec3(0.91, 0.87, 0.79) * (0.96 + 0.06 * gh2);
if (gh1 > 0.80) gcol = vec3(0.85, 0.71, 0.57) * (0.94 + 0.1 * gh2);
if (gh1 > 0.91) gcol = vec3(0.70, 0.68, 0.64) * (0.9 + 0.16 * gh2);
if (gh1 > 0.975) gcol = vec3(0.45, 0.41, 0.37) * (0.9 + 0.2 * gh2);
vec3 meanC = vec3(0.84, 0.76, 0.625);
float spk = gd * 0.8 + 0.18 * (1.0 - smoothstep(1.0, 3.2, gratio)) * (1.0 - nearBlur);
vec3 sandC = mix(meanC, gcol, clamp(spk, 0.0, 1.0));
sandC *= mix(1.0, 0.55 + 0.45 * gedge, gd);
float mac = vnoise3(sp * 55.0) * 0.55 + vnoise3(sp * 13.0) * 0.45;
sandC *= 0.96 + 0.08 * mac;
float wet = uWet;
float trail = 0.0;
float hole = 0.0;
#ifdef HEIGHTFIELD
  vec2 suv = ((sp.xz - uHFGrid.xy) / uHFGrid.z + 0.5) / uHFSize;
  vec4 sf = texture2D(uSurf, suv);
  wet = sf.r; trail = sf.g; hole = sf.b;
#endif
wet = clamp(wet, 0.0, 1.0);
vec3 scol = pow(sandC, vec3(2.2));
scol *= mix(1.0, 0.50, wet);
scol *= mix(vec3(1.0), vec3(0.96, 0.90, 0.84), wet);
scol *= 1.0 - 0.17 * trail;
scol *= 1.0 - 0.92 * hole;
scol *= mix(1.0, 1.06, uDry);
diffuseColor.rgb = scol;
`;

const SAND_ROUGH = /* glsl */`
float roughnessFactor = mix(mix(0.96, 0.62, gd * 0.8), 0.55, wet);
`;

const SAND_NORMAL = /* glsl */`
#include <normal_fragment_maps>
{
  vec3 gnV = normalize((viewMatrix * vec4(grainNW, 0.0)).xyz);
  normal = normalize(mix(normal, gnV, gd * 0.85 * (1.0 - 0.6 * trail)));
}
`;

const HF_BEGINNORMAL = /* glsl */`
vec3 objectNormal = vec3( normal );
#ifdef HEIGHTFIELD
  ivec2 hfMax = ivec2(uHFSize) - 1;
  ivec2 hc = ivec2(floor((position.x - uHFGrid.x) / uHFGrid.z + 0.5), floor((position.z - uHFGrid.y) / uHFGrid.z + 0.5));
  hc = clamp(hc, ivec2(0), hfMax);
  float hC = texelFetch(uHeight, hc, 0).r;
  float hL = texelFetch(uHeight, clamp(hc - ivec2(1, 0), ivec2(0), hfMax), 0).r;
  float hR = texelFetch(uHeight, clamp(hc + ivec2(1, 0), ivec2(0), hfMax), 0).r;
  float hD = texelFetch(uHeight, clamp(hc - ivec2(0, 1), ivec2(0), hfMax), 0).r;
  float hU = texelFetch(uHeight, clamp(hc + ivec2(0, 1), ivec2(0), hfMax), 0).r;
  objectNormal = normalize(vec3(hL - hR, 2.0 * uHFGrid.z, hD - hU));
#endif
`;

const HF_BEGIN = /* glsl */`
vec3 transformed = vec3( position );
#ifdef HEIGHTFIELD
  transformed.y += hC;
#endif
`;

// 砂のマテリアル。heightfield: 高さマップの地面か / それ以外（建物・外側の地面）
export function makeSandMaterial(opts = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0.0 });
  const uWet = { value: opts.wet ?? 0.0 };
  const uDry = { value: 0.0 };
  m.userData.uWet = uWet;
  m.userData.uDry = uDry;
  if (opts.heightfield) m.defines = { HEIGHTFIELD: '' };
  m.onBeforeCompile = (shader) => {
    patchCommon(shader);
    shader.uniforms.uWet = uWet;
    shader.uniforms.uDry = uDry;
    if (opts.heightfield) {
      shader.uniforms.uHeight = opts.heightfield.uHeight;
      shader.uniforms.uSurf = opts.heightfield.uSurf;
      shader.uniforms.uHFGrid = { value: new THREE.Vector4(HF.x0, HF.z0, HF.s, 0) };
      shader.uniforms.uHFSize = { value: new THREE.Vector2(HF.W, HF.D) };
    }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + SAND_PARS_V)
      .replace('#include <beginnormal_vertex>', HF_BEGINNORMAL)
      .replace('#include <begin_vertex>', HF_BEGIN);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + SAND_PARS_F)
      .replace('#include <color_fragment>', SAND_COLOR)
      .replace('#include <roughnessmap_fragment>', SAND_ROUGH)
      .replace('#include <normal_fragment_maps>', SAND_NORMAL);
  };
  m.customProgramCacheKey = () => (opts.heightfield ? 'sandHF' : 'sand');
  return m;
}
