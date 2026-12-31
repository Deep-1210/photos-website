import { useCallback, useRef, useState } from 'react';
import { getClientId, requestAccessToken, revokeAccessToken } from '../services/driveAuth.js';
import { fetchDriveUser } from '../services/driveTagService.js';

const RENEW_MARGIN_MS = 60 * 1000;

/**
 * Editor sign-in. `enabled` is false when no VITE_GOOGLE_CLIENT_ID is configured,
 * in which case the site hides every editing control.
 */
export default function useDriveAuth() {
  const enabled = Boolean(getClientId());
  const [session, setSession] = useState(null); // { token, expiresAt, user }
  const [signingIn, setSigningIn] = useState(false);
  const sessionRef = useRef(null);

  const signIn = useCallback(async () => {
    setSigningIn(true);
    try {
      const response = await requestAccessToken();
      const token = response.access_token;
      const expiresAt = Date.now() + (Number(response.expires_in) || 3600) * 1000;
      const user = sessionRef.current?.user || (await fetchDriveUser(token).catch(() => null));
      const next = { token, expiresAt, user };
      sessionRef.current = next;
      setSession(next);
      return next;
    } finally {
      setSigningIn(false);
    }
  }, []);

  /** A valid access token, renewing it (or asking to sign in) when needed. Call from a click. */
  const getToken = useCallback(async () => {
    const current = sessionRef.current;
    if (current && current.expiresAt - RENEW_MARGIN_MS > Date.now()) return current.token;
    return (await signIn()).token;
  }, [signIn]);

  const signOut = useCallback(() => {
    if (sessionRef.current) revokeAccessToken(sessionRef.current.token);
    sessionRef.current = null;
    setSession(null);
  }, []);

  return { enabled, isSignedIn: Boolean(session), user: session?.user || null, signingIn, signIn, signOut, getToken };
}
