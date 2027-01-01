import { Mesh, Program, RenderTarget, Triangle, type OGLRenderingContext } from 'ogl';
import { COMPOSITE_FRAG, EXTRACT_FRAG, KAWASE_DOWN_FRAG, KAWASE_UP_FRAG } from '../shaders/energyFlow.glsl';
import { FIELD_VERT } from '../shaders/relayField.glsl';
import { detectHdrCaps, type HdrCaps } from './hdrCaps';

export interface PostChainOptions {
  width: number;
  height: number;
  bloomEnabled: boolean;
  isMobile: boolean;
}

export interface PostRenderParams {
  cssW: number;
  cssH: number;
  baseRgb: readonly [number, number, number];
  darkMix: number;
  highContrast: boolean;
  contrastRects: Float32Array;
  contrastCount: number;
  visibleRects: Float32Array;
  burstOrigin: readonly [number, number];
  impactAgeSec: number;
  impactOn: boolean;
}

export interface PostChain {
  caps: HdrCaps;
  sceneTarget: RenderTarget;
  bloomPasses: number;
  resize(width: number, height: number, bloomEnabled: boolean, isMobile: boolean): void;
  render(params: PostRenderParams): void;
  dispose(): void;
}

function disposeTarget(gl: OGLRenderingContext, target: RenderTarget | null): void {
  if (!target) return;
  if (target.buffer) gl.deleteFramebuffer(target.buffer);
  if (target.texture?.texture) gl.deleteTexture(target.texture.texture);
}

function verifyTargetComplete(gl: OGLRenderingContext, target: RenderTarget): boolean {
  const prevFbo = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.buffer);
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo);
  return status === gl.FRAMEBUFFER_COMPLETE && gl.getError() === gl.NO_ERROR;
}

