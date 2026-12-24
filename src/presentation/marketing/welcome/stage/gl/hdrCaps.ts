export type HdrFormat = 'rgba16f' | 'rgba32f' | 'rgba8';

export interface HdrCaps {
  format: HdrFormat;
  internalFormat: number;
  type: number;
  filter: number;
  bloomThreshold: { dark: number; light: number };
  isHdr: boolean;
}

const HDR_BLOOM_THRESHOLD = { dark: 0.85, light: 1.15 } as const;
const LDR_BLOOM_THRESHOLD = { dark: 0.72, light: 0.90 } as const;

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

  const prevTexture =
    typeof gl.getParameter === 'function'
      ? ((gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null) ?? null)
      : null;
  const prevFbo =
    typeof gl.getParameter === 'function'
      ? ((gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null) ?? null)
      : null;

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
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      internalFormat,
      4,
      4,
      0,
      gl.RGBA,
      type,
      null,
    );

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      texture,
      0,
    );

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

export function detectHdrCaps(gl: WebGL2RenderingContext): HdrCaps {
  const halfFloatColorExt =
    gl.getExtension('EXT_color_buffer_half_float') ||
    gl.getExtension('EXT_color_buffer_float');
  if (halfFloatColorExt) {
    gl.getExtension('OES_texture_half_float_linear');
    if (probeRenderableFormat(gl, gl.RGBA16F, gl.HALF_FLOAT, gl.LINEAR)) {
      return {
        format: 'rgba16f',
        internalFormat: gl.RGBA16F,
        type: gl.HALF_FLOAT,
        filter: gl.LINEAR,
        bloomThreshold: { ...HDR_BLOOM_THRESHOLD },
        isHdr: true,
      };
    }
  }

  const floatColorExt = gl.getExtension('EXT_color_buffer_float');
  const floatLinearExt = floatColorExt
    ? gl.getExtension('OES_texture_float_linear')
    : null;
  if (floatColorExt && floatLinearExt) {
    if (probeRenderableFormat(gl, gl.RGBA32F, gl.FLOAT, gl.LINEAR)) {
      return {
        format: 'rgba32f',
        internalFormat: gl.RGBA32F,
        type: gl.FLOAT,
        filter: gl.LINEAR,
        bloomThreshold: { ...HDR_BLOOM_THRESHOLD },
        isHdr: true,
      };
    }
  }

  return {
    format: 'rgba8',
    internalFormat: gl.RGBA8,
    type: gl.UNSIGNED_BYTE,
    filter: gl.LINEAR,
    bloomThreshold: { ...LDR_BLOOM_THRESHOLD },
    isHdr: false,
  };
}
