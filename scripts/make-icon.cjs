// Usage: npx electron scripts/make-icon.cjs
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<defs>
 <radialGradient id="bg" cx=".5" cy=".3" r=".85"><stop offset="0" stop-color="#12404a"/><stop offset="1" stop-color="#050e11"/></radialGradient>
 <linearGradient id="sigilStroke" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#99f6e4"/><stop offset="0.55" stop-color="#2dd4bf"/><stop offset="1" stop-color="#0e8577"/></linearGradient>
 <linearGradient id="sigilFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d2f36"/><stop offset="1" stop-color="#061417"/></linearGradient>
</defs>
<rect x="16" y="16" width="480" height="480" rx="96" fill="url(#bg)" stroke="#2dd4bf" stroke-width="8"/>
<g transform="translate(136 36) scale(3)">
 <path d="M40 1 L45 9 L40 17 L35 9 Z" fill="url(#sigilStroke)"/>
 <path d="M14 150 V60 Q14 24 40 12 Q66 24 66 60 V150 Z" fill="url(#sigilFill)" stroke="url(#sigilStroke)" stroke-width="2.2"/>
 <path d="M21 150 V62 Q21 30 40 19 Q59 30 59 62 V150" fill="none" stroke="#5eead4" stroke-width="0.9" opacity="0.45"/>
 <g transform="translate(40 80)">
  <circle r="21" fill="none" stroke="#2dd4bf" stroke-width="1" opacity="0.55"/>
  <circle r="26" fill="none" stroke="#2dd4bf" stroke-width="0.7" opacity="0.25" stroke-dasharray="3 5"/>
  <path d="M0 -24 L4.5 -4.5 L24 0 L4.5 4.5 L0 24 L-4.5 4.5 L-24 0 L-4.5 -4.5 Z" fill="#5eead4" opacity="0.9"/>
  <circle r="4" fill="#f0fdfa"/>
 </g>
 <path d="M26 126 H54" stroke="#5eead4" stroke-width="1.4" opacity="0.8"/>
 <path d="M40 114 L44 122 L40 130 L36 122 Z" fill="none" stroke="#99f6e4" stroke-width="1.1" opacity="0.85"/>
</g></svg>`;

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 512, height: 512, show: false, transparent: true, frame: false, useContentSize: true });
  await win.loadURL('data:text/html,' + encodeURIComponent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`));
  await new Promise((r) => setTimeout(r, 300));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 512, height: 512 });
  const out = path.join(__dirname, '..', 'build');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'icon.png'), img.resize({ width: 512, height: 512 }).toPNG());
  fs.writeFileSync(path.join(__dirname, '..', 'renderer', 'public', 'favicon.png'), img.resize({ width: 64, height: 64 }).toPNG());
  app.quit();
});
