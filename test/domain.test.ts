import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PropertyFacts } from '../src/domain/listing.ts';
import { groupByProperty } from '../src/domain/property-group.ts';
import { evaluate, type Verdict } from '../src/domain/search-criteria.ts';
import { criteria, facts, tracked } from './support/builders.ts';

describe('evaluate', () => {
  const cases: [string, Partial<PropertyFacts>, Verdict][] = [
    ['accepts a property at the exact limits', { price: 360_000, surface: 55 }, 'match'],
    ['accepts a balcony instead of a terrace', { hasTerrace: false, hasBalcony: true }, 'match'],
    ['ignores case and hyphens in the city', { city: 'LA-CIOTAT (13600)' }, 'match'],
    ['rejects a price above budget', { price: 360_001 }, 'reject'],
    ['rejects a surface that is too small', { surface: 54.9 }, 'reject'],
    ['rejects another room count', { rooms: 4 }, 'reject'],
    ['rejects another city', { city: 'Ceyreste' }, 'reject'],
    ['rejects a property without outdoor space', { hasTerrace: false, hasBalcony: false }, 'reject'],
    ['rejects a life annuity', { isLifeAnnuity: true }, 'reject'],
    ['rejects a property under offer', { saleStatus: 'under_offer' }, 'reject'],
    ['flags an unstated outdoor space', { hasTerrace: null, hasBalcony: false }, 'uncertain'],
    ['flags a missing price', { price: null }, 'uncertain'],
    ['rejects as soon as one criterion fails, even if another is unknown', { price: null, rooms: 2 }, 'reject'],
  ];
  for (const [name, overrides, expected] of cases) {
    it(name, () => assert.equal(evaluate(facts(overrides), criteria), expected));
  }
});

describe('groupByProperty', () => {
  const groupIds = (...listings: ReturnType<typeof tracked>[]) => groupByProperty(listings).map((group) => group.map(({ id }) => id));

  it('groups adverts with nearly identical price and surface', () => {
    assert.deepEqual(groupIds(tracked({ id: 1 }), tracked({ id: 2, price: 324_000, surface: 62.4 })), [[1, 2]]);
  });
  it('separates different prices, surfaces and floors', () => {
    const others = [tracked({ id: 2, price: 340_000 }), tracked({ id: 3, surface: 65 }), tracked({ id: 4, floor: 2 }), tracked({ id: 5, floor: 3, price: 300_000 })];
    assert.deepEqual(groupIds(tracked({ id: 1, floor: 1 }), ...others), [[1], [2], [3], [4], [5]]);
  });
  it('never groups adverts whose price is unknown', () => {
    assert.deepEqual(groupIds(tracked({ id: 1, price: null }), tracked({ id: 2, price: null })), [[1], [2]]);
  });
});
