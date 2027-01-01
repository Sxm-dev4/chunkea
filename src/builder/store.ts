import { DEFAULT_SIZE, MAX_BIG_CHUNKS, PRODUCTS, isSizeId, type SizeId } from '../config/site';
import { CHUNKIS, chunkSize, isAvailable, type CategoryFilter, type ChunkSizeFilter } from '../data/chunkis';
import { matchesSearch } from '../data/search';
import type { Combo } from '../data/combos';
import { OTHER_PHONE, PHONES, cameraZoneFor, getPhone, phoneLook, renderIdFor } from '../data/phones';
import { defaultRng, randomBetween, type Rng } from '../lib/random';
import { browserStorage, type KeyValueStore } from '../lib/storage';
import { clampToCase, findFreeSpot } from './placement';

/** Un chunki puesto en el forro. x/y en % del forro, r en grados. */
export interface PlacedCharm {
  readonly uid: number;
  readonly id: string;
  x: number;
  y: number;
  r: number;
}

export interface BuilderState {
  size: SizeId;
  /** iPhone elegido, OTHER_PHONE para otra marca o null si aún no elige. */
  phoneId: string | null;
  /** Color del iPhone (ver iphones.json); null es el primero de su lista. */
  phoneColor: string | null;
  model: string;
  charms: PlacedCharm[];
  filter: CategoryFilter;
  query: string;
  topic: string;
  /** Filtro del catálogo por tamaño del chunk. */
  sizeFilter: ChunkSizeFilter;
  /** Chunk tocado en el forro (para girarlo o quitarlo); no se guarda. */
  selectedUid: number | null;
}

export type BuilderEvent =
  | { type: 'init' }
  | { type: 'added'; uid: number; full: boolean }
  | { type: 'rejected'; reason: 'full' | 'unavailable' | 'big-limit' }
  | { type: 'removed'; uid: number }
  | { type: 'moved'; uid: number }
  | { type: 'size-changed'; trimmed: number }
  | { type: 'phone-changed'; trimmed: number }
  | { type: 'color-changed' }
  | { type: 'filled'; added: number }
  | { type: 'cleared' }
  | { type: 'combo-loaded'; name: string }
  | { type: 'model-changed' }
  | { type: 'filter-changed' }
  | { type: 'selected' };

export type Listener = (state: Readonly<BuilderState>, event: BuilderEvent) => void;

export const STORAGE_KEY = 'chunkea-diseno-v1';
const MAX_MODEL_LENGTH = 40;

export interface SavedDesign {
  size: SizeId;
  phoneId: string | null;
  phoneColor: string | null;
  model: string;
  charms: { id: string; x: number; y: number; r: number }[];
}

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Los diseños de la versión anterior sólo guardaban el modelo escrito a mano. */
function savedPhoneId(saved: unknown, typedModel: string): string | null {
  if (typeof saved === 'string' && (saved === OTHER_PHONE || getPhone(saved))) return saved;
  const typed = typedModel.trim().toLowerCase();
  if (!typed) return null;
  return PHONES.find((p) => p.name.toLowerCase() === typed)?.id ?? OTHER_PHONE;
}

/**
 * Valida un diseño guardado (puede venir dañado o de una versión anterior):
 * descarta chunkis desconocidos o agotados, deja máximo MAX_BIG_CHUNKS grandes
 * y recorta al máximo del tamaño.
 */
