'use strict';
// =====================================================================
//  Water : たらいの水（WebGL2）
//   ・流体シミュレーション（速度・圧力・渦）
//   ・色水（量 + 色相ベクトル + ミルク）、泡（フォーム）、さざなみ（高さ場）
//   ・水面の描画（底のトタン・光のゆらぎ・色水・ミルク・泡・シャボン玉）
// =====================================================================
window.Water = (function () {
  const api = { ok: false };
  let gl = null, canvas = null;
  let progs = {}, quadBuf = null;
  let vel, dye, aux, rip, pres, divg, curlT, pack;
  let simW = 0, simH = 0, dyeW = 0, dyeH = 0, auxW = 0, auxH = 0, ripW = 0, ripH = 0;
  const RB_W = 64; let rbW = RB_W, rbH = 48, rbData = null, rbFrame = 0;
  let L = null;            // layout (css px)
  let aspect = 1.3;
  let cssW = 1, cssH = 1, dpr = 1;
  let fmt = null;
  const VEL_MAX = 140;     // readback encode range (vel texels / s)
  const pend = { vel: [], dye: [], aux: [], rip: [] };
  const MAXS = 32;
  const splatA = new Float32Array(MAXS * 4), splatB = new Float32Array(MAXS * 4);
  api.pressureIters = 22;

  // ------------------------------------------------------------------ shaders
  const VS = `#version 300 es
in vec2 aPos; uniform vec2 uTexel;
out vec2 vUv; out vec2 vL; out vec2 vR; out vec2 vT; out vec2 vB;
void main(){ vUv=aPos*0.5+0.5; vL=vUv-vec2(uTexel.x,0.); vR=vUv+vec2(uTexel.x,0.);
 vT=vUv+vec2(0.,uTexel.y); vB=vUv-vec2(0.,uTexel.y); gl_Position=vec4(aPos,0.,1.); }`;

  const VS_RECT = `#version 300 es
in vec2 aPos; uniform vec4 uRect; out vec2 vUv;
void main(){ vUv=aPos*0.5+0.5; gl_Position=vec4(mix(uRect.xy,uRect.zw,vUv),0.,1.); }`;

  const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; in vec2 vL; in vec2 vR; in vec2 vT; in vec2 vB; out vec4 o;
float inside(vec2 uv){ vec2 q=(uv-0.5)*2.0; return step(dot(q,q),1.0); }
float softIn(vec2 uv){ vec2 q=(uv-0.5)*2.0; return smoothstep(1.0,0.96,dot(q,q)); }
`;

  const FS_ADVECT = HEAD + `
uniform sampler2D uVel; uniform sampler2D uSrc; uniform vec2 uVelTexel; uniform float uDt; uniform vec4 uDecay; uniform vec4 uMax;
void main(){
  vec2 v = texture(uVel, vUv).xy;
  vec2 c = vUv - uDt * v * uVelTexel;
  vec4 s = texture(uSrc, c) * uDecay * softIn(vUv);
  o = min(s, uMax);
}`;

  const FS_CURL = HEAD + `
uniform sampler2D uVel;
void main(){
  float l = texture(uVel, vL).y, r = texture(uVel, vR).y, t = texture(uVel, vT).x, b = texture(uVel, vB).x;
  o = vec4(0.5*((r-l)-(t-b)),0.,0.,1.);
}`;

  const FS_VORT = HEAD + `
uniform sampler2D uVel; uniform sampler2D uCurl; uniform float uCurlK; uniform float uDt;
void main(){
  float l = texture(uCurl, vL).x, r = texture(uCurl, vR).x, t = texture(uCurl, vT).x, b = texture(uCurl, vB).x, c = texture(uCurl, vUv).x;
  vec2 f = 0.5*vec2(abs(t)-abs(b), abs(r)-abs(l));
  f /= length(f) + 0.0001; f *= uCurlK * c; f.y *= -1.0;
  vec2 v = texture(uVel, vUv).xy + f*uDt;
  v = clamp(v, vec2(-400.0), vec2(400.0));
  o = vec4(v, 0., 1.);
}`;

  const FS_DIV = HEAD + `
uniform sampler2D uVel;
void main(){
  vec2 C = texture(uVel, vUv).xy;
  float l = texture(uVel, vL).x, r = texture(uVel, vR).x, t = texture(uVel, vT).y, b = texture(uVel, vB).y;
  if (inside(vL) < 0.5) l = -C.x; if (inside(vR) < 0.5) r = -C.x;
  if (inside(vT) < 0.5) t = -C.y; if (inside(vB) < 0.5) b = -C.y;
  o = vec4(0.5*(r-l+t-b),0.,0.,1.);
}`;

  const FS_PRES = HEAD + `
uniform sampler2D uP; uniform sampler2D uDiv;
void main(){
  float C = texture(uP, vUv).x;
  float l = texture(uP, vL).x, r = texture(uP, vR).x, t = texture(uP, vT).x, b = texture(uP, vB).x;
  if (inside(vL) < 0.5) l = C; if (inside(vR) < 0.5) r = C;
  if (inside(vT) < 0.5) t = C; if (inside(vB) < 0.5) b = C;
  o = vec4((l+r+t+b - texture(uDiv, vUv).x)*0.25,0.,0.,1.);
}`;

  const FS_GRAD = HEAD + `
uniform sampler2D uP; uniform sampler2D uVel;
void main(){
  float C = texture(uP, vUv).x;
  float l = texture(uP, vL).x, r = texture(uP, vR).x, t = texture(uP, vT).x, b = texture(uP, vB).x;
  if (inside(vL) < 0.5) l = C; if (inside(vR) < 0.5) r = C;
  if (inside(vT) < 0.5) t = C; if (inside(vB) < 0.5) b = C;
  vec2 v = texture(uVel, vUv).xy - vec2(r-l, t-b)*0.5;
  o = vec4(v*softIn(vUv),0.,1.);
}`;

  const FS_SCALE = HEAD + `
uniform sampler2D uSrc; uniform float uK;
void main(){ o = texture(uSrc, vUv)*uK; }`;

  const FS_COPY = HEAD + `
uniform sampler2D uSrc;
void main(){ o = texture(uSrc, vUv); }`;

  // type: 0 gauss add / 1 rainbow ring (dye) / 2 radial vel / 3 swirl vel / 4 rainbow burst (dye)
  //       5 ring add / 6 multiply-remove (foam) / 7 directional push (vel, falloff wider)
  const FS_SPLAT = HEAD + `
uniform sampler2D uTarget; uniform int uCount; uniform vec4 uA[${MAXS}]; uniform vec4 uB[${MAXS}];
uniform float uAspect; uniform int uMode;
void main(){
  vec4 base = texture(uTarget, vUv);
  for (int i=0;i<${MAXS};i++){
    if (i >= uCount) break;
    vec4 A = uA[i]; vec4 B = uB[i];
    vec2 d = vUv - A.xy; d.x *= uAspect;
    float r = A.z; int t = int(A.w + 0.5);
    float d2 = dot(d,d);
    if (d2 > r*r*9.0 + 0.02) continue;
    if (t == 0) {
      base += B * exp(-d2/(r*r));
    } else if (t == 1) {
      float dist = sqrt(d2); float w = B.z;
      float g = exp(-pow((dist - r)/w, 2.0));
      float ang = atan(d.y, d.x) + B.y;
      base += vec4(B.x, B.x*cos(ang), B.x*sin(ang), B.w) * g;
    } else if (t == 2) {
      float dist = sqrt(d2) + 1e-5;
      float g = exp(-d2/(r*r)) * (dist/r);
      base.xy += (d/dist) * B.x * g;
    } else if (t == 3) {
      float dist = sqrt(d2) + 1e-5;
      float g = exp(-d2/(r*r)) * (dist/r);
      base.xy += vec2(-d.y, d.x)/dist * B.x * g;
    } else if (t == 4) {
      float g = exp(-d2/(r*r));
      float ang = atan(d.y, d.x);
      float petal = 0.55 + 0.45*cos(ang*B.z);
      float h = ang + B.y;
      base += vec4(B.x, B.x*cos(h), B.x*sin(h), B.w) * g * petal;
    } else if (t == 5) {
      float dist = sqrt(d2); float w = r*0.22 + 0.004;
      base += B * exp(-pow((dist - r)/w, 2.0));
    } else if (t == 6) {
      base *= 1.0 - B * exp(-d2/(r*r));
    } else if (t == 7) {
      base.xy += B.xy * exp(-d2/(r*r));
    }
  }
  if (uMode == 1) {
    base.r = max(base.r, 0.0);
    float k = min(1.0, 4.0/max(base.r, 1e-4));
    base.rgb *= k;
    base.a = clamp(base.a, 0.0, 1.3);
  } else if (uMode == 2) {
    base = clamp(base, vec4(0.0), vec4(3.0));
  }
  o = base;
}`;

  const FS_RIPPLE = HEAD + `
uniform sampler2D uR; uniform float uDamp;
void main(){
  vec2 c = texture(uR, vUv).xy;
  float n = texture(uR, vL).x + texture(uR, vR).x + texture(uR, vT).x + texture(uR, vB).x;
  float h = (n*0.5 - c.y) * uDamp;
  h *= softIn(vUv);
  o = vec4(clamp(h,-4.0,4.0), c.x, 0., 1.);
}`;

  const FS_PACK = HEAD + `
uniform sampler2D uVel; uniform sampler2D uAux; uniform sampler2D uDye; uniform float uVmax;
void main(){
  vec2 v = texture(uVel, vUv).xy;
  float f = texture(uAux, vUv).r;
  float a = texture(uDye, vUv).r;
  o = vec4(clamp(v/uVmax*0.5+0.5, 0.0, 1.0), clamp(f*0.5, 0.0, 1.0), clamp(a*0.25, 0.0, 1.0));
}`;

  // ------------------------------------------------------------------ display
  const FS_DISPLAY = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform sampler2D uDye; uniform sampler2D uAux; uniform sampler2D uRip;
uniform vec2 uRipTexel; uniform vec2 uAuxTexel;
uniform float uAspect; uniform float uTime; uniform float uMilk; uniform float uClear; uniform float uEdge;
uniform vec4 uMilkF; uniform vec4 uRim;
uniform vec4 uBA[20]; uniform vec4 uBB[20]; uniform int uBN;

float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3 += dot(p3, p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  float a=hash12(i), b=hash12(i+vec2(1,0)), c=hash12(i+vec2(0,1)), d=hash12(i+vec2(1,1));
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=p*2.03+vec2(1.7,9.2); a*=.5;} return s/0.875; }
vec3 hue(float h){ vec3 c = clamp(abs(mod(h*6.0 + vec3(0.,4.,2.), 6.0) - 3.0) - 1.0, 0., 1.); return c*c*(3.-2.*c); }

void voro(vec2 x, float t, out float f1, out float f2, out vec2 cid, out vec2 cpos){
  vec2 n = floor(x), f = fract(x);
  f1 = 8.; f2 = 8.; cid = n; cpos = x;
  for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++){
    vec2 g = vec2(float(i),float(j));
    vec2 h = hash22(n+g);
    vec2 r = g + 0.5 + 0.36*sin(t*(0.35+h.yx*0.5) + 6.2831*h) - f;
    float d = dot(r,r);
    if (d < f1) { f2 = f1; f1 = d; cid = n+g; cpos = x + r; } else if (d < f2) { f2 = d; }
  }
  f1 = sqrt(f1); f2 = sqrt(f2);
}

// トタンのたらいの底
vec3 tubBottom(vec2 P){
  vec2 c = vec2(0.5*uAspect, 0.53);
  vec2 q = (P - c);
  float r = length(q*vec2(1.0, 1.08));
  float ang = atan(q.y, q.x);
  vec3 col = vec3(0.84, 0.845, 0.83);
  // 亜鉛の結晶模様（スパングル）
  float f1,f2; vec2 id, cp;
  voro(P*7.0 + 11.0, 0.0, f1, f2, id, cp);
  float sp = hash12(id);
  col *= 0.965 + 0.05*sp;
  col *= 1.0 - 0.015*smoothstep(0.04, 0.0, f2-f1);
  // ろくろの細い輪
  col *= 0.975 + 0.025*sin(r*420.0 + vnoise(vec2(ang*30.0, r*6.0))*2.0);
  // 押し出しの同心の段
  float rr = r*6.5;
  float rdg = sin(rr*6.2831);
  float edge = smoothstep(0.75, 1.0, abs(rdg));
  col *= 1.0 + 0.06*rdg*step(r, 0.45)*0.6 + 0.05*edge*step(r,0.45);
  // まんなかの小さなくぼみ
  col *= 1.0 + 0.06*smoothstep(0.08, 0.06, r) - 0.05*smoothstep(0.06, 0.03, r);
  // 左上からの光
  col *= 0.93 + 0.12*clamp(dot(normalize(vec2(-0.6, 0.8)), q)*1.5 + 0.5, 0.0, 1.0);
  return col;
}

float ridge(vec2 p){ float n = vnoise(p)*0.62 + vnoise(p*2.07 + 3.3)*0.38; return 1.0 - abs(n*2.0 - 1.0); }
float caustic(vec2 P, float t){
  vec2 w = vec2(vnoise(P*2.6 + t*0.10), vnoise(P*2.6 + vec2(7.1, 2.3) - t*0.09)) - 0.5;
  vec2 q = P*7.5 + w*1.4;
  float a = ridge(q + vec2(t*0.22, t*0.16));
  float b = ridge(q*1.37 + vec2(-t*0.19, t*0.25) + 4.0);
  return pow(a, 18.0)*0.7 + pow(b, 18.0)*0.5 + pow(a*b, 9.0)*0.9;
}

// 泡（フォーム）の1層
void foamLayer(vec2 P, float scale, float t, float th0, float thR, float brA, float brB, inout vec3 col, vec3 tint, out float cover){
  vec2 x = P*scale;
  float f1,f2; vec2 id,cp;
  voro(x, t, f1,f2,id,cp);
  vec2 cuv = vec2(cp.x/scale/uAspect, cp.y/scale);
  float fc = texture(uAux, cuv).r;
  float rnd = hash12(id);
  float th = th0 + thR*rnd;
  float pres = smoothstep(th, th + 0.10, fc);
  float br = brA + brB*hash12(id + 3.7);
  float qd = f1 / br;
  float inB = smoothstep(1.0, 0.88, qd) * pres;
  cover = inB;
  if (inB <= 0.0) return;
  vec2 rel = (x - cp)/br;
  float nz = sqrt(max(0.0, 1.0 - dot(rel,rel)));
  vec3 n3 = normalize(vec3(rel, nz + 0.35));
  float lit = dot(n3, normalize(vec3(-0.45, 0.55, 0.7)));
  vec3 bc = vec3(1.0, 0.995, 0.99) * (0.96 + 0.07*lit);
  bc = mix(bc, vec3(0.90, 0.92, 0.96), smoothstep(0.82, 1.0, qd)*0.25);
  bc += (hue(rnd + qd*0.6 + t*0.03) - 0.45) * 0.07 * smoothstep(0.6, 0.95, qd);
  float spec = smoothstep(0.26, 0.04, length(rel - vec2(-0.36, 0.40)));
  bc += spec*0.45;
  bc *= tint;
  float a = inB * mix(0.38, 0.97, smoothstep(0.35, 0.97, qd));
  col = mix(col, bc, a);
}

void main(){
  vec2 uv = vUv;
  vec2 q = (uv - 0.5)*2.0; float e = length(q);
  vec2 rq = (uv - uRim.xy)/uRim.zw; float er = length(rq);
  float mask = smoothstep(1.0, 1.0-uEdge, e) * smoothstep(1.0, 1.0-uEdge*1.1, er);
  if (mask <= 0.0) { o = vec4(0.0); return; }
  vec2 P = vec2(uv.x*uAspect, uv.y);
  float t = uTime;

  // ---- 水面の傾き
  float hL = texture(uRip, uv - vec2(uRipTexel.x,0.)).x, hR = texture(uRip, uv + vec2(uRipTexel.x,0.)).x;
  float hB = texture(uRip, uv - vec2(0.,uRipTexel.y)).x, hT = texture(uRip, uv + vec2(0.,uRipTexel.y)).x;
  vec2 n = vec2(hL - hR, hB - hT) * 1.6;
  vec2 wv = vec2(vnoise(P*8.0 + vec2(t*0.35, t*0.22)), vnoise(P*8.0 + vec2(-t*0.27, t*0.31) + 5.3)) - 0.5;
  n += wv * 0.10;

  // ---- 色水
  vec4 dye = texture(uDye, uv + n*0.004);
  float dm = length(P - uMilkF.xy);
  float fr = 1.0;
  if (uMilkF.z < 2.5) fr = smoothstep(uMilkF.z + uMilkF.w, uMilkF.z - uMilkF.w, dm + (fbm(P*5.0 + t*0.1) - 0.5)*uMilkF.w*1.8);
  float milk = clamp(uMilk*fr + dye.a*0.85, 0.0, 0.94);
  float clr = 1.0 - milk;

  // ---- 底
  vec2 Pb = P + n*0.05*clr;
  vec3 bottom = tubBottom(Pb);
  if (uClear*clr > 0.02) {
    float ca = caustic(Pb, t);
    bottom += vec3(1.0, 0.97, 0.88) * ca * 0.26 * uClear * clr;
  }
  vec3 col = bottom * vec3(0.86, 0.96, 0.97) + vec3(0.03, 0.06, 0.065);
  col *= 1.0 - 0.22*smoothstep(0.62, 1.0, e);

  float a = max(dye.r, 0.0);
  vec2 hv = dye.gb;
  float hl = length(hv);
  float coh = clamp(hl/max(a, 1e-4), 0.0, 1.0);
  float ang = hl > 1e-5 ? atan(hv.y, hv.x) : 0.0;
  float sh = fbm(P*3.2 + vec2(t*0.07, -t*0.05) + a*0.6);
  ang += (1.0 - coh) * (sh - 0.5) * 10.0;
  float sat = mix(0.62, 1.0, coh);
  vec3 dc = mix(vec3(1.0), hue(ang/6.2831853), sat);
  float cov = 1.0 - exp(-a*1.7);
  vec3 tinted = col * mix(vec3(1.0), dc*1.05, cov*0.92) + dc*cov*0.10;
  vec3 milkCol = vec3(0.975, 0.955, 0.94) * (1.0 - 0.10*smoothstep(0.6, 1.0, e));
  vec3 pastel = mix(vec3(1.0), dc, 0.32);
  vec3 milky = milkCol * mix(vec3(1.0), pastel, min(1.0, cov*0.85));
  col = mix(tinted, milky, milk);

  // ---- 泡（フォーム）
  float fC = texture(uAux, uv).r;
  float foamA = 0.0;
  vec3 ftint = mix(vec3(1.0), mix(vec3(1.0), dc, 0.18), cov*0.45);
  // 泡の影（左上からの光 → 右下へ影）
  float fS = texture(uAux, uv + vec2(-0.010/uAspect, 0.013)).r;
  col *= 1.0 - 0.08*smoothstep(0.6, 1.6, fS) * (1.0 - smoothstep(0.3, 1.0, fC));
  if (fC > 0.004 || fS > 0.004) {
    // こんもりした厚い泡の地
    float fx1 = texture(uAux, uv + vec2(uAuxTexel.x*3.0, 0.)).r, fx0 = texture(uAux, uv - vec2(uAuxTexel.x*3.0, 0.)).r;
    float fy1 = texture(uAux, uv + vec2(0., uAuxTexel.y*3.0)).r, fy0 = texture(uAux, uv - vec2(0., uAuxTexel.y*3.0)).r;
    vec2 g = vec2(fx1 - fx0, fy1 - fy0);
    float heap = clamp(1.0 + dot(g, vec2(-0.55, 0.75))*0.6, 0.91, 1.08);
    float fill = smoothstep(0.62, 1.15, fC);
    vec3 cream = vec3(0.99, 0.985, 0.98) * heap * ftint;
    // 細かい泡の目
    float f1,f2; vec2 id,cp;
    voro(P*90.0, t*0.2, f1,f2,id,cp);
    cream *= 0.955 + 0.045*smoothstep(0.0, 0.22, f2-f1);
    col = mix(col, cream, fill);
    float c1, c2;
    foamLayer(P, 64.0, t*0.35, 0.34, 0.46, 0.42, 0.16, col, ftint*mix(1.0, heap, 0.6), c1);
    foamLayer(P, 30.0, t*0.25, 0.50, 0.65, 0.40, 0.18, col, ftint*mix(1.0, heap, 0.8), c2);
    foamA = max(fill, max(c1, c2));
  }

  // ---- 光の映りこみ
  vec2 rp = P + n*0.22;
  vec2 lc = vec2(0.30*uAspect, 0.80);
  float glow = exp(-dot((rp - lc)*vec2(1.0, 1.6), (rp - lc)*vec2(1.0, 1.6))*28.0);
  col += vec3(1.0, 0.97, 0.90) * glow * 0.13 * (1.0 - foamA);
  vec3 N = normalize(vec3(n*2.2, 1.0));
  float glint = pow(max(0.0, dot(N, normalize(vec3(-0.35, 0.45, 1.0)))), 90.0);
  col += vec3(1.0, 0.98, 0.92) * glint * 0.35 * (1.0 - foamA) * (0.5 + 0.5*clr);

  // ---- 縁：壁の影と水ぎわの光
  col *= 1.0 - 0.16*smoothstep(0.75, 1.0, e)*smoothstep(-0.1, 0.9, q.y);
  col += vec3(1.0, 0.98, 0.95) * 0.20 * smoothstep(0.955, 0.995, e) * (1.0 - foamA*0.7);

  // ---- シャボン玉
  for (int i = 0; i < 20; i++) {
    if (i >= uBN) break;
    vec4 A = uBA[i]; vec4 B = uBB[i];
    vec2 d = P - A.xy; float r = A.z;
    float dist = length(d);
    if (dist > r*1.35) continue;
    float an = atan(d.y, d.x);
    float rr = r * (1.0 + 0.025*sin(an*3.0 + t*3.1 + A.w*10.0) + 0.015*sin(an*5.0 - t*4.3));
    float x = dist/rr;
    // 右下に落ちる薄い影
    vec2 ds = d - vec2(0.16, -0.20)*r;
    float xs = length(ds)/rr;
    col *= 1.0 - 0.12*smoothstep(1.12, 0.80, xs)*smoothstep(0.92, 1.03, x)*B.w;
    if (x > 1.03) continue;
    float nz = sqrt(max(0.0, 1.0 - x*x));
    vec2 lp = d/rr;
    float sw = fbm(lp*2.0 + vec2(A.w*7.0 + t*0.13, t*0.10));
    float swirl = fbm(vec2(an*1.3 + sw*2.5 + t*0.35 + A.w*5.0, x*2.4 - t*0.22));
    float thick = mix(260.0, 700.0, x*x) * (1.0 - 0.85*B.x*(1.0 - x*x)) + (swirl - 0.5)*(420.0 + 260.0*x*x) + sin(an*2.0 + t*0.7 + A.w*6.0)*110.0*x*x;
    thick = max(thick, 0.0);
    float cosT = mix(1.0, 0.55, x*x);
    vec3 film = 0.5 - 0.5*cos(12.566*1.33*thick*cosT/vec3(650.0, 532.0, 450.0));
    film *= smoothstep(25.0, 160.0, thick);
    float F = 0.07 + 0.93*pow(1.0 - nz, 3.5);
    float hole = 1.0, fringe = 0.0;
    if (B.y >= 0.0) {
      vec2 hc = vec2(cos(B.z), sin(B.z))*r*0.5;
      float hr = B.y * r * 2.5;
      float hd = length(d - hc);
      hole = smoothstep(hr - 0.003, hr + 0.003, hd);
      fringe = smoothstep(0.010, 0.0, abs(hd - hr)) * (1.0 - B.y) * step(x, 1.0);
    }
    vec2 hl1 = lp - vec2(-0.36, 0.40);
    float s1 = smoothstep(0.26, 0.10, length(hl1*vec2(1.0, 1.45)));
    float s2 = smoothstep(0.10, 0.0, length(lp - vec2(0.44, -0.40)));
    float ring = smoothstep(0.045, 0.0, abs(x - 0.985));
    vec3 fv = clamp((film - dot(film, vec3(0.3333)))*2.2 + 0.55, 0.0, 1.0);
    fv = mix(fv, film, 0.3);
    vec3 bcol = mix(col, fv, 0.10 + 0.55*F) + film*0.10*F + vec3(1.0)*(s1*0.70 + s2*0.40);
    bcol *= 1.0 - 0.14*smoothstep(0.05, 0.0, abs(x - 0.955));
    bcol += vec3(0.20)*ring;
    float aa = B.w * hole * smoothstep(1.03, 0.995, x);
    col = mix(col, bcol, aa);
    col += vec3(0.85, 0.92, 1.0)*fringe*B.w*0.7;
  }

  col = clamp(col, 0.0, 1.0);
  o = vec4(col*mask, mask);
}`;

  // ------------------------------------------------------------------ GL helpers
  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      console.error('shader error', log, src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n').slice(0, 4000));
      throw new Error('shader');
    }
    return s;
  }
  function program(vsSrc, fsSrc) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(p)); throw new Error('link'); }
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      const name = info.name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(p, info.name);
    }
    return { p, u };
  }

  function makeTex(w, h, f, filter, data) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, f.internal, w, h, 0, f.format, f.type, data || null);
    return t;
  }
  function makeFBO(w, h, f, filter) {
    const tex = makeTex(w, h, f, filter);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return {
      tex, fbo, w, h, texel: [1 / w, 1 / h],
      bind(unit) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); return unit; },
      dispose() { gl.deleteTexture(tex); gl.deleteFramebuffer(fbo); }
    };
  }
  function makeDouble(w, h, f, filter) {
    let a = makeFBO(w, h, f, filter), b = makeFBO(w, h, f, filter);
    return {
      get read() { return a; }, get write() { return b; },
      swap() { const t = a; a = b; b = t; },
      w, h, texel: [1 / w, 1 / h],
      dispose() { a.dispose(); b.dispose(); }
    };
  }
  function fboComplete(f) {
    try {
      const t = makeFBO(4, 4, f, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      t.dispose();
      return ok;
    } catch (e) { return false; }
  }

  function draw(target, w, h) {
    if (target) { gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo); gl.viewport(0, 0, target.w, target.h); }
    else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  function use(pr, texel) {
    gl.useProgram(pr.p);
    if (pr.u.uTexel && texel) gl.uniform2f(pr.u.uTexel, texel[0], texel[1]);
    return pr.u;
  }

  // ------------------------------------------------------------------ init
  api.init = function (cv) {
    canvas = cv;
    try {
      gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    } catch (e) { gl = null; }
    if (!gl) return false;
    gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');
    const cands = [
      { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT },
      { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT },
    ];
    for (const c of cands) { if (fboComplete(c)) { fmt = c; break; } }
    if (!fmt) { gl = null; return false; }
    try {
      progs.advect = program(VS, FS_ADVECT);
      progs.curl = program(VS, FS_CURL);
      progs.vort = program(VS, FS_VORT);
      progs.div = program(VS, FS_DIV);
      progs.pres = program(VS, FS_PRES);
      progs.grad = program(VS, FS_GRAD);
      progs.scale = program(VS, FS_SCALE);
      progs.copy = program(VS, FS_COPY);
      progs.splat = program(VS, FS_SPLAT);
      progs.ripple = program(VS, FS_RIPPLE);
      progs.pack = program(VS, FS_PACK);
      progs.display = program(VS_RECT, FS_DISPLAY);
    } catch (e) { console.error(e); gl = null; return false; }
    quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); api.ok = false; }, false);
    api.ok = true;
    return true;
  };

  // ------------------------------------------------------------------ layout
  // lay = { W, H, dpr, water:{cx,cy,ax,ay}, rim:{cx,cy,ax,ay} }
  api.setLayout = function (lay) {
    if (!gl) return;
    L = lay;
    cssW = lay.W; cssH = lay.H; dpr = lay.dpr;
    canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
    canvas.style.width = cssW + 'px'; canvas.style.height = cssH + 'px';
    aspect = lay.water.ax / lay.water.ay;
    const q = lay.quality || 1;
    const nsH = Math.round(128 * q), ndH = Math.round(520 * q), naH = Math.round(300 * q), nrH = Math.round(230 * q);
    const nsW = Math.round(nsH * aspect), ndW = Math.round(ndH * aspect), naW = Math.round(naH * aspect), nrW = Math.round(nrH * aspect);
    const old = { vel, dye, aux, rip };
    const same = vel && simW === nsW && simH === nsH && dyeW === ndW && dyeH === ndH;
    if (same) return;
    simW = nsW; simH = nsH; dyeW = ndW; dyeH = ndH; auxW = naW; auxH = naH; ripW = nrW; ripH = nrH;
    vel = makeDouble(simW, simH, fmt, gl.LINEAR);
    dye = makeDouble(dyeW, dyeH, fmt, gl.LINEAR);
    aux = makeDouble(auxW, auxH, fmt, gl.LINEAR);
    rip = makeDouble(ripW, ripH, fmt, gl.LINEAR);
    pres = makeDouble(simW, simH, fmt, gl.NEAREST);
    if (divg) { divg.dispose(); curlT.dispose(); pack.dispose(); }
    divg = makeFBO(simW, simH, fmt, gl.NEAREST);
    curlT = makeFBO(simW, simH, fmt, gl.NEAREST);
    rbW = RB_W; rbH = Math.max(8, Math.round(RB_W / aspect));
    pack = makeFBO(rbW, rbH, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }, gl.LINEAR);
    rbData = new Uint8Array(rbW * rbH * 4);
    // 以前の状態をうつしかえる（同じだ円の中なので uv はそのまま対応）
    if (old.vel) {
      blit(old.vel.read, vel.read); blit(old.dye.read, dye.read); blit(old.aux.read, aux.read);
      old.vel.dispose(); old.dye.dispose(); old.aux.dispose(); old.rip.dispose();
    }
  };
  function blit(src, dst) {
    const u = use(progs.copy, dst.texel);
    gl.uniform1i(u.uSrc, src.bind(0));
    draw(dst);
  }

  // ------------------------------------------------------------------ coords
  function toU(x) { return (x - (L.water.cx - L.water.ax)) / (2 * L.water.ax); }
  function toV(y) { return 1 - (y - (L.water.cy - L.water.ay)) / (2 * L.water.ay); }
  function toPhys(r) { return r / (2 * L.water.ay); }
  api.phys = toPhys;
  api.pxToVel = function (vx, vy) { const k = simH / (2 * L.water.ay); return [vx * k, -vy * k]; };

  // target: 'vel'|'dye'|'aux'|'rip'; x,y,r in css px
  api.splat = function (target, x, y, r, type, a, b, c, d) {
    if (!gl || !L) return;
    const list = pend[target];
    if (list.length > 200) return;
    list.push(toU(x), toV(y), toPhys(r), type, a || 0, b || 0, c || 0, d || 0);
  };
  // 速度の追加（px/s）
  api.push = function (x, y, r, vx, vy) {
    if (!L) return;
    const v = api.pxToVel(vx, vy);
    api.splat('vel', x, y, r, 7, v[0], v[1], 0, 0);
  };

  function flush(target, dbl, mode) {
    const list = pend[target];
    if (!list.length) return;
    let i = 0;
    while (i < list.length) {
      const n = Math.min(MAXS, (list.length - i) / 8);
      for (let k = 0; k < n; k++) {
        const o = i + k * 8;
        splatA[k * 4] = list[o]; splatA[k * 4 + 1] = list[o + 1]; splatA[k * 4 + 2] = list[o + 2]; splatA[k * 4 + 3] = list[o + 3];
        splatB[k * 4] = list[o + 4]; splatB[k * 4 + 1] = list[o + 5]; splatB[k * 4 + 2] = list[o + 6]; splatB[k * 4 + 3] = list[o + 7];
      }
      const u = use(progs.splat, dbl.texel);
      gl.uniform1i(u.uTarget, dbl.read.bind(0));
      gl.uniform1i(u.uCount, n);
      gl.uniform4fv(u.uA, splatA);
      gl.uniform4fv(u.uB, splatB);
      gl.uniform1f(u.uAspect, aspect);
      gl.uniform1i(u.uMode, mode);
      draw(dbl.write); dbl.swap();
      i += n * 8;
    }
    list.length = 0;
  }

  // ------------------------------------------------------------------ step
  let frame = 0;
  api.params = { curl: 16, velDecay: 0.35, dyeDecay: 0.011, milkDecay: 0.004, foamDecay: 0.03, ripDamp: 0.986 };
  api.step = function (dt) {
    if (!gl || !L || !api.ok) return;
    frame++;
    const P = api.params;
    flush('vel', vel, 0);
    flush('dye', dye, 1);
    flush('aux', aux, 2);
    flush('rip', rip, 3);

    let u;
    u = use(progs.curl, vel.texel); gl.uniform1i(u.uVel, vel.read.bind(0)); draw(curlT);
    u = use(progs.vort, vel.texel);
    gl.uniform1i(u.uVel, vel.read.bind(0)); gl.uniform1i(u.uCurl, curlT.bind(1));
    gl.uniform1f(u.uCurlK, P.curl); gl.uniform1f(u.uDt, dt);
    draw(vel.write); vel.swap();

    u = use(progs.div, vel.texel); gl.uniform1i(u.uVel, vel.read.bind(0)); draw(divg);
    u = use(progs.scale, pres.texel); gl.uniform1i(u.uSrc, pres.read.bind(0)); gl.uniform1f(u.uK, 0.8); draw(pres.write); pres.swap();
    u = use(progs.pres, pres.texel); gl.uniform1i(u.uDiv, divg.bind(1));
    for (let i = 0; i < api.pressureIters; i++) { gl.uniform1i(u.uP, pres.read.bind(0)); draw(pres.write); pres.swap(); }
    u = use(progs.grad, vel.texel); gl.uniform1i(u.uP, pres.read.bind(0)); gl.uniform1i(u.uVel, vel.read.bind(1)); draw(vel.write); vel.swap();

    // advect
    u = use(progs.advect, vel.texel);
    gl.uniform2f(u.uVelTexel, vel.texel[0], vel.texel[1]); gl.uniform1f(u.uDt, dt);
    const kv = Math.exp(-P.velDecay * dt);
    gl.uniform1i(u.uVel, vel.read.bind(0)); gl.uniform1i(u.uSrc, vel.read.bind(0));
    gl.uniform4f(u.uDecay, kv, kv, 1, 1); gl.uniform4f(u.uMax, 1e4, 1e4, 1e4, 1e4);
    draw(vel.write); vel.swap();
    const kd = Math.exp(-P.dyeDecay * dt), km = Math.exp(-P.milkDecay * dt);
    gl.uniform1i(u.uVel, vel.read.bind(0)); gl.uniform1i(u.uSrc, dye.read.bind(1));
    gl.uniform4f(u.uDecay, kd, kd, kd, km); gl.uniform4f(u.uMax, 4, 4, 4, 1.3);
    draw(dye.write); dye.swap();
    const kf = Math.exp(-P.foamDecay * dt);
    gl.uniform1i(u.uSrc, aux.read.bind(1));
    gl.uniform4f(u.uDecay, kf, kf, kf, kf); gl.uniform4f(u.uMax, 3, 3, 3, 3);
    draw(aux.write); aux.swap();

    // ripples
    u = use(progs.ripple, rip.texel);
    gl.uniform1i(u.uR, rip.read.bind(0)); gl.uniform1f(u.uDamp, P.ripDamp);
    draw(rip.write); rip.swap();

    if (frame % 2 === 0) readback();
  };

  // GPU を待たせないように、PBO + fence で非同期に読み戻す
  let pbo = null, fence = null, pendN = 0;
  function readback() {
    if (fence) {
      pendN++;
      const st = gl.clientWaitSync(fence, 0, 0);
      if (st === gl.TIMEOUT_EXPIRED && pendN < 12) return;
      gl.deleteSync(fence); fence = null; pendN = 0;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
      try { gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, rbData); rbFrame++; } catch (e) { }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    }
    const u = use(progs.pack, pack.texel);
    gl.uniform1i(u.uVel, vel.read.bind(0)); gl.uniform1i(u.uAux, aux.read.bind(1)); gl.uniform1i(u.uDye, dye.read.bind(2));
    gl.uniform1f(u.uVmax, VEL_MAX);
    draw(pack);
    if (!pbo || pbo._n !== rbData.length) {
      if (pbo) gl.deleteBuffer(pbo);
      pbo = gl.createBuffer(); pbo._n = rbData.length;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, rbData.length, gl.STREAM_READ);
    } else gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
    gl.readPixels(0, 0, rbW, rbH, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
  }

  // 速度（px/s）と泡の量をサンプル
  const out = { vx: 0, vy: 0, foam: 0, dye: 0 };
  api.sample = function (x, y) {
    out.vx = 0; out.vy = 0; out.foam = 0; out.dye = 0;
    if (!rbData || !L || !rbFrame) return out;
    const u = toU(x), v = toV(y);
    const fx = Math.max(0, Math.min(rbW - 1.001, u * rbW - 0.5)), fy = Math.max(0, Math.min(rbH - 1.001, v * rbH - 0.5));
    const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    const i00 = (iy * rbW + ix) * 4, i10 = i00 + 4, i01 = i00 + rbW * 4, i11 = i01 + 4;
    const d = rbData;
    const bl = (c) => (d[i00 + c] * (1 - tx) + d[i10 + c] * tx) * (1 - ty) + (d[i01 + c] * (1 - tx) + d[i11 + c] * tx) * ty;
    const k = (2 * L.water.ay) / simH;
    out.vx = (bl(0) / 255 - 0.5) * 2 * VEL_MAX * k;
    out.vy = -(bl(1) / 255 - 0.5) * 2 * VEL_MAX * k;
    out.foam = bl(2) / 255 * 2;
    out.dye = bl(3) / 255 * 4;
    return out;
  };
  api.meanFoam = function () {
    if (!rbData || !rbFrame) return 0;
    let s = 0, n = 0;
    for (let j = 0; j < rbH; j++) for (let i = 0; i < rbW; i++) {
      const qx = ((i + 0.5) / rbW - 0.5) * 2, qy = ((j + 0.5) / rbH - 0.5) * 2;
      if (qx * qx + qy * qy > 0.9) continue;
      s += rbData[(j * rbW + i) * 4 + 2] / 255 * 2; n++;
    }
    return n ? s / n : 0;
  };

  // ------------------------------------------------------------------ render
  const bA = new Float32Array(80), bB = new Float32Array(80);
  // p = { time, milk, clear, milkFront:{x,y,r,soft}(css px), bubbles:[{x,y,r,seed,thin,pop,popAng,alpha}] }
  api.render = function (p) {
    if (!gl || !L || !api.ok) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const w = L.water;
    const x0 = (w.cx - w.ax) / cssW * 2 - 1, x1 = (w.cx + w.ax) / cssW * 2 - 1;
    const y0 = 1 - (w.cy + w.ay) / cssH * 2, y1 = 1 - (w.cy - w.ay) / cssH * 2;
    const u = use(progs.display);
    gl.uniform4f(u.uRect, x0, y0, x1, y1);
    gl.uniform1i(u.uDye, dye.read.bind(0)); gl.uniform1i(u.uAux, aux.read.bind(1)); gl.uniform1i(u.uRip, rip.read.bind(2));
    gl.uniform2f(u.uRipTexel, rip.texel[0], rip.texel[1]);
    gl.uniform2f(u.uAuxTexel, aux.texel[0], aux.texel[1]);
    gl.uniform1f(u.uAspect, aspect);
    gl.uniform1f(u.uTime, p.time);
    gl.uniform1f(u.uMilk, p.milk);
    gl.uniform1f(u.uClear, p.clear);
    gl.uniform1f(u.uEdge, 2.0 / w.ay);
    const mf = p.milkFront;
    gl.uniform4f(u.uMilkF, toU(mf.x) * aspect, toV(mf.y), toPhys(mf.r), toPhys(mf.soft));
    const r = L.rim;
    gl.uniform4f(u.uRim, toU(r.cx), toV(r.cy), r.ax / (2 * w.ax), r.ay / (2 * w.ay));
    const bs = p.bubbles || [];
    const n = Math.min(20, bs.length);
    for (let i = 0; i < n; i++) {
      const b = bs[i];
      bA[i * 4] = toU(b.x) * aspect; bA[i * 4 + 1] = toV(b.y); bA[i * 4 + 2] = toPhys(b.r); bA[i * 4 + 3] = b.seed;
      bB[i * 4] = b.thin; bB[i * 4 + 1] = b.pop; bB[i * 4 + 2] = b.popAng; bB[i * 4 + 3] = b.alpha;
    }
    gl.uniform4fv(u.uBA, bA); gl.uniform4fv(u.uBB, bB); gl.uniform1i(u.uBN, n);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  return api;
})();
