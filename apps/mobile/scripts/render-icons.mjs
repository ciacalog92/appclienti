/**
 * Genera icona, icone Android, splash e favicon dal monogramma "B" della
 * bottega (oro foglia su nero insegna). Usa Chromium tramite Playwright.
 *   node scripts/render-icons.mjs
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const fontPath = require.resolve('@expo-google-fonts/bodoni-moda/600SemiBold/BodoniModa_600SemiBold.ttf');
const font = readFileSync(fontPath).toString('base64');
const out = (f) => join(here, '..', 'assets', f);

const NERO = '#17140F';

/** Monogramma: cornice a doppio filetto con angoli quadri e B in Bodoni. */
function monogram({ color = 'url(#oro)', frame = true, aged = true } = {}) {
  return `
  <defs>
    <linearGradient id="oro" x1="0" y1="0" x2="0.35" y2="1">
      <stop offset="0" stop-color="#E6CB80"/>
      <stop offset="0.45" stop-color="#C9A24B"/>
      <stop offset="1" stop-color="#9C7B2F"/>
    </linearGradient>
    <filter id="grana" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n"/>
      <feColorMatrix type="saturate" values="0" in="n" result="g"/>
      <feComponentTransfer in="g" result="a"><feFuncA type="table" tableValues="0 0.10"/></feComponentTransfer>
      <feComposite in="a" in2="SourceGraphic" operator="in"/>
    </filter>
    <radialGradient id="vignetta" cx="0.5" cy="0.45" r="0.75">
      <stop offset="0.55" stop-color="#000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.45"/>
    </radialGradient>
  </defs>
  ${frame ? `
  <rect x="212" y="212" width="600" height="600" fill="none" stroke="${color}" stroke-width="16"/>
  <rect x="240" y="240" width="544" height="544" fill="none" stroke="${color}" stroke-width="6"/>
  <rect x="204" y="204" width="34" height="34" fill="${color}"/>
  <rect x="786" y="204" width="34" height="34" fill="${color}"/>
  <rect x="204" y="786" width="34" height="34" fill="${color}"/>
  <rect x="786" y="786" width="34" height="34" fill="${color}"/>` : ''}
  <text x="512" y="660" text-anchor="middle" font-family="Bodoni" font-size="440" fill="${color}">B</text>
  ${aged ? `<rect x="0" y="0" width="1024" height="1024" fill="url(#vignetta)"/>
  <rect x="0" y="0" width="1024" height="1024" fill="#fff" filter="url(#grana)"/>` : ''}`;
}

function page(svgBody, { size = 1024, background = NERO } = {}) {
  return `<!doctype html><html><head><style>
    @font-face { font-family: Bodoni; src: url(data:font/ttf;base64,${font}); }
    html,body { margin:0; background:${background}; }
    svg { display:block; }
  </style></head><body>
  <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${svgBody}</svg>
  </body></html>`;
}

const targets = [
  { file: 'icon.png', size: 1024, html: page(`<rect width="1024" height="1024" fill="${NERO}"/>${monogram()}`) },
  // Android: il primo piano sta nella zona sicura (66%), lo sfondo è a parte.
  { file: 'android-icon-foreground.png', size: 512, transparent: true, html: page(`<g transform="translate(512 512) scale(0.78) translate(-512 -512)">${monogram({ aged: false })}</g>`, { size: 512, background: 'transparent' }) },
  { file: 'android-icon-background.png', size: 512, html: page(`<rect width="1024" height="1024" fill="${NERO}"/>`, { size: 512 }) },
  { file: 'android-icon-monochrome.png', size: 432, transparent: true, html: page(`<g transform="translate(512 512) scale(0.78) translate(-512 -512)">${monogram({ color: '#fff', aged: false })}</g>`, { size: 432, background: 'transparent' }) },
  { file: 'splash-icon.png', size: 1024, transparent: true, html: page(monogram({ aged: false }), { size: 1024, background: 'transparent' }) },
  { file: 'favicon.png', size: 48, html: page(`<rect width="1024" height="1024" fill="${NERO}"/>${monogram({ frame: false, aged: false })}`, { size: 48 }) },
];

const browser = await chromium.launch();
for (const t of targets) {
  const p = await browser.newPage({ viewport: { width: t.size, height: t.size }, deviceScaleFactor: 1 });
  await p.setContent(t.html);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: out(t.file), omitBackground: !!t.transparent, clip: { x: 0, y: 0, width: t.size, height: t.size } });
  await p.close();
  console.log('scritto', t.file);
}
await browser.close();
