import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { detectHdrCaps } from './hdrCaps';

interface MockGlOptions {
  extensions?: string[];
  completeFormats?: number[];
  errorOnFormat?: number | null;
  staleErrorBeforeProbe?: number;
}

const GL_CONSTANTS = {
  NO_ERROR: 0,
  INVALID_OPERATION: 0x0502,
  RGBA: 0x1908,
  RGBA8: 0x8058,
  RGBA16F: 0x881a,
  RGBA32F: 0x8814,
  UNSIGNED_BYTE: 0x1401,
  HALF_FLOAT: 0x140b,
  FLOAT: 0x1406,
  LINEAR: 0x2601,
  TEXTURE_2D: 0x0de1,
  TEXTURE_MIN_FILTER: 0x2801,
  TEXTURE_MAG_FILTER: 0x2800,
  TEXTURE_WRAP_S: 0x2802,
  TEXTURE_WRAP_T: 0x2803,
  CLAMP_TO_EDGE: 0x812f,
  FRAMEBUFFER: 0x8d40,
  COLOR_ATTACHMENT0: 0x8ce0,
  FRAMEBUFFER_COMPLETE: 0x8cd5,
  FRAMEBUFFER_INCOMPLETE_ATTACHMENT: 0x8cd6,
  TEXTURE_BINDING_2D: 0x8069,
  FRAMEBUFFER_BINDING: 0x8ca6,
} as const;

function createMockGl(options: MockGlOptions = {}) {
  const extensions = new Set(options.extensions ?? []);
  const completeFormats = new Set(options.completeFormats ?? []);
  const errorOnFormat = options.errorOnFormat ?? null;

  let nextId = 1;
  let pendingError = options.staleErrorBeforeProbe ?? GL_CONSTANTS.NO_ERROR;
  let currentFormat = 0;
  let boundTexture: unknown = null;
  let boundFbo: unknown = null;

  const createdTextures: number[] = [];
  const deletedTextures: number[] = [];
  const createdFbos: number[] = [];
  const deletedFbos: number[] = [];
  const texFilters: Array<{ format: number; param: number; value: number }> = [];

  const gl = {
    ...GL_CONSTANTS,
    getExtension(name: string) {
      return extensions.has(name) ? {} : null;
    },
    getParameter(pname: number) {
      if (pname === GL_CONSTANTS.TEXTURE_BINDING_2D) return boundTexture;
      if (pname === GL_CONSTANTS.FRAMEBUFFER_BINDING) return boundFbo;
      return null;
    },
    createTexture() {
      const id = nextId++;
      createdTextures.push(id);
      return id as unknown as WebGLTexture;
    },
    deleteTexture(tex: WebGLTexture | null) {
      if (tex !== null) deletedTextures.push(tex as unknown as number);
    },
    createFramebuffer() {
      const id = nextId++;
      createdFbos.push(id);
      return id as unknown as WebGLFramebuffer;
    },
    deleteFramebuffer(fbo: WebGLFramebuffer | null) {
      if (fbo !== null) deletedFbos.push(fbo as unknown as number);
    },
    bindTexture(_target: number, tex: WebGLTexture | null) {
      boundTexture = tex;
    },
    bindFramebuffer(_target: number, fbo: WebGLFramebuffer | null) {
      boundFbo = fbo;
    },
    texParameteri(_target: number, pname: number, param: number) {
      texFilters.push({ format: currentFormat, param, value: param });
    },
    texImage2D(
      _target: number,
      _level: number,
      internalFormat: number,
    ) {
      currentFormat = internalFormat;
      if (errorOnFormat !== null && internalFormat === errorOnFormat) {
        pendingError = GL_CONSTANTS.INVALID_OPERATION;
      }
    },
    framebufferTexture2D() {},
    checkFramebufferStatus() {
      return completeFormats.has(currentFormat)
        ? GL_CONSTANTS.FRAMEBUFFER_COMPLETE
        : GL_CONSTANTS.FRAMEBUFFER_INCOMPLETE_ATTACHMENT;
    },
    getError() {
      const err = pendingError;
      pendingError = GL_CONSTANTS.NO_ERROR;
      return err;
    },
  };

  return {
    gl: gl as unknown as WebGL2RenderingContext,
    createdTextures,
    deletedTextures,
    createdFbos,
    deletedFbos,
    getBoundTexture: () => boundTexture,
    getBoundFbo: () => boundFbo,
  };
}

