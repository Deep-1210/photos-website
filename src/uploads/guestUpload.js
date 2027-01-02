/**
 * Guest uploads with Google's own uploader (the Picker), into the site's "Guest uploads" folder.
 * The visitor signs in with Google and grants only "files this app creates" (drive.file), and needs
 * edit access to that folder (the folder's owner decides who gets it).
 */
import { getClientId, loadGoogleIdentity } from '../services/driveAuth.js';

const UPLOAD_SCOPE = 'https://www.googleapis.com/auth/drive.file';
let uploadToken = null; // { value, expiresAt }
let pickerPromise = null;

export async function getUploadToken() {
  if (uploadToken && uploadToken.expiresAt > Date.now() + 60_000) return uploadToken.value;
  const google = await loadGoogleIdentity();
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: getClientId(),
      scope: UPLOAD_SCOPE,
      callback: (response) => {
        if (response.error) {
          reject(new Error(response.error_description || 'Google sign-in failed.'));
          return;
        }
        uploadToken = { value: response.access_token, expiresAt: Date.now() + (Number(response.expires_in) || 3600) * 1000 };
        resolve(response.access_token);
      },
      error_callback: (error) =>
        reject(new Error(error?.type === 'popup_closed' ? 'Sign-in was cancelled.' : 'Google sign-in failed. Allow pop-ups for this site and try again.')),
    });
    client.requestAccessToken({ prompt: '' });
  });
}

export function loadPicker() {
  if (window.google?.picker) return Promise.resolve(window.google.picker);
  if (!pickerPromise) {
    pickerPromise = new Promise((resolve, reject) => {
      const fail = () => {
        pickerPromise = null;
        reject(new Error('Could not load Google’s uploader. Check your internet connection.'));
      };
      const load = () => window.gapi.load('picker', { callback: () => resolve(window.google.picker), onerror: fail });
      if (window.gapi?.load) {
        load();
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://apis.google.com/js/api.js';
      script.async = true;
      script.onload = load;
      script.onerror = fail;
      document.head.appendChild(script);
    });
  }
  return pickerPromise;
}

/**
 * Opens Google's upload window for the folder. Call from a click.
 * @returns {Promise<number>} how many files were uploaded (0 if cancelled)
 */
export async function openGuestUploader({ folder, apiKey }) {
  const [token, picker] = await Promise.all([getUploadToken(), loadPicker()]);
  return new Promise((resolve) => {
    const view = new picker.DocsUploadView().setParent(folder.id).setIncludeFolders(false);
    const builder = new picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(token)
      .setDeveloperKey(apiKey)
      .enableFeature(picker.Feature.MULTISELECT_ENABLED)
      .setTitle(`Add photos to “${folder.name}”`)
      .setOrigin(window.location.origin)
      .setCallback((data) => {
        const action = data[picker.Response.ACTION];
        if (action === picker.Action.PICKED) resolve((data[picker.Response.DOCUMENTS] || []).length);
        else if (action === picker.Action.CANCEL) resolve(0);
      });
    builder.build().setVisible(true);
  });
}
