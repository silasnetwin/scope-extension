import { copyFile, mkdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const publicDir = path.join(root, 'public');

async function copy(from, to) {
  await mkdir(path.dirname(to), { recursive: true });
  await copyFile(from, to);
  const info = await stat(to);
  console.log(`  ${path.relative(root, to)} (${(info.size / 1024 / 1024).toFixed(2)} MB)`);
}

async function main() {
  console.log('[SCOPE] Tesseract-Ressourcen werden vorbereitet …');
  await copy(
    path.join(root, 'node_modules/tesseract.js/dist/worker.min.js'),
    path.join(publicDir, 'tesseract/worker.min.js'),
  );
  await copy(
    path.join(root, 'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js'),
    path.join(publicDir, 'tesseract/tesseract-core-simd-lstm.wasm.js'),
  );
  const wasm = path.join(root, 'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm');
  if (existsSync(wasm)) {
    await copy(wasm, path.join(publicDir, 'tesseract/tesseract-core-simd-lstm.wasm'));
  }
  for (const lang of ['eng', 'deu']) {
    await copy(
      path.join(root, `node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`),
      path.join(publicDir, `tessdata/${lang}.traineddata.gz`),
    );
  }
  if (!existsSync(path.join(publicDir, 'icons/icon128.png'))) {
    execFileSync(process.execPath, [path.join(root, 'scripts/generate-icons.mjs')], {
      stdio: 'inherit',
    });
  }
  console.log('[SCOPE] Assets bereit.');
}

main().catch((error) => {
  console.error('[SCOPE] Asset-Vorbereitung fehlgeschlagen:', error);
  process.exitCode = 1;
});
