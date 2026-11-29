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
    const cards = el.querySelectorAll('.review');
    expect(cards).toHaveLength(2);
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

  it('las flechas dan la vuelta: de la última a la primera y al revés', () => {
    const el = section();
    mountReviews(el, SAMPLE, photoUrl);
    const track = el.querySelector('.reviews-track') as HTMLElement;
    Object.defineProperty(track, 'scrollWidth', { value: 1000, configurable: true });
    Object.defineProperty(track, 'clientWidth', { value: 300, configurable: true });
    const scrollTo = vi.fn();
    const scrollBy = vi.fn();
    Object.assign(track, { scrollTo, scrollBy });

    track.scrollLeft = 700; // al final
    el.querySelector<HTMLElement>('[data-review-next]')?.click();
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 0, behavior: 'smooth' });

    track.scrollLeft = 0; // al principio
    el.querySelector<HTMLElement>('[data-review-prev]')?.click();
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 700, behavior: 'smooth' });

    track.scrollLeft = 300; // en medio: avanza una tarjeta
    el.querySelector<HTMLElement>('[data-review-next]')?.click();
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });

  it('avanza solo cada pocos segundos y se pausa con el ratón encima', () => {
    vi.useFakeTimers();
    try {
      const el = section();
      mountReviews(el, SAMPLE, photoUrl);
      const track = el.querySelector('.reviews-track') as HTMLElement;
      Object.defineProperty(track, 'scrollWidth', { value: 1000, configurable: true });
      Object.defineProperty(track, 'clientWidth', { value: 300, configurable: true });
      const scrollBy = vi.fn();
      Object.assign(track, { scrollBy, scrollTo: vi.fn() });
      track.scrollLeft = 300;

      vi.advanceTimersByTime(4500);
      expect(scrollBy).toHaveBeenCalledTimes(1);

      const enter = new Event('pointerenter');
      Object.assign(enter, { pointerType: 'mouse' });
      el.dispatchEvent(enter);
      vi.advanceTimersByTime(20000);
      expect(scrollBy).toHaveBeenCalledTimes(1);

      el.dispatchEvent(new Event('pointerleave'));
      vi.advanceTimersByTime(4500);
      expect(scrollBy).toHaveBeenCalledTimes(2);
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
