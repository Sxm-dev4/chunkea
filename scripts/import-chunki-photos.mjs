/**
 * Reemplaza la foto de chunkis ya existentes con fotos sueltas (una pieza por foto),
 * con el mismo formato que scripts/extract-chunkis.mjs: fondo transparente, recorte justo y WebP.
 *
 * Uso: npm run chunkis:import -- <foto>=<id>[@<tamaño>] [<foto>=<id>[@<tamaño>] ...]
 *   ej. npm run chunkis:import -- "Fotos/IMG_8305.PNG=oro-sagrado-corazon"
 *       npm run chunkis:import -- "Fotos/IMG_8333.PNG=color-corazon-rosado@color-corazon-rojo"
 *       npm run chunkis:import -- --studio "Fotos/avion.jpeg=plata-avion"
 *
 * La foto puede traer el fondo ya transparente (recorte del iPhone) o un fondo blanco liso.
 * Con --studio se espera una pieza centrada sobre un fondo gris claro degradado,
 * separada de su sombra y reflejo. Revisar los recortes antes de publicar.
 * Usar --studio-light si el contorno de la pieza es blanco o de un tono muy claro.
 * Las fotos sueltas no están a escala entre sí; las del catálogo sí (src/data/chunkiPhotos.json).
 * Por eso el tamaño sale del catálogo: se conserva el área y se toma la proporción de la foto
 * nueva, así no cambia ni el tamaño sobre el forro ni si cuenta como grande o pequeño.
 * - Si el chunki ya existe, se usa su propia área.
 * - Si es nuevo, @<tamaño> dice cuál: el id de un chunki parecido (misma área que él) o un número
 *   (raíz de ancho × alto en pixels del catálogo; por debajo de 130 cuenta como pequeño).
 *   Después hay que agregarlo a CHUNKIS en src/data/chunkis.ts.
 *
 * Ojo: extract-chunkis.mjs vuelve a escribir todas las fotos y chunkiPhotos.json desde el
 * catálogo; si se vuelve a correr, hay que volver a correr este script después.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

/** Un pixel es fondo blanco si sus tres canales llegan a esto (el recorte del iPhone deja 255). */
const WHITE = 253;
/** Huecos cerrados (la argolla, por ejemplo) de al menos esta fracción de la foto también son fondo. */
const HOLE_MIN_FRACTION = 0.0003;
/** Distancia (px) a la que se mira el borde de un blanco cerrado para saber si es hueco o brillo. */
const HOLE_RIM = 5;
/** Diferencia media con el blanco de ese borde a partir de la cual es un hueco (canto oscuro). */
const HOLE_RIM_DARKNESS = 60;
/** Rango de diferencia con el blanco en el que el borde se vuelve semitransparente (antialias). */
const EDGE_RANGE = 40;
/** Piezas sueltas (polvo, reflejos) menores a esta fracción de la pieza principal se descartan. */
const SPECK_FRACTION = 0.01;
/** Tamaño máximo de las imágenes publicadas (lado mayor, en px), igual que extract-chunkis.mjs. */
const MAX_SIDE = 240;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'src/assets/chunkis');
const manifestPath = join(root, 'src/data/chunkiPhotos.json');

const lightPiece = process.argv[2] === '--studio-light';
const studio = lightPiece || process.argv[2] === '--studio';
const pairs = process.argv.slice(studio ? 3 : 2).map((arg) => {
  const at = arg.lastIndexOf('=');
  if (at < 1) throw new Error(`Formato esperado <foto>=<id>[@<tamaño>], llegó: ${arg}`);
  const [id, size] = arg.slice(at + 1).split('@');
  return { file: arg.slice(0, at), id, size };
});
if (!pairs.length) {
  console.error('Uso: npm run chunkis:import -- <foto>=<id>[@<tamaño>] [<foto>=<id>[@<tamaño>] ...]');
  process.exit(1);
}

const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));

/** Área en pixels del catálogo: la del chunki si ya existe, si no la que dice @<tamaño>. */
function catalogArea(id, size) {
  const reference = size ?? id;
  if (/^\d+(\.\d+)?$/.test(reference)) return Number(reference) ** 2;
  const photo = manifest[reference]?.piece ?? manifest[reference];
  if (!photo) {
    throw new Error(
      size
        ? `${size} no está en chunkiPhotos.json`
        : `${id} es nuevo: di su tamaño con <foto>=${id}@<id parecido o número>`,
    );
  }
  return photo.w * photo.h;
}

