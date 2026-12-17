import React from 'react';
import type { FeatureIconKey } from './featuresData';

/* -------------------------------------------------------------------------- */
/* Pass 2 Lazy-Loaded High-Density Tactical Hardware Viewports                */
/* Replaces sparse wireframes with multi-layer Z=-1 recessed instrument HUDs  */
/* and a physical armored firewall bulkhead schematic for #privacy.           */
/* -------------------------------------------------------------------------- */

const SchematicFrame: React.FC<{
  code: string;
  subtitle: string;
  metrics: ReadonlyArray<{ k: string; v: string }>;
  children: React.ReactNode;
}> = ({ code, subtitle, metrics, children }) => (
  <div className="obs-recessed-well relative w-full h-full min-h-60 p-4 flex flex-col justify-between overflow-hidden">
    <div className="relative z-10 flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--obs-hairline)]">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="h-2 w-2 bg-[var(--obs-accent)]" />
        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--obs-accent)]">
          {code} // LIVE HARDWARE TELEMETRY
        </span>
      </div>
      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--obs-ink-muted)]">
        {subtitle}
      </span>
    </div>

    <div className="relative z-10 flex-1 flex items-center justify-center py-3">
      {children}
    </div>

    <div className="relative z-10 pt-2.5 border-t border-[var(--obs-hairline)] grid grid-cols-3 gap-2">
      {metrics.map((m) => (
        <div key={m.k} className="flex flex-col">
          <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
            {m.k}
          </span>
          <span className="font-mono text-xs font-bold tabular-nums text-[var(--obs-ink)]">
            {m.v}
          </span>
        </div>
      ))}
    </div>
  </div>
);

