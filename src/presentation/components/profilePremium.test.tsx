import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import type {
  AdAvailabilityPort,
  AppServices,
  E2eeClientServicePort,
  E2eeClientStatusSnapshot,
  MeridianRepository,
  PremiumBackendPort,
  PremiumLocalState,
  PremiumPreferencesStorePort,
} from '../../application/ports';
import { PremiumService } from '../../application/premiumService';
import { classifyAdOutcome, type AdPlacementId, type AdProviderAdapter } from '../../domain/adContracts';
import { evaluateSensitiveSyncReadiness } from '../../domain/e2eeContracts';
import type { LocalSyncConflictEntry } from '../../domain/premiumContracts';
import type { SyncMutationEnvelope } from '../../domain/syncContracts';
import { AppProvider } from '../context/AppContext';
import { PremiumProvider } from '../context/PremiumContext';
import { AdSenseSlot } from './AdSenseSlot';
import { AgeTierComparisonCard, AGE_TIER_FOOTER_TEXT, GUARDIAN_CONSENT_TEXT } from './AgeTierComparison';
import { ProfilePremiumSection } from './ProfilePremiumSection';

function createStubStore(premiumModeEnabled: boolean): PremiumPreferencesStorePort {
  let state: PremiumLocalState = {
    premiumModeEnabled,
    adConsentGranted: true,
    multiDeviceSyncEnabled: false,
    syncReflections: false,
    syncCoachHistory: false,
    deviceId: 'dev_ui_test_1',
    deviceLabel: 'Test Browser',
    syncEpoch: 1,
    lastServerSeq: 0,
    lastSyncedAtIso: null,
    updatedAtIso: '2026-11-29T12:00:00.000Z',
  };
  let outbox: SyncMutationEnvelope[] = [];
  let conflicts: LocalSyncConflictEntry[] = [];
  let entityState: Record<string, { version: number; hash: string }> = {};

  return {
    loadState: () => state,
    saveState: (patch) => {
      state = { ...state, ...patch };
      return state;
    },
    subscribe: () => () => {},
    loadOutbox: () => outbox,
    saveOutbox: (items) => {
      outbox = items;
    },
    loadConflicts: () => conflicts,
    saveConflicts: (items) => {
      conflicts = items;
    },
    loadEntitySyncState: () => entityState,
    saveEntitySyncState: (map) => {
      entityState = map;
    },
    encryptSensitivePayload: async () => ({
      version: 1,
      algorithm: 'AES-256-GCM',
      keyId: 'test-key',
      keyVersion: 1,
      ivBase64: 'MTIzNDU2Nzg5MDEy',
      ciphertextBase64: 'YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXo=',
      aad: 'v1:test',
    }),
    decryptSensitivePayload: async () => null,
    clearCloudSyncMetadata: () => {
      outbox = [];
      conflicts = [];
      entityState = {};
    },
  };
}

function createStubE2eeService(snapshot?: Partial<E2eeClientStatusSnapshot>): E2eeClientServicePort {
  const status: E2eeClientStatusSnapshot = {
    loading: false,
    compatibility: {
      supported: true,
      webCryptoAvailable: true,
      algorithms: { ecdhP256: true, hkdfSha256: true, pbkdf2Sha256: true, aes256Gcm: true, sha256: true },
      limitations: [],
    },
    serverState: null,
    localDeviceFingerprint: null,
    localDeviceSas: null,
    deviceKeypairPersisted: false,
    unlockedKeyVersions: [],
    readiness: evaluateSensitiveSyncReadiness({
      webCryptoSupported: true,
      deviceKeypairPersisted: false,
      accountInitialized: false,
      hasRecoveryBlob: false,
      deviceStatus: 'unregistered',
      currentKeyVersion: 0,
      hasCurrentKeyVersionUnlocked: false,
      rotationRequired: false,
    }),
    ...snapshot,
  };
  return {
    getStatus: () => status,
    subscribe: () => () => {},
    isSensitiveSyncReady: () => status.readiness.ready,
    refreshState: async () => status,
    prepareInitialEnrollment: async () => ({
      recoveryKey: 'VOSN-AAAA',
      deviceFingerprint: 'a'.repeat(64),
      deviceSas: 'AAAA · AAAA · AAAA · AAAA · AAAA · AAAA',
    }),
    completeInitialEnrollment: async () => status,
    requestDeviceEnrollment: async () => ({
      device: {
        deviceId: 'dev_ui_test_1',
        publicKeyJwk: { kty: 'EC', crv: 'P-256', x: 'a'.repeat(43), y: 'b'.repeat(43) },
        publicKeyFingerprint: 'a'.repeat(64),
        enrollmentStatus: 'pending_approval',
        authorizedByDeviceId: null,
        authorizedAtIso: null,
        revokedAtIso: null,
        createdAtIso: '2026-11-30T12:00:00.000Z',
      },
      deviceSas: 'AAAA · AAAA · AAAA · AAAA · AAAA · AAAA',
      status,
    }),
    approvePendingDevice: async () => status,
    recoverWithRecoveryKey: async () => status,
    prepareKeyRotationRecoveryKey: () => 'VOSN-BBBB',
    rotateAccountKeys: async () => status,
    clearInMemoryState: async () => {},
  };
}