/** Componentes conexas (4 vecinos) de una máscara: etiqueta por pixel y área/borde de cada una. */
function components(mask, width, height) {
  const labels = new Int32Array(width * height);
  const parts = [];
  const stack = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || labels[start]) continue;
    const part = { id: parts.length + 1, area: 0, touchesBorder: false };
    labels[start] = part.id;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop();
      const x = p % width;
      const y = (p - x) / width;
      part.area++;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) part.touchesBorder = true;
      for (const q of [p - 1, p + 1, p - width, p + width]) {
        if (q < 0 || q >= mask.length) continue;
        if ((q === p - 1 && x === 0) || (q === p + 1 && x === width - 1)) continue;
        if (mask[q] && !labels[q]) {
          labels[q] = part.id;
          stack.push(q);
        }
      }
    }
    parts.push(part);
  }
  return { labels, parts };
}

/** El fondo de estudio cambia de brillo muy lentamente, sin color ni bordes marcados. */
function studioBackground(data, width, height) {
  const mask = new Uint8Array(width * height).fill(1);
  const light = new Uint8Array(mask.length);
  for (let p = 0; p < mask.length; p++) {
    const i = p * 4;
    light[p] = Math.min(data[i], data[i + 1], data[i + 2]);
  }
  for (let y = Math.floor(height * 0.15); y < height * 0.81; y++) {
    for (let x = Math.floor(width * 0.1); x < width * 0.9; x++) {
      const p = y * width + x;
      const i = p * 4;
      const color = Math.max(data[i], data[i + 1], data[i + 2]) - light[p];
      const peak = Math.max(light[p - 3], light[p + 3], light[p - 3 * width], light[p + 3 * width]);
      const central = Math.abs(x / width - 0.5) < 0.32 && Math.abs(y / height - 0.5) < 0.17;
      if (
        light[p] < (lightPiece && central ? 234 : 218) ||
        color > (lightPiece ? 3 : 8) ||
        peak - light[p] > 6
      )
        mask[p] = 0;
    }
  }
  return mask;
}

/** Transparencia de cada pixel (0..1) y color sin el tinte del fondo blanco. */
async function alphaFromWhite(data, width, height) {
  const size = width * height;
  const white = studio ? studioBackground(data, width, height) : new Uint8Array(size);
  const diff = new Uint8Array(size);
  for (let p = 0; p < size; p++) {
    const i = p * 4;
    const min = Math.min(data[i], data[i + 1], data[i + 2]);
    diff[p] = 255 - min;
    if (!studio && min >= WHITE) white[p] = 1;
  }
  const { labels, parts } = components(white, width, height);
  const holeMin = size * HOLE_MIN_FRACTION;
  const isBgPart = parts.map((part) => part.touchesBorder || (part.area >= holeMin && isHole(part.id)));

  /**
   * Un blanco cerrado es hueco si lo rodea el canto oscuro del metal; si alrededor sigue claro,
   * es un brillo de la pieza (metal pulido) y se queda.
   */
  function isHole(id) {
    let darkness = 0;
    let squares = 0;
    let x0 = width;
    let y0 = height;
    let x1 = 0;
    let y1 = 0;
    for (let p = 0; p < size; p++) {
      if (labels[p] !== id) continue;
      darkness += diff[p];
      squares += diff[p] ** 2;
      const x = p % width;
      const y = (p - x) / width;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    const area = parts[id - 1].area;
    const mean = darkness / area;
    // El fondo de los huecos es mucho más uniforme que un brillo en el metal.
    const variance = squares / area - mean ** 2;
    const small = area < size * 0.0035;
    const slender = Math.max(x1 - x0, y1 - y0) > 2 * Math.min(x1 - x0, y1 - y0);
    if (studio && (mean > 21 || variance > 20 || (small && slender))) return false;
    const R = HOLE_RIM;
    let sum = 0;
    let count = 0;
    for (let y = Math.max(0, y0 - R); y <= Math.min(height - 1, y1 + R); y++) {
      for (let x = Math.max(0, x0 - R); x <= Math.min(width - 1, x1 + R); x++) {
        const p = y * width + x;
        if (labels[p] === id) continue;
        // Anillo a HOLE_RIM pixels del blanco (sin contar el antialias del borde)
        let near = false;
        let touching = false;
        for (let dy = -R; dy <= R; dy++) {
          for (let dx = -R; dx <= R; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height || labels[ny * width + nx] !== id) continue;
            near = true;
            if (Math.abs(dx) < R - 1 && Math.abs(dy) < R - 1) touching = true;
          }
        }
        if (near && !touching) {
          sum += diff[p];
          count++;
        }
      }
    }
    if (studio && small && mean > 6 && sum / count < 95) return false;
    return count > 0 && sum / count >= (lightPiece ? 42 : HOLE_RIM_DARKNESS);
  }
  const background = (p) => labels[p] > 0 && isBgPart[labels[p] - 1];

  if (studio) {
    // Se suaviza después de cerrar los brillos para no romper contornos muy claros.
    const mask = Buffer.alloc(size);
    for (let p = 0; p < size; p++) if (!background(p)) mask[p] = 255;
    const smooth = await sharp(mask, { raw: { width, height, channels: 1 } })
      .greyscale()
      .blur(2)
      .raw()
      .toBuffer();
    return Float32Array.from(smooth, (value) => Math.max(0, Math.min(1, (value - 145) / 50)));
  }

  const alpha = new Float32Array(size);
  for (let p = 0; p < size; p++) {
    if (background(p)) continue;
    const x = p % width;
    const y = (p - x) / width;
    let edge = false;
    for (let dy = -2; dy <= 2 && !edge; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < width && ny < height && background(ny * width + nx)) {
          edge = true;
          break;
        }
      }
    }
    alpha[p] = edge ? Math.min(1, diff[p] / EDGE_RANGE) : 1;
    if (edge && alpha[p] > 0) {
      // Quita el tinte blanco del borde semitransparente
      for (let c = 0; c < 3; c++) {
        const value = 255 + (data[p * 4 + c] - 255) / alpha[p];
        data[p * 4 + c] = Math.max(0, Math.min(255, Math.round(value)));
      }
    }
  }
  return alpha;
}

