// Anteprima demo su Vercel (Build Output API v3): app web statica + API demo
// sullo stesso dominio. Dati in memoria, pagamenti simulati, nessuna push reale.
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

const out = '.vercel/output';
rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}/functions/api.func`, { recursive: true });

execSync(`npx expo export --platform web --output-dir ../../${out}/static`, {
  cwd: 'apps/mobile',
  stdio: 'inherit',
  env: { ...process.env, EXPO_PUBLIC_API_URL: 'same-origin', EXPO_NO_TELEMETRY: '1' },
});

await build({
  entryPoints: ['apps/api/src/vercel.ts'],
  outfile: `${out}/functions/api.func/index.mjs`,
  bundle: true,
  // pdfkit e le sue dipendenze leggono file di dati dal disco: restano in node_modules.
  external: ['pdfkit'],
  platform: 'node',
  format: 'esm',
  target: 'node22',
  banner: {
    js: "import{createRequire as __cr}from'module';import{fileURLToPath as __fu}from'url';import{dirname as __dn}from'path';const require=__cr(import.meta.url);const __filename=__fu(import.meta.url);const __dirname=__dn(__filename);",
  },
  logLevel: 'warning',
});
const pdfkit = JSON.parse(readFileSync('node_modules/pdfkit/package.json', 'utf8')).version;
writeFileSync(`${out}/functions/api.func/package.json`, JSON.stringify({ type: 'module', dependencies: { pdfkit } }));
execSync('npm install --omit=dev --no-audit --no-fund --no-package-lock', { cwd: `${out}/functions/api.func`, stdio: 'inherit' });
writeFileSync(
  `${out}/functions/api.func/.vc-config.json`,
  JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 30 }),
);
writeFileSync(
  `${out}/config.json`,
  JSON.stringify({
    version: 3,
    routes: [
      { src: '^/v1/(.*)$', dest: '/api' },
      { handle: 'filesystem' },
      { src: '^/(.*)$', dest: '/index.html' },
    ],
  }),
);
console.log('Anteprima pronta in', out);
