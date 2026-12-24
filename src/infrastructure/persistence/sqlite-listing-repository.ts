import type { DatabaseSync } from 'node:sqlite';
import type { FavoriteStore, ListingReader, ListingWriter } from '../../application/ports.ts';
import type { Listing, PricePoint, TrackedListing } from '../../domain/listing.ts';

interface ListingRow {
  id: number;
  content: string;
  first_seen_at: number;
  is_active: number;
  is_favorite: number;
}

interface PriceRow {
  listing_id: number;
  price: number;
  observed_at: number;
}

export class SqliteListingRepository implements ListingReader, ListingWriter, FavoriteStore {
  readonly #database: DatabaseSync;

  constructor(database: DatabaseSync) {
    this.#database = database;
  }

  findAll(): TrackedListing[] {
    const prices = this.#database.prepare('SELECT * FROM prices ORDER BY observed_at').all() as unknown as PriceRow[];
    const pricesByListing = Map.groupBy(prices, (row) => row.listing_id);
    const rows = this.#database.prepare('SELECT * FROM listings ORDER BY id').all() as unknown as ListingRow[];
    return rows.map((row) => ({
      ...JSON.parse(row.content) as Listing,
      id: row.id,
      firstSeenAt: new Date(row.first_seen_at),
      isActive: row.is_active === 1,
      isFavorite: row.is_favorite === 1,
      priceHistory: (pricesByListing.get(row.id) ?? []).map(toPricePoint),
    }));
  }

  save(listing: Listing, seenAt: Date): void {
    const row = this.#database.prepare(`
      INSERT INTO listings (url, source, content, first_seen_at, last_seen_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (url) DO UPDATE SET
        source = excluded.source, content = excluded.content, last_seen_at = excluded.last_seen_at, is_active = 1
      RETURNING id
    `).get(listing.url, listing.source, JSON.stringify(listing), seenAt.getTime(), seenAt.getTime()) as { id: number };
    if (listing.price !== null) this.#recordPrice(row.id, listing.price, seenAt);
  }

  deactivateUnseenSince(source: string, date: Date): void {
    this.#database.prepare('UPDATE listings SET is_active = 0 WHERE source = ? AND last_seen_at < ?')
      .run(source, date.getTime());
  }

  setFavorite(listingIds: readonly number[], isFavorite: boolean): void {
    const update = this.#database.prepare('UPDATE listings SET is_favorite = ? WHERE id = ?');
    for (const id of listingIds) update.run(Number(isFavorite), id);
  }

  #recordPrice(listingId: number, price: number, observedAt: Date): void {
    const latest = this.#database
      .prepare('SELECT price FROM prices WHERE listing_id = ? ORDER BY observed_at DESC LIMIT 1')
      .get(listingId) as { price: number } | undefined;
    if (latest?.price === price) return;
    this.#database.prepare('INSERT INTO prices (listing_id, price, observed_at) VALUES (?, ?, ?)')
      .run(listingId, price, observedAt.getTime());
  }
}

function toPricePoint({ price, observed_at }: PriceRow): PricePoint {
  return { price, observedAt: new Date(observed_at) };
}
