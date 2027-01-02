import { personKey } from '../utils/peopleHelpers.js';
import { composeDescription, normalizeMeta, normalizeRotation, parseDescription, sameMeta } from '../utils/descriptionHelpers.js';

const FILES_ENDPOINT = 'https://www.googleapis.com/drive/v3/files';

export class TagEditError extends Error {
  constructor(message, code = 'unknown') {
    super(message);
    this.name = 'TagEditError';
    this.code = code;
  }
}

async function driveRequest(url, token, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new TagEditError('Could not reach Google Drive. Check your internet connection.', 'network');
  }
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (response.ok) return payload;

  const message = payload?.error?.message || '';
  if (response.status === 401) throw new TagEditError('Your sign-in has expired. Please sign in again.', 'expired');
  if (response.status === 403) {
    if (/insufficient|scope/i.test(message)) throw new TagEditError('Google didn’t grant permission to edit. Sign out, sign in again and allow access.', 'scope');
    if (/rate|quota/i.test(message)) throw new TagEditError('Google Drive is busy. Wait a moment and try again.', 'rateLimited');
    throw new TagEditError('You don’t have edit access to this photo in Google Drive.', 'forbidden');
  }
  if (response.status === 404) throw new TagEditError('This photo no longer exists in Google Drive.', 'notFound');
  throw new TagEditError(message || `Google Drive request failed (HTTP ${response.status}).`);
}

/** The signed-in Google account, for the "Editing as …" bar. */
export async function fetchDriveUser(token) {
  const data = await driveRequest('https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress,photoLink)', token);
  return data?.user || null;
}

/**
 * Change a file's caption, people, hidden flag, rotation, featured or album-cover flag. Reads the file's current description from Drive first,
 * so edits made elsewhere are never lost, applies `transform(meta, fileId) → meta` and writes the result back.
 * @returns {Promise<{ meta: object, changed: boolean }>} meta as parseDescription returns it
 */
export async function updateFileMeta(fileId, transform, token) {
  const url = `${FILES_ENDPOINT}/${encodeURIComponent(fileId)}`;
  const current = await driveRequest(`${url}?fields=description,capabilities(canEdit)&supportsAllDrives=true`, token);
  if (current?.capabilities?.canEdit === false) throw new TagEditError('You don’t have edit access to this photo in Google Drive.', 'forbidden');

  const before = parseDescription(current?.description);
  const proposed = transform(before, fileId);
  const after = normalizeMeta(proposed);
  if (sameMeta(before, after)) return { meta: before, changed: false };

  await driveRequest(`${url}?fields=id&supportsAllDrives=true`, token, { method: 'PATCH', body: { description: composeDescription(after) } });
  return { meta: after, changed: true };
}

/** Ready-made transforms. */
export const addNames = (names) => (meta) => ({ ...meta, people: [...meta.people, ...names] });
export const removeKey = (key) => (meta) => ({ ...meta, people: meta.people.filter((name) => personKey(name) !== key) });
export const renameKey = (key, newName) => (meta) => ({ ...meta, people: meta.people.map((name) => (personKey(name) === key ? newName : name)) });
export const setCaption = (caption) => (meta) => ({ ...meta, caption });
export const setHidden = (hidden) => (meta) => ({ ...meta, hidden });
export const rotateBy = (degrees) => (meta) => ({ ...meta, rotate: normalizeRotation((meta.rotate || 0) + degrees) });
export const setFeatured = (featured) => (meta) => ({ ...meta, featured });
export const setCover = (cover) => (meta) => ({ ...meta, cover });
/** One date for every photo ('' clears it, so the camera's date shows again). */
export const setDate = (date) => (meta) => ({ ...meta, date });
/** A different date per photo: Map of file id → date setting (used to shift dates). */
export const setDates = (dates) => (meta, fileId) => ({ ...meta, date: dates.has(fileId) ? dates.get(fileId) : meta.date });

/**
 * Change a file's (or folder's) whole description as text: reads the latest from Drive, applies
 * `transform(text) → text` and writes it back when it changed. Used for the people dates kept on the main folder.
 * @returns {Promise<{ text: string, changed: boolean }>}
 */
export async function updateDescriptionText(fileId, transform, token) {
  const url = `${FILES_ENDPOINT}/${encodeURIComponent(fileId)}`;
  const current = await driveRequest(`${url}?fields=description,capabilities(canEdit)&supportsAllDrives=true`, token);
  if (current?.capabilities?.canEdit === false) throw new TagEditError('You don’t have edit access to the main folder in Google Drive.', 'forbidden');
  const before = current?.description || '';
  const after = transform(before);
  if (after === before) return { text: before, changed: false };
  await driveRequest(`${url}?fields=id&supportsAllDrives=true`, token, { method: 'PATCH', body: { description: after } });
  return { text: after, changed: true };
}