export function createPostChain(gl: OGLRenderingContext, opts: PostChainOptions): PostChain | null {
  let width = Math.max(1, Math.round(opts.width));
  let height = Math.max(1, Math.round(opts.height));
  let bloomEnabled = opts.bloomEnabled;
  let isMobile = opts.isMobile;
  let caps = detectHdrCaps(gl as unknown as WebGL2RenderingContext, { width, height, isMobile, withBloom: bloomEnabled });

  const makeTarget = (w: number, h: number, c: HdrCaps): RenderTarget =>
    new RenderTarget(gl, {
      width: Math.max(1, Math.round(w)),
      height: Math.max(1, Math.round(h)),
      internalFormat: c.internalFormat,
      type: c.type,
      minFilter: c.filter,
      magFilter: c.filter,
      wrapS: gl.CLAMP_TO_EDGE,
      wrapT: gl.CLAMP_TO_EDGE,
      depth: false,
      stencil: false,
    });

  const allocateSet = (w: number, h: number, c: HdrCaps, withBloom: boolean) => {
    const scene = makeTarget(w, h, c);
    const black = makeTarget(1, 1, { ...c, internalFormat: gl.RGBA8, type: gl.UNSIGNED_BYTE, format: 'rgba8', isHdr: false });
    const targets: RenderTarget[] = [scene, black];
    let extract: RenderTarget | null = null;
    let quarter: RenderTarget | null = null;
    let upHalf: RenderTarget | null = null;
    if (withBloom) {
      const hw = Math.max(1, Math.ceil(w / 2));
      const hh = Math.max(1, Math.ceil(h / 2));
      const qw = Math.max(1, Math.ceil(w / 4));
      const qh = Math.max(1, Math.ceil(h / 4));
      extract = makeTarget(hw, hh, c);
      quarter = makeTarget(qw, qh, c);
      upHalf = makeTarget(hw, hh, c);
      targets.push(extract, quarter, upHalf);
    }
    const ok = targets.every((t) => verifyTargetComplete(gl, t));
    if (!ok) {
      for (const t of targets) disposeTarget(gl, t);
      return null;
    }
    return { scene, black, extract, quarter, upHalf };
  };

  let set = allocateSet(width, height, caps, bloomEnabled);
  if (!set && caps.isHdr) {
    caps = {
      ...caps,
      format: 'rgba8',
      internalFormat: gl.RGBA8,
      type: gl.UNSIGNED_BYTE,
      isHdr: false,
      bloom: { dark: { threshold: 0.82, knee: 0.08, strength: 0.65 }, light: { threshold: 0.90, knee: 0.02, strength: 0.95 } },
      bloomThreshold: { dark: 0.82, light: 0.90 },
    };
    set = allocateSet(width, height, caps, bloomEnabled);
  }
  if (!set) return null;

  const disposeSet = () => {
    if (!set) return;
    disposeTarget(gl, set.scene);
    disposeTarget(gl, set.black);
    disposeTarget(gl, set.extract);
    disposeTarget(gl, set.quarter);
    disposeTarget(gl, set.upHalf);
    set = null;
  };

  const quad = new Triangle(gl);
  const mkMesh = (fragment: string, uniforms: Record<string, { value: unknown }>) =>
    new Mesh(gl, { geometry: quad, program: new Program(gl, { vertex: FIELD_VERT, fragment, uniforms, depthTest: false, depthWrite: false }) });

  const extractU = { tMap: { value: set.scene.texture }, u_threshold: { value: 0.92 }, u_knee: { value: 0.08 } };
  const downU = { tMap: { value: set.scene.texture }, u_texel: { value: [1, 1] as [number, number] } };
  const upU = { tMap: { value: set.scene.texture }, u_texel: { value: [1, 1] as [number, number] } };
  const compU = {
    tScene: { value: set.scene.texture },
    tBloom: { value: set.black.texture },
    u_css: { value: [width, height] as [number, number] },
    u_base: { value: [0, 0, 0] as [number, number, number] },
    u_bloomStrength: { value: 0 },
    u_contrastCount: { value: 0 },
    // OGL resolves GLSL array uniform names ending in [0] only for JS arrays.
    u_contrastRects: { value: new Array<number>(32).fill(0) },
    u_visibleRects: { value: new Array<number>(24).fill(0) },
    u_burstOrigin: { value: [0.5, 0.5] as [number, number] },
    u_impactAge: { value: -1 },
    u_impactOn: { value: 0 },
  };
  const extractMesh = mkMesh(EXTRACT_FRAG, extractU);
  const downMesh = mkMesh(KAWASE_DOWN_FRAG, downU);
  const upMesh = mkMesh(KAWASE_UP_FRAG, upU);
  const compMesh = mkMesh(COMPOSITE_FRAG, compU);

  const drawPass = (mesh: Mesh, target: RenderTarget | null) => {
    if (target) {
      gl.renderer.bindFramebuffer(target);
      gl.viewport(0, 0, target.width, target.height);
    } else {
      gl.renderer.bindFramebuffer({ target: gl.FRAMEBUFFER });
      gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    }
    gl.renderer.disable(gl.SCISSOR_TEST);
    gl.renderer.disable(gl.DEPTH_TEST);
    gl.renderer.disable(gl.BLEND);
    gl.disable(gl.DITHER);
    mesh.draw({ camera: undefined });
  };

  const chain: PostChain = {
    caps,
    sceneTarget: set.scene,
    bloomPasses: bloomEnabled ? 5 : 1,
    resize(nextW, nextH, nextBloom, nextMobile) {
      const cw = Math.max(1, Math.round(nextW));
      const ch = Math.max(1, Math.round(nextH));
      if (cw === width && ch === height && nextBloom === bloomEnabled && nextMobile === isMobile) return;
      width = cw; height = ch; bloomEnabled = nextBloom; isMobile = nextMobile;
      disposeSet();
      set = allocateSet(width, height, caps, bloomEnabled);
      if (set) {
        chain.sceneTarget = set.scene;
        chain.bloomPasses = bloomEnabled ? 5 : 1;
      }
    },
    render(p) {
      if (!set) return;
      const cal = p.darkMix >= 0.5 ? caps.bloom.dark : caps.bloom.light;
      let bloomTex = set.black.texture;
      let strength = 0;
      if (bloomEnabled && !p.highContrast && set.extract && set.quarter && set.upHalf) {
        extractU.tMap.value = set.scene.texture;
        extractU.u_threshold.value = cal.threshold;
        extractU.u_knee.value = cal.knee;
        drawPass(extractMesh, set.extract);
        downU.tMap.value = set.extract.texture;
        downU.u_texel.value[0] = 1 / Math.max(1, set.extract.width);
        downU.u_texel.value[1] = 1 / Math.max(1, set.extract.height);
        drawPass(downMesh, set.quarter);
        upU.tMap.value = set.quarter.texture;
        upU.u_texel.value[0] = 1 / Math.max(1, set.quarter.width);
        upU.u_texel.value[1] = 1 / Math.max(1, set.quarter.height);
        drawPass(upMesh, set.upHalf);
        bloomTex = set.upHalf.texture;
        strength = cal.strength;
      }
      compU.tScene.value = set.scene.texture;
      compU.tBloom.value = bloomTex;
      compU.u_css.value[0] = p.cssW; compU.u_css.value[1] = p.cssH;
      compU.u_base.value[0] = p.baseRgb[0]; compU.u_base.value[1] = p.baseRgb[1]; compU.u_base.value[2] = p.baseRgb[2];
      compU.u_bloomStrength.value = strength * (.1 + .28 * p.darkMix);
      compU.u_contrastCount.value = p.contrastCount;
      Object.assign(compU.u_contrastRects.value, p.contrastRects);
      Object.assign(compU.u_visibleRects.value, p.visibleRects);
      compU.u_burstOrigin.value[0] = p.burstOrigin[0]; compU.u_burstOrigin.value[1] = p.burstOrigin[1];
      compU.u_impactAge.value = p.impactAgeSec;
      compU.u_impactOn.value = p.impactOn ? 1 : 0;
      drawPass(compMesh, null);
    },
    dispose() {
      disposeSet();
      quad.remove();
      extractMesh.program.remove();
      downMesh.program.remove();
      upMesh.program.remove();
      compMesh.program.remove();
    },
  };
  return chain;
}
