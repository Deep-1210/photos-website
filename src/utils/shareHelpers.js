export function getUrlParam(name) {
  return new URLSearchParams(window.location.search).get(name);
}

/** Set (or remove) a query parameter in the address bar without adding history entries. */
export function setUrlParam(name, value) {
  const url = new URL(window.location.href);
  if (value) url.searchParams.set(name, value);
  else url.searchParams.delete(name);
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
}

/** The site's own address with only the given parameters, e.g. { photo: id } or { album: id }. */
export function buildShareUrl(params = {}) {
  const url = new URL(window.location.href);
  url.hash = '';
  url.search = '';
  Object.entries(params).forEach(([key, value]) => value && url.searchParams.set(key, value));
  return url.toString();
}

export const getPhotoShareUrl = (photo) => buildShareUrl({ photo: photo.id });
export const getAlbumShareUrl = (album) => buildShareUrl({ album: album.id });

export async function copyText(text) {
  if (navigator.clipboard?.writeText && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand('copy');
  textarea.remove();
  if (!ok) throw new Error('Copy failed');
}

/**
 * Share a link: the native share sheet on touch devices, otherwise copy to clipboard.
 * @returns {Promise<'shared' | 'copied' | 'cancelled' | 'failed'>}
 */
export async function shareLink({ url, title }) {
  const isTouch = window.matchMedia?.('(pointer: coarse)').matches;
  if (isTouch && navigator.share) {
    try {
      await navigator.share({ title, url });
      return 'shared';
    } catch (error) {
      if (error?.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await copyText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}

export const sharePhotoLink = (photo) => shareLink({ url: getPhotoShareUrl(photo), title: photo.title });
