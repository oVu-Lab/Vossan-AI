import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ContextualUtilityConfig } from '../layout/contextualUtilityModel';

interface ContextualUtilityContextValue {
  config: ContextualUtilityConfig | null;
  register: (ownerId: string, config: ContextualUtilityConfig | null) => void;
  unregister: (ownerId: string) => void;
  mobileMenuOpen: boolean;
  setMobileMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

const ContextualUtilityContext = createContext<ContextualUtilityContextValue | null>(null);

export const ContextualUtilityProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [config, setConfig] = useState<ContextualUtilityConfig | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const ownerIdRef = useRef<string | null>(null);

  const register = useCallback((ownerId: string, nextConfig: ContextualUtilityConfig | null) => {
    ownerIdRef.current = ownerId;
    setConfig(nextConfig);
  }, []);

  const unregister = useCallback((ownerId: string) => {
    if (ownerIdRef.current === ownerId) {
      ownerIdRef.current = null;
      setConfig(null);
      setMobileMenuOpen(false);
    }
  }, []);

  const value = useMemo(
    () => ({
      config,
      register,
      unregister,
      mobileMenuOpen,
      setMobileMenuOpen,
    }),
    [config, register, unregister, mobileMenuOpen],
  );

  return (
    <ContextualUtilityContext.Provider value={value}>
      {children}
    </ContextualUtilityContext.Provider>
  );
};

export function useContextualUtility(): ContextualUtilityContextValue {
  const ctx = useContext(ContextualUtilityContext);
  if (!ctx) {
    throw new Error('useContextualUtility must be used inside ContextualUtilityProvider');
  }
  return ctx;
}

/**
 * Registers page-specific contextual tools for the far-left utility area (and
 * mobile header contextual menu). Automatically cleans up on unmount without
 * clobbering a newly mounted route's registration.
 */
export function useRegisterContextualUtility(
  config: ContextualUtilityConfig | null,
): void {
  const ctx = useContext(ContextualUtilityContext);
  const ownerIdRef = useRef<string>(`util-${Math.random().toString(36).slice(2, 9)}`);

  useEffect(() => {
    if (!ctx) return;
    ctx.register(ownerIdRef.current, config);
  }, [ctx, config]);

  useEffect(() => {
    if (!ctx) return;
    const id = ownerIdRef.current;
    return () => {
      ctx.unregister(id);
    };
  }, [ctx]);
}
