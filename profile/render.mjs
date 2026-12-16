import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { processPhotoGrid } from './lib/photo.mjs';
import { renderIcon } from './lib/icons.mjs';
import { loadProfileData, computeStreaks, computeLanguageGrid, levelFromDay } from './lib/data.mjs';
import { rasterizeName5x7 } from './lib/pixelfont.mjs';
import {
  buildSvgDocument,
  escapeXml,
  formatDateRange,
  renderSampleBadge,
  shortHash,
  wrapText,
} from './lib/svg.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const CARDS_DIR = path.join(__dirname, 'cards');
const README_PATH = path.join(ROOT, 'README.md');

function seededVal(row, col, mod) {
  const n = Math.sin((row + 1) * 12.9898 + (col + 1) * 78.233) * 43758.5453;
  return Math.floor((n - Math.floor(n)) * mod);
}

/* -------------------------------------------------------------------------- */
/* 1. HEADER CARD (1280 x 420)                                                */
/* -------------------------------------------------------------------------- */
async function renderHeaderCard(mode, theme, config, photoGrid) {
  const width = 1280;
  const height = 420;
  const roleText = config.role;
  const metaText = `${config.location}  ·  @${config.username}`;

  // Left: high-res NxN face mosaic (64x64)
  const faceGrid = photoGrid.gridSize;
  const faceX0 = 38;
  const faceY0 = 41;
  const boxSize = 338.5;
  const facePitch = boxSize / faceGrid;
  const faceSize = +(facePitch * 0.82).toFixed(2);
  const faceRx = +(Math.max(0.8, faceSize * 0.22)).toFixed(2);
  const delayStepMs = Math.max(8, Math.round(1100 / (faceGrid * 2)));

  const maxDiag = (faceGrid - 1) * 2;
  const delayClasses = Array.from(
    { length: maxDiag + 1 },
    (_, d) => `.d${d}{animation-delay:${d * delayStepMs}ms}`
  ).join('');

  const portraitBgSquare = mode === 'dark' ? '#0c301a' : '#c6f3d0';
  const portraitBoxBg = theme.card;
  const portraitBoxBorder = mode === 'dark' ? '#1b5e34' : '#86efac';

  const faceRects = photoGrid.cells
    .map(({ row, col, level }) => {
      const x = (faceX0 + col * facePitch).toFixed(1);
      const y = (faceY0 + row * facePitch).toFixed(1);
      const fill = level < 0 ? portraitBgSquare : photoGrid.getColor(level, mode);
      const diag = row + col;
      const cls = level < 0 ? 'px-bg' : 'px';
      return `<rect class="sq-pivot ${cls} d${diag}" x="${x}" y="${y}" width="${faceSize}" height="${faceSize}" rx="${faceRx}" fill="${fill}"/>`;
    })
    .join('\n');

  // Right: 5x7 pixel font name on 43x11 contribution-style grid
  const nameMatrix = rasterizeName5x7(config.shortName);
  const gridCols = Math.max(43, nameMatrix.width + 8);
  const gridRows = 11;
  const colOff = Math.floor((gridCols - nameMatrix.width) / 2);
  const rowOff = Math.floor((gridRows - nameMatrix.height) / 2);

  const gridX0 = 418;
  const gridY0 = 42;
  const cellPitch = 18.8;
  const cellSize = 15;

  const nameSquares = [];
  for (let r = 0; r < gridRows; r++) {
    for (let c = 0; c < gridCols; c++) {
      const nr = r - rowOff;
      const nc = c - colOff;
      const isName =
        nr >= 0 && nr < nameMatrix.height && nc >= 0 && nc < nameMatrix.width && nameMatrix.rows[nr][nc];
      const x = (gridX0 + c * cellPitch).toFixed(1);
      const y = (gridY0 + r * cellPitch).toFixed(1);

      if (isName) {
        const delayMs = c * 32;
        nameSquares.push(
          `<rect class="sq-pivot nm" x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="3" fill="${theme.squares[3]}" style="animation-delay:${delayMs}ms"/>`
        );
      } else {
        const rndLevel = seededVal(r, c, 4);
        const rndFill = theme.squares[rndLevel === 3 ? 2 : rndLevel];
        const delayMs = c * 18;
        nameSquares.push(
          `<rect class="sq-pivot bgc" x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="3" fill="${theme.squares[0]}" style="color:${rndFill};animation-delay:${delayMs}ms"/>`
        );
      }
    }
  }

  const locationPin = `
    <g transform="translate(418, 344)">
      <rect x="0" y="0" width="18" height="18" rx="4" fill="${theme.accent || theme.squares[3]}"/>
      <rect x="5" y="5" width="8" height="8" rx="2" fill="${theme.card}"/>
    </g>
  `;

  const accentBar = Array.from({ length: 8 }, (_, i) => {
    const fill = theme.squares[Math.min(4, Math.floor(i / 2) + 1)];
    return `<rect class="sq-pivot px" x="${1102 + i * 18}" y="346" width="14" height="14" rx="3" fill="${fill}" style="animation-delay:${i * 60}ms"/>`;
  }).join('');

  const extraCss = `
    ${delayClasses}
    .px { animation: pxPop 12s ease-in-out infinite; }
    .px-bg { animation: pxBgPop 12s ease-in-out infinite; }
    .bgc { animation: bgContrib 12s ease-in-out infinite; }
    .nm { animation: nameSweep 12s ease-in-out infinite; }

    @keyframes pxPop {
      0%, 100% { opacity: 1; transform: scale(1); }
      4%, 13% { opacity: 0.14; transform: scale(0.38); }
      18% { opacity: 1; transform: scale(1.08); }
      22% { opacity: 1; transform: scale(1); }
    }
    @keyframes pxBgPop {
      0%, 100% { opacity: 1; transform: scale(1); }
      4%, 14% { opacity: 0.35; transform: scale(0.7); }
      21% { opacity: 1; transform: scale(1); }
    }
    @keyframes bgContrib {
      0%, 100% { fill: ${theme.squares[0]}; opacity: 1; }
      4%, 15% { fill: currentColor; opacity: 0.9; }
      22% { fill: ${theme.squares[0]}; opacity: 1; }
    }
    @keyframes nameSweep {
      0%, 100% { fill: ${theme.squares[3]}; transform: scale(1); }
      4%, 12% { fill: ${theme.squares[1]}; transform: scale(0.86); }
      18% { fill: ${theme.squares[3]}; transform: scale(1.1); }
      24% { fill: ${theme.squares[4]}; transform: scale(1.12); }
      31% { fill: ${theme.squares[3]}; transform: scale(1); }
    }
  `;

  const body = `
    <rect x="26" y="29" width="363" height="363" rx="10" fill="${portraitBoxBg}" stroke="${portraitBoxBorder}" stroke-width="1.2"/>
    ${faceRects}
    ${nameSquares.join('\n')}
    <line x1="418" y1="272" x2="1244" y2="272" stroke="${theme.border}" stroke-width="1"/>
    <text x="418" y="315" font-size="23.5" font-weight="700" fill="${theme.text}">${escapeXml(roleText)}</text>
    ${locationPin}
    <text x="446" y="359" font-size="19.5" font-weight="400" fill="${theme.secondaryText}">${escapeXml(metaText)}</text>
    ${accentBar}
  `;

  return buildSvgDocument({
    width,
    height,
    title: `${config.shortName} — ${config.role}`,
    theme,
    extraCss,
    fontTexts: { 400: metaText, 700: roleText },
    body,
  });
}

