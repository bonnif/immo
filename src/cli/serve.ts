import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { createApplication } from '../composition-root.ts';
import { readEnvironment } from '../config.ts';

const environment = readEnvironment();
const { createApi } = createApplication(environment);

// This process stays alive, so background work needs no special care.
const app = new Hono()
  .route('/', createApi(() => {}))
  .use(serveStatic({ root: './public' }));

serve({ fetch: app.fetch, port: environment.PORT, hostname: '127.0.0.1' }, () => {
  console.log(`Site prêt : http://127.0.0.1:${environment.PORT}`);
});
