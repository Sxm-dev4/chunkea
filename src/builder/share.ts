import { chunkiPiecePhoto, chunkiWidth } from '../data/chunkis';
import { caseBox, caseImageUrl, getPhone, renderIdFor } from '../data/phones';
import { requireEl } from '../lib/env';
import { confirmDesign } from './confirm';
import { parseSavedDesign, type BuilderStore, type SavedDesign } from './store';

const prefix = '#diseno=';
/** El fragmento se queda en el navegador. No envía el modelo ni las piezas a un servidor. */
export function designHash(state: SavedDesign): string {
  const { size, phoneId, phoneColor, model, charms } = state;
  const data = [
    1,
    size,
    phoneId,
    phoneColor,
    getPhone(phoneId) ? '' : model,
    charms.map((c) => [c.id, c.x, c.y, c.r]),
  ];
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  return (
    prefix +
    btoa(String.fromCharCode(...bytes))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '')
  );
}
export function designUrl(state: SavedDesign): string {
  return location.origin + location.pathname + designHash(state);
}
export function readDesignHash(hash: string): SavedDesign | null {
  if (!hash.startsWith(prefix) || hash.length > 4096) return null;
  try {
    const raw = atob(hash.slice(prefix.length).replaceAll('-', '+').replaceAll('_', '/'));
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(
      Uint8Array.from(raw, (c) => c.charCodeAt(0)),
    );
    const [version, size, phoneId, phoneColor, model, items] = JSON.parse(decoded);
    if (
      version !== 1 ||
      !Array.isArray(items) ||
      !items.length ||
      typeof model !== 'string' ||
      /[\r\n\t]/.test(model)
    )
      return null;
    const charms = items.map(([id, x, y, r]) => ({ id, x, y, r }));
    const design = parseSavedDesign(JSON.stringify({ size, phoneId, phoneColor, model, charms }));
    // Si faltan piezas, el modelo cambió o las posiciones son inválidas, no sustituir el diseño local.
    return design && designHash(design) === hash ? design : null;
  } catch {
    return null;
  }
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

async function download({ phoneId, size, phoneColor, charms }: SavedDesign): Promise<void> {
  const id = renderIdFor(phoneId, size);
  const box = caseBox(id);
  const canvas = document.createElement('canvas');
  const w = (canvas.width = 640);
  const h = (canvas.height = 1280);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Canvas no disponible');
  const [base, pieces] = await Promise.all([
    loadImage(caseImageUrl(id, phoneColor)),
    Promise.all(charms.map((c) => loadImage(chunkiPiecePhoto(c.id)))),
  ]);
  ctx.fillStyle = '#fff5fa';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(base, 0, 0, w, h);
  ctx.shadowColor = 'rgba(40,16,36,.33)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 4;
  const unitX = (w * (box.x1 - box.x0)) / 100;
  const unitY = (h * (box.y1 - box.y0)) / 100;
  charms.forEach((c, i) => {
    const img = pieces[i];
    if (!img) throw Error('Falta la imagen de una pieza');
    const width = unitX * chunkiWidth(c.id);
    const height = (width * img.naturalHeight) / img.naturalWidth;
    ctx.save();
    ctx.translate(box.x0 * w + c.x * unitX, box.y0 * h + c.y * unitY);
    ctx.rotate((c.r * Math.PI) / 180);
    ctx.drawImage(img, -width / 2, -height / 2, width, height);
    ctx.restore();
  });
  const link = document.createElement('a');
  link.download = 'mi-chunkea.png';
  link.href = canvas.toDataURL();
  link.click();
}

export function mountSharing(store: BuilderStore, toast: (message: string) => void): void {
  const share = requireEl<HTMLButtonElement>('#shareDesign');
  const save = requireEl<HTMLButtonElement>('#downloadDesign');
  store.subscribe((state) => {
    share.disabled = save.disabled = !state.charms.length;
  });
  save.addEventListener('click', () => {
    void download(structuredClone(store.getState())).catch(() =>
      toast('No pudimos guardar la imagen. Intenta de nuevo.'),
    );
  });
  share.addEventListener('click', async () => {
    const url = designUrl(store.getState());
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Mi Chunkea', url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast('¡Enlace copiado! Ya puedes compartir tu diseño.');
    } catch {
      window.prompt('Copia el enlace de tu diseño', url);
    }
  });

  async function openDesign(): Promise<void> {
    const hash = location.hash;
    if (!hash.startsWith(prefix)) return;
    const design = readDesignHash(hash);
    history.replaceState(history.state, '', '#arma');
    if (!design) {
      toast('El enlace está incompleto o ya no están disponibles todas las piezas.');
      return;
    }
    const current = store.getState();
    if (
      (current.charms.length || current.model) &&
      designHash(current) !== hash &&
      !(await confirmDesign(
        '¿Abrir el diseño compartido?',
        'Reemplazará tu diseño actual. Puedes recuperarlo con Deshacer.',
        'Abrir',
      ))
    )
      return;
    store.importDesign(design);
    requireEl('#arma').scrollIntoView();
    toast('Diseño abierto. ¡Puedes editarlo a tu gusto!');
  }
  window.addEventListener('hashchange', () => void openDesign());
  void openDesign();
}
