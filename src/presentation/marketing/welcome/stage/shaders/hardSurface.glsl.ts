/**
 * Flagship Hard-Surface Anime + Cut Obsidian GLSL ES 3.00 shader pair.
 *
 * Material IDs (`aMaterialId` / `vMatId`):
 * - 0: Obsidian Crystal (cut dark glass, procedural studio softboxes, fake internal core refraction)
 * - 1: Armor Petals (dark gunmetal obsidian / light ceramic armor, 3 fwidth() seams, steel-blue bevels)
 * - 2: Gimbal Ring & Hydraulics & Backing (machined graphite metal, anisotropic sheen)
 * - 3: Inner Reactor Core (HDR ice-cyan breathing core, charge & ignite responsive)
 * - 4: Emissive Seams / Vents / Conduits (HDR cobalt-ice -> fiery ignite orange, sole secondary bloom)
 */

export const HARD_SURFACE_VERT = `#version 300 es
precision highp float;

in vec3 position;
in vec3 normal;
in vec2 uv;
in float aMaterialId;

uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 modelViewMatrix;
uniform mat3 normalMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;

out vec3 vWorldPos;
out vec3 vNormal;
out vec3 vLocalPos;
out vec2 vUv;
out float vMatId;

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPos.xyz;
  vLocalPos = position;
  vUv = uv;
  vMatId = aMaterialId;

  // Exact world-space normal via cofactor matrix (safe under non-uniform or mirrored scale)
  mat3 m3 = mat3(modelMatrix);
  mat3 adj = mat3(
    cross(m3[1], m3[2]),
    cross(m3[2], m3[0]),
    cross(m3[0], m3[1])
  );
  float det = dot(m3[0], adj[0]);
  vec3 worldN = abs(det) > 1e-6 ? (adj * normal) * sign(det) : (m3 * normal);
  float nLen = length(worldN);
  vNormal = nLen > 1e-5 ? worldN / nLen : normalize(normalMatrix * normal);

  // Keep cameraPosition/viewMatrix referenced cleanly alongside modelViewMatrix
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPos;
}
`;

export const HARD_SURFACE_FRAG = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vNormal;
in vec3 vLocalPos;
in vec2 vUv;
in float vMatId;

uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 modelViewMatrix;
uniform mat3 normalMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;

uniform float u_time;
uniform float u_darkMix;          // 1.0 dark Volcanic Obsidian, 0.0 light Ceramic Hangar
uniform float u_kickerIntensity;  // 0.0..1.0 ignite orange underglow (<= 1.2s)
uniform float u_seamBoost;        // 1.0 normal, 1.3 in focus channel
uniform float u_igniteMix;        // 0.0..1.0 shift emissive accents toward fiery orange during ignite
uniform float u_charge;           // 0.0..1.0 hold-to-charge tension
uniform vec4 u_viewportRect;      // [vx, vy, vw, vh] in physical pixels for 24px soft-edge feather
uniform float u_featherPx;        // default 24.0 * dpr

out vec4 fragColor;

const float PI = 3.14159265;

// Anti-aliased seam evaluation returning vec2(lineMask, grooveAOMask)
vec2 evalSeam(float coord, float widthPx) {
  float fw = fwidth(coord);
  if (fw < 1.0e-5) {
    return vec2(0.0);
  }
  float d = abs(coord);
  float line = 1.0 - smoothstep(fw * widthPx * 0.45, fw * widthPx * 1.45, d);
  float groove = 1.0 - smoothstep(fw * widthPx * 1.2, fw * widthPx * 4.8, d);
  return vec2(line, groove);
}

// Anti-aliased periodic seam using continuous derivative before fract()
vec2 evalPeriodicSeam(float coord, float count, float widthPx) {
  float scaled = coord * count;
  float fw = fwidth(scaled);
  if (fw < 1.0e-5) {
    return vec2(0.0);
  }
  float d = abs(fract(scaled) - 0.5);
  float line = 1.0 - smoothstep(fw * widthPx * 0.45, fw * widthPx * 1.45, d);
  float groove = 1.0 - smoothstep(fw * widthPx * 1.2, fw * widthPx * 4.8, d);
  return vec2(line, groove);
}

