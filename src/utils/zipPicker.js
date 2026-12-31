/** Kept apart from zipDownload.js so the zip code itself only loads when someone downloads. */
/** Browsers without a "save to disk" stream keep the whole zip in memory, so warn above this. */
export const IN_MEMORY_WARNING_BYTES = 1.5 * 1024 ** 3;

export const canStreamToDisk = () => typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function';

/**
 * Ask where to save (Chrome/Edge) before any slow work, so the browser still treats it as a click.
 * Returns a file handle, null when the browser can't stream to disk, or throws AbortError if cancelled.
 */
export async function pickZipDestination(fileName) {
  if (!canStreamToDisk()) return null;
  return window.showSaveFilePicker({ suggestedName: fileName, types: [{ description: 'Zip archive', accept: { 'application/zip': ['.zip'] } }] });
}

