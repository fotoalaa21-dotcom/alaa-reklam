import { auth } from '../firebase';

/**
 * 🛡️ Authenticated Fetch Helper
 * Automatically attaches the current user's Firebase ID token in the Authorization header.
 */
export async function authFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const currentUser = auth.currentUser;
  let token: string | null = null;
  
  if (currentUser) {
    try {
      token = await currentUser.getIdToken();
    } catch (err) {
      console.warn('[authFetch] Could not retrieve ID token:', err);
    }
  }

  const headers = new Headers(init?.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  return fetch(input, {
    ...init,
    headers,
  });
}
