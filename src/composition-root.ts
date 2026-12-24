import { CollectListings } from './application/collect-listings.ts';
import type { ListingSource, Logger } from './application/ports.ts';
import { PropertyCatalog } from './application/property-catalog.ts';
import { SEARCH_CRITERIA, type Environment } from './config.ts';
import { GlmChatModel } from './infrastructure/extraction/glm-chat-model.ts';
import { LlmListingExtractor } from './infrastructure/extraction/llm-listing-extractor.ts';
import { PolitePageFetcher } from './infrastructure/http/polite-page-fetcher.ts';
import { SqliteCollectionLog } from './infrastructure/persistence/sqlite-collection-log.ts';
import { openDatabase } from './infrastructure/persistence/sqlite-database.ts';
import { SqliteExtractionCache } from './infrastructure/persistence/sqlite-extraction-cache.ts';
import { SqliteListingRepository } from './infrastructure/persistence/sqlite-listing-repository.ts';
import { StreamEstateSource } from './infrastructure/sources/stream-estate-source.ts';
import { WEBSITES } from './infrastructure/sources/website-definitions.ts';
import { WebsiteSource } from './infrastructure/sources/website-source.ts';

/** The only place that knows which implementation stands behind each port. */
export function createApplication(environment: Environment) {
  const criteria = SEARCH_CRITERIA;
  const logger: Logger = { info: (message) => console.log(message), warn: (message) => console.warn(message) };
  const database = openDatabase(environment.DATABASE_PATH);
  const listings = new SqliteListingRepository(database);
  const log = new SqliteCollectionLog(database);

  const websiteDependencies = {
    fetcher: new PolitePageFetcher({ userAgent: 'ImmoVeillePerso/1.0 (personal, low-frequency)', delayMs: 1_500, timeoutMs: 45_000 }),
    extractor: new LlmListingExtractor(new GlmChatModel({ apiKey: environment.GLM_API_KEY, model: environment.GLM_MODEL })),
    cache: new SqliteExtractionCache(database),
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

  return {
    criteria,
    logger,
    log,
    catalog: new PropertyCatalog(listings, criteria),
    collection: new CollectListings({ sources, listings, log, logger }),
  };
}
