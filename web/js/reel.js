// A "reel": full-screen cards you flick through one at a time, used by the For you feed and by
// lessons. Each card's visual builds when the card lands. Double-tap a card to like it.
import { icon, esc } from './ui.js';
import { setShown, build } from './render/stage.js';

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Wires up a scrolling .reel element holding .reel-card children (more can be appended later).
 *   onActive(card, index)  a card has landed (at least 60% on screen)
 *   onSeen(card, index)    a card stayed on screen for a moment
 *   onLike(card)           double-tap on a card with data-key
 * Returns { observe(cards), go(index), index(), destroy() }.
 */
export function mountReel(reel, { onActive, onSeen, onLike } = {}) {
  const cards = () => [...reel.querySelectorAll(':scope > .reel-card')];
  const cancels = [];
  let current = -1, seenTimer = null;

  function activate(card) {
    const list = cards();
    const i = list.indexOf(card);
    if (i < 0 || i === current) return;
    current = i;
    list.forEach((c, j) => c.classList.toggle('active', j === i));
    card.classList.add('landed');
    for (const st of card.querySelectorAll('.staged')) {
      if (Number(st.dataset.shown ?? 0) > 0) continue;
      if (reduceMotion()) setShown(st, Number(st.dataset.total), { instant: true });
      else cancels.push(build(st, { stagger: Number(st.dataset.stagger ?? 260) }));
    }
    onActive?.(card, i);
    clearTimeout(seenTimer);
    seenTimer = setTimeout(() => { if (current === i) onSeen?.(card, i); }, 1200);
  }

  // Tall cards (longer than the screen) count as landed once they fill most of it.
  const io = new IntersectionObserver(entries => {
    for (const e of entries) {
      const shown = e.intersectionRect.height / Math.min(e.boundingClientRect.height, e.rootBounds?.height || innerHeight);
      if (e.isIntersecting && shown >= 0.6) activate(e.target);
    }
  }, { root: reel, threshold: [0, 0.25, 0.5, 0.6, 0.75, 0.9, 1] });

  const observe = list => list.forEach(c => { fit(c, reel); io.observe(c); c.querySelectorAll('.slides').forEach(syncSlides); });

  // Sideways slides inside a card: keep the dots and the "Swipe" hint in step.
  const onSlideScroll = e => { if (e.target.classList?.contains('slides')) syncSlides(e.target); };
  reel.addEventListener('scroll', onSlideScroll, true);
  observe(cards());

  function go(i, { instant = false } = {}) {
    const list = cards();
    const card = list[Math.max(0, Math.min(list.length - 1, i))];
    if (!card) return;
    reel.scrollTo({ top: card.offsetTop, behavior: instant || reduceMotion() ? 'instant' : 'smooth' });
  }

  // Keyboard: arrows, Page keys, J/K and space move one card.
  function onKey(e) {
    if (e.target.closest?.('input, select, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
    const down = ['ArrowDown', 'PageDown', 'j', ' '].includes(e.key);
    const up = ['ArrowUp', 'PageUp', 'k'].includes(e.key) || (e.key === ' ' && e.shiftKey);
    const side = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (side) {
      const slides = cards()[current]?.querySelector('.slides');
      if (slides) { e.preventDefault(); goSlide(slides, slideIndex(slides) + side); }
      return;
    }
    if (!down && !up) return;
    const card = cards()[current];
    // Inside a card taller than the screen, let the key scroll that card first.
    if (card && card.offsetHeight > reel.clientHeight + 4) {
      const top = reel.scrollTop, start = card.offsetTop, end = start + card.offsetHeight - reel.clientHeight;
      if ((down && top < end - 4) || (up && top > start + 4)) return;
    }
    e.preventDefault();
    go(current + (up ? -1 : 1));
  }
  addEventListener('keydown', onKey);

  // Double-tap to like, with a heart where you tapped.
  let lastTap = { t: 0, x: 0, y: 0 };
  function onTap(e) {
    if (e.target.closest('a, button, input, select, label, summary')) return;
    const card = e.target.closest('.reel-card[data-key]');
    if (!card) return;
    const now = performance.now();
    if (now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) {
      lastTap.t = 0;
      onLike?.(card);
      burst(card, e.clientX, e.clientY);
    } else lastTap = { t: now, x: e.clientX, y: e.clientY };
  }
  reel.addEventListener('pointerup', onTap);

  return {
    observe,
    go,
    index: () => current,
    destroy() {
      io.disconnect();
      clearTimeout(seenTimer);
      cancels.forEach(c => c());
      removeEventListener('keydown', onKey);
      reel.removeEventListener('pointerup', onTap);
      reel.removeEventListener('scroll', onSlideScroll, true);
    },
  };
}

const slideIndex = slides => {
  const x = slides.scrollLeft;
  let best = 0;
  [...slides.children].forEach((c, i) => { if (Math.abs(c.offsetLeft - slides.firstElementChild.offsetLeft - x) < Math.abs(slides.children[best].offsetLeft - slides.firstElementChild.offsetLeft - x)) best = i; });
  return best;
};

function goSlide(slides, i) {
  const target = slides.children[Math.max(0, Math.min(slides.children.length - 1, i))];
  slides.scrollTo({ left: target.offsetLeft - slides.firstElementChild.offsetLeft, behavior: reduceMotion() ? 'instant' : 'smooth' });
}

function syncSlides(slides) {
  const i = slideIndex(slides);
  slides.children[i]?.classList.add('shown');
  const dots = slides.nextElementSibling;
  dots?.querySelectorAll('i').forEach((d, j) => d.classList.toggle('on', j === i));
  if (i > 0) dots?.classList.add('swiped');
}

/**
 * Cards a little taller than the screen get tighter spacing, then smaller visuals, so most fit on
 * one screen. Longer ones stay as they are and scroll within the card. Never at accessibility sizes.
 */
export function fit(card, reel) {
  if (document.documentElement.classList.contains('large-text')) return;
  const over = () => card.scrollHeight > reel.clientHeight + 1;
  card.classList.remove('snug', 'snugger');
  if (!over()) return;
  card.classList.add('snug');
  if (over()) card.classList.add('snugger');
  if (card.scrollHeight > reel.clientHeight * 1.12) card.classList.remove('snugger'); // too long anyway: keep visuals full size
}

function burst(card, x, y) {
  if (reduceMotion()) return;
  const r = card.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'like-burst';
  el.style.left = `${x - r.left}px`;
  el.style.top = `${y - r.top}px`;
  el.innerHTML = icon('heartFill');
  card.append(el);
  setTimeout(() => el.remove(), 900);
}

/** The like / save / share row under a card. */
export function actionRow(key, store, { extra = '' } = {}) {
  const liked = store.isLiked(key), saved = store.isSaved(key);
  return `<div class="card-actions">
    <button type="button" class="act like${liked ? ' on' : ''}" data-act="like" aria-pressed="${liked}" aria-label="Like">${icon(liked ? 'heartFill' : 'heart')}</button>
    <button type="button" class="act" data-act="share" aria-label="Share">${icon('share')}</button>
    <button type="button" class="act save${saved ? ' on' : ''}" data-act="save" aria-pressed="${saved}" aria-label="Save">${icon(saved ? 'bookmarkFill' : 'bookmark')}</button>
    <span class="act-spacer"></span>${extra}</div>`;
}

/** Updates a card's like/save buttons after a change. */
export function syncActions(card, store) {
  const key = card.dataset.key;
  const like = card.querySelector('[data-act="like"]'), save = card.querySelector('[data-act="save"]');
  if (like) {
    const on = store.isLiked(key);
    like.classList.toggle('on', on); like.setAttribute('aria-pressed', on); like.innerHTML = icon(on ? 'heartFill' : 'heart');
    if (on && !reduceMotion()) { like.classList.remove('pop'); void like.offsetWidth; like.classList.add('pop'); }
  }
  if (save) {
    const on = store.isSaved(key);
    save.classList.toggle('on', on); save.setAttribute('aria-pressed', on); save.innerHTML = icon(on ? 'bookmarkFill' : 'bookmark');
  }
}

/** Shares a link with the system share sheet, or copies it. Nothing is sent anywhere by the app. */
export async function shareLink(url, title) {
  try {
    if (navigator.share) { await navigator.share({ title, url }); return; }
    await navigator.clipboard.writeText(url);
    toast('Link copied');
  } catch { /* cancelled */ }
}

export function toast(text) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = text;
  document.body.append(el);
  setTimeout(() => el.remove(), 1800);
}

export const swipeHint = (text = 'Swipe up') =>
  `<div class="swipe-hint" aria-hidden="true">${icon('chevronUp')}<span>${esc(text)}</span></div>`;
