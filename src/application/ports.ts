import type { Listing, PropertyFacts, TrackedListing } from '../domain/listing.ts';

export interface CollectionOutcome {
  /** True when every live advert of the source was seen, so the missing ones are gone. */
  readonly isExhaustive: boolean;
}

export interface ListingSource {
  readonly name: string;
  collect(onListing: (listing: Listing) => void): Promise<CollectionOutcome>;
}

export interface ListingExtractor {
  extract(advertText: string): Promise<PropertyFacts>;
}

export interface ExtractionCache {
  find(url: string, fingerprint: string): PropertyFacts | null;
  store(url: string, fingerprint: string, facts: PropertyFacts): void;
}

export interface ListingReader {
  findAll(): TrackedListing[];
}

export interface ListingWriter {
  save(listing: Listing, seenAt: Date): void;
  deactivateUnseenSince(source: string, date: Date): void;
}

export interface FavoriteStore {
  setFavorite(listingIds: readonly number[], isFavorite: boolean): void;
}

export interface SourceReport {
  readonly source: string;
  readonly finishedAt: Date;
  readonly listingCount: number;
  readonly error: string | null;
}

export interface CollectionLog {
  record(report: SourceReport): void;
  latestReports(): SourceReport[];
  lastSuccessOf(source: string): Date | null;
}

export interface Logger {
  info(message: string): void;
  warn(message: string): void;
}
