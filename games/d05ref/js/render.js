'use strict';
// WebGL2 描画：地面（霜柱・氷・水たまり）、スプライト、粒子、光
(function () {
  const D5 = window.D5;

  const GROUND_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aUV;
uniform sampler2D uA;
uniform sampler2D uB;
uniform mat4 uVP;
uniform vec4 uPatch;
uniform vec2 uHE;
out vec2 vUV;
out vec3 vPos;
void main(){
  vUV = aUV;
  vec4 a = textureLod(uA, aUV, 0.0);
  vec4 b = textureLod(uB, aUV, 0.0);
  float h = a.r*uHE.y + uHE.x + b.g*0.03;
  vec3 p = vec3(uPatch.x + aUV.x*uPatch.z, h, uPatch.y + aUV.y*uPatch.w);
  vPos = p;
  gl_Position = uVP*vec4(p,1.0);
}`;

  const GROUND_FS = `#version 300 es
precision highp float;
in vec2 vUV;
in vec3 vPos;
uniform sampler2D uA, uB, uC, uD, uImp, uDecal, uTree, uSoil, uSoilN, uIce, uCrys, uSky0, uSky1;
uniform vec3 uCam, uSunDir, uSunCol, uKeyDir, uKeyCol, uAmb;
uniform float uTime, uDay, uRainbow, uFrontQ, uFrontOn, uSkyB, uExpo;
uniform vec2 uLh, uTreeOff, uHE, uImpTex;
uniform vec4 uRip[8];
uniform int uRipN;
uniform int uDbg;
out vec4 oCol;

float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec3 hue(float h){ return clamp(abs(fract(h+vec3(0.0,2.0/3.0,1.0/3.0))*6.0-3.0)-1.0,0.0,1.0); }
vec3 lin(vec3 c){ return c*c; }
vec3 sky(vec3 R){
  float az = atan(R.x, R.z);
  float el = asin(clamp(R.y, 0.0, 1.0));
  vec2 uv = vec2(az/6.2831853 + 0.5, 1.0 - el/1.5707963);
  vec3 s0 = lin(texture(uSky0, uv).rgb), s1 = lin(texture(uSky1, uv).rgb);
  return mix(s0, s1, uDay) * uSkyB;
}
void main(){
  vec4 A = texture(uA, vUV), B = texture(uB, vUV), C = texture(uC, vUV);
  float top = A.g*uHE.y + uHE.x;
  float pilD = A.b*0.08;
  float grain = A.a*0.012;
  float wet = B.r;
  float water = B.g*0.03;
  vec3 N = vec3(B.b*2.0-1.0, 0.0, B.a*2.0-1.0);
  N.y = sqrt(max(0.04, 1.0-dot(N.xz,N.xz)));
  N = normalize(N);
  float vis = C.r, ao = C.g, frost = C.b, bare = C.a;
  vec3 P = vPos;
  float gy = P.y - water;
  vec2 w = P.xz;
  vec3 V = normalize(uCam - P);

  // ---- 細部 ----
  vec2 suv = w*3.1;
  vec3 soil = lin(texture(uSoil, suv).rgb);
  float macro = texture(uSoil, w*0.53+0.37).a;
  soil *= mix(0.78, 1.22, macro);
  vec3 sn = texture(uSoilN, suv).xyz*2.0-1.0;
  vec4 cr = texture(uCrys, w*6.5);
  vec4 cr2 = texture(uCrys, w*2.1+0.3);

  float imp = texture(uImp, vUV).r;
  float ix1 = texture(uImp, vUV+vec2(uImpTex.x,0.0)).r, ix0 = texture(uImp, vUV-vec2(uImpTex.x,0.0)).r;
  float iz1 = texture(uImp, vUV+vec2(0.0,uImpTex.y)).r, iz0 = texture(uImp, vUV-vec2(0.0,uImpTex.y)).r;
  vec2 ig = vec2(ix1-ix0, iz1-iz0);

  // ---- 霜柱の壁 ----
  float steep = 1.0 - N.y;
  float iceWall = smoothstep(0.14, 0.40, steep) * smoothstep(0.004, 0.012, pilD);
  float capD = top - gy;
  float capTh = 0.0055 + 0.006*cr2.b;
  float cap = 1.0 - smoothstep(capTh, capTh+0.004, capD);
  float iceAmt = iceWall*(1.0-cap);
  float flatF = 1.0 - iceAmt;

  // 粒は量に応じて「かけらの数」が増える（ベタ塗りにしない）
  float gAmt = smoothstep(0.00005, 0.004, grain);
  float gPat = cr.g*0.75 + cr2.g*0.25;
  float fp = smoothstep(0.12, 0.32, imp);   // 長靴の足あとの内側
  float gA = smoothstep(1.0 - gAmt*1.1, 1.0 - gAmt*1.1 + 0.3, gPat + 0.1) * smoothstep(0.0, 0.2, gAmt) * 0.9 * (1.0 - 0.6*fp);
  float smoothF = clamp(wet*0.75 + smoothstep(0.15,0.5,imp)*0.6, 0.0, 1.0);
  vec3 Nd = N + vec3(sn.x, 0.0, sn.y)*0.6*(1.0-smoothF)*flatF*(1.0-gA)
              + vec3(ig.x, 0.0, ig.y)*1.5*(1.0-gA)*flatF;

  // ---- 色 ----
  vec3 alb = soil * mix(1.0, 0.52, wet) * mix(1.0, 0.8, fp*flatF);
  alb = mix(alb, vec3(dot(alb, vec3(0.3, 0.55, 0.15))), 0.1 + 0.2*wet);
  vec4 dec = texture(uDecal, vUV);
  float decA = dec.a*flatF;
  alb = mix(alb, lin(dec.rgb)*mix(1.0, 0.72, wet), decA);
  // 霜（白い粉）
  float frostV = frost*flatF*(0.2 + 0.8*cr.r)*(0.75 + 0.5*cr2.r)*(1.0 - 0.75*fp);
  alb = mix(alb, vec3(0.74,0.79,0.86), clamp(frostV*0.62, 0.0, 0.85));
  // 土がはがれて見える霜柱の頭（白い針の先）
  vec4 tip = texture(uCrys, w*9.0 + 0.17);
  float bareV = bare*flatF*(1.0-smoothstep(0.0005,0.003,water));
  bareV *= smoothstep(0.25, 0.55, tip.g*0.8 + bare*0.5 + (cr2.r-0.5)*0.4);
  vec3 tipAlb = mix(vec3(0.55,0.58,0.63), vec3(0.95,0.97,1.0), tip.g);
  alb = mix(alb, tipAlb, bareV);
  // 氷の針
  vec2 td = vec2(-N.z, N.x);
  td = td/(length(td)+1e-4);
  float s = dot(w, td);
  vec4 ice = texture(uIce, vec2(s*10.0, gy*9.0 + s*0.6));
  vec3 iceAlb = mix(vec3(0.36,0.41,0.5), vec3(0.93,0.96,1.0), ice.r);
  iceAlb = mix(iceAlb, vec3(0.33,0.26,0.2), ice.g*0.55);
  alb = mix(alb, iceAlb, iceAmt);
  Nd += vec3(td.x, 0.0, td.y)*(ice.a-0.5)*0.6*iceAmt;
  // 砕けた氷の粒
  // 氷のかけら：半透明で、下の土がすこし透ける
  vec3 grainAlb = mix(vec3(0.34,0.38,0.45), vec3(0.88,0.92,0.97), cr.g*cr.g) * mix(0.8, 1.05, cr2.b);
  alb = mix(alb, mix(grainAlb, alb*1.6 + 0.05, 0.25), gA);
  Nd += vec3(cr.a-0.5, 0.0, cr2.a-0.5)*0.9*gA;
  Nd = normalize(Nd);

  // ---- 光 ----
  vec3 L = uSunDir;
  vec2 sway = vec2(sin(uTime*0.8 + vUV.y*9.0), cos(uTime*0.63 + vUV.x*7.0))*0.0016;
  float treeS = texture(uTree, vUV - uTreeOff + sway).r;
  float front = 1.0;
  if (uFrontOn > 0.5) {
    float q = dot(w, uLh) + (texture(uTree, vUV).g-0.5)*0.35;
    front = smoothstep(-0.1, 0.1, q - uFrontQ);
  }
  float sunV = vis*(1.0-0.88*treeS)*front;
  float NdL = max(dot(Nd, L), 0.0);
  float KdL = max(dot(Nd, uKeyDir), 0.0);
  vec3 amb = uAmb*(0.6 + 0.4*Nd.y)*ao;
  vec3 col = alb*(amb + uKeyCol*KdL*ao + uSunCol*NdL*sunV);
  // 氷は光を通す（逆光で光る）
  float transl = iceAmt*0.95 + gA*0.6 + frostV*0.22 + bareV*0.7;
  float fwd = 0.4 + 0.6*pow(max(dot(-V, L), 0.0), 2.0);
  col += vec3(0.86,0.93,1.0)*(uSunCol*sunV*fwd*0.3 + uAmb*0.1 + uKeyCol*0.08)*transl;
  // つや
  vec3 Hv = normalize(L + V);
  float gloss = smoothstep(0.4, 1.0, wet)*(1.0-gA*0.6);
  float shin = mix(16.0, 150.0, gloss);
  float spec = pow(max(dot(Nd, Hv), 0.0), shin)*(shin+2.0)/8.0;
  col += uSunCol*spec*(0.025 + 0.32*gloss + 0.2*iceAmt)*sunV;
  vec3 R = reflect(-V, Nd);
  float fres = 0.04 + 0.96*pow(1.0 - max(dot(Nd, V), 0.0), 5.0);
  col = mix(col, sky(R)*ao, clamp(fres*gloss*1.4 + gloss*0.12 + iceAmt*fres*0.4, 0.0, 1.0));

  // ---- きらめき（虹色の氷の宝石） ----
  float gMat = gA + frostV*0.5 + iceAmt*0.45 + bareV*0.6;
  if (gMat > 0.01) {
    float cs = mix(0.0024, 0.0042, gA);
    vec2 gc = w/cs;
    vec2 gi = floor(gc);
    vec2 gf = fract(gc) - 0.5;
    float h1 = hash12(gi), h2 = hash12(gi+17.31), h3 = hash12(gi+71.7);
    float phi = h1*6.2831853;
    float ct = mix(0.98, 0.42, h2);
    float st = sqrt(1.0 - ct*ct);
    vec3 mn = normalize(vec3(cos(phi)*st, ct, sin(phi)*st) + (Nd - vec3(0.0,1.0,0.0)));
    float tw = 0.55 + 0.45*sin(uTime*(1.3+h3*3.0) + h1*40.0);
    float g1 = smoothstep(0.986, 0.998, dot(mn, Hv))*sunV;
    float g2 = smoothstep(0.992, 0.999, dot(mn, normalize(uKeyDir + V)))*0.3;
    float shape = smoothstep(0.28, 0.0, length(gf + (vec2(h2,h3)-0.5)*0.3));
    vec3 rb = mix(vec3(1.0), 0.3 + 1.0*hue(h3*1.7 + uTime*0.04 + dot(w, vec2(3.0,2.0))), uRainbow*0.9);
    col += rb*(g1*uSunCol*2.6 + g2*(uKeyCol + uAmb*0.5)*1.6)*shape*tw*gMat;
  }

  // ---- 水たまり（鏡） ----
  float frz = texture(uD, vUV).r;
  float wA = smoothstep(0.0002, 0.0015, water);
  if (wA > 0.001) {
    vec3 Nw = vec3(0.0, 1.0, 0.0);
    for (int i = 0; i < 8; i++) {
      if (i >= uRipN) break;
      vec4 r = uRip[i];
      vec2 dd = w - r.xy;
      float d = length(dd);
      float age = uTime - r.z;
      float ph = d - age*0.17;
      float env = exp(-age*1.3)*exp(-ph*ph*1500.0)*r.w;
      Nw.xz += dd/(d+1e-4)*sin(ph*330.0)*env*0.4;
    }
    vec2 wn = texture(uSoilN, w*0.7 + vec2(uTime*0.012, uTime*0.008)).xy - 0.5;
    Nw.xz += wn*0.025;
    Nw = normalize(Nw);
    vec3 Rw = reflect(-V, Nw);
    float fw = 0.02 + 0.98*pow(1.0 - max(dot(Nw, V), 0.0), 5.0);
    float depthF = smoothstep(0.0004, 0.0035, water);
    float refl = mix(0.36, 1.0, fw)*mix(0.14, 1.0, depthF);
    vec3 bottom = col*mix(0.72, 0.26, depthF);
    vec3 wc = mix(bottom, sky(Rw), refl);
    wc += uSunCol*pow(max(dot(Nw, Hv), 0.0), 500.0)*2.0*sunV;
    // 薄氷：すきとおった氷の下に暗い水、ふちだけ白くくもる
    if (frz > 0.01) {
      float bub = smoothstep(0.6, 0.92, cr2.g + cr.r*0.3);
      float milky = clamp((1.0 - depthF)*0.85 + bub*0.45, 0.0, 1.0);
      vec3 Ni = normalize(vec3((cr.a-0.5)*0.12, 1.0, (cr2.a-0.5)*0.12));
      vec3 Ri = reflect(-V, Ni);
      float fi = 0.05 + 0.95*pow(1.0 - max(dot(Ni, V), 0.0), 5.0);
      vec3 clearI = bottom*0.75 + sky(Ri)*mix(0.16, 0.75, fi)*ao;
      vec3 whiteI = vec3(0.74,0.78,0.85)*(amb*0.85 + uKeyCol*0.4 + uSunCol*sunV*0.22);
      vec3 iceL = mix(clearI, whiteI, milky*0.7);
      iceL += vec3(0.82,0.86,0.92)*cr.r*0.07*(amb + uKeyCol*0.5);
      iceL += uSunCol*pow(max(dot(Ni, Hv), 0.0), 260.0)*sunV*1.4;
      wc = mix(wc, iceL, smoothstep(0.0, 0.5, frz));
    }
    col = mix(col, wc, wA);
  }

  col *= uExpo;
  col = (col*(2.51*col+0.03))/(col*(2.43*col+0.59)+0.14);
  oCol = vec4(sqrt(clamp(col, 0.0, 1.0)), 1.0);
  if (uDbg == 1) oCol = vec4(treeS, sunV, front, 1.0);
}`;

  const SPRITE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUV;
layout(location=2) in vec4 aCol;
uniform mat4 uVP;
out vec2 vUV;
out vec4 vCol;
void main(){ vUV = aUV; vCol = aCol; gl_Position = uVP*vec4(aPos,1.0); }`;

  const SPRITE_FS = `#version 300 es
precision highp float;
in vec2 vUV;
in vec4 vCol;
uniform sampler2D uTex;
out vec4 o;
void main(){
  vec4 t = texture(uTex, vUV);
  if (t.a < 0.04) discard;
  // a < 0 : 加算（光の輪）
  o = vCol.a < 0.0 ? vec4(t.rgb*vCol.rgb, 0.0) : vec4(t.rgb*vCol.rgb, t.a)*vCol.a;
}`;

  const POINT_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in float aSize;
layout(location=2) in vec4 aCol;
layout(location=3) in float aType;
uniform mat4 uVP;
uniform float uPScale;
out vec4 vCol;
out float vType;
void main(){
  vec4 c = uVP*vec4(aPos,1.0);
  gl_Position = c;
  gl_PointSize = clamp(aSize*uPScale/c.w, 1.5, 160.0);
  vCol = aCol;
  vType = aType;
}`;

  const POINT_FS = `#version 300 es
precision highp float;
in vec4 vCol;
in float vType;
out vec4 o;
void main(){
  vec2 p = gl_PointCoord*2.0-1.0;
  float t = floor(vType);
  float rot = fract(vType)*6.2831853;
  mat2 m = mat2(cos(rot), -sin(rot), sin(rot), cos(rot));
  vec3 c = vCol.rgb;
  float a = 0.0;
  if (t < 0.5) {
    vec2 q = m*p;
    float d = abs(q.x)*1.7 + abs(q.y);
    a = smoothstep(1.0, 0.82, d);
    c *= 0.75 + 0.45*(1.0-d) + 0.6*smoothstep(0.35, 0.0, length(q-vec2(-0.12,0.25)));
  } else if (t < 1.5) {
    vec2 q = m*p;
    float d = length(q*vec2(1.0,1.3));
    a = smoothstep(1.0, 0.7, d);
    c *= 0.75 + 0.35*(1.0-d);
  } else if (t < 2.5) {
    float d = length(p);
    a = smoothstep(1.0, 0.86, d);
    float rim = smoothstep(0.5, 1.0, d);
    c = mix(c, c*0.4, rim);
    c += vec3(1.0)*smoothstep(0.32, 0.0, length(p - vec2(-0.3, -0.35)))*1.1;
    c += vec3(0.9,0.95,1.0)*smoothstep(0.45, 0.0, length(p - vec2(0.2, 0.45)))*0.25;
  } else {
    vec2 q = m*p;
    float d = length(p);
    float core = exp(-d*d*16.0);
    float rays = exp(-abs(q.x)*20.0)*exp(-abs(q.y)*2.4) + exp(-abs(q.y)*20.0)*exp(-abs(q.x)*2.4);
    float r2 = exp(-abs(q.x+q.y)*16.0)*exp(-abs(q.x-q.y)*3.2) + exp(-abs(q.x-q.y)*16.0)*exp(-abs(q.x+q.y)*3.2);
    float v = core + rays*0.75 + r2*0.25;
    o = vec4(c*v*vCol.a, 0.0);
    return;
  }
  a *= vCol.a;
  o = vec4(c*a, a);
}`;

  const OVER_VS = `#version 300 es
out vec2 vP;
void main(){
  vec2 p = vec2(float((gl_VertexID<<1)&2), float(gl_VertexID&2));
  vP = p;
  gl_Position = vec4(p*2.0-1.0, 0.0, 1.0);
}`;
  const OVER_FS = `#version 300 es
precision highp float;
in vec2 vP;
uniform float uShaft, uTime, uAspect, uVig, uCool;
uniform vec2 uSunS;
out vec4 o;
void main(){
  vec2 d = vP - uSunS;
  d.x *= uAspect;
  float ang = atan(d.y, d.x);
  float r = length(d);
  float b = 0.5 + 0.5*sin(ang*21.0 + uTime*0.12)*sin(ang*33.0 - uTime*0.09 + 1.3);
  b = b*b*b;
  vec3 c = vec3(1.0, 0.86, 0.64)*(b*exp(-r*0.85)*0.12 + exp(-r*2.0)*0.14)*uShaft;
  c += vec3(0.75,0.85,1.0)*0.03*uCool*(1.0 - vP.y);
  vec2 q = vP - 0.5;
  float vg = smoothstep(0.35, 0.95, length(q*vec2(1.0, 1.2)));
  o = vec4(c, vg*uVig);
}`;

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      console.error(log, src.split('\n').map((l, i) => i + 1 + ': ' + l).join('\n'));
      throw new Error('shader: ' + log);
    }
    return s;
  }
  function program(gl, vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      const name = info.name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(p, info.name);
    }
    return { p, u };
  }

  class Renderer {
    constructor(canvas, sim) {
      this.canvas = canvas;
      const gl = (this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false, depth: true, premultipliedAlpha: false, powerPreference: 'high-performance' }));
      if (!gl) throw new Error('webgl2');
      this.sim = sim;
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      this.pg = program(gl, GROUND_VS, GROUND_FS);
      this.ps = program(gl, SPRITE_VS, SPRITE_FS);
      this.pp = program(gl, POINT_VS, POINT_FS);
      this.po = program(gl, OVER_VS, OVER_FS);
      // 地面メッシュ
      const { NX, NZ } = sim;
      const uv = new Float32Array(NX * NZ * 2);
      for (let j = 0; j < NZ; j++)
        for (let i = 0; i < NX; i++) {
          uv[(j * NX + i) * 2] = (i + 0.5) / NX;
          uv[(j * NX + i) * 2 + 1] = (j + 0.5) / NZ;
        }
      const idx = new Uint16Array((NX - 1) * (NZ - 1) * 6);
      let o = 0;
      for (let j = 0; j < NZ - 1; j++)
        for (let i = 0; i < NX - 1; i++) {
          const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1;
          idx[o++] = a; idx[o++] = c; idx[o++] = b;
          idx[o++] = b; idx[o++] = c; idx[o++] = d;
        }
      this.nIdx = idx.length;
      this.vaoG = gl.createVertexArray();
      gl.bindVertexArray(this.vaoG);
      let buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      buf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      // スプライト
      this.maxQuads = 96;
      this.sData = new Float32Array(this.maxQuads * 6 * 9);
      this.vaoS = gl.createVertexArray();
      gl.bindVertexArray(this.vaoS);
      this.bufS = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufS);
      gl.bufferData(gl.ARRAY_BUFFER, this.sData.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 36, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 36, 20);
      gl.bindVertexArray(null);
      // 点
      this.maxPts = 1400;
      this.pData = new Float32Array(this.maxPts * 9);
      this.vaoP = gl.createVertexArray();
      gl.bindVertexArray(this.vaoP);
      this.bufP = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufP);
      gl.bufferData(gl.ARRAY_BUFFER, this.pData.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 36, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 36, 16);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 36, 32);
      gl.bindVertexArray(null);
      this.vaoO = gl.createVertexArray();
      // シミュレーションのテクスチャ
      this.tA = this.tex(NX, NZ, { data: sim.texA });
      this.tB = this.tex(NX, NZ, { data: sim.texB });
      this.tC = this.tex(NX, NZ, { data: sim.texC });
      this.tD = this.tex(NX, NZ, { data: sim.texD });
      this.nQuads = 0;
      this.nPts = 0;
    }

    tex(w, h, o) {
      const gl = this.gl;
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!o.premul);
      const fmt = o.r8 ? gl.RED : gl.RGBA, ifmt = o.r8 ? gl.R8 : gl.RGBA8;
      if (o.source) gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, fmt, gl.UNSIGNED_BYTE, o.source);
      else gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, gl.UNSIGNED_BYTE, o.data || null);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      const wrap = o.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, o.repeatY === false ? gl.CLAMP_TO_EDGE : wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      if (o.mip) gl.generateMipmap(gl.TEXTURE_2D);
      t.w = w; t.h = h; t.r8 = !!o.r8; t.mip = !!o.mip;
      return t;
    }
    subImage(t, x, y, w, h, data) {
      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, t.r8 ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, data);
      t.dirtyMip = t.mip;
    }

    setAssets(a) {
      this.tSoil = this.tex(a.soil.size, a.soil.size, { data: a.soil.alb, repeat: true, mip: true });
      this.tSoilN = this.tex(a.soil.size, a.soil.size, { data: a.soil.nor, repeat: true, mip: true });
      this.tIce = this.tex(a.ice.size, a.ice.size, { data: a.ice.data, repeat: true, mip: true });
      this.tCrys = this.tex(a.crys.size, a.crys.size, { data: a.crys.data, repeat: true, mip: true });
      this.tSky0 = this.tex(a.sky0.width, a.sky0.height, { source: a.sky0, repeat: true, repeatY: false, mip: true });
      this.tSky1 = this.tex(a.sky1.width, a.sky1.height, { source: a.sky1, repeat: true, repeatY: false, mip: true });
      this.tTree = this.tex(a.tree.w, a.tree.h, { data: a.tree.data });
      this.tImp = this.tex(a.impW, a.impH, { data: a.imp, r8: true, mip: true });
      this.tDecal = this.tex(a.impW, a.impH, { data: a.decal, mip: true });
      this.tAtlas = this.tex(a.atlas.W, a.atlas.H, { source: a.atlas.canvas, premul: true, mip: true });
      this.impTexel = [1 / a.impW, 1 / a.impH];
    }

    resize(w, h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.W = w; this.H = h;
    }

    uploadSim() {
      const gl = this.gl, s = this.sim;
      gl.bindTexture(gl.TEXTURE_2D, this.tA);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, s.NX, s.NZ, gl.RGBA, gl.UNSIGNED_BYTE, s.texA);
      gl.bindTexture(gl.TEXTURE_2D, this.tB);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, s.NX, s.NZ, gl.RGBA, gl.UNSIGNED_BYTE, s.texB);
      gl.bindTexture(gl.TEXTURE_2D, this.tC);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, s.NX, s.NZ, gl.RGBA, gl.UNSIGNED_BYTE, s.texC);
      gl.bindTexture(gl.TEXTURE_2D, this.tD);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, s.NX, s.NZ, gl.RGBA, gl.UNSIGNED_BYTE, s.texD);
      for (const t of [this.tImp, this.tDecal]) {
        if (t.dirtyMip) {
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.generateMipmap(gl.TEXTURE_2D);
          t.dirtyMip = false;
        }
      }
    }

    // ---- スプライトのバッチ ----
    beginSprites() { this.nQuads = 0; }
    quad(p0, p1, p2, p3, uv, col) {
      // p0:左下 p1:右下 p2:右上 p3:左上, uv=[u0,v0,u1,v1] (v0=上)
      if (this.nQuads >= this.maxQuads) return;
      const d = this.sData;
      let o = this.nQuads * 54;
      const V = [[p0, uv[0], uv[3]], [p1, uv[2], uv[3]], [p2, uv[2], uv[1]], [p0, uv[0], uv[3]], [p2, uv[2], uv[1]], [p3, uv[0], uv[1]]];
      for (const v of V) {
        d[o++] = v[0][0]; d[o++] = v[0][1]; d[o++] = v[0][2];
        d[o++] = v[1]; d[o++] = v[2];
        d[o++] = col[0]; d[o++] = col[1]; d[o++] = col[2]; d[o++] = col[3];
      }
      this.nQuads++;
    }
    beginPoints() { this.nPts = 0; }
    point(x, y, z, size, r, g, b, a, type) {
      if (this.nPts >= this.maxPts) return;
      const d = this.pData;
      let o = this.nPts * 9;
      d[o++] = x; d[o++] = y; d[o++] = z; d[o++] = size;
      d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a; d[o++] = type;
      this.nPts++;
    }

    draw(st) {
      const gl = this.gl, s = this.sim;
      gl.viewport(0, 0, this.W, this.H);
      gl.clearColor(0.45, 0.4, 0.37, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      // 地面
      const P = this.pg, u = P.u;
      gl.useProgram(P.p);
      const texs = [['uA', this.tA], ['uB', this.tB], ['uC', this.tC], ['uD', this.tD], ['uImp', this.tImp], ['uDecal', this.tDecal], ['uTree', this.tTree], ['uSoil', this.tSoil], ['uSoilN', this.tSoilN], ['uIce', this.tIce], ['uCrys', this.tCrys], ['uSky0', this.tSky0], ['uSky1', this.tSky1]];
      texs.forEach(([n, t], i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
        if (u[n]) gl.uniform1i(u[n], i);
      });
      gl.uniformMatrix4fv(u.uVP, false, st.VP);
      gl.uniform4f(u.uPatch, s.x0, s.z0, s.W, s.D);
      gl.uniform2f(u.uHE, D5.HO, D5.HR);
      gl.uniform3fv(u.uCam, st.cam);
      gl.uniform3fv(u.uSunDir, st.sunDir);
      gl.uniform3fv(u.uSunCol, st.sunCol);
      gl.uniform3fv(u.uKeyDir, st.keyDir);
      gl.uniform3fv(u.uKeyCol, st.keyCol);
      gl.uniform3fv(u.uAmb, st.amb);
      gl.uniform1f(u.uTime, st.time);
      gl.uniform1f(u.uDay, st.day);
      gl.uniform1f(u.uRainbow, st.rainbow);
      gl.uniform1f(u.uFrontQ, st.frontQ);
      gl.uniform1f(u.uFrontOn, st.frontOn ? 1 : 0);
      gl.uniform1f(u.uSkyB, st.skyB);
      gl.uniform1f(u.uExpo, st.expo);
      gl.uniform2f(u.uLh, st.Lh[0], st.Lh[1]);
      gl.uniform2f(u.uTreeOff, st.treeOff[0] / s.W, st.treeOff[1] / s.D);
      gl.uniform2f(u.uImpTex, this.impTexel[0], this.impTexel[1]);
      gl.uniform4fv(u.uRip, st.rip);
      gl.uniform1i(u.uRipN, st.ripN);
      if (u.uDbg) gl.uniform1i(u.uDbg, st.dbg | 0);
      gl.bindVertexArray(this.vaoG);
      gl.drawElements(gl.TRIANGLES, this.nIdx, gl.UNSIGNED_SHORT, 0);
      // スプライト
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (this.nQuads > 0) {
        gl.useProgram(this.ps.p);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.tAtlas);
        gl.uniform1i(this.ps.u.uTex, 0);
        gl.uniformMatrix4fv(this.ps.u.uVP, false, st.VP);
        gl.bindVertexArray(this.vaoS);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.bufS);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.sData, 0, this.nQuads * 54);
        gl.drawArrays(gl.TRIANGLES, 0, this.nQuads * 6);
      }
      // 粒子
      if (this.nPts > 0) {
        gl.depthMask(false);
        gl.useProgram(this.pp.p);
        gl.uniformMatrix4fv(this.pp.u.uVP, false, st.VP);
        gl.uniform1f(this.pp.u.uPScale, st.pScale);
        gl.bindVertexArray(this.vaoP);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.bufP);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pData, 0, this.nPts * 9);
        gl.drawArrays(gl.POINTS, 0, this.nPts);
      }
      // 光の帯・周辺
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.useProgram(this.po.p);
      gl.uniform1f(this.po.u.uShaft, st.shaft);
      gl.uniform1f(this.po.u.uTime, st.time);
      gl.uniform1f(this.po.u.uAspect, this.W / this.H);
      gl.uniform1f(this.po.u.uVig, 0.1);
      gl.uniform1f(this.po.u.uCool, st.cool);
      gl.uniform2f(this.po.u.uSunS, st.sunS[0], st.sunS[1]);
      gl.bindVertexArray(this.vaoO);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      gl.depthMask(true);
    }
  }
  D5.Renderer = Renderer;
})();
