import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'vossan_ui_haptics_enabled';
const SETTINGS_EVENT = 'vossan:haptics-pref-change';

export type HapticKind = 'tap' | 'success' | 'warning';
export interface HapticCapabilities {
  enabled: boolean;
  touchDevice: boolean;
  vibrateSupported: boolean;
}

export function shouldTriggerHaptic(capabilities: HapticCapabilities): boolean {
  return capabilities.enabled && capabilities.touchDevice && capabilities.vibrateSupported;
}

function isTouchDevice(): boolean {
  return typeof window !== 'undefined' && (
    window.matchMedia?.('(pointer: coarse)').matches === true ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)
  );
}

export function getHapticsEnabled(): boolean {
  try {
    const stored = typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) : null;
    return stored === null ? isTouchDevice() : stored === 'true';
  } catch {
    return isTouchDevice();
  }
}

export function setHapticsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(enabled));
    window.dispatchEvent(new CustomEvent(SETTINGS_EVENT, { detail: enabled }));
  } catch {
    // ignore storage errors
  }
}

export function haptic(kind: HapticKind): void {
  const enabled = getHapticsEnabled();
  const vibrate = typeof navigator !== 'undefined'
    ? navigator.vibrate as unknown as ((pattern: number | number[]) => boolean) | undefined
    : undefined;
  if (!shouldTriggerHaptic({ enabled, touchDevice: isTouchDevice(), vibrateSupported: typeof vibrate === 'function' })) return;
  try {
    vibrate?.call(navigator, kind === 'tap' ? 10 : kind === 'success' ? [10, 40, 20] : [30, 30, 30]);
  } catch {
    // Unsupported vibration APIs are a no-op.
  }
}

export function useHapticsSettings() {
  const [enabled, setEnabled] = useState(getHapticsEnabled);
  useEffect(() => {
    const onPreference = (event: Event) => setEnabled(Boolean((event as CustomEvent<boolean>).detail));
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) setEnabled(event.newValue === 'true');
    };
    window.addEventListener(SETTINGS_EVENT, onPreference);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SETTINGS_EVENT, onPreference);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const updateEnabled = useCallback((next: boolean) => {
    setHapticsEnabled(next);
    setEnabled(next);
  }, []);
  const toggleHaptics = useCallback(() => updateEnabled(!getHapticsEnabled()), [updateEnabled]);
  return { hapticsEnabled: enabled, setHapticsEnabled: updateEnabled, toggleHaptics };
}
