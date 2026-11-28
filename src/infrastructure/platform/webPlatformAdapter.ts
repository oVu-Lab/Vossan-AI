import type {
  FocusBlockerAdapter,
  PlatformCapabilities,
  PlatformCapabilityService,
} from '../../domain/platformContracts';

class WebFocusBlockerAdapter implements FocusBlockerAdapter {
  readonly platformName = 'Web Browser / PWA';
  readonly canEnforceSystemBlock = false;
  readonly capabilityLabel = 'Web Focus Workspace (Manual Intentions & Distraction Log)';

  getGuidance(blockedDomains: string[]): string {
    if (blockedDomains.length === 0) {
      return 'Add websites that tend to pull your attention away to build intentional focus checklists.';
    }
    return `Web browsers cannot silently block OS-level apps or external tabs. Close tabs for ${blockedDomains.slice(0, 3).join(', ')} before starting your timer, or pair with an OS Focus / Do Not Disturb mode.`;
  }
}

export class WebPlatformCapabilityService implements PlatformCapabilityService {
  private readonly focusAdapter = new WebFocusBlockerAdapter();

  getCapabilities(): PlatformCapabilities {
    const hasWindow = typeof window !== 'undefined';
    const hasNav = typeof navigator !== 'undefined';

    const isStandalone =
      hasWindow &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true);

    const isNarrow = hasWindow && window.innerWidth < 768;
    const platform: PlatformCapabilities['platform'] = isStandalone
      ? 'pwa-standalone'
      : isNarrow
        ? 'web-mobile'
        : 'web-desktop';

    const cameraAvailable = Boolean(hasNav && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    const notificationsAvailable = hasWindow && 'Notification' in window;
    const notificationPermission: PlatformCapabilities['notificationPermission'] = notificationsAvailable
      ? (Notification.permission as 'default' | 'granted' | 'denied')
      : 'unsupported';

    const offlineStorageAvailable = hasWindow && 'indexedDB' in window;
    const webAudioAvailable =
      hasWindow && ('AudioContext' in window || 'webkitAudioContext' in (window as unknown as Record<string, unknown>));

    return {
      platform,
      cameraAvailable,
      notificationsAvailable,
      notificationPermission,
      pwaInstallSupported: hasWindow && 'serviceWorker' in navigator,
      isInstalledPwa: isStandalone,
      offlineStorageAvailable,
      webAudioAvailable,
      nativeAppBlockingAvailable: false,
      nativeScreenTimeAvailable: false,
    };
  }

  getFocusAdapter(): FocusBlockerAdapter {
    return this.focusAdapter;
  }

  async requestNotificationPermission(): Promise<'default' | 'granted' | 'denied' | 'unsupported'> {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    if (Notification.permission === 'denied') {
      return 'denied'; // Never nag after explicit denial
    }
    if (Notification.permission === 'granted') {
      return 'granted';
    }
    return Notification.requestPermission();
  }
}
