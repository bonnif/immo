import type { Listing, PropertyFacts, TrackedListing } from '../../src/domain/listing.ts';
import type { SearchCriteria } from '../../src/domain/search-criteria.ts';

export const criteria: SearchCriteria = { city: 'La Ciotat', maxPrice: 360_000, rooms: 3, minSurface: 55 };

export const silentLogger = { info: () => {}, warn: () => {} };

export function facts(overrides: Partial<PropertyFacts> = {}): PropertyFacts {
  return {
    title: 'T3 avec terrasse', city: 'La Ciotat', price: 320_000, rooms: 3, surface: 62,
    hasTerrace: true, hasBalcony: null, hasParking: null, hasElevator: null, floor: null,
    energyClass: null, neighbourhood: null, agency: null, summary: null,
    isLifeAnnuity: false, saleStatus: 'available', ...overrides,
  };
}

export function listing(overrides: Partial<Listing> = {}): Listing {
  return { ...facts(), url: 'https://agence.test/1', source: 'Agence', imageUrl: null, ...overrides };
}

export function tracked(overrides: Partial<TrackedListing> = {}): TrackedListing {
  return {
    ...listing(), id: 1, firstSeenAt: new Date(0), isActive: true, isFavorite: false, priceHistory: [], ...overrides,
  };
}
