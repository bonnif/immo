import { createApplication } from '../composition-root.ts';
import { PUBLIC_DIRECTORY, readEnvironment } from '../config.ts';
import { createHttpServer } from '../infrastructure/web/http-server.ts';

const COLLECTION_INTERVAL_MS = 12 * 60 * 60 * 1_000;
const STALENESS_CHECK_MS = 10 * 60 * 1_000;

const environment = readEnvironment();
const { catalog, collection, log, criteria, logger } = createApplication(environment);

function collectIfStale(): void {
  const latest = Math.max(0, ...log.latestReports().map(({ finishedAt }) => finishedAt.getTime()));
  if (Date.now() - latest >= COLLECTION_INTERVAL_MS) void collection.execute();
}

createHttpServer({ catalog, collection, log, criteria, logger, publicDirectory: PUBLIC_DIRECTORY })
  .listen(environment.PORT, environment.HOST, () => {
    logger.info(`Site prêt : http://${environment.HOST}:${environment.PORT}`);
    collectIfStale();
    setInterval(collectIfStale, STALENESS_CHECK_MS);
  });
