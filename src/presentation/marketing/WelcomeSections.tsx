import React, { Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Shield } from 'lucide-react';
import { FAQ_ITEMS } from './faqData';
import { FEATURE_MODULES } from './featuresData';
import { LaunchCta, SectionTitle } from './MarketingChrome';
import { GITHUB_URL, LICENSE_NAME, MARKETING_FLAGS } from './marketingConfig';
import { useMarketingServices } from './MarketingServicesContext';
import { PLAN_SUMMARY } from './pricingData';
import { PreviewBoundary } from './welcome/sections/PreviewBoundary';

const WelcomeLiveDemo = React.lazy(() => import('./WelcomeLiveDemo'));
const ModulesBlueprintPanel = React.lazy(() =>
  import('./welcome/blueprints/welcome-blueprints').then((m) => ({ default: m.ModulesBlueprintPanel })),
);
const PrivacyBlueprintPanel = React.lazy(() =>
  import('./welcome/blueprints/welcome-blueprints').then((m) => ({ default: m.PrivacyBlueprintPanel })),
);

const strataVoid = 'obs-section obs-strata-void scroll-mt-16';
const strataRecessed = 'obs-section obs-strata-recessed scroll-mt-16';
const strataCleaved = 'obs-section obs-strata-cleaved scroll-mt-20';
const strataInner = 'obs-strata-inner';

const DemoSkeleton: React.FC = () => (
  <div className="obs-demo-deck mt-8 w-full flex flex-col" aria-hidden="true">
    <div className="obs-group-pad border-b border-[var(--obs-hairline)] flex items-center justify-between">
      <div className="h-7 w-40 bg-[var(--obs-hairline)]" />
      <div className="h-7 w-56 bg-[var(--obs-hairline)]" />
    </div>
    <div className="obs-console-pad min-h-80 flex flex-col">
      <div className="h-12 w-full bg-[var(--obs-hairline)]" />
      <div className="h-12 w-full bg-[var(--obs-hairline)]" />
      <div className="h-12 w-4/5 bg-[var(--obs-hairline)]" />
    </div>
  </div>
);

export const LiveDemoSection: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => (
  <section id="demo" aria-labelledby="demo-title" className={strataVoid}>
    <div className={strataInner}>
      <SectionTitle
        code="01"
        kicker="INTERACTIVE PREVIEW"
        id="demo-title"
        variant="datum"
        title="Try Vossan right here"
        sub="Check off tasks, launch a focus block, and log daily habits live."
      />
      <PreviewBoundary
        anchorId="demo"
        fallback={<DemoSkeleton />}
        renderActive={() => (
          <Suspense fallback={<DemoSkeleton />}>
            <WelcomeLiveDemo onLaunch={onLaunch} />
          </Suspense>
        )}
      />
    </div>
  </section>
);

const ModulesStaticFallback: React.FC = () => (
  <ul className="mt-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
    {FEATURE_MODULES.map((m, idx) => (
      <li key={m.slug} className="obs-plinth p-4">
        <Link to={`/features/${m.slug}`} className="flex flex-col gap-1 min-h-[44px]">
          <span className="font-mono text-[10px] font-bold tracking-[0.14em] text-[var(--obs-accent)]">
            {String(idx + 1).padStart(2, '0')}
          </span>
          <span className="font-display text-sm font-semibold text-[var(--obs-ink)]">{m.name}</span>
          <span className="text-xs text-[var(--obs-ink-muted)]">{m.tagline}</span>
        </Link>
      </li>
    ))}
  </ul>
);

export const ModulesSection: React.FC = () => (
  <section id="modules" aria-labelledby="modules-title" className={strataCleaved}>
    <div className={strataInner}>
      <SectionTitle
        code="02"
        kicker="MODULES"
        id="modules-title"
        variant="split"
        title="Eight modules, one local vault"
        sub="Every check-in, workout, meal, and focus block feeds your daily rhythm without leaving your device."
      />
      <PreviewBoundary
        anchorId="modules"
        fallback={<ModulesStaticFallback />}
        renderActive={() => (
          <Suspense fallback={<ModulesStaticFallback />}>
            <ModulesBlueprintPanel />
          </Suspense>
        )}
      />
    </div>
  </section>
);