/* -------------------------------------------------------------------------- */
/* 2. ABOUT CARD (1280 x 304)                                                 */
/* -------------------------------------------------------------------------- */
async function renderAboutCard(mode, theme, config) {
  const width = 1280;
  const height = 304;
  const heading = 'ABOUT  //  git log --graph --oneline';
  const commits = config.about.slice(0, 4);

  const lineStartY = 96;
  const rowGap = 54;
  const lineEndY = lineStartY + (commits.length - 1) * rowGap;
  const lineLen = lineEndY - lineStartY;

  let text400 = '';
  let text700 = heading;

  const rowsSvg = commits
    .map((c, idx) => {
      const y = lineStartY + idx * rowGap;
      const hash = shortHash(`${c.message}|${c.date}`);
      const isHead = idx === 0;
      const headLabel = isHead ? '(HEAD -> main)' : '';
      const msgX = isHead ? 364 : 180;
      const delayMs = idx * 240;

      text400 += `${hash} ${c.message} ${c.date} `;
      if (isHead) text700 += headLabel;

      const nodeFill = isHead ? theme.squares[4] : theme.squares[3];
      const nodeRing = isHead
        ? `<rect class="sq-pivot cnode" x="37" y="${y - 11}" width="22" height="22" rx="5" fill="none" stroke="${theme.squares[3]}" stroke-width="1.8" style="animation-delay:${delayMs}ms"/>`
        : '';

      return `
        ${nodeRing}
        <rect class="sq-pivot cnode" x="41" y="${y - 7}" width="14" height="14" rx="3.5" fill="${nodeFill}" style="animation-delay:${delayMs}ms"/>
        <g class="crow" style="animation-delay:${delayMs}ms">
          <text x="76" y="${y + 7}" font-size="19" font-weight="400" fill="${theme.accent || theme.squares[3]}">${escapeXml(hash)}</text>
          ${isHead ? `<text x="176" y="${y + 7}" font-size="18.5" font-weight="700" fill="${theme.highlight || theme.squares[4]}">${escapeXml(headLabel)}</text>` : ''}
          <text x="${msgX}" y="${y + 7}" font-size="19.5" font-weight="400" fill="${theme.text}">${escapeXml(c.message)}</text>
          <text x="1244" y="${y + 7}" font-size="18" font-weight="400" text-anchor="end" fill="${theme.secondaryText}">${escapeXml(c.date)}</text>
        </g>
      `;
    })
    .join('\n');

  const extraCss = `
    .bline {
      stroke-dasharray: ${lineLen};
      stroke-dashoffset: 0;
      animation: branchDraw 11s ease-in-out infinite;
    }
    .cnode { animation: nodePop 11s ease-in-out infinite; }
    .crow { animation: rowFade 11s ease-in-out infinite; }

    @keyframes branchDraw {
      0%, 100% { stroke-dashoffset: 0; }
      4%, 13% { stroke-dashoffset: ${lineLen}; }
      28% { stroke-dashoffset: 0; }
    }
    @keyframes nodePop {
      0%, 100% { opacity: 1; transform: scale(1); }
      4%, 12% { opacity: 0.1; transform: scale(0.3); }
      18% { opacity: 1; transform: scale(1.15); }
      22% { opacity: 1; transform: scale(1); }
    }
    @keyframes rowFade {
      0%, 100% { opacity: 1; transform: translateX(0); }
      4%, 12% { opacity: 0.08; transform: translateX(-8px); }
      20% { opacity: 1; transform: translateX(0); }
    }
  `;

  const body = `
    <rect x="34" y="25" width="14" height="14" rx="3.5" fill="${theme.squares[3]}"/>
    <text x="58" y="38" font-size="18.5" font-weight="700" fill="${theme.secondaryText}">${escapeXml(heading)}</text>
    <line x1="34" y1="58" x2="1246" y2="58" stroke="${theme.border}" stroke-width="1"/>
    <line class="bline" x1="48" y1="${lineStartY}" x2="48" y2="${lineEndY}" stroke="${theme.squares[2]}" stroke-width="3" stroke-linecap="round"/>
    ${rowsSvg}
  `;

  return buildSvgDocument({
    width,
    height,
    title: 'About — Git Log',
    theme,
    extraCss,
    fontTexts: { 400: text400, 700: text700 },
    body,
  });
}

