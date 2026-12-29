import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useReducedMotionSafe } from '../../../design-system/motion';
import { EXTRA_SYSTEMS, FEATURE_MODULES } from '../../featuresData';
import { FEATURE_ICONS } from '../../featureIcons';
import { ModuleArmamentSchematic, PrivacyVaultSchematic } from '../../WelcomeMechaVisuals';

export const PRIVACY_PILLARS = [
  { color: 'var(--obs-cryo)', title: 'Local vault by default', text: 'Everything lives in IndexedDB on your device. No account or sign-up wall required.' },
  { color: 'var(--obs-cobalt)', title: 'Direct AI connection', text: 'Connect your own API key directly from your browser. Requests never pass through Vossan servers.' },
  { color: 'var(--obs-emerald)', title: 'Optional end-to-end sync', text: 'Turn on cloud sync only if you want multi-device backup. Sensitive records are encrypted with AES-256-GCM before upload.' },
] as const;

export const ModulesBlueprintPanel: React.FC = () => {
  const [activeSlug, setActiveSlug] = useState<string>(FEATURE_MODULES[0]?.slug ?? 'ai-coach');
  const active = FEATURE_MODULES.find((m) => m.slug === activeSlug) ?? FEATURE_MODULES[0]!;
  const ActiveIcon = FEATURE_ICONS[active.icon];
  return (
    <>
      <div className="mt-6 grid lg:grid-cols-12 gap-5 lg:gap-0 items-stretch">
        <ul data-testid="modules-grid" className="lg:col-span-4 flex lg:flex-col lg:justify-between lg:h-full gap-1.5 overflow-x-auto snap-x snap-mandatory pb-1 lg:pb-0 lg:pr-5">
          {FEATURE_MODULES.map((m, idx) => {
            const Icon = FEATURE_ICONS[m.icon];
            const isActive = m.slug === active.slug;
            return (
              <li key={m.slug} className="relative shrink-0 snap-start min-w-[164px] lg:min-w-0 flex items-center">
                <Link to={`/features/${m.slug}`} data-testid={`module-card-${m.slug}`} data-active={isActive ? 'true' : 'false'} onMouseEnter={() => setActiveSlug(m.slug)} onFocus={() => setActiveSlug(m.slug)} className="obs-module-row group focus-visible:outline-2 focus-visible:outline-[var(--obs-cryo)]">
                  <span className="flex items-center gap-2.5 lg:gap-3 min-w-0">
                    <span className="font-mono text-[10px] font-bold tracking-[0.14em] text-[var(--obs-accent)] shrink-0">{String(idx + 1).padStart(2, '0')}</span>
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[var(--obs-cryo)]' : 'text-[var(--obs-ink-muted)]'}`} aria-hidden="true" />
                    <span className="font-display text-sm font-semibold text-[var(--obs-ink)] truncate">{m.name}</span>
                  </span>
                  <ArrowRight className={`hidden lg:block w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[var(--obs-cryo)]' : 'text-[var(--obs-ink-muted)]'}`} aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
        <div data-testid="modules-active-bay" data-active-module={active.slug} className="obs-monolith obs-monolith-lead lg:col-span-8">
          <div className="obs-monolith-bevel obs-pointer-reactive"><div className="obs-monolith-face p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0"><ActiveIcon className="w-5 h-5 text-[var(--obs-accent)] shrink-0" aria-hidden="true" /><div className="min-w-0"><h3 data-testid="modules-active-title" className="font-display text-xl sm:text-2xl font-bold text-[var(--obs-ink)] truncate">{active.name}</h3><p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--obs-ink-muted)]">{active.tagline}</p></div></div>
              <Link to={`/features/${active.slug}`} data-testid="modules-active-spec-link" className="obs-cta-sm obs-stack-tight inline-flex items-center min-h-[40px] px-5 font-mono text-xs font-bold uppercase tracking-[0.1em] shrink-0"><span>Explore {active.name.split(' ')[0]}</span><ArrowRight className="w-4 h-4" aria-hidden="true" /></Link>
            </div>
            <ModuleArmamentSchematic icon={active.icon} code={active.code} />
            <div className="pt-5 border-t border-[var(--obs-hairline)] grid sm:grid-cols-2 gap-6 items-start">
              <p className="text-xs sm:text-sm leading-relaxed text-[var(--obs-ink-secondary)]">{active.summary}</p>
              <ul className="obs-stack-tight flex flex-col sm:border-l sm:border-[var(--obs-hairline)] sm:pl-5">{active.highlights.slice(0, 2).map((h) => <li key={h} className="obs-stack-tight flex items-start text-xs sm:text-sm leading-relaxed text-[var(--obs-ink-secondary)]"><span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 bg-[var(--obs-cryo)]" /><span>{h}</span></li>)}</ul>
            </div>
          </div></div>
        </div>
      </div>
      <div className="obs-stack-group mt-6 pt-4 border-t border-[var(--obs-hairline)] flex flex-wrap items-center">
        <span className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[var(--obs-ink-muted)]">Also built in:</span>
        {EXTRA_SYSTEMS.map((s) => <span key={s} className="font-mono text-xs text-[var(--obs-ink-secondary)]">{s}</span>)}
      </div>
    </>
  );
};

export const PrivacyBlueprintPanel: React.FC = () => {
  const reducedMotion = useReducedMotionSafe();
  const [mode, setMode] = useState<'local' | 'e2ee'>('local');
  return (
    <div className="obs-stack-module mt-8 grid lg:grid-cols-12 items-center">
      <div className="obs-monolith lg:col-span-8"><div className="obs-monolith-bevel obs-pointer-reactive"><div className="obs-monolith-face p-6 sm:p-8 flex flex-col gap-6">
        <div className="obs-stack-group flex flex-wrap items-center justify-between pb-4 border-b border-[var(--obs-hairline)]"><div className="obs-stack-tight inline-flex items-center" role="group" aria-label="Privacy architecture mode"><button type="button" data-testid="privacy-mode-local" aria-pressed={mode === 'local'} onClick={() => setMode('local')} className="obs-mode-btn font-mono text-xs font-semibold uppercase tracking-[0.1em] cursor-pointer"><span aria-hidden="true" className="h-2 w-2" style={{ backgroundColor: mode === 'local' ? '#38BDF8' : 'var(--obs-rim-muted)' }} /><span>Local-Only</span></button><button type="button" data-testid="privacy-mode-e2ee" data-tone="emerald" aria-pressed={mode === 'e2ee'} onClick={() => setMode('e2ee')} className="obs-mode-btn font-mono text-xs font-semibold uppercase tracking-[0.1em] cursor-pointer"><span aria-hidden="true" className="h-2 w-2" style={{ backgroundColor: mode === 'e2ee' ? '#00E599' : 'var(--obs-rim-muted)' }} /><span>Optional E2EE</span></button></div><span data-testid="privacy-mode-status" className="font-mono text-xs font-bold uppercase tracking-[0.12em] text-[var(--obs-emerald)]">{mode === 'local' ? '0 bytes uploaded' : 'AES-256-GCM active'}</span></div>
        <PrivacyVaultSchematic mode={mode} reducedMotion={reducedMotion} />
      </div></div></div>
      <ul className="lg:col-span-4 flex flex-col gap-3.5">{PRIVACY_PILLARS.map(({ color, title, text }, idx) => <li key={title} className="obs-plinth p-5 flex items-start gap-4"><span aria-hidden="true" className="mt-1 h-10 w-[3px] shrink-0" style={{ backgroundColor: color }} /><div className="min-w-0 flex flex-col gap-1"><span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">0{idx + 1}</span><h3 className="font-display text-base font-bold text-[var(--obs-ink)]">{title}</h3><p className="text-sm leading-relaxed text-[var(--obs-ink-secondary)]">{text}</p></div></li>)}</ul>
    </div>
  );
};
