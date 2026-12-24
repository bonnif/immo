export type SaleStatus = 'available' | 'under_offer' | 'sold';

/** What an advert says about a property. `null` always means "not stated". */
export interface PropertyFacts {
  readonly title: string;
  readonly city: string | null;
  readonly price: number | null;
  readonly rooms: number | null;
  readonly surface: number | null;
  readonly hasTerrace: boolean | null;
  readonly hasBalcony: boolean | null;
  readonly hasParking: boolean | null;
  readonly hasElevator: boolean | null;
  readonly floor: number | null;
  readonly energyClass: string | null;
  readonly neighbourhood: string | null;
  readonly agency: string | null;
  readonly summary: string | null;
  readonly isLifeAnnuity: boolean;
  readonly saleStatus: SaleStatus;
}

export interface Listing extends PropertyFacts {
  /** Stable identifier: the canonical URL of the advert. */
  readonly url: string;
  readonly source: string;
  readonly imageUrl: string | null;
}

export interface PricePoint {
  readonly price: number;
  readonly observedAt: Date;
}

/** A listing together with what we learnt by watching it over time. */
export interface TrackedListing extends Listing {
  readonly id: number;
  readonly firstSeenAt: Date;
  readonly isActive: boolean;
  readonly isFavorite: boolean;
  readonly priceHistory: readonly PricePoint[];
}
