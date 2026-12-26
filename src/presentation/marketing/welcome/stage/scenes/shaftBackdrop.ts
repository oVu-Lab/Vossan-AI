import { Mesh, Program, Triangle, type OGLRenderingContext } from 'ogl';

const SHAFT_VERT = `#version 300 es
in vec2 position,uv;out vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position,0.,1.);}`;

const SHAFT_FRAG = `#version 300 es
precision highp float;in vec2 vUv;out vec4 fragColor;uniform vec2 u_resolution,u_pulsePos,u_pointer;uniform float u_time,u_scrollProgress,u_darkMix,u_pulseProgress,u_kicker,u_charge,u_isMobile;const vec3 dV=vec3(.012,.02,.039),dM=vec3(.027,.051,.098),dF=vec3(.043,.082,.157),dC=vec3(.302,.51,1.),dI=vec3(.498,.91,1.),dG=vec3(1.,.416,.102),lB=vec3(.933,.941,.925),lM=vec3(.882,.902,.894),lF=vec3(.82,.856,.908),lC=vec3(.114,.31,.878),lS=vec3(.42,.50,.63),lG=vec3(.784,.263,.024);vec2 gu,gp;float gi,gt,gr,gce,gmu,gf;vec3 gD,gL;float di(float s){if(s<.16)return mix(.92,.64,smoothstep(.04,.16,s));if(s<.34)return mix(.64,.72,smoothstep(.18,.34,s));if(s<.5)return mix(.72,.8,smoothstep(.36,.5,s));if(s<.64)return mix(.8,.62,smoothstep(.52,.64,s));if(s<.84)return mix(.62,.34,smoothstep(.66,.78,s));return mix(.34,1.,smoothstep(.84,.96,s));}float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float ml(vec2 p,float sc,float rs,float da,float t,float th){vec2 q=p*sc;q.y-=t*rs;vec2 c=floor(q),f=fract(q);float sd=h2(c);if(sd<th)return 0.;float ph=h2(c+vec2(17.1,43.7))*6.2831853,r=h2(c+vec2(9.3,27.9));vec2 o=vec2(.22+.56*fract(sd*13.7),.2+.6*r)+vec2(sin(t*(.35+.25*r)+ph),cos(t*(.22+.18*sd)+ph*.7)*.45)*da;float d=length(f-o),rad=mix(.008,.015,r);return(1.-smoothstep(0.,rad,d)+exp(-d*d/max(rad*rad*2.2,15e-5))*.22)*(.52+.48*sin(t*(.9+r*1.4)+ph));}void ep(vec2 ct,float a,vec2 hs,vec2 fk,float rw,vec2 sr,float sx,vec3 ig,vec3 d0,vec3 d1,vec4 dso,vec4 dr,vec3 l0,vec3 l1,vec4 lso,vec3 lh,float lhk,vec3 ll,vec2 llm){float ca=cos(a),sa=sin(a);mat2 rm=mat2(ca,-sa,sa,ca);vec2 lc=rm*(gp-ct),q=abs(lc)-hs+.006;float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.006,fw=max(fwidth(d),gf),mk=1.-smoothstep(-fw*fk.x,fw*fk.y,d),lmBoost=u_isMobile*(1.-u_darkMix),rwm=fw*rw*mix(1.,mix(.86,1.35,1.-u_darkMix),u_isMobile),rn=(1.-smoothstep(rwm*.45,rwm*1.45,abs(d)))*gr*mix(1.,gmu*1.25,u_isMobile)*mix(clamp(smoothstep(.46,.64,gu.x)+smoothstep(.28,.44,gu.y)*.65,0.,1.),1.,u_isMobile),sp=clamp(dot(normalize(lc+1e-4),rm*vec2(-.6,.8))*.5+.5,0.,1.),sh=smoothstep(sr.x,sr.y,lc.y+lc.x*sx),ub=smoothstep(-.04,0.,d)*mk*gmu*u_isMobile;gD=mix(gD,mix(d0,d1,dso.x+dso.y*sh),mk*dso.z*(dso.w+(1.-dso.w)*gi));if(ig.x>0.)gD+=mix(dC,dI,ig.z)*smoothstep(-ig.x,0.,d)*mk*ig.y*gce*gi;gD+=mix(dC,dI,dr.x+dr.y*sp)*rn*(dr.z+dr.w*sp)*gce*gi+mix(dC,dI,.5)*ub*.045*gce*gi;gL=mix(gL,mix(l0,l1,lso.x+lso.y*sh),mk*lso.z*(lso.w+(1.-lso.w)*gi)*(1.+.58*lmBoost));float lrk=1.+.85*lmBoost;gL=mix(gL,lh,min(1.,rn*sp*lhk*gce*lrk));gL=mix(gL,ll,min(1.,rn*mix(1.-sp,.18+.24*sp,llm.y)*llm.x*gce*lrk));gL=mix(gL,vec3(1.),smoothstep(-.035,0.,d)*mk*gmu*u_isMobile*.2*gce);}void main(){gu=clamp(vUv,0.,1.);gf=1./max(u_resolution.y,1.);float as=u_resolution.x*gf,sc=u_scrollProgress;gp=vec2((gu.x-.5)*as,gu.y-.5);gi=di(sc);gt=u_time;gmu=smoothstep(0.24,0.44,gu.y);vec2 ca=mix(vec2(.72,.52),vec2(.5,.66),u_isMobile),cp=vec2((ca.x-.5)*as,ca.y-.5),pt=u_pointer*(1.-u_isMobile);gr=smoothstep(.24,.52,length(gp-cp));float lc=mix(smoothstep(.04,.56,gu.x),1.,u_isMobile*.82);gce=mix(.32,1.,lc);gD=mix(dV,dM*.8,clamp(.42*(1.-gu.y)+.58*gu.x,0.,1.)*.7+.12);gL=mix(lB,lM,smoothstep(0.,1.,gu.x*.75+(1.-gu.y)*.35)*.65);vec2 ul=gu-vec2(.08,.92);float uL=exp(-dot(ul,ul)*2.1);gD+=vec3(.01,.018,.038)*uL;gL+=vec3(.022,.024,.02)*uL;ep(vec2(mix(.32,.20,u_isMobile)*as,mix(-.08,.12,u_isMobile))+pt*.018+vec2(0.,sc*.18-.04*sin(gt*.16)),-.27925,mix(vec2(.95,.62),vec2(.32,.26),u_isMobile),vec2(.8,1.4),1.35,vec2(-.65,.72),-.32,vec3(0.),dV,dM,vec4(.52,.36,.68,.65),vec4(0.,.45,.14,.24),lM,lF,vec4(0.,.45,.58,.7),vec3(.985,.99,.982),.52,lS,vec2(.38,0.));ep(vec2(mix(.56,.62,u_isMobile)*as,mix(.24,.26,u_isMobile))+pt*.036+vec2(-.02*cos(gt*.14),sc*.36-.1),.41888,mix(vec2(.68,.54),vec2(.28,.22),u_isMobile),vec2(.7,1.2),1.25,vec2(-.55,.65),.25,vec3(.22,.055,0.),dM,dF,vec4(.44,.42,.58,.62),vec4(.35,.5,.2,.34),lM,lF,vec4(.58,.32,.62,.68),vec3(.992,.996,1.),.68,lC,vec2(1.));ep(cp+vec2(mix(.24,.10,u_isMobile),mix(-.18,-.04,u_isMobile))+pt*.056+vec2(0.,sc*.54-.16),-.13963,mix(vec2(.46,.36),vec2(.22,.17),u_isMobile),vec2(.6,1.1),1.2,vec2(-.4,.48),-.45,vec3(.08,.08,.28),dM*.92,dF*1.1,vec4(0.,1.,.5,.68),vec4(.45,.55,.28,.42),lF,vec3(.962,.974,.986),vec4(0.,.62,.54,.72),vec3(1.),.72,lC,vec2(.38,0.));vec2 pRel=gp-cp;float ph1=1.-smoothstep(gf*.7,gf*1.6,abs(dot(pRel,vec2(.52,.854)))),ph2=1.-smoothstep(gf*.7,gf*1.6,abs(dot(pRel,vec2(-.38,.925)))),phm=max(ph1,ph2)*gr*mix(lc,gmu,u_isMobile)*gi;gD+=dI*phm*.055*gce;gL=mix(gL,lC,clamp(phm*mix(.075,.14,u_isMobile)*gce,0.,.18));vec2 bo=mix(vec2(-.08,1.15),vec2(.5,.96),u_isMobile),ta=ca-bo,bd=normalize(vec2(ta.x*as,ta.y)),fb=vec2((gu.x-bo.x)*as,gu.y-bo.y);float ba=dot(fb,bd),bx=fb.x*bd.y-fb.y*bd.x,dr=sin(gt*.34)*.032,bs=max(.14,.14+max(ba,0.)*mix(.22,.12,u_isMobile)),bw=(bx-dr)/bs,bxr=(bx+.08-dr*.6)/.075,bf=smoothstep(-.05,.55,ba)*(1.-smoothstep(1.15,2.25,ba)),kb=exp(-bw*bw*1.65)*bf*(.88+.12*sin(gt*.58+.6))*gi,sr=exp(-bxr*bxr*2.4)*bf*gi;gD+=vec3(.42,.62,.98)*kb*.075*mix(.42,1.,lc)+mix(dC,dI,.45)*sr*.068*gce;gL=mix(gL+vec3(.038,.042,.048)*kb*mix(.35,1.,lc),vec3(.992,.996,1.),clamp(sr*.16*gce,0.,.2));vec2 qa=gp-cp;float cd=dot(qa,qa),br=(.86+.14*sin(gt*1.65347))*gi,hi=exp(-cd*12.)*br,ho=exp(-cd*3.2)*br;gD+=mix(dC,dI,.34)*hi*(.19+.22*u_charge)+dC*ho*(.055+.048*u_charge)*gce;gL=mix(gL,mix(lF,vec3(.975,.986,1.),.72),clamp(hi*(.34+.18*u_charge),0.,.48));gL=mix(gL,lC,clamp(hi*.06*(.5+u_charge),0.,.1));vec2 cs=(qa+vec2(0.,.3))*vec2(.54,2.55),cq=vec2(qa.x*.62,qa.y+.27);float c2=dot(cs,cs),ks=exp(-(qa.y+.18)*(qa.y+.18)*56.-qa.x*qa.x*28.);gL=gL*(1.-exp(-c2*16.)*.17-exp(-c2*4.2)*.07)+vec3(.32,.58,.98)*exp(-dot(cq,cq)*52.)*.075;gD+=dG*ks*(u_kicker*.22+u_charge*.06);gL=mix(gL,lG,clamp(ks*(u_kicker*.3+u_charge*.08),0.,.32));float m1=ml(gp+pt*.015+vec2(0.,sc*.35),4.6,.065,.045,gt,.72),m2=ml(gp+pt*.032+vec2(1.7,sc*.62),7.4,.105,.035,gt+11.3,.75),m3=ml(gp+pt*.052+vec2(3.1,sc*.9),11.2,.145,.025,gt+23.7,.78);gD+=mix(dC,dI,smoothstep(.2,1.,m2+m3))*(m1*.5+m2*.68+m3*.86)*mix(.24,1.,lc)*gi*.28;if(u_pulseProgress>.001&&u_pulseProgress<.999){float pf=sin(u_pulseProgress*3.14159265),wf=mix(.03,1.58,1.-pow(1.-u_pulseProgress,1.85)),rm=pf*mix(.18,1.,lc);vec2 rv=gp-vec2((u_pulsePos.x-.5)*as,u_pulsePos.y-.5);float rd=length(rv),dw=rd-wf+dot(rv/max(rd,1e-4),vec2(.86,.51))*.045,ar=(dw-.008)/.022,ag=dw/.02,ab=(dw+.008)/.024,ae=(rd-wf*.78)/.014,rR=exp(-ar*ar),rG=exp(-ag*ag),rB=exp(-ab*ab),ec=exp(-ae*ae)*.26;gD+=vec3(rR*.34+ec*.18,rG*.66+ec*.44,rB+ec*.72)*rm*.42;gL=mix(gL,mix(lC,vec3(.95,.99,1.),.32)+vec3(rR*.14,rG*.42,rB*.88)*.12,clamp((max(max(rR,rG),rB)+ec)*rm*.24,0.,.28));}fragColor=vec4(max(mix(gL,gD,u_darkMix)+(h2(gl_FragCoord.xy)-.5)*.003,vec3(0.)),1.);}`;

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
