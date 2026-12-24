import type { PropertyFacts } from './listing.ts';

export interface SearchCriteria {
  readonly city: string;
  readonly maxPrice: number;
  readonly rooms: number;
  readonly minSurface: number;
}

/** `uncertain`: nothing disqualifies the property, but the advert omits something we need. */
export type Verdict = 'match' | 'uncertain' | 'reject';

type Rule = (facts: PropertyFacts, criteria: SearchCriteria) => boolean | null;

/** Each rule answers true, false, or null when the advert does not say. */
const RULES: readonly Rule[] = [
  (facts) => facts.saleStatus === 'available' && !facts.isLifeAnnuity,
  ({ city }, criteria) => city === null ? null : normalize(city).includes(normalize(criteria.city)),
  ({ price }, { maxPrice }) => price === null ? null : price <= maxPrice,
  ({ rooms }, criteria) => rooms === null ? null : rooms === criteria.rooms,
  ({ surface }, { minSurface }) => surface === null ? null : surface >= minSurface,
  hasOutdoorSpace,
];

export function evaluate(facts: PropertyFacts, criteria: SearchCriteria): Verdict {
  const answers = RULES.map((rule) => rule(facts, criteria));
  if (answers.includes(false)) return 'reject';
  return answers.includes(null) ? 'uncertain' : 'match';
}

function hasOutdoorSpace({ hasTerrace, hasBalcony }: PropertyFacts): boolean | null {
  if (hasTerrace || hasBalcony) return true;
  return hasTerrace === false && hasBalcony === false ? false : null;
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^a-z]+/gi, ' ').trim().toLowerCase();
}
