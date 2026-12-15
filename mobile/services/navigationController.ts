import { router } from 'expo-router';
import { VoiceRouteTarget } from '@/types';

const BACK_COOLDOWN_MS = 350;
const NAV_COOLDOWN_MS = 250;

let trackedRouteStack: string[] = [];
let lastBackDispatchedAt = 0;
let lastNavDispatchedAt = 0;
let lastNavRoute = '';

function normalizeRoute(path: string | null | undefined): string {
  if (!path) return '';
  const cleaned = path.split('?')[0].replace(/\/+$/, '');
  return cleaned || '/';
}

export function resetNavigationTracking(initialRoute?: string): void {
  trackedRouteStack = initialRoute ? [normalizeRoute(initialRoute)] : [];
  lastBackDispatchedAt = 0;
  lastNavDispatchedAt = 0;
  lastNavRoute = '';
}

/**
 * Keeps an in-memory mirror of the active stack so rapid repeated back actions
 * can detect stack boundaries synchronously before React Navigation drains its queue.
 */
export function syncNavigationPathname(pathname: string | null | undefined): void {
  const clean = normalizeRoute(pathname);
  if (!clean) return;

  if (clean === '/dashboard' || clean === '/login' || clean === '/onboarding') {
    trackedRouteStack = [clean];
    return;
  }

  const top = trackedRouteStack[trackedRouteStack.length - 1];
  if (top === clean) return;

  // If the pathname jumped back to an earlier entry (e.g. hardware/browser back), pop to it
  const existingIdx = trackedRouteStack.lastIndexOf(clean);
  if (existingIdx >= 0) {
    trackedRouteStack = trackedRouteStack.slice(0, existingIdx + 1);
    return;
  }

  trackedRouteStack = [...trackedRouteStack, clean].slice(-25);
}

export function getTrackedStackDepth(): number {
  return trackedRouteStack.length;
}

export function safeCheckCanGoBack(currentPathname?: string | null): boolean {
  const clean = normalizeRoute(currentPathname);
  if (clean === '/dashboard' || clean === '/login' || clean === '/onboarding') {
    return false;
  }

  // If tracked stack has only 1 entry (root or post-pop), do not dispatch GO_BACK
  if (trackedRouteStack.length === 1) {
    return false;
  }

  try {
    return Boolean(router.canGoBack());
  } catch {
    return false;
  }
}

export interface SafeGoBackOutcome {
  wentBack: boolean;
  alreadyHome: boolean;
  atPreAuthRoot: boolean;
  duplicateIgnored: boolean;
  usedFallback: boolean;
  fallbackRoute?: VoiceRouteTarget;
}

/**
 * Safely navigates to the previous screen without ever dispatching an unhandled
 * GO_BACK action to an empty or unmounted navigator.
 */
export function safeGoBack(
  fallbackRoute: VoiceRouteTarget = '/dashboard',
  currentPathname?: string | null
): SafeGoBackOutcome {
  const now = Date.now();
  if (now - lastBackDispatchedAt < BACK_COOLDOWN_MS) {
    return {
      wentBack: false,
      alreadyHome: false,
      atPreAuthRoot: false,
      duplicateIgnored: true,
      usedFallback: false,
    };
  }

  const clean =
    normalizeRoute(currentPathname) ||
    trackedRouteStack[trackedRouteStack.length - 1] ||
    '';

  if (clean === '/dashboard') {
    return {
      wentBack: false,
      alreadyHome: true,
      atPreAuthRoot: false,
      duplicateIgnored: false,
      usedFallback: false,
    };
  }

  lastBackDispatchedAt = now;

  if (safeCheckCanGoBack(clean)) {
    if (trackedRouteStack.length > 1) {
      trackedRouteStack = trackedRouteStack.slice(0, -1);
    } else if (trackedRouteStack.length === 1) {
      trackedRouteStack = [fallbackRoute];
    }

    try {
      router.back();
      return {
        wentBack: true,
        alreadyHome: false,
        atPreAuthRoot: false,
        duplicateIgnored: false,
        usedFallback: false,
      };
    } catch {
      // Fall through to explicit route replacement below
    }
  }

  if (clean === '/login' || clean === '/onboarding') {
    return {
      wentBack: false,
      alreadyHome: false,
      atPreAuthRoot: true,
      duplicateIgnored: false,
      usedFallback: false,
    };
  }

  const effectiveFallback: VoiceRouteTarget =
    clean === '/register' ? '/login' : fallbackRoute;
  trackedRouteStack = [effectiveFallback];

  try {
    router.replace(effectiveFallback);
  } catch {
    // Ignore if navigation container has not mounted yet
  }

  return {
    wentBack: true,
    alreadyHome: false,
    atPreAuthRoot: false,
    duplicateIgnored: false,
    usedFallback: true,
    fallbackRoute: effectiveFallback,
  };
}

/**
 * Safely navigates to a target route while preventing duplicate stacked entries
 * or rapid back-to-back navigation calls.
 */
export function safeNavigateTo(
  route: VoiceRouteTarget,
  currentPathname?: string | null
): void {
  const now = Date.now();
  const cleanCurrent = normalizeRoute(currentPathname);
  if (cleanCurrent === route) return;
  if (lastNavRoute === route && now - lastNavDispatchedAt < NAV_COOLDOWN_MS) {
    return;
  }

  lastNavRoute = route;
  lastNavDispatchedAt = now;

  try {
    if (route === '/dashboard' || route === '/login' || route === '/onboarding') {
      trackedRouteStack = [route];
      router.replace(route);
      return;
    }

    trackedRouteStack = [...trackedRouteStack.filter((r) => r !== route), route].slice(-25);
    router.push(route);
  } catch {
    // Ignore if navigation container is not mounted
  }
}