const PRIVACY_SUMMARY = [
  ['Local vault by default', 'Everything lives in IndexedDB on your device. No account or sign-up wall required.'],
  ['Direct AI connection', 'Connect your own API key directly from your browser. Requests never pass through Vossan servers.'],
  ['Optional end-to-end sync', 'Turn on cloud sync only if you want multi-device backup. Sensitive records are encrypted with AES-256-GCM before upload.'],
] as const;

const PrivacyStaticFallback: React.FC = () => (
  <ul className="mt-8 grid md:grid-cols-3 gap-4">
    {PRIVACY_SUMMARY.map(([title, text], idx) => (
      <li key={title} className="obs-plinth p-5 flex flex-col gap-1.5">
        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
          0{idx + 1}
        </span>
        <h3 className="font-display text-base font-bold text-[var(--obs-ink)]">{title}</h3>
        <p className="text-sm leading-relaxed text-[var(--obs-ink-secondary)]">{text}</p>
      </li>
    ))}
  </ul>
);

export const PrivacySection: React.FC = () => (
  <section id="privacy" aria-labelledby="privacy-title" className={strataVoid}>
    <div className={strataInner}>
      <SectionTitle
        code="03"
        kicker="PRIVACY"
        id="privacy-title"
        variant="monument"
        title="Privacy is the architecture"
        sub="Local-only is the permanent default; end-to-end encrypted sync is opt-in."
      />
      <PreviewBoundary
        anchorId="privacy"
        fallback={<PrivacyStaticFallback />}
        renderActive={() => (
          <Suspense fallback={<PrivacyStaticFallback />}>
            <PrivacyBlueprintPanel />
          </Suspense>
        )}
      />
    </div>
  </section>
);

const STEPS = [
  { n: '01', title: 'Calibrate in two minutes', text: 'A short guided conversation captures your goals, habits, and daily schedule.' },
  { n: '02', title: 'Your workspace assembles itself', text: 'Vossan organizes your habits, milestones, and time blocks into one local view.' },
  { n: '03', title: 'Compound your momentum', text: 'Run focus sessions, check off daily habits, and track real progress without noise.' },
] as const;

