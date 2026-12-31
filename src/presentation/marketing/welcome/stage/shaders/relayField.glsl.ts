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
uniform vec4 u_art;
uniform vec2 u_pointer;
uniform float u_steps;
uniform float u_cursor;
uniform vec4 u_clip;
uniform float u_feather;
uniform float u_time;
uniform float u_darkMix;
uniform vec3 u_base;
uniform float u_heat;
uniform float u_motion;
uniform float u_win;
uniform int u_contrastCount;
uniform vec4 u_contrastRects[8];

vec2 cssPoint(vec2 uv) {
  return vec2(uv.x, 1.0 - uv.y) * u_css;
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

float sat(float v) {
  return clamp(v, 0.0, 1.0);
}

float gateAt(vec2 p) {
  vec2 g = min(p - u_clip.xy, u_clip.zw - p);
  return smoothstep(0.0, max(u_feather, 0.001), min(g.x, g.y));
}

// Oblique elevation survey. Each scan line intersects a different depth
// slice. The frontmost crossing occludes the ridges behind it.
float hash(vec2 p) {
  vec3 a = fract(p.xyx * vec3(.1031,.1030,.0973));
  a += dot(a, a.yzx + 33.33);
  return fract((a.x+a.y)*a.z);
}
float terrainNoise(vec2 p) {
  vec2 i = floor(p), a = fract(p);
  float l = hash(i), r = hash(i+vec2(1.,0.));
  float b = hash(i+vec2(0.,1.)), h = hash(i+vec2(1.));
  return a.x+a.y < 1. ? l+(r-l)*a.x+(b-l)*a.y : h+(b-h)*(1.-a.x)+(r-h)*(1.-a.y);
}
float altitude(float x,float z,float focus) {
  float ridge = 1. - abs(x+.11*(z-.51)) * 2.65 - abs(z-.51)*1.42;
  float shoulder = .64-abs(x-.255+.16*z)*2.85-abs(z-.32)*1.13;
  float foot = .49-abs(x+.21-.065*z)*3.9-abs(z-.7)*.85;
  float field=max(.025,max(ridge,max(foot,shoulder)));
  vec2 s=vec2(x*14.+focus*.33,z*7.7+focus*.24);
  float detail = terrainNoise(s)*.22+terrainNoise(s*2.85)*.10+terrainNoise(s*6.)*.036;
  return field*(.89+detail)+.37*detail;
}
float stroke(float v, float w) {
  return 1.-smoothstep(w,w+max(.0008,fwidth(v)),abs(v));
}
vec4 relay(vec2 p) {
  vec2 uv=(p-u_art.xy)/u_art.zw;
  float t=u_time*u_motion;
  float focus=u_cursor;
  float load=u_steps/3.;
  float power=sat(u_heat*.5+load*.53+u_win*.48);
  float dark=u_darkMix;
  vec3 ink=mix(vec3(.048,.065,.093),vec3(.48,.72,.86),dark);
  vec3 ice=mix(vec3(.001,.089,.78),vec3(.025,.72,1.),dark);
  vec3 hot=vec3(1.,.114,.012);
  vec3 signal=mix(ice,hot,sat(power*.88 + step(2.9,focus)*.54));
  vec2 q=uv-vec2(.68,.50);
  float x=q.x+u_pointer.x*q.y*.032;
  float y=uv.y+u_pointer.y*abs(q.x)*.047;
  // Slanted architectural facets in the far plane, receding towards the horizon.
  float plane=uv.x+y*.247;
  vec3 c=mix(vec3(.805,.85,.89),vec3(.002,.005,.011),dark);
  vec3 slab=mix(vec3(.58,.65,.73),vec3(.015,.029,.048),dark);
  c=mix(c,slab,step(.58,plane)*.36+step(.90,plane)*.28);
  c=mix(c,slab,step(.73,plane)*.30);
  c+=mix(vec3(.035),vec3(.013,.023,.033),dark)*exp(-abs(plane-.9)*70.);
  vec2 grid=fract(vec2(x*34.+.5,(y-.38)*14.+.5))-.5;
  float graph=stroke(min(abs(grid.x)/34.,abs(grid.y)/14.),.0003);
  c=mix(c,ink,mix(.15,.067,dark)*graph);
  float horizon=.53+.14*abs(x);
  float ray=abs(y-horizon);
  float floorZ=max(.015,y-.48);
  float vanishing=fract((x+.023)/(.17+floorZ)*16.+.5)-.5;
  float carpet=fract(4.2/(.38+floorZ)+.5)-.5;
  float lattice=stroke(vanishing,.008)+stroke(carpet,.008);
  c=mix(c,ice,.18*sat(lattice)*smoothstep(.48,.77,y));
  c=mix(c,signal,.21*exp(-ray*12.-abs(x)*4.));
  // Resolve a solid surface before laying down contours, projected meridians
  // and moving scan bands. Keep the command-side negative space quiet.
  if (uv.x>.285 && y>.14) {
    float z=1.;
    float elev=0.;
    float found=0.;
    float prior=1.;
    for (int i=0;i<=36;++i) {
      float layer=1.-float(i)/36.;
      float h=altitude(x,layer,focus);
      float delta=.57+.42*layer-h*.42-y;
      if(delta<=0.) {
        float f=i==0 ? 0. : -delta/max(.0001,prior-delta);
        z=layer+f/36.;
        elev=(.57+.42*z-y)/.42;
        found=1.;
        break;
      }
      prior=delta;
    }
    float u=abs(x);
    float clipX=1.-smoothstep(.28,.40,u);
    float coverage=found*clipX*(1.-smoothstep(.94,1.,y));
    float gx=altitude(x+.002,z,focus)-altitude(x-.002,z,focus);
    float gz=altitude(x,z+.004,focus)-altitude(x,z-.004,focus);
    vec3 n=normalize(vec3(gx*100.,1.,gz*84.));
    float key=sat(dot(n,normalize(vec3(-.87,.46,.25))));
    float rim=sat(dot(n,normalize(vec3(.88,.12,-.42))));
    vec3 stone=mix(vec3(.061,.105,.17),vec3(.001,.006,.014),dark);
    vec3 peak=mix(vec3(.94,.97,1.),vec3(.082,.18,.305),dark);
    vec3 surface=mix(stone,peak,.11+.82*key);
    float contour=abs(fract(elev*22.)-.5);
    float iso=1.-smoothstep(.018,.095,contour);
    float wire=1.-smoothstep(.015,.075,abs(fract((x+.093*z)*93.)-.5));
    float slice=exp(-abs(elev-fract(t*.13+focus*.17+.36))*50.);
    surface=mix(surface,ice,sat(.28*rim+.14*iso+.12*wire+.24*slice+power*.22));
    surface+=ice*(.24+.28*power)*iso*(.4+key)*dark;
    surface = mix(surface,ink,.19*iso*(1.-dark));
    // A high, narrow relief edge warms at lock. Keep shadow faces neutral in daylight.
    float crest = pow(rim, 10.) * (.12+.46*power+.22*dark);
    surface=mix(surface,hot,sat(crest + .5*power*slice));
    surface+=signal*.24*exp(-abs(q.x)*18.)*dark;
    c=mix(c,surface,coverage);
  }
  float pathY = mix(.125+.25*focus,.5,smoothstep(.39,.565,uv.x));
  float wireGlow=exp(-abs(y-pathY)*36.)*(1.-smoothstep(.54,.69,uv.x));
  c=mix(c,signal,(.15+power*.28)*wireGlow);
  float sweep = fract(.25 + t*.12 + .17*focus);
  float scan = exp(-abs(uv.x - (.38+sweep*.58))*380.) * smoothstep(.04,.22,y) * (1.-smoothstep(.8,.96,y));
  c=mix(c,signal,scan*(.31+power*.45));
  float lane=fract(uv.y*95.);
  float seed=hash(vec2(floor(uv.y*95.),1.));
  float dust=step(.73,seed)*(1.-smoothstep(.02,.19,abs(lane-.5)))*
    pow(fract(uv.x*(1.25+seed*3.)-t*(.18+seed*.12)+seed*11.),29.);
  c=mix(c,signal,dust*.7);
  float r=length(q*vec2(2.,1.));
  float shock=exp(-abs(r-(.08+.61*(1.-u_win)))*72.);
  c=mix(c,hot,(.32+.33*power)*exp(-r*11.)+.48*u_win*shock);
  c=mix(u_base,c,smoothstep(.18,.405,uv.x));
  c+=(hash(floor(p))-.5)*mix(.03,.002,dark);
  return vec4(max(c,vec3(0.)),1.);
}
void main() {
  vec2 p=cssPoint(vUv);
  float gate=gateAt(p)*openSpace(p);
  fragColor=gate<.001 ? vec4(0.) : relay(p)*gate;
}
`;
