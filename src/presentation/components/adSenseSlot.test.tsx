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
import { classifyAdOutcome, type AdPlacementId, type AdPlacementMeta, type AdProviderAdapter } from '../../domain/adContracts';
import type { LocalSyncConflictEntry } from '../../domain/premiumContracts';
import type { SyncMutationEnvelope } from '../../domain/syncContracts';
import { AppProvider } from '../context/AppContext';
import { PremiumProvider } from '../context/PremiumContext';
import { AdSenseSlot } from './AdSenseSlot';

const TEST_PLACEMENTS: Record<AdPlacementId, AdPlacementMeta> = {
  dashboard_footer: {
    id: 'dashboard_footer',
    label: 'Dashboard Footer Slot',
    reservedHeightPx: 90,
    description: 'Test dashboard footer slot.',
    premiumOnly: true,
  },
  analytics_sidebar: {
    id: 'analytics_sidebar',
    label: 'Progress Analytics Slot',
    reservedHeightPx: 96,
    description: 'Test analytics slot.',
    premiumOnly: true,
  },
  challenges_banner: {
    id: 'challenges_banner',
    label: 'Challenges Footer Slot',
    reservedHeightPx: 90,
    description: 'Test challenges slot.',
    premiumOnly: true,
  },
  leaderboard_banner: {
    id: 'leaderboard_banner',
    label: 'Leaderboard Sponsor Slot',
    reservedHeightPx: 90,
    description: 'Test leaderboard slot.',
    premiumOnly: true,
  },
  community_feed_banner: {
    id: 'community_feed_banner',
    label: 'Community Feed Slot',
    reservedHeightPx: 90,
    description: 'Test community slot.',
    premiumOnly: true,
  },
};

const ALL_PLACEMENTS: AdPlacementId[] = [
  'dashboard_footer',
  'analytics_sidebar',
  'challenges_banner',
  'leaderboard_banner',
  'community_feed_banner',
];

