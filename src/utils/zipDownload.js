import { downloadZip } from 'client-zip';
import { getMediaUrl } from './imageHelpers.js';

const PREFETCH = 3; // files downloading ahead of the zip writer
const safeName = (name) => String(name || 'file').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'file';

/** Make every path unique: "IMG_1.jpg", "IMG_1 (2).jpg", … */
function uniquePaths(items, withFolders) {
  const used = new Map();
  return items.map((item) => {
    const folder = withFolders ? `${safeName(item.albumName || 'Photos')}/` : '';
    const base = safeName(item.name);
    let path = folder + base;
    let n = 1;
    while (used.has(path.toLowerCase())) {
      n += 1;
      const dot = base.lastIndexOf('.');
      path = folder + (dot > 0 ? `${base.slice(0, dot)} (${n})${base.slice(dot)}` : `${base} (${n})`);
    }
    used.set(path.toLowerCase(), true);
    return { item, path };
  });
}

/**
 * Download photos and videos straight from Google Drive and pack them into one zip in the browser.
 * Files that can't be downloaded are skipped and counted.
 *
 * @param {object} options
 * @param {Array} options.items photos/videos to include
 * @param {string} options.fileName e.g. "Diwali 2025.zip"
 * @param {string} options.apiKey Drive API key
 * @param {FileSystemFileHandle|null} options.handle from pickZipDestination, or null to download in memory
 * @param {AbortSignal} options.signal
 * @param {(progress: { done: number, total: number, failed: number }) => void} options.onProgress
 * @returns {Promise<{ saved: number, failed: number }>}
 */
export async function downloadAsZip({ items, fileName, apiKey, handle, signal, onProgress }) {
  const withFolders = new Set(items.map((item) => item.albumId || '')).size > 1;
  const entries = uniquePaths(items, withFolders);
  let done = 0;
  let failed = 0;
  const report = () => onProgress?.({ done, total: entries.length, failed });

  const fetchEntry = ({ item, path }) =>
    fetch(getMediaUrl(item, apiKey), { signal })
      .then((response) => (response.ok ? { path, item, response } : null))
      .catch((error) => {
        if (error.name === 'AbortError') throw error;
        return null;
      });

  async function* files() {
    const queue = [];
    let next = 0;
    const fill = () => {
      while (queue.length < PREFETCH && next < entries.length) queue.push(fetchEntry(entries[next++]));
    };
    fill();
    while (queue.length) {
      const result = await queue.shift();
      fill();
      if (!result) {
        failed += 1;
        done += 1;
        report();
        continue;
      }
      const { path, item, response } = result;
      const date = item.takenAt || item.createdAt;
      yield { name: path, lastModified: date || new Date(), input: response };
      done += 1;
      report();
    }
  }

  report();
  const zip = downloadZip(files());
  if (handle) {
    const writable = await handle.createWritable();
    try {
      await zip.body.pipeTo(writable, { signal });
    } catch (error) {
      await writable.abort?.().catch(() => {});
      throw error;
    }
  } else {
    const blob = await zip.blob();
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  return { saved: done - failed, failed };
}
