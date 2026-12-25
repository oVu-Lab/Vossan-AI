import { Mesh, Program, RenderTarget, Triangle, type OGLRenderingContext } from 'ogl';
import { detectHdrCaps, type HdrCaps } from './hdrCaps';

const FULLSCREEN_VERT = `#version 300 es
in vec2 position;
in vec2 uv;
out vec2 vUv;
void main(){vUv=uv;gl_Position=vec4(position,0.0,1.0);}
`;

const BRIGHT_PASS_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D tMap;
uniform float u_threshold;
uniform float u_knee;
void main(){
vec3 c=texture(tMap,vUv).rgb;
float lum=max(c.r,max(c.g,c.b));
float soft=clamp(lum-u_threshold+u_knee,0.0,2.0*u_knee);
soft=soft*soft/max(4.0*u_knee,1e-4);
float contrib=max(soft,lum-u_threshold)/max(lum,1e-4);
fragColor=vec4(c*max(contrib,0.0),1.0);
}
`;

const KAWASE_DOWN_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D tMap;
uniform vec2 u_texelSize;
uniform float u_offset;
void main(){
vec2 o=u_texelSize*u_offset;
vec3 sum=texture(tMap,vUv).rgb*4.0;
sum+=texture(tMap,vUv-o).rgb;
sum+=texture(tMap,vUv+o).rgb;
sum+=texture(tMap,vUv+vec2(o.x,-o.y)).rgb;
sum+=texture(tMap,vUv+vec2(-o.x,o.y)).rgb;
fragColor=vec4(sum*0.125,1.0);
}
`;

const KAWASE_UP_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D tMap;
uniform vec2 u_texelSize;
uniform float u_offset;
void main(){
vec2 o=u_texelSize*u_offset;
vec3 sum=texture(tMap,vUv+vec2(-o.x*2.0,0.0)).rgb;
sum+=texture(tMap,vUv+vec2(-o.x,o.y)).rgb*2.0;
sum+=texture(tMap,vUv+vec2(0.0,o.y*2.0)).rgb;
sum+=texture(tMap,vUv+vec2(o.x,o.y)).rgb*2.0;
sum+=texture(tMap,vUv+vec2(o.x*2.0,0.0)).rgb;
sum+=texture(tMap,vUv+vec2(o.x,-o.y)).rgb*2.0;
sum+=texture(tMap,vUv+vec2(0.0,-o.y*2.0)).rgb;
sum+=texture(tMap,vUv+vec2(-o.x,-o.y)).rgb*2.0;
fragColor=vec4(sum/12.0,1.0);
}
`;

const STREAK_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D tMap;
uniform vec2 u_texelSize;
void main(){
vec2 stepX=vec2(u_texelSize.x*2.5,0.0);
vec3 sum=texture(tMap,vUv).rgb*0.28;
sum+=(texture(tMap,vUv+stepX).rgb+texture(tMap,vUv-stepX).rgb)*0.20;
sum+=(texture(tMap,vUv+stepX*2.0).rgb+texture(tMap,vUv-stepX*2.0).rgb)*0.11;
sum+=(texture(tMap,vUv+stepX*3.5).rgb+texture(tMap,vUv-stepX*3.5).rgb)*0.05;
fragColor=vec4(sum*vec3(0.68,0.86,1.15),1.0);
}
`;

