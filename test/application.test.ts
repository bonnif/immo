import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CollectListings } from '../src/application/collect-listings.ts';
import type { ListingSource } from '../src/application/ports.ts';
import { PropertyCatalog } from '../src/application/property-catalog.ts';
import { PostgresCollectionLock } from '../src/infrastructure/persistence/postgres-collection-lock.ts';
import { PostgresCollectionLog } from '../src/infrastructure/persistence/postgres-collection-log.ts';
import { PostgresListingRepository } from '../src/infrastructure/persistence/postgres-listing-repository.ts';
import { criteria, listing, silentLogger } from './support/builders.ts';
import { emptyDatabase } from './support/database.ts';

async function setUp() {
  const database = await emptyDatabase();
  const listings = new PostgresListingRepository(database);
  const log = new PostgresCollectionLog(database);
  const lock = new PostgresCollectionLock(database, 60_000);
  let time = 1_000;
  const collect = (...sources: ListingSource[]) => new CollectListings({
    sources, listings, log, lock, logger: silentLogger, timeBudgetMs: 1_000, now: () => new Date(time += 1_000),
  }).execute();
  return { listings, log, lock, collect, catalog: new PropertyCatalog(listings, criteria) };
}

function source(name: string, urls: string[], isExhaustive = true, price = 320_000): ListingSource {
  return {
    name,
    collect: async ({ onListing }) => {
      for (const url of urls) await onListing(listing({ url, source: name, price }));
      return { isExhaustive };
    },
  };
}

describe('CollectListings', () => {
  it('keeps the other sources going when one fails', async () => {
    const { collect, listings, log } = await setUp();
    const failing: ListingSource = { name: 'B', collect: async () => { throw new Error('panne'); } };
    const reports = await collect(source('A', ['https://a.test/1']), failing);
    assert.deepEqual(reports?.map(({ error }) => error), [null, 'panne']);
    assert.equal((await listings.findAll()).length, 1);
    assert.equal(await log.lastSuccessOf('B'), null);
  });

  it('retires missing adverts only after an exhaustive collection of their source', async () => {
    const { collect, listings } = await setUp();
    const active = async () => (await listings.findAll()).filter(({ isActive }) => isActive).map(({ url }) => url);
    await collect(source('A', ['https://a.test/1', 'https://a.test/2']), source('B', ['https://b.test/1']));
    await collect(source('A', ['https://a.test/1'], false));
    assert.equal((await active()).length, 3);
    await collect(source('A', ['https://a.test/1']));
    assert.deepEqual((await active()).sort(), ['https://a.test/1', 'https://b.test/1']);
  });

  it('keeps an advert that is still online but was not read this time', async () => {
    const { collect, listings } = await setUp();
    await collect(source('A', ['https://a.test/1']));
    await collect({
      name: 'A',
      collect: async ({ onSeen }) => {
        await onSeen(['https://a.test/1']);
        return { isExhaustive: true };
      },
    });
    assert.equal((await listings.findAll())[0]?.isActive, true);
  });

  it('records a price only when it changes', async () => {
    const { collect, listings } = await setUp();
    for (const price of [330_000, 330_000, 310_000]) await collect(source('A', ['https://a.test/1'], true, price));
    assert.deepEqual((await listings.findAll())[0]?.priceHistory.map((point) => point.price), [330_000, 310_000]);
  });

  it('refuses to overlap another collection, then releases the lock', async () => {
    const { collect, lock } = await setUp();
    await lock.tryAcquire(new Date(0));
    assert.equal(await collect(source('A', [])), null);
    await lock.release();
    assert.notEqual(await collect(source('A', [])), null);
    assert.equal(await lock.isHeld(new Date(0)), false);
  });
});

describe('PostgresCollectionLock', () => {
  it('expires when its holder disappeared', async () => {
    const { lock } = await setUp();
    assert.equal(await lock.tryAcquire(new Date(0)), true);
    assert.equal(await lock.tryAcquire(new Date(59_999)), false);
    assert.equal(await lock.tryAcquire(new Date(60_000)), true);
  });
});

describe('PropertyCatalog', () => {
  it('hides rejected properties but keeps favourites that were withdrawn', async () => {
    const { collect, catalog, listings } = await setUp();
    await listings.save(listing({ url: 'https://a.test/big', source: 'A', price: 500_000 }), new Date(0));
    await collect(source('A', ['https://a.test/1'], false));
    const entries = await catalog.list();
    assert.equal(entries.length, 1);
    await catalog.setFavorite(entries[0]!.listing.id, true);
    await listings.deactivateUnseenSince('A', new Date(1e9));
    assert.deepEqual((await catalog.list()).map(({ isActive, isFavorite }) => ({ isActive, isFavorite })), [{ isActive: false, isFavorite: true }]);
  });

  it('applies a favourite to every advert of the property', async () => {
    const { collect, catalog } = await setUp();
    await collect(source('A', ['https://a.test/1']), source('B', ['https://b.test/1']));
    const [entry] = await catalog.list();
    assert.equal(entry?.duplicates.length, 1);
    await catalog.setFavorite(entry!.duplicates[0]!.id, true);
    assert.equal((await catalog.list())[0]?.isFavorite, true);
    await catalog.setFavorite(entry!.listing.id, false);
    assert.equal((await catalog.list())[0]?.isFavorite, false);
    assert.equal(await catalog.setFavorite(999, true), false);
  });
});
