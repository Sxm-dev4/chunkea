import { PRODUCTS, type SizeId } from '../config/site';
import { getPhone } from '../data/phones';
import { getChunki, chunkiPhoto } from '../data/chunkis';
import { requireEl } from '../lib/env';
import type { BuilderStore, PlacedCharm } from './store';

export function confirmDesign(
  title: string,
  text: string,
  action: string,
  pieces: readonly Pick<PlacedCharm, 'uid' | 'id'>[] = [],
  count = 0,
): Promise<number[] | null> {
  const dialog = requireEl<HTMLDialogElement>('#confirmDesign');
  const options = requireEl('.remove-options', dialog);
  const submit = requireEl<HTMLButtonElement>('#confirmAction', dialog);
  requireEl('#confirmTitle', dialog).textContent = title;
  requireEl('#confirmText', dialog).textContent = text;
  const selected = new Set<number>();
  function update(): void {
    submit.disabled = selected.size !== count;
    submit.textContent = count ? action + ' (' + selected.size + '/' + count + ')' : action;
  }
  options.replaceChildren();
  pieces.forEach(({ uid, id }, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    const img = new Image();
    img.src = chunkiPhoto(id);
    img.alt = '';
    button.append(img, index + 1 + '. ' + getChunki(id)?.name);
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
      if (selected.has(uid)) selected.delete(uid);
      else if (selected.size < count) selected.add(uid);
      button.setAttribute('aria-pressed', String(selected.has(uid)));
      update();
    });
    options.append(button);
  });
  update();
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) =>
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'accept' ? [...selected] : null), {
      once: true,
    }),
  );
}

export async function changeSize(
  store: BuilderStore,
  size: SizeId,
  phoneId?: string | null,
): Promise<boolean> {
  const state = store.getState();
  const reset = phoneId === undefined && size !== state.size && getPhone(state.phoneId);
  const limit = PRODUCTS[size].maxCharms;
  const extra = state.charms.length - limit;
  let remove: number[] | null = [];
  if (reset || extra > 0) {
    const warning = reset ? 'Tendrás que volver a elegir el celular. ' : '';
    remove = await confirmDesign(
      extra > 0 ? 'Elige qué quitar' : '¿Cambiar de tamaño?',
      warning +
        (extra > 0
          ? 'En este forro caben ' + limit + ' chunks. Marca ' + extra + ' para quitarlos.'
          : 'Conservaremos tus chunks.'),
      extra > 0 ? 'Quitar' : 'Cambiar',
      extra > 0 ? state.charms : [],
      Math.max(0, extra),
    );
  }
  if (!remove) return false;
  if (phoneId === undefined) store.setSize(size, remove);
  else store.setPhone(phoneId, remove);
  return true;
}
