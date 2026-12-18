import React, { useEffect, useRef } from 'react';
import { useReducedMotionSafe } from '../design-system/motion';
import type { FeatureIconKey } from './featuresData';

/* -------------------------------------------------------------------------- */
/* Focal 3: Parametric Optical Prism & Wave-Interference Viewport (<canvas>)  */
/* Smoothly morphs over 380ms (easeOutExpo) across all 8 modules, 0fps idle.  */
/* -------------------------------------------------------------------------- */

interface OpticalPreset {
  arcSpread: number;
  ringScale: number;
  waveFreq: number;
  waveAmp: number;
  axisTilt: number;
  nodeCount: number;
  prismAngle: number;
  metrics: readonly [{ k: string; v: string }, { k: string; v: string }, { k: string; v: string }];
}

const OPTICAL_PRESETS: Record<FeatureIconKey, OpticalPreset> = {
  coach: {
    arcSpread: 1.85,
    ringScale: 0.88,
    waveFreq: 3.4,
    waveAmp: 22,
    axisTilt: -0.28,
    nodeCount: 5,
    prismAngle: 0.42,
    metrics: [
      { k: 'Routing', v: 'Browser-direct' },
      { k: 'Context', v: 'Opt-in slices' },
      { k: 'Writes', v: 'Explicit approval' },
    ],
  },
  habits: {
    arcSpread: 2.35,
    ringScale: 0.96,
    waveFreq: 5.2,
    waveAmp: 15,
    axisTilt: 0.14,
    nodeCount: 7,
    prismAngle: 0.78,
    metrics: [
      { k: 'Horizon', v: '91-day heatmap' },
      { k: 'Cadence', v: 'Daily & weekly' },
      { k: 'Storage', v: 'Local IndexedDB' },
    ],
  },
  goals: {
    arcSpread: 1.45,
    ringScale: 0.82,
    waveFreq: 2.2,
    waveAmp: 26,
    axisTilt: -0.44,
    nodeCount: 4,
    prismAngle: 1.05,
    metrics: [
      { k: 'Structure', v: 'Milestones' },
      { k: 'Linking', v: 'Habits & tasks' },
      { k: 'Progress', v: 'Auto-calculated' },
    ],
  },
  planner: {
    arcSpread: 2.05,
    ringScale: 0.92,
    waveFreq: 4.1,
    waveAmp: 18,
    axisTilt: 0.0,
    nodeCount: 6,
    prismAngle: 0.22,
    metrics: [
      { k: 'Scheduling', v: 'Time blocks' },
      { k: 'Offline', v: '100% local' },
      { k: 'Priority', v: 'Next-action sort' },
    ],
  },
  focus: {
    arcSpread: 2.75,
    ringScale: 1.0,
    waveFreq: 2.8,
    waveAmp: 14,
    axisTilt: 0.34,
    nodeCount: 3,
    prismAngle: 1.32,
    metrics: [
      { k: 'Blocks', v: '25m / 50m / custom' },
      { k: 'Audio', v: 'Ambient sound' },
      { k: 'XP reward', v: 'On completion' },
    ],
  },
  workouts: {
    arcSpread: 1.65,
    ringScale: 0.86,
    waveFreq: 4.8,
    waveAmp: 24,
    axisTilt: -0.18,
    nodeCount: 6,
    prismAngle: 0.64,
    metrics: [
      { k: 'Tracking', v: 'Sets & volume' },
      { k: 'History', v: 'Personal records' },
      { k: 'Hardware', v: 'No wearable needed' },
    ],
  },
  nutrition: {
    arcSpread: 2.20,
    ringScale: 0.90,
    waveFreq: 3.8,
    waveAmp: 19,
    axisTilt: 0.26,
    nodeCount: 5,
    prismAngle: 0.92,
    metrics: [
      { k: 'Macros', v: 'Protein · Carbs · Fat' },
      { k: 'Entry', v: 'Photo or manual' },
      { k: 'Control', v: 'Review before save' },
    ],
  },
  breathing: {
    arcSpread: 2.90,
    ringScale: 0.98,
    waveFreq: 1.8,
    waveAmp: 28,
    axisTilt: 0.06,
    nodeCount: 4,
    prismAngle: 1.57,
    metrics: [
      { k: 'Patterns', v: 'Box & 4-7-8' },
      { k: 'Reset', v: '90-second cycle' },
      { k: 'Privacy', v: 'Device only' },
    ],
  },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutExpo(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 1 - Math.pow(1 - t, 3.4);
}

function drawOpticalScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  s: {
    arcSpread: number;
    ringScale: number;
    waveFreq: number;
    waveAmp: number;
    axisTilt: number;
    nodeCount: number;
    prismAngle: number;
  },
  isDark: boolean,
) {
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.5;
  const baseR = Math.min(w * 0.28, h * 0.40) * s.ringScale;

  // 1. Subtle studio optical wash behind focal prism
  const wash = ctx.createRadialGradient(cx, cy, 4, cx, cy, baseR * 1.9);
  if (isDark) {
    wash.addColorStop(0, 'rgba(29, 107, 255, 0.22)');
    wash.addColorStop(0.55, 'rgba(56, 189, 248, 0.06)');
    wash.addColorStop(1, 'rgba(4, 6, 10, 0)');
  } else {
    wash.addColorStop(0, 'rgba(15, 82, 232, 0.12)');
    wash.addColorStop(0.55, 'rgba(56, 189, 248, 0.04)');
    wash.addColorStop(1, 'rgba(244, 247, 252, 0)');
  }
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);

  // 2. Calibrated horizontal & tilted optical datum axes
  ctx.save();
  ctx.strokeStyle = isDark ? 'rgba(237, 247, 255, 0.10)' : 'rgba(15, 23, 42, 0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(18, cy);
  ctx.lineTo(w - 18, cy);
  ctx.stroke();

  ctx.translate(cx, cy);
  ctx.rotate(s.axisTilt);
  ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.20)' : 'rgba(15, 82, 232, 0.20)';
  ctx.beginPath();
  ctx.moveTo(-w * 0.42, 0);
  ctx.lineTo(w * 0.42, 0);
  ctx.stroke();
  ctx.restore();

  // 3. Caustic cobalt-to-ice interference filaments spanning full width
  const spanX = w - 40;
  const x0 = 20;
  const steps = 96;
  const waveGrad = ctx.createLinearGradient(x0, cy, x0 + spanX, cy);
  if (isDark) {
    waveGrad.addColorStop(0, 'rgba(29, 107, 255, 0.05)');
    waveGrad.addColorStop(0.28, 'rgba(29, 107, 255, 0.72)');
    waveGrad.addColorStop(0.50, 'rgba(237, 247, 255, 0.92)');
    waveGrad.addColorStop(0.72, 'rgba(56, 189, 248, 0.76)');
    waveGrad.addColorStop(1, 'rgba(56, 189, 248, 0.05)');
  } else {
    waveGrad.addColorStop(0, 'rgba(15, 82, 232, 0.05)');
    waveGrad.addColorStop(0.28, 'rgba(15, 82, 232, 0.65)');
    waveGrad.addColorStop(0.50, 'rgba(7, 9, 14, 0.86)');
    waveGrad.addColorStop(0.72, 'rgba(15, 82, 232, 0.65)');
    waveGrad.addColorStop(1, 'rgba(15, 82, 232, 0.05)');
  }

  for (let layer = 0; layer < 3; layer += 1) {
    const freqMul = 1 + layer * 0.45;
    const ampMul = layer === 0 ? 1 : layer === 1 ? 0.62 : 0.34;
    const phase = s.prismAngle * (layer + 1);
    ctx.beginPath();
    for (let i = 0; i <= steps; i += 1) {
      const f = i / steps;
      const x = x0 + f * spanX;
      const env = Math.sin(f * Math.PI);
      const y = cy + Math.sin(f * Math.PI * 2 * s.waveFreq * freqMul + phase) * s.waveAmp * ampMul * env;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = layer === 0 ? waveGrad : isDark ? 'rgba(56, 189, 248, 0.30)' : 'rgba(15, 82, 232, 0.24)';
    ctx.lineWidth = layer === 0 ? 1.8 : 1.0;
    ctx.stroke();
  }

  // 4. Precision Vernier Tick Ring
  const outerR = baseR * 1.18;
  const ticks = 48;
  for (let i = 0; i < ticks; i += 1) {
    const ang = (i / ticks) * Math.PI * 2 + s.prismAngle * 0.25;
    const major = i % 6 === 0;
    const r0 = outerR;
    const r1 = outerR + (major ? 7 : 3.5);
    ctx.strokeStyle = major
      ? isDark
        ? 'rgba(56, 189, 248, 0.68)'
        : 'rgba(15, 82, 232, 0.64)'
      : isDark
        ? 'rgba(237, 247, 255, 0.16)'
        : 'rgba(15, 23, 42, 0.16)';
    ctx.lineWidth = major ? 1.2 : 0.8;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
    ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
    ctx.stroke();
  }

  // 5. Calibrated Refraction Arcs
  ctx.save();
  ctx.lineWidth = 2.0;
  ctx.strokeStyle = isDark ? '#38BDF8' : '#0F52E8';
  ctx.beginPath();
  ctx.arc(cx, cy, baseR, s.prismAngle - s.arcSpread * 0.5, s.prismAngle + s.arcSpread * 0.5);
  ctx.stroke();

  ctx.lineWidth = 1.4;
  ctx.strokeStyle = isDark ? 'rgba(237, 247, 255, 0.72)' : 'rgba(7, 9, 14, 0.68)';
  ctx.beginPath();
  ctx.arc(
    cx,
    cy,
    baseR * 0.74,
    s.prismAngle + Math.PI - s.arcSpread * 0.42,
    s.prismAngle + Math.PI + s.arcSpread * 0.42,
  );
  ctx.stroke();

  ctx.lineWidth = 1;
  ctx.strokeStyle = isDark ? 'rgba(29, 107, 255, 0.46)' : 'rgba(15, 82, 232, 0.34)';
  ctx.beginPath();
  ctx.arc(cx, cy, baseR * 0.46, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 6. Cleaved Diamond Optical Core
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(s.prismAngle * 0.4);
  const coreR = baseR * 0.28;
  ctx.beginPath();
  ctx.moveTo(0, -coreR);
  ctx.lineTo(coreR * 0.78, 0);
  ctx.lineTo(0, coreR);
  ctx.lineTo(-coreR * 0.78, 0);
  ctx.closePath();
  const coreGrad = ctx.createLinearGradient(-coreR, -coreR, coreR, coreR);
  if (isDark) {
    coreGrad.addColorStop(0, 'rgba(237, 247, 255, 0.24)');
    coreGrad.addColorStop(0.5, 'rgba(29, 107, 255, 0.34)');
    coreGrad.addColorStop(1, 'rgba(4, 6, 10, 0.88)');
  } else {
    coreGrad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
    coreGrad.addColorStop(0.5, 'rgba(15, 82, 232, 0.20)');
    coreGrad.addColorStop(1, 'rgba(7, 9, 14, 0.14)');
  }
  ctx.fillStyle = coreGrad;
  ctx.fill();
  ctx.strokeStyle = isDark ? '#EDF7FF' : '#0F52E8';
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.restore();

  // 7. Harmonic Load Vectors & Lock-On Focal Nodes
  const nNodes = Math.max(3, Math.round(s.nodeCount));
  for (let i = 0; i < nNodes; i += 1) {
    const f = (i + 0.5) / nNodes;
    const ang = s.prismAngle + f * Math.PI * 2;
    const rad = i % 2 === 0 ? baseR : baseR * 0.74;
    const nx = cx + Math.cos(ang) * rad;
    const ny = cy + Math.sin(ang) * rad;

    ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.34)' : 'rgba(15, 82, 232, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * (coreR * 1.15), cy + Math.sin(ang) * (coreR * 1.15));
    ctx.lineTo(nx, ny);
    ctx.stroke();

    ctx.save();
    ctx.translate(nx, ny);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = i === 0 ? (isDark ? '#EDF7FF' : '#07090E') : isDark ? '#38BDF8' : '#0F52E8';
    ctx.fillRect(-3, -3, 6, 6);
    ctx.restore();
  }
}

