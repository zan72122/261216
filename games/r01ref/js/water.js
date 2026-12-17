'use strict';
// 池の底・岸・水面の光（WebGL）。動かないもの（小石・苔・岩）は一度だけ焼き付け、
// 毎フレームは「光の網（コースティクス）」「波紋の屈折」「木漏れ日」「朝もや」「月・灯籠の光」を重ねる。
var Water = (function () {
  var W = {};
  var gl = null, canvas = null, ok = false;
  var progBake = null, progFrame = null, buf = null;
  var fbo = null, tex = null, texW = 0, texH = 0;
  var cssW = 0, cssH = 0, scale = 1;
  var locF = {}, locB = {};
  W.MAX_RIP = 10;
  W.MAX_ROCK = 36;

  var COMMON = [
    'precision highp float;',
    'uniform vec2 uRes;',
    'uniform float uScale;',
    'uniform vec4 uPond;',
    'uniform float uCorner;',
    'uniform float uSeed;',
    // Hash without Sine (Dave Hoskins, MIT License)
    'float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }',
    'vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }',
    'float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);',
    '  float a = hash12(i), b = hash12(i+vec2(1.0,0.0)), c = hash12(i+vec2(0.0,1.0)), d = hash12(i+vec2(1.0,1.0));',
    '  return mix(mix(a,b,u.x), mix(c,d,u.x), u.y); }',
    'float fbm(vec2 p){ float s = 0.0, a = 0.5; for(int i=0;i<5;i++){ s += a*vnoise(p); p = p*2.03 + vec2(17.1, 9.2); a *= 0.5; } return s; }',
    'float fbm3(vec2 p){ float s = 0.0, a = 0.5; for(int i=0;i<3;i++){ s += a*vnoise(p); p = p*2.07 + vec2(11.3, 5.7); a *= 0.5; } return s/0.875; }',
    'float pondSDF(vec2 p){',
    '  vec2 mn = uPond.xy; vec2 mx = uRes - uPond.zw;',
    '  vec2 c = (mn+mx)*0.5; vec2 hs = (mx-mn)*0.5;',
    '  vec2 q = abs(p-c) - hs + vec2(uCorner);',
    '  float d = length(max(q,0.0)) + min(max(q.x,q.y),0.0) - uCorner;',
    '  d += (vnoise(p*0.009 + uSeed) - 0.5)*34.0 + (vnoise(p*0.032 + uSeed*2.0) - 0.5)*9.0;',
    '  return d;',
    '}',
    'vec2 cssPos(){ return vec2(gl_FragCoord.x, uRes.y*uScale - gl_FragCoord.y) / uScale; }'
  ].join('\n');

  var VS = 'attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }';

  // ---- 焼き付け（池の底・岸・岩） ----
  var FS_BAKE = COMMON + '\n' + [
    'uniform vec4 uRocks[' + 36 + '];',
    'uniform float uRockN;',
    'const vec3 L = vec3(-0.48, -0.58, 0.66);',
    'vec3 stoneColor(float h){',
    '  if (h < 0.30) return vec3(0.62,0.61,0.58);',
    '  if (h < 0.48) return vec3(0.60,0.50,0.39);',
    '  if (h < 0.66) return vec3(0.80,0.74,0.62);',
    '  if (h < 0.76) return vec3(0.44,0.46,0.48);',
    '  if (h < 0.88) return vec3(0.70,0.50,0.38);',
    '  return vec3(0.92,0.91,0.87);',
    '}',
    // ボロノイで小石を並べる
    // 丸い小石（砂の上に散らばる）
    'vec3 pebbles(vec2 p, float sc, vec3 base, float off, float density){',
    '  vec2 q = p*sc + off; vec2 ip = floor(q), fp = fract(q);',
    '  float sa = 0.0; vec3 scol = vec3(0.0); float sh = 0.0;',
    '  vec3 Ln = normalize(L);',
    '  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){',
    '    vec2 g = vec2(float(i), float(j)); vec2 id = ip + g;',
    '    float h2 = hash12(id*2.11 + off + 7.0);',
    '    if (h2 < 1.0 - density) continue;',
    '    vec2 c = g + hash22(id + off)*0.56 + 0.22;',
    '    float h = hash12(id*1.37 + off);',
    '    float rad = 0.24 + 0.24*hash12(id + 3.3 + off);',
    '    float ang = hash12(id + 9.1)*6.2831; float el = 0.58 + 0.42*hash12(id + 5.5);',
    '    vec2 d = fp - c;',
    '    vec2 dr = vec2(cos(ang)*d.x + sin(ang)*d.y, -sin(ang)*d.x + cos(ang)*d.y); dr.y /= el;',
    '    float wob = (vnoise(dr*6.0 + h*30.0) - 0.5)*0.12;',
    '    float dist = length(dr)/rad + wob;',
    '    vec2 ds = d - vec2(0.05, 0.06)*rad*3.0;',
    '    vec2 dsr = vec2(cos(ang)*ds.x + sin(ang)*ds.y, -sin(ang)*ds.x + cos(ang)*ds.y); dsr.y /= el;',
    '    sh = max(sh, 1.0 - smoothstep(0.8, 1.35, length(dsr)/rad));',
    '    if (dist < 1.0) {',
    '      float hgt = sqrt(max(1.0 - dist*dist, 0.0));',
    '      vec3 n = normalize(vec3(d/rad*0.75, hgt*0.9 + 0.12));',
    '      float dif = 0.42 + 0.72*max(dot(n, Ln), 0.0);',
    '      float spec = pow(max(dot(reflect(-Ln, n), vec3(0.0,0.0,1.0)), 0.0), 22.0)*0.32;',
    '      vec3 c2 = stoneColor(h) * (0.85 + 0.3*vnoise(p*0.3 + h*40.0));',
    '      c2 *= 0.9 + 0.2*vnoise(p*1.6 + h*9.0);',
    '      float a = smoothstep(1.0, 0.86, dist);',
    '      if (a > sa) { sa = a; scol = c2*dif + spec; }',
    '    }',
    '  }',
    '  vec3 col = base * (1.0 - sh*0.38);',
    '  return mix(col, scol, sa);',
    '}',
    'vec3 pondBed(vec2 p, float d){',
    '  float n1 = fbm(p*0.012 + 2.0);',
    '  vec3 sand = mix(vec3(0.66,0.58,0.44), vec3(0.80,0.73,0.58), n1);',
    '  sand *= 0.92 + 0.16*vnoise(p*0.8);',
    '  sand *= 0.95 + 0.10*vnoise(p*2.6);',
    '  float rip = sin(p.x*0.045 + fbm(p*0.01)*6.0 + p.y*0.012);',
    '  sand *= 0.97 + 0.05*rip;',
    '  float dens = smoothstep(0.30, 0.70, fbm(p*0.0045 + 9.0));',
    '  vec3 col = pebbles(p, 1.0/19.0, sand, 0.0, 0.05 + 0.34*dens);',
    '  col = pebbles(p, 1.0/36.0, col, 5.0, 0.06 + 0.32*dens);',
    '  col = pebbles(p, 1.0/70.0, col, 11.0, 0.10 + 0.10*(1.0-dens));',
    '  float alg = smoothstep(0.55, 0.78, fbm(p*0.005 + 3.0));',
    '  col = mix(col, col*vec3(0.70,0.86,0.55), alg*0.55);',
    '  col *= mix(0.55, 1.0, smoothstep(-2.0, -26.0, d));',
    '  return col;',
    '}',
    'vec3 bank(vec2 p, float d){',
    '  float n = fbm(p*0.013);',
    '  float m = fbm(p*0.045 + 5.0);',
    '  vec3 moss1 = vec3(0.20,0.31,0.10), moss2 = vec3(0.38,0.50,0.16), moss3 = vec3(0.52,0.60,0.22);',
    '  vec3 col = mix(moss1, moss2, smoothstep(0.30, 0.62, m));',
    '  col = mix(col, moss3, smoothstep(0.62, 0.82, m)*0.6);',
    '  float fine = vnoise(p*0.55)*0.6 + vnoise(p*1.4)*0.4;',
    '  col *= 0.78 + 0.42*fine;',
    '  float soil = smoothstep(0.60, 0.70, n);',
    '  vec3 sl = vec3(0.30,0.24,0.16)*(0.75 + 0.5*vnoise(p*0.4));',
    '  sl = pebbles(p, 1.0/9.0, sl, 21.0, 0.5);',
    '  col = mix(col, sl, soil*0.85);',
    '  col += vec3(0.10,0.12,0.02)*smoothstep(0.78, 0.98, vnoise(p*0.9 + 3.0));',
    '  col *= mix(0.45, 1.0, smoothstep(0.0, 22.0, d));',
    '  return col;',
    '}',
    'void main(){',
    '  vec2 p = cssPos();',
    '  float d = pondSDF(p);',
    '  vec3 col; float wa;',
    '  if (d < 0.0) {',
    '    col = pondBed(p, d);',
    '    float deep = smoothstep(0.0, 260.0, -d) * (0.75 + 0.25*fbm(p*0.004 + 1.0));',
    '    wa = 0.25 + 0.75*deep;',
    '  } else { col = bank(p, d); wa = 0.0; }',
    '  float ao = 1.0;',
    '  for (int i = 0; i < ' + 36 + '; i++) {',
    '    if (float(i) >= uRockN) break;',
    '    vec4 r = uRocks[i];',
    '    vec2 dp = (p - r.xy) / r.z;',
    '    dp.y *= 1.12;',
    '    float wob = (vnoise(dp*1.6 + r.w*13.0) - 0.5)*0.28 + (vnoise(dp*4.0 + r.w*7.0) - 0.5)*0.08;',
    '    float dd = length(dp) + wob;',
    '    if (dd < 1.0) {',
    '      float hgt = sqrt(max(1.0 - dd*dd, 0.0));',
    '      vec2 bump = vec2(vnoise(p*0.09 + r.w) - 0.5, vnoise(p*0.09 + r.w + 4.0) - 0.5)*0.9;',
    '      vec3 n = normalize(vec3(dp*1.25 + bump*0.6, hgt*1.1 + 0.15));',
    '      float dif = 0.30 + 0.85*max(dot(n, normalize(L)), 0.0);',
    '      float rh = hash12(vec2(r.w*91.0, 3.0));',
    '      vec3 rc = rh < 0.4 ? vec3(0.56,0.55,0.52) : (rh < 0.75 ? vec3(0.60,0.55,0.47) : vec3(0.44,0.44,0.43));',
    '      rc *= 0.80 + 0.35*fbm3(p*0.06 + r.w*5.0);',
    '      rc *= 0.92 + 0.16*vnoise(p*0.8);',
    '      float mossM = smoothstep(0.45, 0.62, fbm3(p*0.025 + r.w*3.0) + n.z*0.25 - n.y*0.15);',
    '      vec3 mc = mix(vec3(0.24,0.37,0.11), vec3(0.45,0.56,0.18), vnoise(p*0.3 + r.w));',
    '      mc *= 0.8 + 0.4*vnoise(p*1.1);',
    '      rc = mix(rc, mc, mossM*0.85);',
    '      float wet = smoothstep(8.0, -10.0, pondSDF(p));',
    '      rc *= mix(1.0, 0.62, wet*(1.0 - hgt*0.5));',
    '      float spec = pow(max(dot(reflect(-normalize(L), n), vec3(0.0,0.0,1.0)), 0.0), 24.0)*(0.15 + wet*0.35);',
    '      vec3 lit = rc*dif + spec;',
    '      float a = smoothstep(1.0, 0.94, dd);',
    '      col = mix(col, lit, a);',
    '      wa = mix(wa, 0.0, a);',
    '    } else {',
    '      ao *= mix(0.55, 1.0, smoothstep(1.0, 1.45, dd + dp.x*0.10 + dp.y*0.12));',
    '    }',
    '  }',
    '  col *= ao;',
    '  gl_FragColor = vec4(col, wa);',
    '}'
  ].join('\n');

  // ---- 毎フレーム ----
  var FS_FRAME = COMMON + '\n' + [
    'uniform sampler2D uBake;',
    'uniform float uTime;',
    'uniform vec4 uRip[10];',
    'uniform vec3 uAmb; uniform vec3 uWater; uniform vec3 uSky; uniform vec3 uSky2; uniform vec3 uCausCol; uniform vec3 uMistCol; uniform vec3 uGlintCol;',
    'uniform float uCaus; uniform float uMist; uniform float uSat; uniform float uDapple; uniform float uGlint; uniform float uMoon; uniform float uRefl;',
    'uniform vec4 uLant[3];',
    'uniform vec4 uSweep;',
    'uniform vec2 uMoonPos;',
    'float voroEdge(vec2 q, float t){',
    '  vec2 ip = floor(q), fp = fract(q);',
    '  float d1 = 8.0, d2 = 8.0;',
    '  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){',
    '    vec2 g = vec2(float(i), float(j));',
    '    vec2 o = hash22(ip+g);',
    '    o = 0.5 + 0.42*sin(t*0.8 + 6.2831*o);',
    '    float d = length(g + o - fp);',
    '    if(d < d1){ d2 = d1; d1 = d; } else if(d < d2){ d2 = d; }',
    '  }',
    '  return d2 - d1;',
    '}',
    'float caustic(vec2 p, float t){',
    '  vec2 q = p*0.0145;',
    '  q += (vec2(vnoise(q*0.55 + t*0.11), vnoise(q*0.55 - t*0.09 + 4.0)) - 0.5)*1.6;',
    '  q += (vec2(vnoise(q*1.9 - t*0.21 + 2.0), vnoise(q*1.9 + t*0.17 + 9.0)) - 0.5)*0.42;',
    '  float e1 = voroEdge(q, t);',
    '  float e2 = voroEdge(q*1.37 + vec2(3.1,1.7), t*1.13 + 2.0);',
    '  float c1 = 1.0 - smoothstep(0.0, 0.15, e1);',
    '  float c2 = 1.0 - smoothstep(0.0, 0.12, e2);',
    '  float patchy = 0.45 + 0.75*fbm3(p*0.0032 + vec2(t*0.02, -t*0.015));',
    '  return (c1*c1*0.7 + c2*c2*0.5 + c1*c2*1.1)*patchy;',
    '}',
    'void main(){',
    '  vec2 p = cssPos();',
    '  vec2 uv = gl_FragCoord.xy / (uRes*uScale);',
    '  float t = uTime;',
    '  vec4 b0 = texture2D(uBake, uv);',
    '  float isW = smoothstep(0.05, 0.22, b0.a);',
    '  vec2 disp = vec2(0.0); float crest = 0.0;',
    '  for (int i = 0; i < 10; i++) {',
    '    vec4 r = uRip[i];',
    '    if (r.w > 0.0) {',
    '      vec2 dv = p - r.xy; float dd = length(dv) + 0.001;',
    '      float x = dd - r.z*150.0;',
    '      float env = exp(-x*x/2200.0) * r.w * exp(-r.z*0.9) * smoothstep(0.0, 0.15, r.z);',
    '      float ph = x*0.105;',
    '      disp += dv/dd * sin(ph) * env * 7.0;',
    '      crest += cos(ph) * env;',
    '    }',
    '  }',
    '  vec2 sp = p*0.011;',
    '  float n1 = vnoise(sp + vec2(t*0.09, t*0.05));',
    '  float n2 = vnoise(sp*1.6 - vec2(t*0.06, -t*0.08) + 7.0);',
    '  vec2 und = (vec2(n1, n2) - 0.5);',
    '  disp += und*3.2;',
    '  vec2 off = vec2(disp.x, -disp.y) / uRes;',
    '  vec4 b = texture2D(uBake, uv + off*isW);',
    '  if (b.a < 0.05) b = b0;',
    '  vec3 col = b.rgb;',
    // 木漏れ日（ゆっくり動く明るいまだら）
    '  float dap = smoothstep(0.42, 0.72, fbm3(p*0.0042 + vec2(t*0.012, t*0.008)));',
    '  float leafShade = smoothstep(0.55, 1.0, (p.x/uRes.x)*0.6 + (1.0 - p.y/uRes.y)*0.7) * (0.55 + 0.45*fbm3(p*0.02 + vec2(sin(t*0.4)*0.3, t*0.02)));',
    '  float light = 1.0 + (dap - 0.45)*0.42*uDapple - leafShade*0.35*uDapple;',
    '  if (isW > 0.0) {',
    '    float depth = clamp((b.a - 0.25)/0.75, 0.0, 1.0);',
    '    float c = caustic(p + disp*2.5, t);',
    '    vec3 lit = uAmb*(0.80 + 0.1*dap*uDapple) + uCausCol*c*uCaus*(0.55 + 0.45*dap)*(1.0 - depth*0.45);',
    '    vec3 wc = col*lit*light;',
    '    wc = mix(wc, uWater*mix(vec3(1.0), uAmb, 0.45), 0.16 + depth*0.52);',
    '    float fres = 0.05 + 0.08*vnoise(p*0.0045 + vec2(t*0.03, 0.0)) + 0.06*smoothstep(0.3, 0.0, uv.y + (1.0-uv.x)*0.2);',
    '    wc += uSky*fres;',
    '    float rn = vnoise(p*0.006 + vec2(t*0.04, -t*0.02) + und*2.0);',
    '    vec3 skyR = mix(uSky2, uSky, smoothstep(0.0, 1.0, uv.y + (rn - 0.5)*0.35 + und.x*0.2));',
    '    wc = mix(wc, skyR*(0.85 + 0.3*rn), uRefl*(0.6 + 0.4*rn));',
    '    wc += uGlintCol*max(crest, 0.0)*0.22;',
    '    wc -= vec3(0.05)*max(-crest, 0.0);',
    '    float g = vnoise(p*0.085 + vec2(t*0.9, -t*0.55)) * vnoise(p*0.12 - vec2(t*0.65, t*0.45) + 3.0);',
    '    wc += uGlintCol*pow(g, 7.0)*uGlint*5.5*(0.4 + dap);',
    '    if (uMoon > 0.0) {',
    '      vec2 mq = (p + disp*6.0 - uMoonPos);',
    '      float md = length(mq);',
    '      float mr = smoothstep(36.0, 30.0, md + (vnoise(p*0.08 + t*0.8) - 0.5)*8.0);',
    '      float mh = exp(-md*md/(110.0*110.0));',
    '      float msh = pow(vnoise(p*vec2(0.02, 0.09) + vec2(0.0, t*0.6)), 3.0)*exp(-dot(mq*vec2(0.5,1.2), mq*vec2(0.5,1.2))/(140.0*140.0));',
    '      wc += vec3(0.90,0.93,1.0)*(mr*0.85 + mh*0.22 + msh*0.9)*uMoon;',
    '    }',
    '    col = mix(col*uAmb*light, wc, isW);',
    '  } else {',
    '    col = col*uAmb*light;',
    '  }',
    // 灯籠の光
    '  for (int i = 0; i < 3; i++) {',
    '    vec4 l = uLant[i];',
    '    if (l.w > 0.0) {',
    '      vec2 dl = p - l.xy; float r2 = dot(dl,dl);',
    '      float lg = exp(-r2/(l.z*l.z));',
    '      col += vec3(1.0,0.62,0.26)*lg*l.w*(0.55 + 0.45*isW);',
    '      col *= 1.0 + vec3(0.5,0.25,0.05)*lg*l.w;',
    '    }',
    '  }',
    // 日の出の光の波
    '  if (uSweep.w > 0.0) {',
    '    float ds = length(p - uSweep.xy);',
    '    float band = exp(-pow((ds - uSweep.z)/150.0, 2.0));',
    '    col += vec3(1.0,0.86,0.58)*band*uSweep.w*0.55;',
    '    col *= 1.0 + 0.25*uSweep.w*smoothstep(uSweep.z, uSweep.z - 300.0, ds);',
    '  }',
    // 朝もや
    '  if (uMist > 0.0) {',
    '    float m = fbm3(p*0.0028 + vec2(t*0.014, t*0.004));',
    '    float m2 = fbm3(p*0.006 - vec2(t*0.02, 0.0) + 3.0);',
    '    col = mix(col, uMistCol, uMist*smoothstep(0.25, 0.85, m*0.7 + m2*0.4)*0.8);',
    '  }',
    '  float lum = dot(col, vec3(0.299,0.587,0.114));',
    '  col = mix(vec3(lum), col, uSat);',
    '  vec2 vq = uv - 0.5; col *= 1.0 - dot(vq*vec2(1.0,1.2), vq*vec2(1.0,1.2))*0.55;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  function compile(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      var log = gl.getShaderInfoLog(s);
      console.error('shader error', log);
      W.lastError = log;
      return null;
    }
    return s;
  }
  function program(fs) {
    var v = compile(gl.VERTEX_SHADER, VS), f = compile(gl.FRAGMENT_SHADER, fs);
    if (!v || !f) return null;
    var p = gl.createProgram();
    gl.attachShader(p, v); gl.attachShader(p, f);
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error('link', gl.getProgramInfoLog(p)); W.lastError = gl.getProgramInfoLog(p); return null; }
    return p;
  }
  function locs(p, names) {
    var o = {};
    names.forEach(function (n) { o[n] = gl.getUniformLocation(p, n); });
    return o;
  }

  W.init = function (cv) {
    canvas = cv;
    try {
      gl = cv.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' }) ||
        cv.getContext('experimental-webgl');
    } catch (e) { gl = null; }
    if (!gl) { ok = false; return false; }
    progBake = program(FS_BAKE);
    progFrame = program(FS_FRAME);
    if (!progBake || !progFrame) { ok = false; return false; }
    buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    var common = ['uRes', 'uScale', 'uPond', 'uCorner', 'uSeed'];
    locB = locs(progBake, common.concat(['uRocks', 'uRockN']));
    locF = locs(progFrame, common.concat(['uBake', 'uTime', 'uRip', 'uAmb', 'uWater', 'uSky', 'uCausCol', 'uMistCol', 'uGlintCol',
      'uSky2', 'uCaus', 'uMist', 'uSat', 'uDapple', 'uGlint', 'uMoon', 'uRefl', 'uLant', 'uSweep', 'uMoonPos']));
    ok = true;
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); ok = false; }, false);
    canvas.addEventListener('webglcontextrestored', function () { W.init(canvas); if (W._lastLayout) W.bake(W._lastLayout); }, false);
    return true;
  };
  W.ok = function () { return ok; };

  W.resize = function (w, h, s) {
    cssW = w; cssH = h; scale = s;
    canvas.width = Math.round(w * s); canvas.height = Math.round(h * s);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  };

  function setCommon(L, lay) {
    gl.uniform2f(L.uRes, cssW, cssH);
    gl.uniform1f(L.uScale, scale);
    gl.uniform4f(L.uPond, lay.pond.l, lay.pond.t, lay.pond.r, lay.pond.b);
    gl.uniform1f(L.uCorner, lay.pond.corner);
    gl.uniform1f(L.uSeed, lay.seed);
  }
  function draw() {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  // lay: { pond:{l,t,r,b,corner}, seed, rocks:[{x,y,r,s}] }
  W.bake = function (lay) {
    W._lastLayout = lay;
    if (!ok) return;
    var w = canvas.width, h = canvas.height;
    if (!tex || texW !== w || texH !== h) {
      if (tex) gl.deleteTexture(tex);
      if (fbo) gl.deleteFramebuffer(fbo);
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      texW = w; texH = h;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, w, h);
    gl.useProgram(progBake);
    setCommon(locB, lay);
    var arr = new Float32Array(W.MAX_ROCK * 4);
    var n = Math.min(W.MAX_ROCK, lay.rocks.length);
    for (var i = 0; i < n; i++) {
      var r = lay.rocks[i];
      arr[i * 4] = r.x; arr[i * 4 + 1] = r.y; arr[i * 4 + 2] = r.r; arr[i * 4 + 3] = r.s;
    }
    gl.uniform4fv(locB.uRocks, arr);
    gl.uniform1f(locB.uRockN, n);
    draw();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  var ripArr = new Float32Array(40), lantArr = new Float32Array(12);
  // env: 見た目のパラメータ（ステージで変わる）
  W.render = function (time, env, ripples, lanterns, sweep) {
    if (!ok || !tex) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(progFrame);
    setCommon(locF, W._lastLayout);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(locF.uBake, 0);
    gl.uniform1f(locF.uTime, time);
    ripArr.fill(0);
    for (var i = 0; i < Math.min(10, ripples.length); i++) {
      var r = ripples[i];
      ripArr[i * 4] = r.x; ripArr[i * 4 + 1] = r.y; ripArr[i * 4 + 2] = r.age; ripArr[i * 4 + 3] = r.str;
    }
    gl.uniform4fv(locF.uRip, ripArr);
    lantArr.fill(0);
    for (var j = 0; j < Math.min(3, lanterns.length); j++) {
      var l = lanterns[j];
      lantArr[j * 4] = l.x; lantArr[j * 4 + 1] = l.y; lantArr[j * 4 + 2] = l.r; lantArr[j * 4 + 3] = l.i;
    }
    gl.uniform4fv(locF.uLant, lantArr);
    gl.uniform3fv(locF.uAmb, env.amb);
    gl.uniform3fv(locF.uWater, env.water);
    gl.uniform3fv(locF.uSky, env.sky);
    gl.uniform3fv(locF.uSky2, env.sky2 || env.sky);
    gl.uniform3fv(locF.uCausCol, env.causCol);
    gl.uniform3fv(locF.uMistCol, env.mistCol);
    gl.uniform3fv(locF.uGlintCol, env.glintCol);
    gl.uniform1f(locF.uCaus, env.caus);
    gl.uniform1f(locF.uMist, env.mist);
    gl.uniform1f(locF.uSat, env.sat);
    gl.uniform1f(locF.uDapple, env.dapple);
    gl.uniform1f(locF.uGlint, env.glint);
    gl.uniform1f(locF.uMoon, env.moon);
    gl.uniform1f(locF.uRefl, env.refl || 0);
    gl.uniform2f(locF.uMoonPos, env.moonPos[0], env.moonPos[1]);
    gl.uniform4f(locF.uSweep, sweep.x, sweep.y, sweep.r, sweep.i);
    draw();
  };
  return W;
})();
