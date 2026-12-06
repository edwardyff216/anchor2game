// Pure GLSL ES 3.00 shaders for NEON AQUEDUCT (Round 1.8 Indie-Polish Pass):
// - PART_VS/FS: Articulated 1:1 extracted character parts, dithered afterimages & silhouette tag
// - GEOM_VS/FS: Procedural pixel effects with optional 4x4 Bayer ordered pixel dithering
// - LIGHT_VS/FS: 1:1 scene + 2D normal-mapped dynamic lights + 1px directional entity rim-light
//                + live animated canal/puddle reflections + emissive bloom + fg occlusion + micro-shake
// - PRESENT_VS/FS: Crisp nearest-neighbor upscale

export const PART_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aTexUV;
layout(location = 2) in vec4 aTint;
layout(location = 3) in vec2 aMode; // x: 0=sprite, 1=afterimage, 2=hitflash; y: emissive boost

uniform vec2 uResolution;

out vec2 vPos;
out vec2 vTexUV;
out vec4 vTint;
out vec2 vMode;

void main() {
  vec2 snapped = floor(aPos + 0.5);
  vec2 ndc = vec2(
    (snapped.x / uResolution.x) * 2.0 - 1.0,
    1.0 - (snapped.y / uResolution.y) * 2.0
  );
  gl_Position = vec4(ndc, 0.0, 1.0);
  vPos = snapped;
  vTexUV = aTexUV;
  vTint = aTint;
  vMode = aMode;
}
`;

export const PART_FS = `#version 300 es
precision highp float;

in vec2 vPos;
in vec2 vTexUV;
in vec4 vTint;
in vec2 vMode;

uniform sampler2D uCharTex;
uniform sampler2D uCharEmissive;

layout(location = 0) out vec4 outDiffuse;
layout(location = 1) out vec4 outMeta;

void main() {
  vec4 tex = texture(uCharTex, vTexUV);
  if (tex.a < 0.15) discard;

  vec3 em = texture(uCharEmissive, vTexUV).rgb;
  if (vMode.x > 1.5) {
    outDiffuse = vec4(1.0, 0.98, 1.0, 1.0);
    outMeta = vec4(0.65, 0.9, 1.0, 1.0);
    return;
  }
  if (vMode.x > 0.5) {
    // Dithered silhouette afterimage
    vec2 px = floor(vPos);
    if (mod(px.x + px.y, 2.0) < 0.5) discard;
    outDiffuse = vec4(vTint.rgb, vTint.a);
    outMeta = vec4(vTint.rgb * 0.42, 0.0);
    return;
  }

  outDiffuse = vec4(tex.rgb * vTint.rgb, tex.a * vTint.a);
  // Alpha = 1.0 marks solid entity silhouette for 1px directional rim-lighting
  outMeta = vec4(em * vMode.y, 1.0);
}
`;

export const GEOM_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUV;
layout(location = 2) in vec4 aColor;
layout(location = 3) in vec4 aMeta;
layout(location = 4) in vec2 aStyle; // x: 0=solid, 1=bayer-dithered alpha, 2=soft radial ellipse

uniform vec2 uResolution;

out vec2 vPos;
out vec2 vUV;
out vec4 vColor;
out vec4 vMeta;
out vec2 vStyle;

void main() {
  vec2 snapped = floor(aPos + 0.5);
  vec2 ndc = vec2(
    (snapped.x / uResolution.x) * 2.0 - 1.0,
    1.0 - (snapped.y / uResolution.y) * 2.0
  );
  gl_Position = vec4(ndc, 0.0, 1.0);
  vPos = snapped;
  vUV = aUV;
  vColor = aColor;
  vMeta = aMeta;
  vStyle = aStyle;
}
`;

