import { useCallback, useEffect, useState } from 'react';
import {
  detectPwaPlatform,
  isIosPlatform,
  isStandaloneDisplayMode,
  shouldShowInstallPrompt,
  type PwaPlatformKind,
  type PwaUpdateState,
  type StoragePersistenceInfo,
} from '../../domain/pwaContracts';
import { useApp } from '../context/AppContext';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const INSTALL_DISMISS_STORAGE_KEY = 'vossan_pwa_install_dismissed_at_v1';

function readDismissedAtMs(): number | null {
  try {
    const raw = window.localStorage.getItem(INSTALL_DISMISS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function writeDismissedAtMs(ts: number): void {
  try {
    window.localStorage.setItem(INSTALL_DISMISS_STORAGE_KEY, String(ts));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function readStandaloneFlag(): boolean {
  if (typeof window === 'undefined') return false;
  const standaloneMq =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(display-mode: standalone)').matches
      : false;
  const minimalUiMq =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(display-mode: minimal-ui)').matches
      : false;
  const navStandalone = (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return isStandaloneDisplayMode({
    displayModeStandalone: standaloneMq,
    displayModeMinimalUi: minimalUiMq,
    navigatorStandalone: navStandalone,
  });
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => readStandaloneFlag());
  const [platform, setPlatform] = useState<PwaPlatformKind>('unknown');
  const [dismissedAtMs, setDismissedAtMs] = useState<number | null>(() =>
    typeof window !== 'undefined' ? readDismissedAtMs() : null,
  );

  useEffect(() => {
    setIsInstalled(readStandaloneFlag());
    setPlatform(
      detectPwaPlatform({
        userAgent: window.navigator.userAgent,
        platform: window.navigator.platform,
        maxTouchPoints: window.navigator.maxTouchPoints,
      }),
    );

    const standaloneQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null;

    const handleDisplayModeChange = () => {
      setIsInstalled(readStandaloneFlag());
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    standaloneQuery?.addEventListener?.('change', handleDisplayModeChange);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      standaloneQuery?.removeEventListener?.('change', handleDisplayModeChange);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    const now = Date.now();
    writeDismissedAtMs(now);
    setDismissedAtMs(now);
    return false;
  }, [deferredPrompt]);

  const dismissInstallBanner = useCallback(() => {
    const now = Date.now();
    writeDismissedAtMs(now);
    setDismissedAtMs(now);
  }, []);

  const isIOS = isIosPlatform(platform);
  const canPromptProactively = shouldShowInstallPrompt({
    isInstalled,
    canNativeInstall: Boolean(deferredPrompt),
    platform,
    dismissedAtMs,
    nowMs: Date.now(),
  });

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isIOSSafari: platform === 'ios_safari',
    isIOSOtherBrowser: platform === 'ios_other_browser',
    platform,
    canPromptProactively,
    install,
    dismissInstallBanner,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}

const DEFAULT_UPDATE_STATE: PwaUpdateState = {
  swSupported: false,
  registered: false,
  offlineReady: false,
  needRefresh: false,
  applyingUpdate: false,
  lastCheckedAtIso: null,
  registrationError: null,
};

export function usePwaUpdate() {
  const { services } = useApp();
  const lifecycle = services.pwaLifecycle;
  const [updateState, setUpdateState] = useState<PwaUpdateState>(
    () => lifecycle?.getUpdateState() ?? DEFAULT_UPDATE_STATE,
  );

  useEffect(() => {
    if (!lifecycle) return undefined;
    setUpdateState(lifecycle.getUpdateState());
    return lifecycle.subscribeUpdateState(setUpdateState);
  }, [lifecycle]);

  const applyUpdate = useCallback(async () => {
    await lifecycle?.applyUpdate();
  }, [lifecycle]);

  const dismissUpdatePrompt = useCallback(() => {
    lifecycle?.dismissUpdatePrompt();
  }, [lifecycle]);

  const checkForUpdate = useCallback(async () => {
    if (!lifecycle) return false;
    return lifecycle.checkForUpdate();
  }, [lifecycle]);

  return {
    updateState,
    applyUpdate,
    dismissUpdatePrompt,
    checkForUpdate,
  };
}

export function useStoragePersistence() {
  const { services } = useApp();
  const lifecycle = services.pwaLifecycle;
  const [info, setInfo] = useState<StoragePersistenceInfo | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!lifecycle) return;
    setLoading(true);
    try {
      const next = await lifecycle.getStoragePersistenceInfo();
      setInfo(next);
    } finally {
      setLoading(false);
    }
  }, [lifecycle]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const requestPersistence = useCallback(async () => {
    if (!lifecycle) return false;
    const granted = await lifecycle.requestStoragePersistence();
    await refresh();
    return granted;
  }, [lifecycle, refresh]);

  return {
    info,
    loading,
    refresh,
    requestPersistence,
  };
}
