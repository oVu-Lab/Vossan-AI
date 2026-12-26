import { Geometry, Mesh, Program, Renderer, Triangle, type OGLRenderingContext } from 'ogl';
import type { StageImpactEvent, WxTierCode } from '../stageBridge';

type V2 = [number, number];
type V3 = [number, number, number];

const FULL_VERT = `#version 300 es
in vec2 position,uv;out vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position,0.,1.);}`;

const FX_FRAG = `#version 300 es
precision highp float;in vec2 vUv;out vec4 fragColor;
uniform vec2 u_resolution,uSO,uST,uKO;uniform float uSP,uKP,uIF;uniform vec3 uSC,uKC,uIC;
const vec3 IC=vec3(.92,.98,1.),CB=vec3(.3,.51,1.),CY=vec3(.5,.91,1.);
vec2 qb(vec2 a,vec2 c,vec2 b,float t){float i=1.-t;return i*i*a+2.*i*t*c+t*t*b;}
float g(float d,float w){float q=d/w;return exp(-q*q);}
void main(){vec2 A=vec2(u_resolution.x/max(u_resolution.y,1.),1.),p=vUv*A;float al=0.;vec3 co=vec3(0.);
if(uSP>.001&&uSP<.999){vec2 a=uSO*A,b=uST*A,dl=b-a;float sp=max(length(dl),1e-4);
vec2 cp=vec2(-dl.y,dl.x)/sp;float bendSign=(dl.x<0.&&dl.y>0.)?1.:(cp.y>=0.?1.:-1.);vec2 c=mix(a,b,.46)+cp*bendSign*min(.022,sp*.038),pv=a;float dC=1e6,tC=0.,pT=0.;
for(int i=1;i<=12;i++){float cT=float(i)/12.;vec2 cu=qb(a,c,b,cT),ba=cu-pv,pa=p-pv;float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-6),0.,1.),d=length(pa-ba*h);if(d<dC){dC=d;tC=mix(pT,cT,h);}pv=cu;pT=cT;}
vec2 tg=2.*(1.-tC)*(c-a)+2.*tC*(b-c),nm=vec2(-tg.y,tg.x)/max(length(tg),1e-5),bp=qb(a,c,b,tC),no=nm*.0048*(1.-.42*uSP);
float hd=smoothstep(0.,.44,uSP),tl=smoothstep(.30,.98,uSP),wt=.38+.62*sin(tC*3.14159265),ef=smoothstep(0.,.18,tC)*(1.-smoothstep(.80,1.,tC)),ev=smoothstep(tl-.14,tl+.04,tC)*(1.-smoothstep(hd-.015,hd+.055,tC))*mix(.34,1.,sin(clamp((tC-tl)/max(hd-tl,.06),0.,1.)*3.14159265))*ef*(1.-smoothstep(.72,1.,uSP)),hc=exp(-(dC/wt)*420.)*ev*mix(.95,1.95,smoothstep(tl,hd,tC)),wg=exp(-(dC/wt)*72.)*ev*.38,rC=exp(-length(p-bp-no)*185.)*ev*.68,rY=exp(-length(p-bp+no)*195.)*ev*.72,lP=smoothstep(0.,.06,uSP)*(1.-smoothstep(.16,.52,uSP)),aP=smoothstep(.32,.58,uSP)*(1.-smoothstep(.66,1.,uSP));
bool ig=uSC.r>.8&&uSC.b<.3;vec3 sC=IC*hc*1.45+mix(ig?mix(CB,uSC,.28):uSC,IC,.22)*wg+mix(CB,uSC,ig?.18:.32)*rC+CY*rY;if(ig)sC+=uSC*exp(-length(p-bp-no*1.3)*235.)*ev*.92;
if(lP>.001){float rA=length(p-a),l1=exp(-rA*110.)*lP,l2=exp(-rA*48.)*lP*.18;sC+=(ig?mix(vec3(1.,.92,.74),uSC,.24):mix(vec3(.96,.995,1.),CY,.22))*(l1*.62+l2);al=max(al,clamp((l1+l2)*.6,0.,.72));}
if(aP>.001){vec2 corePt=mix(a,b,.562),tb=p-corePt,ab=abs(tb);float rB=length(tb),fl=(exp(-rB*88.)*.72+(exp(-ab.y*420.-ab.x*26.)+exp(-ab.x*420.-ab.y*26.))*.85)*aP;sC+=mix(CY,vec3(1.),.68)*fl;if(ig)sC+=uSC*g(rB-.034,.004)*aP*.5;al=max(al,clamp(fl*.82,0.,.88));}
co+=sC;al=max(al,clamp(hc*1.35+wg+max(rC,rY)*.55,0.,1.));}
if(uKP>.001&&uKP<.999){float ds=length(p-uKO*A),rd=mix(.10,.36,1.-pow(1.-uKP,2.2)),rw=mix(.0024,.0009,uKP),fd=(1.-uKP)*smoothstep(0.,.07,uKP),fr=.0022*(1.-.55*uKP),rO=g(ds-rd-fr,max(rw*.82,.0008)),rM=g(ds-rd,max(rw,.0009)),rI=g(ds-rd+fr,max(rw*.85,.0008)),vB=g(ds-rd*.97,max(rw*3.2,.003))*.075,iE=g(ds-rd*.84,max(rw*.56,.0007))*.48;
bool ig=uKC.r>.8&&uKC.b<.3;co+=(ig?uKC*g(ds-rd-fr*1.4,max(rw*.55,.0007))*.92+mix(CB,IC,.72)*rM*.92+CY*rI*.54+CB*vB+mix(CB,CY,.5)*iE*.6:mix(uKC,CB,.4)*rO*.58+mix(uKC,IC,.68)*rM*.95+CY*rI*.6+uKC*vB+mix(CY,IC,.42)*iE*.62)*fd;
al=max(al,clamp((rM*.8+rO*.32+rI*.3+iE*.44+vB*.4)*fd,0.,.84)*.7);}
if(uIF>.001){float f=min(uIF,.34)*mix(.55,1.,smoothstep(.18,.88,length(vUv-.5)*1.45));co+=uIC*f;al=max(al,f);}
fragColor=vec4(co,clamp(al,0.,1.));}`;

