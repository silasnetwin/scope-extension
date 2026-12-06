/** Normalizes line endings and trailing whitespace without touching content. */
export function buildTxtExport(text: string): string {
  return `${text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd()}\n`;
}