export function parseSavedDesign(raw: string | null): SavedDesign | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const d = data as Record<string, unknown>;
  const typedModel = typeof d.model === 'string' ? d.model.slice(0, MAX_MODEL_LENGTH) : '';
  const phoneId = savedPhoneId(d.phoneId, typedModel);
  const phone = getPhone(phoneId);
  const size = phone?.size ?? (isSizeId(d.size) ? d.size : DEFAULT_SIZE);
  const model = phone?.name ?? typedModel;
  const phoneColor = phone && hasColor(phone.id, d.phoneColor) ? d.phoneColor : null;
  const zone = cameraZoneFor(renderIdFor(phoneId, size));
  const charms = (Array.isArray(d.charms) ? d.charms : [])
    .filter((c): c is Record<string, unknown> => typeof c === 'object' && c !== null)
    .filter((c) => typeof c.id === 'string' && isAvailable(c.id))
    .filter((c) => isFiniteNumber(c.x) && isFiniteNumber(c.y))
    .filter(
      (c, i, all) =>
        chunkSize(c.id as string) !== 'grande' ||
        all.slice(0, i).filter((o) => chunkSize(o.id as string) === 'grande').length < MAX_BIG_CHUNKS,
    )
    .map((c) => {
      const pos = clampToCase({ x: c.x as number, y: c.y as number }, zone);
      return { id: c.id as string, x: pos.x, y: pos.y, r: isFiniteNumber(c.r) ? c.r : 0 };
    })
    .slice(0, PRODUCTS[size].maxCharms);
  return { size, phoneId, phoneColor, model, charms };
}

/** Ese color existe en ese iPhone. */
const hasColor = (phoneId: string, colorId: unknown): colorId is string =>
  typeof colorId === 'string' && phoneLook(phoneId).colors.some((c) => c.id === colorId);

export interface StoreOptions {
  storage?: KeyValueStore;
  rng?: Rng;
}

export type BuilderStore = ReturnType<typeof createBuilderStore>;

