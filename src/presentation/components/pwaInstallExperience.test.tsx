import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { InstallOffer } from '../../domain/pwaContracts';
import { PwaInstallExperience, PwaInstallGuideDialog } from './PwaInstallExperience';

const NATIVE_OFFER: InstallOffer = {
  kind: 'native_prompt',
  reason: 'native_prompt_available',
};
const IOS_SAFARI_OFFER: InstallOffer = {
  kind: 'ios_safari_guide',
  reason: 'ios_safari_manual',
};
const HIDDEN_OFFER: InstallOffer = {
  kind: 'hidden',
  reason: 'already_installed',
};

function renderExperience(overrides: Partial<React.ComponentProps<typeof PwaInstallExperience>> = {}) {
  return renderToStaticMarkup(
    <PwaInstallExperience
      platform="android"
      browser="chromium"
      isInstalled={false}
      offer={NATIVE_OFFER}
      guideOpen={false}
      onInstall={() => {}}
      onDismiss={() => {}}
      onOpenGuide={() => {}}
      onCloseGuide={() => {}}
      {...overrides}
    />,
  );
}

describe('PwaInstallExperience', () => {
  it('renders an accessible native install banner when the Chromium event is available', () => {
    const html = renderExperience();
    assert.match(html, /data-testid="pwa-install-banner"/);
    assert.match(html, /role="region"/);
    assert.match(html, /aria-label="Install Vossan"/);
    assert.match(html, /aria-live="polite"/);
    assert.match(html, /Install Vossan/);
    assert.match(html, /Not now/);
    assert.doesNotMatch(html, /pwa-ios-install-banner/);
  });

  it('renders an iOS guide banner without claiming a native prompt is available', () => {
    const html = renderExperience({ platform: 'ios_safari', browser: 'safari', offer: IOS_SAFARI_OFFER });
    assert.match(html, /data-testid="pwa-ios-install-banner"/);
    assert.match(html, /Show me how/);
    assert.doesNotMatch(html, /pwa-install-banner"/);
  });

  it('renders nothing when installed or when the offer is hidden/unsupported', () => {
    const installed = renderExperience({ isInstalled: true });
    assert.doesNotMatch(installed, /pwa-install-banner/);
    assert.doesNotMatch(installed, /pwa-ios-install-banner/);

    const hidden = renderExperience({ offer: HIDDEN_OFFER });
    assert.doesNotMatch(hidden, /pwa-install-banner/);
    assert.doesNotMatch(hidden, /pwa-ios-install-banner/);

    const unsupported = renderExperience({
      platform: 'desktop',
      browser: 'firefox',
      offer: { kind: 'unsupported', reason: 'unsupported_browser' },
    });
    assert.doesNotMatch(unsupported, /pwa-install-banner/);
    assert.doesNotMatch(unsupported, /pwa-ios-install-banner/);
  });

  it('shows visual Share → Add to Home Screen guidance for iOS Safari', () => {
    const html = renderToStaticMarkup(
      <PwaInstallGuideDialog open platform="ios_safari" browser="safari" onClose={() => {}} />,
    );
    assert.match(html, /role="dialog"/);
    assert.match(html, /aria-modal="true"/);
    assert.match(html, /data-testid="pwa-ios-visual-guide"/);
    assert.match(html, /Share → Add to Home Screen/);
    assert.match(html, /Add to Home Screen/);
    assert.match(html, /does not allow websites to open the installation prompt automatically/);
    assert.doesNotMatch(html, /data-testid="pwa-ios-safari-note"/);
  });

  it('tells third-party iOS browsers to switch to Safari before installing', () => {
    const html = renderToStaticMarkup(
      <PwaInstallGuideDialog
        open
        platform="ios_other_browser"
        browser="chromium"
        onClose={() => {}}
      />,
    );
    assert.match(html, /data-testid="pwa-ios-safari-note"/);
    assert.match(html, /iOS only supports Home Screen installation from/);
    assert.match(html, /Safari/);
  });

  it('keeps the guide closed and unmounted until explicitly opened', () => {
    const html = renderExperience({ platform: 'ios_safari', browser: 'safari', offer: IOS_SAFARI_OFFER });
    assert.doesNotMatch(html, /data-testid="pwa-ios-guide"/);
  });
});
