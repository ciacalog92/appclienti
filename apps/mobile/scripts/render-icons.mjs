/**
 * Genera icona, icone Android, splash, favicon e icona per Safari dal
 * monogramma "B" d'oro su nero. Usa Chromium tramite Playwright.
 *   node scripts/render-icons.mjs
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const out = (f) => join(here, '..', f.startsWith('public/') ? '' : 'assets', f);

const NERO = '#0B0B0B';
/** Stessa "B" del monogramma nell'app (viewBox 20x24). */
const B =
  'M3 2h7.2c4 0 6.3 1.9 6.3 5 0 2.1-1.2 3.5-3 4.1 2.4.5 3.9 2.2 3.9 4.7 0 3.5-2.6 5.7-6.9 5.7H3V2zm4 3.3v4.9h2.9c1.9 0 3-.9 3-2.5S11.8 5.3 9.9 5.3H7zm0 8v5.4h3.3c2.1 0 3.3-1 3.3-2.7s-1.2-2.7-3.3-2.7H7z';

/** Monogramma moderno: B d'oro piena, centrata, su fondo nero con luce dall'alto. */
function monogram({ color = 'url(#oro)', bg = true, scale = 1 } = {}) {
  const k = 22 * scale; // 20x24 → ~440x528
  return `
  <defs>
    <linearGradient id="oro" x1="0" y1="0" x2="0.3" y2="1">
      <stop offset="0" stop-color="#F0D18A"/>
      <stop offset="0.5" stop-color="#D9AE55"/>
      <stop offset="1" stop-color="#A97F2C"/>
    </linearGradient>
    <radialGradient id="luce" cx="0.5" cy="0" r="1">
      <stop offset="0" stop-color="#2A2519"/>
      <stop offset="0.7" stop-color="${NERO}"/>
    </radialGradient>
  </defs>
  ${bg ? `<rect width="1024" height="1024" fill="url(#luce)"/>` : ''}
  <g transform="translate(${512 - 10.5 * k} ${512 - 12 * k}) scale(${k})"><path d="${B}" fill="${color}"/></g>`;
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
const browser = await chromium.launch();
for (const t of targets) {
  const p = await browser.newPage({ viewport: { width: t.size, height: t.size }, deviceScaleFactor: 1 });
  await p.setContent(t.html);
    await p.screenshot({ path: out(t.file), omitBackground: !!t.transparent, clip: { x: 0, y: 0, width: t.size, height: t.size } });
  await p.close();
  console.log('scritto', t.file);
}
await browser.close();