/* -------------------------------------------------------------------------- */
/* 3. STACK CARD (1280 x 380)                                                 */
/* -------------------------------------------------------------------------- */
async function renderStackCard(mode, theme, config) {
  const width = 1280;
  const height = 380;
  const tools = config.stack.slice(0, 16);
  const heading = `TECH STACK  //  ${tools.length} tools`;

  const cols = 8;
  const tileSize = 132;
  const gap = 18;
  const x0 = 49;
  const y0 = 76;
  const iconColor = theme.text;

  let text700 = heading;
  let text600 = '';

  const tilesSvg = tools
    .map((tool, i) => {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const x = x0 + c * (tileSize + gap);
      const y = y0 + r * (tileSize + gap);
      const delayMs = i * 75;
      text600 += tool.name;

      return `
        <g class="sq-pivot tile" style="animation-delay:${delayMs}ms">
          <rect x="${x}" y="${y}" width="${tileSize}" height="${tileSize}" rx="10" fill="${theme.surface || theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
          <rect x="${x + tileSize - 17}" y="${y + 10}" width="7" height="7" rx="1.8" fill="${theme.squares[3]}"/>
          ${renderIcon(tool.icon, { x: x + 44, y: y + 23, size: 44, color: iconColor })}
          <text x="${x + tileSize / 2}" y="${y + 107}" font-size="18.5" font-weight="600" text-anchor="middle" fill="${theme.text}">${escapeXml(tool.name)}</text>
        </g>
      `;
    })
    .join('\n');

  const extraCss = `
    .tile { animation: tileFlip 12s ease-in-out infinite; }
    @keyframes tileFlip {
      0%, 100% { opacity: 1; transform: scaleX(1); }
      4%, 13% { opacity: 0.12; transform: scaleX(0.05); }
      19% { opacity: 1; transform: scaleX(1.04); }
      22% { opacity: 1; transform: scaleX(1); }
    }
  `;

  const body = `
    <rect x="34" y="25" width="14" height="14" rx="3.5" fill="${theme.squares[3]}"/>
    <text x="58" y="38" font-size="18.5" font-weight="700" fill="${theme.secondaryText}">${escapeXml(heading)}</text>
    <line x1="34" y1="58" x2="1246" y2="58" stroke="${theme.border}" stroke-width="1"/>
    ${tilesSvg}
  `;

  return buildSvgDocument({
    width,
    height,
    title: 'Tech Stack',
    theme,
    extraCss,
    fontTexts: { 600: text600, 700: text700 },
    body,
  });
}

