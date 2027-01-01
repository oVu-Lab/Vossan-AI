import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { LockRail } from '../LockRail';
import { StaticHud } from '../sections/MarketingLayout';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { FEATURE_MODULES } from '../../featuresData';
import { FEATURE_ICONS } from '../../featureIcons';
import { armPulse, pulse } from '../pulse';

const captions = [
  'Choose which goals and habits to share with your coach. Bring your own key to ask for a plan or a weekly review.',
  'See 91 days of activity at a glance. Log partial progress and adjust each habit’s schedule.',
  'Turn a goal into milestones. Linked tasks and habits update your progress as you complete them.',
  'Prioritize today’s tasks and reserve focus blocks. Check the whole week in your calendar.',
  'Link a timed session to a goal and see your focused minutes in daily and weekly reports.',
  'Build workout templates, run guided sessions and compare sets and reps across your training history.',
  'Log a meal by hand or use your own AI key to estimate it from a photo. Review estimates before saving.',
  'Use a guided breathing pattern or a brief posture check between blocks of deep work.',
] as const;

const profiles = [
  'M40 112H119L175 56H283L335 108H452L511 49H600',
  'M40 148H112V125H195V103H276V84H356V58H430V35H600',
  'M40 156H114L215 55L277 117L336 58L373 95L446 22H600',
  'M40 145H101V91H258V120H328V43H495V112H600',
  'M40 111H164L185 90L212 135L253 28L287 166L319 59L346 111H600',
  'M40 145H96L142 56L188 145H248L294 43L340 145H400L446 26L492 145H600',
  'M40 135H151L200 86H270L322 34H430L468 72H600',
  'M40 142Q81 142 111 87T182 32T253 87T324 142T395 87T466 32T537 87T600 142',
] as const;

// Illustrative marks describe the tool, never fabricated user measurements.
function TraceMarks({ index }: { index: number }) {
  switch (index) {
    case 0:
      return <g fill="var(--wx-plate-2)" stroke="currentColor" strokeWidth="3">
        {[[119,112],[175,56],[283,56],[335,108],[452,108],[511,49]].map(([x,y]) =>
          <path key={x} d={`M${x} ${y-7}l7 7-7 7-7-7Z`} />)}
      </g>;
    case 1:
      return <g fill="currentColor">{Array.from({length: 35}, (_,i) =>
        <rect stroke="none" key={i} x={458 + i%7*20} y={58 + Math.floor(i/7)*20} width="15" height="15" opacity={.2 + i%6*.15} />)}</g>;
    case 2:
      return <path d="M114 156V94l30 9-30 10M277 117V55l30 9-30 10M446 22V4h34l-12 9 12 9Z" fill="var(--wx-ignite-text)" stroke="currentColor" strokeWidth="2" />;
    case 3:
      return <g fill="currentColor">{[106,162,218,334,390,446].map((x,i) =>
        <rect stroke="none" key={x} x={x} y={i < 3 ? 98 : 50} width="44" height={i < 3 ? 16 : 52} opacity=".5" />)}</g>;
    case 4:
      return <path d="M252 14V181M223 28H283M69 157H572" stroke="var(--wx-ignite-text)" strokeDasharray="5 5" strokeWidth="2" />;
    case 5:
      return <g fill="currentColor">{[142,294,446].map((x,i) =>
        <path stroke="none" key={x} d={`M${x-27} 145l27 -${78+i*13} 27 ${78+i*13}Z`} opacity=".62" />)}</g>;
    case 6:
      return <g fill="var(--wx-ignite-text)">{[60,85,115,92,104,71,52].map((value,i) =>
        <rect stroke="none" key={i} x={360+i*31} y={158-value} height={value} width="18" opacity=".72" />)}</g>;
    default:
      return <path d={profiles[index]} transform="translate(0 182) scale(1 -1)" stroke="var(--wx-ignite-text)" strokeWidth="2" strokeDasharray="5 6" />;
  }
}

