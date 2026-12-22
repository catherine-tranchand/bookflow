// hooks/useRequireAuth.js
import { useCallback } from 'react';
import { router } from 'expo-router';
import { useGlobalContext } from '../context/GlobalProvider';

const AUTH_ROUTE = '/(auth)/sign-up';

/** Auth screen route, optionally with the path to open after login. */
export function authHref(next) {
  return isInternalPath(next)
    ? { pathname: AUTH_ROUTE, params: { next } }
    : AUTH_ROUTE;
}

function isInternalPath(next) {
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//');
}

/**
 * Returns requireAuth(action, { next }):
 * - with a session, runs action() and returns true
 * - without one, opens the auth screen and returns false.
 *   After login the user goes to `next` if given, otherwise back to this screen
 *   (and taps the action again).
 */
export function useRequireAuth() {
  const { isLoggedIn } = useGlobalContext();

  return useCallback(
    (action, { next } = {}) => {
      if (isLoggedIn) {
        action?.();
        return true;
      }
      router.push(authHref(next));
      return false;
    },
    [isLoggedIn]
  );
}

/** Tab listener: blocks the tab for guests and opens the auth screen instead. */
export function useAuthTabListener() {
  const { isLoggedIn } = useGlobalContext();

  return useCallback(
    () => ({
      tabPress: (e) => {
        if (isLoggedIn) return;
        e.preventDefault();
        router.push(AUTH_ROUTE);
      },
    }),
    [isLoggedIn]
  );
}

/**
 * Leave the auth screens: open `next` if given (replacing the auth screens),
 * otherwise return to the screen that opened them.
 * Auth screens always replace each other, so one back() pops the whole (auth) group.
 */
export function leaveAuth(next) {
  if (isInternalPath(next)) router.replace(next);
  else if (router.canGoBack()) router.back();
  else router.replace('/home');
}

/** After a successful sign-in / sign-up: offer genres if the profile has none, else leave. */
export function afterAuth(profile, next) {
  if (!profile?.genres?.length) {
    router.replace(
      isInternalPath(next)
        ? { pathname: '/(auth)/genreselection', params: { next } }
        : '/(auth)/genreselection'
    );
  } else {
    leaveAuth(next);
  }
}
