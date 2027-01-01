import { MAX_BIG_CHUNKS, PRODUCTS, isSizeId } from '../config/site';
import { COPY } from '../copy';
import {
  CHUNKIS,
  CHUNK_SIZE_LABELS,
  NOTE_LABELS,
  chunkSize,
  chunkiPhoto,
  isCategoryFilter,
  isChunkSizeFilter,
} from '../data/chunkis';
import { OTHER_PHONE, PHONES, getPhone, phoneColor, phoneLook } from '../data/phones';
import { escapeHtml } from '../lib/html';
import { requireEl } from '../lib/env';
import { changeSize } from './confirm';
import { matchesSearch } from '../data/search';
import { formatCOP } from './money';
import type { BuilderState, BuilderStore } from './store';

/** Catálogo, filtros, tamaño, modelo, contador y resumen del pedido. */
export function mountControls(store: BuilderStore, root: HTMLElement = document.body): void {
  const picker = requireEl('#picker', root);
  const counter = requireEl('#counter', root);
  const countNow = requireEl('#countNow', root);
  const countMax = requireEl('#countMax', root);
  const counterMsg = requireEl('#counterMsg', root);
  const counterFill = requireEl('#counterFill', root);
  const bigCounter = requireEl('#bigCount', root);
  const model = requireEl<HTMLInputElement>('#model', root);
  const phoneSelect = requireEl<HTMLSelectElement>('#phone', root);
  const phoneInfo = requireEl('#phoneInfo', root);
  const phoneColors = requireEl('#phoneColors', root);
  const phoneColorList = requireEl('#phoneColorList', root);
  const phoneColorName = requireEl('#phoneColorName', root);
  const sizeArea = requireEl('#sizeArea', root);
  const modelField = requireEl('#modelField', root);
  const sumTitle = requireEl('#sumTitle', root);
  const sumSub = requireEl('#sumSub', root);
  const sumPrice = requireEl('#sumPrice', root);
  const barPrice = requireEl('#barPrice', root);
  const barCount = requireEl('#barCount', root);
  const sizeButtons = [...root.querySelectorAll<HTMLButtonElement>('.size-card[data-size]')];
  const filterButtons = [...root.querySelectorAll<HTMLButtonElement>('.filter[data-cat]')];
  const sizeFilterButtons = [...root.querySelectorAll<HTMLButtonElement>('.filter[data-chunk-size]')];

  /* ---------- Catálogo ---------- */
  picker.innerHTML = CHUNKIS.map((c) => {
    const name = escapeHtml(c.name);
    const note = c.note ? `<span class="pick-note">${NOTE_LABELS[c.note].short}</span>` : '';
    const size = chunkSize(c.id);
    return `<li class="pick-wrap${c.soldOut ? ' soldout' : ''}" data-id="${c.id}" data-cat="${c.category}" data-chunk-size="${size}">
      <button type="button" class="pick" data-add="${c.id}"${c.soldOut ? ' disabled' : ''} aria-label="Agregar ${name}, ${CHUNK_SIZE_LABELS[size]}${c.soldOut ? ' (agotado)' : ''}">
        <span class="pick-photo"><img src="${chunkiPhoto(c.id)}" alt="" loading="lazy" decoding="async" draggable="false" /></span><span class="pick-name">${name}</span><span class="pick-size pick-size-${size}">${CHUNK_SIZE_LABELS[size]}</span>${note}
      </button>
      <span class="pick-count" aria-hidden="true">0</span>
      <button type="button" class="pick-minus" data-remove="${c.id}" aria-label="Quitar un ${name}">−</button>
    </li>`;
  }).join('');
  const pickItems = [...picker.querySelectorAll<HTMLElement>('.pick-wrap')];

  picker.addEventListener('click', (e) => {
    const target = (e.target as Element).closest<HTMLButtonElement>('button');
    if (!target) return;
    if (target.dataset.add) store.addCharm(target.dataset.add);
    else if (target.dataset.remove) store.removeOneOf(target.dataset.remove);
  });

  /* ---------- Filtros ---------- */
  const search = requireEl<HTMLInputElement>('#search', root);
  const topic = requireEl<HTMLSelectElement>('#topic', root);
  const results = requireEl('#results', root);
  const reset = requireEl('#resetFilters', root);
  const apply = () => store.search(search.value, topic.value);
  search.addEventListener('input', apply);
  topic.addEventListener('change', apply);
  reset.addEventListener('click', () => {
    store.resetFilters();
    search.focus({ preventScroll: true });
  });
  store.subscribe((state, event) => {
    if (event.type !== 'filter-changed' && event.type !== 'init') return;
    search.value = state.query;
    topic.value = state.topic;
    let count = 0;
    let available = false;
    CHUNKIS.forEach((c, i) => {
      const item = pickItems[i];
      if (!item) return;
      item.hidden =
        (state.filter !== 'todos' && c.category !== state.filter) ||
        (state.sizeFilter !== 'todos' && chunkSize(c.id) !== state.sizeFilter) ||
        !matchesSearch(c, state.query, state.topic);
      if (!item.hidden) {
        count++;
        if (!c.soldOut) available = true;
      }
    });
    reset.hidden = !state.query && !state.topic && state.filter === 'todos' && state.sizeFilter === 'todos';
    results.textContent = count ? count + (count === 1 ? ' resultado' : ' resultados') : 'Sin resultados';
    requireEl<HTMLButtonElement>('#btnRandom', root).disabled = !available;
    picker.hidden = count === 0;
    if (event.type === 'filter-changed') picker.scrollTop = 0;
  });
  filterButtons.forEach((btn) =>
    btn.addEventListener('click', () => {
      if (isCategoryFilter(btn.dataset.cat)) store.setFilter(btn.dataset.cat);
    }),
  );
  sizeFilterButtons.forEach((btn) =>
    btn.addEventListener('click', () => {
      if (isChunkSizeFilter(btn.dataset.chunkSize)) store.setSizeFilter(btn.dataset.chunkSize);
    }),
  );

  /* ---------- Tamaño (radio group con flechas) ---------- */
  sizeButtons.forEach((btn) =>
    btn.addEventListener('click', () => {
      if (isSizeId(btn.dataset.size)) void changeSize(store, btn.dataset.size);
    }),
  );
  const sizeGroup = sizeButtons[0]?.parentElement;
  sizeGroup?.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const index = sizeButtons.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    e.preventDefault();
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
    const next = sizeButtons[(index + step + sizeButtons.length) % sizeButtons.length];
    next?.focus();
    next?.click();
  });

  /* ---------- Celular ---------- */
  const families = [...new Set(PHONES.map((p) => p.family))];
  phoneSelect.innerHTML =
    `<option value="">Elige tu celular…</option>` +
    families
      .map((family) => {
        const options = PHONES.filter((p) => p.family === family)
          .map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`)
          .join('');
        return `<optgroup label="${escapeHtml(family)}">${options}</optgroup>`;
      })
      .join('') +
    `<option value="${OTHER_PHONE}">Otro celular</option>`;
  phoneSelect.addEventListener('change', () => {
    phoneSelect.closest('.field')?.classList.remove('invalid');
    const next = phoneSelect.value || null;
    const state = store.getState();
    phoneSelect.value = state.phoneId ?? '';
    void changeSize(store, getPhone(next)?.size ?? state.size, next);
  });

  /* ---------- Color del iPhone ---------- */
  let swatchesFor: string | null = null;
  phoneColorList.addEventListener('click', (e) => {
    const id = (e.target as Element).closest<HTMLButtonElement>('button[data-color]')?.dataset.color;
    if (id) store.setPhoneColor(id);
  });
  phoneColorList.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const buttons = [...phoneColorList.querySelectorAll<HTMLButtonElement>('button[data-color]')];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    e.preventDefault();
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
    const next = buttons[(index + step + buttons.length) % buttons.length];
    next?.focus();
    next?.click();
  });
  const renderColors = (state: Readonly<BuilderState>): void => {
    const listed = getPhone(state.phoneId);
    phoneColors.hidden = !listed;
    if (!listed) return;
    if (swatchesFor !== listed.id) {
      swatchesFor = listed.id;
      phoneColorList.replaceChildren(
        ...phoneLook(listed.id).colors.map((c) => {
          const swatch = document.createElement('button');
          swatch.type = 'button';
          swatch.className = 'swatch';
          swatch.dataset.color = c.id;
          swatch.title = c.name;
          swatch.setAttribute('role', 'radio');
          swatch.setAttribute('aria-label', c.name);
          // Por CSSOM y no como atributo: la CSP no permite estilos en línea
          swatch.style.setProperty('--swatch', c.back);
          swatch.style.setProperty('--swatch-edge', c.frame);
          return swatch;
        }),
      );
    }
    const current = phoneColor(listed.id, state.phoneColor);
    phoneColorName.textContent = current.name;
    phoneColorList.querySelectorAll<HTMLButtonElement>('button[data-color]').forEach((b) => {
      const checked = b.dataset.color === current.id;
      b.setAttribute('aria-checked', String(checked));
      b.tabIndex = checked ? 0 : -1;
    });
  };

  /* ---------- Modelo escrito a mano (otras marcas) ---------- */
  model.addEventListener('input', () => {
    model.closest('.field')?.classList.remove('invalid');
    store.setModel(model.value.trim());
  });

  /* ---------- Render ---------- */
  const render = (state: Readonly<BuilderState>): void => {
    const product = PRODUCTS[state.size];
    const count = state.charms.length;

    sizeButtons.forEach((b) => {
      const checked = b.dataset.size === state.size;
      b.setAttribute('aria-checked', String(checked));
      b.tabIndex = checked ? 0 : -1;
    });
    filterButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cat === state.filter)));
    sizeFilterButtons.forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.chunkSize === state.sizeFilter)),
    );
    const listed = getPhone(state.phoneId);
    phoneSelect.value = state.phoneId ?? '';
    sizeArea.hidden = !!listed;
    modelField.hidden = state.phoneId !== OTHER_PHONE;
    phoneInfo.hidden = !listed;
    phoneInfo.textContent = listed
      ? `${product.name} · hasta ${product.maxCharms} chunks · ${formatCOP(product.price)}`
      : '';
    renderColors(state);
    if (document.activeElement !== model && model.value !== state.model) model.value = state.model;

    // Con los grandes completos, los grandes del catálogo se ven apagados (al tocarlos se explica por qué)
    const bigs = store.bigCount();
    const bigFull = bigs >= MAX_BIG_CHUNKS;
    bigCounter.textContent = COPY.bigCount(bigs, MAX_BIG_CHUNKS);
    bigCounter.classList.toggle('full', bigFull);

    const perId = new Map<string, number>();
    state.charms.forEach((c) => perId.set(c.id, (perId.get(c.id) ?? 0) + 1));
    pickItems.forEach((item) => {
      const n = perId.get(item.dataset.id ?? '') ?? 0;
      item.classList.toggle('has', n > 0);
      item.classList.toggle('big-blocked', bigFull && item.dataset.chunkSize === 'grande');

      const badge = item.querySelector('.pick-count');
      if (badge) badge.textContent = String(n);
    });

    countNow.textContent = String(count);
    countMax.textContent = String(product.maxCharms);
    counterFill.style.width = `${(count / product.maxCharms) * 100}%`;
    counter.classList.toggle('full', count >= product.maxCharms);
    counterMsg.innerHTML = COPY.counter(count, product.maxCharms);

    sumTitle.textContent = product.name;
    sumSub.textContent = COPY.charmsLabel(count) + (state.model ? ` · ${state.model}` : '');
    sumPrice.textContent = formatCOP(product.price);
    requireEl<HTMLButtonElement>('#btnUndo', root).disabled = !store.canUndo();
    requireEl<HTMLButtonElement>('#btnClear', root).disabled = !count;
    requireEl('#barOrder', root).textContent = !state.model
      ? 'Elige tu celular'
      : count
        ? 'Pedir por WhatsApp'
        : 'Escoge tus chunks';
    barPrice.textContent = formatCOP(product.price);
    barCount.textContent = `${count}/${product.maxCharms} chunks`;
  };

  store.subscribe((state) => render(state));
}
