export type HdrFormat = 'rgba16f' | 'rgba32f' | 'rgba8';

export interface BloomCalibration {
  threshold: number;
  knee: number;
  strength: number;
}

export interface HdrCaps {
  format: HdrFormat;
  internalFormat: number;
  type: number;
  filter: number;
  bloom: { dark: BloomCalibration; light: BloomCalibration };
  bloomThreshold: { dark: number; light: number };
  isHdr: boolean;
}

export const HDR_BLOOM_CALIBRATION = {
  dark: { threshold: 0.92, knee: 0.08, strength: 0.09140625 },
  light: { threshold: 1.12, knee: 0.08, strength: 0.10795455 },
} as const;

export const LDR_BLOOM_CALIBRATION = {
  dark: { threshold: 0.82, knee: 0.08, strength: 0.65 },
  light: { threshold: 0.90, knee: 0.02, strength: 0.95 },
} as const;

export function estimateFboMemoryBytes(
  width: number,
  height: number,
  bytesPerPixel: number,
  withBloom: boolean,
): number {
  const base = Math.max(1, width) * Math.max(1, height) * bytesPerPixel;
  if (!withBloom) return base;
  const half = Math.max(1, Math.ceil(width / 2)) * Math.max(1, Math.ceil(height / 2)) * bytesPerPixel;
  const quarter = Math.max(1, Math.ceil(width / 4)) * Math.max(1, Math.ceil(height / 4)) * bytesPerPixel;
  return base + half * 2 + quarter * 2;
}

function drainGlErrors(gl: WebGL2RenderingContext): void {
  for (let i = 0; i < 16; i += 1) {
    if (gl.getError() === gl.NO_ERROR) break;
  }
}

function probeRenderableFormat(
  gl: WebGL2RenderingContext,
  internalFormat: number,
  type: number,
  filter: number,
): boolean {
  drainGlErrors(gl);
  const prevTexture = typeof gl.getParameter === 'function' ? ((gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null) ?? null) : null;
  const prevFbo = typeof gl.getParameter === 'function' ? ((gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null) ?? null) : null;
  const texture = gl.createTexture();
  const fbo = gl.createFramebuffer();
  if (!texture || !fbo) {
    if (texture) gl.deleteTexture(texture);
    if (fbo) gl.deleteFramebuffer(fbo);
    return false;
  }
  try {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, 4, 4, 0, gl.RGBA, type, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    if (gl.getError() !== gl.NO_ERROR) {
      drainGlErrors(gl);
      return false;
    }
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (gl.getError() !== gl.NO_ERROR) {
      drainGlErrors(gl);
      return false;
    }
    return status === gl.FRAMEBUFFER_COMPLETE;
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo);
    gl.bindTexture(gl.TEXTURE_2D, prevTexture);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(texture);
  }
}

export interface DetectHdrOptions {
  width?: number;
  height?: number;
  isMobile?: boolean;
  withBloom?: boolean;
}

export function detectHdrCaps(gl: WebGL2RenderingContext, opts: DetectHdrOptions = {}): HdrCaps {
  const halfFloatColorExt = gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float');
  if (halfFloatColorExt) {
    gl.getExtension('OES_texture_half_float_linear');
    if (probeRenderableFormat(gl, gl.RGBA16F, gl.HALF_FLOAT, gl.LINEAR)) {
      return {
        format: 'rgba16f',
        internalFormat: gl.RGBA16F,
        type: gl.HALF_FLOAT,
        filter: gl.LINEAR,
        bloom: { dark: { ...HDR_BLOOM_CALIBRATION.dark }, light: { ...HDR_BLOOM_CALIBRATION.light } },
        bloomThreshold: { dark: HDR_BLOOM_CALIBRATION.dark.threshold, light: HDR_BLOOM_CALIBRATION.light.threshold },
        isHdr: true,
      };
    }
  }

  const floatColorExt = gl.getExtension('EXT_color_buffer_float');
  const floatLinearExt = floatColorExt ? gl.getExtension('OES_texture_float_linear') : null;
  const floatBlendExt = floatColorExt ? gl.getExtension('EXT_float_blend') : null;
  const maxBytes = (opts.isMobile ? 32 : 64) * 1024 * 1024;
  const est32fBytes = opts.width && opts.height
    ? estimateFboMemoryBytes(opts.width, opts.height, 16, opts.withBloom ?? true)
    : 0;
  if (floatColorExt && floatLinearExt && floatBlendExt && est32fBytes <= maxBytes) {
    if (probeRenderableFormat(gl, gl.RGBA32F, gl.FLOAT, gl.LINEAR)) {
      return {
        format: 'rgba32f',
        internalFormat: gl.RGBA32F,
        type: gl.FLOAT,
        filter: gl.LINEAR,
        bloom: { dark: { ...HDR_BLOOM_CALIBRATION.dark }, light: { ...HDR_BLOOM_CALIBRATION.light } },
        bloomThreshold: { dark: HDR_BLOOM_CALIBRATION.dark.threshold, light: HDR_BLOOM_CALIBRATION.light.threshold },
        isHdr: true,
      };
    }
  }

  return {
    format: 'rgba8',
    internalFormat: gl.RGBA8,
    type: gl.UNSIGNED_BYTE,
    filter: gl.LINEAR,
    bloom: { dark: { ...LDR_BLOOM_CALIBRATION.dark }, light: { ...LDR_BLOOM_CALIBRATION.light } },
    bloomThreshold: { dark: LDR_BLOOM_CALIBRATION.dark.threshold, light: LDR_BLOOM_CALIBRATION.light.threshold },
    isHdr: false,
  };
}