const SPARK_VERT = `#version 300 es
in vec2 position,aOrigin,aVel;in float aSeed;uniform float u_time,u_spawnTime,u_aspect,u_intensity;out float vLife,vSeed;out vec2 vLocal;
void main(){float ax=max(u_aspect,.1),ag=u_time-u_spawnTime-fract(aSeed*7.31)*.055,ld=.32+aSeed*.36,p=clamp(ag/ld,0.,1.);vLife=ag>=0.&&ag<ld?(1.-p*p)*u_intensity:0.;vSeed=aSeed;vLocal=vec2(position.x*2.,position.y);vec2 v=aVel*(1.-p*.42),ct=aOrigin+vec2(v.x/ax,v.y)*max(ag,0.)+vec2(0.,-.14*max(ag,0.)*max(ag,0.));float s=max(length(v),.001);vec2 dr=v/s,o=dr*(position.x*(.018+s*.17)*(1.-p*.35))+vec2(-dr.y,dr.x)*(position.y*(.0026+aSeed*.0028)*(1.-p*.36));gl_Position=vec4((ct+vec2(o.x/ax,o.y))*2.-1.,0.,1.);}`;

const SPARK_FRAG = `#version 300 es
precision highp float;in float vLife,vSeed;in vec2 vLocal;out vec4 fragColor;uniform vec3 u_color;
void main(){if(vLife<=.005)discard;float u=clamp(vLocal.x*.5+.5,.001,.999),y=abs(vLocal.y),taper=smoothstep(0.,.78,u)*(1.-smoothstep(.86,1.,u)),q1=y/max(taper*1.12,.03),q2=y/max(taper*.30,.02),au=exp(-q1*q1*2.6)*taper,nd=exp(-q2*q2*6.2)*smoothstep(.15,.85,u)*(1.-smoothstep(.9,1.,u)),tail=pow(u,1.8),a=(au*.48*tail+nd*.96)*vLife;if(a<=.004)discard;vec3 baseCol=mix(vec3(.5,.91,1.),u_color,step(.45,vSeed)),headCol=mix(baseCol,vec3(1.,.98,.92),smoothstep(.55,.92,u)*nd);fragColor=vec4(headCol*(au*.58*tail+nd*1.45)*vLife,clamp(a*.92,0.,1.));}`;

const toneRgb = (tone: StageImpactEvent['tone']): V3 =>
  tone === 'ignite' ? [1, 0.42, 0.1] : tone === 'ice' ? [0.5, 0.91, 1] : [0.3, 0.51, 1];

const hash = (x: number, k: number) => {
  const s = Math.sin(x) * k;
  return s - Math.floor(s);
};

const isAlive = (now: number, start: number, dur: number) => now >= start && now - start < dur;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const SLASH_DUR = 0.28;
const SHOCK_DUR = 0.54;
const SPARK_DUR = 0.54;
const IMPACT_DUR = 0.034;
const IMPACT_COOLDOWN = 1.5;
const MAX_CAP = 128;
const LOBES = [0, 2.18, 4.02];

