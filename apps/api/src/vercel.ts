// App web e API sullo stesso dominio su Vercel. Due usi:
// - demo (DEMO_MODE=true): dati di prova in memoria o in un database condiviso;
// - produzione (DEMO_MODE=false): database vero, solo i piani vengono caricati.
import { getRequestListener } from '@hono/node-server';
import { loadConfig } from './config';
import { buildContext } from './container';
import { createApp } from './http/app';
import { withDeterministicIds } from './lib/crypto';
import { seedDemo } from './seed/demo';
import { seedDemoOnce } from './seed/once';
import { seedCatalog } from './seed/catalog';

// Vercel può avviare più istanze, ognuna con la sua memoria: i dati demo hanno
// id fissi e le sessioni sono firmate, così nessuna istanza "dimentica" chi è entrato.
const config = loadConfig();
const memoryDemo = config.DEMO_MODE && config.STORE_DRIVER === 'memory';
config.statelessSessions = memoryDemo;
const ctx = await buildContext(config);
if (memoryDemo) await withDeterministicIds('bottega-demo-v1', () => seedDemo(ctx));
// Con un database condiviso i dati demo si caricano una volta sola.
else if (config.DEMO_MODE) await seedDemoOnce(ctx);
else await seedCatalog(ctx);
const app = createApp(ctx);

export default getRequestListener(app.fetch);
