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
uniform vec3 u_cut, u_drive;
uniform float u_time, u_darkMix, u_motion, u_lock;

float sat(float x){ return clamp(x,0.,1.); }
float peak(float d,float w){ return exp2(-abs(d)/w); }
float line(float d,float w,float aa){ return 1.-smoothstep(max(0.,w-aa),w+aa,abs(d)); }
float grain(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
const vec3 fire=vec3(1.,.235,.035);
const vec3 ice=vec3(.52,.8,1.);
const vec3 blue=vec3(.023,.27,1.);

// Looking into two banks of inclined, laminated optical fins. Each lamina
// has its own plane, bevel and reflected strip lights in camera space.
vec3 bank(vec3 bg, vec3 eye, vec3 ray, float side, float power, float tall){
  vec3 normal=normalize(vec3(-.84,.25,1.));
  float tilt=dot(normal,ray);
  float t=u_time;
  float dark=u_darkMix;
  float depth=(1.-dot(normal,eye))/max(.18,tilt);
  vec3 hit=eye+depth*ray;
  float x=hit.x/hit.z;
  float roll=mix(2.4,.42,tall);
  float lip=mix(-.31,-.26,tall)-x*(mix(.39,.29,tall)+x*x*roll);
  lip+=.012*sin(t*.55+side+4.*x)+.022*side*power;
  float span=(.71-.68*x)*mix(1.,.72,tall);
  float d=(lip-hit.y/hit.z)/span;
  float aa=max(fwidth(d)*.65,.0005);
  float u=hit.x*.84+side*.11;
  // Refracted image on the concave inside edge
  float caustic=peak(d,.033)+.26*peak(d,.13);
  bg+=mix(-vec3(.16,.102,.018),vec3(.018,.105,.29),dark)*caustic;
  float hair=line(d+.035,.0007,aa)+.45*line(d+.072,.0006,aa);
  bg=mix(bg,mix(blue,ice,dark),.46*hair);
  float inc=peak(u+.22-.19*side,.09);
  bg+=mix(-vec3(.0,.25,.38),fire,dark)*peak(d+.036,.014)*inc;
  if(d < -.105) return bg;
  vec3 col=bg;
  for (int i=0;i<6;i++){
    float k=float(i);
    // Perspective changes along the bend and across the stack.
    float z=(1.-.084*k-dot(normal,eye))/max(.18,tilt);
    vec3 pos=eye+z*ray;
    vec2 p=pos.xy/pos.z;
    float twist=sin(5.*x+k*2.37+side+.18*t);
    float seam=k*(.077-.042*x)+(.032+.018*k)*twist+.024*power*sin(k*4.+x*8.);
    float h=(lip-p.y)/span-seam;
    float s=pos.x*.95+.12*side;
    float phase=k*9.32+side*1.3;
    float a=s+.15*sin(phase+.22*t);
    if(h < -.16) continue;
    float top=smoothstep(-aa,aa,h);
    // Stray light and the projected shadow of the next plate
    col*=1.-peak(h,.017)*mix(.45,.82,dark);
    float m=max(0.,h);
    float bevel=sqrt(m+.0003);
    // Sample the reflected light through a second, curved optical layer.
    vec3 facet=normalize(vec3(.24*twist,1.-3.*bevel,-.72));
    vec3 transmitted=refract(normalize(ray),facet,.68);
    float n=a*2.6+1.32*bevel+.39*sin(phase)+.18*twist+.21*transmitted.y;
    float mirror=peak(n,.13)+.76*peak(n-.29,.035)+.38*peak(n+.13,.018);
    float stripe=peak(n+.31,.046)+.48*peak(n-.57,.16);
    float polish=.55+.45*sin(phase+s*8.+t*.32);
    float cut=step(.66,fract(s*1.7+phase+.19*m));
    float flake=grain(vec2(floor(s*15.),floor(1700.*m)));
    vec3 steel=vec3(.019,.031,.059)+vec3(.09,.14,.21)*polish;
    steel+=vec3(.82,.93,1.)*mirror+blue*stripe*(.52+.4*polish);
    steel*=.62+.38*cut+.062*flake;
    vec3 glass=mix(vec3(.5,.64,.8),vec3(1.,1.,1.),sat(.16+.86*polish+.33*cut));
    glass=mix(glass,vec3(.012,.053,.18),sat(.98*mirror+.27*stripe));
    glass=mix(glass,blue,sat(stripe*1.64));
    vec3 face=mix(glass,steel,dark);
    // A beveled internal reflection separates the front and back surface.
    face=mix(face,col,.21*peak(m-.018,.042));
    face+=mix(vec3(.15),ice,dark)*(.28+.65*polish)*peak(m,.004);
    face*=1.-.55*line(m-.009,.0016,aa);
    face+=.27*ice*line(m-.014,.0007,aa);
    float trace=abs(fract(113.*m)-.5);
    face+=.09*peak(trace,.07)*vec3(.55,.73,1.)*mirror;
    float join=fract(s*2.1+.47*m+phase);
    face*=1.-.7*line(join-.49,.002,aa);
    float tooth=step(.77,fract(s*94.+m*2.)) * step(.42,join);
    face=mix(face,mix(vec3(.025,.11,.29),vec3(.92,.98,1.),dark),
      .82*tooth*line(m-.029,.004,aa));
    // Embedded signal fibre with a travelling hot core.
    float fuel=smoothstep(.42,.59,sin(phase+1.9*s))*.18;
    if (i==1 || i==4) fuel=1.;
    float wave=peak(fract(.73*s+.17*k-t*.115)-.5,.085);
    float width=(i==4?.012:.0035)+.01*power+.004*wave;
    float hot=line(m-.022,width,aa)*fuel;
    float glow=peak(h-.022,width*2.25)*fuel;
    face=mix(face,fire,hot);
    face+=vec3(.035,.52,.38)*hot*wave;
    col=mix(col,face,top);
    col+=mix(vec3(.1,-.11,-.15),vec3(.6,.075,.002),dark)*glow*(.61+power+wave);
  }
  return col;
}

void main(){
  vec2 res=u_clip.zw-u_clip.xy;
  vec2 uv=(vec2(vUv.x,1.-vUv.y)*u_css-u_clip.xy)/res;
  float tall=1.-smoothstep(.61,1.45,res.x/res.y);
  float age=max(0.,u_cut.z);
  float release=step(0.,u_cut.z)*exp(-3.*age)*(1.-smoothstep(.95,1.35,age));
  float power=u_lock*.85+u_drive.x+release*(.78+u_drive.z*.52);
  float bearing=mix(u_drive.y,-.24,u_lock);
  vec2 dir=vec2(cos(bearing),sin(bearing));
  vec2 target=mix(u_cut.xy,u_focus,u_lock);
  vec2 delta=uv-target;
  float r=length(delta*vec2(res.x/res.y,1.));
  float ripple=peak(r-age*1.16,.066)*release;
  vec2 q=uv-.5;
  q-=delta*(.19*power+.18*ripple)*peak(r,.52);
  q+=dir*release*.013*cos(27.*age);
  q+=u_pointer*vec2(.037,.046)*u_motion;
  q.y+=min(0.,u_clip.y)/res.y*.095;
  vec3 eye=vec3(u_pointer*vec2(.063,.046),.028*sin(u_time*.4)+.097*power);
  vec3 ray=vec3(q,1.);
  vec3 night=vec3(.012,.021,.036)+vec3(.007,.043,.092)*length(q);
  vec3 day=vec3(.992,.997,1.)-vec3(.046,.023,.002)*length(q);
  vec3 col=mix(day,night,u_darkMix);
  col=bank(col,eye,ray,1.,power,tall);
  col=bank(col,vec3(-eye.xy,eye.z),vec3(-q,1.),-1.,power,tall);
  // Directional compression and dispersion at the pointer / launch latch.
  if(power>.001){
    vec2 v=delta*res/res.y;
    float along=dot(v,dir);
    float across=dot(v,vec2(dir.y,-dir.x));
    float beam=peak(across,.0027)*peak(along,.38);
    // Each angular lane carries a finite shard. Inward during compression,
    // outbound along the drag vector after release.
    float angle=atan(across,along);
    float lane=angle*23.87324;
    float seed=grain(vec2(floor(lane),71.));
    float nose=fract(seed*13.4+.11*u_time-1.35*age);
    float trail=peak(nose-r,.016+.063*seed);
    float taper=smoothstep(.045,.21,r)*peak(across,.18);
    float spark=line(fract(lane)-.5,.018+.092*seed,.03)*trail*taper;
    float rail=peak(across+.017,.001)*peak(along+.13,.15);
    float arc=peak(r-.09-.35*age,.003)*release;
    float plasma=peak(r,.072)*.75+beam+arc+ripple*.26+rail;
    col=mix(col,fire,sat(plasma*power));
    col=mix(col,seed>.76?ice:fire,sat(spark*power*2.));
    col+=vec3(.14,.29,.12)*beam*power;
  }
  col+=(grain(gl_FragCoord.xy)-.5)*.016;
  fragColor=vec4(pow(max(col,vec3(0.)),vec3(2.2)),1.);
}
`;
