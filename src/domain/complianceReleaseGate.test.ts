import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { getEffectiveAgeBand, resolveAgeBand } from './ageBand';
import {
  BACKUP_REMINDER_INTERVAL_DAYS,
  evaluateBackupReminderState,
  formatLastBackupLabel,
  getBackupReminderState,
  getBackupSafetyWarning,
  LAST_BACKUP_AT_STORAGE_KEY,
  readLastBackupAt,
  recordBackupTimestamp,
} from './backupSafety';
import { LEGAL_POLICY_CATALOG, LEGAL_POLICY_IDS, getLegalPolicyById } from './legalConsent';
import { AGE_TIER_FOOTER_TEXT, GUARDIAN_CONSENT_TEXT } from '../presentation/components/AgeTierComparison';
import { BLOCKED_LAUNCH_COUNTRIES, evaluateRegionStatus } from './regionPolicy';
import { isWithinQuietHours, shouldSuppressLocalNotification } from './quietHours';
import { checkNormalizedContentSafety } from './premiumContracts';

/**
 * Compliance release gate (PR 2 scope): age-band / guardian-consent / region
 * invariants that must hold before any release. PR 4 extends this file with
 * the Item 12 verification (age-tier card render checks live in
 * profilePremium.test.tsx).
 */
describe('Compliance Release Gate — PR 2 (age bands, guardian consent, region guards, legal catalog)', () => {
  it('1. Legal policy catalog is complete: 9 policies including health-data, copyright, and community-guidelines', () => {
    assert.equal(LEGAL_POLICY_CATALOG.length, 9);
    assert.equal(LEGAL_POLICY_IDS.length, 9);
    assert.deepEqual([...LEGAL_POLICY_IDS].sort(), [
      'advertising',
      'community_guidelines',
      'cookies',
      'copyright',
      'data_retention',
      'health_data',
      'privacy',
      'terms',
      'third_party_services',
    ]);

    const health = getLegalPolicyById('health_data');
    assert.ok(health);
    assert.equal(health.route, '/legal/health-data');
    assert.equal(health.title, 'Consumer Health Data Privacy Policy');
    assert.match(health.summary, /13–15/);

    const copyright = getLegalPolicyById('copyright');
    assert.ok(copyright);
    assert.equal(copyright.route, '/legal/copyright');
    assert.equal(copyright.title, 'Copyright / DMCA Policy');
    assert.ok(
      copyright.sections.some((s) => s.paragraphs.some((p) => p.includes('Vossan AI DMCA Contact'))),
      'DMCA contact wording must be present',
    );

    const guidelines = getLegalPolicyById('community_guidelines');
    assert.ok(guidelines);
    assert.equal(guidelines.route, '/legal/community-guidelines');
    assert.equal(guidelines.title, 'Community Guidelines');
    assert.ok(
      guidelines.sections.some((s) => s.paragraphs.some((p) => p.includes('Two Isolated Spaces') || p.includes('Teen (13–17)'))),
      'Guidelines must describe the two isolated spaces',
    );
  });

  it('2. Age-band resolution never admits under-13 and graduates teens to 18_plus with turns_18_month cleared', () => {
    const now = new Date('2026-12-08T00:00:00.000Z');
    assert.equal(resolveAgeBand(2016, 5, now), 'under_13');
    assert.equal(resolveAgeBand(2014, 1, now), 'under_13');
    const justTurned13 = resolveAgeBand(2013, 11, now);
    assert.ok(typeof justTurned13 === 'object' && justTurned13.ageBand === '13_15');

    const teen = resolveAgeBand(2012, 6, now);
    assert.ok(typeof teen === 'object' && teen.ageBand === '13_15');
    assert.equal(teen.turns18Month, '2030-06');

    const at18 = getEffectiveAgeBand(
      { ageBand: '16_17', turns18Month: '2030-06' },
      new Date('2030-06-01T00:00:00.000Z'),
    );
    assert.equal(at18.ageBand, '18_plus');
    assert.equal(at18.turns18Month, null);
    assert.equal(at18.graduated, true);
  });

  it('3. Region policy fails closed for the launch blocklist and blocks teen Community in Australia', () => {
    assert.equal(BLOCKED_LAUNCH_COUNTRIES.size, 32);
    for (const country of ['DE', 'FR', 'GB', 'CH', 'XX', 'T1', '']) {
      assert.equal(evaluateRegionStatus(country).restricted, true, `${country || '(empty)'} must be restricted`);
      assert.equal(evaluateRegionStatus(country).cloudAllowed, false);
      assert.equal(evaluateRegionStatus(country).geminiAllowed, false);
    }
    assert.equal(evaluateRegionStatus('US').restricted, false);
    assert.equal(evaluateRegionStatus('US').cloudAllowed, true);
    assert.equal(evaluateRegionStatus('AU').restricted, false);
    assert.equal(evaluateRegionStatus('AU').teenCommunityAllowed, false);
    assert.equal(evaluateRegionStatus('AU').teenCommunityRestricted, true);
    assert.equal(evaluateRegionStatus('US').teenCommunityAllowed, true);
  });

  it('4. Guardian attestation and age-tier footer copy are exact and protective', () => {
    assert.equal(
      GUARDIAN_CONSENT_TEXT,
      'I confirm my parent or legal guardian has reviewed and agreed to the Vossan AI Terms of Service and Privacy Policy on my behalf.',
    );
    assert.match(AGE_TIER_FOOTER_TEXT, /Your exact birth date is never stored/);
    assert.match(AGE_TIER_FOOTER_TEXT, /locked after signup/);
    assert.match(AGE_TIER_FOOTER_TEXT, /automatically move to the 18\+ tier in the month they turn 18/);
    assert.doesNotMatch(AGE_TIER_FOOTER_TEXT, /unlock|upgrade|better/i);
  });

  it('5. Privacy and Terms catalog entries no longer claim no age or jurisdiction collection', () => {
    const privacy = getLegalPolicyById('privacy')!;
    const eligibility = privacy.sections.find((s) => s.heading.startsWith('Feature-Level Eligibility'));
    assert.ok(eligibility, 'Privacy policy must still carry the Feature-Level Eligibility section');
    assert.doesNotMatch(
      eligibility.paragraphs.join(' '),
      /does not collect dates of birth and does not infer legal jurisdiction/,
    );
    assert.match(eligibility.paragraphs.join(' '), /neutral birth month and year/);

    const terms = getLegalPolicyById('terms')!;
    const operator = terms.sections.find((s) => s.heading.startsWith('Operator Identity'));
    assert.ok(operator);
    assert.doesNotMatch(operator.paragraphs.join(' '), /without collecting dates of birth/);
    assert.match(operator.paragraphs.join(' '), /parent or legal guardian/);

    const liability = terms.sections.find((s) => s.heading === 'Disclaimers and Liability');
    assert.ok(liability, 'Terms must carry the Disclaimers and Liability section');
    assert.match(
      liability.paragraphs.join(' '),
      /Vossan AI Operator \(Texas, United States\)/,
    );
  });
});