export const HowItWorksSection: React.FC = () => (
  <section id="how" aria-labelledby="how-title" className={strataCleaved}>
    <div className={strataInner}>
      <SectionTitle code="04" kicker="HOW IT WORKS" id="how-title" variant="split" title="From zero to calibrated in two minutes" />
      <ol className="mt-10 grid md:grid-cols-3 gap-6 lg:gap-8 items-start">
        {STEPS.map((s, idx) => (
          <li
            key={s.n}
            data-how-step="true"
            className={`obs-plinth relative p-6 sm:p-7 flex flex-col gap-3.5 overflow-hidden ${idx === 1 ? 'md:mt-10' : idx === 2 ? 'md:mt-20' : ''}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className={`font-display text-4xl sm:text-5xl font-extrabold tabular-nums tracking-tight leading-none ${idx === 2 ? 'text-[var(--obs-emerald)]' : 'text-[var(--obs-accent)]'}`}>
                {s.n}
              </span>
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
                STEP {s.n} OF 03
              </span>
            </div>
            <h3 className="font-display text-lg sm:text-xl font-bold text-[var(--obs-ink)]">{s.title}</h3>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--obs-ink-secondary)]">{s.text}</p>
          </li>
        ))}
      </ol>
    </div>
  </section>
);

export interface Testimonial {
  quote: string;
  name: string;
  role?: string;
}
export const TESTIMONIALS: readonly Testimonial[] = [];

export const SocialProofSection: React.FC = () => (
  <section id="proof" aria-labelledby="proof-title" className={strataRecessed}>
    <div className={strataInner}>
      <SectionTitle code="05" kicker="OPEN SOURCE" id="proof-title" variant="monument" title="Built in the open, verified by automated tests" />
      <div className="mt-10 flex flex-col gap-6">
        <div className="grid sm:grid-cols-3 gap-4 lg:gap-5">
          <div className="obs-plinth relative p-6 sm:p-7 flex flex-col justify-between gap-4">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">Automated Verification</p>
            <p className="font-display text-5xl lg:text-6xl font-extrabold tabular-nums tracking-tight text-[var(--obs-ink)] leading-none">70+</p>
            <p className="text-sm text-[var(--obs-ink-secondary)]">automated test suites</p>
          </div>
          <div className="obs-plinth relative p-6 sm:p-7 flex flex-col justify-between gap-4">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-accent)]">Local-First Core</p>
            <p className="font-display text-5xl lg:text-6xl font-extrabold tabular-nums tracking-tight text-[var(--obs-accent)] leading-none">$0</p>
            <p className="text-sm text-[var(--obs-ink-secondary)]">to run locally, forever</p>
          </div>
          <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="obs-plinth group relative p-6 sm:p-7 flex flex-col justify-between gap-4 hover:border-[var(--obs-emerald)]">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">License &amp; Auditability</p>
            <p className="obs-stack-tight font-display text-3xl lg:text-4xl font-extrabold tracking-tight text-[var(--obs-ink)] inline-flex items-center leading-none">
              <span>Open source</span>
              <ArrowRight className="w-5 h-5 text-[var(--obs-emerald)]" aria-hidden="true" />
            </p>
            <p className="text-sm text-[var(--obs-ink-secondary)]">{LICENSE_NAME} · inspect on GitHub</p>
          </a>
        </div>
        <ul className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs text-[var(--obs-ink)]" aria-label="Security controls">
          {[
            ['Strict CSP', 'Zero inline eval'],
            ['AES-256-GCM', 'Client-side E2EE'],
            ['CSRF Enforced', 'Same-origin tokens'],
            ['Turnstile', 'Bot-hardened auth'],
          ].map(([label, sub]) => (
            <li key={label} className="obs-plinth flex items-center gap-3 px-4 py-3">
              <Shield className="w-4 h-4 text-[var(--obs-cryo)] shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex flex-col">
                <span className="font-bold tracking-[0.06em] truncate">{label}</span>
                <span className="text-[10px] text-[var(--obs-ink-muted)] truncate">{sub}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  </section>
);

const PLAN_BULLETS: Record<string, readonly string[]> = {
  free: ['All 8 workspace modules in local IndexedDB', 'Bring your own AI key (browser-direct by default)', 'Zero ads, zero account, Apache-2.0 open source'],
  'free-premium': ['Optional multi-device cloud sync', 'AES-256-GCM encrypted reflections & coach', 'Community features (non-personalized ads)'],
  'paid-premium': ['Everything in encrypted sync & multi-device backup', 'Zero advertising & zero ad scripts loaded', 'Cancel anytime via Stripe'],
};

export const PricingTeaserSection: React.FC<{ onLaunch?: () => void }> = ({ onLaunch }) => {
  const flagship = PLAN_SUMMARY[0];
  const extras = PLAN_SUMMARY.slice(1);
  return (
    <section id="pricing" aria-labelledby="pricing-teaser-title" className={strataVoid}>
      <div className={strataInner}>
        <SectionTitle code="06" kicker="PRICING" id="pricing-teaser-title" variant="split" title="Free where it matters" sub="Local is free forever. Hosted extras are optional." />
        <div className="obs-stack-module mt-8 grid lg:grid-cols-12 items-stretch">
          {flagship && (
            <div className="obs-monolith obs-monolith-lead lg:col-span-6">
              <div className="obs-monolith-face relative p-6 sm:p-8 flex flex-col justify-between gap-6">
                <div className="flex flex-col gap-4">
                  <div className="min-h-[76px] flex items-end justify-between gap-4">
                    <div>
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-cryo)]">LOCAL FOREVER · DEFAULT</span>
                      <h3 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--obs-ink)] mt-1.5">{flagship.name}</h3>
                    </div>
                    <span className="font-display text-5xl sm:text-6xl font-extrabold tabular-nums text-[var(--obs-accent)] leading-none">{flagship.price}</span>
                  </div>
                  <p data-pricing-desc="true" className="text-sm sm:text-base leading-relaxed text-[var(--obs-ink-secondary)] lg:min-h-[76px]">{flagship.blurb}</p>
                  <ul className="obs-stack-tight flex flex-col pt-4 border-t border-[var(--obs-hairline)]">
                    {(PLAN_BULLETS[flagship.id] ?? []).map((b) => (
                      <li key={b} className="obs-stack-tight flex items-start text-sm text-[var(--obs-ink-secondary)]">
                        <Check className="w-4 h-4 mt-0.5 text-[var(--obs-accent)] shrink-0" aria-hidden="true" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="pt-4 border-t border-[var(--obs-hairline)] flex flex-wrap items-center justify-between gap-4">
                  <span className="font-mono text-xs text-[var(--obs-ink-muted)]">No account required</span>
                  <LaunchCta onLaunch={onLaunch} label="Launch Vossan" size="sm" testId="pricing-local-launch" />
                </div>
              </div>
            </div>
          )}
          <div className="lg:col-span-6 grid sm:grid-cols-2 gap-4">
            {extras.map((p) => (
              <div key={p.id} className="obs-plinth relative p-6 sm:p-7 flex flex-col justify-between gap-5">
                <div className="flex flex-col gap-4">
                  <div className="min-h-[76px] flex flex-col justify-end gap-1.5">
                    <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--obs-ink-muted)]">{p.tag}</span>
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="font-display text-lg font-bold text-[var(--obs-ink)]">{p.name}</h3>
                      <span className="font-display text-2xl font-bold tabular-nums text-[var(--obs-ink)] shrink-0 leading-none">{p.price}</span>
                    </div>
                  </div>
                  <p data-pricing-desc="true" className="text-sm leading-relaxed text-[var(--obs-ink-secondary)] lg:min-h-[76px]">{p.blurb}</p>
                  <ul className="obs-stack-tight flex flex-col pt-3 border-t border-[var(--obs-hairline)]">
                    {(PLAN_BULLETS[p.id] ?? []).map((b) => (
                      <li key={b} className="obs-stack-tight flex items-start text-xs sm:text-sm text-[var(--obs-ink-secondary)]">
                        <Check className="w-3.5 h-3.5 mt-0.5 text-[var(--obs-ink-muted)] shrink-0" aria-hidden="true" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link to="/pricing" className="font-mono text-xs font-semibold uppercase tracking-[0.1em] text-[var(--obs-accent)] hover:underline inline-flex items-center gap-1.5 self-start">
                  <span>Compare plans</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export const FaqSection: React.FC = () => (
  <section id="faq" aria-labelledby="faq-title" className={strataCleaved}>
    <div className={strataInner}>
      <div className="obs-stack-module grid lg:grid-cols-12 items-start">
        <div className="lg:col-span-4 flex flex-col gap-6 lg:sticky lg:top-20">
          <SectionTitle code="07" kicker="FAQ" id="faq-title" title="Questions, answered" />
          <div className="obs-plinth relative p-5">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-cryo)] mb-3">AT A GLANCE</p>
            <dl className="divide-y divide-[var(--obs-hairline)] font-mono text-xs">
              {[['Storage', 'Local IndexedDB'], ['Account', 'None required'], ['AI mode', 'Browser-direct BYOK'], ['License', LICENSE_NAME]].map(([k, v]) => (
                <div key={k} className="py-2.5 flex items-center justify-between gap-2">
                  <dt className="text-[var(--obs-ink-muted)] uppercase tracking-[0.1em]">{k}</dt>
                  <dd className="font-semibold text-[var(--obs-ink)]">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
        <div className="lg:col-span-8 flex flex-col gap-3">
          {FAQ_ITEMS.map((item, idx) => (
            <details key={item.id} open={idx === 0} className="obs-faq-blade group">
              <summary className="obs-stack-group w-full min-h-14 py-4 px-5 flex items-center justify-between text-left text-base font-semibold text-[var(--obs-ink)] hover:text-[var(--obs-accent)] cursor-pointer list-none">
                <span className="obs-stack-group inline-flex items-baseline min-w-0">
                  <span className="font-mono text-xs font-bold tracking-[0.14em] text-[var(--obs-accent)] shrink-0">0{idx + 1}</span>
                  <span>{item.question}</span>
                </span>
                <span aria-hidden="true" className="obs-actuator shrink-0 font-mono">+</span>
              </summary>
              <div className="pb-5 pl-12 sm:pl-14 pr-6 text-sm sm:text-base leading-relaxed text-[var(--obs-ink-secondary)]">
                {item.answer}
              </div>
            </details>
          ))}
        </div>
      </div>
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
  if (state === 'done') return <p className="text-sm text-[var(--obs-emerald)]" role="status">Check your inbox to confirm.</p>;
  return (
    <form onSubmit={submit} className="obs-stack-tight flex flex-col sm:flex-row max-w-md" aria-label="Get launch updates">
      <label htmlFor="waitlist-email" className="sr-only">Email address</label>
      <input id="waitlist-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="flex-1 min-h-[44px] obs-well px-4 text-base text-[var(--obs-ink)]" />
      <button type="submit" disabled={state === 'sending'} className="obs-switch min-h-[44px] px-4 text-sm font-semibold cursor-pointer">Get launch updates</button>
      {state === 'error' && <p className="text-sm text-[#FF5A1F]" role="alert">Could not subscribe right now.</p>}
    </form>
  );
};

export const FinalCtaSection: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => (
  <section id="launch" aria-labelledby="final-cta-title" className={`${strataRecessed} obs-launch-horizon relative overflow-hidden`}>
    <div className={`${strataInner} relative z-10`}>
      <div className="obs-monolith">
        <div className="obs-monolith-face relative p-7 sm:p-10 lg:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="flex flex-col gap-3.5 max-w-xl">
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--obs-cryo)]">LOCAL-FIRST · READY TO LAUNCH</span>
            <h2 id="final-cta-title" className="hud-h2 tracking-tight text-[var(--obs-ink)]">Put your life on the HUD.</h2>
            <p className="text-base sm:text-lg text-[var(--obs-ink-secondary)]">Free, private, and yours. Runs locally in your browser with no account required.</p>
            <div className="flex flex-wrap items-center gap-3 pt-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
              <span className="px-2.5 py-1 border border-[var(--obs-hairline)] bg-[var(--obs-l1)]">LOCAL INDEXEDDB</span>
              <span className="px-2.5 py-1 border border-[var(--obs-hairline)] bg-[var(--obs-l1)]">0 ACCOUNTS</span>
              <span className="px-2.5 py-1 border border-[var(--obs-hairline)] bg-[var(--obs-l1)]">{LICENSE_NAME}</span>
            </div>
          </div>
          <div className="flex flex-col items-start lg:items-end gap-4 shrink-0">
            <LaunchCta onLaunch={onLaunch} label="LAUNCH VOSSAN" size="lg" />
            {MARKETING_FLAGS.waitlist && <div className="w-full max-w-md lg:flex lg:justify-end"><WaitlistForm /></div>}
          </div>
        </div>
      </div>
    </div>
  </section>
);
