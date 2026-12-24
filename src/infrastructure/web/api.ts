import { Hono } from 'hono';
import { csrf } from 'hono/csrf';
import { secureHeaders } from 'hono/secure-headers';
import type { CollectListings } from '../../application/collect-listings.ts';
import type { CollectionLog, Logger } from '../../application/ports.ts';
import type { PropertyCatalog } from '../../application/property-catalog.ts';
import type { SearchCriteria } from '../../domain/search-criteria.ts';
import { requireSession, sessionRoutes, type AuthenticationOptions } from './authentication.ts';

export interface ApiDependencies {
  readonly catalog: Pick<PropertyCatalog, 'list' | 'setFavorite'>;
  readonly collection: Pick<CollectListings, 'execute' | 'isRunning'>;
  readonly log: Pick<CollectionLog, 'latestReports'>;
  readonly criteria: SearchCriteria;
  readonly authentication: AuthenticationOptions;
  readonly logger: Logger;
  /** Lets work go on after the response, which serverless platforms need to be told. */
  readonly runInBackground: (work: Promise<unknown>) => void;
}

export function createApi(dependencies: ApiDependencies): Hono {
  const { catalog, collection, log, criteria, authentication, logger, runInBackground } = dependencies;
  const api = new Hono().basePath('/api');

  api.use(secureHeaders(), csrf());
  api.use(async (context, next) => {
    await next();
    context.header('cache-control', 'private, no-store');
  });
  api.route('/session', sessionRoutes(authentication));

  // Every route declared below this line requires a session.
  api.use(requireSession(authentication));

  api.get('/properties', async (context) => {
    const [properties, sources, isCollecting] = await Promise.all([catalog.list(), log.latestReports(), collection.isRunning()]);
    return context.json({ criteria, isCollecting, sources, properties });
  });

  api.post('/collection', (context) => {
    runInBackground(collection.execute().catch((error: Error) => logger.warn(`Collecte en échec : ${error.message}`)));
    return context.json({ isCollecting: true }, 202);
  });

  api.on(['PUT', 'DELETE'], '/listings/:id{[0-9]{1,9}}/favorite', async (context) => {
    const found = await catalog.setFavorite(Number(context.req.param('id')), context.req.method === 'PUT');
    return context.json({ found }, found ? 200 : 404);
  });

  api.notFound((context) => context.json({ error: 'Introuvable' }, 404));
  api.onError((error, context) => {
    if ('getResponse' in error) return error.getResponse();
    logger.warn(`Requête en échec : ${error.message}`);
    return context.json({ error: 'Erreur interne' }, 500);
  });
  return api;
}
