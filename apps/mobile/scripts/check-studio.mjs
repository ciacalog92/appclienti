/**
 * Verifica colori e modalità di lettura senza avviare Expo o chiamare l'API.
 * Node 22.6+ con `node --experimental-strip-types scripts/check-studio.mjs`.
 */
import assert from 'node:assert/strict';
import { applyScheme, brand, palette, touch, SENIOR_SCALE, typeScale } from '../src/theme/tokens.ts';

function luminance(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i);
  const [r, g, b] = hex.slice(1).match(/../g).map((part) => {
    const n = parseInt(part, 16) / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
let checks = 0;
function contrast(text, background, minimum = 4.5) {
  const values = [text, background].map(luminance);
  const ratio = (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
  assert.ok(ratio >= minimum, `${text} su ${background}: ${ratio.toFixed(2)}`);
  checks++;
}
const day = { ...palette };
for (const scheme of ['light', 'dark']) {
  applyScheme(scheme);
  const p = palette;
  assert.notEqual(p.nero, p.avorio);
  for (const bg of [p.nero, p.neroRialzato, p.neroRialzato2]) {
    for (const fg of [p.avorio, p.avorioSpento, p.avorioTenue, p.oro, p.verdeSulNero, p.sienaSulNero]) contrast(fg, bg);
  }
  for (const bg of [p.oroPieno, p.oroPremuto, brand.oroChiaro, brand.oroScuro]) contrast(p.suOro, bg);
  for (const fg of [p.inchiostro, p.inchiostroSpento, p.oroBrunito, p.verde, p.siena]) contrast(fg, p.carta);
  contrast(p.suInchiostro, p.inchiostro);
  contrast(p.oro, p.oroVelo);
  contrast(p.avorioSpento, p.oroVelo);
  contrast(p.sienaSulNero, p.sienaVelo);
  contrast(p.verdeSulNero, p.verdeVelo);
  contrast(p.bordoCampo, p.neroRialzato, 3);
}
applyScheme('light');
assert.deepEqual(palette, day);
for (const bg of [brand.fondo, brand.riflesso, brand.pannello]) {
  for (const fg of [brand.testo, brand.secondario, brand.oro]) contrast(fg, bg);
}
assert.ok(touch.standard >= 44 && touch.senior > touch.standard && SENIOR_SCALE >= 1.25);
for (const font of Object.values(typeScale)) assert.ok(font.line > font.size);
console.log(`${checks} verifiche di contrasto superate, tema e scala tipografica coerenti.`);