export const GEOM_FS = `#version 300 es
precision highp float;

in vec2 vPos;
in vec2 vUV;
in vec4 vColor;
in vec4 vMeta;
in vec2 vStyle;

layout(location = 0) out vec4 outDiffuse;
layout(location = 1) out vec4 outMeta;

float bayer4(vec2 px) {
  int x = int(mod(px.x, 4.0));
  int y = int(mod(px.y, 4.0));
  int idx = y * 4 + x;
  float m[16] = float[16](
     0.0,  8.0,  2.0, 10.0,
    12.0,  4.0, 14.0,  6.0,
     3.0, 11.0,  1.0,  9.0,
    15.0,  7.0, 13.0,  5.0
  );
  return (m[idx] + 0.5) / 16.0;
}

void main() {
  vec4 col = vColor;
  vec4 meta = vMeta;
  float mode = vStyle.x;

  if (mode > 1.5) {
    // Mode 2: Soft radial ellipse (contact shadows, puddles, glints)
    vec2 d = (vUV - 0.5) * 2.0;
    float r2 = dot(d, d);
    if (r2 > 1.0) discard;
    float fall = (1.0 - r2) * col.a;
    if (fall < bayer4(floor(vPos)) * 0.45) discard;
    col.a = clamp(fall * 1.15, 0.0, 0.85);
  } else if (mode > 0.5) {
    // Mode 1: Authentic 4x4 Bayer ordered pixel dithering (sword smear tails, scanner cones, mist)
    if (col.a < bayer4(floor(vPos))) discard;
    col.a = clamp(max(col.a, 0.72), 0.0, 1.0);
  }

  if (col.a < 0.01 && length(meta.rgb) < 0.01) discard;
  outDiffuse = col;
  outMeta = meta;
}
`;

export const LIGHT_VS = `#version 300 es
precision highp float;

const vec2 QUAD[6] = vec2[6](
  vec2(-1.0, -1.0),
  vec2( 1.0, -1.0),
  vec2(-1.0,  1.0),
  vec2(-1.0,  1.0),
  vec2( 1.0, -1.0),
  vec2( 1.0,  1.0)
);

out vec2 vUV;

void main() {
  vec2 p = QUAD[gl_VertexID];
  gl_Position = vec4(p, 0.0, 1.0);
  vUV = p * 0.5 + 0.5;
}
`;

