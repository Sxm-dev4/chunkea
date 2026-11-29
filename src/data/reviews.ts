/**
 * Reseñas de clientes para el carrusel «Lo que dicen».
 *
 * Sólo reseñas reales, con permiso de quien la escribió. Mientras la lista esté
 * vacía, la sección no se muestra en la página.
 *
 * Para agregar una:
 *  1. Si trae foto, guárdala en src/assets/reviews/ (webp, jpg o png; mejor cuadrada,
 *     unos 800 px de lado). Ejemplo: src/assets/reviews/laura.webp
 *  2. Agrega una entrada aquí, por ejemplo:
 *     { name: 'Laura M.', text: 'Me encantó…', photo: 'laura.webp', source: 'Instagram' }
 */

export type ReviewSource = 'Instagram' | 'WhatsApp' | 'TikTok';

export interface Review {
  /** Nombre como la persona quiere aparecer (nombre e inicial, o su usuario). Sin él, sólo se ve el origen. */
  readonly name?: string;
  readonly text: string;
  /** Archivo dentro de src/assets/reviews/. */
  readonly photo?: string;
  /** Dónde dejó la reseña. */
  readonly source?: ReviewSource;
}

// Sacadas de los chats de WhatsApp con clientes (sólo nombre e inicial; nunca el número)
export const REVIEWS: readonly Review[] = [
  {
    name: 'Camila F.',
    text: 'Hermoooso 🥰 Me encantóooo',
    photo: 'camila.webp',
    source: 'WhatsApp',
  },
  {
    name: 'Luisa N.',
    text: 'Ya llegoooo, está demasiado top. Mil mil gracias. Me encanta su emprendimiento',
    source: 'WhatsApp',
  },
  {
    text: 'Ayyy muchas gracias, mucha suerte con ese emprendimiento tan bonito. Las etiquetaré en Instagram para que mis amigas se antojen. Mucho éxito 🔝❤️‍🔥',
    source: 'WhatsApp',
  },
  {
    name: 'Catalina',
    text: 'Ya me llegó el forro, está muy bonitooo, muchas graciasss 🫶🫶',
    source: 'WhatsApp',
  },
  {
    text: 'Hermosoo. Me encantooo',
    photo: 'corazones.webp',
    source: 'WhatsApp',
  },
  {
    text: 'Qué espectaculoooo 😍 Demasiado feliz. Muchas gracias ❤️',
    source: 'WhatsApp',
  },
  { text: 'Súper lindo 😍😍😍', source: 'WhatsApp' },
  { text: 'Me encanta demasiado', source: 'WhatsApp' },
];

const photos = import.meta.glob<string>('../assets/reviews/*.{webp,jpg,jpeg,png}', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** URL de la foto de una reseña ('' si no tiene o no existe el archivo). */
export const reviewPhoto = (file: string | undefined): string =>
  file ? (photos[`../assets/reviews/${file}`] ?? '') : '';
