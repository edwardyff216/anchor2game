import {
  PART_VS,
  PART_FS,
  GEOM_VS,
  GEOM_FS,
  LIGHT_VS,
  LIGHT_FS,
  PRESENT_VS,
  PRESENT_FS,
} from './shaders.js';

export const LOGICAL_W = 480;
export const LOGICAL_H = 270;

const GEOM_FLOATS = 14; // aPos(2), aUV(2), aColor(4), aMeta(4), aStyle(2)
const PART_FLOATS = 10; // aPos(2), aTexUV(2), aTint(4), aMode(2)
const MAX_QUADS = 8192;
const MAX_PARTS = 512;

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

function createNearestTexture(gl, w, h, internalFmt = gl.RGBA8, fmt = gl.RGBA, data = null) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, w, h, 0, fmt, gl.UNSIGNED_BYTE, data);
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
    this.assetsLoaded = false;

    this.partProg = createProgram(gl, PART_VS, PART_FS);
    this.geomProg = createProgram(gl, GEOM_VS, GEOM_FS);
    this.lightProg = createProgram(gl, LIGHT_VS, LIGHT_FS);
    this.presentProg = createProgram(gl, PRESENT_VS, PRESENT_FS);

    this.partUniforms = {
      uResolution: gl.getUniformLocation(this.partProg, 'uResolution'),
      uCharTex: gl.getUniformLocation(this.partProg, 'uCharTex'),
      uCharEmissive: gl.getUniformLocation(this.partProg, 'uCharEmissive'),
    };
    this.geomUniforms = {
      uResolution: gl.getUniformLocation(this.geomProg, 'uResolution'),
    };
    this.lightUniforms = {
      uSceneAlbedo: gl.getUniformLocation(this.lightProg, 'uSceneAlbedo'),
      uSceneNormal: gl.getUniformLocation(this.lightProg, 'uSceneNormal'),
      uSceneMeta: gl.getUniformLocation(this.lightProg, 'uSceneMeta'),
      uFgLayer: gl.getUniformLocation(this.lightProg, 'uFgLayer'),
      uDynDiffuse: gl.getUniformLocation(this.lightProg, 'uDynDiffuse'),
      uDynMeta: gl.getUniformLocation(this.lightProg, 'uDynMeta'),
      uResolution: gl.getUniformLocation(this.lightProg, 'uResolution'),
      uTime: gl.getUniformLocation(this.lightProg, 'uTime'),
      uCanalSurfaceY: gl.getUniformLocation(this.lightProg, 'uCanalSurfaceY'),
      uLanternFlicker: gl.getUniformLocation(this.lightProg, 'uLanternFlicker'),
      uTerminalSurge: gl.getUniformLocation(this.lightProg, 'uTerminalSurge'),
      uShakePx: gl.getUniformLocation(this.lightProg, 'uShakePx'),
      uLightCount: gl.getUniformLocation(this.lightProg, 'uLightCount'),
      uLightPosRadius: gl.getUniformLocation(this.lightProg, 'uLightPosRadius'),
      uLightColorIntensity: gl.getUniformLocation(this.lightProg, 'uLightColorIntensity'),
    };
    this.presentUniforms = {
      uTexture: gl.getUniformLocation(this.presentProg, 'uTexture'),
    };

    // Framebuffer 1: Dynamic Overlay MRT (Diffuse + Meta)
    this.dynDiffTex = createNearestTexture(gl, LOGICAL_W, LOGICAL_H);
    this.dynMetaTex = createNearestTexture(gl, LOGICAL_W, LOGICAL_H);
    this.dynFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.dynFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.dynDiffTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.dynMetaTex, 0);

    // Framebuffer 2: Composite Lit Output
    this.litTex = createNearestTexture(gl, LOGICAL_W, LOGICAL_H);
    this.litFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.litFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.litTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Dynamic geometry batch
    this.geomData = new Float32Array(MAX_QUADS * 6 * GEOM_FLOATS);
    this.quadCount = 0;
    this.geomVao = gl.createVertexArray();
    gl.bindVertexArray(this.geomVao);
    this.geomVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.geomVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.geomData.byteLength, gl.DYNAMIC_DRAW);
    const gStride = GEOM_FLOATS * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, gStride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, gStride, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, gStride, 16);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, gStride, 32);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 2, gl.FLOAT, false, gStride, 48);

    // Articulated character parts batch
    this.partData = new Float32Array(MAX_PARTS * 6 * PART_FLOATS);
    this.partCount = 0;
    this.partVao = gl.createVertexArray();
    gl.bindVertexArray(this.partVao);
    this.partVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.partVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.partData.byteLength, gl.DYNAMIC_DRAW);
    const pStride = PART_FLOATS * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, pStride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, pStride, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, pStride, 16);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 2, gl.FLOAT, false, pStride, 32);

    this.emptyVao = gl.createVertexArray();
    gl.bindVertexArray(null);
  }

  loadAssets(assets, charW, charH) {
    const gl = this.gl;
    this.charW = charW;
    this.charH = charH;
    this.sceneAlbedoTex = createNearestTexture(gl, LOGICAL_W, LOGICAL_H, gl.RGB8, gl.RGB, assets.sceneRGB);
    this.sceneNormalTex = createNearestTexture(gl, LOGICAL_W, LOGICAL_H, gl.RG8, gl.RG, assets.sceneNormalRG);
    this.sceneMetaTex = createNearestTexture(gl, LOGICAL_W, LOGICAL_H, gl.RGBA8, gl.RGBA, assets.sceneMetaRGBA);
    this.fgLayerTex = createNearestTexture(gl, LOGICAL_W, LOGICAL_H, gl.RGBA8, gl.RGBA, assets.fgRGBA);
    this.charAlbedoTex = createNearestTexture(gl, charW, charH, gl.RGBA8, gl.RGBA, assets.charRGBA);
    this.charEmissiveTex = createNearestTexture(gl, charW, charH, gl.RGB8, gl.RGB, assets.charEmissiveRGB);
    this.assetsLoaded = true;
  }

  beginBatch() {
    this.quadCount = 0;
  }

  beginParts() {
    this.partCount = 0;
  }

  pushPartRotated(
    pivotX,
    pivotY,
    localOffsetX,
    localOffsetY,
    dw,
    dh,
    sx,
    sy,
    sw,
    sh,
    angleRad = 0,
    flipX = false,
    tint = [1, 1, 1, 1],
    mode = 0,
    emissiveBoost = 1.0
  ) {
    if (this.partCount >= MAX_PARTS || dw <= 0 || dh <= 0) return;

    let u0 = sx / this.charW;
    let u1 = (sx + sw) / this.charW;
    let lx0 = localOffsetX;
    let lx1 = localOffsetX + dw;
    let ang = angleRad;
    if (flipX) {
      const tmp = u0;
      u0 = u1;
      u1 = tmp;
      lx0 = -localOffsetX - dw;
      lx1 = -localOffsetX;
      ang = -angleRad;
    }
    const v0 = sy / this.charH;
    const v1 = (sy + sh) / this.charH;
    const ly0 = localOffsetY;
    const ly1 = localOffsetY + dh;

    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const rotX = (lx, ly) => pivotX + lx * c - ly * s;
    const rotY = (lx, ly) => pivotY + lx * s + ly * c;

    const r = tint[0], g = tint[1], b = tint[2], a = tint[3] ?? 1;
    let idx = this.partCount * 6 * PART_FLOATS;
    const d = this.partData;

    const writeVert = (vx, vy, u, v) => {
      d[idx++] = vx;
      d[idx++] = vy;
      d[idx++] = u;
      d[idx++] = v;
      d[idx++] = r;
      d[idx++] = g;
      d[idx++] = b;
      d[idx++] = a;
      d[idx++] = mode;
      d[idx++] = emissiveBoost;
    };

    const x0 = rotX(lx0, ly0), y0 = rotY(lx0, ly0);
    const x1 = rotX(lx1, ly0), y1 = rotY(lx1, ly0);
    const x2 = rotX(lx1, ly1), y2 = rotY(lx1, ly1);
    const x3 = rotX(lx0, ly1), y3 = rotY(lx0, ly1);

    writeVert(x0, y0, u0, v0);
    writeVert(x1, y1, u1, v0);
    writeVert(x3, y3, u0, v1);

    writeVert(x3, y3, u0, v1);
    writeVert(x1, y1, u1, v0);
    writeVert(x2, y2, u1, v1);

    this.partCount++;
  }

  pushPart(dx, dy, dw, dh, sx, sy, sw, sh, flipX = false, tint = [1, 1, 1, 1], mode = 0, emissiveBoost = 1.0) {
    this.pushPartRotated(dx, dy, 0, 0, dw, dh, sx, sy, sw, sh, 0, flipX, tint, mode, emissiveBoost);
  }

  pushPolyQuad(x0, y0, x1, y1, x2, y2, x3, y3, color, emissive = [0, 0, 0], metaTag = 0, styleMode = 0, seed = 0) {
    if (this.quadCount >= MAX_QUADS) return;

    const r = color[0], g = color[1], b = color[2], a = color[3] ?? 1;
    const er = emissive[0], eg = emissive[1], eb = emissive[2];
    let idx = this.quadCount * 6 * GEOM_FLOATS;
    const d = this.geomData;

    const writeVert = (vx, vy, u, v) => {
      d[idx++] = vx;
      d[idx++] = vy;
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

  renderFrame(
    time,
    canalSurfaceY,
    lanternFlicker,
    terminalSurge,
    shakePx,
    lights,
    drawBackFn,
    drawPartsFn,
    drawEffectsOpaqueFn,
    drawEffectsTranslucentFn,
    drawHudFn = null
  ) {
    if (!this.assetsLoaded) return;
    const gl = this.gl;
    this.drawCalls = 0;

    // 1. Dynamic Overlay Pass (Contact Shadows/Scarf -> 1:1 Articulated Parts -> Katana/Drone/FX -> Rain)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.dynFbo);
    gl.viewport(0, 0, LOGICAL_W, LOGICAL_H);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // 1a. Back layer (contact shadows, trailing scarf behind body, wind-up blade behind shoulder)
    if (drawBackFn) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.geomProg);
      gl.uniform2f(this.geomUniforms.uResolution, LOGICAL_W, LOGICAL_H);
      gl.bindVertexArray(this.geomVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.geomVbo);
      this.beginBatch();
      drawBackFn(this);
      if (this.quadCount > 0) {
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.geomData.subarray(0, this.quadCount * 6 * GEOM_FLOATS));
        gl.drawArrays(gl.TRIANGLES, 0, this.quadCount * 6);
        this.drawCalls++;
      }
      gl.disable(gl.BLEND);
    }

    // 1b. Articulated 1:1 character parts & silhouette afterimages
    gl.useProgram(this.partProg);
    gl.uniform2f(this.partUniforms.uResolution, LOGICAL_W, LOGICAL_H);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.charAlbedoTex);
    gl.uniform1i(this.partUniforms.uCharTex, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.charEmissiveTex);
    gl.uniform1i(this.partUniforms.uCharEmissive, 1);

    gl.bindVertexArray(this.partVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.partVbo);
    this.beginParts();
    drawPartsFn(this);
    if (this.partCount > 0) {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.partData.subarray(0, this.partCount * 6 * PART_FLOATS));
      gl.drawArrays(gl.TRIANGLES, 0, this.partCount * 6);
      this.drawCalls++;
    }

    // 1c. Foreground opaque combat arm/katana, smear trails, drone, sparks, CRT scanlines
    gl.useProgram(this.geomProg);
    gl.uniform2f(this.geomUniforms.uResolution, LOGICAL_W, LOGICAL_H);
    gl.bindVertexArray(this.geomVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.geomVbo);
    this.beginBatch();
    drawEffectsOpaqueFn(this);
    if (this.quadCount > 0) {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.geomData.subarray(0, this.quadCount * 6 * GEOM_FLOATS));
      gl.drawArrays(gl.TRIANGLES, 0, this.quadCount * 6);
      this.drawCalls++;
    }

    // 1d. Translucent rain, splashes, ripples, motes, mist onto dynDiff only
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.NONE]);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.beginBatch();
    drawEffectsTranslucentFn(this);
    if (this.quadCount > 0) {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.geomData.subarray(0, this.quadCount * 6 * GEOM_FLOATS));
      gl.drawArrays(gl.TRIANGLES, 0, this.quadCount * 6);
      this.drawCalls++;
    }
    gl.disable(gl.BLEND);

    // 2. Composite 1:1 Scene + Normal-Mapped Dynamic Lights + 1px Rim Light + Water Reflections + Bloom + FG Occlusion
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.litFbo);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.viewport(0, 0, LOGICAL_W, LOGICAL_H);
    gl.useProgram(this.lightProg);

    const bindTex = (unit, tex, loc) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(loc, unit);
    };
    bindTex(0, this.sceneAlbedoTex, this.lightUniforms.uSceneAlbedo);
    bindTex(1, this.sceneNormalTex, this.lightUniforms.uSceneNormal);
    bindTex(2, this.sceneMetaTex, this.lightUniforms.uSceneMeta);
    bindTex(3, this.fgLayerTex, this.lightUniforms.uFgLayer);
    bindTex(4, this.dynDiffTex, this.lightUniforms.uDynDiffuse);
    bindTex(5, this.dynMetaTex, this.lightUniforms.uDynMeta);

    gl.uniform2f(this.lightUniforms.uResolution, LOGICAL_W, LOGICAL_H);
    gl.uniform1f(this.lightUniforms.uTime, time);
    gl.uniform1f(this.lightUniforms.uCanalSurfaceY, canalSurfaceY);
    gl.uniform1f(this.lightUniforms.uLanternFlicker, lanternFlicker);
    gl.uniform1f(this.lightUniforms.uTerminalSurge, terminalSurge);
    gl.uniform2f(this.lightUniforms.uShakePx, shakePx[0], shakePx[1]);

    const count = Math.min(12, lights.length);
    const posRad = new Float32Array(12 * 4);
    const colInt = new Float32Array(12 * 4);
    for (let i = 0; i < count; i++) {
      const L = lights[i];
      posRad[i * 4 + 0] = L.x;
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

    // 2b. Optional crisp diegetic pixel-art HUD drawn unlit directly over litFbo (immune to shake/fg occlusion)
    if (drawHudFn) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.geomProg);
      gl.uniform2f(this.geomUniforms.uResolution, LOGICAL_W, LOGICAL_H);
      gl.bindVertexArray(this.geomVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.geomVbo);
      this.beginBatch();
      drawHudFn(this);
      if (this.quadCount > 0) {
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.geomData.subarray(0, this.quadCount * 6 * GEOM_FLOATS));
        gl.drawArrays(gl.TRIANGLES, 0, this.quadCount * 6);
        this.drawCalls++;
      }
      gl.disable(gl.BLEND);
      gl.bindVertexArray(this.emptyVao);
    }

    // 3. Present nearest-neighbor to screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.presentProg);
    bindTex(0, this.litTex, this.presentUniforms.uTexture);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    this.drawCalls++;

    gl.bindVertexArray(null);
  }
}
