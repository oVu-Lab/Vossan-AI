import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import type {
  AdAvailabilityPort,
  AppServices,
  MeridianRepository,
  PremiumBackendPort,
  PremiumLocalState,
  PremiumPreferencesStorePort,
} from '../../application/ports';
import { PremiumService } from '../../application/premiumService';
import { classifyAdOutcome, type AdPlacementId, type AdProviderAdapter } from '../../domain/adContracts';
import type { LocalSyncConflictEntry } from '../../domain/premiumContracts';
import type { SyncMutationEnvelope } from '../../domain/syncContracts';
import { AppProvider } from '../context/AppContext';
import { PremiumProvider } from '../context/PremiumContext';
import { AdSenseSlot } from './AdSenseSlot';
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

function createTestServices(premiumModeEnabled: boolean): AppServices {
  const store = createStubStore(premiumModeEnabled);
  const backend = {} as unknown as PremiumBackendPort;
  const repository = {} as unknown as MeridianRepository;
  const premiumService = new PremiumService({ repository, backend, store });

  const ads: AdProviderAdapter = {
    enabled: false,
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
  };
}

describe('Meridian UI Rendering — Profile Premium Section & AdSense Free-Mode Isolation', () => {
  it('1. Renders ProfilePremiumSection in Free Mode with subscription placeholder and zero ads', () => {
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

    assert.match(html, /Free Mode · Local-First/);
    assert.match(html, /Enable Premium Mode \(Free Preview\)/);
    assert.match(html, /Subscription &amp; Billing · Free During Preview/);
    assert.match(html, /Free Preview \(No Paid Plan\)/);
    assert.doesNotMatch(html, /VITE_ADSENSE_PUBLISHER_ID/);
    assert.doesNotMatch(html, /preview_free/);
    assert.doesNotMatch(html, /adsense-slot-dashboard_footer/);
    assert.doesNotMatch(html, /Automatic Multi-Device Sync/);
  });

  it('2. Renders ProfilePremiumSection and clean user-facing Ad Placeholder in Premium Preview Mode', () => {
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

    assert.match(html, /Premium Mode · Free Preview/);
    assert.match(html, /Switch to Free Mode/);
    assert.match(html, /Automatic Multi-Device Sync/);
    assert.match(html, /Sync Reflections \(Private · Encrypted\)/);
    assert.match(html, /Sync AI Coach History \(Private · Encrypted\)/);
    assert.match(html, /adsense-slot-dashboard_footer/);
    assert.doesNotMatch(html, /toggle-ad-consent/);
    assert.doesNotMatch(html, /Allow Sponsored Ads/);
    assert.doesNotMatch(html, /VITE_ADSENSE_PUBLISHER_ID/);
  });
});