export const ModuleArmamentSchematic: React.FC<{ icon: FeatureIconKey; code: string }> = ({ icon }) => {
  const reducedMotion = useReducedMotionSafe();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const preset = OPTICAL_PRESETS[icon] ?? OPTICAL_PRESETS.coach;

  const stateRef = useRef({
    arcSpread: preset.arcSpread,
    ringScale: preset.ringScale,
    waveFreq: preset.waveFreq,
    waveAmp: preset.waveAmp,
    axisTilt: preset.axisTilt,
    nodeCount: preset.nodeCount,
    prismAngle: preset.prismAngle,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const start = { ...stateRef.current };
    const target = OPTICAL_PRESETS[icon] ?? OPTICAL_PRESETS.coach;
    const dur = reducedMotion ? 0 : 380;
    const t0 = performance.now();
    let rafId = 0;

    const renderFrame = (now: number) => {
      rafId = 0;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(260, Math.round(rect.width || 520));
      const cssH = Math.max(180, Math.round(rect.height || 196));
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      const rawT = dur <= 0 ? 1 : Math.min(1, (now - t0) / dur);
      const e = easeOutExpo(rawT);
      const cur = {
        arcSpread: lerp(start.arcSpread, target.arcSpread, e),
        ringScale: lerp(start.ringScale, target.ringScale, e),
        waveFreq: lerp(start.waveFreq, target.waveFreq, e),
        waveAmp: lerp(start.waveAmp, target.waveAmp, e),
        axisTilt: lerp(start.axisTilt, target.axisTilt, e),
        nodeCount: lerp(start.nodeCount, target.nodeCount, e),
        prismAngle: lerp(start.prismAngle, target.prismAngle, e),
      };
      stateRef.current = cur;

      const isDark = document.documentElement.classList.contains('dark');
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawOpticalScene(ctx, cssW, cssH, cur, isDark);
      ctx.restore();

      if (rawT < 1 && !document.hidden) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    renderFrame(performance.now());
    const onResize = () => {
      if (!rafId) renderFrame(performance.now());
    };
    const obs = new MutationObserver(() => {
      if (!rafId) renderFrame(performance.now());
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', onResize);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      obs.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [icon, reducedMotion]);

  return (
    <div className="flex flex-col gap-4">
      <div className="relative w-full h-[196px]">
        <canvas
          ref={canvasRef}
          data-testid="modules-optical-canvas"
          aria-hidden="true"
          className="block w-full h-full"
        />
      </div>

      {/* 3 Ultra-Clean Open-Air Metric Columns */}
      <div className="pt-4 border-t border-[var(--obs-hairline)] grid grid-cols-3 gap-4">
        {preset.metrics.map((m) => (
          <div key={m.k} className="flex flex-col gap-0.5">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
              {m.k}
            </span>
            <span className="font-mono text-xs sm:text-sm font-bold text-[var(--obs-ink)]">
              {m.v}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Clean Architectural Air-Gap Schematic for #privacy (Zero Box Clutter!)     */
/* -------------------------------------------------------------------------- */
export const PrivacyVaultSchematic: React.FC<{
  mode: 'local' | 'e2ee';
  reducedMotion: boolean;
}> = ({ mode, reducedMotion }) => {
  const e2eeActive = mode === 'e2ee';
  return (
    <svg viewBox="0 0 640 248" className="w-full h-auto" role="img" aria-labelledby="privacy-diagram-desc">
      <desc id="privacy-diagram-desc">
        Minimalist air-gap architecture showing your local device vault separated by an optical boundary from optional encrypted sync and your direct AI provider.
      </desc>

      {/* Vertical Optical Air-Gap Cleavage Line (x = 342) */}
      <line
        x1="342"
        y1="16"
        x2="342"
        y2="232"
        stroke={e2eeActive ? '#00E599' : '#1D6BFF'}
        strokeWidth="1.5"
        strokeDasharray={e2eeActive ? undefined : '4 6'}
        opacity="0.72"
      />
      <text
        x="342"
        y="12"
        textAnchor="middle"
        fontFamily="var(--font-mono)"
        fontSize="9"
        fontWeight="700"
        letterSpacing="1.4"
        fill={e2eeActive ? 'var(--obs-emerald)' : 'var(--obs-accent)'}
      >
        {e2eeActive ? 'ENCRYPTED BRIDGE' : 'OPTICAL AIR-GAP'}
      </text>

      {/* Left: Cleaved Obsidian Device Monolith */}
      <polygon
        points="24,56 274,56 274,174 256,192 6,192 6,74"
        fill="var(--obs-l1)"
        stroke="#38BDF8"
        strokeWidth="1.4"
      />
      <line x1="24" y1="56" x2="274" y2="56" stroke="#EDF7FF" strokeWidth="1" opacity="0.65" />
      <rect x="14" y="82" width="3" height="84" fill="#1D6BFF" />
      <text x="144" y="108" textAnchor="middle" fontFamily="var(--font-display)" fontSize="15" fontWeight="700" fill="var(--obs-ink)">
        Your Device
      </text>
      <text x="144" y="130" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="10" fill="var(--obs-accent)">
        IndexedDB · All 8 Modules
      </text>
      <text x="144" y="154" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="9.5" fill="var(--obs-ink-muted)">
        Encryption key never leaves browser
      </text>

      {/* Direct BYOK AI Path (Upper Right) */}
      <path d="M274 96 L402 96" fill="none" stroke="#1D6BFF" strokeWidth="1.6" strokeOpacity="0.45" />
      <path
        d="M274 96 L402 96"
        fill="none"
        stroke="#38BDF8"
        strokeWidth="2.2"
        strokeDasharray="16 110"
        className={reducedMotion ? undefined : 'mecha-packet-flow'}
      />
      <polygon
        points="414,62 624,62 624,116 610,130 400,130 400,76"
        fill="var(--obs-l1)"
        stroke="var(--obs-rim-muted)"
        strokeWidth="1.2"
      />
      <text x="512" y="92" textAnchor="middle" fontFamily="var(--font-display)" fontSize="13" fontWeight="700" fill="var(--obs-ink)">
        Your AI Provider
      </text>
      <text x="512" y="111" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="9.5" fill="var(--obs-ink-secondary)">
        Browser-direct · BYOK default
      </text>

      {/* Optional Encrypted Sync Path (Lower Right) */}
      <path
        d={e2eeActive ? 'M274 162 L400 162' : 'M274 162 L334 162'}
        fill="none"
        stroke={e2eeActive ? '#00E599' : 'var(--obs-rim-muted)'}
        strokeWidth={e2eeActive ? '2.2' : '1.4'}
        strokeDasharray={e2eeActive ? undefined : '4 5'}
      />
      {e2eeActive ? (
        <path
          d="M274 162 L400 162"
          fill="none"
          stroke="#34F5B4"
          strokeWidth="2.6"
          strokeDasharray="16 64"
          className={reducedMotion ? undefined : 'mecha-packet-flow'}
        />
      ) : (
        <g>
          <line x1="336" y1="155" x2="348" y2="169" stroke="#FF5A1F" strokeWidth="1.8" />
          <line x1="348" y1="155" x2="336" y2="169" stroke="#FF5A1F" strokeWidth="1.8" />
        </g>
      )}

      <polygon
        points="414,146 624,146 624,200 610,214 400,214 400,160"
        fill="var(--obs-l1)"
        stroke={e2eeActive ? '#00E599' : 'var(--obs-hairline)'}
        strokeWidth="1.3"
        strokeDasharray={e2eeActive ? undefined : '5 5'}
        opacity={e2eeActive ? 1 : 0.62}
      />
      <text x="512" y="176" textAnchor="middle" fontFamily="var(--font-display)" fontSize="13" fontWeight="700" fill="var(--obs-ink)">
        Optional Encrypted Sync
      </text>
      <text
        x="512"
        y="195"
        textAnchor="middle"
        fontFamily="var(--font-mono)"
        fontSize="9.5"
        fill={e2eeActive ? 'var(--obs-emerald)' : 'var(--obs-ink-muted)'}
      >
        {e2eeActive ? 'AES-256-GCM ciphertext only' : 'Disconnected · 0 bytes uploaded'}
      </text>
    </svg>
  );
};
