import { readTotal, subscribeTotal } from './welcome/demo/progress';
import { XP_PER_LEVEL } from './welcome/demoSeed';
import React, { Suspense, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { FAQ_ITEMS } from './faqData';
import { FEATURE_MODULES } from './featuresData';
import { HudTrigger } from './welcome/HudTrigger';
import { GITHUB_URL, LICENSE_NAME, MARKETING_FLAGS } from './marketingConfig';
import { useMarketingServices } from './MarketingServicesContext';
import { PLAN_SUMMARY } from './pricingData';
import { PreviewBoundary } from './welcome/sections/PreviewBoundary';

const WelcomeLiveDemo = React.lazy(() => import('./welcome/demo/welcome-demo'));
const ModulesBlueprintPanel = React.lazy(() =>
  import('./welcome/blueprints/welcome-blueprints').then((m) => ({ default: m.ModulesBlueprintPanel })),
);
const PrivacyBlueprintPanel = React.lazy(() =>
  import('./welcome/blueprints/welcome-blueprints').then((m) => ({ default: m.PrivacyBlueprintPanel })),
);

function Heading({ id, code, title, children }: {
  id: string; code: string; title: string; children?: React.ReactNode;
}) {
  return (
    <header className="wx-heading">
      <div>
        <span className="wx-datum">{code}</span>
        <h2 id={id}>{title}</h2>
      </div>
      {children && <p>{children}</p>}
    </header>
  );
}

function Preview({ id, fallback, children }: {
  id: string; fallback: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <PreviewBoundary anchorId={id} fallback={fallback}
      failed={<div data-preview-unavailable={id}>
        {id === 'demo' ? <p role="status">The interactive demo is offline. You can still launch your local workspace.</p> : fallback}
        <a className="wx-spec" href={`/welcome#${id}`} onClick={e => { e.preventDefault(); window.location.reload(); }}>Reload page</a>
      </div>}
      renderActive={() => <Suspense fallback={fallback}>{children}</Suspense>}
    />
  );
}

export const LiveDemoSection: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => (
  <section id="demo" aria-labelledby="demo-title" className="wx-zone">
    <Heading id="demo-title" code="01 / Live console" title="Reach level 13">
      Complete two quests (+20 XP each), log two habits (+15 each) and finish a 3-second sprint (+35).
    </Heading>
    <Preview id="demo" fallback={<p className="min-h-96" role="status">Loading demo…</p>}>
      <WelcomeLiveDemo onLaunch={onLaunch} />
    </Preview>
  </section>
);

export const ModulesSection: React.FC = () => (
  <section id="modules" aria-labelledby="modules-title" className="wx-zone">
    <Heading id="modules-title" code="02 / Modules" title="Eight ways to train">
      Pick a module to explore its tools. Your goals, focus sessions and training logs share one workspace.
    </Heading>
    <Preview id="modules" fallback={
      <ul className="wx-catalog">
        {FEATURE_MODULES.map(m => <li key={m.slug}><Link to={`/features/${m.slug}`}>{m.name}</Link></li>)}
      </ul>
    }>
      <ModulesBlueprintPanel />
    </Preview>
  </section>
);

export const PrivacySection: React.FC = () => (
  <section id="privacy" aria-labelledby="privacy-title" className="wx-zone">
    <Heading id="privacy-title" code="03 / Privacy" title="Control the data flow">
      Compare local storage with optional sync. This preview never changes your settings.
    </Heading>
    <Preview id="privacy" fallback={
      <p className="min-h-72">Your browser stores workspace data in IndexedDB. Optional sync encrypts sensitive records on your device before upload.</p>
    }>
      <PrivacyBlueprintPanel />
    </Preview>
  </section>
);

const steps = [
  ['Pick a target', 'Choose one outcome and break it into milestones.'],
  ['Lock in a habit', 'Link a repeatable action to the goal and give it time on your calendar.'],
  ['Beat your best', 'Run a focus session and track your minutes and streaks in the weekly report.'],
];

export const HowItWorksSection: React.FC = () => (
  <section id="how" aria-labelledby="how-title" className="wx-zone">
    <Heading id="how-title" code="04 / How it works" title="Build your streak" />
    <ol className="wx-ramp">
      {steps.map(([title, text], i) => (
        <li key={title} data-how-step="true">
          <span aria-hidden="true">0{i + 1}</span>
          <h3>{title}</h3>
          <p>{text}</p>
        </li>
      ))}
    </ol>
  </section>
);

export const SocialProofSection: React.FC = () => (
  <section id="proof" aria-labelledby="proof-title" className="wx-zone wx-split">
    <Heading id="proof-title" code="05 / Open source" title="Inspect the code" />
    <div className="wx-proof">
      <div><strong>$0</strong>Local core</div>
      <div><strong>70+</strong>Automated test suites</div>
      <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
        <strong>GitHub <ArrowUpRight aria-hidden /></strong>{LICENSE_NAME} license
      </a>
    </div>
    <ul className="wx-safeguards">
      <li>Strict CSP <span>Script loading</span></li>
      <li>AES-256-GCM <span>Opt-in reflections &amp; AI chats</span></li>
      <li>CSRF tokens <span>Request validation</span></li>
      <li>Turnstile <span>Waitlist protection</span></li>
    </ul>
  </section>
);

export const PricingTeaserSection: React.FC<{ onLaunch?: () => void }> = ({ onLaunch }) => (
  <section id="pricing" aria-labelledby="pricing-teaser-title" className="wx-zone">
    <Heading id="pricing-teaser-title" code="06 / Pricing" title="Start local for free">
      Use all eight modules without an account. If you connect an AI provider, its usage charges are separate.
    </Heading>
    <div className="wx-split">
      <div className="wx-price">
        <strong>{PLAN_SUMMARY[0].price}</strong>
        <div>
          <h3>Local · {PLAN_SUMMARY[0].name}</h3>
          <p data-pricing-desc="true">{PLAN_SUMMARY[0].blurb}</p>
          <HudTrigger onLaunch={onLaunch} label="Launch Vossan" testId="pricing-local-launch" className="wx-start" />
        </div>
      </div>
      <div>
        {PLAN_SUMMARY.slice(1).map(p => (
          <div className="wx-option" key={p.id}>
            <span className="wx-datum">{p.tag}</span>
            <h3>{p.name}<b>{p.price}</b></h3>
            <p data-pricing-desc="true">{p.blurb}</p>
          </div>
        ))}
        <Link className="wx-spec" to="/pricing">Compare plans <ArrowRight size={18} aria-hidden /></Link>
      </div>
    </div>
  </section>
);

export const FaqSection: React.FC = () => (
  <section id="faq" aria-labelledby="faq-title" className="wx-zone wx-split">
    <Heading id="faq-title" code="07 / FAQ" title="Questions?" />
    <div>
      {FAQ_ITEMS.map((item, idx) => (
        <details key={item.id} open={idx === 0}>
          <summary>
            <b>{String(idx + 1).padStart(2, '0')}</b>
            {item.question}
            <i aria-hidden="true" />
          </summary>
          <p>{item.answer}</p>
        </details>
      ))}
    </div>
  </section>
);

const WaitlistForm: React.FC = () => {
  const { getWaitlistTurnstileToken } = useMarketingServices();
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState('sending');
    try {
      const csrfResponse = await fetch('/api/waitlist', { credentials: 'same-origin' });
      const csrfToken = csrfResponse.headers.get('x-meridian-csrf-token');
      if (!csrfResponse.ok || !csrfToken) throw new Error('CSRF token unavailable');
      const turnstileToken = await getWaitlistTurnstileToken();
      if (!turnstileToken) throw new Error('Human verification is required');
      const res = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-meridian-csrf-token': csrfToken, 'x-meridian-turnstile-token': turnstileToken },
        credentials: 'same-origin',
        body: JSON.stringify({ email, turnstileToken }),
      });
      setState(res.ok ? 'done' : 'error');
    } catch {
      setState('error');
    }
  };
  if (state === 'done') return <p className="text-sm text-[var(--obs-emerald)]" role="status">Confirm your email using the link in your inbox.</p>;
  return (
    <form onSubmit={submit} className="obs-stack-tight flex flex-col sm:flex-row max-w-md" aria-label="Get launch updates">
      <label htmlFor="waitlist-email" className="sr-only">Email address</label>
      <input id="waitlist-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="flex-1 min-h-[44px] min-w-0 px-4 text-base text-[var(--obs-ink)]" />
      <button type="submit" disabled={state === 'sending'} className="wx-spec">Get launch updates</button>
      {state === 'error' && <p className="text-sm text-[var(--wx-ignite-text)]" role="alert">Could not subscribe right now.</p>}
    </form>
  );
};

