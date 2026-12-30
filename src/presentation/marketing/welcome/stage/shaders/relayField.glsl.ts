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

// Analytic fluted torus. All distances are relative to the instrument, not the viewport.
float filament(float d, float w) {
  float px = max(fwidth(d), .00045);
  return 1. - smoothstep(w, w + px, abs(d));
}
float noise21(vec2 a) {
  vec3 k = fract(a.xyx * vec3(.1031,.1030,.0973));
  k += dot(k, k.yzx + 33.33);
  return fract((k.x + k.y) * k.z);
}
// A softbox, a dark flag and a narrow rim light reflected in brushed titanium.
vec3 studio(vec3 n, float t) {
  vec3 r = reflect(vec3(0.,0.,-1.),n);
  float sky = r.y + .32*r.x + .12*sin(4.*r.x+t);
  float strip = smoothstep(.51,.57,sky) * (.23+.76*exp(-3.*abs(sky-.64)));
  float bar = smoothstep(-.75,-.71,sky) * (1.-smoothstep(-.71,-.27,sky));
  float rim = pow(max(0., 1.-abs(sky-.08)), 52.);
  float key = smoothstep(.76,.81,abs(r.x)) * (.46+.54*r.z);
  return vec3(.85,.92,1.) * (.005 + .042*pow(.5+.5*r.y,4.) + strip + bar*.55 + rim*.8 + key);
}
vec4 relay(vec2 p) {
  vec2 dim = u_viewRect.zw;
  vec2 origin = u_viewRect.xy + dim * vec2(.5,.49);
  float unit = min(dim.y,dim.x*1.52);
  vec2 q = (p-origin)/unit;
  float rad = length(q);
  float a = atan(q.y,q.x);
  float t = u_time * u_motion * .28;
  float fire = clamp(u_win,0.,1.);
  float heat = clamp(u_heat + fire*.37,0.,1.);
  vec3 ember = vec3(1.,.089,.008);
  vec3 steel = mix(vec3(.07,.06,.05),vec3(.55,.58,.62),u_darkMix);
  float dust = noise21(floor(p))-.5;
  float vignette = exp(-14.*dot(q*vec2(.78,1.45),q*vec2(.78,1.45)));
  vec3 c = u_base + mix(vec3(-.15),vec3(.018,.019,.021),u_darkMix)*vignette;
  c += dust*mix(.038,.0014,u_darkMix);
  float lobe = pow(.5+.5*sin(a*3.-t*2.),4.);
  float halo = exp(-abs(rad-.208)*34.);
  c += mix(vec3(.04,-.21,-.29),ember*.22,u_darkMix)*halo*(.23+heat)*(.45+lobe);
  // Precision indexing on stationary outer race. Keep the display and labels clear.
  float major = 1.-smoothstep(.021,.045,abs(fract(a*3.819719+.5)-.5));
  float marks = abs(fract(a*30.55775+.5)-.5);
  float tick = (1.-smoothstep(.06,.18,marks)) * filament(rad-.252,.002+.004*major);
  c = mix(c,steel,tick*(.24+.55*major));
  c = mix(c,steel,filament(rad-.263,.00012)*(.12+.37*lobe));
  float streak = fract((a+3.14159)*31.831);
  float seed = noise21(vec2(floor((a+3.14159)*31.831),1.));
  float mote = .256 + (.044+.19*fire)*pow(seed,2.) + .008*sin(t*4.+seed*33.);
  float quiet = 1.-smoothstep(.245,.29,abs(q.y));
  float spark = filament(rad-mote,.0006+.019*fire*seed)*(1.-smoothstep(.01,.16,abs(streak-.5)));
  float wave = abs(rad-(.215+.24*(1.-fire)));
  float hit = fire*(.42*exp(-wave*43.) + filament(wave,.0025))*(.22+lobe);
  vec3 signal = mix(vec3(.02,-.43,-.56),ember,u_darkMix);
  c += signal*(hit+spark*(.09+1.24*fire))*quiet;
  float conduction = length(q-(cssPoint(u_activeNodeUv)-origin)/unit);
  c += signal * heat*.062*exp(-12.*conduction);
  if(rad>.102 && rad<.29) {
    vec2 axis = q/rad;
    vec2 side = vec2(-axis.y,axis.x);
    float phase = a*3. + t*1.4 + .24*sin(2.*a-t);
    float middle = .187 + .005*sin(2.*a-t);
    float dist = rad-middle;
    // Dark inner rotor and the recessed incandescent track beneath the vanes.
    float track = abs(dist+.031);
    float body = 1.-smoothstep(.045,.047,abs(dist));
    vec3 core = vec3(.009,.011,.013) + .035*pow(.5+.5*sin(phase*2.),3.);
    core += vec3(.65,.72,.8)*filament(dist+.043,.0005)*(.2+lobe);
    core += ember*(.15+.6*heat)*exp(-track*140.);
    core += ember*filament(dist+.031,.002);
    c = mix(c,core,body);
    // Three broad helical vanes with narrow rolled edges. Resolve actual occlusion
    // by height so the far side of each ribbon stays dark under the next.
    float front = -2.;
    vec3 surface = c;
    float coverage = 0.;
    for(int j=0; j<3; ++j) {
      float twist = phase + 2.094395*float(j);
      float s = sin(twist);
      float h = cos(twist);
      float thick = .0205+.008*h;
      float d = (dist-.032*s)/thick;
      float u = clamp(d,-1.,1.);
      float z = sqrt(max(0.,1.-u*u));
      float height = h + z*.52;
      float edge = pow(abs(u),12.);
      float slope = .52*u + .47*u*edge + .27*s;
      vec3 n = normalize(vec3(axis*slope - side*(.58*h*slope+.37*s),.19+.81*z));
      vec3 metal = studio(n,t)*(.62+.38*h);
      float grain = noise21(floor(vec2(u*130.,a*23.)));
      metal *= .92+.14*grain;
      metal += vec3(.42,.48,.55)*edge*(.24+.76*lobe);
      float bevel = 1.-smoothstep(.02,.08,abs(u-.80));
      metal *= 1.-.65*bevel;
      float seam = abs(u+.83);
      float glow = (.22+.78*smoothstep(-.4,.45,h))*exp(-seam*6.);
      metal += ember*glow*(.22+heat*1.25) + ember*fire*.22;
      metal += (ember+vec3(.13,.035,.003))*(1.-smoothstep(.032,.09,seam))*(.5+.5*h);
      float cover = 1.-smoothstep(.96,1.02,abs(d));
      if(cover>0. && height>front) {
        front = height;
        surface = metal;
        coverage = cover;
      }
    }
    c = mix(c,surface,coverage);
    // A travelling hot edge, visible even against the light theme.
    float lip = dist + .038 + .009*cos(phase);
    float fil = filament(lip,.0013);
    float flux = .25+.75*pow(.5+.5*cos(phase-t*5.),2.);
    c = mix(c,ember*1.35+vec3(.08,.02,.002),fil*(.55+.45*flux));
    c += ember*(.19+heat)*flux*exp(-abs(lip)*165.);
    c += signal*(.08+.28*heat)*exp(-abs(dist+.045)*120.);
  }
  c = mix(u_base,c,smoothstep(.10,.144,rad));
  return vec4(max(vec3(0.),c),1.);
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