describe('Compliance Release Gate — PR 4 Item 12 (teen quiet hours, Layer 1 always-on, region Gemini gate)', () => {
  it('6. Teen quiet hours suppress local notifications 22:00-07:00 only for 13-17', () => {
    const night = new Date(2026, 11, 8, 23, 30);
    const day = new Date(2026, 11, 8, 12, 0);
    assert.equal(shouldSuppressLocalNotification({ ageBand: '13_15', now: night }), true);
    assert.equal(shouldSuppressLocalNotification({ ageBand: '16_17', now: night }), true);
    assert.equal(shouldSuppressLocalNotification({ ageBand: '13_15', now: day }), false);
    assert.equal(shouldSuppressLocalNotification({ ageBand: '18_plus', now: night }), false);
    assert.equal(isWithinQuietHours(night), true);
    assert.equal(isWithinQuietHours(day), false);
  });

  it('7. Layer 1 deterministic filter stays authoritative: teen body metrics and contact info always blocked', () => {
    // No AI provider, no consent, no config can weaken Layer 1.
    assert.equal(checkNormalizedContentSafety('I weigh 45 kg now', { isTeenSegment: true }).allowed, false);
    assert.equal(checkNormalizedContentSafety('DM me at jordan@example.com', { isTeenSegment: false }).allowed, false);
    assert.equal(checkNormalizedContentSafety('https://example.com/look', { isTeenSegment: false }).allowed, false);
    assert.equal(checkNormalizedContentSafety('Hit my focus goal today, 25 minutes!', { isTeenSegment: true }).allowed, true);
  });

  it('8. Region gate hides Gemini where it is not allowed (EEA/UK/CH fail closed)', () => {
    const de = evaluateRegionStatus('DE', {});
    assert.equal(de.geminiAllowed, false);
    assert.equal(de.restricted, true);
    const us = evaluateRegionStatus('US', {});
    assert.equal(us.geminiAllowed, true);
    assert.equal(us.restricted, false);
  });
});

