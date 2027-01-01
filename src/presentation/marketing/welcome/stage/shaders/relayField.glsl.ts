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
in vec2 vUv;
out vec4 fragColor;
uniform vec2 u_css, u_pointer, u_focus;
uniform vec4 u_clip;
uniform vec3 u_cut;
uniform float u_time, u_darkMix, u_motion, u_lock;

float hash(float n) {
  return fract(sin(mod(n, 1301.) * 74.71) * 4375.53);
}
float beam(float d, float w) {
  return 1. - smoothstep(w - .78, w + .78, abs(d));
}
float glow(float d, float width) {
  return exp2(-abs(d) / width);
}
float ticks(float along, float across) {
  float v = along + u_time * 13.;
  float size = 5. + 8. * step(mod(v + 4., 80.), 8.);
  return beam(mod(v + 4., 8.) - 4., .65) * step(0., across) * step(across, size);
}

// Rays share a vanishing point. Distance along each ray advances exponentially.
vec3 corridor(vec2 p, float t) {
  float r = length(p) + 1.;
  float a = atan(p.y, p.x);
  float z = log2(r);
  float rail = 0., panes = 0., streams = 0.;
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    float freq = 3. + k * 8.;
    float ray = a * freq + k * 17.21;
    float id = floor(ray);
    float seed = hash(id + k * 154.);
    float d = (fract(ray) - .5) * r / freq;
    float phase = fract(z * (.27 + .44 * seed) - t * (.19 + seed * .66) + seed * 8.);
    float tail = smoothstep(.42, .96, phase) * (1. - smoothstep(.96, 1., phase));
    rail += beam(d, .44 + seed * .25) * (.06 + .28 * seed);
    panes += step(.66, seed) * (1. - fract(ray)) * (.16 + .44 * tail) / (k + 1.);
    streams += (beam(d, .49 + k * .22) + .07 * glow(d, 4.)) * tail * 1.55;
  }
  float floorY = p.y + .28 * p.x;
  float depth = max(1., abs(floorY));
  float transverse = abs(fract(log2(depth) * 2.25 - t * .36) - .5) * depth * .31;
  float grid = beam(transverse, .58) * smoothstep(65., 320., depth);
  return vec3(rail + grid * .62, panes, streams) * smoothstep(32., 235., r);
}

// A cut is a narrow travelling edge with a directional spray, never a screen flash.
vec2 rupture(vec2 p, float sec) {
  vec2 v = vec2(.858, .514);
  vec2 q = vec2(dot(p, v), dot(p, vec2(-v.y, v.x)));
  float life = 1. - smoothstep(.13, .73, sec);
  float span = 1. - smoothstep(80. + sec * 3900., 250. + sec * 5900., abs(q.x));
  float width = 1. + 9. * life * glow(q.x, 260.);
  float edge = (beam(q.y, width) * 1.6 + beam(q.y - 19., 1.8) + beam(q.y + 8., .9)) * span;
  float spray = 0.;
  for (int i = 0; i < 3; i++) {
    float n = float(i) * 97.;
    float slope = q.y / (abs(q.x) + 22.) * 20. + n;
    float id = floor(slope);
    float h = hash(id + sign(q.x) * 46.);
    float ray = (fract(slope) - .5) * (abs(q.x) + 22.) / 20.;
    float pos = (90. + 2300. * h) * (sec + .02);
    float len = 5. + 57. * hash(id + 99.);
    spray += beam(ray, .8 + 1.45 * h) * beam(abs(q.x) - pos, len);
  }
  spray *= (1. - smoothstep(.24,.75,abs(q.y)/(abs(q.x)+22.))) * glow(q.y, 125.) * smoothstep(9., 64., abs(q.x));
  return life * vec2(edge + spray * 1.8, glow(q.y, 27.) * span + spray);
}