export const ModuleArmamentSchematic: React.FC<{ icon: FeatureIconKey; code: string }> = ({ icon, code }) => {
  if (icon === 'coach') {
    const bars = [26, 48, 72, 92, 64, 84, 52, 96, 78, 60, 88, 42, 70, 56];
    return (
      <SchematicFrame
        code={code}
        subtitle="NEURAL CONTEXT GATE · BYOK"
        metrics={[
          { k: 'ROUTING', v: 'BROWSER-DIRECT' },
          { k: 'SCOPE', v: 'OPT-IN SLICES' },
          { k: 'APPROVAL', v: 'EXPLICIT GATE' },
        ]}
      >
        <svg viewBox="0 0 460 156" className="w-full h-auto max-h-40" aria-hidden="true">
          {/* Left: Context Gate Bus */}
          <rect x="12" y="14" width="128" height="128" fill="var(--obs-slab-top)" stroke="var(--obs-rim-muted)" strokeWidth="1" />
          <text x="22" y="32" fontFamily="var(--font-mono)" fontSize="8.5" fontWeight="700" fill="var(--obs-accent)">CONTEXT GATES</text>
          {[
            { y: 46, lbl: 'HABITS · 91D', on: true },
            { y: 70, lbl: 'GOALS · 3 ACT', on: true },
            { y: 94, lbl: 'FOCUS · 2H14M', on: true },
            { y: 118, lbl: 'JOURNAL · OFF', on: false },
          ].map((g) => (
            <g key={g.lbl}>
              <rect x="20" y={g.y} width="112" height="18" fill="var(--obs-l1)" stroke={g.on ? '#1D6BFF' : 'var(--obs-hairline)'} strokeWidth="1" />
              <rect x="24" y={g.y + 5} width="4" height="8" fill={g.on ? '#38BDF8' : 'var(--obs-ink-muted)'} />
              <text x="34" y={g.y + 12.5} fontFamily="var(--font-mono)" fontSize="8.5" fill={g.on ? 'var(--obs-ink)' : 'var(--obs-ink-muted)'}>
                {g.lbl}
              </text>
            </g>
          ))}
          {/* Center bus traces */}
          <path d="M140 55 L176 55 L192 78 L212 78" fill="none" stroke="#38BDF8" strokeWidth="1.6" />
          <path d="M140 79 L212 79" fill="none" stroke="#1D6BFF" strokeWidth="2" />
          <path d="M140 103 L176 103 L192 80 L212 80" fill="none" stroke="#38BDF8" strokeWidth="1.6" />
          {/* Right: Spectral Synthesis Bay */}
          <rect x="212" y="14" width="236" height="128" fill="var(--obs-slab-top)" stroke="#1D6BFF" strokeWidth="1.2" />
          <text x="224" y="32" fontFamily="var(--font-mono)" fontSize="8.5" fontWeight="700" fill="var(--obs-accent)">ACTION PROPOSAL SPECTRUM</text>
          {bars.map((h, i) => {
            const x = 224 + i * 15.2;
            const bh = h * 0.78;
            return (
              <g key={i}>
                <rect x={x} y={124 - bh} width="10" height={bh} fill={i === 7 || i === 3 ? '#38BDF8' : '#1D6BFF'} fillOpacity={0.35 + h / 145} />
                <rect x={x} y={124 - bh} width="10" height="2" fill="#93C5FD" />
              </g>
            );
          })}
          <line x1="224" y1="124" x2="436" y2="124" stroke="var(--obs-rim-muted)" strokeWidth="1" />
        </svg>
      </SchematicFrame>
    );
  }

  if (icon === 'habits') {
    const grid = [
      [1, 3, 4, 2, 4, 3, 4, 4, 2, 3, 4, 4],
      [2, 4, 3, 4, 4, 2, 3, 4, 4, 4, 3, 4],
      [1, 2, 4, 3, 2, 4, 4, 3, 4, 2, 4, 4],
      [3, 4, 4, 3, 4, 4, 2, 4, 3, 4, 4, 4],
    ];
    return (
      <SchematicFrame
        code={code}
        subtitle="91-DAY CONSISTENCY MATRIX"
        metrics={[
          { k: 'ACTIVE STREAK', v: '14 DAYS' },
          { k: 'COMPLETION', v: '87.4%' },
          { k: 'VAULT', v: 'INDEXEDDB' },
        ]}
      >
        <svg viewBox="0 0 460 156" className="w-full h-auto max-h-40" aria-hidden="true">
          <rect x="12" y="12" width="436" height="132" fill="var(--obs-slab-top)" stroke="var(--obs-rim-muted)" strokeWidth="1" />
          {grid.map((row, r) =>
            row.map((val, c) => {
              const x = 28 + c * 34;
              const y = 26 + r * 26;
              const isToday = r === 3 && c === 11;
              return (
                <g key={`${r}-${c}`}>
                  <rect
                    x={x}
                    y={y}
                    width="26"
                    height="18"
                    fill={val >= 4 ? '#1D6BFF' : val === 3 ? '#2563EB' : 'var(--obs-l1)'}
                    fillOpacity={val >= 4 ? 0.92 : val === 3 ? 0.55 : val === 2 ? 0.85 : 0.45}
                    stroke={isToday ? '#38BDF8' : 'var(--obs-hairline)'}
                    strokeWidth={isToday ? 1.8 : 0.8}
                  />
                  {val >= 4 && <rect x={x} y={y} width="26" height="2" fill="#7DD3FC" />}
                </g>
              );
            }),
          )}
          <text x="28" y="136" fontFamily="var(--font-mono)" fontSize="8.5" fill="var(--obs-ink-muted)">W-12 BASELINE</text>
          <text x="432" y="136" textAnchor="end" fontFamily="var(--font-mono)" fontSize="8.5" fontWeight="700" fill="var(--obs-accent)">TODAY · 4/4 LOCKED</text>
        </svg>
      </SchematicFrame>
    );
  }

  if (icon === 'goals') {
    return (
      <SchematicFrame
        code={code}
        subtitle="MISSION WAYPOINT VECTOR"
        metrics={[
          { k: 'ACTIVE MISSIONS', v: '03' },
          { k: 'MILESTONES', v: '11 / 14' },
          { k: 'LINKED HABITS', v: 'AUTO-SYNC' },
        ]}
      >
        <svg viewBox="0 0 460 156" className="w-full h-auto max-h-40" aria-hidden="true">
          <rect x="12" y="12" width="436" height="132" fill="var(--obs-slab-top)" stroke="var(--obs-rim-muted)" strokeWidth="1" />
          {[42, 78, 114].map((y) => (
            <line key={y} x1="24" y1={y} x2="436" y2={y} stroke="var(--obs-hairline)" strokeDasharray="3 6" />
          ))}
          <path d="M40 114 L148 114 L196 78 L312 78 L358 42 L420 42" fill="none" stroke="var(--obs-rim-muted)" strokeWidth="2" />
          <path d="M40 114 L148 114 L196 78 L312 78" fill="none" stroke="#1D6BFF" strokeWidth="3" />
          {[
            { x: 40, y: 114, lbl: 'INIT', done: true },
            { x: 148, y: 114, lbl: 'M-01', done: true },
            { x: 196, y: 78, lbl: 'M-02', done: true },
            { x: 312, y: 78, lbl: 'ACTIVE 78%', done: true, focus: true },
            { x: 420, y: 42, lbl: 'TARGET', done: false },
          ].map((pt) => (
            <g key={pt.lbl}>
              <polygon
                points={`${pt.x},${pt.y - 9} ${pt.x + 9},${pt.y} ${pt.x},${pt.y + 9} ${pt.x - 9},${pt.y}`}
                fill={pt.focus ? '#38BDF8' : pt.done ? '#1D6BFF' : 'var(--obs-l1)'}
                stroke={pt.done ? '#93C5FD' : 'var(--obs-rim-muted)'}
                strokeWidth="1.5"
              />
              <text x={pt.x} y={pt.y + 22} textAnchor="middle" fontFamily="var(--font-mono)" fontSize="8.5" fontWeight={pt.focus ? '700' : '500'} fill={pt.focus ? 'var(--obs-accent)' : 'var(--obs-ink-muted)'}>
                {pt.lbl}
              </text>
            </g>
          ))}
        </svg>
      </SchematicFrame>
    );
  }

  if (icon === 'planner') {
    const blocks = [
      { x: 34, w: 120, y: 26, lbl: '09:00 · DEEP SPEC', dur: '90M', done: true },
      { x: 164, w: 132, y: 64, lbl: '11:30 · ARCH REVIEW', dur: '45M', done: true },
      { x: 306, w: 122, y: 102, lbl: '17:00 · SHIP BUILD', dur: '60M', done: false },
    ];
    return (
      <SchematicFrame
        code={code}
        subtitle="CHRONO FLIGHT SCHEDULE"
        metrics={[
          { k: 'TIME BLOCKS', v: '03 ARMED' },
          { k: 'OFFLINE', v: '100% LOCAL' },
          { k: 'NEXT ACTION', v: 'AUTO-SORT' },
        ]}
      >
        <svg viewBox="0 0 460 156" className="w-full h-auto max-h-40" aria-hidden="true">
          <rect x="12" y="12" width="436" height="132" fill="var(--obs-slab-top)" stroke="var(--obs-rim-muted)" strokeWidth="1" />
          {[34, 134, 234, 334, 428].map((x) => (
            <line key={x} x1={x} y1="16" x2={x} y2="140" stroke="var(--obs-hairline)" strokeDasharray="2 5" />
          ))}
          {blocks.map((b) => (
            <g key={b.lbl}>
              <rect x={b.x} y={b.y} width={b.w} height="28" fill="var(--obs-l1)" stroke={b.done ? '#38BDF8' : 'var(--obs-rim-muted)'} strokeWidth="1.2" />
              <rect x={b.x} y={b.y} width="4" height="28" fill={b.done ? '#1D6BFF' : 'var(--obs-ink-muted)'} />
              <text x={b.x + 10} y={b.y + 17} fontFamily="var(--font-mono)" fontSize="8.8" fontWeight="700" fill="var(--obs-ink)">
                {b.lbl}
              </text>
            </g>
          ))}
        </svg>
      </SchematicFrame>
    );
  }

  if (icon === 'focus') {
    return (
      <SchematicFrame
        code={code}
        subtitle="ARMORED CHRONO APERTURE"
        metrics={[
          { k: 'SESSION', v: '25:00 DEEP' },
          { k: 'TODAY', v: '2H 14M' },
          { k: 'REWARD', v: '+35 XP' },
        ]}
      >
        <svg viewBox="0 0 460 156" className="w-full h-auto max-h-40" aria-hidden="true">
          <rect x="12" y="12" width="436" height="132" fill="var(--obs-slab-top)" stroke="var(--obs-rim-muted)" strokeWidth="1" />
          {/* Left & Right Armored Shutter Jaws */}
          <polygon points="24,26 144,26 124,78 144,130 24,130" fill="var(--obs-l1)" stroke="#1D6BFF" strokeWidth="1.4" />
          <polygon points="436,26 316,26 336,78 316,130 436,130" fill="var(--obs-l1)" stroke="#1D6BFF" strokeWidth="1.4" />
          {/* Center Calibrated Aperture */}
          <circle cx="230" cy="78" r="50" fill="none" stroke="var(--obs-hairline)" strokeWidth="1.5" strokeDasharray="3 5" />
          <circle cx="230" cy="78" r="42" fill="none" stroke="#1D6BFF" strokeWidth="4" strokeDasharray="198 264" transform="rotate(-90 230 78)" />
          <circle cx="230" cy="78" r="34" fill="none" stroke="#38BDF8" strokeWidth="1.2" />
          <text x="230" y="83" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="18" fontWeight="800" fill="var(--obs-ink)">
            25:00
          </text>
        </svg>
      </SchematicFrame>
    );
  }

  if (icon === 'workouts') {
    const loads = [44, 62, 54, 78, 70, 88, 96];
    return (
      <SchematicFrame
        code={code}
        subtitle="TRAINING LOAD TELEMETRY"
        metrics={[
          { k: '7D VOLUME', v: '18,420 KG' },
          { k: 'SESSIONS', v: '4 / 5 WK' },
          { k: 'WEARABLE', v: 'NOT REQUIRED' },
        ]}
      >
        <svg viewBox="0 0 460 156" className="w-full h-auto max-h-40" aria-hidden="true">
          <rect x="12" y="12" width="436" height="132" fill="var(--obs-slab-top)" stroke="var(--obs-rim-muted)" strokeWidth="1" />
          <polyline
            points={loads.map((v, i) => `${56 + i * 58},${124 - v * 0.9}`).join(' ')}
            fill="none"
            stroke="#38BDF8"
            strokeWidth="2.2"
          />
          {loads.map((v, i) => {
            const x = 56 + i * 58;
            const y = 124 - v * 0.9;
            return (
              <g key={i}>
                <rect x={x - 10} y={y} width="20" height={124 - y} fill="#1D6BFF" fillOpacity="0.28" stroke="#1D6BFF" strokeWidth="1" />
                <rect x={x - 4} y={y - 4} width="8" height="8" fill={i === 6 ? '#38BDF8' : '#1D6BFF'} />
              </g>
            );
          })}
        </svg>
      </SchematicFrame>
    );
  }

  if (icon === 'nutrition') {
    return (
      <SchematicFrame
        code={code}
        subtitle="OPTICAL MACRO SCANNER"
        metrics={[
          { k: 'PROTEIN', v: '154 G' },
          { k: 'CARBS', v: '210 G' },
          { k: 'REVIEW', v: 'MANUAL LOCK' },
        ]}
      >
        <svg viewBox="0 0 460 156" className="w-full h-auto max-h-40" aria-hidden="true">
          <rect x="12" y="12" width="436" height="132" fill="var(--obs-slab-top)" stroke="var(--obs-rim-muted)" strokeWidth="1" />
          <rect x="30" y="28" width="124" height="100" fill="var(--obs-l1)" stroke="#38BDF8" strokeWidth="1.2" strokeDasharray="6 4" />
          <line x1="30" y1="78" x2="154" y2="78" stroke="#38BDF8" strokeWidth="2" />
          {[
            { y: 38, w: 196, lbl: 'PROTEIN · 42%', col: '#1D6BFF' },
            { y: 70, w: 158, lbl: 'CARBS · 34%', col: '#38BDF8' },
            { y: 102, w: 112, lbl: 'FATS · 24%', col: '#00E599' },
          ].map((m) => (
            <g key={m.lbl}>
              <rect x="182" y={m.y} width="244" height="14" fill="var(--obs-l1)" stroke="var(--obs-hairline)" />
              <rect x="182" y={m.y} width={m.w} height="14" fill={m.col} />
              <text x="182" y={m.y - 4} fontFamily="var(--font-mono)" fontSize="8.8" fontWeight="700" fill="var(--obs-ink-secondary)">
                {m.lbl}
              </text>
            </g>
          ))}
        </svg>
      </SchematicFrame>
    );
  }

  // breathing
  return (
    <SchematicFrame
      code={code}
      subtitle="COHERENCE RESONATOR · 4-4-4-4"
      metrics={[
        { k: 'CADENCE', v: 'BOX 4-4-4-4' },
        { k: 'CYCLE', v: '90 SEC RESET' },
        { k: 'PRIVACY', v: 'DEVICE ONLY' },
      ]}
    >
      <svg viewBox="0 0 460 156" className="w-full h-auto max-h-40" aria-hidden="true">
        <rect x="12" y="12" width="436" height="132" fill="var(--obs-slab-top)" stroke="var(--obs-rim-muted)" strokeWidth="1" />
        <path d="M28 110 L104 110 L156 42 L248 42 L300 110 L376 110 L424 42" fill="none" stroke="#1D6BFF" strokeWidth="2.6" />
        <path d="M28 110 L104 110 L156 42 L248 42 L300 110" fill="none" stroke="#38BDF8" strokeWidth="2.8" />
        {[
          [104, 110, 'INHALE 4S'],
          [156, 42, 'HOLD 4S'],
          [248, 42, 'EXHALE 4S'],
          [300, 110, 'HOLD 4S'],
        ].map(([x, y, lbl]) => (
          <g key={String(lbl)}>
            <rect x={Number(x) - 5} y={Number(y) - 5} width="10" height="10" fill="#38BDF8" stroke="#1D6BFF" strokeWidth="1.5" />
            <text x={Number(x)} y={Number(y) > 70 ? 130 : 30} textAnchor="middle" fontFamily="var(--font-mono)" fontSize="8.5" fill="var(--obs-ink-muted)">
              {String(lbl)}
            </text>
          </g>
        ))}
      </svg>
    </SchematicFrame>
  );
};

