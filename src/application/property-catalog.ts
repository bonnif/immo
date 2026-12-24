import type { TrackedListing } from '../domain/listing.ts';
import { groupByProperty, type PropertyGroup } from '../domain/property-group.ts';
import { evaluate, type SearchCriteria, type Verdict } from '../domain/search-criteria.ts';
import type { FavoriteStore, ListingReader } from './ports.ts';

export interface CatalogEntry {
  readonly listing: TrackedListing;
  readonly duplicates: readonly TrackedListing[];
  readonly verdict: Verdict;
  readonly isFavorite: boolean;
  readonly isActive: boolean;
}

/** The properties worth showing: live ones that fit the criteria, plus every favourite. */
export class PropertyCatalog {
  readonly #listings: ListingReader & FavoriteStore;
  readonly #criteria: SearchCriteria;

  constructor(listings: ListingReader & FavoriteStore, criteria: SearchCriteria) {
    this.#listings = listings;
    this.#criteria = criteria;
  }

  async list(): Promise<CatalogEntry[]> {
    return (await this.#groups())
      .map((group) => this.#toEntry(group))
      .filter((entry) => entry.isFavorite || (entry.isActive && entry.verdict !== 'reject'));
  }

  /** Applies to every advert of the property. Returns false when the listing is unknown. */
  async setFavorite(listingId: number, isFavorite: boolean): Promise<boolean> {
    const group = (await this.#groups()).find((listings) => listings.some(({ id }) => id === listingId));
    if (!group) return false;
    await this.#listings.setFavorite(group.map(({ id }) => id), isFavorite);
    return true;
  }

  async #groups(): Promise<PropertyGroup[]> {
    const rank = { match: 0, uncertain: 1, reject: 2 } as const;
    const relevance = (listing: TrackedListing) => (listing.isActive ? 0 : 3) + rank[evaluate(listing, this.#criteria)];
    // The first listing of a group represents it, so the most relevant ones go first.
    return groupByProperty((await this.#listings.findAll()).toSorted((a, b) => relevance(a) - relevance(b) || a.id - b.id));
  }

  #toEntry(group: PropertyGroup): CatalogEntry {
    const [listing, ...duplicates] = group;
    return {
      listing,
      duplicates,
      verdict: evaluate(listing, this.#criteria),
      isFavorite: group.some(({ isFavorite }) => isFavorite),
      isActive: listing.isActive,
    };
  }
}