function createTestServices(
  premiumModeEnabled: boolean,
  options?: { e2eeSnapshot?: Partial<E2eeClientStatusSnapshot> },
): AppServices {
  const store = createStubStore(premiumModeEnabled);
  const backend = {} as unknown as PremiumBackendPort;
  const repository = {} as unknown as MeridianRepository;
  const e2eeService = createStubE2eeService(options?.e2eeSnapshot);
  const premiumService = new PremiumService({
    repository,
    backend,
    store,
    isSensitiveSyncReady: () => e2eeService.isSensitiveSyncReady(),
  });

  const ads: AdProviderAdapter = {
    enabled: true,
    getPlacement: (id: AdPlacementId) => ({
      id,
      label: 'Dashboard Footer Slot',
      reservedHeightPx: 90,
      description: 'Test placement',
      premiumOnly: true,
    }),
  };

  const adAvailability: AdAvailabilityPort = {
    getConfig: (consentGranted) => ({
      publisherId: null,
      slots: {},
      consentGranted,
    }),
    probeAvailability: async ({ consentGranted }) =>
      classifyAdOutcome({
        isOnline: true,
        configValid: false,
        consentGranted,
        scriptLoadFailed: false,
        networkProbeSucceeded: true,
        adResourceBlocked: false,
        baitElementHidden: false,
        slotUnfilled: false,
      }),
  };

  return {
    repository,
    xpService: {} as AppServices['xpService'],
    xpSync: { tabId: 'tab-test-1', isSupported: false, subscribe: () => () => {}, publish: () => null, dispose: () => {} },
    aiService: {} as AppServices['aiService'],
    calibrationService: {} as AppServices['calibrationService'],
    personalContextEngine: {} as AppServices['personalContextEngine'],
    coachActionService: {} as AppServices['coachActionService'],
    capabilities: {} as AppServices['capabilities'],
    platform: {} as AppServices['platform'],
    social: {} as AppServices['social'],
    sync: {} as AppServices['sync'],
    ads,
    adAvailability,
    premiumService,
    e2eeService,
  };
}

describe('Meridian UI Rendering — Profile Plan Section, E2EE Panel & AdSense Free-Mode Isolation', () => {
  it('1. Renders ProfilePremiumSection on Free Plan with unavailable upgrade notice, API key separation, and zero ads', () => {
    const services = createTestServices(false);
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <AppProvider services={services}>
          <PremiumProvider>
            <ProfilePremiumSection />
            <AdSenseSlot placementId="dashboard_footer" />
          </PremiumProvider>
        </AppProvider>
      </MemoryRouter>,
    );

    assert.match(html, /Current Plan: Free/);
    assert.match(html, /Upgrade to Premium · Paid Subscriptions Not Available Yet/);
    assert.match(html, /data-testid="upgrade-to-premium-unavailable"/);
    assert.match(html, /AI provider API keys and model usage charges are completely separate/i);
    assert.match(html, /data-testid="premium-purchase-declaration"/);
    assert.match(html, /href="\/pricing"/);
    assert.doesNotMatch(html, /VITE_ADSENSE_PUBLISHER_ID/);
    assert.doesNotMatch(html, /preview_free/);
    assert.doesNotMatch(html, /adsense-slot-dashboard_footer/);
    assert.doesNotMatch(html, /Automatic Multi-Device Sync/);
    assert.doesNotMatch(html, /Durable Object|MERIDIAN_DB|D1/);
  });

  it('2. Renders ProfilePremiumSection in Cloud Preview with Switch to Free, E2EE Panel (gated off by default), and ad consent when adapter enabled', () => {
    const services = createTestServices(true);
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <AppProvider services={services}>
          <PremiumProvider>
            <ProfilePremiumSection />
            <AdSenseSlot placementId="dashboard_footer" />
          </PremiumProvider>
        </AppProvider>
      </MemoryRouter>,
    );

    assert.match(html, /Current Plan: Premium \(Preview\)/);
    assert.match(html, /Switch to Free/);
    assert.match(html, /Automatic Multi-Device Sync/);
    assert.match(html, /End-to-End Encrypted Private Sync/);
    assert.match(html, /Sync Reflections \(Private · Encrypted\)/);
    assert.match(html, /Sync AI Coach History \(Private · Encrypted\)/);
    assert.match(html, /data-testid="toggle-reflection-sync" disabled=""/);
    assert.match(html, /data-testid="toggle-coach-sync" disabled=""/);
    assert.match(html, /adsense-slot-dashboard_footer/);
    assert.match(html, /toggle-ad-consent/);
    assert.match(html, /Allow sponsored ads \(optional\)/);
    assert.doesNotMatch(html, /VITE_ADSENSE_PUBLISHER_ID/);
    assert.doesNotMatch(html, /Durable Object|MERIDIAN_DB|D1/);
  });
});

