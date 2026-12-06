import {
  GEOM_VS,
  GEOM_FS,
  LIGHT_VS,
  LIGHT_FS,
  PRESENT_VS,
  PRESENT_FS,
} from './shaders.js';

export const LOGICAL_W = 480;
export const LOGICAL_H = 270;
const FLOATS_PER_VERT = 14; // aPos(2), aUV(2), aColor(4), aMeta(4), aStyle(2)
const MAX_QUADS = 16384;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${info}`);
  }
  return shader;
}

function createProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog);
    throw new Error(`Program link error: ${info}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return prog;
}

function createNearestTexture(gl, w, h) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

export function hex(str, alpha = 1) {
  const clean = str.replace('#', '');
  const n = parseInt(clean, 16);
  return [
    ((n >> 16) & 255) / 255,
    ((n >> 8) & 255) / 255,
    (n & 255) / 255,
    alpha,
  ];
}

export class PixelWebGL2Engine {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) {
      throw new Error('WebGL2 is not supported in this browser.');
    }
    this.gl = gl;
    this.drawCalls = 0;

    // Programs
    this.geomProg = createProgram(gl, GEOM_VS, GEOM_FS);
    this.lightProg = createProgram(gl, LIGHT_VS, LIGHT_FS);
    this.presentProg = createProgram(gl, PRESENT_VS, PRESENT_FS);

    // Uniform locations
    this.geomUniforms = {
      uResolution: gl.getUniformLocation(this.geomProg, 'uResolution'),
      uTime: gl.getUniformLocation(this.geomProg, 'uTime'),
    };
    this.lightUniforms = {
      uDiffuse: gl.getUniformLocation(this.lightProg, 'uDiffuse'),
      uMeta: gl.getUniformLocation(this.lightProg, 'uMeta'),
      uResolution: gl.getUniformLocation(this.lightProg, 'uResolution'),
      uTime: gl.getUniformLocation(this.lightProg, 'uTime'),
      uCanalSurfaceY: gl.getUniformLocation(this.lightProg, 'uCanalSurfaceY'),
      uCamera: gl.getUniformLocation(this.lightProg, 'uCamera'),
      uLightCount: gl.getUniformLocation(this.lightProg, 'uLightCount'),
      uLightPosRadius: gl.getUniformLocation(this.lightProg, 'uLightPosRadius'),
      uLightColorIntensity: gl.getUniformLocation(this.lightProg, 'uLightColorIntensity'),
    };
    this.presentUniforms = {
      uTexture: gl.getUniformLocation(this.presentProg, 'uTexture'),
    };

    // Framebuffer 1: Geometry MRT (Diffuse + Meta)
    this.diffuseTex = createNearestTexture(gl, LOGICAL_W, LOGICAL_H);
    this.metaTex = createNearestTexture(gl, LOGICAL_W, LOGICAL_H);
    this.geomFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.geomFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.diffuseTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.metaTex, 0);

    // Framebuffer 2: Lit Output
    this.litTex = createNearestTexture(gl, LOGICAL_W, LOGICAL_H);
    this.litFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.litFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.litTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Dynamic batch VAO + VBO
    this.vertexData = new Float32Array(MAX_QUADS * 6 * FLOATS_PER_VERT);
    this.quadCount = 0;

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.vertexData.byteLength, gl.DYNAMIC_DRAW);

    const stride = FLOATS_PER_VERT * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 16);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 32);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 2, gl.FLOAT, false, stride, 48);

    // Empty VAO for fullscreen passes
    this.emptyVao = gl.createVertexArray();
    gl.bindVertexArray(null);
  }

  beginBatch() {
    this.quadCount = 0;
  }

  pushPolyQuad(x0, y0, x1, y1, x2, y2, x3, y3, color, emissive = [0, 0, 0], metaTag = 0, styleMode = 0, seed = 0) {
    if (this.quadCount >= MAX_QUADS) return;

    const r = color[0], g = color[1], b = color[2], a = color[3] ?? 1;
    const er = emissive[0], eg = emissive[1], eb = emissive[2];
    let idx = this.quadCount * 6 * FLOATS_PER_VERT;
    const d = this.vertexData;

    const writeVert = (vx, vy, u, v) => {
      d[idx++] = Math.round(vx);
      d[idx++] = Math.round(vy);
      d[idx++] = u;
      d[idx++] = v;
      d[idx++] = r;
      d[idx++] = g;
      d[idx++] = b;
      d[idx++] = a;
      d[idx++] = er;
      d[idx++] = eg;
      d[idx++] = eb;
      d[idx++] = metaTag;
      d[idx++] = styleMode;
      d[idx++] = seed;
    };

    writeVert(x0, y0, 0, 0);
    writeVert(x1, y1, 1, 0);
    writeVert(x3, y3, 0, 1);

    writeVert(x3, y3, 0, 1);
    writeVert(x1, y1, 1, 0);
    writeVert(x2, y2, 1, 1);

    this.quadCount++;
  }

  pushQuad(x, y, w, h, color, emissive = [0, 0, 0], metaTag = 0, styleMode = 0, seed = 0) {
    if (this.quadCount >= MAX_QUADS || w <= 0 || h <= 0) return;

    const x0 = Math.round(x);
    const y0 = Math.round(y);
    const x1 = Math.round(x + w);
    const y1 = Math.round(y + h);
    if (x1 <= x0 || y1 <= y0) return;

    this.pushPolyQuad(x0, y0, x1, y0, x1, y1, x0, y1, color, emissive, metaTag, styleMode, seed);
  }

  irregularPuddle(x, y, w, h = 4, seed = 1) {
    const rimCol = [0.06, 0.13, 0.19, 1];
    const bodyCol = [0.08, 0.23, 0.32, 1];
    // Dark wet rim around puddle
    this.pushQuad(x + 2, y - 1, Math.max(4, w - 4), 1, rimCol);
    this.pushQuad(x, y, w, h, rimCol);
    this.pushQuad(x + 3, y + h, Math.max(4, w - 6), 1, rimCol);

    // Organic stepped reflective water patches (metaTag = 0.5, styleMode = 3)
    const rows = Math.max(2, h);
    for (let r = 0; r < rows; r++) {
      const insetL = Math.floor(Math.abs(Math.sin(seed * 3.7 + r * 1.9)) * 4) + (r === 0 || r === rows - 1 ? 2 : 0);
      const insetR = Math.floor(Math.abs(Math.cos(seed * 2.3 + r * 2.1)) * 4) + (r === 0 || r === rows - 1 ? 2 : 0);
      const rw = Math.max(3, w - insetL - insetR);
      this.pushQuad(x + insetL, y + r, rw, 1, bodyCol, [0, 0, 0], 0.5, 3, seed + r);
    }
  }

  perspectiveGrateBridge(x, y, w, topH, trussH, steelCol, hiCol, darkCol) {
    // 2.5D top grating deck (perspective bars letting canal water show through)
    this.pushQuad(x, y, w, 1, hiCol);
    this.pushQuad(x, y + 1, w, 1, darkCol);
    // Perspective metal grating bars across top plane
    for (let gx = 2; gx < w - 2; gx += 4) {
      this.pushQuad(x + gx, y + 1, 2, topH - 1, steelCol);
      this.pushQuad(x + gx, y + 1, 1, topH - 1, hiCol);
    }
    // Horizontal cross-bars in grating
    for (let gy = 3; gy < topH; gy += 3) {
      this.pushQuad(x, y + gy, w, 1, darkCol);
    }
    // Front deck lip & lower truss girder
    const trussY = y + topH;
    this.pushQuad(x, trussY, w, 2, steelCol);
    this.pushQuad(x, trussY, w, 1, hiCol);
    this.pushQuad(x, trussY + trussH - 2, w, 2, steelCol);
    this.pushQuad(x, trussY + trussH - 1, w, 1, darkCol);

    const step = 12;
    const innerH = Math.max(2, trussH - 4);
    for (let bx = 0; bx < w - 2; bx += step) {
      this.pushQuad(x + bx, trussY + 2, 2, innerH, steelCol);
      for (let i = 0; i < innerH; i++) {
        const dx = Math.floor((i / innerH) * (step - 2));
        this.pushQuad(x + bx + dx, trussY + 2 + i, 2, 1, steelCol);
        if (bx + step - dx - 2 < w) {
          this.pushQuad(x + bx + step - dx - 2, trussY + 2 + i, 1, 1, darkCol);
        }
      }
    }
  }

  // Procedural pixel-art building primitives
  concreteSlab(x, y, w, h, baseCol, topCol, darkCol, seed = 1) {
    this.pushQuad(x, y, w, h, baseCol, [0, 0, 0], 0, 1, seed);
    this.pushQuad(x, y, w, 2, topCol, [0, 0, 0], 0, 0, 0);
    this.pushQuad(x, y + h - 2, w, 2, darkCol, [0, 0, 0], 0, 0, 0);
    // Procedural block cracks & rivets
    for (let cx = 12; cx < w - 10; cx += 28) {
      const hash = Math.abs(Math.sin(cx * 12.9898 + seed * 78.233));
      const crackH = 3 + Math.floor(hash * Math.min(8, h - 4));
      this.pushQuad(x + cx, y + 2, 1, crackH, darkCol);
      if (hash > 0.5 && cx + 2 < w) {
        this.pushQuad(x + cx + 1, y + 2 + crackH - 1, 2, 1, darkCol);
      }
    }
  }

  trussBridge(x, y, w, h, steelCol, hiCol, darkCol) {
    // Top metal grate deck
    this.pushQuad(x, y, w, 3, steelCol);
    this.pushQuad(x, y, w, 1, hiCol);
    for (let gx = 2; gx < w - 2; gx += 4) {
      this.pushQuad(x + gx, y + 1, 2, 2, darkCol);
    }
    // Lower truss beam
    this.pushQuad(x, y + h - 2, w, 2, steelCol);
    this.pushQuad(x, y + h - 1, w, 1, darkCol);
    // Diagonal truss struts
    const step = 12;
    for (let bx = 0; bx < w - 2; bx += step) {
      this.pushQuad(x + bx, y + 3, 2, h - 5, steelCol);
      const stepsY = Math.max(1, h - 5);
      for (let i = 0; i < stepsY; i++) {
        const dx = Math.floor((i / stepsY) * (step - 2));
        this.pushQuad(x + bx + dx, y + 3 + i, 2, 1, steelCol);
        if (bx + step - dx - 2 < w) {
          this.pushQuad(x + bx + step - dx - 2, y + 3 + i, 1, 1, darkCol);
        }
      }
    }
  }

  ladder(x, y, h, railCol, rungCol, hiCol) {
    this.pushQuad(x, y, 2, h, railCol);
    this.pushQuad(x, y, 1, h, hiCol);
    this.pushQuad(x + 14, y, 2, h, railCol);
    this.pushQuad(x + 14, y, 1, h, hiCol);
    for (let ry = y + 5; ry < y + h - 3; ry += 8) {
      this.pushQuad(x + 2, ry, 12, 2, rungCol);
      this.pushQuad(x + 2, ry, 12, 1, hiCol);
    }
  }

  pipe(x, y, w, h, horizontal, baseCol, hiCol, darkCol) {
    this.pushQuad(x, y, w, h, baseCol);
    if (horizontal) {
      this.pushQuad(x, y, w, 1, hiCol);
      this.pushQuad(x, y + h - 2, w, 2, darkCol);
      for (let fx = 16; fx < w - 8; fx += 44) {
        this.pushQuad(x + fx, y - 1, 3, h + 2, darkCol);
        this.pushQuad(x + fx + 1, y - 1, 1, h + 2, hiCol);
      }
    } else {
      this.pushQuad(x, y, 1, h, hiCol);
      this.pushQuad(x + w - 2, y, 2, h, darkCol);
      for (let fy = 18; fy < h - 8; fy += 42) {
        this.pushQuad(x - 1, y + fy, w + 2, 3, darkCol);
        this.pushQuad(x - 1, y + fy + 1, w + 2, 1, hiCol);
      }
    }
  }

  cable(x0, y0, x1, y1, sag, thickness, color) {
    const steps = Math.max(12, Math.floor(Math.hypot(x1 - x0, y1 - y0) / 3));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = x0 + (x1 - x0) * t;
      const py = y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * sag;
      this.pushQuad(px, py, thickness, thickness, color);
    }
  }

  neonTube(x, y, w, h, coreCol, emissiveCol) {
    this.pushQuad(x, y, w, h, coreCol, emissiveCol, 0, 0, 0);
  }

  renderFrame(time, cameraX, canalSurfaceY, lights, drawOpaqueFn, drawTranslucentFn) {
    const gl = this.gl;
    this.drawCalls = 0;

    // 1. Bind MRT Geometry FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.geomFbo);
    gl.viewport(0, 0, LOGICAL_W, LOGICAL_H);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.disable(gl.BLEND);
    gl.clearColor(0.035, 0.065, 0.10, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(this.geomProg);
    gl.uniform2f(this.geomUniforms.uResolution, LOGICAL_W, LOGICAL_H);
    gl.uniform1f(this.geomUniforms.uTime, time);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);

    // Opaque pass (world + water + player + emissive)
    this.beginBatch();
    drawOpaqueFn(this);
    if (this.quadCount > 0) {
      const floatCount = this.quadCount * 6 * FLOATS_PER_VERT;
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.vertexData.subarray(0, floatCount));
      gl.drawArrays(gl.TRIANGLES, 0, this.quadCount * 6);
      this.drawCalls++;
    }

    // Translucent pass (light cones, rain, mist) writing only to diffuse attachment
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.NONE]);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.beginBatch();
    drawTranslucentFn(this);
    if (this.quadCount > 0) {
      const floatCount = this.quadCount * 6 * FLOATS_PER_VERT;
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.vertexData.subarray(0, floatCount));
      gl.drawArrays(gl.TRIANGLES, 0, this.quadCount * 6);
      this.drawCalls++;
    }
    gl.disable(gl.BLEND);

    // 2. Lighting + Water Reflection + Bloom Pass -> Lit FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.litFbo);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.viewport(0, 0, LOGICAL_W, LOGICAL_H);
    gl.useProgram(this.lightProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.diffuseTex);
    gl.uniform1i(this.lightUniforms.uDiffuse, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.metaTex);
    gl.uniform1i(this.lightUniforms.uMeta, 1);

    gl.uniform2f(this.lightUniforms.uResolution, LOGICAL_W, LOGICAL_H);
    gl.uniform1f(this.lightUniforms.uTime, time);
    gl.uniform1f(this.lightUniforms.uCanalSurfaceY, canalSurfaceY);
    gl.uniform2f(this.lightUniforms.uCamera, cameraX, 0);

    const count = Math.min(16, lights.length);
    const posRad = new Float32Array(16 * 4);
    const colInt = new Float32Array(16 * 4);
    for (let i = 0; i < count; i++) {
      const L = lights[i];
      posRad[i * 4 + 0] = L.x - cameraX;
      posRad[i * 4 + 1] = L.y;
      posRad[i * 4 + 2] = L.radius;
      posRad[i * 4 + 3] = L.stretchY ?? 1.0;

      colInt[i * 4 + 0] = L.color[0];
      colInt[i * 4 + 1] = L.color[1];
      colInt[i * 4 + 2] = L.color[2];
      colInt[i * 4 + 3] = L.intensity;
    }

    gl.uniform1i(this.lightUniforms.uLightCount, count);
    gl.uniform4fv(this.lightUniforms.uLightPosRadius, posRad);
    gl.uniform4fv(this.lightUniforms.uLightColorIntensity, colInt);

    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    this.drawCalls++;

    // 3. Present Pass -> Screen Canvas (nearest neighbor)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.presentProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.litTex);
    gl.uniform1i(this.presentUniforms.uTexture, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    this.drawCalls++;

    gl.bindVertexArray(null);
  }
}
