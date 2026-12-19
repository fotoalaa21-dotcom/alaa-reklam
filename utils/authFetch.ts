import { auth } from '../firebase';

/**
 * Waits for Firebase Auth to finish restoring persisted session state before
 * reading `auth.currentUser`, preventing premature unauthenticated requests on mount.
 */
export async function getFreshAuthToken(): Promise<string | null> {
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
    return await currentUser.getIdToken();
  } catch (err) {
    console.warn('[authFetch] Could not retrieve ID token:', err);
    return null;
  }
}

/**
 * 🛡️ Authenticated Fetch Helper
 * Automatically attaches the current user's Firebase ID token in the Authorization header.
 */
export async function authFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const token = await getFreshAuthToken();

  const headers = new Headers(init?.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  return fetch(input, {
    ...init,
    headers,
  });
}