export const LIGHT_FS = `#version 300 es
precision highp float;

in vec2 vUV;

uniform sampler2D uSceneAlbedo;
uniform sampler2D uSceneNormal;
uniform sampler2D uSceneMeta;
uniform sampler2D uFgLayer;
uniform sampler2D uDynDiffuse;
uniform sampler2D uDynMeta;

uniform vec2 uResolution;
uniform float uTime;
uniform float uCanalSurfaceY;
uniform float uLanternFlicker;
uniform float uTerminalSurge;
uniform vec2 uShakePx;

uniform int uLightCount;
uniform vec4 uLightPosRadius[12];      // xy in screen px, z = radius, w = stretchY
uniform vec4 uLightColorIntensity[12]; // rgb, w = intensity

out vec4 outColor;

float bayer4(vec2 px) {
  int x = int(mod(px.x, 4.0));
  int y = int(mod(px.y, 4.0));
  int idx = y * 4 + x;
  float m[16] = float[16](
     0.0,  8.0,  2.0, 10.0,
    12.0,  4.0, 14.0,  6.0,
     3.0, 11.0,  1.0,  9.0,
    15.0,  7.0, 13.0,  5.0
  );
  return (m[idx] + 0.5) / 16.0;
}

void main() {
  // Integer pixel-aligned micro-shake
  vec2 shakeUV = vec2(uShakePx.x / uResolution.x, -uShakePx.y / uResolution.y);
  vec2 baseUV = clamp(vUV + shakeUV, vec2(0.0), vec2(0.999));

  vec2 screenPx = vec2(floor(baseUV.x * uResolution.x), floor((1.0 - baseUV.y) * uResolution.y));
  // Top-down UV matches uploaded image textures (sceneAlbedo, sceneNormal, sceneMeta, fgLayer)
  vec2 topDownUV = vec2(baseUV.x, 1.0 - baseUV.y);

  vec4 sceneMeta = texture(uSceneMeta, topDownUV);
  float surfaceTag = sceneMeta.a;

  // Live pixel-quantized ripple offset for deep canal water (tag=1.0) & floor puddles (tag=0.5)
  float isCanal = step(0.8, surfaceTag);
  float isPuddle = step(0.25, surfaceTag) * (1.0 - isCanal);
  float dyCanal = max(0.0, screenPx.y - uCanalSurfaceY);
  float canalWave = sin(screenPx.y * 0.72 + uTime * 3.1 + screenPx.x * 0.035) * 0.85
                  + sin(screenPx.y * 1.45 - uTime * 2.1 + screenPx.x * 0.07) * 0.45;
  float waveAmp = mix(0.0, clamp(dyCanal / 20.0, 0.30, 1.15), isCanal)
                + mix(0.0, 0.38, isPuddle);
  float wavePx = floor(canalWave * waveAmp + 0.25);
  float waveUV = wavePx / uResolution.x;

  vec2 sampleUV = vec2(clamp(topDownUV.x + waveUV, 0.0, 0.999), topDownUV.y);
  vec3 sceneCol = texture(uSceneAlbedo, sampleUV).rgb;
  vec2 normXY = texture(uSceneNormal, sampleUV).rg * 2.0 - 1.0;
  vec3 norm3 = normalize(vec3(normXY, 0.62));

  // Subtle living flicker on amber cage lantern & distant shaft neon signs
  float lanternDist = length(screenPx - vec2(311.0, 112.0));
  if (lanternDist < 48.0) {
    float lf = 1.0 + (uLanternFlicker - 1.0) * (1.0 - lanternDist / 48.0) * 1.5;
    sceneCol *= lf;
  }
  // Subtle micro-flicker on distant vertical neon signs in shaft
  if (screenPx.x > 144.0 && screenPx.x < 204.0 && screenPx.y > 46.0 && screenPx.y < 88.0 && length(sceneMeta.rgb) > 0.3) {
    float signFlick = 0.95 + 0.05 * sin(uTime * 7.3 + screenPx.x * 0.4) * step(0.2, sin(uTime * 1.9));
    sceneCol *= signFlick;
  }

  // Normal-mapped dynamic light deltas (visor, slashes, drone eye, lantern delta, terminal)
  float bayer = (bayer4(screenPx) - 0.5) * 0.065;
  vec3 dynLight = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    if (i >= uLightCount) break;
    vec4 pr = uLightPosRadius[i];
    vec4 ci = uLightColorIntensity[i];
    vec2 diff = pr.xy - screenPx;
    diff.y *= pr.w;
    float d = length(diff);
    if (d < pr.z) {
      float falloff = pow(1.0 - d / pr.z, 1.75);
      vec3 ldir = normalize(vec3(diff.x, -diff.y, 24.0));
      float ndotl = 0.46 + 0.54 * max(0.0, dot(norm3, ldir));
      float dithered = clamp(falloff * ndotl + bayer * smoothstep(0.05, 0.5, falloff), 0.0, 1.25);
      dynLight += ci.rgb * (ci.w * dithered);
    }
  }

  // Expanding cyan scanline pulse ring on terminal hack
  if (uTerminalSurge > 0.01) {
    float ringR = (1.0 - uTerminalSurge) * 230.0;
    float dTerm = length(screenPx - vec2(368.0, 50.0));
    float ringBand = smoothstep(14.0, 0.0, abs(dTerm - ringR)) * uTerminalSurge;
    float scanGrid = 0.75 + 0.25 * mod(screenPx.y, 2.0);
    dynLight += vec3(0.22, 0.96, 1.0) * ringBand * scanGrid * 1.15;
  }

  // Apply dynamic normal-mapped lighting onto the 1:1 scene
  vec3 color = sceneCol * (vec3(1.0) + dynLight * 0.52) + dynLight * 0.032;

  // Live reflections of dynamic character, drone, katana & sparks in canal water & floor puddles
  if (isCanal > 0.5) {
    float surfUV = 1.0 - (uCanalSurfaceY / uResolution.y);
    float dy = max(0.0, surfUV - baseUV.y);
    float reflUVy = clamp(surfUV + dy * 1.08 + 6.0 / uResolution.y, 0.0, 0.99);
    vec2 reflUV = vec2(clamp(baseUV.x + waveUV * 1.5, 0.0, 0.999), reflUVy);
    vec4 rDyn = texture(uDynDiffuse, reflUV);
    vec3 rMeta = texture(uDynMeta, reflUV).rgb;
    float scan = 0.70 + 0.30 * mod(screenPx.y, 2.0);
    float fade = clamp(1.0 - dy * 2.0, 0.22, 0.88);
    // Crisp dark silhouette + tinted dynamic reflection on water surface
    color = mix(color, rDyn.rgb * vec3(0.62, 0.86, 0.98) * scan, rDyn.a * 0.62 * fade);
    color += rMeta * scan * 1.10 * fade;
    // Gentle horizontal specular ripple shimmer on existing bright canal reflections
    float glint = step(0.86, sin(screenPx.x * 0.14 + screenPx.y * 0.9 + uTime * 2.6)) * dot(sceneCol, vec3(0.3, 0.6, 0.1));
    color += sceneCol * glint * 0.28;
  } else if (isPuddle > 0.5) {
    vec2 pUV1 = vec2(clamp(baseUV.x + waveUV, 0.0, 0.999), clamp(baseUV.y + 8.0 / uResolution.y, 0.0, 0.99));
    vec2 pUV2 = vec2(clamp(baseUV.x - waveUV, 0.0, 0.999), clamp(baseUV.y + 22.0 / uResolution.y, 0.0, 0.99));
    vec2 pUV3 = vec2(clamp(baseUV.x + waveUV * 0.5, 0.0, 0.999), clamp(baseUV.y + 38.0 / uResolution.y, 0.0, 0.99));
    vec4 rd1 = texture(uDynDiffuse, pUV1);
    vec4 rd2 = texture(uDynDiffuse, pUV2);
    vec3 rm = max(max(texture(uDynMeta, pUV1).rgb, texture(uDynMeta, pUV2).rgb), texture(uDynMeta, pUV3).rgb * 0.8);
    float rAlpha = max(rd1.a * 0.52, rd2.a * 0.34);
    vec3 rCol = rd1.a >= rd2.a ? rd1.rgb : rd2.rgb;
    color = mix(color, rCol * vec3(0.72, 0.95, 1.06), rAlpha * 0.60);
    color += rm * 0.85;
  }

  // Composite dynamic character, drone, katana, smears, sparks & rain
  vec2 texel = 1.0 / uResolution;
  vec4 dynDiff = texture(uDynDiffuse, baseUV);
  vec4 dynMetaSample = texture(uDynMeta, baseUV);
  vec3 dynEm = dynMetaSample.rgb;

  vec3 shadedDyn = dynDiff.rgb;
  // Real-time 1-pixel directional rim lighting & environmental color wash on solid entities
  if (dynMetaSample.a > 0.7 && dynDiff.a > 0.85) {
    float aL = step(0.5, texture(uDynMeta, baseUV + vec2(-texel.x, 0.0)).a);
    float aR = step(0.5, texture(uDynMeta, baseUV + vec2( texel.x, 0.0)).a);
    float aU = step(0.5, texture(uDynMeta, baseUV + vec2(0.0,  texel.y)).a);
    float aD = step(0.5, texture(uDynMeta, baseUV + vec2(0.0, -texel.y)).a);
    float isEdge = clamp(4.0 - (aL + aR + aU + aD), 0.0, 1.0);
    vec2 edgeDir = vec2(aL - aR, aU - aD); // points outward into empty air
    float edgeLen = length(edgeDir);
    vec2 edgeN = edgeLen > 0.01 ? (edgeDir / edgeLen) : vec2(0.0);

    // Environmental anchor light pool coloring (matches exact anchor_locked.jpg lights!)
    vec3 envTint = vec3(1.0);
    vec3 rimAccum = vec3(0.0);

    // 1. Left doorway warm amber
    vec2 dDoor = vec2(58.0, 96.0) - screenPx;
    float wDoor = clamp(1.0 - length(dDoor) / 115.0, 0.0, 1.0);
    envTint += vec3(0.28, 0.14, -0.04) * (wDoor * wDoor);
    rimAccum += vec3(1.0, 0.68, 0.28) * wDoor * max(0.0, dot(edgeN, normalize(dDoor))) * 0.55;

    // 2. Ladder warm amber cage lantern
    vec2 dLan = vec2(311.0, 112.0) - screenPx;
    float wLan = clamp(1.0 - length(dLan) / 96.0, 0.0, 1.0) * uLanternFlicker;
    envTint += vec3(0.32, 0.16, -0.05) * (wLan * wLan);
    rimAccum += vec3(1.0, 0.72, 0.30) * wLan * max(0.0, dot(edgeN, normalize(dLan))) * 0.72;

    // 3. Upper terminal room cyan tube
    vec2 dUp = vec2(366.0, 18.0) - screenPx;
    float wUp = clamp(1.0 - length(dUp) / 108.0, 0.0, 1.0);
    envTint += vec3(-0.04, 0.18, 0.28) * (wUp * wUp);
    rimAccum += vec3(0.28, 0.96, 1.0) * wUp * max(0.0, dot(edgeN, normalize(dUp))) * 0.62;

    // 4. Lower-right neon corridor cyan pillars
    vec2 dCor = vec2(418.0, 142.0) - screenPx;
    float wCor = clamp(1.0 - length(dCor) / 118.0, 0.0, 1.0);
    envTint += vec3(-0.05, 0.18, 0.28) * (wCor * wCor);
    rimAccum += vec3(0.26, 0.96, 1.0) * wCor * max(0.0, dot(edgeN, normalize(dCor))) * 0.65;

    // 5. Dynamic slash/drone lights rim
    for (int i = 2; i < 12; i++) {
      if (i >= uLightCount) break;
      vec4 pr = uLightPosRadius[i];
      vec4 ci = uLightColorIntensity[i];
      vec2 dl = pr.xy - screenPx;
      float wl = clamp(1.0 - length(dl) / max(pr.z, 1.0), 0.0, 1.0);
      if (wl > 0.01) {
        rimAccum += ci.rgb * (ci.w * wl * max(0.0, dot(edgeN, normalize(dl))) * 0.45);
      }
    }

    shadedDyn = shadedDyn * envTint + rimAccum * isEdge;
  }

  color = mix(color, shadedDyn, dynDiff.a);

  // Tight multi-tap emissive bloom on dynamic emissive (katana, smears, visor, drone eye, sparks)
  vec3 bloom = vec3(0.0);
  bloom += texture(uDynMeta, baseUV + vec2( texel.x,  0.0)).rgb * 0.22;
  bloom += texture(uDynMeta, baseUV + vec2(-texel.x,  0.0)).rgb * 0.22;
  bloom += texture(uDynMeta, baseUV + vec2( 0.0,  texel.y)).rgb * 0.22;
  bloom += texture(uDynMeta, baseUV + vec2( 0.0, -texel.y)).rgb * 0.22;
  bloom += texture(uDynMeta, baseUV + vec2( texel.x * 2.0,  texel.y * 2.0)).rgb * 0.13;
  bloom += texture(uDynMeta, baseUV + vec2(-texel.x * 2.0,  texel.y * 2.0)).rgb * 0.13;
  bloom += texture(uDynMeta, baseUV + vec2( texel.x * 2.0, -texel.y * 2.0)).rgb * 0.13;
  bloom += texture(uDynMeta, baseUV + vec2(-texel.x * 2.0, -texel.y * 2.0)).rgb * 0.13;
  bloom += texture(uDynMeta, baseUV + vec2( texel.x * 3.0,  0.0)).rgb * 0.07;
  bloom += texture(uDynMeta, baseUV + vec2(-texel.x * 3.0,  0.0)).rgb * 0.07;
  color += dynEm * 0.68 + bloom * 0.46;

  // Foreground occlusion layer (dark framing pipes & cables cleanly in front of player)
  vec4 fg = texture(uFgLayer, topDownUV);
  color = mix(color, fg.rgb, fg.a);

  // Very subtle atmospheric edge vignette focusing the eye on the aqueduct
  float vig = 1.0 - smoothstep(0.58, 1.08, length(vUV - 0.5) * 1.15);
  color *= mix(0.88, 1.02, vig);

  outColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

export const PRESENT_VS = `#version 300 es
precision highp float;

const vec2 QUAD[6] = vec2[6](
  vec2(-1.0, -1.0),
  vec2( 1.0, -1.0),
  vec2(-1.0,  1.0),
  vec2(-1.0,  1.0),
  vec2( 1.0, -1.0),
  vec2( 1.0,  1.0)
);

out vec2 vUV;

void main() {
  vec2 p = QUAD[gl_VertexID];
  gl_Position = vec4(p, 0.0, 1.0);
  vUV = p * 0.5 + 0.5;
}
`;

export const PRESENT_FS = `#version 300 es
precision highp float;

in vec2 vUV;
uniform sampler2D uTexture;
out vec4 outColor;

void main() {
  outColor = texture(uTexture, vUV);
}
`;
