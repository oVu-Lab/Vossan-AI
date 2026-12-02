import React from 'react';
import { Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import type {
  InstallOffer,
  PwaBrowserKind,
  PwaPlatformKind,
} from '../../domain/pwaContracts';
import { Button, Dialog } from '../design-system/primitives';

export interface PwaInstallExperienceProps {
  platform: PwaPlatformKind;
  browser: PwaBrowserKind;
  isInstalled: boolean;
  offer: InstallOffer;
  guideOpen: boolean;
  onInstall: () => void;
  onDismiss: () => void;
  onOpenGuide: () => void;
  onCloseGuide: () => void;
}

function IosInstallVisual({ browser }: { browser: PwaBrowserKind }) {
  const needsSafari = browser !== 'safari';
  return (
    <div
      data-testid="pwa-ios-visual-guide"
      aria-hidden="true"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4"
    >
      <div className="mx-auto w-full max-w-[220px] overflow-hidden rounded-[1.6rem] border-2 border-[var(--border-strong)] bg-[var(--surface-elevated)] shadow-[var(--shadow-elevated)]">
        <div className="flex items-center justify-center border-b border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 py-2">
          <span className="font-mono text-[9px] tracking-[0.14em] uppercase text-[var(--ink-muted)]">
            {needsSafari ? 'Safari' : 'vossan.ai'}
          </span>
        </div>
        <div className="space-y-2 p-3">
          <div className="h-2 w-3/4 rounded-full bg-[var(--border-subtle)]" />
          <div className="h-2 w-full rounded-full bg-[var(--border-subtle)]" />
          <div className="h-2 w-2/3 rounded-full bg-[var(--border-subtle)]" />
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-2.5 py-2">
            <PlusSquare className="h-4 w-4 text-[var(--accent-primary)]" />
            <span className="text-[11px] font-semibold text-[var(--ink-primary)]">
              Add to Home Screen
            </span>
          </div>
        </div>
        <div className="flex items-center justify-center gap-8 border-t border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 py-2.5">
          <span className="flex items-center gap-1 text-[10px] font-medium text-[var(--ink-secondary)]">
            <Share className="h-3.5 w-3.5" /> Share
          </span>
          <span className="flex items-center gap-1 text-[10px] font-medium text-[var(--ink-secondary)]">
            <PlusSquare className="h-3.5 w-3.5" /> Add
          </span>
        </div>
      </div>
      <p className="mt-3 text-center text-[11px] font-medium text-[var(--ink-secondary)]">
        Share → Add to Home Screen
      </p>
    </div>
  );
}

export const PwaInstallGuideDialog: React.FC<{
  open: boolean;
  platform: PwaPlatformKind;
  browser: PwaBrowserKind;
  onClose: () => void;
}> = ({ open, platform, browser, onClose }) => {
  const isThirdPartyIosBrowser = platform === 'ios_other_browser' || browser !== 'safari';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Install Vossan AI"
      description="Add Vossan to your Home Screen for full-screen, offline-ready access."
      maxWidthClass="max-w-sm"
    >
      <div data-testid="pwa-ios-guide" className="space-y-4">
        <IosInstallVisual browser={browser} />

        {isThirdPartyIosBrowser && (
          <div
            data-testid="pwa-ios-safari-note"
            className="flex items-start gap-2 rounded-lg border border-[var(--state-warning)] bg-[var(--surface-subtle)] px-3 py-2.5 text-xs text-[var(--ink-secondary)]"
          >
            <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[var(--state-warning)]" />
            <p>
              iOS only supports Home Screen installation from{' '}
              <strong className="text-[var(--ink-primary)]">Safari</strong>. Open Vossan in
              Safari, then follow the steps below.
            </p>
          </div>
        )}

        <ol className="list-decimal space-y-2.5 pl-5 text-sm text-[var(--ink-secondary)]">
          <li>
            Open Vossan in <strong className="text-[var(--ink-primary)]">Safari</strong>.
          </li>
          <li>
            Tap the <strong className="text-[var(--ink-primary)]">Share</strong> button in the
            toolbar.
          </li>
          <li>
            Choose <strong className="text-[var(--ink-primary)]">Add to Home Screen</strong>, then
            tap <strong className="text-[var(--ink-primary)]">Add</strong>.
          </li>
        </ol>

        <p className="text-xs text-[var(--ink-muted)]">
          iOS does not allow websites to open the installation prompt automatically. These steps
          are the only supported way to install.
        </p>

        <Button className="w-full" onClick={onClose}>
          Got it
        </Button>
      </div>
    </Dialog>
  );
};

/**
 * Unified, accessible installation promotion.
 * Renders a non-blocking banner plus an on-demand guide dialog.
 * Installation state is independent of auth and Premium entitlement.
 */
export const PwaInstallExperience: React.FC<PwaInstallExperienceProps> = ({
  platform,
  browser,
  isInstalled,
  offer,
  guideOpen,
  onInstall,
  onDismiss,
  onOpenGuide,
  onCloseGuide,
}) => {
  const showNativeBanner = !isInstalled && offer.kind === 'native_prompt';
  const showIosBanner =
    !isInstalled &&
    (offer.kind === 'ios_safari_guide' || offer.kind === 'ios_browser_guide');

  return (
    <>
      {showNativeBanner && (
        <div
          data-testid="pwa-install-banner"
          role="region"
          aria-label="Install Vossan"
          aria-live="polite"
          className="fixed top-[calc(4.5rem+env(safe-area-inset-top))] left-4 right-4 sm:right-auto sm:max-w-sm z-30 hud-surface chamfer-sm border border-[var(--accent-primary)] px-4 py-3 shadow-[var(--shadow-elevated)]"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)]">
              <Download className="h-4 w-4 text-[var(--accent-primary)]" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--ink-primary)]">Install Vossan</p>
              <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                Launch faster and keep your workspace available offline.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button size="sm" variant="primary" onClick={onInstall}>
                  <Download className="h-3.5 w-3.5" />
                  Install Vossan
                </Button>
                <Button size="sm" variant="ghost" onClick={onDismiss}>
                  Not now
                </Button>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss install promotion"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center chamfer-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {showIosBanner && (
        <div
          data-testid="pwa-ios-install-banner"
          role="region"
          aria-label="Install Vossan on iOS"
          aria-live="polite"
          className="fixed top-[calc(4.5rem+env(safe-area-inset-top))] left-4 right-4 sm:right-auto sm:max-w-sm z-30 hud-surface chamfer-sm border border-[var(--accent-primary)] px-4 py-3 shadow-[var(--shadow-elevated)]"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)]">
              <Smartphone className="h-4 w-4 text-[var(--accent-primary)]" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--ink-primary)]">Install Vossan</p>
              <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                Add Vossan to your Home Screen for full-screen, offline-ready access.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button size="sm" variant="primary" onClick={onOpenGuide}>
                  <Share className="h-3.5 w-3.5" />
                  Show me how
                </Button>
                <Button size="sm" variant="ghost" onClick={onDismiss}>
                  Not now
                </Button>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss install promotion"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center chamfer-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <PwaInstallGuideDialog
        open={guideOpen}
        platform={platform}
        browser={browser}
        onClose={onCloseGuide}
      />
    </>
  );
};
