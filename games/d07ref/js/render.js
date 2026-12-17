'use strict';
/* WebGL で砂・水・泡・桜貝を描く（1パスのフルスクリーンシェーダー） */
const GLSRC = {
  vs: `attribute vec2 aP; void main(){ gl_Position = vec4(aP, 0.0, 1.0); }`,
  fs: `
precision highp float;
uniform sampler2D uF1;
uniform sampler2D uF2;
uniform sampler2D uDet;
uniform sampler2D uShellT;
uniform vec4 uS1; uniform vec4 uB1; uniform vec4 uS2; uniform vec4 uB2;
uniform vec2 uRes;
uniform float uDpr;
uniform vec2 uFpx;
uniform float uCell;
uniform float uTime;
uniform vec3 uSun;
uniform vec4 uShell[12];
uniform vec4 uShellP[12];

float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = h12(i), b = h12(i + vec2(1.0, 0.0)), c = h12(i + vec2(0.0, 1.0)), d = h12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
vec4 F1(vec2 p){ return texture2D(uF1, p / uFpx) * uS1 + uB1; }
vec4 F2(vec2 p){ return texture2D(uF2, p / uFpx) * uS2 + uB2; }

void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  vec2 ex = vec2(uCell, 0.0); vec2 ey = vec2(0.0, uCell);
  vec4 c0 = F1(p);
  vec4 x1 = F1(p + ex); vec4 x0 = F1(p - ex); vec4 y1 = F1(p + ey); vec4 y0 = F1(p - ey);
  vec4 m0 = F2(p);
  float d = c0.a;
  float wm = smoothstep(0.003, 0.04, d);
  vec3 Hv = normalize(uSun + vec3(0.0, 0.0, 1.0));
  vec3 sunC = vec3(1.0, 0.975, 0.93);
  vec3 skyC = vec3(0.78, 0.87, 1.0);

  // 水面
  float t0 = fract(uTime * 0.4); float t1 = fract(uTime * 0.4 + 0.5);
  float w0 = 1.0 - abs(2.0 * t0 - 1.0); float w1 = 1.0 - w0;
  vec2 fv = vec2(0.0, m0.b * 26.0);
  vec3 nw = vec3(0.0, 0.0, 1.0);
  vec2 pr = p;
  if (d > 0.002) {
    vec2 g = vec2((x1.r + x1.a) - (x0.r + x0.a), (y1.r + y1.a) - (y0.r + y0.a)) / (2.0 * uCell);
    vec2 ra0 = texture2D(uDet, (p - fv * t0) / 190.0 + vec2(uTime * 0.011, uTime * 0.006)).rg * 2.0 - 1.0;
    vec2 ra1 = texture2D(uDet, (p - fv * t1) / 130.0 + vec2(0.31, 0.57) - vec2(uTime * 0.008, uTime * 0.012)).rg * 2.0 - 1.0;
    vec2 rg = ra0 * w0 + ra1 * w1;
    float amp = 0.09 * smoothstep(0.0, 0.25, d) + 0.10 * smoothstep(0.8, 3.0, d);
    float sw = smoothstep(0.8, 2.6, d);
    float sv = vn(vec2(p.x * 0.004, uTime * 0.05)) * 4.0;
    float swell = sin(p.y * 0.05 - uTime * 1.7 + sv) * 0.22 * sw;
    nw = normalize(vec3(-g.x * 10.0 - rg.x * amp, -g.y * 10.0 - rg.y * amp - swell, 1.0));
    pr = p + nw.xy * min(d, 3.0) * 4.0 * wm;
  }

  // 砂
  vec4 cs = (d > 0.002) ? F1(pr) : c0;
  float scat = cs.g;
  float wet = cs.b;
  float pile = m0.g;
  float shd = m0.a;
  vec2 gp = floor(pr * uDpr / 1.6);
  float r1 = h12(gp); float r2 = h12(gp + 19.19); float r3 = h12(gp + 47.3); float r4 = h12(gp + 73.7);
  float lg = vn(pr * 0.03) * 0.6 + vn(pr * 0.12) * 0.4;
  vec3 dry = vec3(0.975, 0.95, 0.9) * (0.93 + 0.10 * r1 + 0.06 * (lg - 0.5));
  if (r2 > 0.972) dry *= vec3(1.0, 0.87, 0.70);
  else if (r2 < 0.016) dry *= vec3(1.0, 0.83, 0.84);
  else if (r2 < 0.028) dry *= vec3(0.74, 0.74, 0.76);
  float wv = clamp(wet + (lg - 0.5) * 0.12, 0.0, 1.0);
  wv = wv * wv * (3.0 - 2.0 * wv);
  vec3 col = mix(dry, dry * vec3(0.77, 0.75, 0.71), wv);
  float under = 1.0 - smoothstep(0.35, 1.6, d);
  col *= 1.0 - 0.22 * scat * (0.6 + 0.4 * under);
  float sp = step(r3, scat * 0.14) * under;
  vec3 ironC = vec3(0.10, 0.10, 0.11) + vec3(0.40, 0.41, 0.44) * step(0.93, r4);
  col = mix(col, ironC * (1.0 - 0.25 * wv), sp);
  float pm = clamp((pile * 14.0 - r3 * 0.9) * 3.0, 0.0, 1.0);
  vec3 pc = vec3(0.12, 0.12, 0.13) * (0.75 + 0.5 * r1) + vec3(0.45, 0.47, 0.5) * step(0.95, r4) * (0.4 + 0.6 * r2);
  pc *= 1.0 - 0.25 * wv;

  vec3 n = normalize(vec3(-(x1.r - x0.r) / (2.0 * uCell) * 16.0, -(y1.r - y0.r) / (2.0 * uCell) * 16.0, 1.0));
  vec3 nm = normalize(n + vec3(r1 - 0.5, r4 - 0.5, 0.0) * 0.22 * (1.0 - 0.7 * wv));
  float df = max(dot(nm, uSun), 0.0);
  float shade = 1.0 - 0.45 * shd;
  vec3 lit = col * (0.62 * mix(vec3(1.0), skyC, 0.2) + 0.62 * df * sunC * shade);
  float sp2 = pow(max(dot(n, Hv), 0.0), 36.0);
  lit += sp2 * 0.30 * wv * sunC * shade;
  lit += skyC * 0.035 * wv;
  // 砂鉄の山：光の当たる側は鉄っぽく灰色に、影の側は黒く
  float dfp = max(dot(n, uSun), 0.0);
  vec3 pl = pc * (0.28 + 1.35 * dfp * shade) + pow(max(dot(n, Hv), 0.0), 8.0) * (0.22 + 0.25 * wv) * sunC * shade;
  lit = mix(lit, pl, pm);

  // 桜貝
  for (int i = 0; i < 12; i++) {
    vec4 S = uShell[i];
    vec4 P = uShellP[i];
    if (P.y > 0.5) {
      vec2 dv = pr - S.xy;
      if (dot(dv, dv) < S.w * S.w * 2.2) {
        float ca = cos(S.z); float sa = sin(S.z);
        vec2 ds = dv - vec2(2.0, 2.6) * (S.w / 18.0);
        vec2 qs = vec2(ca * ds.x + sa * ds.y, -sa * ds.x + ca * ds.y) / S.w;
        float sa0 = texture2D(uShellT, qs * 0.5 + 0.5).a;
        lit *= 1.0 - 0.22 * sa0;
        vec2 q = vec2(ca * dv.x + sa * dv.y, -sa * dv.x + ca * dv.y) / S.w;
        vec4 tx = texture2D(uShellT, q * 0.5 + 0.5);
        if (tx.a > 0.001) {
          float sw2 = P.x;
          vec3 base = tx.rgb * mix(vec3(1.0), vec3(1.0, 0.97, 0.93), P.z);
          vec3 dS = mix(base, vec3(1.0, 0.96, 0.95), 0.45);
          vec3 wS = pow(base, vec3(1.35)) * vec3(1.0, 0.9, 0.94);
          vec3 sc = mix(dS, wS, sw2);
          vec2 qn = q * 0.3;
          vec3 sn = normalize(vec3(ca * qn.x - sa * qn.y, sa * qn.x + ca * qn.y, 1.0));
          float sdf = max(dot(sn, uSun), 0.0);
          vec3 scl = sc * (0.64 + 0.5 * sdf);
          scl += pow(max(dot(sn, Hv), 0.0), mix(14.0, 70.0, sw2)) * mix(0.14, 0.85, sw2) * sunC;
          lit = mix(lit, scl, tx.a * 0.93);
        }
      }
    }
  }

  // 水
  if (d > 0.002) {
    // 浅い水の底にゆれる光の網（コースティクス）
    float ca0 = texture2D(uDet, pr / 150.0 + vec2(uTime * 0.018, -uTime * 0.011)).a;
    float ca1 = texture2D(uDet, pr / 190.0 + vec2(0.4, 0.2) - vec2(uTime * 0.013, uTime * 0.016)).a;
    float cst = ca0 * ca1 * 1.6 + (ca0 + ca1) * 0.18;
    float cdp = smoothstep(0.25, 0.9, d) * (1.0 - smoothstep(2.5, 4.5, d));
    lit *= 1.0 + cst * 0.10 * cdp;
    vec3 tr = exp(-vec3(0.95, 0.25, 0.17) * d * 0.34);
    vec3 deep = vec3(0.04, 0.36, 0.44);
    vec3 wc = lit * tr + deep * (1.0 - exp(-d * 0.32)) * 0.75;
    float fr = 0.035 + 0.4 * pow(1.0 - nw.z, 3.0);
    wc = mix(wc, vec3(0.82, 0.9, 1.0), fr);
    wc += pow(max(dot(nw, Hv), 0.0), 280.0) * 1.4 * sunC;
    float edge = smoothstep(0.003, 0.015, d) * (1.0 - smoothstep(0.015, 0.07, d));
    wc += edge * 0.10;
    lit = mix(lit, wc, wm);
  }

  // 泡
  float fo = m0.r;
  if (fo > 0.01) {
    float l0 = texture2D(uDet, (p - fv * t0) / 120.0).b;
    float l1 = texture2D(uDet, (p - fv * t1) / 120.0 + vec2(0.5, 0.27)).b;
    float l2 = texture2D(uDet, p / 37.0 + vec2(0.21, 0.63)).b;
    float lace = (l0 * w0 + l1 * w1) * 0.75 + l2 * 0.25;
    float fm = smoothstep(0.40, 0.62, fo * 0.9 + (lace - 0.5) * 0.75);
    fm = max(fm, smoothstep(0.8, 1.0, fo) * 0.9);
    vec3 foamC = vec3(0.975, 0.985, 0.985) * (0.86 + 0.18 * df);
    lit = mix(lit, foamC, clamp(fm, 0.0, 1.0) * 0.92);
  }
  gl_FragColor = vec4(lit, 1.0);
}`
};