/* -------------------------------------------------------------------------- */
/* 4. STATS CARD (630 x 360)                                                  */
/* -------------------------------------------------------------------------- */
async function renderStatsCard(mode, theme, data) {
  const width = 630;
  const height = 360;
  const heading = 'GITHUB STATS';
  const followersLabel = `Followers: ${data.stats.followers ?? 0}`;

  const metrics = [
    { label: 'Commits', value: data.stats.commits ?? 0 },
    { label: 'PRs', value: data.stats.pullRequests ?? 0 },
    { label: 'Issues', value: data.stats.issues ?? 0 },
    { label: 'Stars', value: data.stats.stars ?? 0 },
    { label: 'Repos', value: data.stats.repos ?? 0 },
  ];

  const maxBlocks = 9;
  const maxVal = Math.max(100, ...metrics.map((m) => m.value));
  const baseY = 294;
  const blockW = 58;
  const blockH = 16;
  const blockGap = 4;
  const colPitch = 110;
  const x0 = 64;

  let text400 = followersLabel;
  let text600 = 'Sample data';
  let text700 = heading;

  const towersSvg = metrics
    .map((m, colIdx) => {
      const blocks =
        m.value <= 0
          ? 1
          : Math.min(
              maxBlocks,
              Math.max(1, Math.round((Math.log10(m.value + 1) / Math.log10(maxVal + 1)) * maxBlocks))
            );
      const x = x0 + colIdx * colPitch;
      text400 += m.label;
      text700 += String(m.value);

      const rects = [];
      for (let b = 0; b < blocks; b++) {
        const y = baseY - (b + 1) * (blockH + blockGap);
        const shadeIdx = Math.min(4, 1 + Math.floor((b / Math.max(1, maxBlocks - 1)) * 3.5));
        const delayMs = colIdx * 110 + b * 55;
        rects.push(
          `<rect class="blk" x="${x}" y="${y}" width="${blockW}" height="${blockH}" rx="3.5" fill="${theme.squares[shadeIdx]}" style="animation-delay:${delayMs}ms"/>`
        );
      }

      const topY = baseY - blocks * (blockH + blockGap) - 12;
      const numDelayMs = colIdx * 110 + blocks * 55 + 80;

      return `
        ${rects.join('\n')}
        <text class="val" x="${x + blockW / 2}" y="${topY}" font-size="22" font-weight="700" text-anchor="middle" fill="${theme.text}" style="animation-delay:${numDelayMs}ms">${escapeXml(m.value)}</text>
        <text x="${x + blockW / 2}" y="328" font-size="17.5" font-weight="400" text-anchor="middle" fill="${theme.secondaryText}">${escapeXml(m.label)}</text>
      `;
    })
    .join('\n');

  const extraCss = `
    .blk { animation: dropBlock 11s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
    .val { animation: popVal 11s ease-in-out infinite; }
    @keyframes dropBlock {
      0%, 100% { opacity: 1; transform: translateY(0); }
      4%, 13% { opacity: 0; transform: translateY(-28px); }
      21% { opacity: 1; transform: translateY(0); }
    }
    @keyframes popVal {
      0%, 100% { opacity: 1; }
      4%, 15% { opacity: 0; }
      23% { opacity: 1; }
    }
  `;

  const badge = data.isSampleData ? renderSampleBadge({ x: 504, y: 20, theme }) : '';
  const followersX = data.isSampleData ? 492 : 602;

  const body = `
    <rect x="26" y="25" width="14" height="14" rx="3.5" fill="${theme.squares[3]}"/>
    <text x="50" y="38" font-size="18.5" font-weight="700" fill="${theme.secondaryText}">${escapeXml(heading)}</text>
    <text x="${followersX}" y="38" font-size="17" font-weight="400" text-anchor="end" fill="${theme.secondaryText}">${escapeXml(followersLabel)}</text>
    ${badge}
    <line x1="26" y1="58" x2="604" y2="58" stroke="${theme.border}" stroke-width="1"/>
    <line x1="46" y1="${baseY}" x2="584" y2="${baseY}" stroke="${theme.border}" stroke-width="1.2"/>
    ${towersSvg}
  `;

  return buildSvgDocument({
    width,
    height,
    title: 'GitHub Stats',
    theme,
    extraCss,
    fontTexts: { 400: text400, 600: text600, 700: text700 },
    body,
  });
}

/* -------------------------------------------------------------------------- */
/* 5. LANGUAGES CARD (630 x 360)                                              */
/* -------------------------------------------------------------------------- */
async function renderLanguagesCard(mode, theme, data) {
  const width = 630;
  const height = 360;
  const heading = 'LANGUAGES';
  const subLabel = '1 square = 1%';
  const slices = computeLanguageGrid(data.languages);

  const palette =
    mode === 'dark'
      ? ['#4493f8', '#f1e05a', '#f0883e', '#a371f7', '#39d353']
      : ['#0969da', '#d4a72c', '#da5b0b', '#8250df', '#2da44e'];

  const cells = [];
  slices.forEach((slice, sIdx) => {
    const color = palette[sIdx % palette.length];
    for (let k = 0; k < slice.pct; k++) {
      cells.push({ color, sliceIdx: sIdx });
    }
  });
  while (cells.length < 100) cells.push({ color: theme.squares[0], sliceIdx: 4 });

  const gx0 = 30;
  const gy0 = 86;
  const pitch = 23.5;
  const sqSize = 19.5;

  const gridSvg = cells
    .slice(0, 100)
    .map((cell, idx) => {
      const r = Math.floor(idx / 10);
      const c = idx % 10;
      const x = (gx0 + c * pitch).toFixed(1);
      const y = (gy0 + r * pitch).toFixed(1);
      const delayMs = idx * 14;
      return `<rect class="sq-pivot lsq" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="3.5" fill="${cell.color}" style="animation-delay:${delayMs}ms"/>`;
    })
    .join('\n');

  let text400 = subLabel;
  let text600 = 'Sample data';
  let text700 = heading;

  const legendSvg = slices
    .map((slice, idx) => {
      const y = 108 + idx * 46;
      const color = palette[idx % palette.length];
      const pctStr = `${slice.pct}%`;
      text400 += slice.name;
      text700 += pctStr;
      const delayMs = idx * 180;
      return `
        <g class="leg" style="animation-delay:${delayMs}ms">
          <rect x="292" y="${y - 16}" width="18" height="18" rx="4" fill="${color}"/>
          <text x="322" y="${y}" font-size="19.5" font-weight="400" fill="${theme.text}">${escapeXml(slice.name)}</text>
          <text x="598" y="${y}" font-size="19.5" font-weight="700" text-anchor="end" fill="${theme.text}">${escapeXml(pctStr)}</text>
          <line x1="292" y1="${y + 15}" x2="598" y2="${y + 15}" stroke="${theme.border}" stroke-width="0.9"/>
        </g>
      `;
    })
    .join('\n');

  const extraCss = `
    .lsq { animation: langPop 12s ease-in-out infinite; }
    .leg { animation: legFade 12s ease-in-out infinite; }
    @keyframes langPop {
      0%, 100% { opacity: 1; transform: scale(1); }
      4%, 13% { opacity: 0.1; transform: scale(0.3); }
      19% { opacity: 1; transform: scale(1.1); }
      22% { opacity: 1; transform: scale(1); }
    }
    @keyframes legFade {
      0%, 100% { opacity: 1; }
      4%, 13% { opacity: 0.15; }
      22% { opacity: 1; }
    }
  `;

  const badge = data.isSampleData ? renderSampleBadge({ x: 504, y: 20, theme }) : '';
  const subX = data.isSampleData ? 492 : 602;

  const body = `
    <rect x="26" y="25" width="14" height="14" rx="3.5" fill="${theme.squares[3]}"/>
    <text x="50" y="38" font-size="18.5" font-weight="700" fill="${theme.secondaryText}">${escapeXml(heading)}</text>
    <text x="${subX}" y="38" font-size="16.5" font-weight="400" text-anchor="end" fill="${theme.secondaryText}">${escapeXml(subLabel)}</text>
    ${badge}
    <line x1="26" y1="58" x2="604" y2="58" stroke="${theme.border}" stroke-width="1"/>
    ${gridSvg}
    ${legendSvg}
  `;

  return buildSvgDocument({
    width,
    height,
    title: 'Top Languages',
    theme,
    extraCss,
    fontTexts: { 400: text400, 600: text600, 700: text700 },
    body,
  });
}

