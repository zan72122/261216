'use strict';
/* オーブンの中でプラ板が波打ってちぢむ（WebGL） */
(function () {
  const R = (G.GLSheet = {});
  let canvas = null, gl = null, prog = null, buf = null, ibuf = null, nIdx = 0, tex = null;
  let U = {};
  let proj = null, view = null, mvp = null;
  const N = 44;
  const CAM = [0, -1.915, 1.607];
  R.ok = false;
  R.tray = { w: 1.45, h: 1.0 };

  const VS = `
attribute vec2 aUV;
uniform mat4 uMVP;
uniform vec2 uSize;
uniform float uModeV;
uniform float uScale, uCurl, uTw, uRip, uPhi, uSeed, uTime, uBowl, uLift;
uniform vec3 uLight;
varying vec2 vUV;
varying vec3 vN;
varying vec3 vP;
vec3 deform(vec2 uv){
  vec2 p = vec2((uv.x-0.5)*uSize.x, (0.5-uv.y)*uSize.y);
  float c = cos(uPhi), s = sin(uPhi);
  float a = p.x*c + p.y*s;
  float b = -p.x*s + p.y*c;
  float k = uCurl*(1.0 + uTw*b*1.8);
  float aa = a;
  float z = 0.0;
  if (abs(k) > 0.0005) { aa = sin(k*a)/k; z = (1.0-cos(k*a))/k; }
  z += uBowl*(b*b - 0.25*a*a);
  z += uRip*(0.05*sin(a*10.0+uSeed+uTime*5.0)*sin(b*8.0+uSeed*1.7) + 0.035*sin(b*6.0+uSeed*0.3+uTime*3.3) + 0.07);
  z += uLift;
  vec2 xy = vec2(aa*c - b*s, aa*s + b*c);
  return vec3(xy*uScale, max(z, 0.0)*uScale + 0.012);
}
void main(){
  vUV = aUV;
  vec3 P;
  if (uModeV > 1.5) {
    P = vec3((aUV.x-0.5)*uSize.x, (0.5-aUV.y)*uSize.y, 0.0);
    vN = vec3(0.0,0.0,1.0);
  } else {
    P = deform(aUV);
    float e = 0.012;
    vec3 Px = deform(aUV + vec2(e,0.0));
    vec3 Py = deform(aUV + vec2(0.0,e));
    vN = normalize(cross(Py-P, Px-P));
    if (uModeV > 0.5) {
      P = vec3(P.xy - uLight.xy/uLight.z*(P.z-0.012), 0.004);
    }
  }
  vP = P;
  gl_Position = uMVP*vec4(P,1.0);
}`;

  const FS = `
precision mediump float;
uniform sampler2D uTex;
uniform float uMode, uHeat, uConc, uAlpha;
uniform vec3 uCam;
varying vec2 vUV;
varying vec3 vN;
varying vec3 vP;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); vec2 u=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),u.x), mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),u.x), u.y); }
void main(){
  vec3 heatCol = vec3(1.0,0.58,0.3);
  vec3 V = normalize(uCam - vP);
  if (uMode > 1.5) {
    // しわしわのアルミホイル（細かいしわ＋ゆるい凹凸）
    vec2 q = vUV*vec2(22.0,15.0);
    float n1 = vn(q), n2 = vn(q*1.3+7.3), n3 = vn(q*0.35+2.1), n4 = vn(q*0.35+9.0);
    vec3 n = normalize(vec3((n1-0.5)*0.16+(n3-0.5)*0.12, (n2-0.5)*0.16+(n4-0.5)*0.12, 1.0));
    vec3 L = normalize(vec3(0.0,0.35,1.0));
    vec3 H = normalize(L+V);
    float spec = pow(max(dot(n,H),0.0), 40.0);
    float diff = max(dot(n,L),0.0);
    vec3 lc = mix(vec3(0.95,0.95,0.97), heatCol*1.15, uHeat);
    float sheen = 0.9 + 0.1*vUV.y;
    vec3 col = vec3(0.6,0.61,0.63)*(0.6+0.38*diff)*sheen*lc + spec*lc*0.14;
    vec2 d = abs(vUV-0.5)*2.0;
    float edge = smoothstep(1.0,0.96,max(d.x,d.y));
    col *= 0.82 + 0.18*smoothstep(1.0,0.75,max(d.x,d.y));
    gl_FragColor = vec4(col*edge, edge);
    return;
  }
  vec4 tex = texture2D(uTex, vUV);
  if (tex.a < 0.004) discard;
  if (uMode < 0.5 && uConc > 0.01) {
    // 線がぎゅっと太くなる
    float r = uConc*0.011;
    for (int i = 0; i < 8; i++) {
      float an = float(i)*0.7854;
      vec4 s2 = texture2D(uTex, vUV + vec2(cos(an), sin(an))*r);
      if (s2.a > tex.a + 0.05) tex = mix(tex, s2, 0.8);
    }
    tex.a = max(tex.a, texture2D(uTex, vUV).a);
  }
  vec3 c = tex.rgb/tex.a;
  if (uMode > 0.5) {
    // 色のついた影
    float a = tex.a*0.5*uAlpha;
    vec3 sh = c*0.18;
    gl_FragColor = vec4(sh*a, a);
    return;
  }
  vec3 n = normalize(vN);
  if (dot(n,V) < 0.0) n = -n;
  float lum = dot(c, vec3(0.299,0.587,0.114));
  float inky = smoothstep(0.35,0.7,tex.a);
  c = mix(vec3(lum), c, 1.0 + 0.4*uConc*inky);
  c *= 1.0 - 0.12*uConc*inky;
  c = clamp(c, 0.0, 1.0);
  float a = tex.a;
  a = mix(a, min(1.0, a*1.15 + 0.08), uConc);
  vec3 L = normalize(vec3(0.1,0.3,1.0));
  float diff = max(dot(n,L),0.0);
  vec3 H = normalize(L+V);
  float spec = pow(max(dot(n,H),0.0), 70.0);
  vec3 H2 = normalize(normalize(vec3(-0.5,0.7,0.6))+V);
  spec += 0.45*pow(max(dot(n,H2),0.0), 140.0);
  float fres = pow(1.0-max(dot(n,V),0.0), 3.0);
  vec3 lc = mix(vec3(1.0,0.98,0.95), vec3(1.0,0.74,0.5), uHeat);
  vec3 col = c*(0.62+0.48*diff)*lc;
  a = a + fres*0.45*(1.0-a);
  vec3 outc = col*a + lc*(spec*0.9 + fres*0.12);
  float oa = clamp(a + spec*0.6, 0.0, 1.0);
  gl_FragColor = vec4(outc*uAlpha, oa*uAlpha);
}`;

  function sh(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn(gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  }

  // 4x4 行列（列優先）
  function perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
  }
  function lookAt(e, c, up) {
    let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2];
    let l = Math.hypot(zx, zy, zz);
    zx /= l; zy /= l; zz /= l;
    let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
    l = Math.hypot(xx, xy, xz);
    xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
      -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1];
  }
  function mul(a, b) {
    const o = new Array(16);
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        let s = 0;
        for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
        o[i * 4 + j] = s;
      }
    }
    return o;
  }

  R.init = function () {
    try {
      canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const opts = { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true, depth: true };
      gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
      if (!gl) return false;
      const vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
      if (!vs || !fs) return false;
      prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        console.warn('link', gl.getProgramInfoLog(prog));
        return false;
      }
      gl.useProgram(prog);
      const uv = [];
      for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) uv.push(x / N, y / N);
      const idx = [];
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const i = y * (N + 1) + x;
          idx.push(i, i + 1, i + N + 1, i + 1, i + N + 2, i + N + 1);
        }
      }
      nIdx = idx.length;
      buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.STATIC_DRAW);
      ibuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'aUV');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      ['uMVP', 'uSize', 'uMode', 'uModeV', 'uScale', 'uCurl', 'uTw', 'uRip', 'uPhi', 'uSeed', 'uTime', 'uBowl', 'uLift', 'uLight',
        'uTex', 'uHeat', 'uConc', 'uAlpha', 'uCam'].forEach((n) => (U[n] = gl.getUniformLocation(prog, n)));
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
      R.ok = true;
      R.canvas = canvas;
      return true;
    } catch (e) {
      console.warn('gl init', e && e.message);
      R.ok = false;
      return false;
    }
  };

  R.setSize = function (w, h) {
    if (!R.ok) return;
    w = Math.max(16, Math.min(2048, Math.round(w)));
    h = Math.max(16, Math.min(2048, Math.round(h)));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    proj = perspective((30 * Math.PI) / 180, w / h, 0.1, 20);
    view = lookAt(CAM, [0, 0.3, 0], [0, 0, 1]);
    mvp = mul(proj, view);
  };

  R.setTexture = function (src) {
    if (!R.ok) return;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  };

  // 3D の点 → キャンバス上の割合 (0..1)
  R.project = function (x, y, z) {
    const m = mvp;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    return { u: (cx / cw + 1) / 2, v: 1 - (cy / cw + 1) / 2 };
  };

  // p: {t 0..1 (ちぢみ進行), heat, phi, tw, seed, sw, sh, show (プラ板の不透明度), time}
  R.render = function (p) {
    if (!R.ok) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniformMatrix4fv(U.uMVP, false, new Float32Array(mvp));
    gl.uniform3f(U.uCam, CAM[0], CAM[1], CAM[2]);
    gl.uniform1f(U.uHeat, p.heat || 0);
    gl.uniform1i(U.uTex, 0);
    const lx = 0.08, ly = 0.2, lz = 1.0;
    gl.uniform3f(U.uLight, lx, ly, lz);
    // トレイ
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.uniform1f(U.uMode, 2);
    gl.uniform1f(U.uModeV, 2);
    gl.uniform2f(U.uSize, R.tray.w, R.tray.h);
    gl.uniform1f(U.uAlpha, 1);
    gl.drawElements(gl.TRIANGLES, nIdx, gl.UNSIGNED_SHORT, 0);
    if (p.show > 0.001) {
      const t = G.clamp(p.t || 0, 0, 1);
      // ちぢみ方のカーブ
      const scale = G.lerp(1, p.final || 0.3, G.smooth(G.inv(0.06, 0.82, t)));
      const curlEnv = G.smooth(G.inv(0.08, 0.36, t)) * (1 - G.smooth(G.inv(0.5, 0.84, t)));
      const ripEnv = G.smooth(G.inv(0.02, 0.2, t)) * (1 - G.smooth(G.inv(0.62, 0.9, t)));
      const settle = t > 0.84 ? Math.sin((t - 0.84) * 40) * 0.02 * (1 - G.inv(0.84, 1, t)) : 0;
      gl.uniform2f(U.uSize, p.sw, p.sh);
      gl.uniform1f(U.uScale, scale);
      gl.uniform1f(U.uCurl, curlEnv * 4.4 + settle);
      gl.uniform1f(U.uTw, 0.9 * Math.sin(p.seed * 3.1));
      gl.uniform1f(U.uRip, ripEnv * 1.2);
      gl.uniform1f(U.uPhi, p.phi);
      gl.uniform1f(U.uSeed, p.seed);
      gl.uniform1f(U.uTime, p.time || 0);
      gl.uniform1f(U.uBowl, curlEnv * 0.55 * Math.cos(p.seed * 2.3));
      gl.uniform1f(U.uLift, curlEnv * 0.05);
      gl.uniform1f(U.uConc, G.smooth(G.inv(0.3, 0.95, t)));
      gl.bindTexture(gl.TEXTURE_2D, tex);
      // 影
      gl.depthMask(false);
      gl.uniform1f(U.uMode, 1);
      gl.uniform1f(U.uModeV, 1);
      gl.uniform1f(U.uAlpha, p.show);
      gl.drawElements(gl.TRIANGLES, nIdx, gl.UNSIGNED_SHORT, 0);
      // 本体
      gl.depthMask(true);
      gl.uniform1f(U.uMode, 0);
      gl.uniform1f(U.uModeV, 0);
      gl.drawElements(gl.TRIANGLES, nIdx, gl.UNSIGNED_SHORT, 0);
      R.lastScale = scale;
    }
  };
})();
