/**
 * Google sign-in for editors (Google Identity Services, token model).
 * Visitors never load this; the Google script is only fetched when someone clicks "sign in".
 * The access token lives in memory only and lasts about an hour.
 */
const GIS_SRC = 'https://accounts.google.com/gsi/client';
// Lets the site change file details (such as the description) — not file contents.
export const EDIT_SCOPE = 'https://www.googleapis.com/auth/drive.metadata';

let loaderPromise = null;
let tokenClient = null;
let pendingRequest = null;

export function getClientId() {
  const id = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
  return id && !/^YOUR_/i.test(id) ? id : '';
}

export function loadGoogleIdentity() {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google);
  if (!loaderPromise) {
    loaderPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = GIS_SRC;
      script.async = true;
      script.onload = () => (window.google?.accounts?.oauth2 ? resolve(window.google) : reject(new Error('Google sign-in failed to load.')));
      script.onerror = () => {
        loaderPromise = null;
        reject(new Error('Could not load Google sign-in. Check your internet connection.'));
      };
      document.head.appendChild(script);
    });
  }
  return loaderPromise;
}

function settle(handler) {
  const request = pendingRequest;
  pendingRequest = null;
  if (request) handler(request);
}

async function getTokenClient() {
  const google = await loadGoogleIdentity();
  if (!tokenClient) {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: getClientId(),
      scope: EDIT_SCOPE,
      callback: (response) =>
        settle(({ resolve, reject }) => {
          if (response.error) reject(new Error(response.error_description || 'Google sign-in failed.'));
          else if (!google.accounts.oauth2.hasGrantedAllScopes(response, EDIT_SCOPE)) {
            reject(new Error('Permission to edit Drive file details was not granted. Sign in again and allow access.'));
          } else resolve(response);
        }),
      error_callback: (error) =>
        settle(({ reject }) =>
          reject(Object.assign(new Error(error?.type === 'popup_closed' ? 'Sign-in was cancelled.' : 'Google sign-in failed. Allow pop-ups for this site and try again.'), { code: error?.type })),
        ),
    });
  }
  return tokenClient;
}

/** Opens Google's sign-in pop-up (first time) or silently renews the token. Call from a click. */
export async function requestAccessToken() {
  const client = await getTokenClient();
  return new Promise((resolve, reject) => {
    pendingRequest?.reject(new Error('Sign-in was restarted.'));
    pendingRequest = { resolve, reject };
    client.requestAccessToken({ prompt: '' });
  });
}

export function revokeAccessToken(token) {
  try {
    window.google?.accounts?.oauth2?.revoke?.(token, () => {});
  } catch {
    // Revoking is best-effort; the token expires within the hour anyway.
  }
}