function createServices(options: {
  adsEnabled: boolean;
  premiumModeEnabled: boolean;
  adConsentGranted: boolean;
  publisherId?: string | null;
  slots?: Partial<Record<AdPlacementId, string>>;
}): AppServices {
  let state: PremiumLocalState = {
    premiumModeEnabled: options.premiumModeEnabled,
    adConsentState: options.adConsentGranted ? 'granted' : 'denied',
    adConsentDecidedAtIso: '2026-12-01T12:00:00.000Z',
    adConsentGranted: options.adConsentGranted,
    multiDeviceSyncEnabled: false,
    syncReflections: false,
    syncCoachHistory: false,
    deviceId: 'dev_ads_test_1',
    deviceLabel: 'Test Browser',
    syncEpoch: 1,
    lastServerSeq: 0,
    lastSyncedAtIso: null,
    updatedAtIso: '2026-12-01T12:00:00.000Z',
  };
  let outbox: SyncMutationEnvelope[] = [];
  let conflicts: LocalSyncConflictEntry[] = [];
  let entityState: Record<string, { version: number; hash: string }> = {};

  const store: PremiumPreferencesStorePort = {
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

  const premiumService = new PremiumService({
    repository: {} as unknown as MeridianRepository,
    backend: {} as unknown as PremiumBackendPort,
    store,
  });

  const ads: AdProviderAdapter = {
    enabled: options.adsEnabled,
    getPlacement: (id) => TEST_PLACEMENTS[id],
  };

  const adAvailability: AdAvailabilityPort = {
    getConfig: (consentGranted) => ({
      publisherId: options.publisherId ?? null,
      slots: options.slots ?? {},
      consentGranted,
    }),
    probeAvailability: async ({ consentGranted }) =>
      classifyAdOutcome({
        isOnline: true,
        configValid: Boolean(options.publisherId && Object.keys(options.slots ?? {}).length > 0),
        consentGranted,
        scriptLoadFailed: false,
        networkProbeSucceeded: true,
        adResourceBlocked: false,
        baitElementHidden: false,
        slotUnfilled: false,
      }),
  };

  return {
    repository: {} as unknown as MeridianRepository,
    xpService: {} as AppServices['xpService'],
    xpSync: { tabId: 'tab-ads-1', isSupported: false, subscribe: () => () => {}, publish: () => null, dispose: () => {} },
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

function renderSlot(placementId: AdPlacementId, services: AppServices): string {
  return renderToStaticMarkup(
    <MemoryRouter>
      <AppProvider services={services}>
        <PremiumProvider>
          <AdSenseSlot placementId={placementId} />
        </PremiumProvider>
      </AppProvider>
    </MemoryRouter>,
  );
}

describe('AdSenseSlot — Five Placements & Kill-Switch Regression Suite', () => {
  it('renders nothing for all five placements when the global kill switch is disabled', () => {
    const services = createServices({
      adsEnabled: false,
      premiumModeEnabled: true,
      adConsentGranted: true,
      publisherId: 'ca-pub-1234567890',
      slots: {
        dashboard_footer: '1111111',
        analytics_sidebar: '2222222',
        challenges_banner: '3333333',
        leaderboard_banner: '4444444',
        community_feed_banner: '5555555',
      },
    });

    for (const id of ALL_PLACEMENTS) {
      const html = renderSlot(id, services);
      assert.equal(html, '', `${id} must render nothing while kill switch is disabled`);
    }
  });

  it('renders nothing for all five placements in Free Local-First Mode even when ads are enabled', () => {
    const services = createServices({
      adsEnabled: true,
      premiumModeEnabled: false,
      adConsentGranted: true,
      publisherId: 'ca-pub-1234567890',
      slots: {
        dashboard_footer: '1111111',
        analytics_sidebar: '2222222',
        challenges_banner: '3333333',
        leaderboard_banner: '4444444',
        community_feed_banner: '5555555',
      },
    });

    for (const id of ALL_PLACEMENTS) {
      const html = renderSlot(id, services);
      assert.equal(html, '', `${id} must render nothing in Free Local-First Mode`);
    }
  });

  it('renders clearly labeled sponsored containers for all five placements in Free Premium Mode without leaking env keys', () => {
    const services = createServices({
      adsEnabled: true,
      premiumModeEnabled: true,
      adConsentGranted: true,
    });

    for (const id of ALL_PLACEMENTS) {
      const html = renderSlot(id, services);
      assert.match(html, new RegExp(`data-testid="adsense-slot-${id}"`));
      assert.match(html, /Sponsored · Supports Free Premium Preview/);
      assert.match(html, new RegExp(TEST_PLACEMENTS[id].label));
      assert.doesNotMatch(html, /VITE_ADSENSE_/);
      assert.doesNotMatch(html, /adsbygoogle/);
    }
  });

  it('never renders a live ad slot or forces ad display when consent is absent even with ads enabled', () => {
    // The application flag being true must not bypass the independent consent gate.
    for (const consent of [false]) {
      const services = createServices({
        adsEnabled: true,
        premiumModeEnabled: true,
        adConsentGranted: consent,
        publisherId: 'ca-pub-1234567890',
        slots: {
          dashboard_footer: '1111111',
          analytics_sidebar: '2222222',
          challenges_banner: '3333333',
          leaderboard_banner: '4444444',
          community_feed_banner: '5555555',
        },
      });
      for (const id of ALL_PLACEMENTS) {
        const html = renderSlot(id, services);
        assert.doesNotMatch(html, /<ins\b/, 'no ad unit may be mounted without consent');
        assert.doesNotMatch(html, /class="[^"]*adsbygoogle/, 'no live AdSense slot may render without consent');
        assert.doesNotMatch(html, /data-ad-slot=/, 'no ad slot ID may be exposed without consent');
      }
    }
  });

  it('renders no live ad unit when no slot IDs are published', () => {
    // This is the Phase 5 production state: the integration is enabled for site verification,
    // but no slot IDs exist, so no ad request can be pushed from the UI.
    const services = createServices({
      adsEnabled: true,
      premiumModeEnabled: true,
      adConsentGranted: true,
      publisherId: 'ca-pub-7845634971708717',
      slots: {},
    });
    const html = renderSlot('dashboard_footer', services);
    // Effects do not run during static SSR, so the initial slot state remains disabled.
    assert.match(html, /data-ad-slot-state="disabled"/);
    assert.doesNotMatch(html, /<ins\b/);
    assert.doesNotMatch(html, /data-ad-slot=/);
    assert.doesNotMatch(html, /data-adtest=/);
  });
});
