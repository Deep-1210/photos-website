const PHOTO_PARAM = 'photo';

/** The photo ID in the current URL (?photo=<id>), if any. */
export function getSharedPhotoId() {
  return new URLSearchParams(window.location.search).get(PHOTO_PARAM);
}

/** Put the open photo's ID in the address bar (or remove it) without adding history entries. */
export function setSharedPhotoId(id) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set(PHOTO_PARAM, id);
  else url.searchParams.delete(PHOTO_PARAM);
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
}

export function getPhotoShareUrl(photo) {
  const url = new URL(window.location.href);
  url.hash = '';
  url.search = '';
  url.searchParams.set(PHOTO_PARAM, photo.id);
  return url.toString();
}

async function copyText(text) {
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
 * Share a link to a photo: the native share sheet on touch devices, otherwise copy to clipboard.
 * @returns {Promise<'shared' | 'copied' | 'cancelled' | 'failed'>}
 */
export async function sharePhotoLink(photo) {
  const url = getPhotoShareUrl(photo);
  const isTouch = window.matchMedia?.('(pointer: coarse)').matches;

  if (isTouch && navigator.share) {
    try {
      await navigator.share({ title: photo.title, url });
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
