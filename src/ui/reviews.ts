import type { Review } from '../data/reviews';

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
  // Empieza en la primera reseña original
  track.scrollLeft += period();

  let settle: number | undefined;
  track.addEventListener('scroll', () => {
    window.clearTimeout(settle);
    settle = window.setTimeout(recenter, 140);
  });

  // Flechas: avanzan una tarjeta (el desplazamiento con el dedo lo da el scroll-snap)
  const step = (direction: 1 | -1): void => {
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    track.scrollBy({
      left: direction * ((cards[0]?.offsetWidth || track.clientWidth) + gap),
      behavior: 'smooth',
    });
  };

  const autoplay = startAutoplay(section, track, () => step(1));
  section.querySelector('[data-review-prev]')?.addEventListener('click', () => {
    step(-1);
    autoplay.restart();
  });
  section.querySelector('[data-review-next]')?.addEventListener('click', () => {
    step(1);
    autoplay.restart();
  });
}

function reviewCard(
  review: Review,
  i: number,
  total: number,
  photoUrl: (file: string | undefined) => string,
): HTMLElement {
  const card = document.createElement('figure');
  card.className = 'review';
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
    caption.append(source);
  }

  card.append(quote, caption);
  return card;
}

const AUTOPLAY_MS = 4500;
/**
 * Pasa solo a la siguiente reseña cada pocos segundos. Se detiene mientras la persona
 * lo toca, pasa el ratón o el foco por encima, cuando la sección no está a la vista o
 * la pestaña está oculta, y no arranca si pidió reducir el movimiento.
 */
function startAutoplay(section: HTMLElement, track: HTMLElement, next: () => void): { restart: () => void } {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  // Sin autoplay no hay nada que reiniciar
  if (reduced) return { restart: () => undefined };

  let timer: number | undefined;
  let visible = typeof IntersectionObserver === 'undefined';
  let hovered = false;
  let focused = false;
  let touchedUntil = 0;

  const stop = (): void => {
    window.clearInterval(timer);
    timer = undefined;
  };
  const tick = (): void => {
    if (Date.now() < touchedUntil) return;
    next();
  };
  const sync = (): void => {
    const run = visible && !hovered && !focused && !document.hidden;
    if (run && timer === undefined) timer = window.setInterval(tick, AUTOPLAY_MS);
    if (!run) stop();
  };
  const restart = (): void => {
    stop();
    sync();
  };

  section.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse') {
      hovered = true;
      sync();
    }
  });
  section.addEventListener('pointerleave', () => {
    hovered = false;
    sync();
  });
  // Sólo el foco con teclado lo pausa (un toque en las flechas no debe dejarlo quieto)
  section.addEventListener('focusin', (e) => {
    if (!(e.target instanceof Element) || !e.target.matches(':focus-visible')) return;
    focused = true;
    sync();
  });
  section.addEventListener('focusout', (e) => {
    if (!section.contains(e.relatedTarget as Node | null)) {
      focused = false;
      sync();
    }
  });
  // Con el dedo: deja de avanzar un rato después de que la persona desliza
  track.addEventListener('pointerdown', () => {
    touchedUntil = Date.now() + AUTOPLAY_MS * 2;
    restart();
  });
  document.addEventListener('visibilitychange', sync);

  if (!visible) {
    new IntersectionObserver(
      ([entry]) => {
        visible = entry?.isIntersecting ?? false;
        sync();
      },
      { threshold: 0.4 },
    ).observe(section);
  }

  sync();
  return { restart };
}
