import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAvatarDataUri } from './lib/photo.mjs';
import { renderIcon, getLanguageMeta } from './lib/icons.mjs';
import {
  loadProfileData,
  computeStreaks,
  computeTopLanguages,
  levelFromDay,
} from './lib/data.mjs';
import { buildSvgDocument, escapeXml, wrapText } from './lib/svg.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const CARDS_DIR = path.join(__dirname, 'cards');
const README_PATH = path.join(ROOT, 'README.md');

function truncate(str, max) {
  const s = String(str ?? '').trim();
  if (s.length <= max) return s;
  return s.slice(0, max - 1).trimEnd() + '…';
}

function hexToRgba(hex, alpha) {
  const clean = String(hex || '#38bdf8').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = parseInt(full, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

function renderStarIcon({ cx, cy, r = 8, color }) {
  const points = [];
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.44;
    const angle = (-90 + i * 36) * (Math.PI / 180);
    points.push(`${(cx + Math.cos(angle) * rad).toFixed(2)},${(cy + Math.sin(angle) * rad).toFixed(2)}`);
  }
  return `<polygon points="${points.join(' ')}" fill="${color}"/>`;
}

function getDisplayName(data, config) {
  return data.profile?.name || config.displayName || config.username;
}

function getDisplayBio(data, config) {
  const raw = (data.profile?.bio || config.role || '').trim();
  return raw.endsWith('.') ? raw : raw ? `${raw}.` : '';
}

function getTopRepos(data) {
  return (data.topRepos || []).slice(0, 6);
}

/* -------------------------------------------------------------------------- */
/* 1. SIGNAL RUN HERO CARD (1280 x 564)                                       */
/* -------------------------------------------------------------------------- */
async function renderSignalRunCard(mode, theme, config, data, streaks, topLangs, shipAvatarUri) {
  const width = 1280;
  const height = 564;

  const titleLeft = `SIGNAL RUN · @${config.username.toUpperCase()}`;
  const scoreRight = `HI-SCORE ${streaks.totalContributions}`;
  const yearLabel = new Date().getUTCFullYear().toString();
  const repoCount = String(data.stats?.repos ?? 0);
  const bestStreakVal = `${streaks.longest.length} ${streaks.longest.length === 1 ? 'DAY' : 'DAYS'}`;
  const langCount = String(topLangs.length);
  const footerLeft = config.heroFooter || 'the ship flies my real contribution grid and eats every busy day';
  const footerRight = 'signal-run';

  // Contribution grid (52 weeks x 7 days), centered inside 1204x174 playfield
  const weeks = streaks.weeks.slice(-52);
  const gx0 = 46;
  const gy0 = 78;
  const pitch = 22.92;
  const sqSize = 18.8;
  const cellRects = [];

  weeks.forEach((week, wIdx) => {
    const days = week.contributionDays || [];
    days.forEach((day, dIdx) => {
      const x = (gx0 + wIdx * pitch).toFixed(1);
      const y = (gy0 + dIdx * pitch).toFixed(1);
      const lvl = levelFromDay(day);
      const fill = theme.squares[lvl];
      if (lvl > 0) {
        const delayMs = wIdx * 120 + dIdx * 30;
        const glowAttr = mode === 'dark' && lvl >= 3 ? ` opacity="0.96"` : '';
        cellRects.push(
          `<rect class="sq-pivot cell-eat" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="3.2" fill="${fill}"${glowAttr} style="animation-delay:${delayMs}ms"/>`
        );
      } else {
        cellRects.push(
          `<rect x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="3.2" fill="${fill}"/>`
        );
      }
    });
  });

  // Ship sprite with pilot avatar in cockpit
  const clipId = `ship-pilot-clip-${mode}`;
  const hullGradId = `ship-hull-${mode}`;
  const glowGradId = `ship-glow-${mode}`;

  const shipSvg = `
    <g class="ship-flight">
      <!-- Soft radial aura behind ship -->
      <circle cx="0" cy="0" r="44" fill="url(#${glowGradId})"/>
      <!-- Twin cyan thruster trails -->
      <line class="thruster" x1="-92" y1="-6" x2="-38" y2="-6" stroke="${theme.accent}" stroke-width="3.5" stroke-linecap="round" opacity="0.85"/>
      <line class="thruster" x1="-76" y1="7" x2="-34" y2="7" stroke="#818cf8" stroke-width="2.5" stroke-linecap="round" opacity="0.72"/>
      <!-- Sleek delta hull pointing right -->
      <path d="M-38,-22 L38,0 L-38,22 L-24,0 Z" fill="url(#${hullGradId})" stroke="${mode === 'dark' ? '#e0f2fe' : '#0284c7'}" stroke-width="1.4" stroke-linejoin="round"/>
      <!-- Circular avatar cockpit -->
      <circle cx="0" cy="0" r="24" fill="${theme.card}" stroke="${theme.accent}" stroke-width="2.4"/>
      <image href="${shipAvatarUri}" x="-22" y="-22" width="44" height="44" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clipId})"/>
      <circle cx="0" cy="0" r="22" fill="none" stroke="${mode === 'dark' ? '#ffffff' : '#0f172a'}" stroke-opacity="0.45" stroke-width="1"/>
      <!-- Nose beacon spark -->
      <circle cx="40" cy="0" r="3.4" fill="${theme.amber}"/>
    </g>
  `;

  // 4 Stat Tiles
  const statTiles = [
    { label: 'LEVEL', value: yearLabel, highlight: true },
    { label: 'REPOSITORIES', value: repoCount, highlight: false },
    { label: 'BEST STREAK', value: bestStreakVal, highlight: false },
    { label: 'LANGUAGES', value: langCount, highlight: false },
  ];
  const tileW = 282;
  const tileH = 108;
  const tileGap = 20;
  const tileY = 278;

  const tilesSvg = statTiles
    .map((t, i) => {
      const tx = 46 + i * (tileW + tileGap);
      const borderCol = t.highlight
        ? mode === 'dark' ? '#2563eb' : '#3b82f6'
        : theme.border;
      const fillCol = t.highlight
        ? mode === 'dark' ? '#071226' : '#eff6ff'
        : theme.surface;
      return `
        <g>
          <rect x="${tx}" y="${tileY}" width="${tileW}" height="${tileH}" rx="18" fill="${fillCol}" stroke="${borderCol}" stroke-width="1.4"/>
          <text x="${tx + 24}" y="${tileY + 42}" font-size="13.5" font-weight="600" letter-spacing="1.2" fill="${t.highlight ? theme.accent : theme.muted}">${escapeXml(t.label)}</text>
          <text x="${tx + 24}" y="${tileY + 84}" font-size="34" font-weight="700" fill="${theme.text}">${escapeXml(t.value)}</text>
        </g>
      `;
    })
    .join('\n');

  // Power-ups pill strip (top 4 languages)
  const pillLangs = topLangs.slice(0, 4);
  const pillY = 420;
  const pillH = 48;
  const pillW = 242;
  const pillGap = 18;
  const pillX0 = 212;

  const pillsSvg = pillLangs
    .map((lang, i) => {
      const px = pillX0 + i * (pillW + pillGap);
      const meta = getLanguageMeta(lang.name, mode, lang.color);
      const displayLabel = truncate(lang.name, 14);
      const bg = hexToRgba(meta.color, mode === 'dark' ? 0.14 : 0.10);
      const border = hexToRgba(meta.color, mode === 'dark' ? 0.65 : 0.55);
      return `
        <g>
          <rect x="${px}" y="${pillY}" width="${pillW}" height="${pillH}" rx="24" fill="${bg}" stroke="${border}" stroke-width="1.3"/>
          <rect x="${px + 12}" y="${pillY + 10}" width="28" height="28" rx="8" fill="${hexToRgba(meta.color, mode === 'dark' ? 0.24 : 0.18)}"/>
          ${renderIcon(meta.icon, { x: px + 17, y: pillY + 15, size: 18, color: meta.color })}
          <text x="${px + 50}" y="${pillY + 30}" font-size="16" font-weight="600" fill="${mode === 'dark' ? '#f1f5f9' : '#0f172a'}">${escapeXml(displayLabel)}</text>
        </g>
      `;
    })
    .join('\n');

  const extraCss = `
    .ship-flight {
      transform: translate(520px, 156px);
      animation: shipPatrol 14s ease-in-out infinite;
    }
    .thruster {
      animation: thrustPulse 0.9s ease-in-out infinite alternate;
    }
    .cell-eat {
      animation: cellPulse 7s ease-in-out infinite;
    }
    @keyframes shipPatrol {
      0%, 100% { transform: translate(520px, 156px) rotate(0deg); }
      20% { transform: translate(860px, 122px) rotate(-3deg); }
      45% { transform: translate(1110px, 168px) rotate(2deg); }
      68% { transform: translate(620px, 194px) rotate(-2deg); }
      85% { transform: translate(230px, 140px) rotate(2deg); }
    }
    @keyframes thrustPulse {
      from { opacity: 0.45; transform: scaleX(0.82); transform-origin: right center; }
      to { opacity: 0.95; transform: scaleX(1.1); transform-origin: right center; }
    }
    @keyframes cellPulse {
      0%, 100% { opacity: 1; transform: scale(1); }
      14% { opacity: 0.28; transform: scale(0.72); }
      26% { opacity: 1; transform: scale(1.06); }
      34% { opacity: 1; transform: scale(1); }
    }
  `;

  const text400 = `${footerLeft} ${footerRight}`;
  const text600 = `POWER-UPS ${statTiles.map((t) => t.label).join(' ')} ${pillLangs.map((l) => truncate(l.name, 14)).join(' ')}`;
  const text700 = `${titleLeft} ${scoreRight} ${statTiles.map((t) => t.value).join(' ')}`;

  const body = `
    <defs>
      <clipPath id="${clipId}">
        <circle cx="0" cy="0" r="22"/>
      </clipPath>
      <linearGradient id="${hullGradId}" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#a855f7"/>
        <stop offset="55%" stop-color="#6366f1"/>
        <stop offset="100%" stop-color="${theme.accent}"/>
      </linearGradient>
      <radialGradient id="${glowGradId}" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${theme.accent}" stop-opacity="${mode === 'dark' ? '0.32' : '0.18'}"/>
        <stop offset="100%" stop-color="${theme.accent}" stop-opacity="0"/>
      </radialGradient>
    </defs>

    <!-- Header bar -->
    <text x="46" y="48" font-size="18.5" font-weight="700" letter-spacing="1.6" fill="${theme.accent}">${escapeXml(titleLeft)}</text>
    <text x="1234" y="48" font-size="18.5" font-weight="700" letter-spacing="1.2" text-anchor="end" fill="${theme.amber}">${escapeXml(scoreRight)}</text>

    <!-- Contribution grid playfield -->
    <rect x="38" y="69" width="1204" height="174" rx="12" fill="${mode === 'dark' ? '#040a14' : '#f8fafc'}" stroke="${theme.border}" stroke-width="1"/>
    ${cellRects.join('\n')}
    ${shipSvg}

    <!-- Stat tiles -->
    ${tilesSvg}

    <!-- Power-ups strip -->
    <text x="46" y="451" font-size="14" font-weight="600" letter-spacing="1.3" fill="${theme.muted}">POWER-UPS</text>
    ${pillsSvg}

    <!-- Footer caption -->
    <line x1="46" y1="504" x2="1234" y2="504" stroke="${theme.border}" stroke-width="1"/>
    <text x="46" y="536" font-size="14" font-weight="400" fill="${theme.muted}">${escapeXml(footerLeft)}</text>
    <text x="1234" y="536" font-size="14" font-weight="400" text-anchor="end" fill="${theme.muted}">${escapeXml(footerRight)}</text>
  `;

  return buildSvgDocument({
    width,
    height,
    title: `Signal Run — @${config.username}`,
    theme,
    extraCss,
    fontTexts: { 400: text400, 600: text600, 700: text700 },
    body,
  });
}

/* -------------------------------------------------------------------------- */
/* 2. PILOT CARD (1280 x 268)                                                 */
/* -------------------------------------------------------------------------- */
async function renderPilotCard(mode, theme, config, data, pilotAvatarUri) {
  const width = 1280;
  const height = 268;

  const label = 'PILOT';
  const name = getDisplayName(data, config);
  const bio = getDisplayBio(data, config);
  const bioLines = wrapText(bio, 58, 2);
  const followers = data.profile?.followers ?? data.stats?.followers ?? 0;
  const repos = data.stats?.repos ?? 0;
  const stars = data.stats?.stars ?? 0;
  const metaLeft = `${followers} ${followers === 1 ? 'follower' : 'followers'} · ${repos} repositories ·`;
  const metaRight = `${stars} ${stars === 1 ? 'star' : 'stars'}`;

  const clipId = `pilot-avatar-clip-${mode}`;
  const ringGradId = `pilot-ring-grad-${mode}`;
  const glowGradId = `pilot-glow-grad-${mode}`;

  const bioStartY = bioLines.length === 1 ? 168 : 156;
  const bioSvg = bioLines
    .map(
      (line, idx) =>
        `<text x="52" y="${bioStartY + idx * 30}" font-size="21" font-weight="400" fill="${theme.secondaryText}">${escapeXml(line)}</text>`
    )
    .join('\n');

  const metaY = bioLines.length === 1 ? 218 : 226;
  const starX = Math.round(52 + metaLeft.length * 10.5 + 14);

  const body = `
    <defs>
      <clipPath id="${clipId}">
        <circle cx="1114" cy="134" r="80"/>
      </clipPath>
      <linearGradient id="${ringGradId}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${theme.accent}"/>
        <stop offset="55%" stop-color="#3b82f6"/>
        <stop offset="100%" stop-color="${theme.highlight}"/>
      </linearGradient>
      <radialGradient id="${glowGradId}" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${theme.accent}" stop-opacity="${mode === 'dark' ? '0.28' : '0.16'}"/>
        <stop offset="100%" stop-color="${theme.accent}" stop-opacity="0"/>
      </radialGradient>
    </defs>

    <text x="52" y="60" font-size="16" font-weight="700" letter-spacing="1.8" fill="${theme.amber}">${label}</text>
    <text x="52" y="114" font-size="44" font-weight="700" fill="${theme.text}">${escapeXml(name)}</text>
    ${bioSvg}

    <text x="52" y="${metaY}" font-size="17.5" font-weight="400" fill="${theme.muted}">${escapeXml(metaLeft)}</text>
    ${renderStarIcon({ cx: starX + 8, cy: metaY - 6, r: 7.5, color: theme.amber })}
    <text x="${starX + 22}" y="${metaY}" font-size="17.5" font-weight="600" fill="${theme.secondaryText}">${escapeXml(metaRight)}</text>

    <!-- Portrait -->
    <circle cx="1114" cy="134" r="102" fill="url(#${glowGradId})"/>
    <circle cx="1114" cy="134" r="86" fill="${theme.surface}" stroke="url(#${ringGradId})" stroke-width="4"/>
    <image href="${pilotAvatarUri}" x="1034" y="54" width="160" height="160" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clipId})"/>
  `;

  return buildSvgDocument({
    width,
    height,
    title: `Pilot — ${name}`,
    theme,
    fontTexts: {
      400: `${bioLines.join(' ')} ${metaLeft}`,
      600: metaRight,
      700: `${label} ${name}`,
    },
    body,
  });
}

/* -------------------------------------------------------------------------- */
/* 3. MISSIONS · BY STARS CARD (1280 x 478)                                   */
/* -------------------------------------------------------------------------- */
async function renderMissionsCard(mode, theme, data) {
  const width = 1280;
  const heading = 'MISSIONS · BY STARS';
  const repos = getTopRepos(data);
  const rowH = 62;
  const startY = 86;
  const height = startY + Math.max(1, repos.length) * rowH + 20;

  let text400 = '';
  let text700 = heading;

  const rowsSvg = repos
    .map((repo, idx) => {
      const y = startY + idx * rowH;
      const midY = y + rowH / 2;
      const idxStr = String(idx + 1).padStart(2, '0');
      const meta = getLanguageMeta(repo.language, mode, repo.languageColor);
      const nameStr = truncate(repo.name, 30);
      const descStr = repo.description ? truncate(repo.description, 58) : '';
      const starStr = String(repo.stars ?? 0);

      text400 += `${idxStr} ${descStr} `;
      text700 += ` ${nameStr} ${starStr}`;

      const divider =
        idx < repos.length - 1
          ? `<line x1="52" y1="${y + rowH}" x2="1228" y2="${y + rowH}" stroke="${theme.border}" stroke-width="1"/>`
          : '';

      return `
        <g>
          <text x="52" y="${midY + 6}" font-size="16.5" font-weight="400" fill="${theme.muted}">${idxStr}</text>
          <rect x="104" y="${midY - 17}" width="34" height="34" rx="8" fill="${hexToRgba(meta.color, mode === 'dark' ? 0.16 : 0.12)}" stroke="${hexToRgba(meta.color, 0.45)}" stroke-width="1"/>
          ${renderIcon(meta.icon, { x: 111, y: midY - 10, size: 20, color: meta.color })}
          <text x="158" y="${midY + 7}" font-size="20" font-weight="700" fill="${theme.text}">${escapeXml(nameStr)}</text>
          ${descStr ? `<text x="560" y="${midY + 6}" font-size="16" font-weight="400" fill="${theme.muted}">${escapeXml(descStr)}</text>` : ''}
          ${renderStarIcon({ cx: 1192, cy: midY - 1, r: 7.5, color: theme.accent })}
          <text x="1226" y="${midY + 7}" font-size="19" font-weight="700" text-anchor="end" fill="${theme.accent}">${escapeXml(starStr)}</text>
          ${divider}
        </g>
      `;
    })
    .join('\n');

  const body = `
    <text x="52" y="54" font-size="18" font-weight="700" letter-spacing="1.6" fill="${theme.accent}">${escapeXml(heading)}</text>
    <line x1="52" y1="74" x2="1228" y2="74" stroke="${theme.border}" stroke-width="1"/>
    ${rowsSvg}
  `;

  return buildSvgDocument({
    width,
    height,
    title: 'Missions — Top Repositories by Stars',
    theme,
    fontTexts: { 400: text400, 700: text700 },
    body,
  });
}

/* -------------------------------------------------------------------------- */
/* 4. POWER-UPS CARD (1280 x 350)                                             */
/* -------------------------------------------------------------------------- */
async function renderPowerUpsCard(mode, theme, topLangs) {
  const width = 1280;
  const heading = 'POWER-UPS';
  const rowH = 52;
  const startY = 88;
  const height = startY + Math.max(1, topLangs.length) * rowH + 22;

  const trackX = 336;
  const trackW = 804;
  const trackH = 16;

  let text600 = '';
  let text700 = heading;

  const rowsSvg = topLangs
    .map((lang, idx) => {
      const y = startY + idx * rowH;
      const midY = y + rowH / 2;
      const meta = getLanguageMeta(lang.name, mode, lang.color);
      const pct = Math.max(1, Math.min(100, lang.pct));
      const barW = Math.max(12, Math.round((pct / 100) * trackW));
      const pctLabel = `${pct}%`;
      const nameLabel = truncate(lang.name, 18);

      text600 += ` ${nameLabel}`;
      text700 += ` ${pctLabel}`;

      const delayMs = idx * 140;

      return `
        <g>
          <rect x="52" y="${midY - 16}" width="32" height="32" rx="8" fill="${hexToRgba(meta.color, mode === 'dark' ? 0.16 : 0.12)}" stroke="${hexToRgba(meta.color, 0.45)}" stroke-width="1"/>
          ${renderIcon(meta.icon, { x: 59, y: midY - 9, size: 18, color: meta.color })}
          <text x="100" y="${midY + 6}" font-size="18.5" font-weight="600" fill="${theme.text}">${escapeXml(nameLabel)}</text>
          <rect x="${trackX}" y="${midY - trackH / 2}" width="${trackW}" height="${trackH}" rx="8" fill="${theme.track}"/>
          <rect class="bar-grow" x="${trackX}" y="${midY - trackH / 2}" width="${barW}" height="${trackH}" rx="8" fill="${meta.color}" style="animation-delay:${delayMs}ms"/>
          <text x="1226" y="${midY + 6}" font-size="18" font-weight="700" text-anchor="end" fill="${theme.secondaryText}">${escapeXml(pctLabel)}</text>
        </g>
      `;
    })
    .join('\n');

  const extraCss = `
    .bar-grow {
      transform-box: fill-box;
      transform-origin: left center;
      animation: barExpand 12s cubic-bezier(0.22, 1, 0.36, 1) infinite;
    }
    @keyframes barExpand {
      0%, 100% { transform: scaleX(1); }
      4%, 12% { transform: scaleX(0.08); }
      24% { transform: scaleX(1); }
    }
  `;

  const body = `
    <text x="52" y="54" font-size="18" font-weight="700" letter-spacing="1.6" fill="${theme.accent}">${escapeXml(heading)}</text>
    <line x1="52" y1="74" x2="1228" y2="74" stroke="${theme.border}" stroke-width="1"/>
    ${rowsSvg}
  `;

  return buildSvgDocument({
    width,
    height,
    title: 'Power-Ups — Top Languages',
    theme,
    extraCss,
    fontTexts: { 600: text600, 700: text700 },
    body,
  });
}

/* -------------------------------------------------------------------------- */
/* 5. FLIGHT LOG · 26 WEEKS CARD (1280 x 320)                                 */
/* -------------------------------------------------------------------------- */
async function renderFlightLogCard(mode, theme, streaks) {
  const width = 1280;
  const height = 320;
  const heading = 'FLIGHT LOG · 26 WEEKS';

  const weeks = streaks.weeks.slice(-26);
  const gx0 = 52;
  const gy0 = 92;
  const pitch = 27.2;
  const sqSize = 21.8;

  const cellsSvg = [];
  weeks.forEach((week, wIdx) => {
    (week.contributionDays || []).forEach((day, dIdx) => {
      const x = (gx0 + wIdx * pitch).toFixed(1);
      const y = (gy0 + dIdx * pitch).toFixed(1);
      const lvl = levelFromDay(day);
      const fill = theme.squares[lvl];
      if (lvl > 0) {
        const delayMs = wIdx * 90 + dIdx * 24;
        cellsSvg.push(
          `<rect class="sq-pivot fl-sq" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="4.5" fill="${fill}" style="animation-delay:${delayMs}ms"/>`
        );
      } else {
        cellsSvg.push(
          `<rect x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="4.5" fill="${fill}"/>`
        );
      }
    });
  });

  const stats = [
    {
      label: 'CURRENT RUN',
      value: `${streaks.current.length} ${streaks.current.length === 1 ? 'day' : 'days'}`,
      color: theme.text,
    },
    {
      label: 'BEST RUN',
      value: `${streaks.longest.length} ${streaks.longest.length === 1 ? 'day' : 'days'}`,
      color: theme.text,
    },
    {
      label: 'SCORE THIS YEAR',
      value: `${streaks.totalContributions}`,
      color: theme.amber,
    },
  ];

  const statsSvg = stats
    .map((s, idx) => {
      const y = 112 + idx * 74;
      return `
        <g>
          <text x="844" y="${y}" font-size="13.5" font-weight="600" letter-spacing="1.4" fill="${theme.muted}">${escapeXml(s.label)}</text>
          <text x="844" y="${y + 34}" font-size="30" font-weight="700" fill="${s.color}">${escapeXml(s.value)}</text>
        </g>
      `;
    })
    .join('\n');

  const extraCss = `
    .fl-sq { animation: flGlow 10s ease-in-out infinite; }
    @keyframes flGlow {
      0%, 100% { opacity: 1; transform: scale(1); }
      10% { opacity: 0.45; transform: scale(0.84); }
      20% { opacity: 1; transform: scale(1.06); }
      28% { opacity: 1; transform: scale(1); }
    }
  `;

  const body = `
    <text x="52" y="54" font-size="18" font-weight="700" letter-spacing="1.6" fill="${theme.accent}">${escapeXml(heading)}</text>
    <line x1="52" y1="74" x2="1228" y2="74" stroke="${theme.border}" stroke-width="1"/>
    ${cellsSvg.join('\n')}
    <line x1="798" y1="96" x2="798" y2="274" stroke="${theme.border}" stroke-width="1"/>
    ${statsSvg}
  `;

  return buildSvgDocument({
    width,
    height,
    title: 'Flight Log — 26 Weeks Contribution Grid',
    theme,
    extraCss,
    fontTexts: {
      600: stats.map((s) => s.label).join(' '),
      700: `${heading} ${stats.map((s) => s.value).join(' ')}`,
    },
    body,
  });
}

/* -------------------------------------------------------------------------- */
/* README GENERATOR                                                           */
/* -------------------------------------------------------------------------- */
function pictureTag({ base, alt, width = '100%' }) {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${base}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="profile/cards/${base}-light.svg"><img alt="${escapeXml(alt)}" src="profile/cards/${base}-light.svg" width="${width}"></picture>`;
}

function generateReadme(config, data) {
  const name = getDisplayName(data, config);
  const repos = getTopRepos(data);
  const heroCaption = config.heroCaption || 'The level is my real contribution grid; the ship eats every busy day.';

  const repoLinks = repos
    .map((r) => `<a href="${escapeXml(r.url)}">${escapeXml(r.name)}</a>`)
    .join(' · ');

  const socialLinks = (config.links || [])
    .slice(0, 4)
    .map((l) => `<a href="${escapeXml(l.url)}">${escapeXml(l.label)}</a>`)
    .join(' · ');

  return `<p align="center">
${pictureTag({ base: 'signal-run', alt: `Signal Run — @${config.username} interactive contribution grid and stats` })}
</p>

<p>${escapeXml(heroCaption)}</p>

<p align="center">
${pictureTag({ base: 'pilot', alt: `Pilot profile for ${name}` })}
</p>

<p align="center">
${pictureTag({ base: 'missions', alt: `Top repositories by stars for @${config.username}` })}
</p>

<p>${repoLinks}</p>

<p align="center">
${pictureTag({ base: 'powerups', alt: `Top programming languages for @${config.username}` })}
</p>

<p align="center">
${pictureTag({ base: 'flight-log', alt: `26-week contribution flight log and streaks for @${config.username}` })}
</p>

<p>${socialLinks}</p>

<sub>Signal Run · auto-updated daily via GitHub Actions</sub>
`;
}

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const data = await loadProfileData(__dirname, config);
  const streaks = computeStreaks(data.calendar);
  const topLangs = computeTopLanguages(data.languages, 5);
  const pilotAvatarUri = await getAvatarDataUri(ROOT, config, { size: 220, quality: 88 });
  const shipAvatarUri = await getAvatarDataUri(ROOT, config, { size: 96, quality: 84 });

  await fs.mkdir(CARDS_DIR, { recursive: true });

  // Clean out obsolete SVG files so only active cards remain
  const existing = await fs.readdir(CARDS_DIR);
  const expectedFiles = new Set();
  for (const mode of ['light', 'dark']) {
    for (const base of ['signal-run', 'pilot', 'missions', 'powerups', 'flight-log']) {
      expectedFiles.add(`${base}-${mode}.svg`);
    }
  }
  for (const file of existing) {
    if (file.endsWith('.svg') && !expectedFiles.has(file)) {
      await fs.unlink(path.join(CARDS_DIR, file));
    }
  }

  const jobs = [];
  for (const mode of ['light', 'dark']) {
    const theme = config.theme[mode];
    jobs.push([`signal-run-${mode}.svg`, () => renderSignalRunCard(mode, theme, config, data, streaks, topLangs, shipAvatarUri)]);
    jobs.push([`pilot-${mode}.svg`, () => renderPilotCard(mode, theme, config, data, pilotAvatarUri)]);
    jobs.push([`missions-${mode}.svg`, () => renderMissionsCard(mode, theme, data)]);
    jobs.push([`powerups-${mode}.svg`, () => renderPowerUpsCard(mode, theme, topLangs)]);
    jobs.push([`flight-log-${mode}.svg`, () => renderFlightLogCard(mode, theme, streaks)]);
  }

  for (const [filename, renderFn] of jobs) {
    const svg = await renderFn();
    await fs.writeFile(path.join(CARDS_DIR, filename), svg, 'utf8');
  }

  const readme = generateReadme(config, data);
  await fs.writeFile(README_PATH, readme, 'utf8');

  console.log(
    `Rendered ${jobs.length} Signal Run SVG cards (${data.isSampleData ? 'sample data' : 'live GitHub data'}) and updated README.md`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
