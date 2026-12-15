import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const PORT = Number(process.env.PORT || 4173);

function buildHtml(config) {
  const readmeCards = (mode) => `
    <div class="readme-wrap ${mode}">
      <div class="mode-badge">${mode.toUpperCase()} MODE · GitHub README width (896px)</div>
      <div class="row"><img src="/profile/cards/header-${mode}.svg" alt="Header" style="width:100%"></div>
      <div class="row"><img src="/profile/cards/about-${mode}.svg" alt="About" style="width:100%"></div>
      <div class="row"><img src="/profile/cards/stack-${mode}.svg" alt="Stack" style="width:100%"></div>
      <div class="row pair">
        <img src="/profile/cards/stats-${mode}.svg" alt="Stats" style="width:49%">
        <img src="/profile/cards/languages-${mode}.svg" alt="Languages" style="width:49%">
      </div>
      <div class="row"><img src="/profile/cards/streak-${mode}.svg" alt="Streak" style="width:100%"></div>
      <div class="row"><img src="/profile/cards/projects-heading-${mode}.svg" alt="Projects" style="width:100%"></div>
      <div class="row pair">
        <a href="${config.projects[0].url}" target="_blank" rel="noreferrer"><img src="/profile/cards/project-1-${mode}.svg" alt="${config.projects[0].name}" style="width:100%"></a>
        <a href="${config.projects[1].url}" target="_blank" rel="noreferrer"><img src="/profile/cards/project-2-${mode}.svg" alt="${config.projects[1].name}" style="width:100%"></a>
      </div>
      <div class="row pair">
        <a href="${config.projects[2].url}" target="_blank" rel="noreferrer"><img src="/profile/cards/project-3-${mode}.svg" alt="${config.projects[2].name}" style="width:100%"></a>
        <a href="${config.projects[3].url}" target="_blank" rel="noreferrer"><img src="/profile/cards/project-4-${mode}.svg" alt="${config.projects[3].name}" style="width:100%"></a>
      </div>
      <div class="row links">
        ${config.links
          .slice(0, 4)
          .map(
            (l, i) =>
              `<a href="${l.url}" target="_blank" rel="noreferrer"><img src="/profile/cards/link-${i + 1}-${mode}.svg" alt="${l.label}" style="width:100%"></a>`
          )
          .join('\n        ')}
      </div>
      <div class="row"><img src="/profile/cards/footer-${mode}.svg" alt="Footer" style="width:100%"></div>
    </div>
  `;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>@${config.username} — Profile SVG Cards Preview</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 20px 60px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      background: #0d1117;
      color: #e6edf3;
    }
    .toolbar {
      max-width: 1840px;
      margin: 0 auto 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .toolbar h1 { font-size: 18px; margin: 0; font-weight: 600; }
    .controls { display: flex; gap: 10px; }
    button {
      background: #21262d;
      color: #e6edf3;
      border: 1px solid #30363d;
      padding: 8px 14px;
      border-radius: 8px;
      cursor: pointer;
      font-size: 13px;
      font-weight: 600;
    }
    button.active { background: #E1141A; border-color: #E1141A; color: #fff; }
    .stage {
      max-width: 1840px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 896px), 1fr));
      gap: 28px;
      justify-items: center;
    }
    .readme-wrap {
      width: 100%;
      max-width: 896px;
      padding: 28px 32px;
      border-radius: 12px;
    }
    .readme-wrap.light {
      background: #ffffff;
      border: 1px solid #d0d7de;
      color: #1f2328;
    }
    .readme-wrap.dark {
      background: #0d1117;
      border: 1px solid #30363d;
      color: #e6edf3;
    }
    .mode-badge {
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.04em;
      opacity: 0.7;
      margin-bottom: 14px;
    }
    .row { margin-bottom: 14px; text-align: center; }
    .row.pair { display: flex; justify-content: space-between; gap: 1.5%; }
    .row.pair > a { width: 49%; display: block; }
    .row.links { display: flex; justify-content: space-between; gap: 2%; }
    .row.links > a { width: 23.5%; display: block; }
    img { display: block; height: auto; }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <div class="toolbar">
    <h1>@${config.username} — GitHub Profile Cards Preview</h1>
    <div class="controls">
      <button id="btn-both" class="active" onclick="setView('both')">Side by Side</button>
      <button id="btn-light" onclick="setView('light')">Light Only</button>
      <button id="btn-dark" onclick="setView('dark')">Dark Only</button>
    </div>
  </div>
  <div class="stage">
    ${readmeCards('light')}
    ${readmeCards('dark')}
  </div>
  <script>
    function setView(mode) {
      document.querySelectorAll('.controls button').forEach(b => b.classList.remove('active'));
      document.getElementById('btn-' + mode).classList.add('active');
      document.querySelector('.readme-wrap.light').classList.toggle('hidden', mode === 'dark');
      document.querySelector('.readme-wrap.dark').classList.toggle('hidden', mode === 'light');
    }
  </script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  try {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/' || urlPath === '/index.html') {
      const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(buildHtml(config));
      return;
    }
    if (urlPath.startsWith('/profile/cards/') && urlPath.endsWith('.svg')) {
      const safeName = path.basename(urlPath);
      const filePath = path.join(ROOT, 'profile', 'cards', safeName);
      const data = await fs.readFile(filePath);
      res.writeHead(200, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'no-cache',
      });
      res.end(data);
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  } catch (err) {
    res.writeHead(500);
    res.end(err.message);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Preview server running at http://127.0.0.1:${PORT}/`);
});