function LaunchSignal() {
  const total = useSyncExternalStore(subscribeTotal, readTotal, readTotal);
  return (
    <div className="wx-exit">
      <span className="wx-datum">Demo session</span>
      <strong>LV {Math.floor(total / XP_PER_LEVEL)}</strong> / {total} XP
      <svg viewBox="0 0 500 88" preserveAspectRatio="none" aria-hidden>
        <path d="M0 22H130L174 66H500M0 34H118L162 78H500" fill="none" stroke="currentColor" />
        <path d="M0 22H130L174 66H500" className="wx-stream" strokeWidth="5" strokeDasharray="20 80" fill="none" />
        {Array.from({length:3},(_,i)=><path key={i} d={`M${330+i*49} 3h30l-24 48h-30Z`} fill="currentColor"/>)}
      </svg>
    </div>
  );
}

export const FinalCtaSection: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => (
  <section id="launch" aria-labelledby="final-cta-title" className="wx-zone">
    <Heading id="final-cta-title" code="08 / Workspace" title="Your first move" />
    <LaunchSignal />
    <div>
      <p>Start with an empty workspace on this device. Demo XP stays in the preview.</p>
      <HudTrigger onLaunch={onLaunch} label="Launch Vossan" className="wx-start" />
      {MARKETING_FLAGS.waitlist && <WaitlistForm />}
    </div>
  </section>
);
