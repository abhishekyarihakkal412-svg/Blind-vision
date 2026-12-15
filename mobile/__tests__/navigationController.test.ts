/// <reference types="jest" />
import { router } from 'expo-router';
import {
  getTrackedStackDepth,
  resetNavigationTracking,
  safeCheckCanGoBack,
  safeGoBack,
  safeNavigateTo,
  syncNavigationPathname,
} from '@/services/navigationController';

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    canGoBack: jest.fn(() => false),
    push: jest.fn(),
    replace: jest.fn(),
  },
}));

describe('navigationController safe GO_BACK and stack boundaries', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-14T10:00:00Z'));
    resetNavigationTracking();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('prevents GO_BACK when already on Home (/dashboard)', () => {
    (router.canGoBack as jest.Mock).mockReturnValue(true);
    syncNavigationPathname('/dashboard');

    const res = safeGoBack('/dashboard', '/dashboard');
    expect(res.alreadyHome).toBe(true);
    expect(res.wentBack).toBe(false);
    expect(router.back).not.toHaveBeenCalled();
  });

  it('handles Home -> Settings -> Go back, AI Vision -> Go back, Document -> Go back, Navigation -> Go back', () => {
    (router.canGoBack as jest.Mock).mockReturnValue(true);
    syncNavigationPathname('/dashboard');

    for (const featureRoute of [
      '/accessibility-settings',
      '/vision',
      '/document-reader',
      '/navigation',
    ] as const) {
      safeNavigateTo(featureRoute, '/dashboard');
      syncNavigationPathname(featureRoute);
      expect(getTrackedStackDepth()).toBe(2);
      expect(safeCheckCanGoBack(featureRoute)).toBe(true);

      const backRes = safeGoBack('/dashboard', featureRoute);
      expect(backRes.wentBack).toBe(true);
      expect(backRes.usedFallback).toBe(false);
      expect(getTrackedStackDepth()).toBe(1);

      syncNavigationPathname('/dashboard');
      jest.advanceTimersByTime(400);
    }

    expect(router.back).toHaveBeenCalledTimes(4);
  });

  it('prevents duplicate GO_BACK on rapid repeated back commands', () => {
    (router.canGoBack as jest.Mock).mockReturnValue(true);
    syncNavigationPathname('/dashboard');
    safeNavigateTo('/accessibility-settings', '/dashboard');
    syncNavigationPathname('/accessibility-settings');

    const first = safeGoBack('/dashboard', '/accessibility-settings');
    const second = safeGoBack('/dashboard', '/accessibility-settings');
    expect(first.wentBack).toBe(true);
    expect(second.duplicateIgnored).toBe(true);
    expect(router.back).toHaveBeenCalledTimes(1);

    // After cooldown expires, tracked stack depth is 1 so GO_BACK does NOT fire on empty stack
    jest.advanceTimersByTime(400);
    const third = safeGoBack('/dashboard', '/accessibility-settings');
    expect(third.usedFallback).toBe(true);
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith('/dashboard');
  });

  it('routes to /dashboard safely when stack has no previous screen (deep link / reload)', () => {
    (router.canGoBack as jest.Mock).mockReturnValue(false);
    syncNavigationPathname('/vision');

    const res = safeGoBack('/dashboard', '/vision');
    expect(res.wentBack).toBe(true);
    expect(res.usedFallback).toBe(true);
    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith('/dashboard');
  });
});