describe('Meridian UI Rendering — Neutral Birth Month/Year Gate & Age Tier Comparison (PR 2, Items 1 & 12)', () => {
  it('3. Register tab renders blank birth month/year selectors with no age hint, no guardian checkbox, and no tier card before selection', () => {
    // Cloud Preview (premium mode on) with no account: the register tab is shown.
    const services = createTestServices(true);
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <AppProvider services={services}>
          <PremiumProvider>
            <ProfilePremiumSection />
          </PremiumProvider>
        </AppProvider>
      </MemoryRouter>,
    );

    assert.match(html, /data-testid="register-birth-month"/);
    assert.match(html, /data-testid="register-birth-year"/);
    // Blank placeholder options are the selected defaults (no pre-filled adult year).
    assert.match(html, /<option value="" selected="">Month<\/option>/);
    assert.match(html, /<option value="" selected="">Year<\/option>/);
    // Nothing age-gated renders before a valid selection.
    assert.doesNotMatch(html, /register-age-tier-comparison/);
    assert.doesNotMatch(html, /register-guardian-consent-checkbox/);
    assert.doesNotMatch(html, /signup-age-blocked-message/);
    // No minimum-age hint before selection.
    assert.doesNotMatch(html, /you must be at least 13/i);
    assert.doesNotMatch(html, /minimum age is 13/i);
    assert.doesNotMatch(html, /must be 13 or older to register/i);
  });

  it('4. AgeTierComparisonCard for 13_15 marks the teen tier active with teen protections and the exact footer', () => {
    const html = renderToStaticMarkup(<AgeTierComparisonCard ageBand="13_15" />);
    assert.match(html, /data-testid="register-age-tier-comparison"/);
    assert.match(html, /data-testid="register-age-tier-teen" data-active="true"/);
    assert.match(html, /data-testid="register-age-tier-adult" data-active="false"/);
    assert.match(html, /Your Tier/);
    assert.match(html, /Isolated text-only Teen Community \(13–17\)/);
    assert.match(html, /Local on-device only \(cloud sync disabled by design\)/);
    assert.match(html, /hidden by default for ages 13–15/);
    assert.match(html, /Google Gemini \(Advanced 18\+\) is hidden and unavailable/);
    assert.match(html, /Built-in quiet hours \(22:00–07:00 local time\)/);
    assert.match(html, /unavailable in AU and restricted regions/);
    assert.match(html, /Your exact birth date is never stored/);
    assert.ok(html.includes(AGE_TIER_FOOTER_TEXT));
    assert.ok(html.includes(GUARDIAN_CONSENT_TEXT) === false);
  });

  it('5. AgeTierComparisonCard for 16_17 marks the teen tier active with the 16–17 health opt-in split', () => {
    const html = renderToStaticMarkup(<AgeTierComparisonCard ageBand="16_17" />);
    assert.match(html, /data-testid="register-age-tier-teen" data-active="true"/);
    assert.match(html, /data-testid="register-age-tier-adult" data-active="false"/);
    assert.match(html, /Ages 16–17: Off by default; optional separate opt-in consent/);
    assert.match(html, /parent\/guardian Terms consent required/);
    assert.ok(html.includes(AGE_TIER_FOOTER_TEXT));
  });

  it('6. AgeTierComparisonCard for 18_plus marks the adult tier active with adult terms and the same footer', () => {
    const html = renderToStaticMarkup(<AgeTierComparisonCard ageBand="18_plus" />);
    assert.match(html, /data-testid="register-age-tier-teen" data-active="false"/);
    assert.match(html, /data-testid="register-age-tier-adult" data-active="true"/);
    assert.match(html, /Isolated text-only Adult Community \(18\+\)/);
    assert.match(html, /opt-in Google Gemini \(Advanced 18\+, client-direct BYOK in eligible regions\)/);
    assert.match(html, /direct Terms acceptance/);
    assert.ok(html.includes(AGE_TIER_FOOTER_TEXT));
  });
});
