// Anteprima demo su Vercel: stesso dominio per app web e API, dati in memoria.
// I dati demo ripartono da zero quando la funzione viene riavviata.
import { getRequestListener } from '@hono/node-server';
import { loadConfig } from './config';
import { buildContext } from './container';
import { createApp } from './http/app';
import { seedDemo } from './seed/demo';

const config = loadConfig();
const ctx = await buildContext(config);
if (config.DEMO_MODE && ctx.store.driver === 'memory') await seedDemo(ctx);
const app = createApp(ctx);

export default getRequestListener(app.fetch);