for (const { file, id, size: sizeArg } of pairs) {
  const old = manifest[id];
  const area = catalogArea(id, old ? undefined : sizeArg);
  if (old?.piece) throw new Error(`${id} es un grupo de piezas: este script sólo maneja fotos de una pieza`);

  const { data, info } = await sharp(file).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const size = width * height;
  const corners = [0, width - 1, (height - 1) * width, size - 1];
  const transparent = corners.every((p) => data[p * 4 + 3] === 0);

  let alpha;
  if (transparent) {
    alpha = new Float32Array(size);
    for (let p = 0; p < size; p++) alpha[p] = data[p * 4 + 3] / 255;
  } else {
    alpha = await alphaFromWhite(data, width, height);
  }

  // Sólo la pieza: fuera el polvo y los reflejos sueltos
  const solid = new Uint8Array(size);
  for (let p = 0; p < size; p++) if (alpha[p] >= 0.5) solid[p] = 1;
  const { labels, parts } = components(solid, width, height);
  const largest = Math.max(...parts.map((part) => part.area));
  const keep = parts.map((part) => part.area >= largest * (studio ? 1 : SPECK_FRACTION));
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let p = 0; p < size; p++) {
    if (!labels[p] || !keep[labels[p] - 1]) continue;
    const x = p % width;
    const y = (p - x) / width;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  // Un pixel de margen para el borde suavizado
  x0 = Math.max(0, x0 - 1);
  y0 = Math.max(0, y0 - 1);
  x1 = Math.min(width - 1, x1 + 1);
  y1 = Math.min(height - 1, y1 + 1);

  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y0 + y) * width + x0 + x;
      // Pixel suelto lejos de la pieza (componente descartada): transparente
      const loose = (studio || labels[p]) && !keep[labels[p] - 1];
      const a = loose ? 0 : alpha[p];
      const o = (y * w + x) * 4;
      if (a > 0) {
        out[o] = data[p * 4];
        out[o + 1] = data[p * 4 + 1];
        out[o + 2] = data[p * 4 + 2];
      }
      out[o + 3] = Math.round(a * 255);
    }
  }

  // Misma área que en el catálogo (a escala) con la proporción de la foto nueva
  const ratio = h / w;
  const catalogW = Math.max(1, Math.round(Math.sqrt(area / ratio)));
  const catalogH = Math.max(1, Math.round(Math.sqrt(area * ratio)));
  // La resolución de la textura es independiente del tamaño físico en el forro.
  await sharp(out, { raw: { width: w, height: h, channels: 4 } })
    .resize({
      width: MAX_SIDE,
      height: MAX_SIDE,
      fit: 'inside',
      withoutEnlargement: true,
      kernel: 'lanczos3',
    })
    .webp({ quality: 88, alphaQuality: 95, effort: 6 })
    .toFile(join(outDir, `${id}.webp`));

  manifest[id] = { w: catalogW, h: catalogH };
  console.log(
    `${id.padEnd(28)} ${transparent ? 'transparente' : studio ? 'estudio' : 'fondo blanco'}  foto ${w}x${h}  ` +
      `${old ? `${old.w}x${old.h}` : `nuevo (${sizeArg})`} -> ${catalogW}x${catalogH}`,
  );
}

await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Listo: ${pairs.length} chunkis.`);