function OpticalTrace({ index }: { index: number }) {
  const d = profiles[index];
  return (
    <svg viewBox="0 0 640 192" className="wx-trace" data-testid="modules-optical-canvas" aria-hidden="true">
      <defs>
        <pattern id="wx-ticks" width="32" height="32" patternUnits="userSpaceOnUse">
          <path d="M32 0H0V32" fill="none" stroke="currentColor" opacity=".32" />
          <path d="M0 0H3M0 0V3" stroke="currentColor" opacity=".7" />
        </pattern>
        <linearGradient id="wx-trail" x1="0%" x2="0%" y1="0%" y2="100%">
          <stop stopColor="currentColor" stopOpacity=".55" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path fill="url(#wx-ticks)" d="M0 0H640V192H0Z" />
      <g fill="none" stroke="currentColor">
        <path d="M0 28V1H28M612 1H639V28M0 164V191H28M612 191H639V164" strokeWidth="3" />
        {Array.from({ length: 12 }, (_, n) => (
          <path key={n} d={d} opacity={.38 - n * .025} transform={`translate(${-n * 1.4} ${n * 3.1})`} />
        ))}
        <path d={`${d} V192 H40Z`} fill="url(#wx-trail)" stroke="none" />
        <path d={d} strokeWidth="3" />
        <TraceMarks index={index} />
        <path className="wx-stream" pathLength="100" d={d} strokeWidth="5" strokeDasharray="12 88" />
      </g>
    </svg>
  );
}

function fire(e: React.MouseEvent<HTMLButtonElement>) {
  armPulse(e.nativeEvent);
  pulse(1, e.currentTarget);
}