/* -------------------------------------------------------------------------- */
/* Split-Screen Physical Bulkhead Air-Gap Schematic for #privacy              */
/* -------------------------------------------------------------------------- */
export const PrivacyVaultSchematic: React.FC<{
  mode: 'local' | 'e2ee';
  reducedMotion: boolean;
}> = ({ mode, reducedMotion }) => {
  const e2eeActive = mode === 'e2ee';
  return (
    <div className="obs-recessed-well p-3 sm:p-4">
      <svg viewBox="0 0 640 288" className="w-full h-auto" role="img" aria-labelledby="privacy-diagram-desc">
        <desc id="privacy-diagram-desc">
          Split-screen physical bulkhead schematic comparing Local-Only default mode (air-gapped from cloud, 0 bytes uploaded)
          and Optional E2EE Sync (AES-256-GCM encrypted bridge across the firewall bulkhead).
        </desc>

        {/* Left Zone: LOCAL DEVICE CORE (Illuminated) */}
        <rect x="8" y="8" width="356" height="272" fill="var(--obs-slab-top)" stroke="#1D6BFF" strokeWidth="1.2" strokeOpacity="0.5" />
        <text x="22" y="28" fontFamily="var(--font-mono)" fontSize="9.5" fontWeight="700" fill="var(--obs-accent)" letterSpacing="1.4">
          ZONE A // LOCAL DEVICE CORE (AIR-GAPPED DEFAULT)
        </text>

        {/* Right Zone: EXTERNAL CLOUD ZONE (Dimmed unless E2EE bridged) */}
        <rect
          x="396"
          y="8"
          width="236"
          height="272"
          fill="var(--obs-l1)"
          stroke={e2eeActive ? '#00E599' : 'var(--obs-hairline)'}
          strokeWidth="1.2"
          strokeDasharray={e2eeActive ? undefined : '5 5'}
        />
        <text x="410" y="28" fontFamily="var(--font-mono)" fontSize="9.5" fontWeight="700" fill={e2eeActive ? 'var(--obs-emerald)' : 'var(--obs-ink-muted)'} letterSpacing="1.2">
          ZONE B // EXTERNAL NETWORK
        </text>

        {/* PHYSICAL ARMORED FIREWALL BULKHEAD WALL (x=372..388) */}
        <rect x="372" y="8" width="16" height="272" fill="var(--obs-l0)" stroke={e2eeActive ? '#00E599' : '#1D6BFF'} strokeWidth="1.4" />
        {[34, 62, 90, 118, 146, 174, 202, 230, 258].map((y) => (
          <line key={y} x1="374" y1={y} x2="386" y2={y - 10} stroke={e2eeActive ? '#00E599' : 'var(--obs-rim-muted)'} strokeWidth="1.2" />
        ))}

        {/* Local Direct BYOK Conduit (Inside/Direct) */}
        <path d="M186 122 L186 86 L256 86" fill="none" stroke="#1D6BFF" strokeWidth="2.4" strokeOpacity="0.45" />
        <path
          d="M186 122 L186 86 L256 86"
          fill="none"
          stroke="#38BDF8"
          strokeWidth="2.6"
          strokeDasharray="18 120"
          className={reducedMotion ? undefined : 'mecha-packet-flow'}
        />

        {/* Bulkhead Bridge Conduit (Severed in Local-Only, Live AES-256-GCM in E2EE) */}
        <path
          d={e2eeActive ? 'M340 198 L424 198' : 'M340 198 L368 198'}
          fill="none"
          stroke={e2eeActive ? '#00E599' : 'var(--obs-rim-muted)'}
          strokeWidth={e2eeActive ? '2.8' : '1.6'}
          strokeDasharray={e2eeActive ? undefined : '4 4'}
        />
        {e2eeActive ? (
          <path
            d="M340 198 L424 198"
            fill="none"
            stroke="#34F5B4"
            strokeWidth="3"
            strokeDasharray="16 64"
            className={reducedMotion ? undefined : 'mecha-packet-flow'}
          />
        ) : (
          <g>
            <line x1="374" y1="190" x2="386" y2="206" stroke="#FF5A1F" strokeWidth="2" />
            <line x1="386" y1="190" x2="374" y2="206" stroke="#FF5A1F" strokeWidth="2" />
          </g>
        )}

        {/* Local Vault Primary Chassis */}
        <g fontFamily="var(--font-mono)" letterSpacing="1">
          <polygon
            points="36,126 340,126 340,224 324,240 20,240 20,142"
            fill="var(--obs-l1)"
            stroke="#38BDF8"
            strokeWidth="1.8"
          />
          <rect x="26" y="148" width="4" height="72" fill="#1D6BFF" />
          <text x="184" y="168" textAnchor="middle" fill="var(--obs-ink)" fontSize="13" fontWeight="800">
            YOUR DEVICE VAULT
          </text>
          <text x="184" y="188" textAnchor="middle" fill="var(--obs-accent)" fontSize="10">
            INDEXEDDB · HABITS · GOALS · PLANNER · FOCUS
          </text>
          <text x="184" y="212" textAnchor="middle" fill="var(--obs-ink-muted)" fontSize="9.5">
            ENCRYPTION KEY NEVER LEAVES DEVICE
          </text>

          {/* Direct BYOK AI Node */}
          <polygon
            points="256,50 352,50 352,102 342,112 246,112 246,60"
            fill="var(--obs-l1)"
            stroke="#1D6BFF"
            strokeWidth="1.4"
          />
          <text x="299" y="77" textAnchor="middle" fill="var(--obs-ink)" fontSize="10" fontWeight="700">
            BYOK AI
          </text>
          <text x="299" y="95" textAnchor="middle" fill="var(--obs-ink-secondary)" fontSize="8.8">
            DIRECT LINK
          </text>

          {/* External Cloudflare E2EE Node */}
          <polygon
            points="436,158 614,158 614,228 600,242 422,242 422,172"
            fill="var(--obs-slab-top)"
            stroke={e2eeActive ? '#00E599' : 'var(--obs-rim-muted)'}
            strokeWidth="1.5"
            strokeDasharray={e2eeActive ? undefined : '5 4'}
            opacity={e2eeActive ? 1 : 0.6}
          />
          <rect x="428" y="176" width="3.5" height="48" fill={e2eeActive ? '#00E599' : 'var(--obs-rim-muted)'} />
          <text x="520" y="194" textAnchor="middle" fill="var(--obs-ink)" fontSize="11" fontWeight="700">
            CLOUDFLARE E2EE
          </text>
          <text x="520" y="214" textAnchor="middle" fill={e2eeActive ? 'var(--obs-emerald)' : 'var(--obs-ink-muted)'} fontSize="9.5">
            {e2eeActive ? 'CIPHERTEXT ONLY' : 'CIRCUIT SEVERED'}
          </text>

          {/* External Vossan Servers (Zero Key Access) */}
          <polygon
            points="436,52 614,52 614,104 602,116 424,116 424,64"
            fill="none"
            stroke="var(--obs-rim-muted)"
            strokeDasharray="3 4"
          />
          <text x="520" y="79" textAnchor="middle" fontSize="10.5" fill="var(--obs-ink-secondary)">
            VOSSAN SERVERS
          </text>
          <text x="520" y="97" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#FF5A1F">
            ZERO KEY ACCESS
          </text>
        </g>
      </svg>
    </div>
  );
};
