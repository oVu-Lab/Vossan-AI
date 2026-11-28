/**
 * Platform Capability Registry & Focus Adapter contracts.
 * Honest capability detection — never fakes native OS blocking on web.
 */

export interface PlatformCapabilities {
  platform: 'web-desktop' | 'web-mobile' | 'pwa-standalone';
  cameraAvailable: boolean;
  notificationsAvailable: boolean;
  notificationPermission: 'default' | 'granted' | 'denied' | 'unsupported';
  pwaInstallSupported: boolean;
  isInstalledPwa: boolean;
  offlineStorageAvailable: boolean;
  webAudioAvailable: boolean;
  nativeAppBlockingAvailable: boolean;
  nativeScreenTimeAvailable: boolean;
}

export interface FocusBlockerAdapter {
  readonly platformName: string;
  readonly canEnforceSystemBlock: boolean;
  readonly capabilityLabel: string;
  getGuidance(blockedDomains: string[]): string;
}

export interface PlatformCapabilityService {
  getCapabilities(): PlatformCapabilities;
  getFocusAdapter(): FocusBlockerAdapter;
  requestNotificationPermission(): Promise<'default' | 'granted' | 'denied' | 'unsupported'>;
}
