import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CollectListings } from '../src/application/collect-listings.ts';
import type { ListingSource } from '../src/application/ports.ts';
import { PropertyCatalog } from '../src/application/property-catalog.ts';
import { SqliteCollectionLog } from '../src/infrastructure/persistence/sqlite-collection-log.ts';
import { openDatabase } from '../src/infrastructure/persistence/sqlite-database.ts';
import { SqliteListingRepository } from '../src/infrastructure/persistence/sqlite-listing-repository.ts';
import { criteria, listing, silentLogger } from './support/builders.ts';

function setUp() {
  const database = openDatabase(':memory:');
  const listings = new SqliteListingRepository(database);
  const log = new SqliteCollectionLog(database);
  let time = 1_000;
  const collect = (...sources: ListingSource[]) =>
    new CollectListings({ sources, listings, log, logger: silentLogger, now: () => new Date(time += 1_000) }).execute();
  return { listings, log, collect, catalog: new PropertyCatalog(listings, criteria) };
}

function source(name: string, urls: string[], isExhaustive = true, price = 320_000): ListingSource {
  return {
    name,
    collect: async (onListing) => {
      urls.forEach((url) => onListing(listing({ url, source: name, price })));
      return { isExhaustive };
    },
  };
}

describe('CollectListings', () => {
  it('keeps the other sources going when one fails', async () => {
    const { collect, listings, log } = setUp();
    const failing: ListingSource = { name: 'B', collect: async () => { throw new Error('panne'); } };
    const reports = await collect(source('A', ['https://a.test/1']), failing);
    assert.deepEqual(reports.map(({ error }) => error), [null, 'panne']);
    assert.equal(listings.findAll().length, 1);
    assert.equal(log.lastSuccessOf('B'), null);
  });

  it('retires missing adverts only after an exhaustive collection of their source', async () => {
    const { collect, listings } = setUp();
    const active = () => listings.findAll().filter(({ isActive }) => isActive).map(({ url }) => url);
    await collect(source('A', ['https://a.test/1', 'https://a.test/2']), source('B', ['https://b.test/1']));
    await collect(source('A', ['https://a.test/1'], false));
    assert.equal(active().length, 3);
    await collect(source('A', ['https://a.test/1']));
    assert.deepEqual(active(), ['https://a.test/1', 'https://b.test/1']);
  });

  it('records a price only when it changes', async () => {
    const { collect, listings } = setUp();
    for (const price of [330_000, 330_000, 310_000]) await collect(source('A', ['https://a.test/1'], true, price));
    assert.deepEqual(listings.findAll()[0]?.priceHistory.map((point) => point.price), [330_000, 310_000]);
  });
});

describe('PropertyCatalog', () => {
  it('hides rejected properties but keeps favourites that were withdrawn', async () => {
    const { collect, catalog, listings } = setUp();
    listings.save(listing({ url: 'https://a.test/big', source: 'A', price: 500_000 }), new Date(0));
    await collect(source('A', ['https://a.test/1'], false));
    const [entry] = catalog.list();
    assert.equal(catalog.list().length, 1);
    catalog.setFavorite(entry!.listing.id, true);
    listings.deactivateUnseenSince('A', new Date(1e9));
    assert.deepEqual(catalog.list().map(({ isActive, isFavorite }) => ({ isActive, isFavorite })), [{ isActive: false, isFavorite: true }]);
  });

  it('applies a favourite to every advert of the property', async () => {
    const { collect, catalog } = setUp();
    await collect(source('A', ['https://a.test/1']), source('B', ['https://b.test/1']));
    const [entry] = catalog.list();
    assert.equal(entry?.duplicates.length, 1);
    catalog.setFavorite(entry!.duplicates[0]!.id, true);
    assert.equal(catalog.list()[0]?.isFavorite, true);
    catalog.setFavorite(entry!.listing.id, false);
    assert.equal(catalog.list()[0]?.isFavorite, false);
    assert.equal(catalog.setFavorite(999, true), false);
  });
});
