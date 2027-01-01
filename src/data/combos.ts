import type { SizeId } from '../config/site';

export interface Combo {
  readonly name: string;
  readonly description: string;
  /** Tamaño del forro de la foto. */
  readonly size: SizeId;
  /** Foto real del forro, en src/assets/photos/. */
  readonly photo: string;
  /**
   * Chunks del catálogo que más se parecen a los de la foto (se pueden repetir).
   * Máximo MAX_BIG_CHUNKS grandes.
   */
  /** Centro en porcentajes del forro y giro en grados, en el orden de las piezas. */
  readonly layout: readonly (readonly [number, number, number])[];
  readonly items: readonly string[];
}

/** Combos de la sección "Inspírate", armados a partir de fotos de forros reales. */
export const COMBOS: readonly Combo[] = [
  {
    name: 'Corazón salvaje',
    description: 'Rojo, plata y actitud',
    size: 'pequeno',
    photo: 'combo-corazon-salvaje.webp',
    items: [
      'plata-reina-roja',
      'color-corazon-rojo',
      'plata-ojo-sol',
      'plata-liston',
      'plata-cara-hindu',
      'color-hongo-rojo',
      'color-perritos',
      'plata-herradura',
      'plata-cactus',
    ],
    layout: [
      [50, 52, 0],
      [77, 12, 0],
      [76, 35, 0],
      [80, 58, 8],
      [53, 75, 0],
      [22, 85, -28],
      [78, 86, 0],
      [23, 39, -20],
      [22, 63, -10],
    ],
  },
  {
    name: 'Místico dorado',
    description: 'Buena vibra y protección',
    size: 'pequeno',
    photo: 'combo-mistico-dorado.webp',
    items: [
      'plata-sagrado-corazon',
      'plata-herradura',
      'plata-cara-hindu',
      'plata-virgen',
      'plata-corazon-pellet',
      'plata-corazon-pellet',
      'oro-ojo-gota-mini-azul',
      'oro-ojo-gota-mini-azul',
      'oro-ojo-gota-mini-azul',
    ],
    layout: [
      [51, 54, 0],
      [22, 40, -24],
      [81, 42, 0],
      [22, 85, 0],
      [77, 13, 15],
      [76, 85, 0],
      [69, 31, -10],
      [21, 64, 10],
      [80, 63, 0],
    ],
  },
  {
    name: 'Dulce',
    description: 'Tierno pero chunky',
    size: 'grande',
    photo: 'combo-dulce.webp',
    items: [
      'color-taza-cafe',
      'color-chocolate',
      'color-croissant',
      'color-corazon-rojo',
      'color-cartas',
      'color-dona-fresa',
      'color-dona-crema',
      'color-carita-feliz',
      'color-perritos',
    ],
    layout: [
      [78, 13, 0],
      [26, 41, 28],
      [21, 58, -23],
      [80, 50, 12],
      [51, 59, -10],
      [70, 35, 12],
      [50, 82, -15],
      [79, 87, 0],
      [22, 84, 10],
    ],
  },
  {
    name: 'Viajer@',
    description: 'Para ir a todas partes',
    size: 'grande',
    photo: 'combo-viajero.webp',
    items: [
      'plata-sagrado-corazon',
      'plata-corazon-destello-liso',
      'plata-reina-roja',
      'plata-leopardo',
      'plata-corazon-globo',
      'color-perritos',
      'color-paleta-bebe',
      'color-osito-goma',
      'color-osito-goma',
      'color-aji',
      'color-letra-c',
    ],
    layout: [
      [76, 14, 0],
      [29, 42, -16],
      [79, 59, 0],
      [36, 75, -10],
      [22, 89, 0],
      [64, 31, 12],
      [78, 42, 20],
      [18, 59, -12],
      [81, 87, 10],
      [45, 59, 16],
      [53, 88, 0],
    ],
  },
];

const photos = import.meta.glob<string>('../assets/photos/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** URL de la foto del combo ('' si falta el archivo). */
export const comboPhoto = (combo: Combo): string => photos[`../assets/photos/${combo.photo}`] ?? '';
