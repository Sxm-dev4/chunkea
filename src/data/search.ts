import type { Chunki } from './chunkis';

const recent = new Set([
  'color-arcoiris-lila',
  'color-arcoiris-amarillo',
  'color-dona-chocolate',
  'color-dona-azul',
  'color-dona-amarilla',
  'color-dona-fresa',
  'color-hongo-rojo',
  'color-dona-crema',
  'color-pato-rosa',
  'color-pato-amarillo',
  'color-pato-lila',
  'plata-corazon-globo',
  'plata-caballo',
  'plata-herradura',
  'plata-cactus',
  'plata-medalla-corazon',
  'color-conejito-cristal',
  'color-pato-azul',
]);
const topics = {
  corazones: /cora(zon|-)|reina-roja|rey-puntos|cupido/,
  animales: /caballo|tortuga|leopardo|elefante|perrit|osito|oso-|pat(o|i)|foca|conejito/,
  comida:
    /dona|chocolate|cereza|manzana|hongo|pan-|pancito|toasts|crispetas|starbucks|cheesecake|coca-cola|paleta|cupcake|waffle|croissant|licores|dulces|aji|cafe|osito-goma/,
  simbolos:
    /ojo|sol|cruz|virgen|luna|hamsa|trebol|talisman|mano|estrella|sagrado|san-benito|herradura|arcoiris|ancla|-om$|medalla|dado-turco/,
};
function normalize(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('-', ' ').trim();
}
export function matchesSearch(c: Chunki, query: string, topic: string): boolean {
  if (query) {
    const text = normalize([c.name, c.id, c.category].join(' '));
    if (
      !normalize(query)
        .split(/\s+/)
        .every((word) => text.includes(word))
    )
      return false;
  }
  if (!topic) return true;
  if (topic === 'nuevos') return recent.has(c.id);
  if (topic === 'accesorios') return !Object.values(topics).some((pattern) => pattern.test(c.id));
  return Object.entries(topics).some(([key, pattern]) => key === topic && pattern.test(c.id));
}