void main() {
  vec2 size = u_clip.zw - u_clip.xy;
  vec2 uv = (vec2(vUv.x, 1.-vUv.y) * u_css - u_clip.xy) / size;
  if (any(lessThan(uv, vec2(0.))) || any(greaterThan(uv, vec2(1.)))) discard;
  bool portrait = u_css.x / u_css.y <= .8;
  vec2 field = uv;
  if (portrait) field.y = (uv.y - .30) / .58;
  vec2 res = vec2(1440., 836.);
  vec2 px = field * res;
  float t = u_time;
  float age = u_cut.z;
  float dark = u_darkMix;
  vec2 shift = u_pointer * vec2(96., 65.) + vec2(0., min(0., u_clip.y) * .12);
  vec2 focus = u_focus;
  if (portrait) focus.y = (focus.y - .3) / .58;
  vec2 origin = mix(vec2(963., 462.) + shift, focus * res, u_lock * .92);
  vec2 p = px - origin;
  if (age >= 0.) p += vec2(9., 6.) * sin(48. * age) * exp(-11. * age) * u_motion;
  vec3 channels = corridor(p, t);
  float r = length(p);
  float upper = p.y + .36 * p.x;
  float lower = p.y + .89 * p.x;
  float ribbon = p.y + .64 * p.x + .00028 * p.x * abs(p.x);
  float spread = .032 * r;
  float hot = 0., ice = 0., white = 0.;
  // Laminated refractions vary in speed and break into fine filaments near the edges.
  for (int i = 0; i < 12; i++) {
    float n = float(i), h = hash(n + 213.);
    float d = ribbon + (h - .52) * (29. + .20 * r);
    float pulse = fract(p.x * .0012 - t * (.24 + h) + n * .37);
    float w = (i == 0 ? 3. : .55 + h) + step(.88,h) * .009 * r;
    hot += (beam(d, w) + .13 * glow(d, 3.)) * (.13 + pulse * pulse * 1.04);
    float b = upper - (h - .74) * (36. + .46 * r);
    ice += (beam(b, .65 + .7 * h) + .09 * glow(b, 6.)) * (.15 + pulse);
  }
  float cut = ribbon + .42 * spread;
  hot += glow(cut, 9. + spread * .38) * .81 + glow(cut, 58.) * .15;
  hot += beam(cut, 3. + spread * .19) * 1.9;
  white += beam(cut, 1.4 + spread * .055) + glow(cut, 4.) * .88;
  white += glow(r, 24.) * 1.6 + glow(p.y, 1.6) * glow(p.x, 139.);
  ice += glow(upper - .12 * r, 25.) * .7 + glow(lower + .19 * r, 45.) * .56;
  ice += channels.x + channels.z * .95 + channels.y * .48;
  ice += glow(upper, 105.) * .2 + glow(r, 132.) * .15;
  float pane = step(0., upper - 35.) * glow(upper - 35., 140.);
  ice += pane * .32 + beam(upper - 35., 1.) * .74;
  float flank = p.y - .55 * p.x;
  ice += step(flank, 0.) * glow(flank, 55.) * .33 + beam(flank, .8) * .54;
  ice += beam(flank - 12., .5) * .62 + beam(lower + 90., .8) * .35;
  float fin = p.y + 1.57 * p.x;
  ice += step(0.,fin) * glow(fin, 50.) * .41 + beam(fin, .9) * .75;
  ice *= .44 + .56 * smoothstep(.05,.82,abs(p.x) / r);
  float heat = smoothstep(.48, .95, u_lock);
  float exposure = smoothstep(.42, .637, field.x + max(0., field.y - .79) * 1.88);
  exposure *= smoothstep(.02,.26,field.y + field.x * .35);
  if (portrait) exposure = smoothstep(.18,.4,field.y) * (1. - smoothstep(.80,.99,field.y));
  exposure = mix(exposure, max(exposure, .78 * glow(p.y, 60.)), heat);
  ice *= exposure;
  hot *= exposure * (1. + heat * .34);
  white *= exposure;
  vec2 edge = min(px, res - px);
  float scale = ticks(px.x, edge.y - 31.) * step(42.,edge.x) + ticks(px.y, edge.x - 34.) * step(52.,edge.y);
  scale += beam(edge.y - 31., .74) * step(31.,edge.x) * step(edge.x, 103.);
  scale += beam(edge.x - 34., .74) * step(30.,edge.y) * step(edge.y, 89.);
  vec2 aim = vec2(.816, .46);
  if (length(u_pointer) > .00001) {
    aim = ((u_pointer + .5) * u_css - u_clip.xy) / size;
    if (portrait) aim.y = (aim.y - .30) / .58;
  }
  aim = mix(aim, focus, u_lock);
  vec2 delta = abs(px - aim * res);
  float arm = max(delta.x,delta.y);
  float crosshair = beam(min(delta.x,delta.y), 1.08) * step(arm, 25. + 48. * u_lock) * step(4., arm);
  crosshair += beam(min(delta.x,delta.y), .61) * step(arm, 64.) * step(51.,arm);
  scale += crosshair * 2.;
  if (portrait) scale *= smoothstep(.1,.25,field.y) * (1. - smoothstep(.8,.96,field.y));
  ice += .85 * scale;
  if (age >= 0.) {
    vec2 hit = rupture((uv - u_cut.xy) * size, age) * (.68 + .42 * u_motion);
    white += hit.x * .86;
    hot += hit.y * 1.55 + hit.x;
  }
  vec3 base = mix(vec3(.913,.965,1.), vec3(.00152,.00212,.00335), dark);
  vec3 cold = vec3(.006,.078,.58) * ice * ice + vec3(.18,.67,.89) * max(0.,ice - .86);
  vec3 flame = vec3(1.34,.084,.004) * hot + vec3(.15,.26,.042) * max(0.,hot - 1.);
  vec3 night = base + cold * (1. - min(1., hot)) + flame + vec3(1.,.81,.62) * white;
  vec3 day = mix(base, vec3(.001,.083,1.), min(1., ice * .98));
  day = mix(day, vec3(1.,.045,.006), smoothstep(.14,1.04,hot));
  day = mix(day, vec3(1.), min(1., white * .88));
  fragColor = vec4(mix(day, night, dark), 1.);
}
`;
