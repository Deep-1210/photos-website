import { normalizeNames, parsePeople, personKey, replacePeopleLine } from '../utils/peopleHelpers.js';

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

const sameNames = (a, b) => a.length === b.length && a.every((name, i) => name === b[i]);

/**
 * Change who is tagged in one file. Reads the file's current description from Drive first,
 * so edits made elsewhere are never lost, applies `transform(currentNames) → newNames`,
 * and rewrites only the "People:" line.
 * @returns {Promise<{ people: string[], changed: boolean }>}
 */
export async function updateFilePeople(fileId, transform, token) {
  const url = `${FILES_ENDPOINT}/${encodeURIComponent(fileId)}`;
  const current = await driveRequest(`${url}?fields=description,capabilities(canEdit)&supportsAllDrives=true`, token);
  if (current?.capabilities?.canEdit === false) throw new TagEditError('You don’t have edit access to this photo in Google Drive.', 'forbidden');

  const currentPeople = parsePeople(current?.description);
  const nextPeople = normalizeNames(transform(currentPeople));
  if (sameNames(currentPeople, nextPeople)) return { people: currentPeople, changed: false };

  const description = replacePeopleLine(current?.description || '', nextPeople);
  await driveRequest(`${url}?fields=id&supportsAllDrives=true`, token, { method: 'PATCH', body: { description } });
  return { people: nextPeople, changed: true };
}

/** Ready-made transforms. */
export const addNames = (names) => (current) => [...current, ...names];
export const removeKey = (key) => (current) => current.filter((name) => personKey(name) !== key);
export const renameKey = (key, newName) => (current) => current.map((name) => (personKey(name) === key ? newName : name));
