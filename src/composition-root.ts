import { CollectListings } from './application/collect-listings.ts';
import type { ListingSource, Logger } from './application/ports.ts';
import { PropertyCatalog } from './application/property-catalog.ts';
import { SEARCH_CRITERIA, type Environment } from './config.ts';
import { GlmChatModel } from './infrastructure/extraction/glm-chat-model.ts';
import { LlmListingExtractor } from './infrastructure/extraction/llm-listing-extractor.ts';
import { PolitePageFetcher } from './infrastructure/http/polite-page-fetcher.ts';
import { PostgresAdvertMemory } from './infrastructure/persistence/postgres-advert-memory.ts';
import { PostgresCollectionLock } from './infrastructure/persistence/postgres-collection-lock.ts';
import { PostgresCollectionLog } from './infrastructure/persistence/postgres-collection-log.ts';
import { connectToPostgres } from './infrastructure/persistence/postgres-database.ts';
import { PostgresListingRepository } from './infrastructure/persistence/postgres-listing-repository.ts';
import { PostgresLoginThrottle } from './infrastructure/persistence/postgres-login-throttle.ts';
import { StreamEstateSource } from './infrastructure/sources/stream-estate-source.ts';
import { WEBSITES } from './infrastructure/sources/website-definitions.ts';
import { WebsiteSource } from './infrastructure/sources/website-source.ts';
import { createApi, type ApiDependencies } from './infrastructure/web/api.ts';

// Vercel stops a function after 5 minutes: keep a margin to finish the advert being read.
const COLLECTION_BUDGET_MS = 230_000;
const LOCK_LIFETIME_MS = 6 * 60 * 1_000;

/** The only place that knows which implementation stands behind each port. */
export function createApplication(environment: Environment) {
  const criteria = SEARCH_CRITERIA;
  const logger: Logger = { info: (message) => console.log(message), warn: (message) => console.warn(message) };
  const database = connectToPostgres(environment.DATABASE_URL);
  const listings = new PostgresListingRepository(database);
  const log = new PostgresCollectionLog(database);
  const memory = new PostgresAdvertMemory(database);

  const websiteDependencies = {
    fetcher: new PolitePageFetcher({ userAgent: 'ImmoVeillePerso/1.0 (personal, low-frequency)', delayMs: 1_500, timeoutMs: 45_000 }),
    extractor: new LlmListingExtractor(new GlmChatModel({ apiKey: environment.GLM_API_KEY, model: environment.GLM_MODEL })),
    cache: memory,
    history: memory,
    logger,
    rooms: criteria.rooms,
  };
  const sources: ListingSource[] = WEBSITES.map((website) => new WebsiteSource(website, websiteDependencies));
  if (environment.STREAM_ESTATE_API_KEY) {
    sources.push(new StreamEstateSource({
      apiKey: environment.STREAM_ESTATE_API_KEY,
      criteria,
      lastSuccess: () => log.lastSuccessOf('Stream Estate'),
    }));
  }

  const catalog = new PropertyCatalog(listings, criteria);
  const collection = new CollectListings({
    sources, listings, log, logger,
    lock: new PostgresCollectionLock(database, LOCK_LIFETIME_MS),
    timeBudgetMs: COLLECTION_BUDGET_MS,
  });

  return {
    catalog,
    collection,
    close: () => database.close(),
    createApi: (runInBackground: ApiDependencies['runInBackground']) => createApi({
      catalog, collection, log, criteria, logger, runInBackground,
      authentication: {
        password: environment.APP_PASSWORD,
        sessionSecret: environment.SESSION_SECRET,
        throttle: new PostgresLoginThrottle(database),
      },
    }),
  };
}