/* -------------------------------------------------------------------------- */
/* 6. STREAK CARD (1280 x 344)                                                */
/* -------------------------------------------------------------------------- */
async function renderStreakCard(mode, theme, data) {
  const width = 1280;
  const height = 344;
  const heading = 'CONTRIBUTIONS & STREAK';
  const streaks = computeStreaks(data.calendar);
  const longestIndex = new Map(streaks.longest.dates.map((d, idx) => [d, idx]));

  const gx0 = 34;
  const gy0 = 110;
  const pitch = 15.4;
  const sqSize = 12.6;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  let text400 = 'LessMore';
  let text600 = 'Sample data';
  let text700 = heading;

  const monthLabels = [];
  let lastMonth = -1;
  streaks.weeks.slice(-53).forEach((w, wIdx) => {
    const first = w.contributionDays?.[0];
    if (!first) return;
    const m = new Date(`${first.date}T00:00:00Z`).getUTCMonth();
    if (m !== lastMonth) {
      lastMonth = m;
      const label = months[m];
      text400 += label;
      monthLabels.push(
        `<text x="${(gx0 + wIdx * pitch).toFixed(1)}" y="${gy0 - 14}" font-size="15.5" font-weight="400" fill="${theme.secondaryText}">${label}</text>`
      );
    }
  });

  const squaresSvg = [];
  streaks.weeks.slice(-53).forEach((w, wIdx) => {
    (w.contributionDays || []).forEach((day, dIdx) => {
      const x = (gx0 + wIdx * pitch).toFixed(1);
      const y = (gy0 + dIdx * pitch).toFixed(1);
      const lvl = levelFromDay(day);
      const fill = theme.squares[lvl];
      const streakOrder = longestIndex.get(day.date);

      if (streakOrder !== undefined) {
        const delayMs = 450 + streakOrder * 34;
        squaresSvg.push(
          `<rect class="sq-pivot strk" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="2.5" fill="${theme.squares[4]}" style="color:${fill};animation-delay:${delayMs}ms"/>`
        );
      } else {
        const delayMs = wIdx * 10;
        squaresSvg.push(
          `<rect class="sq-pivot cal" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="2.5" fill="${fill}" style="animation-delay:${delayMs}ms"/>`
        );
      }
    });
  });

  const legendSquares = theme.squares
    .map((c, i) => `<rect x="${700 + i * 18}" y="254" width="14" height="14" rx="3" fill="${c}"/>`)
    .join('');

  const formatDays = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;

  const panels = [
    {
      title: 'Total Contributions',
      value: `${streaks.totalContributions}`,
      sub: formatDateRange(streaks.firstDate, streaks.lastDate),
      highlight: false,
    },
    {
      title: 'Current Streak',
      value: formatDays(streaks.current.length),
      sub: formatDateRange(streaks.current.startDate, streaks.current.endDate),
      highlight: false,
    },
    {
      title: 'Longest Streak',
      value: formatDays(streaks.longest.length),
      sub: formatDateRange(streaks.longest.startDate, streaks.longest.endDate),
      highlight: true,
    },
  ];

  const panelsSvg = panels
    .map((p, idx) => {
      const y = 76 + idx * 82;
      text400 += p.title + p.sub;
      text700 += p.value;
      const borderCol = p.highlight ? theme.squares[3] : theme.border;
      const valCol = p.highlight ? theme.squares[4] : theme.text;
      return `
        <g>
          <rect x="886" y="${y}" width="360" height="72" rx="10" fill="${theme.surface || theme.squares[0]}" stroke="${borderCol}" stroke-width="1.2"/>
          <text x="904" y="${y + 28}" font-size="16" font-weight="400" fill="${theme.secondaryText}">${escapeXml(p.title)}</text>
          <text x="1228" y="${y + 31}" font-size="25" font-weight="700" text-anchor="end" fill="${valCol}">${escapeXml(p.value)}</text>
          <text x="904" y="${y + 56}" font-size="14.5" font-weight="400" fill="${theme.secondaryText}">${escapeXml(p.sub)}</text>
        </g>
      `;
    })
    .join('\n');

  const extraCss = `
    .cal { animation: calPop 13s ease-in-out infinite; }
    .strk { animation: streakGlow 13s ease-in-out infinite; }
    @keyframes calPop {
      0%, 100% { opacity: 1; transform: scale(1); }
      4%, 11% { opacity: 0.12; transform: scale(0.35); }
      17% { opacity: 1; transform: scale(1); }
    }
    @keyframes streakGlow {
      0%, 100% { fill: ${theme.squares[4]}; opacity: 1; transform: scale(1); }
      4%, 11% { fill: currentColor; opacity: 0.12; transform: scale(0.35); }
      18% { fill: currentColor; opacity: 1; transform: scale(1); }
      25% { fill: ${theme.squares[4]}; opacity: 1; transform: scale(1.22); }
      31% { fill: ${theme.squares[4]}; opacity: 1; transform: scale(1); }
    }
  `;

  const badge = data.isSampleData ? renderSampleBadge({ x: 1148, y: 18, theme }) : '';

  const body = `
    <rect x="34" y="25" width="14" height="14" rx="3.5" fill="${theme.squares[3]}"/>
    <text x="58" y="38" font-size="18.5" font-weight="700" fill="${theme.secondaryText}">${escapeXml(heading)}</text>
    ${badge}
    <line x1="34" y1="58" x2="1246" y2="58" stroke="${theme.border}" stroke-width="1"/>
    ${monthLabels.join('\n')}
    ${squaresSvg.join('\n')}
    <text x="688" y="266" font-size="15.5" font-weight="400" text-anchor="end" fill="${theme.secondaryText}">Less</text>
    ${legendSquares}
    <text x="798" y="266" font-size="15.5" font-weight="400" fill="${theme.secondaryText}">More</text>
    ${panelsSvg}
  `;

  return buildSvgDocument({
    width,
    height,
    title: 'Contributions and Streak',
    theme,
    extraCss,
    fontTexts: { 400: text400, 600: text600, 700: text700 },
    body,
  });
}