describe('detectHdrCaps', () => {
  it('selects rgba16f when EXT_color_buffer_half_float is present and probe passes', () => {
    const mock = createMockGl({
      extensions: ['EXT_color_buffer_half_float', 'OES_texture_half_float_linear'],
      completeFormats: [GL_CONSTANTS.RGBA16F],
    });

    const caps = detectHdrCaps(mock.gl);
    assert.equal(caps.format, 'rgba16f');
    assert.equal(caps.internalFormat, GL_CONSTANTS.RGBA16F);
    assert.equal(caps.type, GL_CONSTANTS.HALF_FLOAT);
    assert.equal(caps.filter, GL_CONSTANTS.LINEAR);
    assert.deepEqual(caps.bloomThreshold, { dark: 0.85, light: 1.15 });
    assert.equal(caps.isHdr, true);
    assert.deepEqual(mock.deletedTextures, mock.createdTextures);
    assert.deepEqual(mock.deletedFbos, mock.createdFbos);
  });

  it('selects rgba16f when only EXT_color_buffer_float is present and rgba16f probe passes', () => {
    const mock = createMockGl({
      extensions: ['EXT_color_buffer_float'],
      completeFormats: [GL_CONSTANTS.RGBA16F],
    });

    const caps = detectHdrCaps(mock.gl);
    assert.equal(caps.format, 'rgba16f');
    assert.equal(caps.isHdr, true);
  });

  it('falls through to rgba32f when rgba16f FBO is incomplete and float extensions are present', () => {
    const mock = createMockGl({
      extensions: [
        'EXT_color_buffer_half_float',
        'EXT_color_buffer_float',
        'OES_texture_float_linear',
      ],
      completeFormats: [GL_CONSTANTS.RGBA32F],
    });

    const caps = detectHdrCaps(mock.gl);
    assert.equal(caps.format, 'rgba32f');
    assert.equal(caps.internalFormat, GL_CONSTANTS.RGBA32F);
    assert.equal(caps.type, GL_CONSTANTS.FLOAT);
    assert.equal(caps.filter, GL_CONSTANTS.LINEAR);
    assert.deepEqual(caps.bloomThreshold, { dark: 0.85, light: 1.15 });
    assert.equal(caps.isHdr, true);
  });

  it('falls back to rgba8 LDR when rgba16f fails and OES_texture_float_linear is missing', () => {
    const mock = createMockGl({
      extensions: ['EXT_color_buffer_float'],
      completeFormats: [GL_CONSTANTS.RGBA32F],
    });

    const caps = detectHdrCaps(mock.gl);
    assert.equal(caps.format, 'rgba8');
    assert.equal(caps.internalFormat, GL_CONSTANTS.RGBA8);
    assert.equal(caps.type, GL_CONSTANTS.UNSIGNED_BYTE);
    assert.equal(caps.filter, GL_CONSTANTS.LINEAR);
    assert.deepEqual(caps.bloomThreshold, { dark: 0.72, light: 0.90 });
    assert.equal(caps.isHdr, false);
  });

  it('downgrades cleanly when gl.getError() is non-zero during rgba16f probe', () => {
    const mock = createMockGl({
      extensions: ['EXT_color_buffer_float', 'OES_texture_float_linear'],
      completeFormats: [GL_CONSTANTS.RGBA16F, GL_CONSTANTS.RGBA32F],
      errorOnFormat: GL_CONSTANTS.RGBA16F,
      staleErrorBeforeProbe: GL_CONSTANTS.INVALID_OPERATION,
    });

    const caps = detectHdrCaps(mock.gl);
    assert.equal(caps.format, 'rgba32f');
    assert.equal(caps.isHdr, true);
  });

  it('falls back to rgba8 and cleans up resources when no HDR extensions exist', () => {
    const mock = createMockGl({
      extensions: [],
      completeFormats: [],
    });

    const caps = detectHdrCaps(mock.gl);
    assert.equal(caps.format, 'rgba8');
    assert.equal(caps.isHdr, false);
    assert.deepEqual(caps.bloomThreshold, { dark: 0.72, light: 0.90 });
    assert.equal(mock.createdTextures.length, 0);
    assert.equal(mock.createdFbos.length, 0);

    // Also verify cleanup when an HDR probe runs and fails completely.
    const probeFailMock = createMockGl({
      extensions: ['EXT_color_buffer_half_float'],
      completeFormats: [],
    });
    const probeFailCaps = detectHdrCaps(probeFailMock.gl);
    assert.equal(probeFailCaps.format, 'rgba8');
    assert.deepEqual(probeFailMock.deletedTextures, probeFailMock.createdTextures);
    assert.deepEqual(probeFailMock.deletedFbos, probeFailMock.createdFbos);
    assert.equal(probeFailMock.getBoundTexture(), null);
    assert.equal(probeFailMock.getBoundFbo(), null);
  });
});
