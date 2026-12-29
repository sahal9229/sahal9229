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
      <div class="row"><img src="/profile/cards/signal-run-${mode}.svg" alt="Signal Run" style="width:100%"></div>
      <p class="caption">${config.heroCaption || 'The level is my real contribution grid; the ship eats every busy day.'}</p>
      <div class="row"><img src="/profile/cards/pilot-${mode}.svg" alt="Pilot" style="width:100%"></div>
      <div class="row"><img src="/profile/cards/missions-${mode}.svg" alt="Missions" style="width:100%"></div>
      <div class="row"><img src="/profile/cards/powerups-${mode}.svg" alt="Power-Ups" style="width:100%"></div>
      <div class="row"><img src="/profile/cards/flight-log-${mode}.svg" alt="Flight Log" style="width:100%"></div>
      <p class="links">${(config.links || []).map((l) => `<a href="${l.url}" target="_blank" rel="noreferrer">${l.label}</a>`).join(' · ')}</p>
      <p class="footer-note">Signal Run · auto-updated daily via GitHub Actions</p>
    </div>
  `;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>@${config.username} — Signal Run Profile Preview</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 20px 60px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      background: #010409;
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
    button.active { background: #0284c7; border-color: #38bdf8; color: #fff; }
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
      opacity: 0.65;
      margin-bottom: 14px;
    }
    .row { margin-bottom: 18px; text-align: center; }
    .caption { font-size: 15px; opacity: 0.9; margin: -4px 0 18px; }
    .links a { color: #58a6ff; text-decoration: none; }
    .readme-wrap.light .links a { color: #0969da; }
    .footer-note { font-size: 12px; opacity: 0.65; margin: 10px 0 0; }
    img { display: block; height: auto; }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <div class="toolbar">
    <h1>@${config.username} — Signal Run Profile Preview</h1>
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