// 2-band anime hard-surface GGX isotropic specular term
float quantizedGGX(vec3 N, vec3 V, vec3 L, float roughness, float f0) {
  vec3 H = normalize(V + L);
  float NdotH = max(dot(N, H), 0.0);
  float NdotV = max(dot(N, V), 0.001);
  float NdotL = max(dot(N, L), 0.0);
  float VdotH = max(dot(H, V), 0.0);

  float r = max(roughness, 0.045);
  float a = r * r;
  float a2 = a * a;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  float D = a2 / max(PI * denom * denom, 1.0e-4);

  float k = (r + 1.0);
  k = (k * k) * 0.125;
  float Gv = NdotV / (NdotV * (1.0 - k) + k);
  float Gl = NdotL / (NdotL * (1.0 - k) + k);
  float F = f0 + (1.0 - f0) * pow(max(1.0 - VdotH, 1.0e-5), 5.0);

  float spec = (D * Gv * Gl * F) / max(4.0 * NdotV * NdotL + 0.08, 0.08);
  // 2-band anime cel quantization: crisp shoulder + razor glint
  float band1 = smoothstep(0.09, 0.15, spec) * 0.34;
  float band2 = smoothstep(0.46, 0.56, spec) * 0.66;
  return (band1 + band2) * smoothstep(0.0, 0.08, NdotL);
}

// 2-band quantized anisotropic metallic streak (brushed / machined)
float quantizedAniso(vec3 N, vec3 V, vec3 L, vec3 T, vec3 B, float ax, float ay) {
  vec3 H = normalize(V + L);
  float NdotH = max(dot(N, H), 0.0);
  float NdotL = max(dot(N, L), 0.0);
  float TdotH = dot(T, H);
  float BdotH = dot(B, H);

  float invAx2 = 1.0 / max(ax * ax, 1.0e-4);
  float invAy2 = 1.0 / max(ay * ay, 1.0e-4);
  float d = (TdotH * TdotH) * invAx2 + (BdotH * BdotH) * invAy2 + (NdotH * NdotH);
  float D = 1.0 / max(PI * ax * ay * d * d, 1.0e-4);
  float streak = D * NdotL * 0.18;

  float band1 = smoothstep(0.14, 0.22, streak) * 0.38;
  float band2 = smoothstep(0.52, 0.64, streak) * 0.62;
  return (band1 + band2) * smoothstep(0.0, 0.10, NdotL);
}

// Orthonormal tangent basis aligned cleanly to radial/machined axis
void buildTangentBasis(vec3 N, vec3 refAxis, out vec3 T, out vec3 B) {
  vec3 up = abs(dot(N, refAxis)) < 0.96 ? refAxis : vec3(1.0, 0.0, 0.0);
  T = normalize(cross(up, N));
  B = normalize(cross(N, T));
}

// Procedural rectangular studio softbox reflection in reflection direction R
float studioSoftbox(vec3 R, vec3 boxDir, vec3 boxRight, vec3 boxUp, float halfW, float halfH, float softness) {
  float facing = dot(R, boxDir);
  if (facing <= 0.05) {
    return 0.0;
  }
  vec2 proj = vec2(dot(R, boxRight), dot(R, boxUp)) / max(facing, 0.1);
  float maskX = 1.0 - smoothstep(halfW - softness, halfW + softness, abs(proj.x));
  float maskY = 1.0 - smoothstep(halfH - softness, halfH + softness, abs(proj.y));
  return maskX * maskY * smoothstep(0.05, 0.25, facing);
}