export interface ImpactOverlayHandle {
  renderAt: (seconds: number) => void;
  pushEvent: (event: StageImpactEvent, nowSeconds: number) => void;
  resize: (width: number, height: number, dpr: number) => void;
  hasActiveEffects: (nowSeconds: number) => boolean;
  setQuality: (tier: WxTierCode, maxSparks: number, reducedMotion: boolean) => void;
  dispose: () => void;
}

export function createImpactOverlayController(canvas: HTMLCanvasElement): ImpactOverlayHandle | null {
  let renderer: Renderer | null = null;
  let gl: OGLRenderingContext | null = null;
  try {
    renderer = new Renderer({
      canvas,
      webgl: 2,
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'default',
      preserveDrawingBuffer: true,
    });
    gl = renderer.gl;
  } catch {
    return null;
  }

  let disposed = false;
  let reducedMotion = false;
  let maxSparks = 96;
  let cssW = 1;
  let cssH = 1;

  let slashStart = -10;
  let shockStart = -10;
  let impactStart = -10;
  let lastImpact = -10;
  let sparkStart = -10;
  let sparkIntensity = 1;

  const mkProg = (vertex: string, fragment: string, uniforms: Record<string, { value: unknown }>) =>
    new Program(gl!, { vertex, fragment, uniforms, depthTest: false, depthWrite: false, transparent: true });

  const fxUniforms = {
    u_resolution: { value: [1, 1] as V2 },
    uSO: { value: [0.76, 0.34] as V2 },
    uST: { value: [0.68, 0.62] as V2 },
    uSP: { value: 0 },
    uSC: { value: toneRgb('ice') },
    uKO: { value: [0.72, 0.52] as V2 },
    uKP: { value: 0 },
    uKC: { value: toneRgb('cobalt') },
    uIF: { value: 0 },
    uIC: { value: toneRgb('cobalt') },
  };
  const fxQuad = new Triangle(gl);
  const fxMesh = new Mesh(gl, { geometry: fxQuad, program: mkProg(FULL_VERT, FX_FRAG, fxUniforms) });

  const origins = new Float32Array(MAX_CAP * 2);
  const vels = new Float32Array(MAX_CAP * 2);
  const seeds = new Float32Array(MAX_CAP);

  const seedSparks = (ox: number, oy: number, baseAngle: number, sb: number) => {
    const cx = clamp(ox, 0.04, 0.94),
      cy = clamp(oy, 0.06, 0.94),
      ax = Math.max(0.45, cssW / cssH),
      rot = baseAngle + hash(sb * 3.17, 91.713) * 6.283;
    for (let i = 0; i < MAX_CAP; i++) {
      const k = i + 1,
        r1 = hash(k * 12.9898 + sb * 78.233, 43758.5453),
        r2 = hash(k * 39.3468 + sb * 11.135, 24634.6345),
        a = i % 10 < 7 ? rot + LOBES[i % 3] + (r1 - 0.5) * 1.15 : r1 * 6.283,
        sp = 0.14 + Math.pow(r2, 1.7) * 0.85,
        rd = 0.068 + (r1 + r2) * 0.052,
        ca = Math.cos(a),
        sa = Math.sin(a),
        px = clamp(cx + (ca * rd) / ax, 0.04, 0.94),
        py = clamp(cy + sa * rd, 0.06, 0.94),
        dx = (ca * sp * 0.3) / ax,
        dy = sa * sp * 0.3,
        f = Math.min(
          1,
          dx > 0 ? (0.94 - px) / dx : dx < 0 ? (0.04 - px) / dx : 1,
          dy > 0 ? (0.94 - py) / dy : dy < 0 ? (0.06 - py) / dy : 1,
        );
      origins[i * 2] = px;
      origins[i * 2 + 1] = py;
      vels[i * 2] = ca * sp * f;
      vels[i * 2 + 1] = sa * sp * f;
      seeds[i] = hash(k * 73.156 + sb * 52.891, 19283.4712);
    }
  };
  seedSparks(0.72, 0.52, 0.9, 1);

  const sparkGeo = new Geometry(gl, {
    position: { size: 2, data: new Float32Array([-0.5, -1, 0.5, -1, 0.5, 1, -0.5, -1, 0.5, 1, -0.5, 1]) },
    aOrigin: { instanced: 1, size: 2, data: origins },
    aVel: { instanced: 1, size: 2, data: vels },
    aSeed: { instanced: 1, size: 1, data: seeds },
  });
  const sparkUniforms = {
    u_time: { value: 0 },
    u_spawnTime: { value: -10 },
    u_aspect: { value: 1.6 },
    u_intensity: { value: 1 },
    u_color: { value: toneRgb('ice') },
  };
  const sparkMesh = new Mesh(gl, { geometry: sparkGeo, program: mkProg(SPARK_VERT, SPARK_FRAG, sparkUniforms) });

  const hasActive = (now: number) =>
    !reducedMotion &&
    (isAlive(now, slashStart, SLASH_DUR) ||
      isAlive(now, shockStart, SHOCK_DUR) ||
      isAlive(now, impactStart, IMPACT_DUR) ||
      (maxSparks > 0 && isAlive(now, sparkStart, SPARK_DUR)));

  return {
    renderAt(seconds: number) {
      if (disposed || !gl || !renderer) return;
      const gr = gl.renderer;
      gr.bindFramebuffer({ target: gl.FRAMEBUFFER });
      gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
      gr.disable(gl.SCISSOR_TEST);
      gr.disable(gl.DEPTH_TEST);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (!hasActive(seconds)) return;

      gr.enable(gl.BLEND);
      gr.setBlendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      fxUniforms.u_resolution.value[0] = cssW;
      fxUniforms.u_resolution.value[1] = cssH;
      fxUniforms.uSP.value = isAlive(seconds, slashStart, SLASH_DUR) ? (seconds - slashStart) / SLASH_DUR : 0;
      fxUniforms.uKP.value = isAlive(seconds, shockStart, SHOCK_DUR) ? (seconds - shockStart) / SHOCK_DUR : 0;
      fxUniforms.uIF.value = isAlive(seconds, impactStart, IMPACT_DUR)
        ? (1 - (seconds - impactStart) / IMPACT_DUR) * 0.10
        : 0;
      fxMesh.draw({ camera: undefined });

      if (maxSparks > 0 && isAlive(seconds, sparkStart, SPARK_DUR)) {
        sparkUniforms.u_time.value = seconds;
        sparkUniforms.u_spawnTime.value = sparkStart;
        sparkUniforms.u_aspect.value = cssW / cssH;
        sparkUniforms.u_intensity.value = sparkIntensity;
        sparkGeo.instancedCount = Math.min(maxSparks, 56);
        sparkMesh.draw({ camera: undefined });
      }
    },
    pushEvent(event: StageImpactEvent, now: number) {
      if (disposed || reducedMotion) return;
      const color = toneRgb(event.tone);
      const ox = event.originX ?? 0.72;
      const oy = event.originY ?? 0.52;
      const k = event.kind;
      let sx = ox;
      let sy = oy;

      if (k === 'slash') {
        slashStart = now;
        fxUniforms.uSO.value[0] = ox;
        fxUniforms.uSO.value[1] = oy;
        const ang = event.angle ?? -0.58;
        sx = typeof event.targetX === 'number' ? event.targetX : ox + Math.cos(ang) * 0.28;
        sy = typeof event.targetY === 'number' ? event.targetY : oy + Math.sin(ang) * 0.28;
        fxUniforms.uST.value[0] = sx;
        fxUniforms.uST.value[1] = sy;
        fxUniforms.uSC.value = color;
      } else if (k === 'shockwave') {
        shockStart = now;
        fxUniforms.uKO.value[0] = ox;
        fxUniforms.uKO.value[1] = oy;
        fxUniforms.uKC.value = color;
      } else if (k === 'impact' && (now - lastImpact >= IMPACT_COOLDOWN || now < lastImpact)) {
        impactStart = lastImpact = now;
        fxUniforms.uIC.value = color;
      }

      if ((k === 'sparks' || k === 'slash' || k === 'shockwave') && maxSparks > 0 && gl) {
        const bx = k === 'slash' && typeof event.targetX === 'number' ? ox * 0.44 + sx * 0.56 : sx;
        const by = k === 'slash' && typeof event.targetY === 'number' ? oy * 0.44 + sy * 0.56 : sy;
        seedSparks(bx, by, event.angle ?? 0.65, now * 13.7 + 1);
        const attrs = sparkGeo.attributes;
        attrs.aOrigin.needsUpdate = attrs.aVel.needsUpdate = attrs.aSeed.needsUpdate = true;
        sparkStart = now;
        sparkUniforms.u_color.value = color;
        sparkIntensity = Math.min(1, event.intensity ?? 0.9);
      }
    },
    resize(w: number, h: number, nextDpr: number) {
      if (disposed || !renderer) return;
      cssW = Math.max(1, w);
      cssH = Math.max(1, h);
      renderer.dpr = Math.max(0.5, nextDpr);
      renderer.setSize(cssW, cssH);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
    },
    hasActiveEffects: hasActive,
    setQuality(_tier: WxTierCode, nextMaxSparks: number, nextReduced: boolean) {
      maxSparks = clamp(nextMaxSparks, 0, MAX_CAP);
      reducedMotion = nextReduced;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const o of [fxQuad, fxMesh.program, sparkGeo, sparkMesh.program]) {
        (o as { remove?: () => void }).remove?.();
      }
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      renderer = gl = null;
    },
  };
}
