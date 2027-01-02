import { normalizeMedia } from '../utils/imageHelpers.js';
import { runWithConcurrency } from '../utils/async.js';

const DRIVE_FILES_ENDPOINT = 'https://www.googleapis.com/drive/v3/files';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const PAGE_SIZE = 1000; // Drive API maximum
const MAX_PAGES_PER_FOLDER = 100; // up to 100,000 items per folder
const MAX_FOLDERS = 300; // safety cap on subfolders scanned
const MAX_DEPTH = 5; // how deep inside an album subfolders are followed
const CONCURRENCY = 4; // albums scanned in parallel
const FILE_FIELDS =
  'nextPageToken,files(id,name,mimeType,createdTime,description,thumbnailLink,webViewLink,size,' +
  'imageMediaMetadata(width,height,rotation,time,cameraMake,cameraModel,location),videoMediaMetadata(width,height,durationMillis))';

export class DriveServiceError extends Error {
  constructor(message, { status = 0, reason = 'unknown' } = {}) {
    super(message);
    this.name = 'DriveServiceError';
    this.status = status;
    this.reason = reason;
  }
}

export function getDriveConfig() {
  const apiKey = (import.meta.env.VITE_GOOGLE_API_KEY || '').trim();
  const folderId = (import.meta.env.VITE_DRIVE_FOLDER_ID || '').trim();
  const looksLikePlaceholder = (value) => !value || /^YOUR_/i.test(value);
  return {
    apiKey,
    folderId,
    isConfigured: !looksLikePlaceholder(apiKey) && !looksLikePlaceholder(folderId),
  };
}

function buildQuery(folderId) {
  // Escape quotes/backslashes so the folder ID can never break out of the query string.
  const safeId = folderId.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return `'${safeId}' in parents and trashed = false and (mimeType contains 'image/' or mimeType contains 'video/' or mimeType contains 'audio/' or mimeType = '${FOLDER_MIME}')`;
}

function describeHttpError(status, payload) {
  const apiError = payload?.error;
  const apiMessage = apiError?.message || '';
  const reason = apiError?.errors?.[0]?.reason || apiError?.status || 'unknown';

  if (status === 400 && /api key/i.test(apiMessage)) {
    return new DriveServiceError('The Google API key is invalid. Check VITE_GOOGLE_API_KEY in your .env file.', { status, reason: 'invalidKey' });
  }
  if (status === 403) {
    if (/has not been used|is disabled|accessNotConfigured/i.test(`${apiMessage} ${reason}`)) {
      return new DriveServiceError('The Google Drive API is not enabled for this API key’s project. Enable it in Google Cloud Console.', { status, reason: 'apiDisabled' });
    }
    if (/referer|referrer/i.test(apiMessage)) {
      return new DriveServiceError('This website’s address is not allowed by the API key restrictions. Add it under “Website restrictions”.', { status, reason: 'refererBlocked' });
    }
    if (/rate|quota/i.test(`${apiMessage} ${reason}`)) {
      return new DriveServiceError('Google Drive is receiving too many requests right now. Please try again in a moment.', { status, reason: 'rateLimited' });
    }
    return new DriveServiceError('Access to the Drive folder was denied. Make sure it is shared as “Anyone with the link”.', { status, reason });
  }
  if (status === 404) {
    return new DriveServiceError('The Drive folder could not be found. Check VITE_DRIVE_FOLDER_ID and the folder’s sharing settings.', { status, reason: 'notFound' });
  }
  if (status === 429) {
    return new DriveServiceError('Too many requests to Google Drive. Please wait a moment and retry.', { status, reason: 'rateLimited' });
  }
  if (status >= 500) {
    return new DriveServiceError('Google Drive is temporarily unavailable. Please try again shortly.', { status, reason: 'serverError' });
  }
  return new DriveServiceError(apiMessage || `Google Drive request failed (HTTP ${status}).`, { status, reason });
}

