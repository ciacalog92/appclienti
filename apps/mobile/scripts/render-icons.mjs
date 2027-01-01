/**
 * Genera icona, icone Android, splash, favicon e icona per Safari dal
 * monogramma "BT" d'oro su nero. Usa Chromium tramite Playwright.
 *   node scripts/render-icons.mjs
 */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const out = (f) => join(here, '..', f.startsWith('public/') ? '' : 'assets', f);

const NERO = '#141518';
const BT = 'M2 5h14c11 0 14 11 8 16 8 5 5 18-7 18H2V25l7 4v3h8a3.8 3.8 0 0 0 0-7H9l-7-4zm7 7v6h7a3 3 0 0 0 0-6zM23.5 5H48l-4 7h-5v27h-7V12h-2.5a15 15 0 0 0-6-7';

function monogram({ color = 'url(#oro)', bg = true, scale = 1 } = {}) {
  const k = 14 * scale; // Tracciato 48×44
  return `
  <defs>
    <linearGradient id="oro" x1="0" y1="0" x2="0.3" y2="1">
      <stop offset="0" stop-color="#FFE4A0"/>
      <stop offset="0.5" stop-color="#F6C66E"/>
      <stop offset="1" stop-color="#E6A439"/>
    </linearGradient>
    <radialGradient id="luce" cx="0.5" cy="0" r="1">
      <stop offset="0" stop-color="#302B24"/>
      <stop offset="0.7" stop-color="${NERO}"/>
    </radialGradient>
  </defs>
  ${bg ? `<rect width="1024" height="1024" fill="url(#luce)"/>` : ''}
  <g transform="translate(${512 - 25 * k} ${512 - 22 * k}) scale(${k})"><path d="${BT}" fill-rule="evenodd" fill="${color}"/></g>`;
}

function page(svgBody, { size = 1024, background = NERO } = {}) {
  return `<!doctype html><html><head><style>
    html,body { margin:0; background:${background}; }
    svg { display:block; }
  </style></head><body>
  <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${svgBody}</svg>
  </body></html>`;
}

const targets = [
  { file: 'icon.png', size: 1024, html: page(monogram()) },
  // Android: il primo piano sta nella zona sicura (66%), lo sfondo è a parte.
  { file: 'android-icon-foreground.png', size: 512, transparent: true, html: page(monogram({ bg: false, scale: 0.75 }), { size: 512, background: 'transparent' }) },
  { file: 'android-icon-background.png', size: 512, html: page(`<rect width="1024" height="1024" fill="${NERO}"/>`, { size: 512 }) },
  { file: 'android-icon-monochrome.png', size: 432, transparent: true, html: page(monogram({ color: '#fff', bg: false, scale: 0.75 }), { size: 432, background: 'transparent' }) },
  { file: 'splash-icon.png', size: 1024, transparent: true, html: page(monogram({ bg: false, scale: 0.6 }), { size: 1024, background: 'transparent' }) },
  { file: 'favicon.png', size: 48, html: page(monogram(), { size: 48 }) },
  { file: 'public/apple-touch-icon.png', size: 180, html: page(monogram(), { size: 180 }) },
];
for (const size of [192, 512]) {
  targets.push({ file: `public/icon-${size}.png`, size, html: page(monogram(), { size }) });
}
targets.push({ file: 'public/icon-maskable-512.png', size: 512, html: page(monogram({ scale: 0.8 }), { size: 512 }) });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
for (const t of targets) {
  const p = await browser.newPage({ viewport: { width: t.size, height: t.size }, deviceScaleFactor: 1 });
  await p.setContent(t.html);
  await p.screenshot({ path: out(t.file), omitBackground: !!t.transparent, clip: { x: 0, y: 0, width: t.size, height: t.size } });
  await p.close();
  console.log('scritto', t.file);
}
await browser.close();

// ICO con una singola immagine PNG a 48 px.
const favicon = readFileSync(out('favicon.png'));
const header = Buffer.from([0, 0, 1, 0, 1, 0, 48, 48, 0, 0, 1, 0, 32, 0, 0, 0, 0, 0, 22, 0, 0, 0]);
header.writeUInt32LE(favicon.length, 14);
writeFileSync(out('public/favicon.ico'), Buffer.concat([header, favicon]));
