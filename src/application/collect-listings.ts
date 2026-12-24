import type { CollectionLock, CollectionLog, ListingSource, ListingWriter, Logger, SourceReport } from './ports.ts';

export interface CollectListingsDependencies {
  readonly sources: readonly ListingSource[];
  readonly listings: ListingWriter;
  readonly log: CollectionLog;
  readonly lock: CollectionLock;
  readonly logger: Logger;
  readonly timeBudgetMs: number;
  readonly now?: () => Date;
}

/** Runs every source side by side; one failing source never affects the others. */
export class CollectListings {
  readonly #dependencies: CollectListingsDependencies;
  readonly #now: () => Date;

  constructor(dependencies: CollectListingsDependencies) {
    this.#dependencies = dependencies;
    this.#now = dependencies.now ?? (() => new Date());
  }

  isRunning(): Promise<boolean> {
    return this.#dependencies.lock.isHeld(this.#now());
  }

  /** Resolves to null when another collection is already in progress. */
  async execute(): Promise<SourceReport[] | null> {
    const { lock, sources, timeBudgetMs } = this.#dependencies;
    const startedAt = this.#now();
    if (!await lock.tryAcquire(startedAt)) return null;
    try {
      const deadline = new Date(startedAt.getTime() + timeBudgetMs);
      return await Promise.all(sources.map((source) => this.#collectFrom(source, deadline)));
    } finally {
      await lock.release();
    }
  }

  async #collectFrom(source: ListingSource, deadline: Date): Promise<SourceReport> {
    const { listings, log, logger } = this.#dependencies;
    const startedAt = this.#now();
    let listingCount = 0;
    let error: string | null = null;
    try {
      const { isExhaustive } = await source.collect({
        deadline,
        onSeen: (urls) => listings.markSeen(urls, this.#now()),
        onListing: async (listing) => {
          await listings.save(listing, this.#now());
          listingCount += 1;
        },
      });
      if (isExhaustive) await listings.deactivateUnseenSince(source.name, startedAt);
      logger.info(`${source.name} : ${listingCount} annonces lues`);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
      logger.warn(`${source.name} : échec, ${error}`);
    }
    const report = { source: source.name, finishedAt: this.#now(), listingCount, error };
    await log.record(report);
    return report;
  }
}
