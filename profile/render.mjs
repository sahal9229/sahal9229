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

  // Left: high-res NxN face mosaic (default 64x64)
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

  const faceRects = photoGrid.cells
    .map(({ row, col, level }) => {
      const x = (faceX0 + col * facePitch).toFixed(1);
      const y = (faceY0 + row * facePitch).toFixed(1);
      const fill = photoGrid.getColor(level, mode) || theme.squares[0];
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
  const gridY0 = 44;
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
    <g transform="translate(418, 341)">
      <rect x="0" y="0" width="14" height="14" rx="3" fill="${theme.squares[3]}"/>
      <rect x="4" y="4" width="6" height="6" rx="1.5" fill="${theme.card}"/>
    </g>
  `;

  const accentBar = Array.from({ length: 8 }, (_, i) => {
    const fill = theme.squares[Math.min(4, Math.floor(i / 2) + 1)];
    return `<rect class="sq-pivot px" x="${1118 + i * 16}" y="342" width="12" height="12" rx="2.5" fill="${fill}" style="animation-delay:${i * 60}ms"/>`;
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
    <rect x="26" y="29" width="363" height="363" rx="10" fill="${theme.card}" stroke="${theme.border}" stroke-width="1"/>
    ${faceRects}
    ${nameSquares.join('\n')}
    <line x1="418" y1="278" x2="1244" y2="278" stroke="${theme.border}" stroke-width="1"/>
    <text x="418" y="316" font-size="19.5" font-weight="700" fill="${theme.text}">${escapeXml(roleText)}</text>
    ${locationPin}
    <text x="441" y="353" font-size="14.5" font-weight="400" fill="${theme.secondaryText}">${escapeXml(metaText)}</text>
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
/* 2. ABOUT CARD (1280 x 260)                                                 */
/* -------------------------------------------------------------------------- */
async function renderAboutCard(mode, theme, config) {
  const width = 1280;
  const height = 260;
  const heading = 'ABOUT  //  git log --graph --oneline';
  const commits = config.about.slice(0, 4);

  const lineStartY = 82;
  const rowGap = 44;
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
      const msgX = isHead ? 286 : 158;
      const delayMs = idx * 240;

      text400 += `${hash} ${c.message} ${c.date} `;
      if (isHead) text700 += headLabel;

      const nodeFill = isHead ? theme.squares[4] : theme.squares[2];
      const nodeRing = isHead
        ? `<rect class="sq-pivot cnode" x="39" y="${y - 9}" width="18" height="18" rx="4" fill="none" stroke="${theme.squares[3]}" stroke-width="1.5" style="animation-delay:${delayMs}ms"/>`
        : '';

      return `
        ${nodeRing}
        <rect class="sq-pivot cnode" x="42" y="${y - 6}" width="12" height="12" rx="3" fill="${nodeFill}" style="animation-delay:${delayMs}ms"/>
        <g class="crow" style="animation-delay:${delayMs}ms">
          <text x="78" y="${y + 5}" font-size="14" font-weight="400" fill="${theme.squares[3]}">${escapeXml(hash)}</text>
          ${isHead ? `<text x="152" y="${y + 5}" font-size="13.5" font-weight="700" fill="${theme.squares[4]}">${escapeXml(headLabel)}</text>` : ''}
          <text x="${msgX}" y="${y + 5}" font-size="14.5" font-weight="400" fill="${theme.text}">${escapeXml(c.message)}</text>
          <text x="1244" y="${y + 5}" font-size="13.5" font-weight="400" text-anchor="end" fill="${theme.secondaryText}">${escapeXml(c.date)}</text>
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
    <rect x="34" y="25" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text x="56" y="36" font-size="13.5" font-weight="700" fill="${theme.secondaryText}">${escapeXml(heading)}</text>
    <line x1="34" y1="52" x2="1246" y2="52" stroke="${theme.border}" stroke-width="1"/>
    <line class="bline" x1="48" y1="${lineStartY}" x2="48" y2="${lineEndY}" stroke="${theme.squares[2]}" stroke-width="2.5" stroke-linecap="round"/>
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
/* 3. STACK CARD (1280 x 366)                                                 */
/* -------------------------------------------------------------------------- */
async function renderStackCard(mode, theme, config) {
  const width = 1280;
  const height = 366;
  const tools = config.stack.slice(0, 16);
  const heading = `TECH STACK  //  ${tools.length} tools`;

  const cols = 8;
  const tileSize = 132;
  const gap = 18;
  const x0 = 49;
  const y0 = 68;
  const iconColor = mode === 'dark' ? theme.text : theme.squares[4];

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
          <rect x="${x}" y="${y}" width="${tileSize}" height="${tileSize}" rx="10" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
          <rect x="${x + tileSize - 16}" y="${y + 10}" width="6" height="6" rx="1.5" fill="${theme.squares[2]}"/>
          ${renderIcon(tool.icon, { x: x + 44, y: y + 28, size: 44, color: iconColor })}
          <text x="${x + tileSize / 2}" y="${y + 106}" font-size="13" font-weight="600" text-anchor="middle" fill="${theme.text}">${escapeXml(tool.name)}</text>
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
    <rect x="34" y="25" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text x="56" y="36" font-size="13.5" font-weight="700" fill="${theme.secondaryText}">${escapeXml(heading)}</text>
    <line x1="34" y1="52" x2="1246" y2="52" stroke="${theme.border}" stroke-width="1"/>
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
/* 4. STATS CARD (630 x 340)                                                  */
/* -------------------------------------------------------------------------- */
async function renderStatsCard(mode, theme, data) {
  const width = 630;
  const height = 340;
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
  const baseY = 278;
  const blockW = 54;
  const blockH = 16;
  const blockGap = 4;
  const colPitch = 108;
  const x0 = 69;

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

      const topY = baseY - blocks * (blockH + blockGap) - 10;
      const numDelayMs = colIdx * 110 + blocks * 55 + 80;

      return `
        ${rects.join('\n')}
        <text class="val" x="${x + blockW / 2}" y="${topY}" font-size="14.5" font-weight="700" text-anchor="middle" fill="${theme.text}" style="animation-delay:${numDelayMs}ms">${escapeXml(m.value)}</text>
        <text x="${x + blockW / 2}" y="304" font-size="12.5" font-weight="400" text-anchor="middle" fill="${theme.secondaryText}">${escapeXml(m.label)}</text>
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
  const followersX = data.isSampleData ? 492 : 600;

  const body = `
    <rect x="26" y="25" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text x="48" y="36" font-size="13.5" font-weight="700" fill="${theme.secondaryText}">${escapeXml(heading)}</text>
    <text x="${followersX}" y="36" font-size="12" font-weight="400" text-anchor="end" fill="${theme.secondaryText}">${escapeXml(followersLabel)}</text>
    ${badge}
    <line x1="26" y1="54" x2="604" y2="54" stroke="${theme.border}" stroke-width="1"/>
    <line x1="48" y1="${baseY}" x2="582" y2="${baseY}" stroke="${theme.border}" stroke-width="1.2"/>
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
/* 5. LANGUAGES CARD (630 x 340)                                              */
/* -------------------------------------------------------------------------- */
async function renderLanguagesCard(mode, theme, data) {
  const width = 630;
  const height = 340;
  const heading = 'LANGUAGES';
  const subLabel = '1 square = 1%';
  const slices = computeLanguageGrid(data.languages);

  const palette = [
    theme.squares[4],
    theme.squares[3],
    theme.squares[2],
    theme.squares[1],
    theme.secondaryText,
  ];

  // Expand 100 cells
  const cells = [];
  slices.forEach((slice, sIdx) => {
    const color = palette[sIdx % palette.length];
    for (let k = 0; k < slice.pct; k++) {
      cells.push({ color, sliceIdx: sIdx });
    }
  });
  while (cells.length < 100) cells.push({ color: theme.squares[0], sliceIdx: 4 });

  const gx0 = 32;
  const gy0 = 78;
  const pitch = 22.5;
  const sqSize = 18.5;

  const gridSvg = cells
    .slice(0, 100)
    .map((cell, idx) => {
      const r = Math.floor(idx / 10);
      const c = idx % 10;
      const x = (gx0 + c * pitch).toFixed(1);
      const y = (gy0 + r * pitch).toFixed(1);
      const delayMs = idx * 14;
      return `<rect class="sq-pivot lsq" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="3" fill="${cell.color}" style="animation-delay:${delayMs}ms"/>`;
    })
    .join('\n');

  let text400 = subLabel;
  let text600 = 'Sample data';
  let text700 = heading;

  const legendSvg = slices
    .map((slice, idx) => {
      const y = 96 + idx * 42;
      const color = palette[idx % palette.length];
      const pctStr = `${slice.pct}%`;
      text400 += slice.name;
      text700 += pctStr;
      const delayMs = idx * 180;
      return `
        <g class="leg" style="animation-delay:${delayMs}ms">
          <rect x="290" y="${y - 13}" width="16" height="16" rx="3.5" fill="${color}"/>
          <text x="318" y="${y}" font-size="14" font-weight="400" fill="${theme.text}">${escapeXml(slice.name)}</text>
          <text x="592" y="${y}" font-size="14" font-weight="700" text-anchor="end" fill="${theme.text}">${escapeXml(pctStr)}</text>
          <line x1="290" y1="${y + 14}" x2="592" y2="${y + 14}" stroke="${theme.border}" stroke-width="0.8"/>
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
  const subX = data.isSampleData ? 492 : 600;

  const body = `
    <rect x="26" y="25" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text x="48" y="36" font-size="13.5" font-weight="700" fill="${theme.secondaryText}">${escapeXml(heading)}</text>
    <text x="${subX}" y="36" font-size="12" font-weight="400" text-anchor="end" fill="${theme.secondaryText}">${escapeXml(subLabel)}</text>
    ${badge}
    <line x1="26" y1="54" x2="604" y2="54" stroke="${theme.border}" stroke-width="1"/>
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
/* 6. STREAK CARD (1280 x 310)                                                */
/* -------------------------------------------------------------------------- */
async function renderStreakCard(mode, theme, data) {
  const width = 1280;
  const height = 310;
  const heading = 'CONTRIBUTIONS & STREAK';
  const streaks = computeStreaks(data.calendar);
  const longestIndex = new Map(streaks.longest.dates.map((d, idx) => [d, idx]));

  const gx0 = 34;
  const gy0 = 96;
  const pitch = 16;
  const sqSize = 13;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  let text400 = 'MonWedFriLessMore';
  let text600 = 'Sample data';
  let text700 = heading;

  // Month labels above weeks where month changes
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
        `<text x="${gx0 + wIdx * pitch}" y="${gy0 - 12}" font-size="11" font-weight="400" fill="${theme.secondaryText}">${label}</text>`
      );
    }
  });

  const squaresSvg = [];
  streaks.weeks.slice(-53).forEach((w, wIdx) => {
    (w.contributionDays || []).forEach((day, dIdx) => {
      const x = gx0 + wIdx * pitch;
      const y = gy0 + dIdx * pitch;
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

  // Legend below graph
  const legendSquares = theme.squares
    .map((c, i) => `<rect x="${756 + i * 16}" y="232" width="12" height="12" rx="2.5" fill="${c}"/>`)
    .join('');

  const formatDays = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;

  // Right-side 3 stat cards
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
      const y = 72 + idx * 72;
      text400 += p.title + p.sub;
      text700 += p.value;
      const borderCol = p.highlight ? theme.squares[3] : theme.border;
      const valCol = p.highlight ? theme.squares[4] : theme.text;
      return `
        <g>
          <rect x="912" y="${y}" width="334" height="62" rx="9" fill="${theme.squares[0]}" stroke="${borderCol}" stroke-width="1.1"/>
          <text x="928" y="${y + 24}" font-size="11.5" font-weight="400" fill="${theme.secondaryText}">${escapeXml(p.title)}</text>
          <text x="928" y="${y + 47}" font-size="11" font-weight="400" fill="${theme.secondaryText}">${escapeXml(p.sub)}</text>
          <text x="1230" y="${y + 40}" font-size="20" font-weight="700" text-anchor="end" fill="${valCol}">${escapeXml(p.value)}</text>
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
    <rect x="34" y="24" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text x="56" y="35" font-size="13.5" font-weight="700" fill="${theme.secondaryText}">${escapeXml(heading)}</text>
    ${badge}
    <line x1="34" y1="52" x2="1246" y2="52" stroke="${theme.border}" stroke-width="1"/>
    ${monthLabels.join('\n')}
    ${squaresSvg.join('\n')}
    <text x="720" y="242" font-size="11" font-weight="400" fill="${theme.secondaryText}">Less</text>
    ${legendSquares}
    <text x="842" y="242" font-size="11" font-weight="400" fill="${theme.secondaryText}">More</text>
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
/* 7. PROJECTS HEADING (1280 x 72) & PROJECT CARDS (630 x 214)                */
/* -------------------------------------------------------------------------- */
async function renderProjectsHeadingCard(mode, theme, config) {
  const width = 1280;
  const height = 72;
  const heading = 'FEATURED PROJECTS';
  const countStr = `${String(config.projects.length).padStart(2, '0')} REPOSITORIES`;

  const dots = Array.from({ length: 12 }, (_, i) => {
    const shade = theme.squares[1 + (i % 4)];
    return `<rect class="sq-pivot phead" x="${880 + i * 16}" y="30" width="11" height="11" rx="2.5" fill="${shade}" style="animation-delay:${i * 55}ms"/>`;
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
    <rect x="34" y="30" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text x="56" y="41" font-size="14" font-weight="700" fill="${theme.text}">${escapeXml(heading)}</text>
    ${dots}
    <text x="1246" y="41" font-size="12.5" font-weight="400" text-anchor="end" fill="${theme.secondaryText}">${escapeXml(countStr)}</text>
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

async function renderProjectCard(mode, theme, project, index) {
  const width = 630;
  const height = 214;
  const lines = wrapText(project.description, 56, 2);

  let text400 = `${project.language} ${lines.join(' ')} ${project.tags.join(' ')} ↗`;
  let text700 = project.name;

  // Tag pills positioned dynamically on bottom right
  let tagX = 602;
  const tagsSvg = [...project.tags]
    .reverse()
    .map((tag, i) => {
      const w = Math.max(48, tag.length * 7.8 + 18);
      tagX -= w;
      const curX = tagX;
      tagX -= 8;
      return `
        <rect x="${curX}" y="158" width="${w}" height="24" rx="5" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
        <text x="${curX + w / 2}" y="174" font-size="11" font-weight="400" text-anchor="middle" fill="${theme.secondaryText}">${escapeXml(tag)}</text>
      `;
    })
    .reverse()
    .join('\n');

  const strip = Array.from({ length: 10 }, (_, i) => {
    const shade = theme.squares[1 + ((i + index) % 4)];
    return `<rect class="sq-pivot prj" x="${28 + i * 14}" y="194" width="10" height="6" rx="1.5" fill="${shade}" style="animation-delay:${i * 55 + index * 90}ms"/>`;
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
      <rect x="28" y="26" width="14" height="14" rx="3.5" fill="${theme.squares[3]}"/>
      <text x="52" y="38" font-size="18.5" font-weight="700" fill="${theme.text}">${escapeXml(project.name)}</text>
      <rect x="574" y="20" width="28" height="28" rx="6" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
      <text x="588" y="39" font-size="14" font-weight="400" text-anchor="middle" fill="${theme.squares[4]}">↗</text>

      <text x="28" y="78" font-size="13.5" font-weight="400" fill="${theme.secondaryText}">${escapeXml(lines[0] || '')}</text>
      <text x="28" y="100" font-size="13.5" font-weight="400" fill="${theme.secondaryText}">${escapeXml(lines[1] || '')}</text>

      <line x1="28" y1="136" x2="602" y2="136" stroke="${theme.border}" stroke-width="1"/>
      <rect x="28" y="164" width="11" height="11" rx="2.5" fill="${theme.squares[4]}"/>
      <text x="46" y="174" font-size="12.5" font-weight="400" fill="${theme.text}">${escapeXml(project.language)}</text>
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
/* 8. LINK BUTTON CARD (295 x 84)                                             */
/* -------------------------------------------------------------------------- */
async function renderLinkCard(mode, theme, link, index) {
  const width = 295;
  const height = 84;
  const iconColor = mode === 'dark' ? theme.text : theme.squares[4];

  const dots = Array.from({ length: 4 }, (_, i) => {
    const shade = theme.squares[1 + i];
    return `<rect class="sq-pivot ldot" x="268" y="${16 + i * 14}" width="10" height="10" rx="2.5" fill="${shade}" style="animation-delay:${i * 75 + index * 90}ms"/>`;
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
    <rect x="16" y="18" width="48" height="48" rx="9" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
    ${renderIcon(link.icon, { x: 27, y: 29, size: 26, color: iconColor })}
    <text x="78" y="38" font-size="15.5" font-weight="700" fill="${theme.text}">${escapeXml(link.label)}</text>
    <text x="78" y="59" font-size="11.5" font-weight="400" fill="${theme.secondaryText}">${escapeXml(link.handle)}</text>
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
/* 9. FOOTER CARD (1280 x 96)                                                 */
/* -------------------------------------------------------------------------- */
async function renderFooterCard(mode, theme) {
  const width = 1280;
  const height = 96;
  const leftCmd = '$ git push origin main';
  const rightMsg = 'Everything up-to-date';
  const totalSquares = 24;
  const startX = 330;
  const pitch = 24;

  const barSquares = Array.from({ length: totalSquares }, (_, i) => {
    const shade = theme.squares[1 + Math.floor((i / (totalSquares - 1)) * 3.2)];
    const delayMs = i * 55;
    return `<rect class="sq-pivot fsq" x="${startX + i * pitch}" y="39" width="18" height="18" rx="4" fill="${shade}" style="animation-delay:${delayMs}ms"/>`;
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
    <rect x="34" y="42" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <text x="58" y="53" font-size="15" font-weight="700" fill="${theme.text}">${escapeXml(leftCmd)}</text>
    ${barSquares}
    <text class="fstatus" x="1246" y="53" font-size="14.5" font-weight="600" text-anchor="end" fill="${theme.squares[4]}">${escapeXml(rightMsg)}</text>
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
