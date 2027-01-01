import { confirmDesign, changeSize } from './builder/confirm';
import { mountSharing, designUrl } from './builder/share';
import { formatCOP } from './builder/money';
import { mountCharmTools } from './builder/charmTools';
import { mountControls } from './builder/controls';
import { buildOrderMessage, validateOrder, whatsappUrl } from './builder/order';
import { createBuilderStore, type BuilderEvent, type BuilderStore } from './builder/store';
import { mountView2D } from './builder/view2d';
import { mountView3D } from './builder/view3d';
import type { SceneController } from './builder/view3d/scene';
import { MAX_BIG_CHUNKS, PRODUCTS, isSizeId } from './config/site';
import { COPY } from './copy';
import { COMBOS, comboPhoto } from './data/combos';
import { REVIEWS, reviewPhoto } from './data/reviews';
import { OTHER_PHONE } from './data/phones';
import { mountAnimatedIcons } from './icons/animatedIcons';
import { hydrateInlineIcons } from './icons/lineIcons';
import { prefersReducedMotion, replayClass, requireEl } from './lib/env';
import { burstConfetti } from './ui/confetti';
import { mountMarquee } from './ui/marquee';
import { mountReveal } from './ui/reveal';
import { mountReviews } from './ui/reviews';
import { createToaster } from './ui/toast';

const WHATSAPP_DELAY_MS = 450;

declare global {
  interface Window {
    /** Sólo con ?e2e en la URL: acceso a la vista 3D para las pruebas automáticas. */
    __chunkea3d?: SceneController;
  }
}

const scrollBehavior = (): ScrollBehavior => (prefersReducedMotion() ? 'auto' : 'smooth');

function mountDecorations(): void {
  // Combos de "Inspírate": cada tarjeta muestra la foto real del forro
  const grid = document.getElementById('inspoGrid');
  if (!grid) return;
  COMBOS.forEach((combo, i) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'inspo-card reveal';
    card.dataset.combo = String(i);
    const photo = document.createElement('img');
    photo.className = 'inspo-photo';
    photo.src = comboPhoto(combo);
    photo.alt = '';
    photo.width = 400;
    photo.height = 600;
    photo.loading = 'lazy';
    photo.decoding = 'async';
    card.append(photo);
    const title = document.createElement('strong');
    title.textContent = combo.name;
    const desc = document.createElement('span');
    desc.textContent = `${combo.description} · ${PRODUCTS[combo.size].name.toLowerCase()}`;
    const price = document.createElement('b');
    price.textContent = combo.items.length + ' chunks · ' + formatCOP(PRODUCTS[combo.size].price);
    card.setAttribute('aria-label', 'Cargar ' + combo.name + ', ' + price.textContent);
    card.append(title, desc, price);
    grid.append(card);
  });
}

function mountOrdering(store: BuilderStore, toast: (html: string) => void, confetti: HTMLElement): void {
  const model = requireEl<HTMLInputElement>('#model');
  const phone = requireEl<HTMLSelectElement>('#phone');
  const counter = requireEl('#counter');

  const order = (): void => {
    const state = store.getState();
    const problem = validateOrder(state);
    if (problem === 'missing-model') {
      // Sin elegir: se señala la lista. Otra marca: falta escribir el modelo
      const missing = state.phoneId === OTHER_PHONE ? model : phone;
      const field = missing.closest('.field');
      if (field) replayClass(field, 'invalid');
      missing.focus({ preventScroll: true });
      missing.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
      toast(COPY.toast.missingModel);
      return;
    }
    if (problem === 'no-charms') {
      replayClass(counter, 'shake');
      toast(COPY.toast.noCharms);
      return;
    }
    const url = whatsappUrl(buildOrderMessage(state, designUrl(state)));
    burstConfetti(confetti, 36);
    toast(COPY.toast.opening);
    window.setTimeout(() => window.open(url, '_blank', 'noopener'), WHATSAPP_DELAY_MS);
  };

  document.querySelectorAll<HTMLButtonElement>('[data-order]').forEach((b) =>
    b.addEventListener('click', () => {
      const state = store.getState();
      if (b.id !== 'barOrder' || !validateOrder(state)) {
        order();
        return;
      }
      const field = state.model ? requireEl('#search') : state.phoneId === OTHER_PHONE ? model : phone;
      field.focus({ preventScroll: true });
      const top =
        requireEl('.stage-wrap').getBoundingClientRect().height + requireEl('header').offsetHeight + 12;
      window.scrollBy({ top: field.getBoundingClientRect().top - top, behavior: scrollBehavior() });
    }),
  );
}

/** En móvil el resumen sustituye a la barra fija en cuanto entra en pantalla. */
function mountOrderBar(): void {
  const bar = document.getElementById('orderBar');
  const summary = document.getElementById('summary');
  if (!bar || !summary || !('IntersectionObserver' in window)) return;
  const button = bar.querySelector<HTMLButtonElement>('button');
  const inView = new Set<Element>();
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) inView.add(target);
      else inView.delete(target);
    }
    const visible = inView.size > 0 && !inView.has(summary);
    bar.classList.toggle('show', visible);
    bar.toggleAttribute('inert', !visible);
    if (button) button.tabIndex = visible ? 0 : -1;
  });
  document.querySelectorAll('#arma .step').forEach((step) => observer.observe(step));
  observer.observe(summary);
}

