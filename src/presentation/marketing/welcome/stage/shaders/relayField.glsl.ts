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

// Stage coordinates match the uncropped 1440 x 836 first frame.
float hash21(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float edge(float a, float b, float x) {
  return smoothstep(a,b,x);
}
vec3 speed(vec2 p, float t, vec3 tint, float rate) {
  vec2 w = vec2(p.x+.92*p.y,p.y-.51*p.x);
  float id = floor(w.y*214.);
  float r = hash21(vec2(id,rate));
  float z = fract(w.x*(.32+2.*r)+t*rate*(r+.45)+r*41.);
  float line = abs(fract(w.y*214.)-.5);
  return tint * pow(z,9.) * (1.-edge(.04,.38,line)) * step(.66-.048*u_steps,r);
}
// A tapered glass lamina. Local longitudinal and transverse coordinates give
// a polished bevel, dark internal reflection and an emissive ground edge.
vec3 blade(vec3 bg, vec2 p, vec2 a, vec2 b, float width, float side,
           vec3 tint, float t, float heat, float light) {
  vec2 v = b-a;
  vec2 w = p-a;
  float len = length(v);
  float u = dot(v,w)/(len*len);
  float y = (w.y*v.x-w.x*v.y)/len*side;
  float shape = min(u/.16,(1.-u)/.84);
  float d = y/(width*max(.001,shape));
  float dist = abs(y)-width*shape;
  float px = max(fwidth(dist),.00072);
  float cut = (1.-smoothstep(-px,px,dist))*step(0.,u)*step(u,1.);
  float body = clamp(d,-1.,1.);
  float ridge = abs(body+.44-.26*u);
  float tilt = dot(u_pointer,vec2(side, .65));
  float reflection = .5+.5*sin(12.*body+17.*u+t*1.4+tilt*1.35);
  float glass = .055 + .25*reflection*reflection + .39*pow(abs(body),4.);
  glass *= mix(.38,1.,step(.42,body+1.));
  vec3 c = mix(vec3(.002,.004,.011),tint,glass);
  c += tint * (.22+heat*.37)*exp(-ridge*10.);
  c += mix(tint,vec3(1.),.72)*pow(max(0.,1.-ridge),85.);
  float gleam = .18+.8*pow(.5+.5*cos(14.*u+t*2.),3.);
  float bevel = (1.-smoothstep(.0002,.0025,abs(dist+.0021)));
  c += mix(tint,vec3(1.),.67)*bevel*gleam;
  c += tint*.18*pow(abs(body),8.);
  float shine = (.19+.81*pow(.5+.5*sin(7.*u+t),2.))*step(0.,u)*step(u,1.);
  bg = mix(bg,c,cut);
  float gleamLine = exp(-abs(dist)*810.)*shine;
  bg += mix(tint,vec3(1.),.48)*gleamLine*(1.-light*.83);
  return bg;
}
vec4 relay(vec2 p) {
  vec2 screen = (p-u_clip.xy)/(u_clip.zw-u_clip.xy);
  bool small = u_clip.z-u_clip.x <= 760.;
  if(small && (screen.y < .28 || screen.y > .645)) return vec4(u_base,1.);
  vec2 v = (p-u_art.xy)/u_art.w;
  float light = 1.-u_darkMix;
  float t = u_time*u_motion;
  float fire = sat(u_win);
  float load = u_steps / 3.;
  float heat = sat(.52*load + u_heat + fire*.54);
  vec2 apex = vec2(1.046,.701);
  vec2 w = v-apex;
  // Blade tips drift slightly, the shared point of impact remains fixed.
  v += u_pointer * min(length(w),.9) * .034;
  float k = v.x+.964*v.y;
  vec3 blue = vec3(.002,.11,1.);
  vec3 ice = vec3(.018,.78,1.);
  vec3 flame = vec3(1.,.093,.004);
  vec3 gold = vec3(1.,.52,.034);
  vec3 c = u_base;
  float mask = edge(.36,.87,v.x)*(1.-edge(.63,.82,v.y));
  float haze = exp(-abs(k-1.62)*4.7);
  float grain = hash21(floor(p))-.5;
  vec3 depth = mix(vec3(.007,.013,.031),vec3(.69,.82,1.),light);
  float lane = fract(k*5.8+.15);
  c = mix(c,depth,mask*(.3+.7*lane));
  c = mix(c,mix(blue,vec3(.33,.68,1.),light),haze*.25*mask);
  float hot = exp(-abs(k-1.91)*12.);
  c = mix(c,mix(flame,vec3(1.,.59,.25),light),hot*mask*(.3+.4*heat));
  // Vanishing planes and fine trajectories run behind the crest.
  for(int j=0;j<4;j++){
    float i=float(j);
    float l=fract((k+i*.083)*3.3);
    float line=pow(l,48.)*(.35+.65*cos(2.*v.x+i*3.+t*.45));
    vec3 pigment=mix(blue,flame,step(1.83,k));
    c=mix(c,pigment,sat(line*mask*.48));
  }
  vec3 specks = speed(v,t*(.27+.13*load),ice,1.)+speed(v,t*(.38+.16*load),flame,2.);
  c += specks*mask*(.48+heat)*u_darkMix;
  c = mix(c,blue,light*load*mask*.21*specks.b);
  // Cold left wing. Plate tips share a single impact point but shear in depth.
  vec2 a=apex;
  c=blade(c,v,a+vec2(.022,-.018),vec2(.703,.115),.092,1.,blue,t,heat,light);
  c=blade(c,v,a-vec2(.044,.059),vec2(.588,.029),.019,-1.,blue,t+.6,heat,light);
  c=blade(c,v,a-vec2(.051,.095),vec2(.699,.145),.014,-1.,ice,t,heat,light);
  c=blade(c,v,a,vec2(.827,.091),.088,-1.,blue,t*.8,heat,light);
  c=blade(c,v,a-vec2(.005,.019),vec2(.818,.128),.023,1.,ice,t*.9,heat,light);
  c=blade(c,v,a+vec2(.031,-.032),vec2(.965,.237),.023,1.,blue,t,heat,light);
  // Offset parallel facets converge along the long, hot cutting edge.
  c=blade(c,v,a-vec2(.025,.063),vec2(1.519,-.083),.093,-1.,blue,t+.4,heat,light);
  c=blade(c,v,a-vec2(.006,.044),vec2(1.48,.018),.029,1.,ice,t+1.,heat,light);
  c=blade(c,v,a,vec2(1.692,-.058),.094,1.,flame,t*.84,heat,light);
  c=blade(c,v,a+vec2(.004,-.013),vec2(1.651,-.046),.028,1.,gold,t+.3,heat,light);
  c=blade(c,v,a+vec2(.06,-.041),vec2(1.682,.123),.031,-1.,flame,t+.6,heat,light);
  c=blade(c,v,a+vec2(.155,-.086),vec2(1.818,.095),.009,1.,gold,t,heat,light);
  // Broken rays and orthogonal lens streaks follow the leading edge.
  float arc=abs(w.y+w.x*1.17+.009*sin(w.x*56.+t*3.)*heat);
  float run=exp(-abs(fract(w.x-.32*t+.5)-.5)*7.);
  float stroke=exp(-arc*220.)*step(-.075,w.x)*(.33+run+heat);
  vec3 rays=flame*stroke;
  float flare=exp(-length(w)*21.);
  rays+=mix(ice,flame,step(0.,w.x))*(.56+heat)*exp(-abs(w.y)*470.-abs(w.x)*5.);
  rays+=mix(flame,vec3(1.),.33)*flare*(1.+fire*1.5);
  float radius=length(w);
  float angle=atan(w.y,w.x)*38.;
  float seed=hash21(vec2(floor(angle),.7));
  float dash=abs(fract(angle)-.5);
  float spark=(1.-edge(.012,.11,dash))*exp(-abs(radius-(.06+.58*seed+.32*fire))*55.)*step(.51,seed);
  vec3 shrapnel=mix(ice,gold,step(.76,seed))*spark;
  rays+=shrapnel*(.68+fire*2.);
  rays+=flame*exp(-abs(k-1.48-.5*fire)*41.)*fire;
  vec3 lit=mix(c+rays,mix(c,flame,sat((stroke+flare)*.5))+rays*.32,light);
  c=mix(c,lit,1.-edge(.71,.812,v.y));
  c=mix(c,u_base,edge(.72,.84,v.y));
  c=mix(c,u_base,1.-edge(.41,.8,v.x));
  c+=grain*mix(.0012,.016,light);
  if(small) c=mix(u_base,c,edge(.28,.302,screen.y)*(1.-edge(.61,.645,screen.y)));
  else c=mix(u_base,c,edge(.29,.46,screen.x)*(1.-edge(.73,.83,screen.y)));
  return vec4(max(c,vec3(0.)),1.);
}
void main() {
  vec2 p = cssPoint(vUv);
  float gate = gateAt(p) * openSpace(p);
  if (gate <= 0.001) {
    fragColor = vec4(0.0);
    return;
  }
  fragColor = relay(p) * gate;
}
`;
