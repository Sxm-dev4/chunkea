import { PRODUCTS, SITE } from '../config/site';
import { CATEGORY_LABELS, CHUNK_SIZE_LABELS, NOTE_LABELS, chunkSize, getChunki } from '../data/chunkis';
import { formatCOP } from './money';
import type { BuilderState } from './store';

export type OrderProblem = 'missing-model' | 'no-charms';

/** Revisa que el pedido esté completo antes de abrir WhatsApp. */
export function validateOrder(state: Pick<BuilderState, 'model' | 'charms'>): OrderProblem | null {
  if (!state.model.trim()) return 'missing-model';
  if (state.charms.length === 0) return 'no-charms';
  return null;
}

/** Arma el mensaje que llega a Chunkea (texto plano con negritas de WhatsApp). */
export function buildOrderMessage(
  state: Pick<BuilderState, 'size' | 'model' | 'charms'>,
  designUrl?: string,
): string {
  const product = PRODUCTS[state.size];
  const counts = new Map<string, number>();
  for (const charm of state.charms) counts.set(charm.id, (counts.get(charm.id) ?? 0) + 1);

  const lines = [...counts].map(([id, n]) => {
    const chunki = getChunki(id);
    if (!chunki) return `• ${id}${n > 1 ? ` x${n}` : ''}`;
    // Hay chunkis con el mismo nombre en plateado y dorado: se aclara cuál (y si es grande o pequeño)
    const note = chunki.note ? ` — ${NOTE_LABELS[chunki.note].order}` : '';
    return `• ${chunki.name} (${CATEGORY_LABELS[chunki.category]}, ${CHUNK_SIZE_LABELS[chunkSize(id)]})${n > 1 ? ` x${n}` : ''}${note}`;
  });

  return [
    'Hola Chunkea, ¡quiero chunkear mi vida!',
    '',
    `*Producto:* ${product.name}`,
    `*Celular:* ${state.model.trim()}`,
    `*Chunks (${state.charms.length}/${product.maxCharms}):*`,
    ...lines,
    '',
    `*Total:* ${formatCOP(product.price)} + envío`,
    '',
    ...(designUrl ? ['*Mi diseño:*', designUrl, ''] : []),
    '¿Me confirman disponibilidad y el envío a mi ciudad?',
  ].join('\n');
}

export const whatsappUrl = (message: string, phone: string = SITE.whatsapp): string =>
  `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
