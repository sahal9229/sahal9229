import fs from 'node:fs/promises';
import path from 'node:path';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildSampleCalendar() {
  const rand = mulberry32(92292026);
  const end = new Date('2026-12-15T00:00:00Z');
  // Start 52 weeks + Sunday before end
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 364);
  // Align start back to Sunday (0)
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());

  const weeks = [];
  let totalContributions = 0;
  const cursor = new Date(start);

  // Inject an intentional 21-day longest streak and a 5-day current streak
  const longestStart = new Date('2026-08-10T00:00:00Z');
  const longestEnd = new Date('2026-08-30T00:00:00Z');
  const currentStart = new Date('2026-12-11T00:00:00Z');

  while (cursor <= end) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      if (cursor > end) break;
      const iso = cursor.toISOString().slice(0, 10);
      let count = 0;
      if (cursor >= longestStart && cursor <= longestEnd) {
        count = 2 + Math.floor(rand() * 8);
      } else if (cursor >= currentStart) {
        count = 1 + Math.floor(rand() * 6);
      } else {
        const r = rand();
        if (r > 0.42) {
          count = r > 0.88 ? 6 + Math.floor(rand() * 7) : 1 + Math.floor(rand() * 4);
        }
      }
      totalContributions += count;
      const level =
        count === 0 ? 0 : count <= 2 ? 1 : count <= 4 ? 2 : count <= 7 ? 3 : 4;
      days.push({
        date: iso,
        contributionCount: count,
        contributionLevel: ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'][level],
      });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    weeks.push({ contributionDays: days });
  }

  return { totalContributions, weeks };
}

function getSampleData(username) {
  return {
    username,
    profile: {
      name: 'Muhammed Sahal KK',
      bio: 'Aspiring Data Scientist | Python | SQL | ML | Turning Data into Decisions',
      followers: 2,
    },
    stats: {
      commits: 238,
      pullRequests: 0,
      issues: 0,
      stars: 4,
      repos: 47,
      followers: 2,
    },
    topRepos: [
      { name: 'Omarchy_system_monitor', description: '', url: `https://github.com/${username}/Omarchy_system_monitor`, stars: 1, language: 'Python', languageColor: '#3572A5' },
      { name: 'enterprise-employee-handbook-rag', description: 'An employee handbook question-answering system using hybrid RAG and Cross-Encoder reranking', url: `https://github.com/${username}/enterprise-employee-handbook-rag`, stars: 1, language: 'Python', languageColor: '#3572A5' },
      { name: 'ds-ml-skills', description: '', url: `https://github.com/${username}/ds-ml-skills`, stars: 1, language: null, languageColor: null },
      { name: 'Pulse_Throttle', description: '', url: `https://github.com/${username}/Pulse_Throttle`, stars: 1, language: 'JavaScript', languageColor: '#f1e05a' },
      { name: 'Oma_rust_files', description: '', url: `https://github.com/${username}/Oma_rust_files`, stars: 0, language: 'Rust', languageColor: '#dea584' },
      { name: 'sahal-works-store', description: 'Sahal Works storefront - Malayalam reels products, Calicut', url: `https://github.com/${username}/sahal-works-store`, stars: 0, language: 'HTML', languageColor: '#e34c26' },
    ],
    languages: [
      { name: 'Rust', size: 763000, color: '#dea584' },
      { name: 'JavaScript', size: 76000, color: '#f1e05a' },
      { name: 'Python', size: 72000, color: '#3572A5' },
      { name: 'Jupyter Notebook', size: 59000, color: '#DA5B0B' },
      { name: 'CSS', size: 12000, color: '#663399' },
    ],
    calendar: buildSampleCalendar(),
  };
}

export function levelFromDay(day) {
  if (!day || day.contributionCount === 0) return 0;
  switch (day.contributionLevel) {
    case 'FIRST_QUARTILE':
      return 1;
    case 'SECOND_QUARTILE':
      return 2;
    case 'THIRD_QUARTILE':
      return 3;
    case 'FOURTH_QUARTILE':
      return 4;
    default: {
      const c = day.contributionCount || 0;
      return c <= 2 ? 1 : c <= 5 ? 2 : c <= 9 ? 3 : 4;
    }
  }
}

