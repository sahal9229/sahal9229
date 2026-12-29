import path from 'node:path';
import sharp from 'sharp';

/**
 * Compute 7 accent shades for the face mosaic.
 * Light mode: shade 0 (darkest photo features: hair/eyes) -> deepest dark red,
 *             shade 6 (brightest skin highlights) -> soft blush red.
 * Dark mode:  shades flip luminance direction so bright skin highlights glow
 *             in bright coral-red while dark hair/eyes stay deep maroon above empty.
 */
function getSevenFaceShades(mode) {
  if (mode === 'light') {
    return [
      '#144620',
      '#216e39',
      '#2da44e',
      '#40c463',
      '#6fdd8b',
      '#9be9a8',
      '#c7f4d2',
    ];
  }
  return [
    '#05180c',
    '#0a2d17',
    '#124c27',
    '#1f7a3e',
    '#26a641',
    '#39d353',
    '#7ee787',
  ];
}

/**
 * Sample `photoPath` into a `GRID x GRID` (default 64x64) grid of level values:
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

  const GRID = Math.max(40, Math.min(80, Number(config.photoGridSize) || 64));
  const { data } = await sharp(absPath)
    .rotate()
    .extract(extractOpts)
    .resize(GRID, GRID, { kernel: 'lanczos3' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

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
  const half = (GRID - 1) / 2;

  for (let row = 0; row < GRID; row++) {
    for (let col = 0; col < GRID; col++) {
      const idx = row * GRID + col;
      const r = data[idx * 3];
      const g = data[idx * 3 + 1];
      const b = data[idx * 3 + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      lums[idx] = lum;

      const nx = (col - half) / half;
      const ny = (row - (half + 0.025 * GRID)) / half;
      const headEll = (nx / 0.72) ** 2 + (ny / 0.88) ** 2;
      const neckRect = Math.abs(nx) <= 0.48 && row >= Math.round(GRID * 0.75);
      const isCoolOrGreenBg = b > r - 2 || g > r + 4;
      const isNeutralSky = Math.abs(r - b) < 16 && lum > Math.min(182, cornerLum - 28);

      if (isNeutralSky && headEll > 0.72 && !neckRect) {
        isBg[idx] = 1;
      } else if (headEll > 0.96 && !neckRect && (isCoolOrGreenBg || lum > 130)) {
        isBg[idx] = 1;
      } else if (row <= Math.round(GRID * 0.23) && lum > 138 && Math.abs(r - b) < 18) {
        isBg[idx] = 1;
      } else if (Math.abs(nx) > 0.82 && !neckRect && (isCoolOrGreenBg || lum > 140)) {
        isBg[idx] = 1;
      } else if (col < Math.round(GRID * 0.24) && row > Math.round(GRID * 0.56) && lum > 118) {
        isBg[idx] = 1;
      }
    }
  }

  // Trim 1px bright anti-aliased halo on outer hair/head perimeter
  const haloTrim = new Uint8Array(isBg);
  for (let row = 1; row < GRID - 1; row++) {
    for (let col = 1; col < GRID - 1; col++) {
      const idx = row * GRID + col;
      if (isBg[idx]) continue;
      const touchesBg =
        isBg[(row - 1) * GRID + col] ||
        isBg[(row + 1) * GRID + col] ||
        isBg[row * GRID + col - 1] ||
        isBg[row * GRID + col + 1];
      if (touchesBg && row < Math.round(GRID * 0.58) && lums[idx] > 112) {
        haloTrim[idx] = 1;
      }
    }
  }
  isBg.set(haloTrim);

  // Remove isolated 1-2px specks sticking out from the head silhouette
  const speckTrim = new Uint8Array(isBg);
  for (let row = 1; row < GRID - 1; row++) {
    for (let col = 1; col < GRID - 1; col++) {
      const idx = row * GRID + col;
      if (isBg[idx]) continue;
      let fgNeighbors = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          if (!isBg[(row + dr) * GRID + (col + dc)]) fgNeighbors++;
        }
      }
      if (fgNeighbors <= 2) speckTrim[idx] = 1;
    }
  }
  isBg.set(speckTrim);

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
    getColor(level, mode) {
      if (level < 0) return null;
      const shades = getSevenFaceShades(mode);
      return shades[level];
    },
  };
}

/**
 * Crop and encode the profile photo as a compact base64 JPEG data URI
 * so SVGs stay 100% self-contained (zero external image requests).
 */
export async function getAvatarDataUri(rootDir, config, { size = 256, quality = 88 } = {}) {
  const absPath = path.resolve(rootDir, config.photo || 'profile/photo.jpg');
  const meta = await sharp(absPath).rotate().metadata();
  const cropCfg = config.avatarCrop || config.photoCrop;

  let extractOpts;
  if (cropCfg && Number.isFinite(cropCfg.size)) {
    const cropSize = Math.min(cropCfg.size, meta.width, meta.height);
    const left = Math.max(0, Math.min(cropCfg.left ?? 0, meta.width - cropSize));
    const top = Math.max(0, Math.min(cropCfg.top ?? 0, meta.height - cropSize));
    extractOpts = { left, top, width: cropSize, height: cropSize };
  } else {
    const cropSize = Math.round(Math.min(meta.width, meta.height) * 0.65);
    const left = Math.round((meta.width - cropSize) / 2);
    const top = Math.round((meta.height - cropSize) * 0.25);
    extractOpts = { left, top, width: cropSize, height: cropSize };
  }

  const buf = await sharp(absPath)
    .rotate()
    .extract(extractOpts)
    .resize(size, size, { kernel: 'lanczos3' })
    .jpeg({ quality, mozjpeg: true })
    .toBuffer();

  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}
