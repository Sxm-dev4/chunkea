import type { Review } from '../data/reviews';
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
  // Empieza en la primera reseña original
  track.scrollLeft += period();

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
  startAutoplay(section, track, drift);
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

/** Tras deslizarlo con el dedo o el trackpad, espera esto antes de seguir solo. */
const RESUME_AFTER_MS = 3000;

/**
 * Desliza las reseñas sin parar a la misma velocidad que la cinta de arriba, también
 * con el ratón encima. Se detiene un rato cuando la persona lo desliza con el dedo,
 * mientras navega con el teclado por las reseñas, cuando la sección no está a la vista
 * o la pestaña está oculta, y no arranca si pidió reducir el movimiento.
 */
function startAutoplay(section: HTMLElement, track: HTMLElement, drift: (dx: number) => void): void {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  if (reduced) return;

  // Mientras avanza solo, el scroll-snap lo frenaría en cada tarjeta
  track.classList.add('is-auto');

  let raf: number | undefined;
  let last: number | undefined;
  let visible = typeof IntersectionObserver === 'undefined';
  let focused = false;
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
    if (raf !== undefined) window.cancelAnimationFrame(raf);
    raf = undefined;
    last = undefined;
  };
  const sync = (): void => {
    const run = visible && !focused && !document.hidden;
    if (run && raf === undefined) raf = window.requestAnimationFrame(frame);
    if (!run) stop();
  };

  // Sólo el foco con teclado lo pausa (un clic con el ratón no debe dejarlo quieto)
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
  // Con el dedo o el trackpad: deja de avanzar un rato después de que la persona desliza
  const pause = (): void => {
    touchedUntil = Date.now() + RESUME_AFTER_MS;
  };
  track.addEventListener('pointerdown', pause);
  track.addEventListener('wheel', pause, { passive: true });
  document.addEventListener('visibilitychange', sync);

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
