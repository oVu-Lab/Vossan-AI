import React from 'react';
import type { AgeBand } from '../../domain/ageBand';

export const GUARDIAN_CONSENT_TEXT =
  'I confirm my parent or legal guardian has reviewed and agreed to the Vossan AI Terms of Service and Privacy Policy on my behalf.';

export const AGE_TIER_FOOTER_TEXT =
  'Your exact birth date is never stored. Your age tier is locked after signup (contact vossan.contact@gmail.com for corrections) and accounts under 18 automatically move to the 18+ tier in the month they turn 18.';

interface TierRow {
  label: string;
  teen: string;
  adult: string;
}

const TIER_ROWS: TierRow[] = [
  {
    label: 'Core Cloud Sync',
    teen: 'Full sync for habits, goals, tasks, focus, and XP.',
    adult: 'Full sync for habits, goals, tasks, focus, and XP.',
  },
  {
    label: 'Community',
    teen: 'Isolated text-only Teen Community (13–17) — zero cross-visibility or interaction with adults, no images/links/DMs, plus body-weight/measurement/calorie filters (unavailable in AU and restricted regions).',
    adult: 'Isolated text-only Adult Community (18+) — zero cross-visibility or interaction with teens, no images/links/DMs.',
  },
  {
    label: 'Health Data Sync (Workouts, Nutrition, Wellbeing)',
    teen: 'Ages 13–15: Local on-device only (cloud sync disabled by design). Ages 16–17: Off by default; optional separate opt-in consent.',
    adult: 'Off by default; optional separate opt-in consent.',
  },
  {
    label: 'Leaderboard',
    teen: 'Nickname-only (hidden by default for ages 13–15; one-tap hide toggle anytime).',
    adult: 'Nickname-only with one-tap hide toggle anytime.',
  },
  {
    label: 'BYOK AI',
    teen: 'Works 100% without AI or with any custom OpenAI-compatible HTTPS provider once you confirm you meet your chosen provider’s terms; Google Gemini (Advanced 18+) is hidden and unavailable.',
    adult: 'Custom OpenAI-Compatible provider or opt-in Google Gemini (Advanced 18+, client-direct BYOK in eligible regions).',
  },
  {
    label: 'Safety Defaults & Terms',
    teen: 'Built-in quiet hours (22:00–07:00 local time), non-personalized ads only after explicit consent (zero ads on Teen Community, Workouts, Nutrition, and Breathing/Wellbeing screens), parent/guardian Terms consent required, and automatic graduation to 18+ in the month you turn 18.',
    adult: 'Standard notification schedule, non-personalized ads only, and direct Terms acceptance.',
  },
];

function TierColumn({
  testId,
  title,
  active,
  rows,
}: {
  testId: string;
  title: string;
  active: boolean;
  rows: string[];
}) {
  return (
    <div
      data-testid={testId}
      data-active={active ? 'true' : 'false'}
      className={`p-2.5 chamfer-xs border ${
        active
          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
          : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-display text-xs font-semibold text-[var(--ink-primary)]">{title}</h4>
        {active && (
          <span className="px-1.5 py-0.5 chamfer-xs font-mono text-[9px] uppercase tracking-[0.1em] border border-[var(--accent-primary)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
            Your Tier
          </span>
        )}
      </div>
      <dl className="mt-2 space-y-2">
        {TIER_ROWS.map((row, idx) => (
          <div key={row.label}>
            <dt className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
              {row.label}
            </dt>
            <dd className="text-[11.5px] leading-snug text-[var(--ink-secondary)]">{rows[idx]}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * Dynamic two-tier age rights comparison card (PR 2, Item 12).
 *
 * Rendered ONLY after the user selects a birth month/year that resolves to a
 * valid age band (`13_15` | `16_17` | `18_plus`). Never rendered while the
 * selectors are blank or resolve to `invalid` / `under_13`, so no minimum-age
 * hint or adult-perk advertising appears before the user enters their birth
 * month/year. Sharp corners only (`chamfer-xs`, zero rounded corners) per the
 * Volcanic Obsidian Mecha HUD style. Framing is neutral and protective: 18+
 * is never presented as a "better/unlocked" upsell to minors.
 */
export const AgeTierComparisonCard: React.FC<{ ageBand: AgeBand }> = ({ ageBand }) => {
  const teenActive = ageBand === '13_15' || ageBand === '16_17';
  return (
    <div
      data-testid="register-age-tier-comparison"
      className="chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] p-2.5 space-y-2"
    >
      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
        Your age tier · what each tier includes
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <TierColumn
          testId="register-age-tier-teen"
          title="Ages 13–17 · Teen Space"
          active={teenActive}
          rows={TIER_ROWS.map((r) => r.teen)}
        />
        <TierColumn
          testId="register-age-tier-adult"
          title="Ages 18+ · Adult Space"
          active={!teenActive}
          rows={TIER_ROWS.map((r) => r.adult)}
        />
      </div>
      <p className="text-[11px] leading-snug text-[var(--ink-muted)]">{AGE_TIER_FOOTER_TEXT}</p>
    </div>
  );
};
