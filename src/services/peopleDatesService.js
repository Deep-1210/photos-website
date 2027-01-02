import { getDriveConfig } from './googleDriveService.js';

const cacheKey = (folderId) => `memories:peopleDates:${folderId}`;

/** The saved copy of the main folder's description, for an instant first paint. */
export function readCachedFolderText() {
  const { folderId } = getDriveConfig();
  try {
    return localStorage.getItem(cacheKey(folderId)) || '';
  } catch {
    return '';
  }
}

export function cacheFolderText(text) {
  const { folderId } = getDriveConfig();
  try {
    localStorage.setItem(cacheKey(folderId), text || '');
  } catch {
    /* storage full or blocked: fine */
  }
}

/** The description of the main Drive folder (where birthdays and anniversaries are kept). */
export async function fetchFolderText(signal) {
  const { apiKey, folderId, isConfigured } = getDriveConfig();
  if (!isConfigured) return '';
  const params = new URLSearchParams({ key: apiKey, fields: 'description', supportsAllDrives: 'true' });
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?${params}`, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  const text = data?.description || '';
  cacheFolderText(text);
  return text;
}
