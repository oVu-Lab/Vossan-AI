import { Mesh, Program, RenderTarget, Triangle, type OGLRenderingContext } from 'ogl';
import { detectHdrCaps, type HdrCaps } from './hdrCaps';

const FULLSCREEN_VERT = `#version 300 es
in vec2 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

const BRIGHT_PASS_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D tMap;
uniform float u_threshold;
uniform float u_knee;

void main() {
  vec3 c = texture(tMap, vUv).rgb;
  float lum = max(c.r, max(c.g, c.b));
  float soft = clamp(lum - u_threshold + u_knee, 0.0, 2.0 * u_knee);
  soft = soft * soft / max(4.0 * u_knee, 1e-4);
  float contrib = max(soft, lum - u_threshold) / max(lum, 1e-4);
  fragColor = vec4(c * max(contrib, 0.0), 1.0);
}
`;

const KAWASE_DOWN_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D tMap;
uniform vec2 u_texelSize;
uniform float u_offset;

void main() {
  vec2 o = u_texelSize * u_offset;
  vec3 sum = texture(tMap, vUv).rgb * 4.0;
  sum += texture(tMap, vUv - o).rgb;
  sum += texture(tMap, vUv + o).rgb;
  sum += texture(tMap, vUv + vec2(o.x, -o.y)).rgb;
  sum += texture(tMap, vUv + vec2(-o.x, o.y)).rgb;
  fragColor = vec4(sum * 0.125, 1.0);
}
`;

const KAWASE_UP_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D tMap;
uniform vec2 u_texelSize;
uniform float u_offset;

void main() {
  vec2 o = u_texelSize * u_offset;
  vec3 sum = texture(tMap, vUv + vec2(-o.x * 2.0, 0.0)).rgb;
  sum += texture(tMap, vUv + vec2(-o.x, o.y)).rgb * 2.0;
  sum += texture(tMap, vUv + vec2(0.0, o.y * 2.0)).rgb;
  sum += texture(tMap, vUv + vec2(o.x, o.y)).rgb * 2.0;
  sum += texture(tMap, vUv + vec2(o.x * 2.0, 0.0)).rgb;
  sum += texture(tMap, vUv + vec2(o.x, -o.y)).rgb * 2.0;
  sum += texture(tMap, vUv + vec2(0.0, -o.y * 2.0)).rgb;
  sum += texture(tMap, vUv + vec2(-o.x, -o.y)).rgb * 2.0;
  fragColor = vec4(sum / 12.0, 1.0);
}
`;

const STREAK_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D tMap;
uniform vec2 u_texelSize;

void main() {
  vec2 stepX = vec2(u_texelSize.x * 2.5, 0.0);
  vec3 sum = texture(tMap, vUv).rgb * 0.28;
  sum += (texture(tMap, vUv + stepX).rgb + texture(tMap, vUv - stepX).rgb) * 0.20;
  sum += (texture(tMap, vUv + stepX * 2.0).rgb + texture(tMap, vUv - stepX * 2.0).rgb) * 0.11;
  sum += (texture(tMap, vUv + stepX * 3.5).rgb + texture(tMap, vUv - stepX * 3.5).rgb) * 0.05;
  // Subtle cobalt-ice anamorphic tint
  fragColor = vec4(sum * vec3(0.68, 0.86, 1.15), 1.0);
}
`;

const COMPOSITE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform sampler2D tStreak;
uniform vec2 u_resolution;
uniform float u_bloomStrength;
uniform float u_streakStrength;
uniform float u_useChromatic;
uniform float u_darkMix;
uniform float u_highContrast;
uniform float u_time;
uniform vec4 u_contrastRects[8];
uniform int u_contrastCount;

vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float grain(vec2 coord) {
  return fract(sin(dot(coord, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
}

float contrastMask(vec2 uv) {
  vec2 feather = 28.0 / max(u_resolution, vec2(1.0));
  float m = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= u_contrastCount) break;
    vec4 r = u_contrastRects[i];
    float insideX = smoothstep(r.x - feather.x, r.x + feather.x * 0.25, uv.x)
                  * (1.0 - smoothstep(r.z - feather.x * 0.25, r.z + feather.x, uv.x));
    float insideY = smoothstep(r.y - feather.y, r.y + feather.y * 0.25, uv.y)
                  * (1.0 - smoothstep(r.w - feather.y * 0.25, r.w + feather.y, uv.y));
    m = max(m, insideX * insideY);
  }
  return m;
}

void main() {
  vec2 centered = vUv - 0.5;
  float edge = dot(centered, centered);

  // Subtle edge-only chromatic aberration (<= 1.5px), disabled on T1
  vec2 caOffset = centered * (1.25 / max(u_resolution.x, 1.0)) * (edge * 3.2) * u_useChromatic;
  vec3 sceneCol;
  if (u_useChromatic > 0.5) {
    sceneCol.r = texture(tScene, vUv + caOffset).r;
    sceneCol.g = texture(tScene, vUv).g;
    sceneCol.b = texture(tScene, vUv - caOffset).b;
  } else {
    sceneCol = texture(tScene, vUv).rgb;
  }

  float guard = contrastMask(vUv);
  float bloomAtten = (1.0 - guard) * (1.0 - u_highContrast * 0.85);

  vec3 bloom = texture(tBloom, vUv).rgb * u_bloomStrength * bloomAtten;
  vec3 streak = texture(tStreak, vUv).rgb * u_streakStrength * bloomAtten;
  vec3 hdr = sceneCol + bloom + streak;

  // Tone-map dark obsidian with ACES filmic; keep ceramic light mode true to palette
  vec3 mappedDark = acesFilm(hdr * 1.12);
  vec3 mappedLight = mix(hdr, acesFilm(hdr), 0.22);
  vec3 color = mix(mappedLight, mappedDark, u_darkMix);

  // Contrast Guard: clamp luminance & remove blue haze behind [data-wx-contrast] reading zones
  float darkGuardStrength = guard * (0.72 + 0.28 * u_highContrast);
  vec3 darkClampTarget = vec3(0.0196, 0.0275, 0.0431); // #05070B
  float lightGuardStrength = guard * (0.58 + 0.36 * u_highContrast);
  vec3 lightClampTarget = vec3(0.9333, 0.9412, 0.9255); // #EEF0EC

  vec3 guardedDark = mix(color, min(color, darkClampTarget * 1.45), darkGuardStrength);
  vec3 guardedLight = mix(color, mix(color, lightClampTarget, 0.65), lightGuardStrength);
  color = mix(guardedLight, guardedDark, u_darkMix);

  // Subtle architectural vignette (stronger in dark mode)
  float vig = 1.0 - smoothstep(0.32, 0.96, edge * 1.55);
  color *= mix(mix(0.96, 1.0, vig), mix(0.76, 1.0, vig), u_darkMix);

  // Fine deterministic grain (negligible on light ceramic)
  float gAmt = mix(0.004, 0.014, u_darkMix);
  color += grain(gl_FragCoord.xy + fract(u_time) * 17.0) * gAmt;

  fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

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
