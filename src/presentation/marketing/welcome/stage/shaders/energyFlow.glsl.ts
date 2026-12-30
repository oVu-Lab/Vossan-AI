/**
 * GLSL ES 3.00 instanced flow shaders and 2-level Kawase Bloom + composite shaders (§5.4 / §5.5).
 * Zero anamorphic streak, chromatic aberration, vignette, grain, or FXAA.
 */

export const FLOW_VERT = `#version 300 es
precision highp float;
precision highp int;

in vec2 position;
in vec4 a_p01;
in vec4 a_p23;
in vec4 a_life;
in vec4 a_shape;
in vec3 a_color;
in vec4 a_kick;

uniform vec2 u_css;
uniform float u_time;

out vec2 vLocal;
out float vAge;
out float vKind;
out vec3 vColor;
out float vAlpha;
out float vCoherence;
out vec2 vScreen;
out vec2 vOrigin;

vec2 bez(vec2 a, vec2 b, vec2 c, vec2 d, float t) {
  float v = 1.0 - t;
  return v * v * v * a + 3.0 * v * v * t * b + 3.0 * v * t * t * c + t * t * t * d;
}

vec2 trailVertex(vec2 local, vec4 p01, vec4 p23, vec4 span, float age) {
  float tip = pow(clamp(age, 0.0, 1.0), 0.62);
  float t = clamp(tip - 0.26 + mix(span.x, span.y, local.x * 0.5 + 0.5) * 0.26, 0.0, 1.0);
  vec2 a = p01.xy;
  vec2 b = p01.zw;
  vec2 c = p23.xy;
  vec2 d = p23.zw;
  vec2 u = bez(a, b, c, d, t);
  vec2 v = 3.0 * mix(mix(b - a, c - b, t), mix(c - b, d - c, t), t);
  vec2 n = vec2(-v.y, v.x) / max(0.001, length(v));
  return u + n * span.z * local.y;
}

vec2 shardCenter(vec2 start, vec4 kick, float sec) {
  return start + kick.xy * (1.0 - exp(-5.0 * sec)) / 5.0 + vec2(0.0, 0.5 * kick.z * sec * sec);
}

void main() {
  float sec = u_time - a_life.x;
  float dur = max(a_life.y, 0.001);
  float age = clamp(sec / dur, 0.0, 1.0);
  int kind = int(floor(a_life.w + 0.5));
  vLocal = position;
  vAge = age;
  vKind = a_life.w;
  vColor = a_color;
  vAlpha = a_shape.w;
  vCoherence = a_kick.w;
  vOrigin = a_p01.xy;

  if (sec < 0.0 || sec >= dur) {
    vScreen = vec2(-9999.0);
    gl_Position = vec4(-2.0, -2.0, 0.0, 1.0);
    return;
  }

  vec2 px = vec2(0.0);
  if (kind == 0 || kind == 4) {
    px = trailVertex(position, a_p01, a_p23, a_shape, age);
  } else if (kind == 1) {
    vec2 mid = (a_p01.xy + a_p23.zw) * 0.5;
    vec2 halfExt = max(abs(a_p23.zw - a_p01.xy) * 0.5, vec2(8.0)) + vec2(0.0, a_shape.z + 14.0);
    px = mid + position * halfExt;
  } else if (kind == 2) {
    vec2 ctr = shardCenter(a_p01.xy, a_kick, sec);
    vec2 vel = a_kick.xy * exp(-5.0 * sec) + vec2(0.0, a_kick.z * sec);
    vec2 dir = vel / max(length(vel), 0.001);
    vec2 nrm = vec2(-dir.y, dir.x);
    px = ctr + dir * position.x * a_shape.x * (1.0 - 0.35 * age) + nrm * position.y * a_shape.z;
  } else if (kind == 3) {
    float maxR = mix(1., 1.42, vCoherence) * min(370.0, 0.58 * min(u_css.x, u_css.y));
    float rad = mix(12.0, maxR, 1.0 - pow(1.0 - age, 3.0)) + 10.0;
    px = a_p01.xy + position * rad;
  }

  vScreen = px;
  vec2 clip = vec2(2.0 * px.x / max(u_css.x, 1.0) - 1.0, 1.0 - 2.0 * px.y / max(u_css.y, 1.0));
  gl_Position = vec4(clip, 0.0, 1.0);
}
`;