export const ModulesBlueprintPanel: React.FC = () => {
  const [index, setIndex] = useState(0);
  const [aim, setAim] = useState<number | null>(null);
  const fixed = React.useContext(StaticHud);
  const active = FEATURE_MODULES[index]!;
  return (
    <div className="wx-bay">
      <ul data-testid="modules-grid" className="wx-catalog" aria-label="Module previews">
        {FEATURE_MODULES.map((m, i) => {
          const Icon = FEATURE_ICONS[m.icon];
          return (
            <li key={m.slug}>
              <button type="button" data-testid={`module-card-${m.slug}`} aria-pressed={i === index}
                aria-controls="module-preview" data-active={i === index}
                onPointerEnter={e => { if (e.pointerType === 'mouse') setAim(i); }}
                onPointerLeave={() => setAim(null)}
                onClick={e => { setIndex(i); fire(e); }}>
                {(aim ?? index) === i && <LockRail id="wx-module" />}
                <b>0{i + 1}</b><Icon className="h-5 w-5 shrink-0" /><span>{m.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <article id="module-preview" data-testid="modules-active-bay" data-active-module={active.slug} aria-live="polite">
        <div className="flex justify-between gap-3 items-center">
          <h3 data-testid="modules-active-title">{active.name}</h3>
          <b>{active.code}</b>
        </div>
        <div className="wx-projection">
          <OpticalTrace index={index} />
          {!fixed && (
            <AnimatePresence initial={false}>
              <motion.i key={active.slug} aria-hidden="true" initial={{ scaleX: 0 }}
                animate={{ scaleX: 1, opacity: [1, 1, 0] }} exit={{ opacity: 0 }} transition={{ duration: 0.34, ease: 'easeOut' }} />
            </AnimatePresence>
          )}
        </div>
        <div className="flex gap-3 md:gap-6 flex-wrap items-center justify-between">
          <p>{captions[index]}</p>
          <Link to={`/features/${active.slug}`} data-testid="modules-active-spec-link" className="wx-spec">
            Explore <ArrowRight size={17} aria-hidden />
          </Link>
        </div>
      </article>
    </div>
  );
};

function DataFlow({ sync }: { sync: boolean }) {
  return (
    <svg viewBox="0 0 640 204" data-testid="privacy-airgap-svg" className="wx-trace" aria-hidden="true">
      <defs>
        <g id="wx-memory">
          <path d="M0 0L74 -35L148 0V9L74 44L0 9Z" fill="var(--wx-plate-1)" stroke="currentColor" />
          <path d="M0 0L74 -35L148 0L74 35Z" fill="currentColor" opacity=".16" />
          <path d="M0 0L74 35L148 0M74 35V44" fill="none" stroke="currentColor" />
          <path d="M12 8L36 19M40 21L46 24" stroke="currentColor" strokeWidth="3" />
        </g>
      </defs>
      <path d="M14 77H625M14 108H625M14 139H625" stroke="currentColor" strokeDasharray="2 6" opacity=".36" />
      <g fill="none" stroke="currentColor">
        <path d="M122 85H290" />
        <path d="M122 85H290" className="wx-stream" strokeWidth="4" strokeDasharray="21 79" />
        {sync && <>
          <path d="M358 85H535" />
          <path d="M358 85H535M535 96H358" className="wx-stream" strokeWidth="4" strokeDasharray="21 79" />
        </>}
      </g>
      <g transform="translate(25 64)">
        <use href="#wx-memory" y="31" />
        <use href="#wx-memory" y="15" />
        <use href="#wx-memory" />
        <path d="M48 0L74 -12L100 0L74 12Z" fill="currentColor" />
      </g>
      <g transform="translate(320 85)" className="wx-lock" data-sync={sync}>
        <path d="M0 -57L49 -33V20L16 51H-16L-49 20V-33Z" fill="var(--wx-plate-1)" stroke="currentColor" strokeWidth="2" />
        <path d="M-14 -4V-15L-8 -21H8L14 -15V-4M-20 -4H20V23H-20ZM0 4V15" fill="none" stroke="currentColor" strokeWidth="5" />
      </g>
      <g transform="translate(470 63)" opacity={sync ? 1 : .45}>
        <use href="#wx-memory" y="31" />
        <use href="#wx-memory" y="15" />
        <use href="#wx-memory" />
      </g>
      {!sync && <path d="M503 134L584 36" stroke="var(--wx-ignite-text)" strokeWidth="5" />}
      <g fontSize="21" fontWeight="700" textAnchor="middle" fill="var(--wx-ink)">
        <text x="98" y="189">Browser</text>
        <text x="320" y="189">{sync ? 'Encrypt' : 'Local vault'}</text>
        <text x="545" y="189">{sync ? 'Sync' : 'Sync off'}</text>
      </g>
    </svg>
  );
}

export const PrivacyBlueprintPanel: React.FC = () => {
  const [sync, setSync] = useState(false);
  return (
    <div className="wx-split">
      <div>
        <div className="wx-choice" role="group" aria-label="Privacy preview">
          <button type="button" data-testid="privacy-mode-local" aria-pressed={!sync}
            onClick={e => { setSync(false); fire(e); }}>Local only{!sync && <LockRail id="wx-route" />}</button>
          <button type="button" data-testid="privacy-mode-e2ee" aria-pressed={sync}
            onClick={e => { setSync(true); fire(e); }}>Encrypted sync{sync && <LockRail id="wx-route" />}</button>
        </div>
        <h3 role="status" data-testid="privacy-mode-status">{sync ? 'Encrypted before upload' : 'Stored on this device'}</h3>
        <p>{sync
          ? 'With sync enabled, your browser encrypts opted-in reflections and AI Coach history with AES-256-GCM before sending them to the cloud.'
          : 'Your workspace runs in this browser using IndexedDB. No account is required. Export a copy before clearing site data.'}</p>
        <Link className="wx-spec" to="/privacy">Read privacy policy <ArrowRight size={17} aria-hidden /></Link>
      </div>
      <DataFlow sync={sync} />
    </div>
  );
};