/* -------------------------------------------------------------------------- */
/* 7. PROJECTS HEADING (1280 x 78) & PROJECT CARDS (630 x 244)                */
/* -------------------------------------------------------------------------- */
async function renderProjectsHeadingCard(mode, theme, config) {
  const width = 1280;
  const height = 78;
  const heading = 'FEATURED PROJECTS';
  const countStr = `${String(config.projects.length).padStart(2, '0')} REPOSITORIES`;

  const dots = Array.from({ length: 12 }, (_, i) => {
    const shade = theme.squares[1 + (i % 4)];
    return `<rect class="sq-pivot phead" x="${814 + i * 18}" y="32" width="13" height="13" rx="3" fill="${shade}" style="animation-delay:${i * 55}ms"/>`;
  }).join('');

  const extraCss = `
    .phead { animation: pDot 11s ease-in-out infinite; }
    @keyframes pDot {
      0%, 100% { opacity: 1; transform: scale(1); }
      4%, 13% { opacity: 0.15; transform: scale(0.35); }
      20% { opacity: 1; transform: scale(1.1); }
      24% { opacity: 1; transform: scale(1); }
    }
  `;

  const body = `
    <rect x="34" y="32" width="14" height="14" rx="3.5" fill="${theme.squares[3]}"/>
    <text x="58" y="45" font-size="20" font-weight="700" fill="${theme.text}">${escapeXml(heading)}</text>
    ${dots}
    <text x="1246" y="45" font-size="18" font-weight="400" text-anchor="end" fill="${theme.secondaryText}">${escapeXml(countStr)}</text>
  `;

  return buildSvgDocument({
    width,
    height,
    title: 'Featured Projects',
    theme,
    extraCss,
    fontTexts: { 400: countStr, 700: heading },
    body,
  });
}

const LANG_COLORS_DARK = {
  Python: '#4493f8',
  JavaScript: '#f1e05a',
  Jupyter: '#f0883e',
  Bash: '#39d353',
  Shell: '#39d353',
  C: '#8b949e',
  HTML: '#e34c26',
  CSS: '#a371f7',
};

const LANG_COLORS_LIGHT = {
  Python: '#0969da',
  JavaScript: '#d4a72c',
  Jupyter: '#da5b0b',
  Bash: '#1a7f37',
  Shell: '#1a7f37',
  C: '#555555',
  HTML: '#e34c26',
  CSS: '#663399',
};

