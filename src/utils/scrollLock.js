/**
 * Stops the page scrolling behind a full-screen overlay. The scrollbar's width is added as padding,
 * so the page doesn't shift sideways (which keeps the photo-closing animation on target).
 * Counted, so two overlays can overlap (e.g. viewer → slideshow).
 */
let locks = 0;
let saved = null;

export function lockScroll() {
  if (locks === 0) {
    const { body, documentElement } = document;
    const scrollbar = window.innerWidth - documentElement.clientWidth;
    saved = { overflow: body.style.overflow, paddingRight: body.style.paddingRight };
    body.style.overflow = 'hidden';
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
  }
  locks += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    locks -= 1;
    if (locks === 0 && saved) {
      document.body.style.overflow = saved.overflow;
      document.body.style.paddingRight = saved.paddingRight;
      saved = null;
    }
  };
}
