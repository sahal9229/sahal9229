import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FONT_DIR = path.resolve(__dirname, '../../node_modules/@fontsource/jetbrains-mono/files');

const WEIGHT_FILES = {
  400: 'jetbrains-mono-latin-400-normal.woff2',
  600: 'jetbrains-mono-latin-600-normal.woff2',
  700: 'jetbrains-mono-latin-700-normal.woff2',
};

const rawFontCache = new Map();

async function loadRawFont(weight) {
  if (!rawFontCache.has(weight)) {
    const file = WEIGHT_FILES[weight] || WEIGHT_FILES[400];
    rawFontCache.set(weight, await fs.readFile(path.join(FONT_DIR, file)));
  }
  return rawFontCache.get(weight);
}

/**
 * Subset JetBrains Mono to only the characters used in a single SVG card
 * and return CSS @font-face rules with inline base64 WOFF2 URIs.
 */
export async function buildSubsetFontCss(textByWeight) {
  const rules = [];
  for (const [weightStr, chars] of Object.entries(textByWeight)) {
    const weight = Number(weightStr);
    const unique = [...new Set(String(chars || '') + ' ')].sort().join('');
    if (!unique.trim()) continue;
    const rawBuf = await loadRawFont(weight);
    const subBuf = await subsetFont(rawBuf, unique, { targetFormat: 'woff2' });
    const b64 = subBuf.toString('base64');
    rules.push(
      `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:${weight};src:url('data:font/woff2;base64,${b64}') format('woff2');}`
    );
  }
  return rules.join('\n');
}