export const FLOW_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 vLocal;
in float vAge;
in float vKind;
in vec3 vColor;
in float vAlpha;
in float vCoherence;
in vec2 vScreen;
in vec2 vOrigin;

uniform vec2 u_css;
uniform float u_darkMix;
uniform float u_phase;
uniform vec4 u_clip;
uniform float u_feather;
uniform vec3 u_dial;

out vec4 fragColor;

float band(float d, float halfWidth) {
  float aa = max(fwidth(d), 0.65);
  return 1.0 - smoothstep(halfWidth - aa, halfWidth + aa, abs(d));
}

vec4 premul(vec3 c, float a) {
  return vec4(c * a, a);
}

vec4 wave(vec2 p, vec2 o, float t, vec3 rgb) {
  // Two offset, tapered edges cross the source once. The blade travels
  // parallel to the hero cuts and contracts to an afterimage as it cools.
  vec2 delta = p - o;
  vec2 v = vec2(dot(delta, vec2(.90,-.435)), dot(delta, vec2(.435,.90)));
  float span = mix(1., 1.42, vCoherence) * min(370.0, 0.58 * min(u_css.x, u_css.y));
  float reach = 12. + (span - 12.) * (1. - pow(1. - t, 3.));
  float edge = 1. - smoothstep(.4, 1., abs(v.x) / reach);
  float offset = (t-.4)*.10*reach;
  float d = v.y + offset;
  float blade = band(d, (1.-t) * (3.+vCoherence*4.) * edge) + .4*band(d+10., 1.);
  return premul(rgb, min(1.,blade) * edge * (1.-t));
}

void main() {
  vec2 g = min(vScreen - u_clip.xy, u_clip.zw - vScreen);
  float gate = smoothstep(0.0, max(u_feather, 0.001), min(g.x, g.y));
  // Protect the live gate readout.
  if (u_dial.z > 0.) gate *= smoothstep(.24, .36, length(vScreen - u_dial.xy) / u_dial.z);
  if (gate <= 0.001) discard;

  int kind = int(floor(vKind + 0.5));
  if (kind == 0 || kind == 4) {
    float edge = 1.0 - smoothstep(0.55, 1.0, abs(vLocal.y));
    float a = edge * vAlpha * (1.0 - vAge * 0.65) * gate;
    float peak = mix(1.0, mix(1.0, 2.0, step(0.5, vLocal.x)), u_darkMix);
    fragColor = premul(vColor * peak, a);
  } else if (kind == 1) {
    float amp = 12.0 * (1.0 - 0.65 * vCoherence);
    float curveY = sin(3.14159265 * (vLocal.x * 0.5 + 0.5) + u_phase) * amp;
    float d = abs(vLocal.y * (amp + 12.0) - curveY);
    float hw = mix(10.0, 2.5, vCoherence);
    float a = (1.0 - smoothstep(0.0, hw, d)) * vAlpha * gate;
    fragColor = premul(vColor, a);
  } else if (kind == 2) {
    float tail = (1.0 - vAge) * (1.0 - vAge);
    float shape = (1.0 - smoothstep(0.4, 1.0, abs(vLocal.y))) * smoothstep(-1.0, 0.4, vLocal.x);
    float a = tail * shape * vAlpha * gate;
    fragColor = premul(vColor, a);
  } else if (kind == 3) {
    fragColor = wave(vScreen, vOrigin, vAge, vColor) * gate;
  } else {
    discard;
  }
}
`;

export const EXTRACT_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D tMap;
uniform float u_threshold;
uniform float u_knee;
out vec4 fragColor;

vec3 extractLight(vec3 c) {
  float v = max(c.r, max(c.g, c.b));
  float k = max(u_knee, 1.0e-5);
  float s = clamp(v - u_threshold + k, 0.0, 2.0 * k);
  return c * (max(v - u_threshold, s * s / (4.0 * k)) / max(v, 1.0e-5));
}

void main() {
  vec4 s = texture(tMap, vUv);
  fragColor = vec4(extractLight(s.rgb), 1.0);
}
`;

