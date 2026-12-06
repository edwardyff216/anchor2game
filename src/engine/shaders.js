// Pure GLSL ES 3.00 shaders for 480x270 procedural pixel rendering,
// MRT diffuse+emissive/water metadata, 2D dynamic lighting with Bayer dithering,
// real-time water & puddle reflections, and pixel-crisp upscaling.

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

uniform float uTime;

layout(location = 0) out vec4 outDiffuse;
layout(location = 1) out vec4 outMeta;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec4 col = vColor;
  vec4 meta = vMeta;
  vec2 px = floor(vPos);
  float mode = vStyle.x;
  float seed = vStyle.y;

  if (mode > 0.5 && mode < 1.5) {
    // Mode 1: Clean hand-pixeled wet concrete / stone slab
    vec2 blockCoord = floor(px / vec2(12.0, 7.0));
    float blockTone = (hash21(blockCoord + seed * 5.0) - 0.5) * 0.055;
    float fineSpeck = (hash21(px + vec2(seed * 17.0, seed * 31.0)) - 0.5) * 0.025;
    float blockLineX = step(0.955, fract((px.x + seed * 7.0) / 28.0));
    float blockLineY = step(0.925, fract((px.y + seed * 3.0) / 14.0));
    float seam = max(blockLineX * 0.55, blockLineY * 0.75);

    col.rgb += vec3(blockTone * 0.85 + fineSpeck, blockTone * 0.95 + fineSpeck, blockTone * 1.1 + fineSpeck);
    col.rgb *= (1.0 - seam * 0.26);

    // Subtle wet top bevel and bottom edge shadow
    if (vUV.y < 0.08) {
      col.rgb += vec3(0.05, 0.08, 0.11);
    } else if (vUV.y > 0.92) {
      col.rgb *= 0.76;
    }
  } else if (mode >= 1.5 && mode < 2.5) {
    // Mode 2: Distant megastructure / misty shaft paneling (clean vertical seams)
    float panelTone = (hash21(floor(px / vec2(10.0, 18.0)) + seed * 3.0) - 0.5) * 0.035;
    float rib = step(0.90, fract(px.x / 12.0));
    float floorBand = step(0.93, fract(px.y / 22.0));
    col.rgb += vec3(panelTone);
    col.rgb *= (1.0 - rib * 0.14 - floorBand * 0.16);
  } else if (mode >= 4.5) {
    // Mode 5: Smooth misty vertical sky shaft gradient (zero banding seams)
    vec3 skyTop = vec3(0.075, 0.145, 0.215);
    vec3 skyBot = vec3(0.20, 0.36, 0.46);
    float dither = (hash21(px) - 0.5) * 0.015;
    col.rgb = mix(skyTop, skyBot, clamp(vUV.y + dither, 0.0, 1.0));
  } else if (mode >= 2.5 && mode < 3.5) {
    // Mode 3: Animated water surface ripples (shallow puddle or canal)
    float wave = sin(px.x * 0.28 + uTime * 2.6 + px.y * 0.45);
    float band = step(0.55, wave) * 0.06;
    col.rgb += vec3(band * 0.5, band * 0.9, band * 1.1);
  } else if (mode >= 3.5 && mode < 4.5) {
    // Mode 4: Slanted volumetric light beam with crisp Bayer-dithered falloff
    float fadeY = smoothstep(1.0, 0.04, vUV.y);
    float fadeX = smoothstep(0.0, 0.42, vUV.x) * smoothstep(1.0, 0.58, vUV.x);
    int bx = int(mod(px.x, 4.0));
    int by = int(mod(px.y, 4.0));
    float bayer = fract(float(bx * 5 + by * 11) / 16.0);
    float alpha = fadeY * fadeX * col.a;
    if (alpha < bayer * 0.11) discard;
    col.a = clamp(alpha, 0.0, 1.0);
    meta.rgb *= alpha;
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

uniform sampler2D uDiffuse;
uniform sampler2D uMeta;

uniform vec2 uResolution;
uniform float uTime;
uniform float uCanalSurfaceY;
uniform vec2 uCamera;

uniform int uLightCount;
uniform vec4 uLightPosRadius[16];     // xy in screen pixel coords, z = radius, w = heightStretch
uniform vec4 uLightColorIntensity[16]; // rgb color, w = intensity

out vec4 outColor;

// 4x4 Bayer ordered dithering matrix (normalized 0..1)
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

vec3 computeLighting(vec2 screenPx, vec3 albedo, float surfaceTag) {
  // Background parallax (surfaceTag ~ 0.15) stays atmospheric; midground stays moody dark indigo
  float isBg = smoothstep(0.05, 0.18, surfaceTag) * (1.0 - smoothstep(0.2, 0.35, surfaceTag));
  vec3 ambient = mix(vec3(0.14, 0.21, 0.30), vec3(0.40, 0.54, 0.68), isBg);

  vec3 lightAccum = ambient;
  float bayer = (bayer4(screenPx) - 0.5) * 0.10;

  for (int i = 0; i < 16; i++) {
    if (i >= uLightCount) break;
    vec4 pr = uLightPosRadius[i];
    vec4 ci = uLightColorIntensity[i];
    vec2 diff = screenPx - pr.xy;
    diff.y *= pr.w; // vertical compression for tube / corridor lights
    float dist = length(diff);
    float normDist = dist / max(pr.z, 1.0);
    if (normDist < 1.0) {
      float falloff = pow(1.0 - normDist, 1.75);
      float dithered = clamp(falloff + bayer * smoothstep(0.05, 0.65, falloff), 0.0, 1.4);
      float bgScale = mix(1.0, 0.35, isBg);
      lightAccum += ci.rgb * (ci.w * dithered * bgScale);
    }
  }

  return albedo * lightAccum;
}

void main() {
  vec4 diff = texture(uDiffuse, vUV);
  vec4 meta = texture(uMeta, vUV);

  vec2 screenPx = vec2(floor(vUV.x * uResolution.x), floor((1.0 - vUV.y) * uResolution.y));
  float surfaceTag = meta.a;

  // Base lit surface
  vec3 color = computeLighting(screenPx, diff.rgb, surfaceTag);

  // Real-time pixel-rippled reflections for deep canal water (tag ~ 1.0) and floor puddles (tag ~ 0.5)
  if (surfaceTag > 0.35) {
    float isCanal = smoothstep(0.65, 0.95, surfaceTag);
    float py = screenPx.y;

    // Quantized horizontal wave offset in logical pixels
    float wavePx = floor(
      sin(py * 0.65 + uTime * 3.8) * (1.2 + isCanal * 1.4) +
      sin(py * 1.45 - uTime * 2.4 + screenPx.x * 0.05) * 0.9
    );
    float waveUV = wavePx / uResolution.x;

    if (isCanal > 0.5) {
      // Deep canal water mirrors across uCanalSurfaceY
      float surfUV = 1.0 - (uCanalSurfaceY / uResolution.y);
      float dy = max(0.0, surfUV - vUV.y);
      float reflUVy = clamp(surfUV + dy * 1.15, 0.0, 0.99);
      vec2 reflUV = vec2(clamp(vUV.x + waveUV, 0.0, 0.999), reflUVy);

      vec3 rDiff = texture(uDiffuse, reflUV).rgb;
      vec3 rMeta = texture(uMeta, reflUV).rgb;
      vec2 rPx = vec2(floor(reflUV.x * uResolution.x), floor((1.0 - reflUV.y) * uResolution.y));
      vec3 rLit = computeLighting(rPx, rDiff, 0.0) + rMeta * 1.35;

      // Pixel scanline water shimmer
      float scan = 0.72 + 0.28 * mod(py, 2.0);
      float depthFade = clamp(1.0 - dy * 1.9, 0.36, 0.96);
      color = mix(color, rLit * vec3(0.68, 0.88, 0.98) * scan, 0.68 * depthFade);

      // Horizontal bright specular ripple bars on canal water
      float shimmer = step(0.66, sin(screenPx.x * 0.12 + py * 0.95 + uTime * 3.1));
      color += (rMeta + rLit * 0.18) * shimmer * 0.42;
    } else {
      // Shallow floor puddle: mirror scene above puddle to reflect cyan walls, lights, and player
      vec2 reflUV1 = vec2(clamp(vUV.x + waveUV * 0.6, 0.0, 0.999), clamp(vUV.y + 8.0 / uResolution.y, 0.0, 0.99));
      vec2 reflUV2 = vec2(clamp(vUV.x - waveUV * 0.5, 0.0, 0.999), clamp(vUV.y + 22.0 / uResolution.y, 0.0, 0.99));
      vec3 r1 = texture(uDiffuse, reflUV1).rgb * 0.62 + texture(uMeta, reflUV1).rgb * 1.7;
      vec3 r2 = texture(uDiffuse, reflUV2).rgb * 0.42 + texture(uMeta, reflUV2).rgb * 1.45;
      vec3 puddleRefl = max(r1, r2);
      float rippleMask = 0.76 + 0.24 * sin(screenPx.x * 0.38 + uTime * 3.2);
      color = mix(color, puddleRefl * vec3(0.78, 0.96, 1.06) * rippleMask, 0.76);
    }
  }

  // Tight multi-tap emissive bloom from meta.rgb
  vec2 texel = 1.0 / uResolution;
  vec3 bloom = vec3(0.0);
  bloom += texture(uMeta, vUV + vec2( texel.x,  0.0)).rgb * 0.22;
  bloom += texture(uMeta, vUV + vec2(-texel.x,  0.0)).rgb * 0.22;
  bloom += texture(uMeta, vUV + vec2( 0.0,  texel.y)).rgb * 0.22;
  bloom += texture(uMeta, vUV + vec2( 0.0, -texel.y)).rgb * 0.22;
  bloom += texture(uMeta, vUV + vec2( texel.x * 2.0,  texel.y * 2.0)).rgb * 0.12;
  bloom += texture(uMeta, vUV + vec2(-texel.x * 2.0,  texel.y * 2.0)).rgb * 0.12;
  bloom += texture(uMeta, vUV + vec2( texel.x * 2.0, -texel.y * 2.0)).rgb * 0.12;
  bloom += texture(uMeta, vUV + vec2(-texel.x * 2.0, -texel.y * 2.0)).rgb * 0.12;
  bloom += texture(uMeta, vUV + vec2( texel.x * 4.0,  0.0)).rgb * 0.07;
  bloom += texture(uMeta, vUV + vec2(-texel.x * 4.0,  0.0)).rgb * 0.07;
  bloom += texture(uMeta, vUV + vec2( 0.0,  texel.y * 4.0)).rgb * 0.07;
  bloom += texture(uMeta, vUV + vec2( 0.0, -texel.y * 4.0)).rgb * 0.07;

  color += meta.rgb * 1.15 + bloom * 0.55;

  // Atmospheric misty depth tint near the central shaft & subtle edge vignette
  float vig = 1.0 - smoothstep(0.45, 0.95, length(vUV - 0.5) * 1.15);
  color *= mix(0.76, 1.04, vig);

  // Filmic crisp tone mapping keeping neon saturation vivid
  color = color / (color + vec3(0.62)) * 1.48;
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
