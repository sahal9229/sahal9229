import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CARDS_DIR = path.join(__dirname, 'cards');
const README_PATH = path.resolve(__dirname, '..', 'README.md');

async function main() {
  const files = (await fs.readdir(CARDS_DIR)).filter((f) => f.endsWith('.svg')).sort();
  if (files.length === 0) {
    throw new Error('No SVG files found in profile/cards');
  }

  const readme = await fs.readFile(README_PATH, 'utf8');
  let failures = 0;

  for (const file of files) {
    const abs = path.join(CARDS_DIR, file);
    const xml = await fs.readFile(abs, 'utf8');

    const checks = [
      ['xml decl', xml.startsWith('<?xml version="1.0"')],
      ['svg open/close', xml.includes('<svg ') && xml.trim().endsWith('</svg>')],
      ['embedded font', xml.includes('data:font/woff2;base64,')],
      ['reduced-motion', xml.includes('prefers-reduced-motion: reduce')],
      ['no script', !/<script[\s>]/i.test(xml)],
      ['no external href', !/https?:\/\/[^"']+\.(css|js|woff2?|ttf|png|jpg)/i.test(xml)],
      ['referenced in README', readme.includes(`profile/cards/${file}`)],
    ];

    // Also rasterize with sharp (librsvg) to verify valid XML/SVG geometry
    let sharpOk = true;
    let dims = '';
    try {
      const meta = await sharp(abs).png().metadata();
      dims = `${meta.width}x${meta.height}`;
    } catch (err) {
      sharpOk = false;
      console.error(`FAIL ${file}: sharp rasterize error: ${err.message}`);
    }

    const failedChecks = checks.filter(([, ok]) => !ok).map(([name]) => name);
    if (!sharpOk || failedChecks.length > 0) {
      failures++;
      console.error(`FAIL ${file}: ${failedChecks.join(', ')}`);
    } else {
      console.log(`OK   ${file.padEnd(28)} (${dims})`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} SVG validation check(s) failed.`);
  }
  console.log(`\nValidated ${files.length} SVG cards successfully.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
