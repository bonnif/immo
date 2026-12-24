import type { CollectionLog, ListingSource, ListingWriter, Logger, SourceReport } from './ports.ts';

export interface CollectListingsDependencies {
  readonly sources: readonly ListingSource[];
  readonly listings: ListingWriter;
  readonly log: CollectionLog;
  readonly logger: Logger;
  readonly now?: () => Date;
}

/** Runs every source side by side; one failing source never affects the others. */
export class CollectListings {
  readonly #dependencies: CollectListingsDependencies;
  readonly #now: () => Date;
  #running: Promise<SourceReport[]> | null = null;

  constructor(dependencies: CollectListingsDependencies) {
    this.#dependencies = dependencies;
    this.#now = dependencies.now ?? (() => new Date());
  }

  get isRunning(): boolean {
    return this.#running !== null;
  }

  /** Concurrent calls share the collection already in progress. */
  execute(): Promise<SourceReport[]> {
    this.#running ??= Promise.all(this.#dependencies.sources.map((source) => this.#collectFrom(source)))
      .finally(() => { this.#running = null; });
    return this.#running;
  }

  async #collectFrom(source: ListingSource): Promise<SourceReport> {
    const { listings, log, logger } = this.#dependencies;
    const startedAt = this.#now();
    let listingCount = 0;
    let error: string | null = null;
    try {
      const { isExhaustive } = await source.collect((listing) => {
        listings.save(listing, this.#now());
        listingCount += 1;
      });
      if (isExhaustive) listings.deactivateUnseenSince(source.name, startedAt);
      logger.info(`${source.name} : ${listingCount} annonces lues${isExhaustive ? '' : ' (collecte partielle)'}`);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
      logger.warn(`${source.name} : échec, ${error}`);
    }
    const report = { source: source.name, finishedAt: this.#now(), listingCount, error };
    log.record(report);
    return report;
  }
}
