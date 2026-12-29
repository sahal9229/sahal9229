import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const OUTPUT_PATH = path.join(__dirname, 'data', 'github.json');

const GRAPHQL_QUERY = `
query ProfileData($login: String!) {
  user(login: $login) {
    login
    name
    bio
    followers {
      totalCount
    }
    pullRequests(states: [OPEN, CLOSED, MERGED]) {
      totalCount
    }
    issues(states: [OPEN, CLOSED]) {
      totalCount
    }
    repositories(
      first: 100
      ownerAffiliations: OWNER
      isFork: false
      privacy: PUBLIC
      orderBy: { field: STARGAZERS, direction: DESC }
    ) {
      totalCount
      nodes {
        name
        description
        url
        stargazerCount
        pushedAt
        primaryLanguage {
          name
          color
        }
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      totalRepositoryContributions
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
          }
        }
      }
    }
  }
}
`;

async function main() {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) {
    console.log('No GITHUB_TOKEN set; skipping GitHub GraphQL fetch.');
    process.exit(0);
  }

  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const username = config.username;

  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': `${username}-profile-cards`,
    },
    body: JSON.stringify({
      query: GRAPHQL_QUERY,
      variables: { login: username },
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub GraphQL API failed (${res.status}): ${body}`);
  }

  const payload = await res.json();
  if (payload.errors?.length) {
    throw new Error(`GitHub GraphQL error: ${JSON.stringify(payload.errors)}`);
  }

  const user = payload.data?.user;
  if (!user) {
    throw new Error(`GitHub user "${username}" not found.`);
  }

  const repos = user.repositories?.nodes ?? [];
  const totalStars = repos.reduce((sum, r) => sum + (r.stargazerCount || 0), 0);

  const languageMap = new Map();
  for (const repo of repos) {
    for (const edge of repo.languages?.edges ?? []) {
      const langName = edge.node?.name;
      if (!langName) continue;
      const prev = languageMap.get(langName) || { name: langName, size: 0, color: edge.node.color || null };
      prev.size += edge.size || 0;
      languageMap.set(langName, prev);
    }
  }

  const languages = [...languageMap.values()].sort((a, b) => b.size - a.size);

  const topRepos = [...repos]
    .filter((r) => r.name !== user.login)
    .sort((a, b) => {
      const starDiff = (b.stargazerCount || 0) - (a.stargazerCount || 0);
      if (starDiff !== 0) return starDiff;
      return String(b.pushedAt || '').localeCompare(String(a.pushedAt || ''));
    })
    .slice(0, 6)
    .map((r) => ({
      name: r.name,
      description: r.description || '',
      url: r.url || `https://github.com/${user.login}/${r.name}`,
      stars: r.stargazerCount || 0,
      language: r.primaryLanguage?.name || null,
      languageColor: r.primaryLanguage?.color || null,
    }));

  const output = {
    fetchedAt: new Date().toISOString(),
    username: user.login,
    profile: {
      name: user.name || config.displayName || user.login,
      bio: user.bio || config.role || '',
      followers: user.followers?.totalCount ?? 0,
    },
    stats: {
      commits: user.contributionsCollection?.totalCommitContributions ?? 0,
      pullRequests: user.pullRequests?.totalCount ?? 0,
      issues: user.issues?.totalCount ?? 0,
      stars: totalStars,
      repos: user.repositories?.totalCount ?? repos.length,
      followers: user.followers?.totalCount ?? 0,
    },
    topRepos,
    languages,
    calendar: user.contributionsCollection?.contributionCalendar ?? {
      totalContributions: 0,
      weeks: [],
    },
  };

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(output, null, 2) + '\n', 'utf8');
  console.log(`Saved GitHub profile data for @${username} to ${path.relative(ROOT, OUTPUT_PATH)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