async function renderProjectCard(mode, theme, project, index) {
  const width = 630;
  const height = 244;
  const lines = wrapText(project.description, 49, 2);
  const langDotColor =
    (mode === 'dark' ? LANG_COLORS_DARK : LANG_COLORS_LIGHT)[project.language] || theme.squares[4];

  let text400 = `${project.language} ${lines.join(' ')} ${project.tags.join(' ')} ↗`;
  let text700 = project.name;

  let tagX = 602;
  const tagsSvg = [...project.tags]
    .reverse()
    .map((tag) => {
      const w = Math.max(54, Math.round(tag.length * 9.2 + 22));
      tagX -= w;
      const curX = tagX;
      tagX -= 8;
      return `
        <rect x="${curX}" y="172" width="${w}" height="29" rx="6" fill="${theme.surface || theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
        <text x="${curX + w / 2}" y="191" font-size="14.5" font-weight="400" text-anchor="middle" fill="${theme.secondaryText}">${escapeXml(tag)}</text>
      `;
    })
    .reverse()
    .join('\n');

  const strip = Array.from({ length: 10 }, (_, i) => {
    const shade = theme.squares[1 + ((i + index) % 4)];
    return `<rect class="sq-pivot prj" x="${28 + i * 16}" y="218" width="11" height="7" rx="1.8" fill="${shade}" style="animation-delay:${i * 55 + index * 90}ms"/>`;
  }).join('');

  const extraCss = `
    .prj { animation: prjPop 11s ease-in-out infinite; }
    .prj-body { animation: prjFade 11s ease-in-out infinite; }
    @keyframes prjPop {
      0%, 100% { opacity: 1; transform: scale(1); }
      4%, 13% { opacity: 0.12; transform: scale(0.35); }
      20% { opacity: 1; transform: scale(1.12); }
      24% { opacity: 1; transform: scale(1); }
    }
    @keyframes prjFade {
      0%, 100% { opacity: 1; }
      4%, 12% { opacity: 0.2; }
      20% { opacity: 1; }
    }
  `;

  const body = `
    <g class="prj-body">
      <rect x="28" y="28" width="16" height="16" rx="4" fill="${theme.squares[3]}"/>
      <text x="54" y="43" font-size="24" font-weight="700" fill="${theme.accent || theme.text}">${escapeXml(project.name)}</text>
      <rect x="570" y="21" width="32" height="32" rx="7" fill="${theme.surface || theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
      <text x="586" y="43" font-size="18" font-weight="400" text-anchor="middle" fill="${theme.accent || theme.squares[4]}">↗</text>

      <text x="28" y="88" font-size="17.5" font-weight="400" fill="${theme.secondaryText}">${escapeXml(lines[0] || '')}</text>
      <text x="28" y="114" font-size="17.5" font-weight="400" fill="${theme.secondaryText}">${escapeXml(lines[1] || '')}</text>

      <line x1="28" y1="150" x2="602" y2="150" stroke="${theme.border}" stroke-width="1"/>
      <rect x="28" y="180" width="13" height="13" rx="3" fill="${langDotColor}"/>
      <text x="48" y="192" font-size="17" font-weight="400" fill="${theme.text}">${escapeXml(project.language)}</text>
      ${tagsSvg}
    </g>
    ${strip}
  `;

  return buildSvgDocument({
    width,
    height,
    title: `${project.name} — ${project.description}`,
    theme,
    extraCss,
    fontTexts: { 400: text400, 700: text700 },
    body,
  });
}

/* -------------------------------------------------------------------------- */
/* 8. LINK BUTTON CARD (295 x 92)                                             */
/* -------------------------------------------------------------------------- */
async function renderLinkCard(mode, theme, link, index) {
  const width = 295;
  const height = 92;
  const iconColor = theme.text;

  const dots = Array.from({ length: 4 }, (_, i) => {
    const shade = theme.squares[1 + i];
    return `<rect class="sq-pivot ldot" x="270" y="${18 + i * 15}" width="10" height="10" rx="2.5" fill="${shade}" style="animation-delay:${i * 75 + index * 90}ms"/>`;
  }).join('');

  const extraCss = `
    .ldot { animation: ldotPop 10.5s ease-in-out infinite; }
    @keyframes ldotPop {
      0%, 100% { opacity: 1; transform: scale(1); }
      4%, 14% { opacity: 0.12; transform: scale(0.35); }
      21% { opacity: 1; transform: scale(1.12); }
      25% { opacity: 1; transform: scale(1); }
    }
  `;

  const body = `
    <rect x="14" y="21" width="50" height="50" rx="10" fill="${theme.surface || theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
    ${renderIcon(link.icon, { x: 26, y: 33, size: 26, color: iconColor })}
    <text x="76" y="42" font-size="20" font-weight="700" fill="${theme.text}">${escapeXml(link.label)}</text>
    <text x="76" y="66" font-size="14" font-weight="400" fill="${theme.secondaryText}">${escapeXml(link.handle)}</text>
    ${dots}
  `;

  return buildSvgDocument({
    width,
    height,
    title: `${link.label} — ${link.handle}`,
    theme,
    extraCss,
    fontTexts: { 400: link.handle, 700: link.label },
    body,
  });
}

/* -------------------------------------------------------------------------- */
/* 9. FOOTER CARD (1280 x 104)                                                */
/* -------------------------------------------------------------------------- */
async function renderFooterCard(mode, theme) {
  const width = 1280;
  const height = 104;
  const leftCmd = '$ git push origin main';
  const rightMsg = 'Everything up-to-date';
  const totalSquares = 21;
  const startX = 394;
  const pitch = 24;

  const barSquares = Array.from({ length: totalSquares }, (_, i) => {
    const shade = theme.squares[1 + Math.floor((i / (totalSquares - 1)) * 3.2)];
    const delayMs = i * 55;
    return `<rect class="sq-pivot fsq" x="${startX + i * pitch}" y="43" width="18" height="18" rx="4" fill="${shade}" style="animation-delay:${delayMs}ms"/>`;
  }).join('');

  const extraCss = `
    .fsq { animation: footFill 11s ease-in-out infinite; }
    .fstatus { animation: footDone 11s ease-in-out infinite; }
    @keyframes footFill {
      0%, 100% { opacity: 1; transform: scale(1); }
      4%, 13% { opacity: 0.12; transform: scale(0.35); }
      19% { opacity: 1; transform: scale(1.1); }
      22% { opacity: 1; transform: scale(1); }
    }
    @keyframes footDone {
      0%, 100% { opacity: 1; }
      4%, 24% { opacity: 0.12; }
      31% { opacity: 1; }
    }
  `;

  const body = `
    <rect x="34" y="45" width="14" height="14" rx="3.5" fill="${theme.squares[3]}"/>
    <text x="60" y="59" font-size="20" font-weight="700" fill="${theme.text}">${escapeXml(leftCmd)}</text>
    ${barSquares}
    <text class="fstatus" x="1246" y="59" font-size="19.5" font-weight="600" text-anchor="end" fill="${theme.squares[4]}">${escapeXml(rightMsg)}</text>
  `;

  return buildSvgDocument({
    width,
    height,
    title: 'git push origin main — Everything up-to-date',
    theme,
    extraCss,
    fontTexts: { 600: rightMsg, 700: leftCmd },
    body,
  });
}

