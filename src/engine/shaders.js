// Pure GLSL ES 3.00 shaders for True 1:1 Anchor Recreation:
// - PART_VS/FS: Articulated 1:1 extracted character parts & dithered afterimages
// - GEOM_VS/FS: Procedural pixel effects (slashes, sparks, rain, CRT scanlines, [E] badge)
// - LIGHT_VS/FS: 1:1 scene + 2D normal-mapped dynamic lights + live water/puddle reflections + bloom + fg occlusion
// - PRESENT_VS/FS: Crisp nearest-neighbor upscale

export const PART_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aTexUV;
layout(location = 2) in vec4 aTint;
layout(location = 3) in vec2 aMode; // x: 0=sprite, 1=afterimage; y: emissive boost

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
  if (vMode.x > 0.5) {
    // Dithered silhouette afterimage
    vec2 px = floor(vPos);
    if (mod(px.x + px.y, 2.0) < 0.5) discard;
    outDiffuse = vec4(vTint.rgb, vTint.a);
    outMeta = vec4(vTint.rgb * 0.45, 0.0);
    return;
  }

  outDiffuse = vec4(tex.rgb * vTint.rgb, tex.a * vTint.a);
  outMeta = vec4(em * vMode.y, 0.0);
}
`;

export const GEOM_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUV;
layout(location = 2) in vec4 aColor;
layout(location = 3) in vec4 aMeta;
layout(location = 4) in vec2 aStyle;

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

void main() {
  if (vColor.a < 0.01 && length(vMeta.rgb) < 0.01) discard;
  outDiffuse = vColor;
  outMeta = vMeta;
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

uniform int uLightCount;
uniform vec4 uLightPosRadius[8];      // xy in screen px, z = radius, w = stretchY
uniform vec4 uLightColorIntensity[8]; // rgb, w = intensity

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
  vec2 screenPx = vec2(floor(vUV.x * uResolution.x), floor((1.0 - vUV.y) * uResolution.y));
  vec4 sceneMeta = texture(uSceneMeta, vUV);
  float surfaceTag = sceneMeta.a;

  // Flip Y for top-down image textures (scene, normals, fg) since FBO dynDiffuse is bottom-up UV
  vec2 topDownUV = vec2(vUV.x, 1.0 - vUV.y);

  // Live pixel-quantized ripple offset for deep canal water & puddles
  float isCanal = step(0.8, surfaceTag);
  float isPuddle = step(0.25, surfaceTag) * (1.0 - isCanal);
  float dyCanal = max(0.0, screenPx.y - uCanalSurfaceY);
  float waveAmp = mix(0.0, 1.15 * clamp(dyCanal / 22.0, 0.25, 1.0), isCanal) + mix(0.0, 0.45, isPuddle);
  float wavePx = floor(sin(screenPx.y * 0.78 + uTime * 3.3 + screenPx.x * 0.04) * waveAmp);
  float waveUV = wavePx / uResolution.x;

  vec2 sampleUV = vec2(clamp(topDownUV.x + waveUV, 0.0, 0.999), topDownUV.y);
  vec3 sceneCol = texture(uSceneAlbedo, sampleUV).rgb;
  vec2 normXY = texture(uSceneNormal, sampleUV).rg * 2.0 - 1.0;
  vec3 norm3 = normalize(vec3(normXY, 0.65));

  // Subtle live flicker on the amber cage lantern & terminal power surge wave
  float lanternDist = length(screenPx - vec2(311.0, 112.0));
  if (lanternDist < 42.0) {
    float lf = 1.0 + (uLanternFlicker - 1.0) * (1.0 - lanternDist / 42.0) * 1.4;
    sceneCol *= lf;
  }

  // Normal-mapped dynamic light deltas (player visor, slashes, terminal surge)
  float bayer = (bayer4(screenPx) - 0.5) * 0.07;
  vec3 dynLight = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    if (i >= uLightCount) break;
    vec4 pr = uLightPosRadius[i];
    vec4 ci = uLightColorIntensity[i];
    vec2 diff = pr.xy - screenPx;
    diff.y *= pr.w;
    float d = length(diff);
    if (d < pr.z) {
      float falloff = pow(1.0 - d / pr.z, 1.8);
      vec3 ldir = normalize(vec3(diff.x, -diff.y, 26.0));
      float ndotl = 0.48 + 0.52 * max(0.0, dot(norm3, ldir));
      float dithered = clamp(falloff * ndotl + bayer * smoothstep(0.05, 0.5, falloff), 0.0, 1.2);
      dynLight += ci.rgb * (ci.w * dithered);
    }
  }

  // Terminal power surge ring
  if (uTerminalSurge > 0.01) {
    float ringR = (1.0 - uTerminalSurge) * 190.0;
    float dTerm = length(screenPx - vec2(368.0, 52.0));
    float ringBand = smoothstep(14.0, 0.0, abs(dTerm - ringR)) * uTerminalSurge;
    dynLight += vec3(0.22, 0.96, 1.0) * ringBand * 0.95;
  }

  // Apply dynamic normal-mapped lighting onto the 1:1 scene
  vec3 color = sceneCol * (vec3(1.0) + dynLight * 0.55) + dynLight * 0.035;

  // Live reflections of dynamic character & slashes in canal water and floor puddles
  if (isCanal > 0.5) {
    float surfUV = 1.0 - (uCanalSurfaceY / uResolution.y);
    float dy = max(0.0, surfUV - vUV.y);
    float reflUVy = clamp(surfUV + dy * 1.05, 0.0, 0.99);
    vec2 reflUV = vec2(clamp(vUV.x + waveUV * 1.3, 0.0, 0.999), reflUVy);
    vec4 rDyn = texture(uDynDiffuse, reflUV);
    vec3 rMeta = texture(uDynMeta, reflUV).rgb;
    float scan = 0.72 + 0.28 * mod(screenPx.y, 2.0);
    float fade = clamp(1.0 - dy * 2.1, 0.2, 0.85);
    color = mix(color, rDyn.rgb * vec3(0.65, 0.88, 0.98) * scan, rDyn.a * 0.58 * fade);
    color += rMeta * scan * 0.95 * fade;
  } else if (isPuddle > 0.5) {
    vec2 pUV1 = vec2(clamp(vUV.x + waveUV, 0.0, 0.999), clamp(vUV.y + 8.0 / uResolution.y, 0.0, 0.99));
    vec2 pUV2 = vec2(clamp(vUV.x - waveUV, 0.0, 0.999), clamp(vUV.y + 20.0 / uResolution.y, 0.0, 0.99));
    vec4 rd1 = texture(uDynDiffuse, pUV1);
    vec4 rd2 = texture(uDynDiffuse, pUV2);
    vec3 rm = max(texture(uDynMeta, pUV1).rgb, texture(uDynMeta, pUV2).rgb);
    float rAlpha = max(rd1.a * 0.55, rd2.a * 0.35);
    vec3 rCol = rd1.a > rd2.a ? rd1.rgb : rd2.rgb;
    color = mix(color, rCol * vec3(0.75, 0.95, 1.05), rAlpha * 0.62);
    color += rm * 0.75;
  }

  // Composite dynamic character, slashes, sparks, rain & CRT scanlines
  vec4 dynDiff = texture(uDynDiffuse, vUV);
  vec3 dynEm = texture(uDynMeta, vUV).rgb;

  // Environmental light tinting on moving character so standing near amber doorway/lantern warms them
  vec3 envTint = vec3(1.0) + dynLight * 0.25;
  color = mix(color, dynDiff.rgb * envTint, dynDiff.a);

  // Tight multi-tap bloom on dynamic emissive (visor, collar, slashes, sparks)
  vec2 texel = 1.0 / uResolution;
  vec3 bloom = vec3(0.0);
  bloom += texture(uDynMeta, vUV + vec2( texel.x,  0.0)).rgb * 0.22;
  bloom += texture(uDynMeta, vUV + vec2(-texel.x,  0.0)).rgb * 0.22;
  bloom += texture(uDynMeta, vUV + vec2( 0.0,  texel.y)).rgb * 0.22;
  bloom += texture(uDynMeta, vUV + vec2( 0.0, -texel.y)).rgb * 0.22;
  bloom += texture(uDynMeta, vUV + vec2( texel.x * 2.0,  texel.y * 2.0)).rgb * 0.12;
  bloom += texture(uDynMeta, vUV + vec2(-texel.x * 2.0,  texel.y * 2.0)).rgb * 0.12;
  bloom += texture(uDynMeta, vUV + vec2( texel.x * 2.0, -texel.y * 2.0)).rgb * 0.12;
  bloom += texture(uDynMeta, vUV + vec2(-texel.x * 2.0, -texel.y * 2.0)).rgb * 0.12;
  color += dynEm * 0.72 + bloom * 0.42;

  // Foreground occlusion layer (dark pipes & cables cleanly in front of player)
  vec4 fg = texture(uFgLayer, topDownUV);
  color = mix(color, fg.rgb, fg.a);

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
