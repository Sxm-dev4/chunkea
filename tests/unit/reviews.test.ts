import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Review } from '../../src/data/reviews';
import { mountReviews } from '../../src/ui/reviews';

// Datos de prueba: no son reseñas reales y nunca se muestran en el sitio
const SAMPLE: readonly Review[] = [
  { name: 'Persona A', text: 'Texto de prueba uno', photo: 'a.webp', source: 'Instagram' },
  { name: 'Persona B', text: 'Texto de prueba dos' },
];

const photoUrl = (file: string | undefined): string => (file ? `/fotos/${file}` : '');

function section(): HTMLElement {
  document.body.innerHTML = `
    <section id="resenas" hidden>
      <div class="reviews-track"></div>
      <button data-review-prev></button><button data-review-next></button>
    </section>`;
  return document.getElementById('resenas') as HTMLElement;
}

describe('carrusel de reseñas', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('sin reseñas la sección sigue oculta', () => {
    const el = section();
    mountReviews(el, [], photoUrl);
    expect(el.hidden).toBe(true);
    expect(el.querySelectorAll('.review')).toHaveLength(0);
  });

  it('con reseñas muestra una tarjeta por cada una', () => {
    const el = section();
    mountReviews(el, SAMPLE, photoUrl);
    expect(el.hidden).toBe(false);
    const cards = el.querySelectorAll('.review:not(.is-clone)');
    expect(cards).toHaveLength(2);
    // una copia a cada lado para el loop, ocultas para lectores de pantalla y teclado
    const clones = el.querySelectorAll<HTMLElement>('.review.is-clone');
    expect(clones).toHaveLength(4);
    expect([...clones].every((c) => c.getAttribute('aria-hidden') === 'true' && c.inert)).toBe(true);
    expect(cards[0]?.getAttribute('aria-label')).toBe('1 de 2');
    expect(cards[0]?.querySelector('img')?.getAttribute('src')).toBe('/fotos/a.webp');
    expect(cards[0]?.querySelector('.review-source')?.textContent).toBe('Instagram');
    // la segunda no trae foto ni origen
    expect(cards[1]?.querySelector('img')).toBeNull();
    expect(cards[1]?.querySelector('.review-source')).toBeNull();
    expect(cards[1]?.querySelector('blockquote')?.textContent).toBe('Texto de prueba dos');
  });

  it('sin nombre muestra sólo el origen', () => {
    const el = section();
    mountReviews(el, [{ text: 'Texto de prueba', photo: 'a.webp', source: 'WhatsApp' }], photoUrl);
    expect(el.querySelector('.review-name')?.textContent).toBe('WhatsApp');
    expect(el.querySelector('img')?.getAttribute('alt')).toBe('Forro de un cliente');
  });

  it('es un loop: al detenerse sobre una copia salta a la reseña original', () => {
    vi.useFakeTimers();
    try {
      const el = section();
      // Cada tarjeta mide 300px: copias en 0–600, originales en 600–1200, copias en 1200–1800
      const offsets = new WeakMap<Element, number>();
      const proto = HTMLElement.prototype;
      const original = Object.getOwnPropertyDescriptor(proto, 'offsetLeft');
      Object.defineProperty(proto, 'offsetLeft', {
        configurable: true,
        get(this: HTMLElement) {
          return offsets.get(this) ?? 0;
        },
      });
      try {
        const track = el.querySelector('.reviews-track') as HTMLElement;
        const observer = new MutationObserver(() => {
          [...track.children].forEach((c, i) => offsets.set(c, i * 300));
        });
        observer.observe(track, { childList: true });
        mountReviews(el, SAMPLE, photoUrl);
        observer.disconnect();
        [...track.children].forEach((c, i) => offsets.set(c, i * 300));
        track.scrollLeft = 600; // jsdom no aplica el salto inicial; lo fijamos

        // Pasó la última original y quedó sobre la copia de la primera
        track.scrollLeft = 1200;
        track.dispatchEvent(new Event('scroll'));
        vi.advanceTimersByTime(200);
        expect(track.scrollLeft).toBe(600);

        // Retrocedió antes de la primera y quedó sobre la copia de la última
        track.scrollLeft = 290;
        track.dispatchEvent(new Event('scroll'));
        vi.advanceTimersByTime(200);
        expect(track.scrollLeft).toBe(890);
      } finally {
        if (original) Object.defineProperty(proto, 'offsetLeft', original);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('las flechas avanzan y retroceden una tarjeta', () => {
    const el = section();
    mountReviews(el, SAMPLE, photoUrl);
    const track = el.querySelector('.reviews-track') as HTMLElement;
    Object.defineProperty(track, 'clientWidth', { value: 300, configurable: true });
    const scrollBy = vi.fn();
    Object.assign(track, { scrollBy });
    el.querySelector<HTMLElement>('[data-review-next]')?.click();
    el.querySelector<HTMLElement>('[data-review-prev]')?.click();
    expect(scrollBy).toHaveBeenCalledTimes(2);
    const [[next], [prev]] = scrollBy.mock.calls as [[ScrollToOptions], [ScrollToOptions]];
    expect(Math.sign(next.left ?? 0)).toBe(1);
    expect(Math.sign(prev.left ?? 0)).toBe(-1);
  });

  it('avanza solo cada pocos segundos, también con el ratón encima', () => {
    vi.useFakeTimers();
    try {
      const el = section();
      mountReviews(el, SAMPLE, photoUrl);
      const track = el.querySelector('.reviews-track') as HTMLElement;
      Object.defineProperty(track, 'clientWidth', { value: 300, configurable: true });
      const scrollBy = vi.fn();
      Object.assign(track, { scrollBy });

      vi.advanceTimersByTime(3500);
      expect(scrollBy).toHaveBeenCalledTimes(1);

      const enter = new Event('pointerenter');
      Object.assign(enter, { pointerType: 'mouse' });
      el.dispatchEvent(enter);
      vi.advanceTimersByTime(3500);
      expect(scrollBy).toHaveBeenCalledTimes(2);

      // Al deslizarlo con el dedo espera un rato antes de seguir solo
      track.dispatchEvent(new Event('pointerdown'));
      vi.advanceTimersByTime(3500);
      expect(scrollBy).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(3500);
      expect(scrollBy).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('el texto se pone como texto, no como HTML', () => {
    const el = section();
    mountReviews(el, [{ name: '<b>x</b>', text: '<img src=x onerror=alert(1)>' }], photoUrl);
    expect(el.querySelector('blockquote img')).toBeNull();
    expect(el.querySelector('figcaption b')).toBeNull();
  });
});
