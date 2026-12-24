import { Mesh, Program, Triangle, type OGLRenderingContext } from 'ogl';

const SHAFT_VERT = `#version 300 es
in vec2 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

// Vertical Hangar Shaft — single directional key light normalize(-0.55, 0.70, 0.45)
// Dark: Volcanic Obsidian (#05070B) with crisp cobalt rim rails and zero muddy haze over text.
// Light: Ceramic Hangar (#EEF0EC) with architectural cel shadows (#A9B4C8) and hairline seams.
const SHAFT_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 u_resolution;
uniform float u_time;
uniform float u_scrollProgress;
uniform float u_darkMix;       // 1.0 = dark obsidian, 0.0 = light ceramic
uniform float u_pulseProgress; // 0..1 during 580ms obsidian pulse sweep
uniform vec2 u_pulsePos;       // normalized GL UV
uniform float u_kicker;        // 0..1 ignite orange underglow
uniform float u_charge;        // 0..1 hold-to-charge tension
uniform vec2 u_pointer;        // -1..1 gentle parallax on fine pointers
uniform float u_isMobile;      // 1.0 when < 640px

float deckIntensity(float s) {
  // Deck 0 Hero (0.9) -> Demo (0.6) -> Modules (0.7) -> Privacy (0.8) -> How (0.6) -> Records (0.25) -> Final (1.0)
  float d0 = 0.90;
  float d1 = 0.60;
  float d2 = 0.70;
  float d3 = 0.80;
  float d4 = 0.60;
  float d5 = 0.25;
  float d6 = 1.00;
  if (s < 0.16) return mix(d0, d1, smoothstep(0.04, 0.16, s));
  if (s < 0.34) return mix(d1, d2, smoothstep(0.18, 0.34, s));
  if (s < 0.50) return mix(d2, d3, smoothstep(0.36, 0.50, s));
  if (s < 0.64) return mix(d3, d4, smoothstep(0.52, 0.64, s));
  if (s < 0.84) return mix(d4, d5, smoothstep(0.66, 0.78, s));
  return mix(d5, d6, smoothstep(0.84, 0.96, s));
}

float aaLine(float d, float widthPx) {
  float fw = max(fwidth(d), 1.0 / max(u_resolution.y, 1.0));
  return 1.0 - smoothstep(fw * widthPx * 0.45, fw * widthPx * 1.4, abs(d));
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 uv = clamp(vUv, 0.0, 1.0);
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);

  float intensity = deckIntensity(u_scrollProgress);
  float shaftY = uv.y + u_scrollProgress * 4.2;

  // Parallax anchored softly to core focal region
  vec2 coreAnchor = mix(vec2(0.72, 0.52), vec2(0.68, 0.72), u_isMobile);
  vec2 ptrShift = u_pointer * mix(0.018, 0.0, u_isMobile);
  vec2 q = uv - coreAnchor - ptrShift;
  vec2 qa = vec2(q.x * aspect, q.y);

  // Base void / ceramic wall gradient (calm upper-left light falloff)
  vec3 darkBase = vec3(0.0196, 0.0275, 0.0431);     // #05070B
  vec3 darkPlate1 = vec3(0.0431, 0.0588, 0.0863);   // #0B0F16
  vec3 darkPlate2 = vec3(0.0706, 0.0941, 0.1412);   // #121824
  vec3 darkSeam = vec3(0.1647, 0.2039, 0.2745);     // #2A3446
  vec3 darkCobalt = vec3(0.3020, 0.5098, 1.0000);   // #4D82FF
  vec3 darkIce = vec3(0.4980, 0.9098, 1.0000);      // #7FE8FF
  vec3 darkIgnite = vec3(1.0000, 0.4157, 0.1020);   // #FF6A1A

  vec3 lightBase = vec3(0.9333, 0.9412, 0.9255);    // #EEF0EC
  vec3 lightPlate1 = vec3(0.9725, 0.9765, 0.9647);  // #F8F9F6
  vec3 lightPlate2 = vec3(0.8863, 0.8980, 0.8784);  // #E2E5E0
  vec3 lightShadow = vec3(0.6627, 0.7059, 0.7843);  // #A9B4C8
  vec3 lightSeam = vec3(0.6078, 0.6392, 0.6118);    // #9BA39C
  vec3 lightCobalt = vec3(0.1137, 0.3098, 0.8784);  // #1D4FE0
  vec3 lightIce = vec3(0.0431, 0.4314, 0.5412);     // #0B6E8A
  vec3 lightIgnite = vec3(0.7843, 0.2627, 0.0235);  // #C84306

  // 1. Recessed hangar bay depth framing (deeper right shaft well behind vxCore)
  float wellMask = smoothstep(-0.32, 0.55, qa.x + 0.18 * qa.y);
  float verticalFalloff = smoothstep(-0.75, 0.65, uv.y);

  // Perspective shaft ribs moving smoothly with scroll descent
  float bayPhase = fract(shaftY * 2.5);
  float bayStep = smoothstep(0.0, 0.05, bayPhase) * (1.0 - smoothstep(0.92, 1.0, bayPhase));
  float bayLine = aaLine(bayPhase - 0.03, 1.1) + aaLine(bayPhase - 0.96, 0.8) * 0.6;

  // -12 deg slash girders aligned with Hero horizon syntax
  float slashAngle = -0.2126; // tan(-12 deg)
  float diagCoord = (uv.y - 0.5) - slashAngle * (uv.x - 0.5) * aspect;
  float girderCoord = diagCoord + u_scrollProgress * 1.4;
  float girderBand = smoothstep(0.24, 0.245, abs(girderCoord)) * (1.0 - smoothstep(0.42, 0.425, abs(girderCoord)));
  float girderEdge = aaLine(abs(girderCoord) - 0.242, 1.2) + aaLine(abs(girderCoord) - 0.422, 0.9) * 0.7;

  // Vertical hangar elevator guide rails on far right shaft wall (never collides with "87%" readout)
  float railX1 = coreAnchor.x - mix(0.22, 0.36, u_isMobile);
  float railX2 = mix(0.968, 0.962, u_isMobile);
  float railLine = aaLine(uv.x - railX1, 1.1) * 0.55 + aaLine(uv.x - railX2, 1.1) * 0.75;

  // Razor-crisp metric graduations along the primary right rail (engineering ruler ticks)
  float tickCell = fract(shaftY * 24.0);
  float tickMajor = step(0.84, fract(shaftY * 6.0));
  float tickBand = aaLine(tickCell - 0.12, 1.05);
  float tickHalfW = mix(0.0085, 0.0155, tickMajor);
  float railTick = tickBand * (1.0 - smoothstep(tickHalfW - 0.0012, tickHalfW + 0.0008, abs(uv.x - railX2)));

  // Horizontal precision deck seam lines
  float colGrid = aaLine(fract(uv.x * 6.0) - 0.5, 0.6) * 0.16;
  float panelBand = bayStep * wellMask;

  // Subtle architectural radial bay ring behind the core (echoing launch turret)
  float coreDist = length(qa);
  float turretRing1 = aaLine(coreDist - mix(0.36, 0.29, u_isMobile), 1.0) * 0.48;
  float turretRing2 = aaLine(coreDist - mix(0.54, 0.44, u_isMobile), 0.8) * 0.28;

  // 2. Single directional key light from upper-left: normalize(-0.55, 0.70, 0.45)
  vec2 lightDir = normalize(vec2(0.62, -0.78)); // ray direction down-right
  vec2 fromOrigin = uv - vec2(-0.08, 1.18);
  float beamAlong = dot(fromOrigin, lightDir);
  float beamAcross = fromOrigin.x * lightDir.y - fromOrigin.y * lightDir.x;

  // Crisp volumetric slats (architectural bay apertures, NOT soft blurry fog)
  float slatWave = smoothstep(0.12, 0.38, sin(beamAcross * 22.0 + 1.4)) * 0.5 + 0.5;
  float mainBeam = exp(-beamAcross * beamAcross * 5.2) * smoothstep(-0.1, 0.9, beamAlong) * (1.0 - smoothstep(0.85, 1.85, beamAlong));
  float keyShaft = mainBeam * mix(0.55, 1.0, slatWave) * intensity;

  // Second crisp narrow shaft kissing the upper-left bevel of vxCore
  float rimShaft = exp(-pow(beamAcross + 0.28, 2.0) * 28.0) * smoothstep(0.2, 1.0, beamAlong) * (1.0 - smoothstep(1.0, 1.65, beamAlong)) * intensity;

  // Quiet calm reading zone on the left (desktop) so hero copy sits on clean obsidian/ceramic
  float leftCalm = mix(smoothstep(0.05, 0.58, uv.x), 1.0, u_isMobile * 0.65);

  // Obsidian Dark Composition
  vec3 colDark = mix(darkBase, darkPlate1, panelBand * 0.42 * intensity);
  colDark = mix(colDark, darkPlate2, girderBand * 0.20 * wellMask * intensity);
  // Crisp structural seams
  colDark += darkSeam * (bayLine * 0.28 + colGrid * 0.45 + girderEdge * 0.34) * leftCalm * intensity;
  // Turret mounting geometry around core
  colDark += darkCobalt * (turretRing1 * 0.22 + turretRing2 * 0.14) * intensity;
  // Guide rails & subtle ice ticks (emissive-adjacent, capped so HDR bloom only kisses bright core)
  colDark += darkCobalt * railLine * 0.20 * intensity;
  colDark += darkIce * railTick * 0.38 * intensity;
  // Volumetric directional light shaft (cool 6500K tinted slightly toward cobalt steel)
  vec3 keyTintDark = vec3(0.66, 0.78, 0.96);
  colDark += keyTintDark * keyShaft * 0.085 * leftCalm;
  colDark += darkCobalt * rimShaft * 0.13 * leftCalm;
  // Tight core depth cavity rim (no wide wash)
  float coreCavity = exp(-coreDist * coreDist * 9.5) * intensity;
  colDark += darkCobalt * coreCavity * (0.095 + 0.08 * u_charge);
  // Tight kicker orange underglow (ignite only, <= 1.2s, strictly <= 1.5% orange area)
  float lowerGlow = exp(-pow(uv.y - 0.14, 2.0) * 48.0) * exp(-pow(qa.x, 2.0) * 24.0);
  colDark += darkIgnite * lowerGlow * (u_kicker * 0.07 + u_charge * 0.04);

  // Ceramic Light Composition (high-craft industrial ceramic, NOT inverted dark)
  vec3 colLight = mix(lightBase, lightPlate1, (1.0 - panelBand * 0.45) * 0.65 + verticalFalloff * 0.18);
  colLight = mix(colLight, lightPlate2, girderBand * 0.55 * wellMask * intensity);
  // Crisp cel-shaded cast shadow from upper-left gantry onto right lower shaft wall
  float celShadowMask = smoothstep(0.18, 0.22, (qa.x * 0.7 - qa.y * 0.5 + 0.06)) * (0.45 + 0.55 * bayStep);
  colLight = mix(colLight, lightShadow, celShadowMask * 0.20 * wellMask * intensity);
  // Crisp architectural key sunlight beams on ceramic plates
  colLight += vec3(0.035, 0.04, 0.045) * keyShaft * leftCalm;
  // Precision graphite/ceramic seam lines
  colLight = mix(colLight, lightSeam, clamp((bayLine * 0.34 + colGrid * 0.55 + girderEdge * 0.42) * intensity, 0.0, 0.58));
  colLight = mix(colLight, lightCobalt, clamp((turretRing1 * 0.28 + turretRing2 * 0.16 + railLine * 0.22) * intensity, 0.0, 0.48));
  colLight = mix(colLight, lightIce, clamp(railTick * 0.55 * intensity, 0.0, 0.65));
  // Subtle ceramic ambient bounce around core
  colLight -= vec3(0.03, 0.025, 0.015) * coreCavity * 0.32;
  // Ignite orange kicker accent on ceramic deck edge
  colLight = mix(colLight, lightIgnite, clamp(lowerGlow * (u_kicker * 0.36 + u_charge * 0.08), 0.0, 0.42));

  // Diagonal pulse sweep (vossan:obsidian-pulse, 580ms)
  if (u_pulseProgress > 0.001 && u_pulseProgress < 0.999) {
    float pFade = sin(u_pulseProgress * 3.14159265);
    float sweepCoord = dot(uv - u_pulsePos, normalize(vec2(0.86, 0.51)));
    float sweepFront = mix(-0.35, 1.35, u_pulseProgress);
    float sweepBand = exp(-pow(sweepCoord - sweepFront, 2.0) * 180.0) * pFade;
    colDark += mix(darkCobalt, darkIce, 0.55) * sweepBand * 0.42;
    colLight = mix(colLight, lightCobalt, clamp(sweepBand * 0.28, 0.0, 0.32));
  }

  // Subtle architectural breathing line on core turret ring
  float breathe = 0.85 + 0.15 * sin(u_time * (6.2831853 / 3.2));
  colDark += darkIce * turretRing1 * 0.08 * breathe * intensity;

  // Deterministic micro dithering prevents 8-bit banding on deep obsidian slopes
  float dither = (hash21(gl_FragCoord.xy) - 0.5) * 0.003;
  vec3 color = mix(colLight, colDark, u_darkMix) + dither;
  color = max(color, vec3(0.0));

  fragColor = vec4(color, 1.0);
}
`;

