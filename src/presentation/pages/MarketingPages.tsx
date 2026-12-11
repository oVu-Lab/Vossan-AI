import React, { lazy, Suspense, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

const CustomProviderGuideModal = lazy(() => import('../components/CustomProviderGuideModal'));
import { ArrowLeft, ArrowRight, Check, Lock, Radar } from 'lucide-react';
import { HudChip } from '../design-system/hud';
import { FEATURE_MODULES, getFeatureBySlug } from '../marketing/featuresData';
import { LaunchCta, MarketingLayout } from '../marketing/MarketingChrome';
import { FEATURE_ICONS } from '../marketing/WelcomeSections';
import { Seo } from '../seo/Seo';
import { buildBreadcrumbJsonLd } from '../seo/structuredData';

/* -------------------------------------------------------------------------- */
/* /features/:slug — data-driven feature template                             */
/* -------------------------------------------------------------------------- */
export const FeaturePage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const [guideOpen, setGuideOpen] = useState(false);
  const feature = getFeatureBySlug(slug);
  if (!feature) return <NotFoundPage />;
  const Icon = FEATURE_ICONS[feature.icon];
  const others = FEATURE_MODULES.filter((m) => m.slug !== feature.slug).slice(0, 4);
  const path = `/features/${feature.slug}`;

  return (
    <MarketingLayout>
      <Seo
        title={`${feature.name} — Vossan AI`}
        description={feature.metaDescription}
        path={path}
        jsonLd={[
          buildBreadcrumbJsonLd([
            { name: 'Home', path: '/welcome' },
            { name: 'Features', path: '/welcome#modules' },
            { name: feature.name, path },
          ]),
        ]}
      />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-16 space-y-10" data-testid="feature-page">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1 font-mono text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">
            <li>
              <Link to="/welcome" className="inline-flex items-center min-h-[44px] sm:min-h-[36px] px-1 hover:text-[var(--ink-primary)]">
                Home
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link to="/welcome#modules" className="inline-flex items-center min-h-[44px] sm:min-h-[36px] px-1 hover:text-[var(--ink-primary)]">
                Features
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="text-[var(--accent-strong)]">
              {feature.name}
            </li>
          </ol>
        </nav>

        <header className="grid gap-8 lg:grid-cols-[1.3fr_1fr] items-center">
          <div className="space-y-5">
            <p className="hud-micro text-[var(--accent-strong)]">
              <span className="font-hud font-semibold">{feature.code}</span> · Module
            </p>
            <h1 className="hud-display text-[var(--ink-primary)]" style={{ fontSize: 'clamp(2.25rem, 5vw, 3.75rem)' }}>
              {feature.name}
            </h1>
            <p className="text-lg text-[var(--ink-primary)] font-medium">{feature.tagline}</p>
            <p className="text-base leading-relaxed text-[var(--ink-secondary)] max-w-xl">{feature.summary}</p>
            <div className="flex flex-wrap items-center gap-3">
              <LaunchCta label="Launch Vossan AI — free" size="lg" />
              {feature.slug === 'ai-coach' && (
                <button
                  type="button"
                  data-testid="ai-coach-provider-guide-link"
                  onClick={() => setGuideOpen(true)}
                  className="inline-flex items-center gap-1.5 min-h-[48px] px-4 chamfer-sm border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-sm font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:border-[var(--accent-primary)] cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:outline-none"
                >
                  Learn how to connect a custom AI provider
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          <div className="py-8 px-6 border-t-2 border-t-[var(--endfield-accent)] border-b border-b-[var(--endfield-hairline)] flex flex-col items-center justify-center gap-4 min-h-[240px]">
            <span className="w-24 h-24 inline-flex items-center justify-center chamfer-md border border-[var(--endfield-accent)]/50 bg-[var(--accent-soft)] text-[var(--endfield-accent)]">
              <Icon className="w-12 h-12" />
            </span>
            <HudChip tone="emerald">Ready</HudChip>
          </div>
        </header>

        <section aria-labelledby="feature-highlights" className="space-y-4">
          <h2 id="feature-highlights" className="hud-h2 text-[var(--ink-primary)]">
            What it does
          </h2>
          <ol className="divide-y divide-[var(--endfield-hairline)] border-y border-[var(--endfield-hairline)]">
            {feature.highlights.map((h, idx) => (
              <li key={h} className="py-4 flex items-baseline gap-4">
                <span className="font-mono text-xs font-semibold text-[var(--endfield-accent)] shrink-0">
                  0{idx + 1}
                </span>
                <Check className="w-4 h-4 shrink-0 text-[var(--signal-emerald)] self-center" aria-hidden="true" />
                <p className="text-base leading-relaxed text-[var(--ink-primary)]">{h}</p>
              </li>
            ))}
          </ol>
          <p className="flex items-center gap-2 text-sm text-[var(--ink-secondary)]">
            <Lock className="w-4 h-4 text-[var(--accent-strong)]" aria-hidden="true" />
            {feature.privacyNote}
          </p>
        </section>

        <section aria-labelledby="feature-more" className="space-y-4">
          <h2 id="feature-more" className="text-xl font-semibold text-[var(--ink-primary)]">
            More systems
          </h2>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {others.map((m) => (
              <li key={m.slug}>
                <Link
                  to={`/features/${m.slug}`}
                  className="flex items-center justify-between gap-2 min-h-[48px] px-4 chamfer-sm hud-glass hud-glass-hover text-sm font-medium text-[var(--ink-primary)]"
                >
                  {m.name}
                  <ArrowRight className="w-4 h-4 text-[var(--accent-strong)]" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
      {guideOpen && (
        <Suspense fallback={null}>
          <CustomProviderGuideModal
            open={guideOpen}
            onClose={() => setGuideOpen(false)}
            onReadyToConnect={() => {
              setGuideOpen(false);
              navigate('/ai-setup');
            }}
          />
        </Suspense>
      )}
    </MarketingLayout>
  );
};

/* -------------------------------------------------------------------------- */
/* 404 — SIGNAL LOST                                                          */
/* -------------------------------------------------------------------------- */
export const NotFoundPage: React.FC = () => (
  <MarketingLayout>
    <Seo
      title="Signal lost · 404 — Vossan AI"
      description="This page could not be found. Return to the Vossan AI home screen."
      path="/404"
      noindex
    />
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 sm:py-28 text-center space-y-6" data-testid="not-found-page">
      <Radar className="w-14 h-14 mx-auto text-[var(--highlight-primary)]" aria-hidden="true" />
      <p className="hud-micro text-[var(--highlight-primary)]">ERR · ROUTE-404</p>
      <h1 className="hud-display text-[var(--ink-primary)]" style={{ fontSize: 'clamp(2.25rem, 6vw, 4rem)' }}>
        SIGNAL LOST · 404
      </h1>
      <p className="text-base leading-relaxed text-[var(--ink-secondary)]">
        The coordinates you requested don’t map to any system. Let’s get you back to base.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-2 min-h-[48px] px-5 chamfer-sm bg-[var(--accent-primary)] text-[var(--accent-ink)] font-semibold hover:bg-[var(--accent-hover)]"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Return home
        </Link>
        <Link
          to="/welcome#faq"
          className="inline-flex items-center gap-2 min-h-[48px] px-5 chamfer-sm border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)]"
        >
          Read the FAQ
        </Link>
      </div>
    </div>
  </MarketingLayout>
);