export const KAWASE_DOWN_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D tMap;
uniform vec2 u_texel;
out vec4 fragColor;
void main() {
  vec2 h = u_texel;
  vec3 sum = texture(tMap, vUv).rgb * 4.0;
  sum += texture(tMap, vUv + vec2(-h.x, -h.y)).rgb;
  sum += texture(tMap, vUv + vec2( h.x, -h.y)).rgb;
  sum += texture(tMap, vUv + vec2(-h.x,  h.y)).rgb;
  sum += texture(tMap, vUv + vec2( h.x,  h.y)).rgb;
  fragColor = vec4(sum * 0.125, 1.0);
}
`;

export const KAWASE_UP_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D tMap;
uniform vec2 u_texel;
out vec4 fragColor;
void main() {
  vec2 h = u_texel;
  vec3 sum = texture(tMap, vUv + vec2(-h.x,  0.0)).rgb;
  sum += texture(tMap, vUv + vec2( h.x,  0.0)).rgb;
  sum += texture(tMap, vUv + vec2( 0.0, -h.y)).rgb;
  sum += texture(tMap, vUv + vec2( 0.0,  h.y)).rgb;
  sum += texture(tMap, vUv + vec2(-h.x, -h.y)).rgb * 2.0;
  sum += texture(tMap, vUv + vec2( h.x, -h.y)).rgb * 2.0;
  sum += texture(tMap, vUv + vec2(-h.x,  h.y)).rgb * 2.0;
  sum += texture(tMap, vUv + vec2( h.x,  h.y)).rgb * 2.0;
  fragColor = vec4(sum / 12.0, 1.0);
}
`;

export const COMPOSITE_FRAG = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform vec2 u_css;
uniform vec3 u_base;
uniform float u_bloomStrength;
uniform int u_contrastCount;
uniform vec4 u_contrastRects[8];
uniform vec4 u_visibleRects[6];
uniform vec2 u_burstOrigin;
uniform float u_impactAge;
uniform int u_impactOn;
out vec4 fragColor;

vec2 cssPoint(vec2 uv) { return vec2(uv.x, 1.0 - uv.y) * u_css; }

vec3 encodeSRGB(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, greaterThan(c, vec3(0.0031308)));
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

float screenMask(vec2 p) {
  float m = 0.0;
  for (int i = 0; i < 6; i++) {
    vec4 a = u_visibleRects[i];
    vec2 b = min(p - a.xy, a.zw - p);
    m = max(m, smoothstep(0.0, 24.0, min(b.x, b.y)));
  }
  return m;
}

vec3 shoulder(vec3 v) {
  vec3 x = max(v - vec3(0.92), vec3(0.0));
  return min(v, vec3(0.92)) + 0.08 * tanh(x / 0.08);
}

vec3 impactLimited(vec2 uv, vec3 pre, float allow) {
  if (u_impactOn == 0 || u_impactAge < 0.0 || u_impactAge >= 0.016) return pre;
  float a = u_css.x / max(u_css.y, 1.0);
  float d = length((uv - u_burstOrigin) * vec2(sqrt(a), inversesqrt(a)));
  if (d >= 0.211) return pre;
  float pulse = (1.0 - smoothstep(0.012, 0.211, d)) * allow;
  vec3 add = min(max(vec3(0.), vec3(1.0) - pre), vec3(0.105, 0.08, 0.042) * pulse);
  float dy = dot(add, vec3(0.2126, 0.7152, 0.0722));
  return pre + add * min(1.0, 0.08 / max(dy, 1.0e-6));
}

void main() {
  vec2 pp = cssPoint(vUv);
  float m = openSpace(pp) * screenMask(pp);
  if (m <= 0.0) {
    fragColor = vec4(0.0);
    return;
  }
  vec4 s = texture(tScene, vUv);
  vec3 glow = texture(tBloom, vUv).rgb * u_bloomStrength;
  vec4 box = u_visibleRects[0];
  if (u_css.x < 768.0 && all(greaterThanEqual(pp, box.xy)) && all(lessThan(pp, box.zw))) {
    glow = vec3(0.0);
  }
  vec3 straight = s.rgb / max(s.a, 1.0e-5);
  vec3 fx = shoulder(straight) * s.a;
  vec3 scene = u_base * (1.0 - s.a) + fx;
  vec3 lit = mix(u_base, clamp(scene + glow, 0.0, 1.0), m);
  lit = impactLimited(vUv, lit, m);
  fragColor = vec4(encodeSRGB(lit), 1.0);
}
`;
