import * as simpleIcons from 'simple-icons';

/**
 * Simple clean line-art fallbacks when a logo isn't in simple-icons.
 * Designed on a 24x24 viewBox.
 */
const CUSTOM_LINE_ICONS = {
  'custom:linkedin': (color) => `
    <g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="3.5"/>
      <line x1="8" y1="10.5" x2="8" y2="16.5"/>
      <circle cx="8" cy="7.5" r="0.8" fill="${color}"/>
      <path d="M12 16.5v-6m0 2.2a2.5 2.5 0 0 1 4.5 1.5v2.3"/>
    </g>
  `,
  'custom:dbt': (color) => `
    <g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M6.5 4.5L12 10l5.5-5.5M6.5 19.5L12 14l5.5 5.5"/>
      <path d="M4.5 6.5L10 12l-5.5 5.5M19.5 6.5L14 12l5.5 5.5"/>
      <circle cx="12" cy="12" r="1.4" fill="${color}"/>
    </g>
  `,
  'custom:code': (color) => `
    <g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="8 7 3 12 8 17"/>
      <polyline points="16 7 21 12 16 17"/>
      <line x1="14" y1="5" x2="10" y2="19"/>
    </g>
  `,
};

/**
 * Render an icon centered inside a `size x size` box at `(x, y)`.
 */
export function renderIcon(iconKey, { x, y, size, color }) {
  const scale = size / 24;
  if (CUSTOM_LINE_ICONS[iconKey]) {
    return `<g transform="translate(${x}, ${y}) scale(${scale.toFixed(4)})">${CUSTOM_LINE_ICONS[iconKey](color)}</g>`;
  }
  const icon = simpleIcons[iconKey];
  if (icon?.path) {
    return `<g transform="translate(${x}, ${y}) scale(${scale.toFixed(4)})"><path d="${icon.path}" fill="${color}"/></g>`;
  }
  return `<g transform="translate(${x}, ${y}) scale(${scale.toFixed(4)})">${CUSTOM_LINE_ICONS['custom:code'](color)}</g>`;
}
