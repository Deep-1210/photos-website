/**
 * Saves an edited photo to Google Drive as a new file next to the original (the original is never changed).
 *
 * Uses the "files this app creates" permission (drive.file), which can only add files to folders the
 * visitor has opened with the app. So the first time a folder is used, Google's folder picker asks the
 * editor to confirm it (one click); after that, saving into it is direct.
 */
const uploads = () => import('./guestUpload.js');

const UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name&supportsAllDrives=true';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export class SaveCopyError extends Error {}

async function upload(token, blob, metadata) {
  const body = new FormData();
  body.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  body.append('file', blob, metadata.name);
  const response = await fetch(UPLOAD_URL, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body });
  if (response.ok) return response.json();
  const error = new SaveCopyError(response.status === 403 || response.status === 404 ? 'no-folder-access' : `Drive said ${response.status}`);
  error.status = response.status;
  throw error;
}

/** Google's folder picker, showing the original's folder ready to choose. Resolves to the chosen folder id, or null. */
async function confirmFolder(token, folder, apiKey) {
  const picker = await (await uploads()).loadPicker();
  return new Promise((resolve) => {
    const view = new picker.DocsView(picker.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true).setMimeTypes(FOLDER_MIME);
    if (typeof view.setFileIds === 'function') view.setFileIds(folder.id);
    else view.setParent(folder.id);
    new picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(token)
      .setDeveloperKey(apiKey)
      .setTitle(`Save the edited copy in “${folder.name}”`)
      .setOrigin(window.location.origin)
      .setCallback((data) => {
        const action = data[picker.Response.ACTION];
        if (action === picker.Action.PICKED) resolve(data[picker.Response.DOCUMENTS]?.[0]?.[picker.Document.ID] || null);
        else if (action === picker.Action.CANCEL) resolve(null);
      })
      .build()
      .setVisible(true);
  });
}

/**
 * @param {{ blob: Blob, fileName: string, folder: { id: string, name: string }, description?: string, apiKey: string }} options
 * @returns {Promise<{ id: string, name: string } | null>} the new file, or null if the editor cancelled
 */
export async function saveCopyToDrive({ blob, fileName, folder, description = '', apiKey }) {
  const token = await (await uploads()).getUploadToken();
  const metadata = (parent) => ({ name: fileName, mimeType: blob.type || 'image/jpeg', parents: [parent], ...(description ? { description } : {}) });
  try {
    return await upload(token, blob, metadata(folder.id));
  } catch (error) {
    if (error.message !== 'no-folder-access') throw error;
  }
  const chosen = await confirmFolder(token, folder, apiKey);
  if (!chosen) return null;
  try {
    return await upload(token, blob, metadata(chosen));
  } catch (error) {
    throw new SaveCopyError(error.message === 'no-folder-access' ? 'You need edit access to that Drive folder to save into it.' : 'The copy couldn’t be saved to Google Drive. Try again.');
  }
}
