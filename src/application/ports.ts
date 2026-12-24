import type { Listing, PropertyFacts, TrackedListing } from '../domain/listing.ts';

export interface CollectionRun {
  /** Past this date, a source stops reading and leaves the rest to the next run. */
  readonly deadline: Date;
  /** Adverts still online, whether or not this run has time to read them. */
  onSeen(urls: readonly string[]): Promise<void>;
  onListing(listing: Listing): Promise<void>;
}

export interface CollectionOutcome {
  /** True when every live advert of the source was seen, so the missing ones are gone. */
  readonly isExhaustive: boolean;
}

export interface ListingSource {
  readonly name: string;
  collect(run: CollectionRun): Promise<CollectionOutcome>;
}

export interface ListingExtractor {
  extract(advertText: string): Promise<PropertyFacts>;
}

export interface ExtractionCache {
  find(url: string, fingerprint: string): Promise<PropertyFacts | null>;
  store(url: string, fingerprint: string, facts: PropertyFacts): Promise<void>;
}

export interface ReadingHistory {
  /** Orders adverts by urgency: never read first, then the least recently read. */
  sortByUrgency(urls: readonly string[]): Promise<string[]>;
  markRead(url: string, readAt: Date): Promise<void>;
}

export interface ListingReader {
  findAll(): Promise<TrackedListing[]>;
}

export interface ListingWriter {
  save(listing: Listing, seenAt: Date): Promise<void>;
  markSeen(urls: readonly string[], seenAt: Date): Promise<void>;
  deactivateUnseenSince(source: string, date: Date): Promise<void>;
}

export interface FavoriteStore {
  setFavorite(listingIds: readonly number[], isFavorite: boolean): Promise<void>;
}

export interface SourceReport {
  readonly source: string;
  readonly finishedAt: Date;
  readonly listingCount: number;
  readonly error: string | null;
}

export interface CollectionLog {
  record(report: SourceReport): Promise<void>;
  latestReports(): Promise<SourceReport[]>;
  lastSuccessOf(source: string): Promise<Date | null>;
}

/** Shared by every server instance, so that two collections never overlap. */
export interface CollectionLock {
  tryAcquire(now: Date): Promise<boolean>;
  release(): Promise<void>;
  isHeld(now: Date): Promise<boolean>;
}

export interface LoginThrottle {
  isBlocked(address: string, now: Date): Promise<boolean>;
  recordFailure(address: string, now: Date): Promise<void>;
}

export interface Logger {
  info(message: string): void;
  warn(message: string): void;
}
