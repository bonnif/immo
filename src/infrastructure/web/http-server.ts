import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { CollectListings } from '../../application/collect-listings.ts';
import type { CollectionLog, Logger } from '../../application/ports.ts';
import type { PropertyCatalog } from '../../application/property-catalog.ts';
import type { SearchCriteria } from '../../domain/search-criteria.ts';
import { readStaticFile } from './static-files.ts';

export interface HttpServerDependencies {
  readonly catalog: Pick<PropertyCatalog, 'list' | 'setFavorite'>;
  readonly collection: Pick<CollectListings, 'execute' | 'isRunning'>;
  readonly log: Pick<CollectionLog, 'latestReports'>;
  readonly criteria: SearchCriteria;
  readonly publicDirectory: string;
  readonly logger: Logger;
}

const FAVORITE_PATH = /^\/api\/listings\/(\d+)\/favorite$/;
const SECURITY_HEADERS = {
  'content-security-policy': "default-src 'self'; img-src 'self' https: data:; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
};

export function createHttpServer(dependencies: HttpServerDependencies): Server {
  return createServer((request, response) => {
    handle(dependencies, request, response).catch((error: Error) => {
      dependencies.logger.warn(`Requête en échec : ${error.message}`);
      if (!response.headersSent) sendJson(response, 500, { error: 'Erreur interne' });
    });
  });
}

async function handle(dependencies: HttpServerDependencies, request: IncomingMessage, response: ServerResponse) {
  const pathname = URL.parse(request.url ?? '/', 'http://localhost')?.pathname ?? '/';
  const route = `${request.method} ${pathname}`;
  if (request.method !== 'GET' && isCrossSite(request)) return sendJson(response, 403, { error: 'Origine refusée' });

  if (route === 'GET /api/properties') return sendJson(response, 200, describeState(dependencies));
  if (route === 'POST /api/collection') {
    void dependencies.collection.execute();
    return sendJson(response, 202, { isCollecting: true });
  }
  const listingId = FAVORITE_PATH.exec(pathname)?.[1];
  if (listingId && (request.method === 'PUT' || request.method === 'DELETE')) {
    const found = dependencies.catalog.setFavorite(Number(listingId), request.method === 'PUT');
    return sendJson(response, found ? 200 : 404, { found });
  }
  const file = request.method === 'GET' ? await readStaticFile(dependencies.publicDirectory, pathname) : null;
  if (!file) return sendJson(response, 404, { error: 'Introuvable' });
  response.writeHead(200, { ...SECURITY_HEADERS, 'content-type': file.contentType, 'cache-control': 'no-cache' });
  response.end(file.body);
}

function describeState({ catalog, collection, log, criteria }: HttpServerDependencies) {
  return {
    criteria,
    isCollecting: collection.isRunning,
    sources: log.latestReports(),
    properties: catalog.list(),
  };
}

/** Stops other websites from triggering actions through the visitor's browser. */
function isCrossSite(request: IncomingMessage): boolean {
  const { origin, host } = request.headers;
  return origin !== undefined && URL.parse(origin)?.host !== host;
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { ...SECURITY_HEADERS, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  response.end(JSON.stringify(body));
}