const COMPOSITE_FRAG = `#version 300 es
precision highp float;in vec2 vUv;out vec4 fragColor;uniform sampler2D tScene,tBloom,tStreak;uniform vec2 u_resolution;uniform float u_bloomStrength,u_streakStrength,u_useChromatic,u_darkMix,u_highContrast,u_time;uniform vec4 u_contrastRects[8];uniform int u_contrastCount;vec3 acesFilm(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}float grain(vec2 c){return fract(sin(dot(c,vec2(12.9898,78.233)))*43758.5453)-.5;}float contrastMask(vec2 uv){vec2 f=28./max(u_resolution,vec2(1.));float m=0.;for(int i=0;i<8;i++){if(i>=u_contrastCount)break;vec4 r=u_contrastRects[i];float x=smoothstep(r.x-f.x,r.x+f.x*.25,uv.x)*(1.-smoothstep(r.z-f.x*.25,r.z+f.x,uv.x));float y=smoothstep(r.y-f.y,r.y+f.y*.25,uv.y)*(1.-smoothstep(r.w-f.y*.25,r.w+f.y,uv.y));m=max(m,x*y);}return m;}vec3 fxaa(vec2 uv){vec2 t=1./max(u_resolution,vec2(1.));vec3 c=texture(tScene,uv).rgb,n=texture(tScene,uv+vec2(0.,t.y)).rgb,s=texture(tScene,uv-vec2(0.,t.y)).rgb,e=texture(tScene,uv+vec2(t.x,0.)).rgb,w=texture(tScene,uv-vec2(t.x,0.)).rgb,lw=vec3(.299,.587,.114);float lc=dot(c,lw),ln=dot(n,lw),ls=dot(s,lw),le=dot(e,lw),ll=dot(w,lw),r=max(lc,max(max(ln,ls),max(le,ll)))-min(lc,min(min(ln,ls),min(le,ll)));if(r<.055)return c;vec2 g=vec2(abs(ln-ls)+abs(ln+ls-2.*lc),abs(le-ll)+abs(le+ll-2.*lc));vec3 o=g.x>g.y?(e+w)*.5:(g.y>g.x?(n+s)*.5:(n+s+e+w)*.25);return mix(c,o,clamp((r-.055)/max(r,.055),0.,1.)*.62);}void main(){vec2 ct=vUv-.5;float ed=dot(ct,ct);vec2 ca=ct*(1.25/max(u_resolution.x,1.))*(ed*3.2)*u_useChromatic;vec3 sc=fxaa(vUv);if(u_useChromatic>.5){float cm=smoothstep(.02,.25,ed);sc.r=mix(sc.r,texture(tScene,vUv+ca).r,cm);sc.b=mix(sc.b,texture(tScene,vUv-ca).b,cm);}float gd=contrastMask(vUv),ba=(1.-gd)*(1.-u_highContrast*.85);vec3 hdr=sc+texture(tBloom,vUv).rgb*u_bloomStrength*ba+texture(tStreak,vUv).rgb*u_streakStrength*ba;vec3 col=mix(mix(hdr,acesFilm(hdr),.22),acesFilm(hdr*1.12),u_darkMix);float dg=gd*(.72+.28*u_highContrast),lg=gd*(.58+.36*u_highContrast);col=mix(mix(col,mix(col,vec3(.9333,.9412,.9255),.65),lg),mix(col,min(col,vec3(.0196,.0275,.0431)*1.45),dg),u_darkMix);float vg=1.-smoothstep(.32,.96,ed*1.55);col*=mix(mix(.96,1.,vg),mix(.76,1.,vg),u_darkMix);col+=grain(gl_FragCoord.xy+fract(u_time)*17.)*mix(.004,.014,u_darkMix);fragColor=vec4(clamp(col,0.,1.),1.);}`;

export interface PostChainOptions {
  width: number;
  height: number;
  bloomLevels: number;
  useAnamorphicStreak: boolean;
  useChromatic: boolean;
}

export interface PostChain {
  caps: HdrCaps;
  sceneTarget: RenderTarget;
  bloomPasses: number;
  resize: (width: number, height: number, bloomLevels: number, useAnamorphicStreak: boolean, useChromatic: boolean) => void;
  render: (params: {
    darkMix: number;
    highContrast: boolean;
    time: number;
    contrastRects: Float32Array;
    contrastCount: number;
    bloomBoost?: number;
  }) => void;
  dispose: () => void;
}

