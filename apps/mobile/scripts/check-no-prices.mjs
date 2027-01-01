/**
 * Controllo automatico: nessun prezzo o sconto scritto fisso nel codice
 * dell'app. Tutti gli importi devono arrivare dall'API (in centesimi) e
 * passare da formatEuro. Esce con errore se trova qualcosa.
 *   node scripts/check-no-prices.mjs
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../src', import.meta.url));
const rules = [
  { re: /€/, why: 'simbolo dell’euro nel codice' },
  { re: /\b\d+(?:[.,]\d{1,2})?\s*(?:euro|eur)\b/i, why: 'importo in euro scritto a mano' },
  { re: /formatEuro(?:Range)?\(\s*-?\d/, why: 'formatEuro con un numero fisso' },
  { re: /\b\w*(?:cents|Cents|price|Price)\s*[:=]\s*-?\d/, why: 'prezzo assegnato a un numero fisso' },
  { re: /-\s?\d{1,2}\s?%/, why: 'sconto percentuale scritto a mano' },
];

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(tsx?|jsx?)$/.test(name)) yield p;
  }
}

const problems = [];
for (const file of files(root)) {
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (line.trim().startsWith('//') || line.trim().startsWith('*')) return;
      for (const r of rules) if (r.re.test(line)) problems.push(`${relative(root, file)}:${i + 1}  ${r.why}\n    ${line.trim()}`);
    });
}

if (problems.length) {
  console.error(`Prezzi scritti fissi nell'app (${problems.length}):\n${problems.join('\n')}`);
  process.exit(1);
}
console.log('Nessun prezzo fisso nel codice dell’app.');
