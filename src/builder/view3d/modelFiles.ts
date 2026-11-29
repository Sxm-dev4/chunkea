/**
 * Descarga de los modelos 3D, sin three.js: así se pueden pedir con anticipación
 * mientras el resto de la página carga.
 *
 * Los .glb van comprimidos con gzip (scripts/process-cases-3d.mjs): pesan la mitad aunque
 * el servidor no los comprima, y el navegador los descomprime solo (DecompressionStream),
 * sin WebAssembly, así que la CSP no cambia.
 */
const modelUrls = import.meta.glob<string>('../../assets/cases3d/*.glb.gz', {
  eager: true,
  query: '?url',
  import: 'default',
});

const cache = new Map<string, Promise<ArrayBuffer>>();

export const hasModel = (renderId: string): boolean =>
  `../../assets/cases3d/${renderId}.glb.gz` in modelUrls;

async function gunzip(data: ArrayBuffer): Promise<ArrayBuffer> {
  const bytes = new Uint8Array(data);
  // Si algún servidor ya lo entregó descomprimido (Content-Encoding: gzip), se usa tal cual
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return data;
  if (typeof DecompressionStream === 'function') {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).arrayBuffer();
  }
  // Navegadores sin DecompressionStream (Safari < 16.4): descompresor en JS, sólo si hace falta
  const { gunzipSync } = await import('three/addons/libs/fflate.module.js');
  const out = gunzipSync(bytes);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
}

/** El .glb de un celular, descargado una sola vez (también sirve para precargarlo). */
export function fetchModel(renderId: string): Promise<ArrayBuffer> {
  const cached = cache.get(renderId);
  if (cached) return cached;
  const url = modelUrls[`../../assets/cases3d/${renderId}.glb.gz`];
  if (!url) return Promise.reject(new Error(`No hay modelo 3D para ${renderId}`));
  const loading = fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`No se pudo descargar ${url} (${res.status})`);
      return res.arrayBuffer();
    })
    .then(gunzip);
  cache.set(renderId, loading);
  // Si falla la descarga, se puede volver a intentar
  loading.catch(() => cache.delete(renderId));
  return loading;
}