export function initApp(): void {
  hydrateInlineIcons();
  mountDecorations();

  const store = createBuilderStore();
  const toast = createToaster(requireEl('#toast'));
  const confetti = requireEl('#confetti');
  const stage = requireEl('.stage');
  const hint = requireEl('#stageHint');
  const counter = requireEl('#counter');
  requireEl('#stageEmpty').innerHTML = COPY.emptyCase;
  hint.innerHTML = COPY.hint2D;

  const view2d = mountView2D(store, {
    device: requireEl('#device'),
    art: requireEl('#deviceArt'),
    layer: requireEl('#charmLayer'),
    empty: requireEl('#stageEmpty'),
  });
  let scene: SceneController | null = null;
  const bump = (): void => {
    view2d.bump();
    scene?.bump();
  };

  mountControls(store);
  mountCharmTools(store, requireEl('#charmTools'));

  // Avisos y efectos según lo que pasa en el armador
  store.subscribe((state, event: BuilderEvent) => {
    const max = PRODUCTS[state.size].maxCharms;
    switch (event.type) {
      case 'added':
        bump();
        if (event.full) burstConfetti(confetti, 10);
        break;
      case 'rejected':
        replayClass(counter, 'shake');
        toast(event.reason === 'big-limit' ? COPY.toast.bigLimit(MAX_BIG_CHUNKS) : COPY.toast.full);
        break;
      case 'size-changed':
      case 'phone-changed':
        bump();
        if (event.trimmed > 0) toast(COPY.toast.trimmed(event.trimmed, max));
        break;
      case 'filled':
        bump();
        burstConfetti(confetti, 14);
        toast(COPY.toast.surprise);
        break;
      case 'cleared':
        toast(COPY.toast.cleared);
        break;
      case 'combo-loaded':
        toast(COPY.toast.combo(event.name));
        break;
      default:
        break;
    }
  });

  requireEl('#btnRandom').addEventListener('click', () => {
    if (store.getState().charms.length >= store.product.maxCharms) toast(COPY.toast.fullSurprise);
    else store.surprise();
  });
  requireEl('#btnUndo').addEventListener('click', () => store.undo());
  requireEl('#btnClear').addEventListener('click', async () => {
    if (
      await confirmDesign(
        '¿Vaciar el forro?',
        'Quitaremos todos los chunks. Conservarás el celular y su color.',
        'Vaciar',
      )
    )
      store.clear();
  });
  const zoom = requireEl('#zoomStage');
  zoom.addEventListener('click', () => {
    const expanded = stage.classList.toggle('expanded');
    zoom.textContent = expanded ? 'Reducir' : 'Ampliar';
    zoom.setAttribute('aria-expanded', String(expanded));
  });

  // Combos de "Inspírate" y botones de la sección de precios: llevan al armador
  const builder = requireEl('#arma');
  document.getElementById('inspoGrid')?.addEventListener('click', async (e) => {
    const card = (e.target as Element).closest<HTMLElement>('[data-combo]');
    const combo = card ? COMBOS[Number(card.dataset.combo)] : undefined;
    if (!combo) return;
    const state = store.getState();
    const limit = PRODUCTS[state.phoneId ? state.size : combo.size].maxCharms;
    const count = Math.max(0, combo.items.length - limit);
    const warning = state.charms.length ? 'Reemplazará tus chunks actuales. ' : '';
    if (state.charms.length || count) {
      const omitted = await confirmDesign(
        '¿Cargar ' + combo.name + '?',
        warning +
          (count
            ? 'En tu forro caben ' + limit + ' chunks. Elige ' + count + ' del combo para quitar.'
            : 'Puedes recuperar tu diseño con Deshacer.'),
        'Cargar',
        count ? combo.items.map((id, uid) => ({ id, uid })) : [],
        count,
      );
      if (!omitted) return;
      store.loadCombo(combo, omitted);
    } else store.loadCombo(combo);
    builder.scrollIntoView({ behavior: scrollBehavior() });
  });
  document.querySelectorAll<HTMLButtonElement>('[data-start]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      if (isSizeId(btn.dataset.start) && !(await changeSize(store, btn.dataset.start))) return;
      builder.scrollIntoView({ behavior: scrollBehavior() });
    }),
  );

  mountOrdering(store, toast, confetti);
  mountOrderBar();
  mountSharing(store, toast);
  store.start();

  mountView3D({
    stage,
    store,
    onLoaded: (controller) => {
      scene = controller;
      if (new URLSearchParams(window.location.search).has('e2e')) window.__chunkea3d = controller;
    },
    onToggle: (active) => {
      hint.innerHTML = active ? COPY.hint3D : COPY.hint2D;
    },
  });

  const track = document.querySelector<HTMLElement>('.marquee-track');
  if (track) mountMarquee(track);
  const reviews = document.getElementById('resenas');
  if (reviews) mountReviews(reviews, REVIEWS, reviewPhoto);
  mountReveal();
  mountAnimatedIcons();

  const year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());
}
