import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(root, 'dist');
const target = path.join(root, 'release', 'scope-1.0.0');

const manifest = JSON.parse(await readFile(path.join(dist, 'manifest.json'), 'utf8'));

await mkdir(path.dirname(target), { recursive: true });
await rm(target, { recursive: true, force: true });
await cp(dist, target, { recursive: true });
await writeFile(
  path.join(root, 'release', 'INSTALL.md'),
  `# SCOPE ${manifest.version} installieren\n\n1. Chrome öffnen: \`chrome://extensions\`\n2. "Entwicklermodus" oben rechts aktivieren.\n3. "Entpackte Erweiterung laden" wählen.\n4. Den Ordner \`release/scope-${manifest.version}\` auswählen.\n\nFertig. SCOPE erscheint in der Symbolleiste.\n`,
);
console.log(`[SCOPE] Release nach release/scope-${manifest.version} kopiert.`);