export interface ShaftBackdropUniforms {
  u_resolution: { value: [number, number] };
  u_time: { value: number };
  u_scrollProgress: { value: number };
  u_darkMix: { value: number };
  u_pulseProgress: { value: number };
  u_pulsePos: { value: [number, number] };
  u_kicker: { value: number };
  u_charge: { value: number };
  u_pointer: { value: [number, number] };
  u_isMobile: { value: number };
}

export interface ShaftBackdropScene {
  mesh: Mesh;
  uniforms: ShaftBackdropUniforms;
  update: (params: {
    width: number;
    height: number;
    time: number;
    scrollProgress: number;
    darkMix: number;
    pulseProgress: number;
    pulsePos: [number, number];
    kicker: number;
    charge: number;
    pointer: [number, number];
    isMobile: boolean;
  }) => void;
  dispose: () => void;
}

export function createShaftBackdrop(gl: OGLRenderingContext): ShaftBackdropScene {
  const geometry = new Triangle(gl);
  const uniforms: ShaftBackdropUniforms = {
    u_resolution: { value: [1, 1] },
    u_time: { value: 0 },
    u_scrollProgress: { value: 0 },
    u_darkMix: { value: 1 },
    u_pulseProgress: { value: 0 },
    u_pulsePos: { value: [0.72, 0.52] },
    u_kicker: { value: 0 },
    u_charge: { value: 0 },
    u_pointer: { value: [0, 0] },
    u_isMobile: { value: 0 },
  };

  const program = new Program(gl, {
    vertex: SHAFT_VERT,
    fragment: SHAFT_FRAG,
    uniforms,
    depthTest: false,
    depthWrite: false,
    transparent: false,
  });

  const mesh = new Mesh(gl, { geometry, program });

  return {
    mesh,
    uniforms,
    update(params) {
      uniforms.u_resolution.value[0] = Math.max(1, params.width);
      uniforms.u_resolution.value[1] = Math.max(1, params.height);
      uniforms.u_time.value = params.time;
      uniforms.u_scrollProgress.value = params.scrollProgress;
      uniforms.u_darkMix.value = params.darkMix;
      uniforms.u_pulseProgress.value = params.pulseProgress;
      uniforms.u_pulsePos.value[0] = params.pulsePos[0];
      uniforms.u_pulsePos.value[1] = params.pulsePos[1];
      uniforms.u_kicker.value = params.kicker;
      uniforms.u_charge.value = params.charge;
      uniforms.u_pointer.value[0] = params.pointer[0];
      uniforms.u_pointer.value[1] = params.pointer[1];
      uniforms.u_isMobile.value = params.isMobile ? 1 : 0;
    },
    dispose() {
      if ('remove' in geometry && typeof (geometry as { remove?: unknown }).remove === 'function') {
        (geometry as { remove: () => void }).remove();
      }
      if ('remove' in program && typeof (program as { remove?: unknown }).remove === 'function') {
        (program as { remove: () => void }).remove();
      }
    },
  };
}
