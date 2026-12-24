import type { TrackedListing } from './listing.ts';

/** Adverts believed to describe the same property. Always contains at least one listing. */
export type PropertyGroup = readonly [TrackedListing, ...TrackedListing[]];

const SURFACE_TOLERANCE_M2 = 1;
const PRICE_TOLERANCE_RATIO = 0.02;

/**
 * Groups the adverts several agencies publish for one property. Every advert stays
 * in its group, so a wrong merge remains visible to the user.
 */
export function groupByProperty(listings: readonly TrackedListing[]): PropertyGroup[] {
  const groups: [TrackedListing, ...TrackedListing[]][] = [];
  for (const listing of listings) {
    const group = groups.find(([reference]) => describeSameProperty(reference, listing));
    if (group) group.push(listing);
    else groups.push([listing]);
  }
  return groups;
}

function describeSameProperty(a: TrackedListing, b: TrackedListing): boolean {
  if (a.price === null || b.price === null || a.surface === null || b.surface === null) return false;
  if (a.floor !== null && b.floor !== null && a.floor !== b.floor) return false;
  return a.rooms === b.rooms
    && Math.abs(a.surface - b.surface) <= SURFACE_TOLERANCE_M2
    && Math.abs(a.price - b.price) <= PRICE_TOLERANCE_RATIO * Math.max(a.price, b.price);
}
