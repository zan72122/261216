'use strict';
// シェーダ群
const SH = (() => {
  const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
`;
  // 光：窓からの朝の光（左奥上）＋空のやわらかい環境光
  const LIGHT = `
const vec3 LDIR = vec3(-0.4712, 0.7710, -0.4283);
const vec3 LCOL = vec3(1.0, 0.93, 0.82) * 2.55;
vec3 ambient(vec3 n){
  vec3 sky = vec3(0.80, 0.86, 0.98);
  vec3 gnd = vec3(0.86, 0.72, 0.55);
  return mix(gnd, sky, n.y*0.5+0.5) * 0.52;
}
vec3 tonemap(vec3 x){
  x *= 0.7;
  vec3 a = x*(2.51*x+0.03); vec3 b = x*(2.43*x+0.59)+0.14;
  return clamp(a/b, 0.0, 1.0);
}
vec3 toSRGB(vec3 c){ return pow(c, vec3(1.0/2.2)); }
vec3 toLin(vec3 c){ return pow(c, vec3(2.2)); }
`;

  // ---------- 作業台・棚・壁 ----------
  const sceneVS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aN;
layout(location=3) in float aM;
uniform mat4 uVP;
out vec3 vPos; out vec3 vN; out float vMat;
void main(){ vPos = aPos; vN = aN; vMat = aM; gl_Position = uVP * vec4(aPos,1.0); }
`;
  const sceneFS = HEAD + LIGHT + `
in vec3 vPos; in vec3 vN; in float vMat;
uniform sampler2D uNoise;
uniform sampler2D uFlour;
uniform vec4 uFlourRect;
uniform vec4 uShA[20];
uniform vec4 uShB[20];
uniform int uShN;
uniform vec3 uCamPos;
uniform float uTableBack;
out vec4 fragColor;

float hash1(float n){ return fract(sin(n*12.9898)*43758.5453); }

float shadowAt(vec3 p){
  float s = 1.0;
  for (int i=0;i<20;i++){
    if (i>=uShN) break;
    vec4 A = uShA[i]; vec4 B = uShB[i];
    if (abs(p.y - B.w) > 0.04) continue;
    vec2 d = p.xz - A.xy;
    float R = max(A.z, A.w) * (1.0 + B.y);
    if (dot(d, d) > R*R) continue;
    float c = cos(B.x), sn = sin(B.x);
    vec2 r = vec2(c*d.x - sn*d.y, sn*d.x + c*d.y);
    float e = length(r / A.zw);
    float v = 1.0 - smoothstep(1.0 - B.y, 1.0 + B.y, e);
    s *= 1.0 - B.z*v;
  }
  return s;
}

vec3 woodGrain(vec2 q, float stripW, vec3 lo, vec3 hi, out float seamOut){
  float strip = floor(q.y / stripW);
  float sr = hash1(strip + 3.0);
  vec2 p = vec2(q.x + sr*17.0, q.y);
  float w1 = texture(uNoise, vec2(p.x*0.035, p.y*0.25 + sr)).r;
  float w2 = texture(uNoise, p*vec2(0.07, 0.9)).g;
  float rings = sin((p.y*22.0 + w1*14.0 + w2*3.0 + sr*10.0));
  float fine = texture(uNoise, p*vec2(0.12, 6.0)).b;
  vec3 base = mix(lo, hi, 0.35 + 0.65*sr);
  base *= 0.93 + 0.045*rings + 0.07*(fine-0.5) + 0.06*(w1-0.5);
  float f = fract(q.y/stripW);
  seamOut = smoothstep(0.0, 0.02, f) * smoothstep(1.0, 0.98, f);
  return base;
}

void main(){
  vec3 n = normalize(vN);
  vec3 col; float ks = 0.05; float gloss = 20.0; float ao = 1.0;
  if (vMat < 0.5) {
    float seam;
    col = woodGrain(vPos.xz, 0.34, vec3(0.80,0.62,0.42), vec3(0.90,0.75,0.55), seam);
    col *= mix(0.80, 1.0, seam);
    // 使い込んだ台の薄い傷
    float scr = texture(uNoise, vPos.xz*vec2(0.9, 0.25)).b;
    col *= 1.0 - 0.05*smoothstep(0.72, 0.8, scr);
    // 奥の棚との角は少し暗く
    ao *= mix(0.72, 1.0, smoothstep(0.0, 0.45, vPos.z - uTableBack));
    // 粉
    vec2 fuv = (vPos.xz - uFlourRect.xy) / uFlourRect.zw;
    vec2 fg = texture(uFlour, fuv).rg;
    float fl = fg.r;
    float grease = smoothstep(0.02, 0.5, fg.g);
    float fn = texture(uNoise, vPos.xz*0.55).b;
    float fn2 = texture(uNoise, vPos.xz*0.13).g;
    fl = clamp(fl * (0.55 + 0.9*fn) * (0.7 + 0.6*fn2), 0.0, 1.0);
    col = mix(col, vec3(0.975,0.965,0.94), smoothstep(0.02, 0.75, fl)*0.92*(1.0 - grease*0.8));
    col = mix(col, col*vec3(0.92,0.84,0.66), grease);
    ks = 0.06 * (1.0 - fl) + 0.35*grease; gloss = mix(20.0, 70.0, grease);
  } else if (vMat < 1.5) {
    float seam;
    col = woodGrain(vec2(vPos.x, vPos.y*2.0), 0.5, vec3(0.74,0.54,0.34), vec3(0.82,0.62,0.40), seam);
    // 縁の面取りハイライト
    float top = smoothstep(0.0, 0.03, 0.42 - vPos.y);
    col *= mix(1.25, 1.0, top);
    ao *= mix(0.7, 1.0, smoothstep(0.0, 0.22, vPos.y));
  } else if (vMat < 2.5) {
    float seam;
    col = woodGrain(vec2(vPos.x, vPos.z), 0.33, vec3(0.70,0.50,0.30), vec3(0.80,0.60,0.38), seam);
    col *= mix(0.85, 1.0, seam);
    ks = 0.08;
  } else {
    // 白いタイルの壁
    vec2 t = vec2(vPos.x / 0.36, (vPos.y) / 0.18);
    t.x += 0.5*mod(floor(t.y), 2.0);
    vec2 f = fract(t);
    float grout = smoothstep(0.0, 0.035, f.x) * smoothstep(1.0, 0.965, f.x) * smoothstep(0.0, 0.07, f.y) * smoothstep(1.0, 0.93, f.y);
    float tv = hash1(floor(t.x) + floor(t.y)*31.0);
    col = mix(vec3(0.83,0.80,0.74), vec3(0.97,0.96,0.93) * (0.97 + 0.03*tv), grout);
    ks = 0.25 * grout; gloss = 60.0;
    ao *= mix(0.78, 1.0, smoothstep(0.0, 0.5, vPos.y - 0.42));
  }
  vec3 albedo = toLin(col);
  float sh = shadowAt(vPos);
  // 窓の光のゆらぎ（左上ほど明るい）
  float win = 1.0 + 0.10*clamp(-vPos.x*0.25 - vPos.z*0.12, -1.0, 1.0);
  float ndl = max(dot(n, LDIR), 0.0);
  vec3 V = normalize(uCamPos - vPos);
  vec3 Hh = normalize(LDIR + V);
  vec3 lin = albedo * (LCOL * ndl * sh * win + ambient(n) * ao * mix(0.6, 1.0, sh));
  lin += LCOL * ks * pow(max(dot(n,Hh),0.0), gloss) * sh;
  // 壁は窓からの照り返しで明るく
  if (vMat > 2.5) lin += albedo * vec3(1.0, 0.95, 0.88) * 0.9;
  fragColor = vec4(toSRGB(tonemap(lin)), 1.0);
}
`;

  // ---------- 生地 ----------
  const loafVS = HEAD + `
layout(location=0) in vec2 aUV;
uniform mat4 uModel;
uniform mat4 uVP;
uniform sampler2D uTex1;
uniform float uTexel;
uniform vec2 uScale;
uniform vec2 uRot;
uniform float uBuGeo;
out vec3 vPos; out vec3 vN; out vec2 vUV; out vec3 vLoc; out vec3 vNL;
float hAt(vec2 uv){ vec4 t = textureLod(uTex1, uv, 0.0); return t.r + t.g * uBuGeo; }
void main(){
  vec2 uv = aUV;
  float h = hAt(uv);
  float hl = hAt(uv - vec2(uTexel,0.0)), hr = hAt(uv + vec2(uTexel,0.0));
  float hd = hAt(uv - vec2(0.0,uTexel)), hu = hAt(uv + vec2(0.0,uTexel));
  float dhdx = (hr - hl) / (4.0*uTexel);
  float dhdz = (hu - hd) / (4.0*uTexel);
  float k = uScale.y / uScale.x;
  vec3 nl = vec3(-dhdx*k, 1.0, -dhdz*k);
  vec3 nw = normalize(vec3(uRot.x*nl.x + uRot.y*nl.z, nl.y, -uRot.y*nl.x + uRot.x*nl.z));
  vec4 wp = uModel * vec4(uv.x*2.0-1.0, h, uv.y*2.0-1.0, 1.0);
  vPos = wp.xyz; vN = nw; vUV = uv;
  vLoc = vec3(uv.x*2.0-1.0, h*k, uv.y*2.0-1.0) * 0.5;
  vNL = normalize(nl);
  gl_Position = uVP * wp;
}
`;
  const loafFS = HEAD + LIGHT + `
in vec3 vPos; in vec3 vN; in vec2 vUV; in vec3 vLoc; in vec3 vNL;
uniform sampler2D uTex1;
uniform sampler2D uTex2;
uniform sampler2D uNoise;
uniform float uBake;
uniform float uSeed;
uniform float uHmax;
uniform vec3 uCamPos;
uniform vec4 uSpot;
uniform float uGlow;
out vec4 fragColor;
vec3 triW;
vec4 tri(vec3 p, float sc, vec2 off){
  return texture(uNoise, p.xz*sc + off)*triW.y + texture(uNoise, p.xy*sc + off)*triW.z + texture(uNoise, p.zy*sc + off)*triW.x;
}
void main(){
  vec3 aw = pow(abs(normalize(vNL)), vec3(4.0));
  triW = aw / (aw.x + aw.y + aw.z);
  vec4 t1 = texture(uTex1, vUV);
  float H = t1.r, bu = t1.g, cr = t1.b, cav = t1.a;
  if (H + bu < 0.0025) discard;
  vec4 t2 = texture(uTex2, vUV);
  float sheen = t2.r, juB = t2.g, juR = t2.b, flour = t2.a;
  vec3 n = normalize(vN);

  vec2 nuv = vUV * 2.3 + vec2(uSeed, uSeed*0.7);
  float e = 1.0/256.0;
  float m0 = texture(uNoise, nuv).b;
  float mx = texture(uNoise, nuv + vec2(e,0.0)).b;
  float my = texture(uNoise, nuv + vec2(0.0,e)).b;
  vec2 guv = vUV * 0.9 + vec2(uSeed*0.3, uSeed);
  float g0 = texture(uNoise, guv).g;
  float gx = texture(uNoise, guv + vec2(e*2.0,0.0)).g;
  float gy = texture(uNoise, guv + vec2(0.0,e*2.0)).g;
  float bc = smoothstep(0.0008, 0.006, bu);
  // たまったバターの面は平らに近づける
  n = normalize(mix(n, vec3(0.0, 1.0, 0.0), smoothstep(0.004, 0.025, bu) * 0.55));
  float crumbM = smoothstep(0.25, 0.7, cr);
  float flatK = smoothstep(0.55, 0.92, n.y) * (1.0 - bc);
  float fineAmt = mix(0.05, 0.7, uBake*uBake) * (1.0 - crumbM*0.3);
  float softAmt = mix(0.35, 1.6, uBake);
  n = normalize(n + (vec3(m0-mx, 0.0, m0-my) * 9.0 * fineAmt + vec3(g0-gx, 0.0, g0-gy) * 4.0 * softAmt) * flatK);
  // 割れ目の中身：ふわふわの気泡のでこぼこ
  if (crumbM > 0.01) {
    // 細胞の模様にならないよう、なめらかなノイズでふんわりした起伏だけ付ける
    vec2 cuv = vUV * 5.0 + vec2(uSeed*0.3);
    float c0 = texture(uNoise, cuv).g, cx = texture(uNoise, cuv + vec2(e*2.0,0.0)).g, cy = texture(uNoise, cuv + vec2(0.0,e*2.0)).g;
    vec2 cuv2 = vUV * 11.0 + vec2(uSeed*0.5);
    float d0 = texture(uNoise, cuv2).b, dx = texture(uNoise, cuv2 + vec2(e*1.5,0.0)).b, dy = texture(uNoise, cuv2 + vec2(0.0,e*1.5)).b;
    vec2 puv = vUV * 6.0 + vec2(uSeed*0.3);
    float p0 = smoothstep(0.02, 0.2, texture(uNoise, puv).a);
    float px = smoothstep(0.02, 0.2, texture(uNoise, puv + vec2(e*1.5,0.0)).a);
    float py = smoothstep(0.02, 0.2, texture(uNoise, puv + vec2(0.0,e*1.5)).a);
    n = normalize(n + (vec3(c0-cx, 0.0, c0-cy) * 6.0 + vec3(d0-dx, 0.0, d0-dy) * 3.0 + vec3(p0-px, 0.0, p0-py) * 1.6) * crumbM);
  }

  float lowN = tri(vLoc, 1.1, vec2(uSeed*0.37)).r;
  float m0t = tri(vLoc, 2.3, vec2(uSeed, uSeed*0.7)).b;
  float hn = clamp(H / uHmax, 0.0, 1.3);
  float expo = clamp(0.2 + 0.6*hn*max(n.y,0.0) + 0.6*(lowN-0.5) - cav*1.3, 0.0, 1.0);
  float b = uBake * mix(0.6, 1.12, expo) + sheen*0.10*uBake;
  vec3 c0 = vec3(0.87,0.81,0.70), c1 = vec3(0.98,0.89,0.71), c2 = vec3(0.93,0.69,0.37), c3 = vec3(0.70,0.39,0.15);
  vec3 col = b < 0.33 ? mix(c0, c1, b/0.33) : (b < 0.68 ? mix(c1, c2, (b-0.33)/0.35) : mix(c2, c3, clamp((b-0.68)/0.42, 0.0, 1.0)));
  // 焼き色のむら（小さな気泡の焦げ）
  col *= 1.0 - 0.10*uBake*smoothstep(0.58, 0.8, m0t);

  // 打ち粉
  float fl = clamp(flour * (0.55 + 0.9*tri(vLoc, 3.1, vec2(uSeed)).g), 0.0, 1.0) * (1.0 - crumbM) * mix(0.08, 1.0, smoothstep(0.35, 0.8, normalize(vN).y));
  col = mix(col, vec3(0.97,0.96,0.94), fl*0.7);

  // 果汁のしみ
  col = mix(col, vec3(0.50,0.28,0.50), smoothstep(0.0, 1.0, juB)*0.6);
  col = mix(col, vec3(0.88,0.42,0.52), smoothstep(0.0, 1.0, juR)*0.55);

  // 割れ目：ふわふわの金色の中身
  float pore = tri(vLoc, 4.5, vec2(uSeed*0.3)).a;
  float pore2 = tri(vLoc, 9.0, vec2(uSeed*0.6)).a;
  vec3 crumb = vec3(0.99, 0.82, 0.48);
  crumb *= mix(0.76, 1.0, smoothstep(0.02, 0.15, pore)) * mix(0.88, 1.0, smoothstep(0.02, 0.12, pore2));
  crumb = mix(crumb, vec3(1.0, 0.92, 0.68), 0.35*m0t);
  crumb = mix(crumb, vec3(0.98, 0.74, 0.30), sheen*0.45);
  float tear = smoothstep(0.02, 0.3, cr) * (1.0 - smoothstep(0.3, 0.75, cr));
  col = mix(col, col*vec3(0.78,0.66,0.55), tear*0.6);
  col = mix(col, crumb, crumbM);

  // 溶けバター
  vec3 butterCol = mix(vec3(0.95,0.74,0.32), vec3(0.90,0.60,0.16), smoothstep(0.004, 0.03, bu));
  col = mix(col, butterCol, bc*0.72);

  vec3 albedo = toLin(col);
  vec3 V = normalize(uCamPos - vPos);
  float ndl = dot(n, LDIR);
  float wrap = 0.22;
  float diff = clamp((ndl + wrap)/(1.0 + wrap), 0.0, 1.0);
  float ao = 1.0 - 0.6*clamp(cav,0.0,1.0);
  float spot = 1.0 - uSpot.w * (1.0 - smoothstep(uSpot.z*0.35, uSpot.z, length(vPos.xz - uSpot.xy)));
  vec3 lin = albedo * (LCOL * diff * spot * mix(0.8,1.0,ao) + ambient(n) * ao);
  // 生地のやわらかい透け感
  lin += albedo * vec3(1.0,0.55,0.30) * (1.0 - diff) * 0.16 * (1.0 - uBake*0.7) * ao;
  // 割れ目からのほんのり明るさ（湯気の熱）
  lin += albedo * vec3(1.0,0.8,0.5) * crumbM * 0.12 * uGlow;

  vec3 Hh = normalize(LDIR + V);
  float nh = max(dot(n, Hh), 0.0);
  float gloss = mix(22.0, 36.0, uBake);
  float ks = mix(0.07, 0.10, uBake) * (1.0 - fl) + sheen*0.14;
  gloss = mix(gloss, 80.0, bc); ks = mix(ks, 0.42, bc);
  gloss = mix(gloss, 8.0, crumbM); ks = mix(ks, 0.015, crumbM);
  lin += LCOL * ks * pow(nh, gloss) * (gloss + 8.0) / 40.0 * ao * spot;
  float fr = pow(1.0 - max(dot(n, V), 0.0), 4.0);
  lin += vec3(0.75,0.82,0.95) * fr * (0.05 + 0.5*bc) * ao;
  fragColor = vec4(toSRGB(tonemap(lin)), 1.0);
}
`;

  // ---------- 具・器 ----------
  const itemVS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aN;
layout(location=2) in vec2 aUV;
layout(location=3) in float aX;
uniform mat4 uModel;
uniform mat4 uVP;
out vec3 vPos; out vec3 vOP; out vec3 vON; out vec2 vUV; out float vX;
void main(){
  vec4 wp = uModel * vec4(aPos, 1.0);
  vPos = wp.xyz; vOP = aPos; vON = aN; vUV = aUV; vX = aX;
  gl_Position = uVP * wp;
}
`;
  const itemFS = HEAD + LIGHT + `
in vec3 vPos; in vec3 vOP; in vec3 vON; in vec2 vUV; in float vX;
uniform int uKind;
uniform vec3 uColA;
uniform vec3 uColB;
uniform float uBake;
uniform float uMelt;
uniform float uSeed;
uniform float uSurfY;
uniform float uSize;
uniform mat3 uNM;
uniform vec3 uCamPos;
uniform sampler2D uNoise;
uniform float uFade;
out vec4 fragColor;
void main(){
  vec3 on = normalize(vON);
  if (uKind == 5 && !gl_FrontFacing) on = -on;
  vec3 dir = normalize(vOP);
  vec3 col = vec3(1.0); float ks = 0.2; float gloss = 30.0; float sss = 0.0; vec3 sssCol = vec3(1.0,0.4,0.3);
  float aoK = 1.0;
  if (uKind == 0) {
    // ブルーベリー
    float ang = atan(dir.z, dir.x);
    float star = 0.5 + 0.5*cos(ang*5.0);
    float crown = smoothstep(0.86 - 0.07*star, 0.92 - 0.07*star, dir.y);
    float crownRim = smoothstep(0.80 - 0.07*star, 0.86 - 0.07*star, dir.y) * (1.0 - crown);
    float bl = texture(uNoise, vUV*vec2(2.0,1.5) + vec2(uSeed)).g;
    col = mix(vec3(0.13,0.15,0.34), vec3(0.42,0.47,0.63), smoothstep(0.32, 0.72, bl)*0.85);
    col = mix(col, vec3(0.07,0.06,0.12), crown*0.9);
    col = mix(col, vec3(0.30,0.32,0.46), crownRim*0.5);
    col = mix(col, vec3(0.22,0.07,0.22), uBake*0.55);
    ks = mix(0.10, 0.45, uBake); gloss = mix(20.0, 70.0, uBake);
    sss = 0.04; sssCol = vec3(0.4,0.1,0.5);
  } else if (uKind == 1) {
    // ラズベリー（小さな粒のあつまり）
    float th = atan(dir.z, dir.x) / 6.2831853 + 0.5;
    float ph = acos(clamp(dir.y, -1.0, 1.0)) / 3.14159;
    vec2 g = vec2(th*15.0, ph*8.0);
    g.x += 0.5*mod(floor(g.y), 2.0);
    vec2 f = fract(g) - 0.5;
    float d = length(f);
    float dome = 1.0 - smoothstep(0.28, 0.52, d);
    vec3 T = normalize(vec3(-dir.z, 0.0, dir.x) + 1e-4);
    vec3 B = normalize(cross(dir, T));
    on = normalize(on + (T*f.x + B*f.y) * 2.2 * dome);
    col = mix(vec3(0.42,0.03,0.10), vec3(0.86,0.14,0.26), dome);
    float hole = smoothstep(0.82, 0.95, -dir.y);
    col = mix(col, vec3(0.35,0.05,0.08), hole);
    col = mix(col, col*vec3(0.75,0.55,0.6), uBake*0.5);
    ks = 0.45; gloss = 60.0; sss = 0.12; sssCol = vec3(0.9,0.1,0.15);
  } else if (uKind == 2) {
    // アーモンド
    float st = texture(uNoise, vec2(vOP.x*0.35 + uSeed, vOP.z*3.0 + vOP.y*3.0)).b;
    float st2 = texture(uNoise, vec2(vOP.x*0.2, vOP.z*1.2 + vOP.y*1.0 + uSeed)).g;
    col = mix(vec3(0.50,0.29,0.15), vec3(0.68,0.44,0.25), smoothstep(0.3, 0.7, st)*0.8 + 0.2*st2);
    col *= 1.0 - 0.35*uBake;
    ks = 0.12; gloss = 25.0;
  } else if (uKind == 3) {
    // くるみ
    float t = smoothstep(-0.12, 0.04, vX);
    float gr = texture(uNoise, vOP.xz*1.5 + vec2(uSeed)).b;
    col = mix(vec3(0.50,0.33,0.17), vec3(0.84,0.68,0.46), t);
    col *= 0.9 + 0.2*gr;
    col *= 1.0 - 0.3*uBake;
    aoK = mix(0.55, 1.0, t);
    ks = 0.08; gloss = 18.0;
  } else if (uKind == 4) {
    // バター
    col = mix(vec3(1.0,0.86,0.46), vec3(1.0,0.78,0.28), uMelt);
    ks = mix(0.25, 0.7, uMelt); gloss = mix(40.0, 110.0, uMelt);
    sss = 0.3; sssCol = vec3(1.0,0.78,0.3);
  } else if (uKind == 5) {
    // 食べられる花（パンジー）
    float u = vUV.x, r = vUV.y;
    float pi = floor(u*5.0);
    float a = fract(u*5.0);
    bool lower = pi >= 2.0;
    vec3 c = uColA;
    float eye = lower ? (1.0 - smoothstep(0.35, 0.6, r)) : (1.0 - smoothstep(0.18, 0.32, r))*0.6;
    c = mix(c, uColB, eye);
    float whisk = lower ? smoothstep(0.75, 1.0, abs(sin((a-0.5)*3.14159*7.0))) * (1.0 - smoothstep(0.12, 0.42, r)) : 0.0;
    c = mix(c, vec3(0.18,0.06,0.25), whisk*0.85);
    float vein = 0.92 + 0.08*sin(a*60.0 + r*8.0);
    c *= vein;
    c = mix(c, c*1.12, smoothstep(0.75, 1.0, r));
    float center = 1.0 - smoothstep(0.07, 0.12, r);
    c = mix(c, vec3(1.0,0.72,0.12), center);
    c = mix(c, c*vec3(0.85,0.75,0.7), uBake*0.35*smoothstep(0.6,1.0,r));
    col = c; ks = 0.12; gloss = 30.0; sss = 0.35; sssCol = uColA;
  } else {
    // 陶器の器（6:ボウル, 7:小皿）
    float t = vX;
    float rimRange = (uKind == 6) ? 0.5 : 0.52;
    float rim = smoothstep(rimRange-0.10, rimRange-0.06, t) * (1.0 - smoothstep(rimRange+0.04, rimRange+0.08, t));
    float speck = smoothstep(0.80, 0.86, texture(uNoise, vUV*vec2(6.0, 3.0) + vec2(uSeed)).b);
    col = mix(uColA, uColB, rim);
    col *= 1.0 - 0.25*speck;
    float foot = 1.0 - smoothstep(0.08, 0.13, t);
    col = mix(col, vec3(0.80,0.70,0.58), foot);
    float inside = smoothstep(rimRange+0.02, rimRange+0.1, t);
    aoK = mix(1.0, mix(0.62, 1.0, smoothstep(0.0, uSize*0.5, vOP.y)), inside);
    ks = mix(0.55, 0.1, foot); gloss = 110.0;
  }
  vec3 n = normalize(uNM * on);
  vec3 albedo = toLin(col);
  vec3 V = normalize(uCamPos - vPos);
  float ndl = dot(n, LDIR);
  float diff = max(ndl, 0.0);
  float contact = mix(0.55, 1.0, smoothstep(uSurfY - 0.005, uSurfY + uSize*0.7, vPos.y));
  float ao = aoK * contact;
  vec3 lin = albedo * (LCOL * diff * mix(0.75, 1.0, contact) + ambient(n) * ao);
  lin += toLin(sssCol) * sss * (1.0 - diff*0.5) * ao * 0.6;
  vec3 Hh = normalize(LDIR + V);
  lin += LCOL * ks * pow(max(dot(n,Hh),0.0), gloss) * (gloss + 8.0) / 50.0 * ao;
  float fr = pow(1.0 - max(dot(n, V), 0.0), 4.0);
  lin += vec3(0.75,0.82,0.95) * fr * ks * 0.6 * ao;
  fragColor = vec4(toSRGB(tonemap(lin)), uFade);
}
`;

  // ---------- 湯気・粉 ----------
  const partVS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aCol;
layout(location=2) in vec2 aUV;
layout(location=3) in float aA;
uniform mat4 uVP;
out vec2 vUV; out float vA; out vec3 vC;
void main(){ gl_Position = uVP * vec4(aPos, 1.0); vUV = aUV; vA = aA; vC = aCol; }
`;
  const partFS = HEAD + `
in vec2 vUV; in float vA; in vec3 vC;
uniform sampler2D uSprite;
out vec4 fragColor;
void main(){
  float a = texture(uSprite, vUV).a * vA;
  if (a < 0.003) discard;
  fragColor = vec4(vC, a);
}
`;

  return { sceneVS, sceneFS, loafVS, loafFS, itemVS, itemFS, partVS, partFS };
})();