class Renderer {
  constructor(canvas) {
    this.cv = canvas;
    this.ok = false;
    this.W = 0; this.H = 0;
    this.scale = 1;
    this.shellArr = new Float32Array(48);
    this.shellPArr = new Float32Array(48);
    this.sun = (() => { const v = [-0.55, -0.6, 0.6]; const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; })();
    this.ok = this.initGL();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.ok = false; }, false);
    canvas.addEventListener('webglcontextrestored', () => {
      this.ok = this.initGL();
      if (this.ok && this.W) this.setupField(this.W, this.H, this.cell);
    }, false);
  }

  initGL() {
    const opts = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' };
    let gl = this.cv.getContext('webgl2', opts);
    this.gl2 = !!gl;
    if (!gl) gl = this.cv.getContext('webgl', opts) || this.cv.getContext('experimental-webgl', opts);
    if (!gl) return false;
    this.gl = gl;
    this.useFloat = this.gl2;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(s)); return null; }
      return s;
    };
    const vs = sh(gl.VERTEX_SHADER, GLSRC.vs), fs = sh(gl.FRAGMENT_SHADER, GLSRC.fs);
    if (!vs || !fs) return false;
    const pr = gl.createProgram();
    gl.attachShader(pr, vs); gl.attachShader(pr, fs);
    gl.bindAttribLocation(pr, 0, 'aP');
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(pr)); return false; }
    this.pr = pr;
    gl.useProgram(pr);
    const names = ['uF1', 'uF2', 'uDet', 'uShellT', 'uS1', 'uB1', 'uS2', 'uB2', 'uRes', 'uDpr', 'uFpx', 'uCell', 'uTime', 'uSun', 'uShell[0]', 'uShellP[0]'];
    this.u = {};
    for (const n of names) this.u[n] = gl.getUniformLocation(pr, n);
    gl.uniform1i(this.u.uF1, 0); gl.uniform1i(this.u.uF2, 1); gl.uniform1i(this.u.uDet, 2); gl.uniform1i(this.u.uShellT, 3);
    if (this.useFloat) {
      gl.uniform4f(this.u.uS1, 1, 1, 1, 1); gl.uniform4f(this.u.uB1, 0, 0, 0, 0);
      gl.uniform4f(this.u.uS2, 1, 1, 1, 1); gl.uniform4f(this.u.uB2, 0, 0, 0, 0);
    } else {
      gl.uniform4f(this.u.uS1, 4, 1, 1, 4); gl.uniform4f(this.u.uB1, -1, 0, 0, 0);
      gl.uniform4f(this.u.uS2, 1, 3, 2, 1); gl.uniform4f(this.u.uB2, 0, 0, -1, 0);
    }
    gl.uniform3f(this.u.uSun, this.sun[0], this.sun[1], this.sun[2]);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);

    this.texDet = this.makeTex(gl.REPEAT);
    const det = Renderer.makeDetail();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.texDet);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, det);

    this.texShell = this.makeTex(gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.texShell);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, Renderer.makeShell());

    this.texF1 = this.makeTex(gl.CLAMP_TO_EDGE);
    this.texF2 = this.makeTex(gl.CLAMP_TO_EDGE);
    return true;
  }

  makeTex(wrap) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  }

  setupField(W, H, cell) {
    this.W = W; this.H = H; this.cell = cell;
    if (!this.ok) return;
    const gl = this.gl;
    const n = W * H * 4;
    if (this.useFloat) {
      this.p1 = new Float32Array(n); this.p2 = new Float32Array(n);
      for (const [unit, tex] of [[0, this.texF1], [1, this.texF2]]) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, W, H, 0, gl.RGBA, gl.FLOAT, null);
      }
    } else {
      this.p1 = new Uint8Array(n); this.p2 = new Uint8Array(n);
      for (const [unit, tex] of [[0, this.texF1], [1, this.texF2]]) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
    }
  }

  resize(vw, vh, scale) {
    this.vw = vw; this.vh = vh; this.scale = scale;
    this.cv.width = Math.round(vw * scale);
    this.cv.height = Math.round(vh * scale);
    this.cv.style.width = vw + 'px';
    this.cv.style.height = vh + 'px';
  }

  upload(b) {
    if (!this.ok) return;
    const gl = this.gl, N = b.N;
    const a = this.p1, c = this.p2;
    const sand = b.sand, pile = b.pile, scat = b.scat, wet = b.wet, water = b.water, foam = b.foam, flow = b.flow, shadow = b.shadow;
    if (this.useFloat) {
      for (let i = 0, j = 0; i < N; i++, j += 4) {
        a[j] = sand[i] + pile[i]; a[j + 1] = scat[i]; a[j + 2] = wet[i]; a[j + 3] = water[i];
        let f = flow[i] / 300; f = f > 1 ? 1 : f < -1 ? -1 : f;
        c[j] = foam[i]; c[j + 1] = pile[i]; c[j + 2] = f; c[j + 3] = shadow[i];
      }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.texF1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.W, this.H, gl.RGBA, gl.FLOAT, a);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.texF2);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.W, this.H, gl.RGBA, gl.FLOAT, c);
    } else {
      const q = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
      for (let i = 0, j = 0; i < N; i++, j += 4) {
        a[j] = q((sand[i] + pile[i] + 1) / 4); a[j + 1] = q(scat[i]); a[j + 2] = q(wet[i]); a[j + 3] = q(water[i] / 4);
        c[j] = q(foam[i]); c[j + 1] = q(pile[i] / 3); c[j + 2] = q(flow[i] / 600 + 0.5); c[j + 3] = q(shadow[i]);
      }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.texF1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.W, this.H, gl.RGBA, gl.UNSIGNED_BYTE, a);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.texF2);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.W, this.H, gl.RGBA, gl.UNSIGNED_BYTE, c);
    }
  }

  draw(b, time) {
    if (!this.ok) return;
    const gl = this.gl, u = this.u;
    gl.viewport(0, 0, this.cv.width, this.cv.height);
    gl.useProgram(this.pr);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.texF1);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.texF2);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.texDet);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.texShell);
    gl.uniform2f(u.uRes, this.cv.width, this.cv.height);
    gl.uniform1f(u.uDpr, this.cv.width / this.vw);
    gl.uniform2f(u.uFpx, b.W * b.cell, b.H * b.cell);
    gl.uniform1f(u.uCell, b.cell);
    gl.uniform1f(u.uTime, time % 1000);
    const sa = this.shellArr, sp = this.shellPArr;
    sa.fill(0); sp.fill(0);
    for (let k = 0; k < Math.min(12, b.shells.length); k++) {
      const s = b.shells[k];
      sa[k * 4] = s.x; sa[k * 4 + 1] = s.y; sa[k * 4 + 2] = s.ang; sa[k * 4 + 3] = s.size;
      sp[k * 4] = s.wet; sp[k * 4 + 1] = 1; sp[k * 4 + 2] = s.tone * 0.8; sp[k * 4 + 3] = 0;
    }
    gl.uniform4fv(u['uShell[0]'], sa);
    gl.uniform4fv(u['uShellP[0]'], sp);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // 水面のさざ波（RG：傾き）、泡のレース（B）、小さな泡（A）—— くり返し模様
  static makeDetail() {
    const N = 256;
    const data = new Uint8Array(N * N * 4);
    const r = U.mulberry32(9);
    const waves = [];
    while (waves.length < 16) {
      const kx = Math.round((r() * 2 - 1) * 10), ky = Math.round((r() * 2 - 1) * 10);
      const k2 = kx * kx + ky * ky;
      if (k2 < 9 || k2 > 110) continue;
      waves.push([kx, ky, r() * 6.283, 1 / Math.sqrt(k2)]);
    }
    const gx = new Float32Array(N * N), gy = new Float32Array(N * N);
    let mx = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let ax = 0, ay = 0;
      for (const w of waves) {
        const th = 2 * Math.PI * (w[0] * x + w[1] * y) / N + w[2];
        const s = -w[3] * Math.sin(th);
        ax += s * w[0]; ay += s * w[1];
      }
      const i = y * N + x;
      gx[i] = ax; gy[i] = ay;
      mx = Math.max(mx, Math.abs(ax), Math.abs(ay));
    }
    // くり返しの値ノイズ
    const pnoise = (P, seed) => {
      const rr = U.mulberry32(seed);
      const lat = new Float32Array(P * P);
      for (let i = 0; i < P * P; i++) lat[i] = rr();
      const out = new Float32Array(N * N);
      const cs = N / P;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const fx = x / cs, fy = y / cs;
        const xi = Math.floor(fx), yi = Math.floor(fy);
        let tx = fx - xi, ty = fy - yi;
        tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
        const x0 = xi % P, y0 = yi % P, x1 = (xi + 1) % P, y1 = (yi + 1) % P;
        const a = lat[y0 * P + x0], b = lat[y0 * P + x1], c = lat[y1 * P + x0], d = lat[y1 * P + x1];
        out[y * N + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
      }
      return out;
    };
    const n8 = pnoise(8, 41), n16 = pnoise(16, 42), n32 = pnoise(32, 43), n64 = pnoise(64, 44);
    const w1 = pnoise(8, 51), w2 = pnoise(8, 52);
    // タイル状のボロノイ（ゆがませて、やわらかい光の網にする）
    const G = 9;
    const rr = U.mulberry32(21);
    const pts = new Float32Array(G * G * 2);
    for (let i = 0; i < G * G; i++) { pts[i * 2] = rr(); pts[i * 2 + 1] = rr(); }
    const cs = N / G;
    const caus = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const wx = x + (w1[i] - 0.5) * 18, wy = y + (w2[i] - 0.5) * 18;
      const cx = Math.floor(wx / cs), cy = Math.floor(wy / cs);
      let f1 = 1e9, f2 = 1e9;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const gxx = cx + ox, gyy = cy + oy;
        const ax = ((gxx % G) + G) % G, ay = ((gyy % G) + G) % G;
        const k = (ay * G + ax) * 2;
        const px = (gxx + pts[k]) * cs, py = (gyy + pts[k + 1]) * cs;
        const d = Math.hypot(px - wx, py - wy) / cs;
        if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
      }
      const e = 1 - U.smoothstep(0.0, 0.34, f2 - f1);
      caus[i] = e * e;
    }
    for (let i = 0; i < N * N; i++) {
      data[i * 4] = Math.round((gx[i] / mx * 0.5 + 0.5) * 255);
      data[i * 4 + 1] = Math.round((gy[i] / mx * 0.5 + 0.5) * 255);
      const fo = 0.42 * n8[i] + 0.3 * n16[i] + 0.18 * n32[i] + 0.10 * n64[i];
      data[i * 4 + 2] = Math.round(U.clamp((fo - 0.5) * 1.8 + 0.5, 0, 1) * 255);
      data[i * 4 + 3] = Math.round(U.clamp(caus[i], 0, 1) * 255);
    }
    return data;
  }

  // 桜貝の絵（濡れたときの鮮やかな色で描いておき、乾くと白っぽくする）
  static makeShell() {
    const S = 128;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    g.translate(S / 2, S / 2);
    const Wd = 50, Ht = 33;
    const path = () => {
      g.beginPath();
      g.moveTo(-6, -Ht);
      g.bezierCurveTo(12, -Ht - 2, 38, -Ht * 0.6, Wd, -3);
      g.bezierCurveTo(Wd + 2, Ht * 0.55, 24, Ht, 2, Ht);
      g.bezierCurveTo(-24, Ht, -Wd - 2, Ht * 0.5, -Wd + 2, -1);
      g.bezierCurveTo(-Wd + 6, -Ht * 0.62, -24, -Ht - 1, -6, -Ht);
      g.closePath();
    };
    path();
    const rg = g.createRadialGradient(-6, -Ht + 5, 2, -6, -Ht + 5, 82);
    rg.addColorStop(0, '#e24f76');
    rg.addColorStop(0.22, '#ee7393');
    rg.addColorStop(0.55, '#f5a3b7');
    rg.addColorStop(1, '#fbd7df');
    g.fillStyle = rg;
    g.fill();
    g.save();
    path(); g.clip();
    for (let k = 1; k < 28; k++) {
      const rr = k * 2.9;
      g.beginPath();
      g.ellipse(-6, -Ht + 3, rr * 1.5, rr, 0, 0, Math.PI * 2);
      g.strokeStyle = k % 2 ? 'rgba(255,255,255,0.20)' : 'rgba(185,45,85,0.10)';
      g.lineWidth = 1.1;
      g.stroke();
    }
    for (let k = -6; k <= 6; k++) {
      const a = Math.PI / 2 + k * 0.22;
      g.beginPath();
      g.moveTo(-6, -Ht + 3);
      g.lineTo(-6 + Math.cos(a) * 90, -Ht + 3 + Math.sin(a) * 90);
      g.strokeStyle = 'rgba(255,255,255,0.07)';
      g.lineWidth = 2;
      g.stroke();
    }
    const hg = g.createRadialGradient(-16, -8, 1, -16, -8, 30);
    hg.addColorStop(0, 'rgba(255,255,255,0.45)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hg;
    g.fillRect(-64, -64, 128, 128);
    g.restore();
    path();
    g.strokeStyle = 'rgba(205,85,115,0.5)';
    g.lineWidth = 1.3;
    g.stroke();
    return c;
  }
}