/**
 * Release-gate source scans (restored checks).
 *
 * These guards read the working tree directly, following the `readRepoFile`
 * pattern in `src/presentation/legal/legalPolicyAccess.test.ts`. They pin
 * invariants a refactor must not silently break: no leftover merge-conflict
 * markers, persisted identifiers keep their exact names, customer-facing
 * legal copy never uses the banned audience phrases or a `Draft` title,
 * and the 14-day local backup reminder behaves.
 */
const REPO_ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(REPO_ROOT, relPath), 'utf8');
}

function listRepoFiles(relDir: string, out: string[] = []): string[] {
  const skipDirs = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', '.next']);
  for (const entry of fs.readdirSync(path.resolve(REPO_ROOT, relDir), { withFileTypes: true })) {
    const rel = path.join(relDir, entry.name);
    if (entry.isDirectory()) {
      if (!skipDirs.has(entry.name)) listRepoFiles(rel, out);
    } else if (entry.isFile()) {
      out.push(rel);
    }
  }
  return out;
}

describe('Compliance Release Gate — source scans (conflict markers, persisted identifiers, banned phrases, backup reminder)', () => {
  it('9. No leftover merge-conflict markers (Markdown-aware: fenced code blocks and setext headings are exempt)', () => {
    const violations: string[] = [];
    const mdFiles = listRepoFiles('docs').concat(listRepoFiles('src')).filter((f) => f.endsWith('.md'));
    const srcFiles = listRepoFiles('src').filter(
      (f) => (f.endsWith('.ts') || f.endsWith('.tsx')) && !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'),
    );
    for (const rel of mdFiles) {
      const lines = readRepoFile(rel).split('\n');
      let inFence = false;
      let inConflict = false;
      lines.forEach((line, index) => {
        const trimmed = line.trim();
        if (/^(```|~~~)/.test(trimmed)) {
          inFence = !inFence;
          return;
        }
        if (inFence) return;
        if (/^<{7}/.test(line)) {
          inConflict = true;
          violations.push(`${rel}:${index + 1}: conflict start marker`);
        } else if (/^>{7}/.test(line)) {
          inConflict = false;
          violations.push(`${rel}:${index + 1}: conflict end marker`);
        } else if (inConflict && /^={7}$/.test(trimmed)) {
          violations.push(`${rel}:${index + 1}: conflict separator inside a conflict block`);
        }
        // A bare `=======` line outside a conflict block is a legitimate
        // Markdown setext H1 underline and is not a violation.
      });
    }
    for (const rel of srcFiles) {
      const lines = readRepoFile(rel).split('\n');
      lines.forEach((line, index) => {
        if (/^<{7}/.test(line) || /^>{7}/.test(line)) {
          violations.push(`${rel}:${index + 1}: conflict marker in source`);
        }
      });
    }
    assert.deepEqual(violations, [], `Leftover merge-conflict markers:\n${violations.join('\n')}`);
  });

  it('10. Persisted identifiers keep their exact names (never renamed or removed)', () => {
    // IndexedDB database name — the local store key every install reads.
    assert.match(readRepoFile('src/config/appConfig.ts'), /dbName:\s*'MeridianLocalDB'/);
    assert.match(readRepoFile('src/domain/legalConsent.ts'), /MeridianLocalDB/);
    // HttpOnly auth session cookie — issued by the Worker, named in the policies.
    assert.match(readRepoFile('src/server/cloudflare/authService.ts'), /AUTH_COOKIE_NAME\s*=\s*'meridian_auth_sid'/);
    assert.match(readRepoFile('src/domain/legalConsent.ts'), /meridian_auth_sid/);
    // Cloudflare D1 binding — consumed by the Worker routes.
    assert.match(readRepoFile('src/server/cloudflare/premiumRoutes.ts'), /env\.MERIDIAN_DB/);
    assert.match(readRepoFile('wrangler.worker.jsonc'), /"binding":\s*"MERIDIAN_DB"/);
    // Service binding to the production Worker — declared in both configs.
    assert.match(readRepoFile('wrangler.jsonc'), /"binding":\s*"MERIDIAN_API"/);
    assert.match(readRepoFile('wrangler.pages.jsonc'), /"binding":\s*"MERIDIAN_API"/);
  });

  it('11. Banned audience phrases never appear in legal copy, and no customer-facing policy title is a Draft', () => {
    const legalSource = readRepoFile('src/domain/legalConsent.ts');
    assert.doesNotMatch(legalSource, /secondary students/i);
    assert.doesNotMatch(legalSource, /high-school students/i);
    assert.doesNotMatch(legalSource, /teen users/i);

    for (const policy of LEGAL_POLICY_CATALOG) {
      assert.doesNotMatch(policy.title, /draft/i, `Policy ${policy.id} must not carry a Draft title`);
      assert.doesNotMatch(policy.shortTitle, /draft/i, `Policy ${policy.id} must not carry a Draft short title`);
    }
    assert.doesNotMatch(legalSource, /title:\s*'[^']*\bDraft\b[^']*'/i);
  });

  it('12. Backup reminder: 14-day rule, last-backup persistence, and Safari/PWA warning', () => {
    assert.equal(LAST_BACKUP_AT_STORAGE_KEY, 'vossan_last_backup_at_v1');
    assert.equal(BACKUP_REMINDER_INTERVAL_DAYS, 14);

    const memory = new Map<string, string>();
    const storage = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => {
        memory.set(key, value);
      },
    };

    // Never backed up: no date, reminder due.
    assert.equal(readLastBackupAt(storage), null);
    assert.equal(getBackupReminderState(new Date('2026-12-08T00:00:00.000Z'), storage).reminderDue, true);
    assert.equal(formatLastBackupLabel(null), 'Never backed up');

    // Recording a backup persists the timestamp and clears the reminder.
    const exportedAt = recordBackupTimestamp(new Date('2026-12-01T10:00:00.000Z'), storage);
    assert.equal(exportedAt, '2026-12-01T10:00:00.000Z');
    assert.equal(memory.get(LAST_BACKUP_AT_STORAGE_KEY), '2026-12-01T10:00:00.000Z');
    assert.deepEqual(readLastBackupAt(storage), new Date('2026-12-01T10:00:00.000Z'));
    const fresh = getBackupReminderState(new Date('2026-12-01T10:00:00.000Z'), storage);
    assert.equal(fresh.reminderDue, false);
    assert.equal(fresh.daysSinceBackup, 0);
    assert.equal(fresh.daysUntilReminder, 14);

    // 13 days old: not yet due; exactly 14 days old: due.
    assert.equal(
      evaluateBackupReminderState(new Date('2026-12-01T10:00:00.000Z'), new Date('2026-12-14T10:00:00.000Z')).reminderDue,
      false,
    );
    const due = evaluateBackupReminderState(
      new Date('2026-12-01T10:00:00.000Z'),
      new Date('2026-12-15T10:00:00.000Z'),
    );
    assert.equal(due.reminderDue, true);
    assert.equal(due.daysSinceBackup, 14);
    assert.equal(due.daysUntilReminder, null);

    // A corrupt stored value reads as never backed up (reminder due).
    memory.set(LAST_BACKUP_AT_STORAGE_KEY, 'not-a-date');
    assert.equal(readLastBackupAt(storage), null);
    assert.equal(getBackupReminderState(new Date('2026-12-08T00:00:00.000Z'), storage).reminderDue, true);

    // Safari / PWA warning: iOS Safari warns, desktop Chromium does not,
    // and an installed standalone PWA warns regardless of browser.
    const iosSafari = {
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      platform: 'iPhone',
      maxTouchPoints: 5,
      displayModeStandalone: false,
      navigatorStandalone: false,
    };
    assert.match(getBackupSafetyWarning(iosSafari) ?? '', /Safari may clear local browser storage/);
    const desktopChrome = {
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      platform: 'MacIntel',
      maxTouchPoints: 0,
      displayModeStandalone: false,
      navigatorStandalone: false,
    };
    assert.equal(getBackupSafetyWarning(desktopChrome), null);
    assert.match(
      getBackupSafetyWarning({ ...desktopChrome, displayModeStandalone: true }) ?? '',
      /still stores data locally on this device/,
    );
    assert.equal(getBackupSafetyWarning(null), null);
  });

  it('13. Teen Community pages suppress AdSenseSlot for 13_15 and 16_17', () => {
    const communitySource = readRepoFile('src/presentation/pages/CommunityPage.tsx');
    assert.match(
      communitySource,
      /account\?\.ageBand\s*!==\s*'13_15'\s*&&\s*account\?\.ageBand\s*!==\s*'16_17'[\s\S]*?<AdSenseSlot\s+placementId="community_feed_banner"\s*\/>/,
      'CommunityPage must suppress community_feed_banner AdSenseSlot for 13_15 and 16_17 accounts',
    );
  });

  it('14. Public marketing and legal pages contain zero forbidden overstated or present-tense Paid Premium claims', () => {
    const publicFiles = [
      ...listRepoFiles('src/presentation/marketing').filter((f) => f.endsWith('.ts') || f.endsWith('.tsx')),
      'src/presentation/pages/PublicPages.tsx',
      'src/presentation/pages/WelcomePage.tsx',
      'src/presentation/pages/MarketingPages.tsx',
      'src/domain/legalConsent.ts',
      'index.html',
    ];
    const bannedPatterns = [
      /tested like flight software/i,
      /MK-IV AVIONICS/i,
      /ZERO TELEMETRY/i,
      /go ad-free for \$0\.99\/month/i,
    ];
    const violations: string[] = [];
    for (const rel of publicFiles) {
      const text = readRepoFile(rel);
      for (const rx of bannedPatterns) {
        if (rx.test(text)) {
          violations.push(`${rel} matched ${rx}`);
        }
      }
    }
    assert.deepEqual(violations, [], `Forbidden public marketing/legal claims found:\n${violations.join('\n')}`);
  });

  it('15. Live legal catalog covers retention legal-hold/2-year audit, MHMDA health-data, full Community Guidelines, and Privacy disclosures', () => {
    const flatten = (id: Parameters<typeof getLegalPolicyById>[0]): string => {
      const p = getLegalPolicyById(id)!;
      assert.ok(p, `Missing legal policy ${id}`);
      return [
        p.title,
        p.summary,
        p.effectiveDate ?? '',
        ...p.sections.flatMap((s) => [s.heading, ...s.paragraphs, ...(s.bullets ?? [])]),
      ].join('\n');
    };

    const retention = flatten('data_retention');
    assert.match(retention, /legal hold/i);
    assert.match(retention, /18 U\.S\.C\. § 2258A\(h\)/);
    assert.match(retention, /2 years/i);
    assert.match(retention, /90-day/i);
    assert.match(retention, /30 days/i);
    assert.match(retention, /24 months/i);
    assert.match(retention, /Blocks/i);
    assert.match(retention, /Reports/i);
    assert.match(retention, /Strikes/i);

    const health = flatten('health_data');
    assert.match(health, /Cloudflare/);
    assert.match(health, /BYOK AI Provider/i);
    assert.match(health, /withdraw/i);
    assert.match(health, /deletes your previously synced cloud workout, nutrition, and wellbeing records/i);
    assert.match(health, /Leaderboard/i);

    const guidelines = flatten('community_guidelines');
    assert.match(guidelines, /December 2026/);
    assert.match(guidelines, /parent or legal guardian/i);
    assert.match(guidelines, /NCMEC/);
    assert.match(guidelines, /race, ethnicity, national origin, religion, disability, sex, gender identity, sexual orientation, age, or serious illness/i);
    assert.match(guidelines, /Someone may be under 13/);
    assert.match(guidelines, /\[ABUSE\]/);
    assert.match(guidelines, /\[TAKEDOWN\]/);
    assert.match(guidelines, /\[PARENT REQUEST\]/);
    assert.match(guidelines, /\[APPEAL\]/);
    assert.match(guidelines, /Strikes expire after 90 days/);

    const privacy = flatten('privacy');
    assert.match(privacy, /Community Data Collected/i);
    assert.match(privacy, /Law Enforcement & Data Requests/i);
    assert.match(privacy, /\[LEGAL REQUEST\]/);
    assert.match(privacy, /discard your birth month and year immediately after signup/i);
    assert.match(privacy, /month you turn 18 \(YYYY-MM/i);
    assert.match(privacy, /human reviewers may read them/i);
  });
});