/* -------------------------------------------------------------------------- */
/* README GENERATOR                                                           */
/* -------------------------------------------------------------------------- */
function pictureTag({ base, alt, width }) {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${base}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="profile/cards/${base}-light.svg"><img alt="${escapeXml(alt)}" src="profile/cards/${base}-light.svg" width="${width}"></picture>`;
}

function generateReadme(config) {
  const header = pictureTag({
    base: 'header',
    alt: `${config.shortName} — ${config.role} (${config.location})`,
    width: '100%',
  });
  const about = pictureTag({
    base: 'about',
    alt: `About ${config.shortName} as git log commit history`,
    width: '100%',
  });
  const stack = pictureTag({
    base: 'stack',
    alt: `Tech stack: ${config.stack.map((s) => s.name).join(', ')}`,
    width: '100%',
  });
  const stats = pictureTag({
    base: 'stats',
    alt: `GitHub stats for @${config.username}`,
    width: '49%',
  });
  const languages = pictureTag({
    base: 'languages',
    alt: `Top programming languages for @${config.username}`,
    width: '49%',
  });
  const streak = pictureTag({
    base: 'streak',
    alt: `Contribution graph and streak stats for @${config.username}`,
    width: '100%',
  });
  const projectsHeading = pictureTag({
    base: 'projects-heading',
    alt: 'Featured Projects',
    width: '100%',
  });

  const projectTag = (p, idx) =>
    `<a href="${escapeXml(p.url)}">${pictureTag({
      base: `project-${idx + 1}`,
      alt: `${p.name}: ${p.description}`,
      width: '49%',
    })}</a>`;

  const linkTag = (l, idx) =>
    `<a href="${escapeXml(l.url)}">${pictureTag({
      base: `link-${idx + 1}`,
      alt: `${l.label}: ${l.handle}`,
      width: '23%',
    })}</a>`;

  const footer = pictureTag({
    base: 'footer',
    alt: 'git push origin main — Everything up-to-date',
    width: '100%',
  });

  return `<p align="center">
${header}
</p>

<p align="center">
${about}
</p>

<p align="center">
${stack}
</p>

<p align="center">
${stats}
${languages}
</p>

<p align="center">
${streak}
</p>

<p align="center">
${projectsHeading}
</p>

<p align="center">
${projectTag(config.projects[0], 0)}
${projectTag(config.projects[1], 1)}
</p>

<p align="center">
${projectTag(config.projects[2], 2)}
${projectTag(config.projects[3], 3)}
</p>

<p align="center">
${config.links.slice(0, 4).map((l, i) => linkTag(l, i)).join('\n')}
</p>

<p align="center">
${footer}
</p>
`;
}

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const data = await loadProfileData(__dirname, config);
  const photoGrid = await processPhotoGrid(ROOT, config);

  await fs.mkdir(CARDS_DIR, { recursive: true });

  const jobs = [];
  for (const mode of ['light', 'dark']) {
    const theme = config.theme[mode];
    jobs.push(['header-' + mode + '.svg', () => renderHeaderCard(mode, theme, config, photoGrid)]);
    jobs.push(['about-' + mode + '.svg', () => renderAboutCard(mode, theme, config)]);
    jobs.push(['stack-' + mode + '.svg', () => renderStackCard(mode, theme, config)]);
    jobs.push(['stats-' + mode + '.svg', () => renderStatsCard(mode, theme, data)]);
    jobs.push(['languages-' + mode + '.svg', () => renderLanguagesCard(mode, theme, data)]);
    jobs.push(['streak-' + mode + '.svg', () => renderStreakCard(mode, theme, data)]);
    jobs.push(['projects-heading-' + mode + '.svg', () => renderProjectsHeadingCard(mode, theme, config)]);

    config.projects.slice(0, 4).forEach((proj, idx) => {
      jobs.push([`project-${idx + 1}-${mode}.svg`, () => renderProjectCard(mode, theme, proj, idx)]);
    });

    config.links.slice(0, 4).forEach((link, idx) => {
      jobs.push([`link-${idx + 1}-${mode}.svg`, () => renderLinkCard(mode, theme, link, idx)]);
    });

    jobs.push(['footer-' + mode + '.svg', () => renderFooterCard(mode, theme)]);
  }

  for (const [filename, renderFn] of jobs) {
    const svg = await renderFn();
    await fs.writeFile(path.join(CARDS_DIR, filename), svg, 'utf8');
  }

  const readme = generateReadme(config);
  await fs.writeFile(README_PATH, readme, 'utf8');

  console.log(
    `Rendered ${jobs.length} SVG cards (${data.isSampleData ? 'sample data' : 'live GitHub data'}) and updated README.md`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
