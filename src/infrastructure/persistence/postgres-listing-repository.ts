import type { FavoriteStore, ListingReader, ListingWriter } from '../../application/ports.ts';
import type { Listing, TrackedListing } from '../../domain/listing.ts';
import type { Database } from './database.ts';

interface ListingRow {
  id: number;
  content: Listing;
  first_seen_at: Date;
  is_active: boolean;
  is_favorite: boolean;
}

interface PriceRow {
  listing_id: number;
  price: number;
  observed_at: Date;
}

export class PostgresListingRepository implements ListingReader, ListingWriter, FavoriteStore {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  async findAll(): Promise<TrackedListing[]> {
    const [listings, prices] = await Promise.all([
      this.#database.query<ListingRow>('SELECT id, content, first_seen_at, is_active, is_favorite FROM listings ORDER BY id'),
      this.#database.query<PriceRow>('SELECT listing_id, price, observed_at FROM prices ORDER BY observed_at'),
    ]);
    const pricesByListing = Map.groupBy(prices.rows, (row) => row.listing_id);
    return listings.rows.map((row) => ({
      ...row.content,
      id: row.id,
      firstSeenAt: row.first_seen_at,
      isActive: row.is_active,
      isFavorite: row.is_favorite,
      priceHistory: (pricesByListing.get(row.id) ?? []).map(({ price, observed_at }) => ({ price, observedAt: observed_at })),
    }));
  }

  /** Also records the price, but only when it differs from the latest known one. */
  async save(listing: Listing, seenAt: Date): Promise<void> {
    await this.#database.query(`
      WITH saved AS (
        INSERT INTO listings (url, source, content, first_seen_at, last_seen_at) VALUES ($1, $2, $3, $4, $4)
        ON CONFLICT (url) DO UPDATE SET
          source = excluded.source, content = excluded.content, last_seen_at = excluded.last_seen_at, is_active = TRUE
        RETURNING id
      )
      INSERT INTO prices (listing_id, price, observed_at)
      SELECT id, $5::double precision, $4 FROM saved
      WHERE $5::double precision IS NOT NULL AND $5::double precision IS DISTINCT FROM (
        SELECT price FROM prices WHERE listing_id = saved.id ORDER BY observed_at DESC LIMIT 1
      )
    `, [listing.url, listing.source, JSON.stringify(listing), seenAt, listing.price]);
  }

  async markSeen(urls: readonly string[], seenAt: Date): Promise<void> {
    await this.#database.query('UPDATE listings SET last_seen_at = $2, is_active = TRUE WHERE url = ANY($1)', [urls, seenAt]);
  }

  async deactivateUnseenSince(source: string, date: Date): Promise<void> {
    await this.#database.query('UPDATE listings SET is_active = FALSE WHERE source = $1 AND last_seen_at < $2', [source, date]);
  }

  async setFavorite(listingIds: readonly number[], isFavorite: boolean): Promise<void> {
    await this.#database.query('UPDATE listings SET is_favorite = $2 WHERE id = ANY($1)', [listingIds, isFavorite]);
  }
}
