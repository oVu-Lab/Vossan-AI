/**
 * GLSL ES 3.00 field shaders for the 6-anchor single-context Welcome v5.0 R3 stage (§5.4).
 * Zero CSS background baking; transparent clear, premultiplied linear output.
 */

export const FIELD_VERT = `#version 300 es
precision highp float;
in vec2 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

export const RELAY_FIELD_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 u_css;
uniform vec4 u_viewRect;
uniform vec4 u_habitsRect;
uniform vec4 u_clip;
uniform float u_feather;
uniform int u_view;
uniform int u_quality;
uniform float u_time;
uniform float u_darkMix;
uniform int u_highContrast;
uniform vec3 u_base;
uniform vec3 u_blue;
uniform vec3 u_hot;
uniform vec3 u_sun;
uniform vec3 u_mint;
uniform float u_heat;
uniform float u_charge;
uniform float u_xp;
uniform float u_focusCoherence;
uniform float u_phase;
uniform float u_motion;
uniform float u_win;
uniform vec2 u_pointerUv;
uniform vec2 u_activeNodeUv;
uniform vec2 u_launchCenter;
uniform ivec2 u_habitMask;
uniform int u_actionMask;
uniform vec4 u_layout;
uniform ivec2 u_links;
uniform vec2 u_sweep;
uniform int u_contrastCount;
uniform vec4 u_contrastRects[8];

vec2 cssPoint(vec2 uv) {
  return vec2(uv.x, 1.0 - uv.y) * u_css;
}

float habit(int k) {
  int w = k < 18 ? u_habitMask.x : u_habitMask.y;
  return float((w >> (k % 18)) & 1);
}

float openSpace(vec2 p) {
  float m = 1.0;
  for (int i = 0; i < 8; i++) {
    if (i >= u_contrastCount) break;
    vec4 r = u_contrastRects[i];
    vec2 d = max(r.xy - p, p - r.zw);
    m = min(m, smoothstep(0.0, 8.0, max(d.x, d.y)));
  }
  return m;
}

float band(float d, float halfWidth) {
  float aa = max(fwidth(d), 0.65);
  return 1.0 - smoothstep(halfWidth - aa, halfWidth + aa, abs(d));
}

float sat(float v) {
  return clamp(v, 0.0, 1.0);
}

vec3 capPeak(vec3 c, float lim) {
  float peak = max(max(c.r, c.g), max(c.b, 1.0e-6));
  return c * min(1.0, lim / peak);
}

int cellAt(int i) {
  return (u_actionMask >> (3 * clamp(i, 0, 4))) & 7;
}

float gateAt(vec2 p) {
  vec2 g = min(p - u_clip.xy, u_clip.zw - p);
  return smoothstep(0.0, max(u_feather, 0.001), min(g.x, g.y));
}

vec4 relay(vec2 p) {
  vec2 xy = p - u_viewRect.xy;
  float W = max(u_viewRect.z, 1.0);
  float H = max(u_viewRect.w, 1.0);
  float cut = u_layout.x;
  float gap = u_layout.y;
  float pitch = max((W - gap) / 5.0, 1.0);
  float seam = cut * pitch;
  float side = step(seam + 0.5 * gap, xy.x);
  float flatX = xy.x - side * gap;
  float j = clamp(flatX / pitch, 0.0, 4.99999);
  int i = int(floor(j));
  int k = cellAt(i);
  float s = sat(side < 0.5 ? j / max(cut, 0.001) : (j - cut) / max(5.0 - cut, 0.001));
  float signY = mix(1.0, -1.0, side);
  float breathe = 0.018 * sin(6.2831853 * u_time / 5.6) * u_motion;
  float crest = sin(3.14159265 * s);
  float tip = (s - 0.5) * 2.0;
  float bend = u_links.y == 3 ? 0.105 : (u_links.y == 6 ? -0.075 : (u_links.y == 5 ? 0.088 : 0.048));
  float small = 1.0 - step(768.0, u_css.x);
  float baseline = mix(0.565, 0.643, small);
  float amp = mix(1.0, 0.36, small);
  float center = H * (baseline + amp * (signY * (0.055 - bend * crest) - 0.078 * tip + breathe * crest));
  float faceH = H * (0.176 + 0.062 * crest + 0.035 * u_charge) * mix(1.0, 0.78, small);
  float dy = xy.y - center;
  float edgeX = abs(xy.x - seam - 0.5 * gap) - 0.5 * gap;
  float bevel = edgeX - 0.21255656 * dy * signY;
  float wing = smoothstep(0.0, 1.25, edgeX) * smoothstep(0.0, 1.25, bevel);
  float active = 1.0 - step(0.5, abs(side - u_layout.z));
  float body = band(dy, faceH);
  float under = band(dy - signY * faceH * 0.79, 0.46 * faceH);
  float hinge = band(dy + 0.61 * faceH, 0.65);
  float hand = exp(-20.0 * abs(j - u_sweep.x)) * u_sweep.y;
  float z = fract(1.75 * j - u_phase);
  float glint = smoothstep(0.65, 0.91, z) * (1.0 - smoothstep(0.91, 1.0, z));
  float confirmed = step(0.5, float(u_links.y));
  vec3 pigment = u_blue;
  if (k == 3) pigment = mix(pigment, u_hot, 0.20 + 0.52 * confirmed);
  if (k == 4) pigment = mix(pigment, u_mint, 0.62);
  if (k == 1) pigment = mix(pigment, u_sun, 0.18 + 0.16 * confirmed);
  float emptyCell = 1.0 - step(0.5, float(k));
  float booked = step(0.5, float(u_actionMask));
  float hole = emptyCell * booked * smoothstep(0.08, 0.14, fract(j)) * (1.0 - smoothstep(0.86, 0.92, fract(j))) * band(dy, 0.55 * faceH);
  float stripe = 0.62 + 0.30 * body + 0.06 * active + 0.02 * glint * u_heat;
  vec3 hue = mix(pigment * stripe, vec3(0.72), 0.46 * hinge);
  hue = mix(hue, u_sun, sat(0.48 * hand + 0.52 * u_win * emptyCell));
  float a = wing * max(body, 0.84 * under) * (1.0 - hole);
  return vec4(capPeak(hue, mix(0.85, 0.70, u_darkMix)) * a, a);
}

float habitEdge(vec2 p) {
  vec2 a = p - u_habitsRect.xy;
  float s = (u_habitsRect.z - 24.0) / 7.0;
  if (s <= 0.0 || any(lessThan(a, vec2(0.0))) || any(greaterThanEqual(a, u_habitsRect.zw))) return 0.0;
  ivec2 c = ivec2(floor(a / (s + 4.0)));
  if (c.x > 6 || c.y > 4) return 0.0;
  vec2 b = a - vec2(c) * (s + 4.0);
  if (any(greaterThanEqual(b, vec2(s)))) return 0.0;
  float d = min(min(b.x, b.y), min(s - b.x, s - b.y));
  return habit(7 * c.y + c.x) * (1.0 - smoothstep(1.0, 2.0, d));
}

void main() {
  vec2 p = cssPoint(vUv);
  float gate = gateAt(p) * openSpace(p);
  if (gate <= 0.001) {
    fragColor = vec4(0.0);
    return;
  }
  vec4 outCol = vec4(0.0);
  float lim = mix(0.85, 0.70, u_darkMix);
  if (u_view == 0) {
    outCol = relay(p);
  } else if (u_view == 1) {
    float rail = band(p.y - (u_viewRect.y + u_viewRect.w * 0.5), 1.0);
    float a = rail * 0.24 * (0.6 + 0.4 * u_xp);
    outCol = vec4(capPeak(u_blue, lim) * a, a);
  } else if (u_view == 2) {
    vec2 center = u_viewRect.xy + u_viewRect.zw * 0.5;
    float d = abs(p.y - center.y) - (u_viewRect.w * 0.34);
    float a = band(d, 1.0) * (0.14 + 0.22 * u_focusCoherence);
    outCol = vec4(capPeak(u_mint, lim) * a, a);
  } else if (u_view == 3) {
    float e = habitEdge(p);
    float a = e * (u_highContrast == 1 ? 0.65 : 0.42);
    outCol = vec4(capPeak(u_mint, lim) * a, a);
  } else if (u_view == 4) {
    float bar = band(p.y - (u_viewRect.y + u_viewRect.w - 6.0), 1.0);
    float a = bar * 0.22 * (0.5 + 0.5 * u_heat);
    outCol = vec4(capPeak(u_blue, lim) * a, a);
  } else if (u_view == 5) {
    vec2 c = u_launchCenter.x >= 0.0 ? cssPoint(u_launchCenter) : (u_viewRect.xy + u_viewRect.zw * 0.5);
    float dist = length(p - c);
    float ring = band(dist - (28.0 + 18.0 * u_charge), 1.0);
    float a = ring * 0.22 * (0.4 + 0.6 * u_charge);
    outCol = vec4(capPeak(u_sun, lim) * a, a);
  }
  fragColor = outCol * gate;
}
`;
