import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const iconsDir = path.join(root, 'public/icons');

export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="30" fill="#171B1A"/>
  <g fill="none" stroke="#42B889" stroke-width="9" stroke-linecap="round">
    <path d="M38 52V46a8 8 0 0 1 8-8h6"/>
    <path d="M76 38h6a8 8 0 0 1 8 8v6"/>
    <path d="M90 76v6a8 8 0 0 1-8 8h-6"/>
    <path d="M52 90h-6a8 8 0 0 1-8-8v-6"/>
  </g>
  <circle cx="64" cy="64" r="7" fill="#F2EFE8"/>
</svg>
`;

export const MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <g fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round">
    <path d="M38 52V46a8 8 0 0 1 8-8h6"/>
    <path d="M76 38h6a8 8 0 0 1 8 8v6"/>
    <path d="M90 76v6a8 8 0 0 1-8 8h-6"/>
    <path d="M52 90h-6a8 8 0 0 1-8-8v-6"/>
  </g>
  <circle cx="64" cy="64" r="7" fill="currentColor"/>
</svg>
`;

async function main() {
  await mkdir(iconsDir, { recursive: true });
  await writeFile(path.join(iconsDir, 'scope.svg'), LOGO_SVG);
  await writeFile(path.join(iconsDir, 'mark.svg'), MARK_SVG);
  for (const size of [16, 32, 48, 128]) {
    await sharp(Buffer.from(LOGO_SVG))
      .resize(size, size)
      .png()
      .toFile(path.join(iconsDir, `icon${size}.png`));
    console.log(`  icons/icon${size}.png`);
  }
}

main().catch((error) => {
  console.error('[SCOPE] Icon-Erzeugung fehlgeschlagen:', error);
  process.exitCode = 1;
});
