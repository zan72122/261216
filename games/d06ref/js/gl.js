'use strict';
// WebGL2 の小さなヘルパー
const GLU = (() => {
  function compile(gl, type, src, name) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      const lines = src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n');
      console.error('[shader ' + name + ']\n' + log + '\n' + lines);
      throw new Error('shader compile failed: ' + name + ' ' + log);
    }
    return s;
  }

  function program(gl, vsSrc, fsSrc, name) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vsSrc, name + '.vs'));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fsSrc, name + '.fs'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(p));
      throw new Error('link failed: ' + name);
    }
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      const nm = info.name.replace(/\[0\]$/, '');
      u[nm] = gl.getUniformLocation(p, info.name);
    }
    return { p, u, name };
  }

  // attribs: {loc: {data: Float32Array, size}}
  function vao(gl, attribs, indices, dynamic) {
    const v = gl.createVertexArray();
    gl.bindVertexArray(v);
    const bufs = {};
    let count = 0;
    for (const loc in attribs) {
      const a = attribs[loc];
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, a.data, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      gl.enableVertexAttribArray(+loc);
      gl.vertexAttribPointer(+loc, a.size, gl.FLOAT, false, 0, 0);
      bufs[loc] = b;
      count = a.data.length / a.size;
    }
    let ib = null, itype = 0;
    if (indices) {
      ib = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
      itype = indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
      count = indices.length;
    }
    gl.bindVertexArray(null);
    return { vao: v, bufs, ib, itype, count };
  }

  function draw(gl, mesh, mode) {
    gl.bindVertexArray(mesh.vao);
    if (mesh.ib) gl.drawElements(mode === undefined ? gl.TRIANGLES : mode, mesh.count, mesh.itype, 0);
    else gl.drawArrays(mode === undefined ? gl.TRIANGLES : mode, 0, mesh.count);
  }

  function texture(gl, w, h, opt) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    const internal = opt.internal || gl.RGBA8;
    const format = opt.format || gl.RGBA;
    const type = opt.type || gl.UNSIGNED_BYTE;
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, opt.data || null);
    const filter = opt.filter || gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, opt.mipmap ? gl.LINEAR_MIPMAP_LINEAR : filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    const wrap = opt.wrap || gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    if (opt.mipmap) gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }

  return { program, vao, draw, texture };
})();
