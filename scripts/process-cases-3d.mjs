/**
 * Optimiza los GLB de scripts/export-cases-3d.py y los deja en src/assets/cases3d/.
 * Usa cuantización (KHR_mesh_quantization): three.js la entiende sin decodificadores
 * extra, así que no hace falta relajar la CSP para ejecutar WebAssembly.
 * Cada modelo se guarda comprimido con gzip (.glb.gz, la mitad del peso): el navegador lo
 * descomprime solo con DecompressionStream (src/builder/view3d/modelFiles.ts).
 *
 * Uso: npm run models:process -- <carpeta-con-los-glb>
 */
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { NodeIO } from '@gltf-transform/core';
import { KHRONOS_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, quantize, weld } from '@gltf-transform/functions';

const [input] = process.argv.slice(2);
if (!input) {
  console.error('Uso: npm run models:process -- <carpeta-con-los-glb>');
  process.exit(1);
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'src/assets/cases3d');
await mkdir(output, { recursive: true });

const io = new NodeIO().registerExtensions(KHRONOS_EXTENSIONS);
const files = (await readdir(input)).filter((f) => f.endsWith('.glb'));
for (const file of files) {
  const document = await io.read(join(input, file));
  await document.transform(
    weld(),
    // Los materiales se reconocen por su nombre: no se fusionan aunque se parezcan
    dedup({ keepUniqueNames: true }),
    prune({ keepLeaves: true }),
    // 12 bits en las normales: con menos se notan bandas en los reflejos del plástico
    quantize({ quantizePosition: 14, quantizeNormal: 12 }),
  );
  const glb = await io.writeBinary(document);
  const gz = gzipSync(glb, { level: 9 });
  await writeFile(join(output, `${file}.gz`), gz);
  console.log(`${file}  ${Math.round(glb.length / 1024)} KB → ${Math.round(gz.length / 1024)} KB con gzip`);
}
console.log(`Listo: ${files.length} modelos.`);
