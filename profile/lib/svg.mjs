import crypto from 'node:crypto';
import { buildSubsetFontCss } from './font.mjs';

export function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function shortHash(input) {
  return crypto.createHash('sha1').update(String(input)).digest('hex').slice(0, 7);
}

export function wrapText(text, maxChars, maxLines = 2) {
  const words = String(text || '').trim().split(/\s+/);
  const lines = [];
  let cur = '';
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (next.length <= maxChars) {
      cur = next;
    } else {
      if (cur) lines.push(cur);
      cur = word;
      if (lines.length === maxLines - 1) {
        // Fill remaining words into final line with ellipsis if needed
        const restIdx = words.indexOf(word);
        const rest = words.slice(restIdx).join(' ');
        cur = rest.length > maxChars ? rest.slice(0, maxChars - 1).trimEnd() + '…' : rest;
        break;
      }
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

export function formatShortDate(iso) {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

export function formatDateRange(startIso, endIso) {
  if (!startIso || !endIso) return 'No active streak';
  if (startIso === endIso) return formatShortDate(startIso);
  const s = new Date(`${startIso}T00:00:00Z`);
  const e = new Date(`${endIso}T00:00:00Z`);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (s.getUTCFullYear() === e.getUTCFullYear()) {
    return `${months[s.getUTCMonth()]} ${s.getUTCDate()} – ${months[e.getUTCMonth()]} ${e.getUTCDate()}, ${e.getUTCFullYear()}`;
  }
  return `${months[s.getUTCMonth()]} ${s.getUTCDate()}, ${s.getUTCFullYear()} – ${months[e.getUTCMonth()]} ${e.getUTCDate()}, ${e.getUTCFullYear()}`;
}

export function renderSampleBadge({ x, y, theme }) {
  return `
    <g transform="translate(${x}, ${y})">
      <rect x="0" y="0" width="98" height="22" rx="5" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
      <rect x="8" y="7" width="8" height="8" rx="2" fill="${theme.squares[3]}"/>
      <text x="21" y="15" font-size="10.5" font-weight="600" fill="${theme.secondaryText}">Sample data</text>
    </g>
  `;
}

/**
 * Wrap card body in valid SVG document with:
 * - Subset embedded JetBrains Mono font
 * - Card background & rounded border
 * - Global prefers-reduced-motion rule (shows resting finished card, zero movement)
 */
export async function buildSvgDocument({
  width,
  height,
  title,
  theme,
  extraCss = '',
  fontTexts = {},
  body,
}) {
  const fontCss = await buildSubsetFontCss(fontTexts);
  const css = `
    ${fontCss}
    svg { font-family: 'JetBrains Mono', monospace; }
    text { font-family: 'JetBrains Mono', monospace; }
    .sq-pivot { transform-box: fill-box; transform-origin: center; }
    ${extraCss}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
      }
    }
  `.trim();

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}">
  <title>${escapeXml(title)}</title>
  <style><![CDATA[
${css}
  ]]></style>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="14" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.2"/>
  ${body}
</svg>
`;
}
