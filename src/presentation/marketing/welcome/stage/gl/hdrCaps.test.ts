import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  HDR_BLOOM_CALIBRATION,
  LDR_BLOOM_CALIBRATION,
  detectHdrCaps,
  estimateFboMemoryBytes,
} from './hdrCaps';

interface MockGlOptions {
  extensions?: string[];
  completeFormats?: number[];
  errorOnFormat?: number | null;
  staleErrorBeforeProbe?: number;
}

const GL = {
  RGBA: 0x1908,
  RGBA16F: 0x881a,
  RGBA32F: 0x8814,
  RGBA8: 0x8058,
  HALF_FLOAT: 0x140b,
  FLOAT: 0x1406,
  UNSIGNED_BYTE: 0x1401,
  LINEAR: 0x2601,
  CLAMP_TO_EDGE: 0x812f,
  TEXTURE_2D: 0x0de1,
  TEXTURE_MIN_FILTER: 0x2801,
  TEXTURE_MAG_FILTER: 0x2800,
  TEXTURE_WRAP_S: 0x2802,
  TEXTURE_WRAP_T: 0x2803,
  FRAMEBUFFER: 0x8d40,
  COLOR_ATTACHMENT0: 0x8ce0,
  NO_ERROR: 0,
  INVALID_OPERATION: 0x0502,
  FRAMEBUFFER_COMPLETE: 0x8cd5,
  FRAMEBUFFER_INCOMPLETE_ATTACHMENT: 0x8cd6,
  TEXTURE_BINDING_2D: 0x8069,
  FRAMEBUFFER_BINDING: 0x8ca6,
} as const;

function createMockGl(options: MockGlOptions = {}) {
  const extensions = new Set(options.extensions ?? []);
  const completeFormats = new Set(options.completeFormats ?? []);
  let nextId = 1;
  let pendingError = options.staleErrorBeforeProbe ?? GL.NO_ERROR;
  let currentFormat = 0;
  let boundTexture: unknown = null;
  let boundFbo: unknown = null;
  const createdTextures: number[] = [];
  const deletedTextures: number[] = [];
  const createdFbos: number[] = [];
  const deletedFbos: number[] = [];
  const gl = {
    ...GL,
    getExtension: (name: string) => (extensions.has(name) ? {} : null),
    getParameter: (p: number) => (p === GL.TEXTURE_BINDING_2D ? boundTexture : p === GL.FRAMEBUFFER_BINDING ? boundFbo : null),
    createTexture: () => { const id = nextId++; createdTextures.push(id); return id as unknown as WebGLTexture; },
    deleteTexture: (t: WebGLTexture | null) => { if (t !== null) deletedTextures.push(t as unknown as number); },
    createFramebuffer: () => { const id = nextId++; createdFbos.push(id); return id as unknown as WebGLFramebuffer; },
    deleteFramebuffer: (f: WebGLFramebuffer | null) => { if (f !== null) deletedFbos.push(f as unknown as number); },
    bindTexture: (_t: number, tex: WebGLTexture | null) => { boundTexture = tex; },
    bindFramebuffer: (_t: number, fbo: WebGLFramebuffer | null) => { boundFbo = fbo; },
    texParameteri: () => {},
    texImage2D: (_t: number, _l: number, internalFormat: number) => {
      currentFormat = internalFormat;
      if (options.errorOnFormat === internalFormat) pendingError = GL.INVALID_OPERATION;
    },
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => (completeFormats.has(currentFormat) ? GL.FRAMEBUFFER_COMPLETE : GL.FRAMEBUFFER_INCOMPLETE_ATTACHMENT),
    getError: () => { const err = pendingError; pendingError = GL.NO_ERROR; return err; },
  };
  return { gl: gl as unknown as WebGL2RenderingContext, createdTextures, deletedTextures, createdFbos, deletedFbos, getBoundTexture: () => boundTexture, getBoundFbo: () => boundFbo };
}

describe('detectHdrCaps (§5.5)', () => {
  it('selects rgba16f with exact §5.5 HDR Bloom calibration and cleans up probe resources', () => {
    const mock = createMockGl({ extensions: ['EXT_color_buffer_half_float', 'OES_texture_half_float_linear'], completeFormats: [GL.RGBA16F] });
    const caps = detectHdrCaps(mock.gl);
    assert.equal(caps.format, 'rgba16f');
    assert.equal(caps.isHdr, true);
    assert.deepEqual(caps.bloom, HDR_BLOOM_CALIBRATION);
    assert.deepEqual(caps.bloomThreshold, { dark: 0.92, light: 1.12 });
    assert.deepEqual(mock.deletedTextures, mock.createdTextures);
    assert.deepEqual(mock.deletedFbos, mock.createdFbos);
  });

  it('falls through to rgba32f only when EXT_float_blend is present and within memory budget', () => {
    const ok = createMockGl({ extensions: ['EXT_color_buffer_float', 'OES_texture_float_linear', 'EXT_float_blend'], completeFormats: [GL.RGBA32F] });
    assert.equal(detectHdrCaps(ok.gl, { width: 1440, height: 900, isMobile: false }).format, 'rgba32f');

    const noBlend = createMockGl({ extensions: ['EXT_color_buffer_float', 'OES_texture_float_linear'], completeFormats: [GL.RGBA32F] });
    assert.equal(detectHdrCaps(noBlend.gl).format, 'rgba8');

    assert.ok(estimateFboMemoryBytes(2000, 1400, 16, true) > 32 * 1024 * 1024);
    assert.equal(detectHdrCaps(ok.gl, { width: 2000, height: 1400, isMobile: true, withBloom: true }).format, 'rgba8');
  });

  it('downgrades cleanly on GL error and restores bindings on fallback to rgba8', () => {
    const errMock = createMockGl({
      extensions: ['EXT_color_buffer_float', 'OES_texture_float_linear', 'EXT_float_blend'],
      completeFormats: [GL.RGBA16F, GL.RGBA32F],
      errorOnFormat: GL.RGBA16F,
      staleErrorBeforeProbe: GL.INVALID_OPERATION,
    });
    assert.equal(detectHdrCaps(errMock.gl).format, 'rgba32f');

    const failMock = createMockGl({ extensions: ['EXT_color_buffer_half_float'], completeFormats: [] });
    const caps = detectHdrCaps(failMock.gl);
    assert.equal(caps.format, 'rgba8');
    assert.equal(caps.isHdr, false);
    assert.deepEqual(caps.bloom, LDR_BLOOM_CALIBRATION);
    assert.deepEqual(caps.bloomThreshold, { dark: 0.82, light: 0.90 });
    assert.equal(failMock.getBoundTexture(), null);
    assert.equal(failMock.getBoundFbo(), null);
  });
});