function disposeTarget(gl: OGLRenderingContext, target: RenderTarget): void {
  gl.renderer.bindFramebuffer({ target: gl.FRAMEBUFFER });
  if (target.texture?.texture) gl.deleteTexture(target.texture.texture);
  if (target.depthBuffer) gl.deleteRenderbuffer(target.depthBuffer);
  if (target.buffer) gl.deleteFramebuffer(target.buffer);
}

function removeSafely(obj: unknown): void {
  if (obj && typeof obj === 'object' && 'remove' in obj && typeof (obj as { remove?: unknown }).remove === 'function') {
    (obj as { remove: () => void }).remove();
  }
}

export function createPostChain(gl: OGLRenderingContext, opts: PostChainOptions): PostChain {
  const caps = detectHdrCaps(gl as unknown as WebGL2RenderingContext);
  const quad = new Triangle(gl);

  let width = Math.max(1, Math.round(opts.width));
  let height = Math.max(1, Math.round(opts.height));
  let bloomLevels = Math.max(0, Math.min(5, opts.bloomLevels));
  let useStreak = opts.useAnamorphicStreak;
  let useChromatic = opts.useChromatic;

  const makeTarget = (w: number, h: number, withDepth: boolean): RenderTarget =>
    new RenderTarget(gl, {
      width: Math.max(1, Math.round(w)),
      height: Math.max(1, Math.round(h)),
      internalFormat: caps.internalFormat,
      format: gl.RGBA,
      type: caps.type,
      minFilter: caps.filter,
      magFilter: caps.filter,
      depth: withDepth,
      stencil: false,
      unpackAlignment: 4,
    });

  let sceneTarget = makeTarget(width, height, true);
  let emptyBlackTarget = makeTarget(2, 2, false);
  gl.renderer.bindFramebuffer(emptyBlackTarget);
  gl.viewport(0, 0, 2, 2);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.renderer.bindFramebuffer({ target: gl.FRAMEBUFFER });

  let brightTarget: RenderTarget | null = null;
  let downTargets: RenderTarget[] = [];
  let upTargets: RenderTarget[] = [];
  let streakTarget: RenderTarget | null = null;

  const rebuildPyramid = () => {
    if (brightTarget) disposeTarget(gl, brightTarget);
    for (const t of downTargets) disposeTarget(gl, t);
    for (const t of upTargets) disposeTarget(gl, t);
    if (streakTarget) disposeTarget(gl, streakTarget);
    brightTarget = null;
    downTargets = [];
    upTargets = [];
    streakTarget = null;

    if (bloomLevels <= 0) return;

    // 3-level mobile pyramid starts at 1/4 res (1/4 -> 1/8 -> 1/16); desktop/T3 starts at 1/2
    const startDiv = bloomLevels === 3 ? 4 : 2;
    let cw = Math.max(1, Math.round(width / startDiv));
    let ch = Math.max(1, Math.round(height / startDiv));
    brightTarget = makeTarget(cw, ch, false);

    for (let i = 0; i < bloomLevels; i++) {
      downTargets.push(makeTarget(cw, ch, false));
      if (i < bloomLevels - 1) {
        cw = Math.max(1, Math.round(cw * 0.5));
        ch = Math.max(1, Math.round(ch * 0.5));
      }
    }
    for (let i = bloomLevels - 2; i >= 0; i--) {
      upTargets.push(makeTarget(downTargets[i].width, downTargets[i].height, false));
    }
    if (useStreak) {
      streakTarget = makeTarget(Math.max(1, Math.round(width * 0.25)), Math.max(1, Math.round(height * 0.25)), false);
    }
  };

  rebuildPyramid();

  const brightUniforms = {
    tMap: { value: sceneTarget.texture },
    u_threshold: { value: caps.bloomThreshold.dark },
    u_knee: { value: 0.22 },
  };
  const brightMesh = new Mesh(gl, {
    geometry: quad,
    program: new Program(gl, {
      vertex: FULLSCREEN_VERT,
      fragment: BRIGHT_PASS_FRAG,
      uniforms: brightUniforms,
      depthTest: false,
      depthWrite: false,
    }),
  });

  const downUniforms = {
    tMap: { value: sceneTarget.texture },
    u_texelSize: { value: [1, 1] as [number, number] },
    u_offset: { value: 1.5 },
  };
  const downMesh = new Mesh(gl, {
    geometry: quad,
    program: new Program(gl, {
      vertex: FULLSCREEN_VERT,
      fragment: KAWASE_DOWN_FRAG,
      uniforms: downUniforms,
      depthTest: false,
      depthWrite: false,
    }),
  });

  const upUniforms = {
    tMap: { value: sceneTarget.texture },
    u_texelSize: { value: [1, 1] as [number, number] },
    u_offset: { value: 1.35 },
  };
  const upMesh = new Mesh(gl, {
    geometry: quad,
    program: new Program(gl, {
      vertex: FULLSCREEN_VERT,
      fragment: KAWASE_UP_FRAG,
      uniforms: upUniforms,
      depthTest: false,
      depthWrite: false,
    }),
  });

  const streakUniforms = {
    tMap: { value: sceneTarget.texture },
    u_texelSize: { value: [1, 1] as [number, number] },
  };
  const streakMesh = new Mesh(gl, {
    geometry: quad,
    program: new Program(gl, {
      vertex: FULLSCREEN_VERT,
      fragment: STREAK_FRAG,
      uniforms: streakUniforms,
      depthTest: false,
      depthWrite: false,
    }),
  });

  const compositeUniforms = {
    tScene: { value: sceneTarget.texture },
    tBloom: { value: emptyBlackTarget.texture },
    tStreak: { value: emptyBlackTarget.texture },
    u_resolution: { value: [width, height] as [number, number] },
    u_bloomStrength: { value: 0 },
    u_streakStrength: { value: 0 },
    u_useChromatic: { value: useChromatic ? 1 : 0 },
    u_darkMix: { value: 1 },
    u_highContrast: { value: 0 },
    u_time: { value: 0 },
    u_contrastRects: { value: new Float32Array(32) },
    u_contrastCount: { value: 0 },
  };
  const compositeMesh = new Mesh(gl, {
    geometry: quad,
    program: new Program(gl, {
      vertex: FULLSCREEN_VERT,
      fragment: COMPOSITE_FRAG,
      uniforms: compositeUniforms,
      depthTest: false,
      depthWrite: false,
    }),
  });

  const drawFullscreen = (mesh: Mesh, target: RenderTarget | null) => {
    if (target) {
      gl.renderer.bindFramebuffer(target);
      gl.viewport(0, 0, target.width, target.height);
    } else {
      gl.renderer.bindFramebuffer({ target: gl.FRAMEBUFFER });
      gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    }
    gl.renderer.disable(gl.SCISSOR_TEST);
    gl.renderer.disable(gl.DEPTH_TEST);
    mesh.draw({ camera: undefined });
  };

  const chain: PostChain = {
    caps,
    sceneTarget,
    bloomPasses: bloomLevels,
    resize(nextW, nextH, nextLevels, nextStreak, nextChromatic) {
      const clampedW = Math.max(1, Math.round(nextW));
      const clampedH = Math.max(1, Math.round(nextH));
      const clampedLevels = Math.max(0, Math.min(5, nextLevels));
      if (
        clampedW === width &&
        clampedH === height &&
        clampedLevels === bloomLevels &&
        nextStreak === useStreak &&
        nextChromatic === useChromatic
      ) {
        return;
      }
      width = clampedW;
      height = clampedH;
      bloomLevels = clampedLevels;
      useStreak = nextStreak;
      useChromatic = nextChromatic;
      chain.bloomPasses = bloomLevels;

      disposeTarget(gl, sceneTarget);
      sceneTarget = makeTarget(width, height, true);
      chain.sceneTarget = sceneTarget;
      compositeUniforms.tScene.value = sceneTarget.texture;
      compositeUniforms.u_resolution.value[0] = width;
      compositeUniforms.u_resolution.value[1] = height;
      compositeUniforms.u_useChromatic.value = useChromatic ? 1 : 0;
      rebuildPyramid();
    },
    render(params) {
      let bloomTex = emptyBlackTarget.texture;
      let streakTex = emptyBlackTarget.texture;

      if (bloomLevels > 0 && brightTarget && downTargets.length > 0) {
        const threshold =
          caps.bloomThreshold.light +
          (caps.bloomThreshold.dark - caps.bloomThreshold.light) * params.darkMix;
        brightUniforms.tMap.value = sceneTarget.texture;
        brightUniforms.u_threshold.value = threshold;
        drawFullscreen(brightMesh, brightTarget);

        // Downsample pyramid
        let prev = brightTarget;
        for (let i = 0; i < downTargets.length; i++) {
          const dst = downTargets[i];
          downUniforms.tMap.value = prev.texture;
          downUniforms.u_texelSize.value[0] = 1 / Math.max(1, prev.width);
          downUniforms.u_texelSize.value[1] = 1 / Math.max(1, prev.height);
          downUniforms.u_offset.value = 1.2 + i * 0.35;
          drawFullscreen(downMesh, dst);
          prev = dst;
        }

        // Upsample pyramid
        for (let i = 0; i < upTargets.length; i++) {
          const dst = upTargets[i];
          upUniforms.tMap.value = prev.texture;
          upUniforms.u_texelSize.value[0] = 1 / Math.max(1, prev.width);
          upUniforms.u_texelSize.value[1] = 1 / Math.max(1, prev.height);
          upUniforms.u_offset.value = 1.15;
          drawFullscreen(upMesh, dst);
          prev = dst;
        }

        bloomTex = prev.texture;

        if (useStreak && streakTarget) {
          streakUniforms.tMap.value = brightTarget.texture;
          streakUniforms.u_texelSize.value[0] = 1 / Math.max(1, brightTarget.width);
          streakUniforms.u_texelSize.value[1] = 1 / Math.max(1, brightTarget.height);
          drawFullscreen(streakMesh, streakTarget);
          streakTex = streakTarget.texture;
        }
      }

      const boost = params.bloomBoost ?? 1.0;
      const baseBloom = bloomLevels > 0 ? (0.18 + params.darkMix * 0.24) * boost : 0;
      const baseStreak = useStreak && streakTarget ? (0.08 + params.darkMix * 0.14) * boost : 0;

      compositeUniforms.tScene.value = sceneTarget.texture;
      compositeUniforms.tBloom.value = bloomTex;
      compositeUniforms.tStreak.value = streakTex;
      compositeUniforms.u_bloomStrength.value = baseBloom;
      compositeUniforms.u_streakStrength.value = baseStreak;
      compositeUniforms.u_darkMix.value = params.darkMix;
      compositeUniforms.u_highContrast.value = params.highContrast ? 1 : 0;
      compositeUniforms.u_time.value = params.time;
      compositeUniforms.u_contrastRects.value.set(params.contrastRects);
      compositeUniforms.u_contrastCount.value = params.contrastCount;

      drawFullscreen(compositeMesh, null);
    },
    dispose() {
      disposeTarget(gl, sceneTarget);
      disposeTarget(gl, emptyBlackTarget);
      if (brightTarget) disposeTarget(gl, brightTarget);
      for (const t of downTargets) disposeTarget(gl, t);
      for (const t of upTargets) disposeTarget(gl, t);
      if (streakTarget) disposeTarget(gl, streakTarget);
      removeSafely(quad);
      removeSafely(brightMesh.program);
      removeSafely(downMesh.program);
      removeSafely(upMesh.program);
      removeSafely(streakMesh.program);
      removeSafely(compositeMesh.program);
    },
  };

  return chain;
}
