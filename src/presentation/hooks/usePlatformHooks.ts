import { useCallback, useEffect, useState } from 'react';
import {
  type PwaInstallOutcome,
  type PwaInstallState,
  type PwaUpdateState,
  type StoragePersistenceInfo,
} from '../../domain/pwaContracts';
import { useApp } from '../context/AppContext';

const DEFAULT_INSTALL_STATE: PwaInstallState = {
  platform: 'unknown',
  browser: 'other',
  isInstalled: false,
  canNativeInstall: false,
  dismissedAtMs: null,
  offer: { kind: 'hidden', reason: 'unsupported_browser' },
  lastOutcome: null,
};

export function usePWAInstall() {
  const { services } = useApp();
  const controller = services.pwaInstall;
  const [state, setState] = useState<PwaInstallState>(
    () => controller?.getInstallState() ?? DEFAULT_INSTALL_STATE,
  );
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    if (!controller) return undefined;
    setState(controller.getInstallState());
    return controller.subscribeInstallState(setState);
  }, [controller]);

  const promptInstall = useCallback(async (): Promise<PwaInstallOutcome> => {
    if (!controller) return 'unavailable';
    return controller.promptInstall();
  }, [controller]);

  const install = useCallback(async (): Promise<boolean> => {
    return (await promptInstall()) === 'accepted';
  }, [promptInstall]);

  const dismissPromotion = useCallback(() => {
    controller?.dismissPromotion();
  }, [controller]);

  const openGuide = useCallback(() => setGuideOpen(true), []);
  const closeGuide = useCallback(() => setGuideOpen(false), []);

  const isIOS = state.platform === 'ios_safari' || state.platform === 'ios_other_browser';

  return {
    state,
    offer: state.offer,
    isInstallable: state.canNativeInstall,
    isInstalled: state.isInstalled,
    isIOS,
    isIOSSafari: state.platform === 'ios_safari',
    isIOSOtherBrowser: state.platform === 'ios_other_browser',
    platform: state.platform,
    browser: state.browser,
    lastOutcome: state.lastOutcome,
    canPromptProactively: state.offer.kind !== 'hidden' && state.offer.kind !== 'unsupported',
    guideOpen,
    promptInstall,
    install,
    dismissPromotion,
    dismissInstallBanner: dismissPromotion,
    openGuide,
    closeGuide,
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
