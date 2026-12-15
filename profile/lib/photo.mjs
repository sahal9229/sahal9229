import path from 'node:path';
import sharp from 'sharp';

/**
 * Compute 7 accent shades for the 40x40 face mosaic.
 * Light mode: shade 0 (darkest photo features: hair/eyes) -> deepest dark red,
 *             shade 6 (brightest skin highlights) -> soft blush red.
 * Dark mode:  shades flip luminance direction so bright skin highlights glow
 *             in bright coral-red while dark hair/eyes stay deep maroon above empty.
 */
function getSevenFaceShades(mode, theme) {
  if (mode === 'light') {
    return [
      '#6E060A',
      '#8F0B10',
      '#B51117',
      '#DC181E',
      '#EC524B',
      '#F38D83',
      '#F8C7BF',
    ];
  }
  // Dark mode: 7 shades from dark maroon (hair/shadows) to bright coral (skin highlights)
  // Flipped order relative to light mode's darkness-intensity so the face stays positive & crisp!
  return [
    '#3B080C',
    '#5A0D12',
    '#7E1016',
    '#A8141B',
    '#D81E24',
    '#F54B50',
    '#FF898C',
  ];
}

/**
 * Sample `photoPath` into a 40x40 grid of level values:
 * -1 = plain/outer background (rendered as empty square),
 *  0..6 = 7 accent shades from darkest pixel to brightest pixel.
 */
export async function processPhotoGrid(rootDir, config) {
  const absPath = path.resolve(rootDir, config.photo || 'profile/photo.jpg');
  const img = sharp(absPath).rotate();
  const meta = await img.metadata();

  let extractOpts;
  if (config.photoCrop && Number.isFinite(config.photoCrop.size)) {
    const size = Math.min(config.photoCrop.size, meta.width, meta.height);
    const left = Math.max(0, Math.min(config.photoCrop.left ?? 0, meta.width - size));
    const top = Math.max(0, Math.min(config.photoCrop.top ?? 0, meta.height - size));
    extractOpts = { left, top, width: size, height: size };
  } else {
    const size = Math.round(Math.min(meta.width, meta.height) * 0.6);
    const left = Math.round((meta.width - size) / 2);
    const top = Math.round((meta.height - size) * 0.25);
    extractOpts = { left, top, width: size, height: size };
  }

  const GRID = 40;
  const { data } = await sharp(absPath)
    .rotate()
    .extract(extractOpts)
    .resize(GRID, GRID, { kernel: 'lanczos3' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Sample top-corner sky/background baseline luminance
  const cornerIdx = [0, GRID - 1, GRID, 2 * GRID - 1];
  const cornerLum =
    cornerIdx.reduce((acc, idx) => {
      const r = data[idx * 3];
      const g = data[idx * 3 + 1];
      const b = data[idx * 3 + 2];
      return acc + (0.299 * r + 0.587 * g + 0.114 * b);
    }, 0) / cornerIdx.length;

  const isBg = new Uint8Array(GRID * GRID);
  const lums = new Float32Array(GRID * GRID);

  for (let row = 0; row < GRID; row++) {
    for (let col = 0; col < GRID; col++) {
      const idx = row * GRID + col;
      const r = data[idx * 3];
      const g = data[idx * 3 + 1];
      const b = data[idx * 3 + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      lums[idx] = lum;

      // Normalized coordinates centered on face
      const nx = (col - 19.5) / 19.5; // -1..1
      const ny = (row - 20.5) / 19.5; // -1..1
      const headEll = (nx / 0.72) ** 2 + (ny / 0.88) ** 2;
      const neckRect = Math.abs(nx) <= 0.48 && row >= 30;
      const isCoolOrGreenBg = b > r - 2 || g > r + 4;
      const isNeutralSky = Math.abs(r - b) < 16 && lum > Math.min(182, cornerLum - 28);

      if (isNeutralSky && headEll > 0.72 && !neckRect) {
        isBg[idx] = 1;
      } else if (headEll > 0.96 && !neckRect && (isCoolOrGreenBg || lum > 130)) {
        isBg[idx] = 1;
      } else if (row <= 9 && lum > 142 && Math.abs(r - b) < 16) {
        isBg[idx] = 1;
      } else if (Math.abs(nx) > 0.82 && !neckRect && (isCoolOrGreenBg || lum > 140)) {
        isBg[idx] = 1;
      }
    }
  }

  // Normalize foreground luminance range (with slight contrast stretch) into 0..6
  const fgLums = [];
  for (let i = 0; i < GRID * GRID; i++) {
    if (!isBg[i]) fgLums.push(lums[i]);
  }
  fgLums.sort((a, b) => a - b);
  const lowP = fgLums[Math.floor(fgLums.length * 0.04)] ?? 30;
  const highP = fgLums[Math.floor(fgLums.length * 0.96)] ?? 210;
  const span = Math.max(25, highP - lowP);

  const cells = [];
  for (let row = 0; row < GRID; row++) {
    for (let col = 0; col < GRID; col++) {
      const idx = row * GRID + col;
      if (isBg[idx]) {
        cells.push({ row, col, level: -1 });
        continue;
      }
      const norm = Math.max(0, Math.min(1, (lums[idx] - lowP) / span));
      const shade = Math.min(6, Math.floor(norm * 7));
      cells.push({ row, col, level: shade });
    }
  }

  return {
    gridSize: GRID,
    cells,
    getColor(level, mode, theme) {
      if (level < 0) return theme.squares[0];
      const shades = getSevenFaceShades(mode, theme);
      return shades[level];
    },
  };
}