void main() {
  // Single light rig (§1.3.2)
  vec3 KEY_DIR = normalize(vec3(-0.55, 0.70, 0.45));
  vec3 KEY_COL = vec3(1.00, 0.99, 0.97); // 6500K cool white
  vec3 RIM_DIR = normalize(vec3(0.65, 0.25, -0.72));
  vec3 KICKER_DIR = normalize(vec3(0.00, -0.85, 0.52));

  // Normalize world normal safely + crisp gl_FrontFacing flip for inner crystal/collar facets
  float nLen = length(vNormal);
  vec3 N = nLen > 1.0e-5 ? (vNormal / nLen) : vec3(0.0, 1.0, 0.0);
  if (!gl_FrontFacing) {
    N = -N;
  }

  vec3 viewVec = cameraPosition - vWorldPos;
  float vLen = length(viewVec);
  vec3 V = vLen > 1.0e-5 ? (viewVec / vLen) : vec3(0.0, 0.0, 1.0);

  float NdotL = dot(N, KEY_DIR);
  float NdotV = max(dot(N, V), 0.0);
  float celDiff = smoothstep(0.18, 0.22, NdotL);

  // Palette constants
  vec3 shadowTintDark = vec3(0.0078, 0.0118, 0.0235);  // #020306
  vec3 shadowTintLight = vec3(0.6627, 0.7059, 0.7843); // #A9B4C8
  vec3 shadowTint = mix(shadowTintLight, shadowTintDark, u_darkMix);

  vec3 rimCol = mix(vec3(0.1137, 0.3098, 0.8784), vec3(0.3020, 0.5098, 1.0000), u_darkMix);     // #1D4FE0 / #4D82FF
  vec3 kickerCol = mix(vec3(0.7843, 0.2627, 0.0235), vec3(1.0000, 0.4157, 0.1020), u_darkMix);  // #C84306 / #FF6A1A
  vec3 iceCyan = vec3(0.4980, 0.9098, 1.0000);                                                   // #7FE8FF
  vec3 steelBlueHi = mix(vec3(0.95, 0.97, 1.00), vec3(0.4824, 0.6392, 0.9098), u_darkMix);       // #7BA3E8 dark

  // Silhouette-carving Fresnel rim (masked toward rim + grazing silhouette only)
  float fresnel = pow(max(1.0 - NdotV, 1.0e-5), 3.2);
  float rimWrap = smoothstep(-0.35, 0.65, dot(N, RIM_DIR));
  float silhouetteMask = fresnel * (0.28 + 0.72 * rimWrap);

  // Kicker underglow directional mask
  float kickerDiff = smoothstep(-0.05, 0.55, dot(N, KICKER_DIR));
  float kickerWeight = u_kickerIntensity * (0.25 + 0.75 * kickerDiff);

  int matId = int(floor(vMatId + 0.5));
  vec3 color = vec3(0.0);

  if (matId == 0) {
    // =========================================================================
    // 0: Obsidian Crystal — #07090D, roughness 0.08, studio softbox + refraction
    // =========================================================================
    // Crisp razor obsidian glass base + controlled internal core refraction (no chalky blow-out!)
    vec3 crystalBase = mix(vec3(0.036, 0.052, 0.082), vec3(0.014, 0.020, 0.034), u_darkMix);
    vec3 R = reflect(-V, N);

    // Crisp procedural studio softboxes (stronger in light mode so obsidian reads as polished glass)
    vec3 box1Dir = normalize(vec3(-0.52, 0.72, 0.46));
    vec3 box1Right = normalize(cross(vec3(0.0, 1.0, 0.0), box1Dir));
    vec3 box1Up = normalize(cross(box1Dir, box1Right));
    float softboxUpperLeft = studioSoftbox(R, box1Dir, box1Right, box1Up, 0.38, 0.16, 0.022);

    vec3 box2Dir = normalize(vec3(0.76, 0.18, -0.62));
    vec3 box2Right = normalize(cross(vec3(0.0, 1.0, 0.0), box2Dir));
    vec3 box2Up = normalize(cross(box2Dir, box2Right));
    float softboxRightCobalt = studioSoftbox(R, box2Dir, box2Right, box2Up, 0.12, 0.66, 0.018);

    // Sharp key GGX highlight on facet bevels
    float facetSpec = quantizedGGX(N, V, KEY_DIR, 0.08, 0.06);

    // Single-pass normal-offset fake internal refraction into ice-cyan core energy
    vec3 refractRay = refract(-V, N, 1.0 / 1.54);
    if (dot(refractRay, refractRay) < 1.0e-4) {
      refractRay = R;
    } else {
      refractRay = normalize(refractRay);
    }
    vec3 innerSample = vLocalPos + refractRay * (0.24 + 0.16 * (1.0 - NdotV));
    float coreDist = length(innerSample * vec3(1.22, 0.85, 1.22));
    float internalGlow = exp(-coreDist * coreDist * 5.2);

    // Internal faceted cleavage planes + micro fracture glint
    float facetPlane1 = abs(dot(normalize(innerSample + vec3(1.0e-4)), normalize(vec3(0.65, 0.52, 0.55))));
    float facetPlane2 = abs(dot(normalize(innerSample + vec3(1.0e-4)), normalize(vec3(-0.55, 0.48, 0.68))));
    float cleavage = smoothstep(0.66, 0.94, max(facetPlane1, facetPlane2));

    float breathe = 0.88 + 0.12 * sin(u_time * (2.0 * PI / 3.2));
    // Clamp overload transmission so cut obsidian stays glossy dark glass with crisp vein glow
    float transmission = pow(max(NdotV, 1.0e-5), 1.45) * (0.36 + 0.58 * internalGlow)
                       * (1.0 + u_charge * 0.25 + u_igniteMix * 0.22) * breathe;

    vec3 coreEnergyCol = mix(iceCyan, vec3(1.00, 0.42, 0.10), u_igniteMix * 0.52 * cleavage);
    vec3 deepCyan = mix(vec3(0.10, 0.42, 0.86), coreEnergyCol, 0.48 + 0.52 * cleavage);

    // Fresnel glass reflection vs internal transmission
    float glassF = 0.055 + 0.945 * pow(max(1.0 - NdotV, 1.0e-5), 3.6);
    vec3 reflected = KEY_COL * softboxUpperLeft * mix(1.45, 0.92, u_darkMix)
                   + rimCol * softboxRightCobalt * mix(1.25, 1.05, u_darkMix)
                   + mix(KEY_COL, steelBlueHi, 0.45) * facetSpec * mix(1.35, 0.95, u_darkMix)
                   + kickerCol * kickerWeight * fresnel * 0.45;

    vec3 transmitted = crystalBase * (0.62 + 0.38 * celDiff)
                     + deepCyan * min(transmission * 0.92, 1.05) * mix(0.88, 1.05, u_darkMix);

    color = mix(transmitted, reflected + crystalBase * 1.15, clamp(glassF * 0.82, 0.18, 0.92));
    // Crisp razor rim carving obsidian facets (controlled orange edge accent on ignite)
    color += rimCol * silhouetteMask * mix(0.85, 1.10, u_darkMix);
    color += kickerCol * kickerWeight * fresnel * 0.48;

  } else if (matId == 1) {
    // =========================================================================
    // 1: Armor Petals — Gunmetal Obsidian (dark) / Industrial Ceramic (light)
    // =========================================================================
    vec3 darkLit = vec3(0.0784, 0.1020, 0.1490);     // #141A26
    vec3 darkShadow = vec3(0.0235, 0.0353, 0.0588);  // #06090F
    vec3 lightLit = vec3(0.9412, 0.9490, 0.9333);    // #F0F2EE (ceramic albedo ~0.82)
    vec3 lightShadow = shadowTintLight;              // #A9B4C8

    vec3 litCol = mix(lightLit, darkLit, u_darkMix);
    vec3 shdCol = mix(lightShadow, mix(darkShadow, shadowTintDark, 0.35), u_darkMix);

    // 3 crisp fwidth() anti-aliased panel seams on armor petals
    vec2 seam1 = evalSeam(vUv.y - 0.34, 1.25);
    vec2 seam2 = evalSeam(vUv.y - 0.72, 1.15);
    vec2 seam3 = evalSeam(abs(vUv.x - 0.50) - 0.24 + 0.08 * (vUv.y - 0.50), 1.15);

    float seamLineMask = clamp(max(seam1.x, max(seam2.x, seam3.x)), 0.0, 1.0);
    float seamGrooveMask = clamp(max(seam1.y, max(seam2.y, seam3.y)), 0.0, 1.0);

    // Subtle vertical/sky ambient wrap in shadows so ceramic planes shade sleekly (never blocky!)
    float hemi = 0.5 + 0.5 * N.y;
    float petalDiff = mix(smoothstep(0.06, 0.28, NdotL), celDiff, u_darkMix);
    vec3 lightSoftShd = mix(lightLit * 0.86, shdCol, 0.55);
    vec3 effectiveShd = mix(lightSoftShd, shdCol, u_darkMix);
    vec3 baseDiffuse = mix(effectiveShd * (0.90 + 0.10 * hemi), litCol * KEY_COL, petalDiff);

    // Recessed groove darkening + seam color
    vec3 darkSeamCol = vec3(0.015, 0.022, 0.036);
    vec3 lightSeamCol = vec3(0.4157, 0.4510, 0.4863); // #6A737C matte graphite seam
    vec3 seamCol = mix(lightSeamCol, darkSeamCol, u_darkMix);

    baseDiffuse *= mix(1.0, mix(0.84, 0.58, u_darkMix), seamGrooveMask * 0.65);
    baseDiffuse = mix(baseDiffuse, seamCol, seamLineMask * mix(0.78, 0.88, u_darkMix));

    // Steel-blue bevel highlights (2-band GGX + subtle directional brushed sheen)
    vec3 T, B;
    buildTangentBasis(N, vec3(0.0, 1.0, 0.0), T, B);
    float ggxSpec = quantizedGGX(N, V, KEY_DIR, mix(0.32, 0.24, u_darkMix), mix(0.04, 0.12, u_darkMix));
    float anisoSpec = quantizedAniso(N, V, KEY_DIR, T, B, 0.18, 0.44);

    // Micro catch-light lip adjacent to panel seams on lit side
    float seamLip = clamp(seamGrooveMask - seamLineMask, 0.0, 1.0) * celDiff;

    vec3 specCol = mix(vec3(1.00, 0.99, 0.97), steelBlueHi, 0.72 * u_darkMix);
    color = baseDiffuse;
    color += specCol * (ggxSpec * mix(0.32, 0.78, u_darkMix) + anisoSpec * mix(0.10, 0.26, u_darkMix));
    color += steelBlueHi * seamLip * mix(0.04, 0.18, u_darkMix);

    // Razor-sharp Fresnel silhouette rim so all 6 petals pop against #05070B void
    color += rimCol * silhouetteMask * mix(0.38, 1.05, u_darkMix);
    // Controlled Fresnel-biased kicker orange edge accent (stays crisp & <= 1.5% screen area)
    color += kickerCol * kickerWeight * fresnel * mix(0.18, 0.34, u_darkMix);

  } else if (matId == 2) {
    // =========================================================================
    // 2: Gimbal Ring & Hydraulics & Backing — Machined dark graphite metal
    // =========================================================================
    vec3 darkMetal = vec3(0.1490, 0.1882, 0.2588);  // #263042
    vec3 lightMetal = vec3(0.3529, 0.3922, 0.4392); // #5A6470
    vec3 metalBase = mix(lightMetal, darkMetal, u_darkMix);

    vec3 litMetal = metalBase * KEY_COL * 1.12;
    vec3 shdMetal = mix(metalBase * 0.62, shadowTint, mix(0.45, 0.68, u_darkMix));
    vec3 baseDiffuse = mix(shdMetal, litMetal, celDiff);

    // Machined circumferential/axial seam grooves
    vec2 gSeam1 = evalPeriodicSeam(vUv.x, 4.0, 0.95);
    vec2 gSeam2 = evalSeam(vUv.y - 0.50, 1.10);
    float gLine = clamp(max(gSeam1.x * 0.55, gSeam2.x), 0.0, 1.0);
    float gGroove = clamp(max(gSeam1.y * 0.55, gSeam2.y), 0.0, 1.0);

    baseDiffuse *= mix(1.0, 0.68, gGroove * 0.6);
    baseDiffuse = mix(baseDiffuse, shadowTint * 0.7, gLine * 0.75);

    // Strong anisotropic metallic sheen + crisp bevel highlights (roughness 0.55)
    vec3 T, B;
    vec3 radialAxis = normalize(vec3(vLocalPos.x, 0.0, vLocalPos.z) + vec3(0.0, 1.0e-3, 1.0e-3));
    buildTangentBasis(N, radialAxis, T, B);

    float metalGGX = quantizedGGX(N, V, KEY_DIR, 0.55, 0.28);
    float metalAniso = quantizedAniso(N, V, KEY_DIR, T, B, 0.14, 0.58);
    vec3 metalHi = mix(vec3(0.86, 0.90, 0.96), steelBlueHi, 0.62 * u_darkMix);

    color = baseDiffuse;
    color += metalHi * (metalGGX * 0.48 + metalAniso * mix(0.42, 0.68, u_darkMix));
    color += rimCol * silhouetteMask * mix(0.28, 0.68, u_darkMix);
    color += kickerCol * kickerWeight * fresnel * mix(0.16, 0.28, u_darkMix);

  } else if (matId == 3) {
    // =========================================================================
    // 3: Inner Reactor Core — HDR ice-cyan (#7FE8FF), 3.2s breathing core
    // =========================================================================
    float breathe = 0.925 + 0.075 * sin(u_time * (2.0 * PI / 3.2)); // 0.85..1.0
    float baseIntensity = mix(1.4, 2.4, u_darkMix);
    float energyBoost = 1.0 + u_charge * 0.8 + u_igniteMix * 1.4;

    // Hot white-cyan center grading toward saturated ice-cyan / fiery ignite at peak
    float centerHot = pow(max(NdotV, 1.0e-5), 1.45);
    vec3 coolCore = mix(vec3(0.28, 0.72, 1.00), iceCyan, 0.55 + 0.45 * centerHot);
    vec3 igniteCore = mix(vec3(1.00, 0.48, 0.14), vec3(1.00, 0.88, 0.72), centerHot);
    vec3 coreCol = mix(coolCore, igniteCore, clamp(u_igniteMix * 0.42, 0.0, 0.48));

    color = coreCol * baseIntensity * breathe * energyBoost;

  } else {
    // =========================================================================
    // 4: Emissive Seams / Vents / Conduits — Sole secondary Bloom source
    // =========================================================================
    vec3 darkAccent = mix(vec3(0.3020, 0.5098, 1.0000), iceCyan, 0.52);        // #4D82FF .. #7FE8FF
    vec3 lightAccent = mix(vec3(0.1137, 0.3098, 0.8784), vec3(0.0431, 0.4314, 0.5412), 0.45);
    vec3 baseEmissive = mix(lightAccent, darkAccent, u_darkMix);
    vec3 igniteEmissive = vec3(1.0000, 0.4157, 0.1020);                         // #FF6A1A

    vec3 emissiveCol = mix(baseEmissive, igniteEmissive, clamp(u_igniteMix * 0.68, 0.0, 0.72));
    float pulse = 0.94 + 0.06 * sin(u_time * (2.0 * PI / 3.2) + 0.6);
    float boost = u_seamBoost * (1.0 + u_charge * 0.35 + u_igniteMix * 0.42) * pulse;
    float hdrScale = mix(1.05, 1.48, u_darkMix);

    color = emissiveCol * hdrScale * boost;
  }

  // Soft-edge viewport alpha feather (un-premultiplied RGB preserved for HDR bloom)
  float alpha = 1.0;
  if (u_viewportRect.z > 0.0 && u_viewportRect.w > 0.0 && u_featherPx > 0.0) {
    float distLeft = gl_FragCoord.x - u_viewportRect.x;
    float distRight = (u_viewportRect.x + u_viewportRect.z) - gl_FragCoord.x;
    float distBottom = gl_FragCoord.y - u_viewportRect.y;
    float distTop = (u_viewportRect.y + u_viewportRect.w) - gl_FragCoord.y;
    float minEdgeDist = min(min(distLeft, distRight), min(distBottom, distTop));
    alpha = smoothstep(0.0, u_featherPx, minEdgeDist);
  }

  fragColor = vec4(color, alpha);
}
`;