async function fetchPage({ apiKey, folderId, pageToken, signal }) {
  const params = new URLSearchParams({
    q: buildQuery(folderId),
    key: apiKey,
    fields: FILE_FIELDS,
    pageSize: String(PAGE_SIZE),
    orderBy: 'createdTime desc',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  if (pageToken) params.set('pageToken', pageToken);

  let response;
  try {
    response = await fetch(`${DRIVE_FILES_ENDPOINT}?${params.toString()}`, { signal });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new DriveServiceError('Could not reach Google Drive. Check your internet connection and try again.', { reason: 'network' });
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) throw describeHttpError(response.status, payload);
  if (!payload || !Array.isArray(payload.files)) {
    throw new DriveServiceError('Google Drive returned an unexpected response.', { status: response.status, reason: 'badResponse' });
  }
  return payload;
}

/** Every image, video and subfolder directly inside one folder, following nextPageToken. */
async function listFolder({ apiKey, folderId, signal }) {
  const files = [];
  let pageToken;
  let pages = 0;
  do {
    const page = await fetchPage({ apiKey, folderId, pageToken, signal });
    files.push(...page.files);
    pageToken = page.nextPageToken;
    pages += 1;
  } while (pageToken && pages < MAX_PAGES_PER_FOLDER);
  return files;
}

const isFolder = (file) => file.mimeType === FOLDER_MIME;

// A top-level subfolder with one of these names is where visitors can add photos.
const UPLOAD_FOLDER_NAME = /^\s*(guest\s*uploads?|uploads?|guest\s*photos)\s*$/i;
const uploadFolderKey = (folderId) => `memories:uploadFolder:${folderId}`;

/** The "Guest uploads" folder found on the last scan ({ id, name }), or null. */
export function getUploadFolder() {
  const { folderId } = getDriveConfig();
  try {
    return JSON.parse(window.localStorage.getItem(uploadFolderKey(folderId)) || 'null');
  } catch {
    return null;
  }
}

function rememberUploadFolder(folderId, folder) {
  try {
    if (folder) window.localStorage.setItem(uploadFolderKey(folderId), JSON.stringify({ id: folder.id, name: folder.name }));
    else window.localStorage.removeItem(uploadFolderKey(folderId));
  } catch {
    // storage unavailable: uploads just aren't offered
  }
}
const isMedia = (file) => /^(image|video|audio)\//.test(file.mimeType || '');

/**
 * Fetch metadata for every image, video and audio file (slideshow music) in the configured public folder.
 * Files directly in the folder have no album; each subfolder becomes an album, and files in
 * deeper subfolders belong to their top-level album. Only metadata is downloaded — never image bytes.
 *
 * @param {{ signal?: AbortSignal, onProgress?: (loadedCount: number) => void }} options
 * @returns {Promise<Array>} normalized media items, newest upload first
 */
export async function fetchLibrary({ signal, onProgress } = {}) {
  const { apiKey, folderId, isConfigured } = getDriveConfig();
  if (!isConfigured) {
    throw new DriveServiceError('Google Drive is not configured yet. Add VITE_GOOGLE_API_KEY and VITE_DRIVE_FOLDER_ID to your .env file, then restart the dev server.', { reason: 'notConfigured' });
  }

  const media = [];
  const seen = new Set();
  // parentId: the folder the file sits in (edited copies are saved next to the original).
  const addMedia = (file, album, parentId) => {
    if (!file?.id || seen.has(file.id) || !isMedia(file)) return;
    seen.add(file.id);
    media.push({ ...normalizeMedia(file, album), parentId });
  };

  const rootFiles = await listFolder({ apiKey, folderId, signal });
  const albumFolders = rootFiles.filter(isFolder);
  rememberUploadFolder(folderId, albumFolders.find((folder) => UPLOAD_FOLDER_NAME.test(folder.name || '')) || null);
  rootFiles.forEach((file) => addMedia(file, null, folderId));
  onProgress?.(media.length);

  let folderBudget = MAX_FOLDERS;
  const visited = new Set([folderId]);

  await runWithConcurrency(albumFolders, CONCURRENCY, async (albumFolder) => {
    const album = { id: albumFolder.id, name: albumFolder.name };
    const queue = [{ id: albumFolder.id, depth: 1 }];
    while (queue.length && folderBudget > 0) {
      const { id, depth } = queue.shift();
      if (visited.has(id)) continue;
      visited.add(id);
      folderBudget -= 1;
      const files = await listFolder({ apiKey, folderId: id, signal });
      for (const file of files) {
        if (isFolder(file)) {
          if (depth < MAX_DEPTH) queue.push({ id: file.id, depth: depth + 1 });
        } else {
          addMedia(file, album, id);
        }
      }
      onProgress?.(media.length);
    }
  });

  media.sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
  return media;
}
