import React, { createContext, useContext } from 'react';
import { useSmartNavigationState } from './useSmartNavigation';

export type SmartNavigationContextValue = ReturnType<typeof useSmartNavigationState>;

const SmartNavigationContext = createContext<SmartNavigationContextValue | null>(null);

/**
 * Keeps live GPS tracking, route progress, and pause/stop state persistent across
 * screen transitions (e.g., temporarily opening AI Vision to read a sign mid-walk).
 */
export function SmartNavigationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const value = useSmartNavigationState();
  return (
    <SmartNavigationContext.Provider value={value}>
      {children}
    </SmartNavigationContext.Provider>
  );
}

export function useSmartNavigation(): SmartNavigationContextValue {
  const ctx = useContext(SmartNavigationContext);
  if (!ctx) {
    throw new Error('useSmartNavigation must be used inside SmartNavigationProvider');
  }
  return ctx;
}