export function computeStreaks(calendar) {
  const flat = [];
  const weeks = calendar?.weeks ?? [];
  weeks.forEach((week, weekIdx) => {
    (week.contributionDays ?? []).forEach((day, dayIdx) => {
      flat.push({
        date: day.date,
        count: day.contributionCount || 0,
        level: levelFromDay(day),
        weekIdx,
        dayIdx,
      });
    });
  });

  flat.sort((a, b) => a.date.localeCompare(b.date));

  let best = { length: 0, startDate: null, endDate: null, dates: [] };
  let curRun = { length: 0, startDate: null, endDate: null, dates: [] };

  for (const d of flat) {
    if (d.count > 0) {
      if (curRun.length === 0) {
        curRun = { length: 1, startDate: d.date, endDate: d.date, dates: [d.date] };
      } else {
        curRun.length += 1;
        curRun.endDate = d.date;
        curRun.dates.push(d.date);
      }
      if (curRun.length >= best.length) {
        best = {
          length: curRun.length,
          startDate: curRun.startDate,
          endDate: curRun.endDate,
          dates: [...curRun.dates],
        };
      }
    } else {
      curRun = { length: 0, startDate: null, endDate: null, dates: [] };
    }
  }

  // Current streak: walk backwards from latest day (allow today=0 if yesterday>0)
  let current = { length: 0, startDate: null, endDate: null };
  if (flat.length > 0) {
    let idx = flat.length - 1;
    if (flat[idx].count === 0 && idx > 0 && flat[idx - 1].count > 0) {
      idx -= 1;
    }
    if (flat[idx]?.count > 0) {
      const endDate = flat[idx].date;
      let startDate = endDate;
      let len = 0;
      while (idx >= 0 && flat[idx].count > 0) {
        startDate = flat[idx].date;
        len += 1;
        idx -= 1;
      }
      current = { length: len, startDate, endDate };
    }
  }

  return {
    days: flat,
    weeks,
    totalContributions: calendar?.totalContributions ?? flat.reduce((s, d) => s + d.count, 0),
    firstDate: flat[0]?.date ?? null,
    lastDate: flat[flat.length - 1]?.date ?? null,
    longest: best,
    current,
  };
}

/**
 * Largest-remainder rounding so top languages fill exactly 100 cells (1% each).
 */
export function computeLanguageGrid(languages) {
  const valid = (languages || []).filter((l) => l.size > 0);
  if (!valid.length) {
    return [{ name: 'Python', pct: 100 }];
  }

  const sorted = [...valid].sort((a, b) => b.size - a.size);
  const top = sorted.slice(0, 4);
  const restSize = sorted.slice(4).reduce((s, l) => s + l.size, 0);
  const buckets = restSize > 0 ? [...top, { name: 'Other', size: restSize }] : top;

  const total = buckets.reduce((s, b) => s + b.size, 0);
  const raw = buckets.map((b) => {
    const exact = (b.size / total) * 100;
    return {
      name: b.name === 'Jupyter Notebook' ? 'Jupyter' : b.name,
      floor: Math.floor(exact),
      rem: exact - Math.floor(exact),
    };
  });

  let remainder = 100 - raw.reduce((s, r) => s + r.floor, 0);
  const byRem = [...raw].sort((a, b) => b.rem - a.rem);
  for (let i = 0; i < remainder; i++) {
    byRem[i % byRem.length].floor += 1;
  }

  return raw
    .map((r) => ({ name: r.name, pct: r.floor }))
    .filter((r) => r.pct > 0);
}

/**
 * Compute top N languages with rounded integer percentages and API colors.
 */
export function computeTopLanguages(languages, count = 5) {
  const valid = (languages || []).filter((l) => l.size > 0);
  if (!valid.length) return [];
  const total = valid.reduce((s, l) => s + l.size, 0);
  return [...valid]
    .sort((a, b) => b.size - a.size)
    .slice(0, count)
    .map((l) => ({
      name: l.name,
      size: l.size,
      pct: Math.max(1, Math.round((l.size / total) * 100)),
      color: l.color || null,
    }));
}

export async function loadProfileData(profileDir, config) {
  const jsonPath = path.join(profileDir, 'data', 'github.json');
  try {
    const raw = await fs.readFile(jsonPath, 'utf8');
    const parsed = JSON.parse(raw);
    return { ...parsed, isSampleData: false };
  } catch {
    return { ...getSampleData(config.username), isSampleData: true };
  }
}
