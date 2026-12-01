import React from 'react';
import { Camera, Bell, Mic, ShieldAlert } from 'lucide-react';
import {
  getBrowserPermissionExplainer,
  getThirdPartyDisclosureCopy,
  type BrowserPermissionKind,
  type ProviderIdentityInput,
  type ThirdPartyDisclosurePurpose,
} from '../../domain/permissions';
import { Button, Dialog } from '../design-system/primitives';

export type NativePermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported';

/**
 * Inspects native browser permission status without triggering any prompt.
 * Used to avoid re-asking after permission is already granted and to detect
 * prior denials cleanly.
 */
export async function queryNativePermissionState(kind: BrowserPermissionKind): Promise<NativePermissionState> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'unsupported';
  }

  if (kind === 'notifications') {
    if (!('Notification' in window)) return 'unsupported';
    const perm = Notification.permission;
    if (perm === 'granted' || perm === 'denied') return perm;
    return 'prompt';
  }

  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    return 'unsupported';
  }

  if ('permissions' in navigator && typeof navigator.permissions.query === 'function') {
    try {
      const status = await navigator.permissions.query({
        name: kind as PermissionName,
      });
      if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
        return status.state;
      }
    } catch {
      // Safari/Firefox may not support permissions.query for camera/microphone
    }
  }

  return 'prompt';
}

export interface PermissionExplainerDialogProps {
  open: boolean;
  kind: BrowserPermissionKind;
  onCancel: () => void;
  onConfirm: () => void;
}

const PERMISSION_ICONS: Record<BrowserPermissionKind, React.ReactNode> = {
  camera: <Camera className="w-4 h-4 text-[var(--accent-primary)]" />,
  microphone: <Mic className="w-4 h-4 text-[var(--accent-primary)]" />,
  notifications: <Bell className="w-4 h-4 text-[var(--accent-primary)]" />,
};

export const PermissionExplainerDialog: React.FC<PermissionExplainerDialogProps> = ({
  open,
  kind,
  onCancel,
  onConfirm,
}) => {
  const copy = getBrowserPermissionExplainer(kind);
  return (
    <Dialog open={open} onClose={onCancel} title={copy.title} maxWidthClass="max-w-md">
      <div className="space-y-5">
        <div className="flex items-start gap-3 p-3.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
          <span className="mt-0.5 shrink-0">{PERMISSION_ICONS[kind]}</span>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">{copy.body}</p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onCancel}>
            Not Now
          </Button>
          <Button onClick={onConfirm}>
            Continue &amp; Request Access
          </Button>
        </div>
      </div>
    </Dialog>
  );
};

export interface ThirdPartyAIDisclosureDialogProps {
  open: boolean;
  provider: ProviderIdentityInput;
  purpose: ThirdPartyDisclosurePurpose;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ThirdPartyAIDisclosureDialog: React.FC<ThirdPartyAIDisclosureDialogProps> = ({
  open,
  provider,
  purpose,
  onCancel,
  onConfirm,
}) => {
  const copy = getThirdPartyDisclosureCopy(provider, purpose);
  return (
    <Dialog open={open} onClose={onCancel} title={copy.title} maxWidthClass="max-w-md">
      <div className="space-y-5">
        <div className="flex items-start gap-3 p-3.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
          <ShieldAlert className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">{copy.body}</p>
        </div>
        <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
          We will remember your choice for this provider and purpose, and ask again if you switch AI providers, use a different media type, or the disclosure version changes.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button onClick={onConfirm}>
            Continue
          </Button>
        </div>
      </div>
    </Dialog>
  );
};
