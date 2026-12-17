import { existsSync } from 'node:fs';
import { serve } from '@hono/node-server';
import { loadConfig } from './config';
import { buildContext } from './container';
import { runAllJobs } from './domain/jobs';
import { createApp } from './http/app';
import { DEMO_PASSWORD, DEMO_USERS, seedDemo } from './seed/demo';

// Variabili da apps/api/.env, se presente (quelle già impostate hanno la precedenza).
if (existsSync('.env')) process.loadEnvFile('.env');
const config = loadConfig();
const ctx = await buildContext(config);

if (config.generatedSecrets.length) {
  ctx.log.warn('Segreti generati al volo (validi fino al riavvio): impostali nelle variabili d’ambiente', { names: config.generatedSecrets });
}
if (config.DEMO_MODE && ctx.store.driver === 'memory') {
  await seedDemo(ctx);
}

const app = createApp(ctx);
const server = serve({ fetch: app.fetch, port: config.PORT }, (info) => {
  ctx.log.info('API Bottega Tech in ascolto', {
    port: info.port,
    store: ctx.store.driver,
    demo: config.DEMO_MODE,
    payments: ctx.payments.name,
    push: ctx.push.name,
    gestionale: ctx.gestionale.name,
    ...(config.DEMO_MODE ? { accessoDemo: `${DEMO_USERS.giulia.email} / ${DEMO_PASSWORD}` } : {}),
  });
});

let timer: NodeJS.Timeout | undefined;
if (config.JOBS_INTERVAL_SECONDS > 0) {
  let running = false;
  timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await runAllJobs(ctx);
    } catch (err) {
      ctx.log.error('Job pianificati non riusciti', { error: String(err) });
    } finally {
      running = false;
    }
  }, config.JOBS_INTERVAL_SECONDS * 1000);
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    clearInterval(timer);
    server.close(() => process.exit(0));
  });
}
