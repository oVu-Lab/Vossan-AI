import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeLeftWingWidthPx,
  computeUtilityPanelWidthPx,
  countUtilityItems,
  hasRenderableUtilityContent,
  isRouteSuppressedForLeftUtility,
  resolveUtilityPresentationMode,
  selectRailQuickItems,
  type ContextualUtilityConfig,
} from './contextualUtilityModel';

const SAMPLE_CONFIG: ContextualUtilityConfig = {
  id: 'habits',
  title: 'Habit Tools',
  groups: [
    {
      id: 'primary',
      items: [
        {
          id: 'new',
          kind: 'action',
          label: 'New Habit',
          icon: 'plus',
          emphasis: 'primary',
          onSelect: () => undefined,
        },
        {
          id: 'disabled-item',
          kind: 'action',
          label: 'Disabled',
          icon: 'archive',
          disabled: true,
          onSelect: () => undefined,
        },
      ],
    },
    {
      id: 'nav',
      items: [
        { id: 'analytics', kind: 'link', label: 'Analytics', icon: 'barChart', to: '/analytics' },
        { id: 'no-icon', kind: 'link', label: 'No Icon', to: '/planner' },
        { id: 'anchor', kind: 'anchor', label: 'Jump', icon: 'palette', targetId: 'settings-appearance' },
      ],
    },
  ],
};

describe('contextualUtilityModel', () => {
  it('suppresses serene, sidebar-heavy, and standalone routes', () => {
    assert.equal(isRouteSuppressedForLeftUtility('/breathing'), true);
    assert.equal(isRouteSuppressedForLeftUtility('/coach'), true);
    assert.equal(isRouteSuppressedForLeftUtility('/style'), true);
    assert.equal(isRouteSuppressedForLeftUtility('/legal/privacy'), true);
    assert.equal(isRouteSuppressedForLeftUtility('/welcome'), true);
    assert.equal(isRouteSuppressedForLeftUtility('/pricing'), true);

    // App routes now carry their own page-specific utility content.
    assert.equal(isRouteSuppressedForLeftUtility('/achievements'), false);
    assert.equal(isRouteSuppressedForLeftUtility('/social'), false);
    assert.equal(isRouteSuppressedForLeftUtility('/wellness'), false);
    assert.equal(isRouteSuppressedForLeftUtility('/challenges'), false);

    assert.equal(isRouteSuppressedForLeftUtility('/'), false);
    assert.equal(isRouteSuppressedForLeftUtility('/habits'), false);
    assert.equal(isRouteSuppressedForLeftUtility('/goals'), false);
    assert.equal(isRouteSuppressedForLeftUtility('/analytics'), false);
    assert.equal(isRouteSuppressedForLeftUtility('/settings'), false);
  });

  it('hides the utility layer when config is null, empty, or on a suppressed route', () => {
    assert.equal(hasRenderableUtilityContent(null, '/habits'), false);
    assert.equal(
      hasRenderableUtilityContent({ id: 'empty', title: 'Empty', groups: [{ id: 'g', items: [] }] }, '/habits'),
      false,
    );
    assert.equal(hasRenderableUtilityContent(SAMPLE_CONFIG, '/breathing'), false);
    assert.equal(hasRenderableUtilityContent(SAMPLE_CONFIG, '/coach'), false);
    assert.equal(hasRenderableUtilityContent(SAMPLE_CONFIG, '/habits'), true);
    assert.equal(countUtilityItems(SAMPLE_CONFIG), 5);
  });

  it('resolves non-overlapping responsive presentation modes across viewports', () => {
    assert.equal(
      resolveUtilityPresentationMode({ viewportWidth: 390, wideCollapsed: false, compactExpanded: false }),
      'mobile_menu',
    );
    assert.equal(
      resolveUtilityPresentationMode({ viewportWidth: 768, wideCollapsed: false, compactExpanded: true }),
      'mobile_menu',
    );
    assert.equal(
      resolveUtilityPresentationMode({ viewportWidth: 1024, wideCollapsed: false, compactExpanded: false }),
      'desktop_rail',
    );
    assert.equal(
      resolveUtilityPresentationMode({ viewportWidth: 1366, wideCollapsed: false, compactExpanded: false }),
      'desktop_rail',
    );
    assert.equal(
      resolveUtilityPresentationMode({ viewportWidth: 1366, wideCollapsed: false, compactExpanded: true }),
      'desktop_overlay',
    );
    assert.equal(
      resolveUtilityPresentationMode({ viewportWidth: 1536, wideCollapsed: false, compactExpanded: false }),
      'desktop_panel',
    );
    assert.equal(
      resolveUtilityPresentationMode({ viewportWidth: 1920, wideCollapsed: false, compactExpanded: false }),
      'desktop_panel',
    );
    assert.equal(
      resolveUtilityPresentationMode({ viewportWidth: 1920, wideCollapsed: true, compactExpanded: false }),
      'desktop_rail',
    );
  });

  it('computes far-left wing width safely clear of the central HudViewport plate', () => {
    assert.equal(computeLeftWingWidthPx(390), 0);
    assert.equal(computeLeftWingWidthPx(768), 0);
    assert.equal(computeLeftWingWidthPx(1024), 40);
    assert.equal(computeLeftWingWidthPx(1366), 95);
    assert.equal(computeLeftWingWidthPx(1536), 138);
    assert.equal(computeLeftWingWidthPx(1920), 200);
  });

  it('returns readable docked and overlay panel widths without crushing embedded sections', () => {
    assert.equal(computeUtilityPanelWidthPx(1280), 264);
    assert.equal(computeUtilityPanelWidthPx(1536), 236);
    assert.equal(computeUtilityPanelWidthPx(1920), 252);
  });

  it('selects enabled icon-bearing quick items for the collapsed slim rail', () => {
    const railItems = selectRailQuickItems(SAMPLE_CONFIG, 5);
    assert.deepEqual(
      railItems.map((item) => item.id),
      ['new', 'analytics', 'anchor'],
    );
    assert.deepEqual(
      selectRailQuickItems(SAMPLE_CONFIG, 2).map((item) => item.id),
      ['new', 'analytics'],
    );
  });
});
