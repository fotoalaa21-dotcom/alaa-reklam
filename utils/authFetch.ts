import { auth } from '../firebase';

/**
 * Waits for Firebase Auth to finish restoring persisted session state before
 * reading `auth.currentUser`, preventing premature unauthenticated requests on mount.
 */
export async function getFreshAuthToken(forceRefresh = false): Promise<string | null> {
  try {
    const authWithReady = auth as typeof auth & { authStateReady?: () => Promise<void> };
    if (typeof authWithReady.authStateReady === 'function') {
      await authWithReady.authStateReady();
    }
  } catch (err) {
    console.warn('[authFetch] authStateReady warning:', err);
  }

  const currentUser = auth.currentUser;
  if (!currentUser) return null;

  try {
    return await currentUser.getIdToken(forceRefresh);
  } catch (err) {
    console.warn('[authFetch] Could not retrieve ID token:', err);
    return null;
  }
}

/**
 * 🛡️ Authenticated Fetch Helper
 * Automatically attaches the current user's Firebase ID token in the Authorization header
 * and retries once with a force-refreshed token if the server responds with HTTP 401.
 */
export async function authFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const initialHeaders = new Headers(init?.headers || {});
  const hasExplicitAuth = initialHeaders.has('Authorization');

  const token = hasExplicitAuth ? null : await getFreshAuthToken(false);
  if (token) {
    initialHeaders.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(input, {
    ...init,
    headers: initialHeaders,
  });

  if (res.status === 401 && !hasExplicitAuth && auth.currentUser) {
    const refreshedToken = await getFreshAuthToken(true);
    if (refreshedToken && refreshedToken !== token) {
      const retryHeaders = new Headers(init?.headers || {});
      retryHeaders.set('Authorization', `Bearer ${refreshedToken}`);
      return fetch(input, {
        ...init,
        headers: retryHeaders,
      });
    }
  }

  return res;
}