/** Estado del armador + acciones. La UI y la vista 3D se suscriben a los eventos. */
export function createBuilderStore({ storage = browserStorage, rng = defaultRng }: StoreOptions = {}) {
  let uidSeq = 1;
  const listeners = new Set<Listener>();
  const state: BuilderState = {
    size: DEFAULT_SIZE,
    phoneId: null,
    phoneColor: null,
    model: '',
    charms: [],
    filter: 'todos',
    query: '',
    topic: '',
    sizeFilter: 'todos',
    selectedUid: null,
  };

  const saved = parseSavedDesign(storage.get(STORAGE_KEY));
  if (saved) {
    state.size = saved.size;
    state.phoneId = saved.phoneId;
    state.phoneColor = saved.phoneColor;
    state.model = saved.model;
    state.charms = saved.charms.map((c) => ({ ...c, uid: uidSeq++ }));
  }

  const maxCharms = (): number => PRODUCTS[state.size].maxCharms;
  const bigCount = (): number => state.charms.filter((c) => chunkSize(c.id) === 'grande').length;
  /** Ya hay MAX_BIG_CHUNKS grandes y este también es grande. */
  const overBigLimit = (id: string): boolean => chunkSize(id) === 'grande' && bigCount() >= MAX_BIG_CHUNKS;
  const cameraZone = () => cameraZoneFor(renderIdFor(state.phoneId, state.size));

  const snapshot = (): SavedDesign => ({
    size: state.size,
    phoneId: state.phoneId,
    phoneColor: state.phoneColor,
    model: state.model,
    charms: state.charms.map(({ id, x, y, r }) => ({ id, x, y, r })),
  });
  const history: SavedDesign[] = [];
  let previous = snapshot();
  let typing = false;
  const emit = (event: BuilderEvent): void => {
    if (!['filter-changed', 'rejected', 'init', 'selected'].includes(event.type)) {
      const next = snapshot();
      if (JSON.stringify(next) !== JSON.stringify(previous)) {
        if (!(typing && event.type === 'model-changed')) history.push(previous);
        if (history.length > 40) history.shift();
        typing = event.type === 'model-changed';
        previous = next;
        storage.set(STORAGE_KEY, JSON.stringify(next));
      }
    }
    listeners.forEach((fn) => fn(state, event));
  };

  /** Agrega sin avisar (para operaciones en lote). Devuelve el uid o null. */
  const place = (id: string): number | null => {
    if (!isAvailable(id) || state.charms.length >= maxCharms() || overBigLimit(id)) return null;
    const pos = findFreeSpot(state.charms, state.size, rng, cameraZone());
    const uid = uidSeq++;
    state.charms.push({ uid, id, x: pos.x, y: pos.y, r: Math.round(randomBetween(rng, -28, 28)) });
    return uid;
  };

  function restore(design: SavedDesign): void {
    Object.assign(state, design, {
      selectedUid: null,
      charms: design.charms.map((c) => ({ ...c, uid: uidSeq++ })),
    });
    previous = snapshot();
    typing = false;
    storage.set(STORAGE_KEY, JSON.stringify(previous));
    emit({ type: 'init' });
  }

  function fitCharms(remove: readonly number[]): number {
    const before = state.charms.length;
    state.charms = state.charms.filter((c) => !remove.includes(c.uid)).slice(0, maxCharms());
    const zone = cameraZone();
    for (const c of state.charms) Object.assign(c, clampToCase(c, zone));
    state.selectedUid = null;
    return before - state.charms.length;
  }

  const removeCharm = (uid: number): void => {
    const index = state.charms.findIndex((c) => c.uid === uid);
    if (index < 0) return;
    state.charms.splice(index, 1);
    if (state.selectedUid === uid) state.selectedUid = null;
    emit({ type: 'removed', uid });
  };

  return {
    canUndo: () => history.length > 0,
    undo(): void {
      const design = history.pop();
      if (design) restore(design);
    },
    importDesign(design: SavedDesign): void {
      if (JSON.stringify(previous) === JSON.stringify(design)) return;
      history.push(previous);
      if (history.length > 40) history.shift();
      restore(design);
    },
    getState: (): Readonly<BuilderState> => state,
    /** Cuántos chunks grandes lleva el forro. */
    bigCount,
    get product() {
      return PRODUCTS[state.size];
    },

    subscribe(fn: Listener): () => void {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    /** Notifica el estado inicial a los suscriptores. */
    start(): void {
      emit({ type: 'init' });
    },

    addCharm(id: string): boolean {
      if (!isAvailable(id)) {
        emit({ type: 'rejected', reason: 'unavailable' });
        return false;
      }
      if (state.charms.length < maxCharms() && overBigLimit(id)) {
        emit({ type: 'rejected', reason: 'big-limit' });
        return false;
      }
      const uid = place(id);
      if (uid === null) {
        emit({ type: 'rejected', reason: 'full' });
        return false;
      }
      emit({ type: 'added', uid, full: state.charms.length >= maxCharms() });
      return true;
    },

    removeCharm,

    /** Quita el último chunki de ese tipo (botón "−" del catálogo). */
    removeOneOf(id: string): void {
      const last = [...state.charms].reverse().find((c) => c.id === id);
      if (last) removeCharm(last.uid);
    },

    moveCharm(uid: number, x: number, y: number): void {
      const charm = state.charms.find((c) => c.uid === uid);
      if (!charm) return;
      const pos = clampToCase({ x, y }, cameraZone());
      charm.x = pos.x;
      charm.y = pos.y;
      emit({ type: 'moved', uid });
    },

    /** Marca un chunk del forro para girarlo o quitarlo (null: ninguno). */
    selectCharm(uid: number | null): void {
      const next = uid !== null && state.charms.some((c) => c.uid === uid) ? uid : null;
      if (next === state.selectedUid) return;
      state.selectedUid = next;
      emit({ type: 'selected' });
    },

    /** Gira un chunk; el ángulo queda entre -180° y 180°. */
    rotateCharm(uid: number, degrees: number): void {
      const charm = state.charms.find((c) => c.uid === uid);
      if (!charm || !Number.isFinite(degrees)) return;
      charm.r = ((((charm.r + degrees + 180) % 360) + 360) % 360) - 180;
      emit({ type: 'moved', uid });
    },

    /** Elige el celular: un iPhone define solo el tamaño y el modelo. */
    setPhone(id: string | null, remove: readonly number[] = []): void {
      if (id === state.phoneId) return;
      const phone = getPhone(id);
      state.phoneId = phone || id === OTHER_PHONE ? id : null;
      state.phoneColor = null; // cada modelo tiene sus colores
      if (phone) {
        state.size = phone.size;
        state.model = phone.name;
      } else {
        state.model = '';
      }
      emit({ type: 'phone-changed', trimmed: fitCharms(remove) });
    },

    /** Elige el color del iPhone (sólo cambia cómo se ve; el forro es transparente). */
    setPhoneColor(colorId: string): void {
      const phone = getPhone(state.phoneId);
      if (!phone || !hasColor(phone.id, colorId) || colorId === state.phoneColor) return;
      state.phoneColor = colorId;
      emit({ type: 'color-changed' });
    },

    setSize(size: SizeId, remove: readonly number[] = []): void {
      if (size === state.size) return;
      // Un iPhone tiene su tamaño: elegir otro significa que ya no es ese celular
      if (getPhone(state.phoneId)) {
        state.phoneId = null;
        state.phoneColor = null;
        state.model = '';
      }
      state.size = size;
      emit({ type: 'size-changed', trimmed: fitCharms(remove) });
    },

    setModel(model: string): void {
      const value = model.slice(0, MAX_MODEL_LENGTH);
      if (value === state.model) return;
      state.model = value;
      emit({ type: 'model-changed' });
    },

    search(query: string, topic: string): void {
      state.query = query;
      state.topic = topic;
      emit({ type: 'filter-changed' });
    },
    resetFilters(): void {
      state.filter = 'todos';
      state.sizeFilter = 'todos';
      state.query = state.topic = '';
      emit({ type: 'filter-changed' });
    },
    setFilter(filter: CategoryFilter): void {
      if (filter === state.filter) return;
      state.filter = filter;
      emit({ type: 'filter-changed' });
    },

    setSizeFilter(sizeFilter: ChunkSizeFilter): void {
      if (sizeFilter === state.sizeFilter) return;
      state.sizeFilter = sizeFilter;
      emit({ type: 'filter-changed' });
    },

    /** Llena los espacios libres con chunkis al azar (del filtro actual), sin pasar de los grandes permitidos. */
    surprise(): number {
      const pool = CHUNKIS.filter(
        (c) =>
          !c.soldOut &&
          (state.filter === 'todos' || c.category === state.filter) &&
          (state.sizeFilter === 'todos' || chunkSize(c.id) === state.sizeFilter) &&
          matchesSearch(c, state.query, state.topic),
      );
      const free = maxCharms() - state.charms.length;
      if (free <= 0 || pool.length === 0) {
        emit({ type: 'rejected', reason: 'full' });
        return 0;
      }
      let added = 0;
      for (let i = 0; i < free; i++) {
        const allowed = pool.filter((c) => !overBigLimit(c.id));
        const pick = allowed[Math.floor(rng() * allowed.length)];
        if (pick && place(pick.id) !== null) added++;
      }
      if (added === 0) {
        emit({ type: 'rejected', reason: 'big-limit' });
        return 0;
      }
      emit({ type: 'filled', added });
      return added;
    },

    clear(): void {
      if (state.charms.length === 0) return;
      state.charms = [];
      state.selectedUid = null;
      emit({ type: 'cleared' });
    },

    loadCombo(combo: Combo, omitted: readonly number[] = []): void {
      if (!state.phoneId) state.size = combo.size;
      state.charms = [];
      state.selectedUid = null;
      const zone = cameraZone();
      combo.items.forEach((id, i) => {
        if (omitted.includes(i) || state.charms.length >= maxCharms()) return;
        const coords = combo.layout[i];
        if (!coords || !isAvailable(id) || overBigLimit(id)) return;
        const [x, y, r] = coords;
        // En los modelos con isla de cámara horizontal se reserva la franja superior.
        const top = zone.y1 + 7;
        const point = clampToCase({ x, y: zone.x1 > 70 ? top + ((y - 10) * (90 - top)) / 80 : y }, zone);
        state.charms.push({ uid: uidSeq++, id, ...point, r });
      });
      emit({ type: 'combo-loaded', name: combo.name });
    },
  };
}
