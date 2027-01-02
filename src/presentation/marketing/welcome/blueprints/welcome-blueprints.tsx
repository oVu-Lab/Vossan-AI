import React, { useState } from 'react';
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

function fire(e: React.MouseEvent<HTMLButtonElement>) {
  armPulse(e.nativeEvent);
  pulse(1, e.currentTarget);
}

export const ModulesBlueprintPanel: React.FC = () => {
  const [index, setIndex] = useState(0);
  const active = FEATURE_MODULES[index]!;
  const ActiveIcon = FEATURE_ICONS[active.icon];
  return (
    <div className="wx-bay">
      <ul data-testid="modules-grid" className="wx-catalog" aria-label="Module previews">
        {FEATURE_MODULES.map((m, i) => {
          const Icon = FEATURE_ICONS[m.icon];
          return (
            <li key={m.slug}>
              <button type="button" data-testid={`module-card-${m.slug}`} aria-pressed={i === index}
                aria-controls="module-preview" data-active={i === index}
                onClick={e => { setIndex(i); fire(e); }}>
                <Icon className="h-5 w-5 shrink-0" /><span>{m.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <article id="module-preview" data-testid="modules-active-bay" data-active-module={active.slug} aria-live="polite">
        <div data-testid="modules-optical-canvas" aria-hidden="true"><ActiveIcon className="h-12 w-12" /></div>
        <h3 data-testid="modules-active-title">{active.name}</h3>
        <div>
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
      <g stroke="currentColor" strokeWidth="3" fill="none" strokeLinecap="round">
        <path d="M135 86H284M271 75l13 11-13 11" />
        {sync && <path d="M356 86H505M492 75l13 11-13 11" />}
        <rect x="60" y="60" width="68" height="52" rx="6" />
        <path d="M60 73H128M70 67h3" />
        <rect x="295" y="75" width="50" height="42" rx="7" />
        <path d="M305 75V64a15 15 0 0 1 30 0v11M320 91v10" />
        <path d="M532 108a18 18 0 0 1-2-36 24 24 0 0 1 46 6 15 15 0 0 1 0 30Z" />
        {!sync && <path d="M519 118l58-66" />}
      </g>
      <g fontSize="24" fontWeight="600" textAnchor="middle" fill="var(--wx-ink)">
        <text x="94" y="158">Browser</text>
        <text x="320" y="158">{sync ? 'Encrypt' : 'Local vault'}</text>
        <text x="548" y="158">{sync ? 'Sync' : 'Sync off'}</text>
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
            onClick={e => { setSync(false); fire(e); }}>Local only</button>
          <button type="button" data-testid="privacy-mode-e2ee" aria-pressed={sync}
            onClick={e => { setSync(true); fire(e); }}>Encrypted sync</button>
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
