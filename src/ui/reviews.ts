import type { Review } from '../data/reviews';
import { lineIcon } from '../icons/lineIcons';
import { SPEED_PX_PER_SECOND } from './marquee';

/** Pinta el carrusel de reseñas. Sin reseñas, la sección sigue oculta. */
export function mountReviews(
  section: HTMLElement,
  reviews: readonly Review[],
  photoUrl: (file: string | undefined) => string,
): void {
  const track = section.querySelector<HTMLElement>('.reviews-track');
  if (!track || reviews.length === 0) return;

  const cards = reviews.map((review, i) => reviewCard(review, i, reviews.length, photoUrl));
  // Loop infinito: una copia de las reseñas a cada lado de las de verdad. Cuando el
  // carrusel se detiene sobre una copia, salta sin animación a la misma reseña original,
  // así se puede seguir deslizando (con el dedo o las flechas) para siempre.
  const copy = (): HTMLElement[] =>
    cards.map((card) => {
      const clone = card.cloneNode(true) as HTMLElement;
      clone.classList.add('is-clone');
      clone.setAttribute('aria-hidden', 'true');
      clone.removeAttribute('aria-label');
      clone.inert = true;
      return clone;
    });
  const before = copy();
  const after = copy();
  track.replaceChildren(...before, ...cards, ...after);
  section.hidden = false;

  // Ancho de una vuelta completa (de la primera original a su copia de después)
  const period = (): number => (after[0]?.offsetLeft ?? 0) - (cards[0]?.offsetLeft ?? 0);
  const recenter = (): void => {
    const p = period();
    if (p <= 0) return;
    if (track.scrollLeft < p * 0.5) track.scrollLeft += p;
    else if (track.scrollLeft >= p * 1.5) track.scrollLeft -= p;
  };
  // La primera foto aparece completa, con una reseña a cada lado en escritorio.
  track.scrollLeft = period() - (track.clientWidth - (cards[0]?.offsetWidth ?? 0)) / 2;

  let settle: number | undefined;
  track.addEventListener('scroll', () => {
    window.clearTimeout(settle);
    settle = window.setTimeout(recenter, 140);
  });

  // Desliza dx píxeles, volviendo a las originales al pasar a las copias. Lleva la
  // posición con decimales: el navegador puede redondear scrollLeft y a 70 px/s cada
  // cuadro avanza poco más de un píxel.
  let pos = track.scrollLeft;
  const drift = (dx: number): void => {
    if (Math.abs(track.scrollLeft - pos) > 2) pos = track.scrollLeft; // lo movió la persona
    pos += dx;
    const p = period();
    if (p > 0 && pos >= p * 1.5) pos -= p;
    track.scrollLeft = pos;
  };
  const next = (): void => {
    const step = period() / cards.length;
    if (step > 0) track.scrollBy({ left: step, behavior: 'smooth' });
  };
  startAutoplay(section, track, drift, next);
}

function reviewCard(
  review: Review,
  i: number,
  total: number,
  photoUrl: (file: string | undefined) => string,
): HTMLElement {
  const card = document.createElement('figure');
  card.className = 'review';
  // Las copias del bucle conservan el color de la tarjeta original.
  card.dataset.tone = String(i % 4);
  card.setAttribute('role', 'group');
  card.setAttribute('aria-roledescription', 'reseña');
  card.setAttribute('aria-label', `${i + 1} de ${total}`);

  const src = photoUrl(review.photo);
  if (src) {
    const img = document.createElement('img');
    img.className = 'review-photo';
    img.src = src;
    img.alt = review.name ? `Forro de ${review.name}` : 'Forro de un cliente';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.width = 400;
    img.height = 400;
    card.append(img);
  } else {
    const accent = document.createElement('span');
    accent.className = 'review-accent';
    accent.setAttribute('aria-hidden', 'true');
    accent.innerHTML = lineIcon('sparkle');
    card.append(accent);
  }

  const quote = document.createElement('blockquote');
  quote.className = 'review-text';
  quote.textContent = review.text;

  const caption = document.createElement('figcaption');
  caption.className = 'review-name';
  caption.textContent = review.name ?? '';
  if (review.source) {
    const source = document.createElement('span');
    source.className = 'review-source';
    source.textContent = review.source;
    source.insertAdjacentHTML('afterbegin', lineIcon('chat'));
    caption.append(source);
  }

  card.append(quote, caption);
  return card;
}

/** Tras deslizarlo con el dedo o el trackpad, espera esto antes de seguir solo. */
const RESUME_AFTER_MS = 3000;

/** En móvil se lee una reseña a la vez. En escritorio se mantiene el avance continuo. */
function startAutoplay(
  section: HTMLElement,
  track: HTMLElement,
  drift: (dx: number) => void,
  next: () => void,
): void {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const mobile = window.matchMedia?.('(max-width: 699px)');
  const readingTime = 6000;
  let timer: number | undefined;

  let raf: number | undefined;
  let last: number | undefined;
  let visible = typeof IntersectionObserver === 'undefined';
  let focused = false;
  let hovered = false;
  let touchedUntil = 0;

  const frame = (now: number): void => {
    // Sin avanzar en el primer cuadro ni tras una pausa larga (p. ej. la pestaña dormida)
    if (last !== undefined && Date.now() >= touchedUntil) {
      drift((SPEED_PX_PER_SECOND * Math.min(now - last, 100)) / 1000);
    }
    last = now;
    raf = window.requestAnimationFrame(frame);
  };
  const stop = (): void => {
    window.clearInterval(timer);
    timer = undefined;
    if (raf !== undefined) window.cancelAnimationFrame(raf);
    raf = undefined;
    last = undefined;
  };
  const sync = (): void => {
    stop();
    track.classList.toggle('is-auto', !mobile?.matches && !reduced?.matches);
    if (reduced?.matches || !visible || hovered || focused || document.hidden) return;
    if (mobile?.matches) timer = window.setInterval(next, readingTime);
    else raf = window.requestAnimationFrame(frame);
  };

  track.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'touch') return;
    hovered = true;
    sync();
  });
  track.addEventListener('pointerleave', () => {
    hovered = false;
    sync();
  });
  track.addEventListener('focus', () => {
    focused = track.matches(':focus-visible');
    sync();
  });
  track.addEventListener('blur', () => {
    focused = false;
    sync();
  });
  // Con el dedo o el trackpad: deja de avanzar un rato después de que la persona desliza
  const pause = (): void => {
    touchedUntil = Date.now() + RESUME_AFTER_MS;
    if (mobile?.matches) sync();
  };
  track.addEventListener('pointerdown', pause);
  track.addEventListener('wheel', pause, { passive: true });
  document.addEventListener('visibilitychange', sync);
  reduced?.addEventListener('change', sync);
  mobile?.addEventListener('change', sync);

  if (!visible) {
    new IntersectionObserver(
      ([entry]) => {
        visible = entry?.isIntersecting ?? false;
        sync();
      },
      { threshold: 0.25 },
    ).observe(section);
  }

  sync();
}
