import { z } from 'zod';
import type { CollectionOutcome, CollectionRun, ListingSource } from '../../application/ports.ts';
import type { Listing } from '../../domain/listing.ts';
import type { SearchCriteria } from '../../domain/search-criteria.ts';

const ENDPOINT = 'https://api.stream.estate/documents/properties';
const LA_CIOTAT_INSEE_CODE = '13028';
const PAGE_SIZE = 30;
const MAX_PAGES = 10;
const REQUEST_TIMEOUT_MS = 30_000;

const advertSchema = z.object({
  url: z.url({ protocol: /^https?$/ }).nullish(),
  title: z.string().nullish(),
  description: z.string().nullish(),
  features: z.array(z.string()).nullish(),
  price: z.number().nullish(),
  surface: z.number().nullish(),
  floor: z.number().nullish(),
  elevator: z.boolean().nullish(),
  energy: z.object({ category: z.string().nullish() }).nullish(),
  publisher: z.object({ name: z.string().nullish() }).nullish(),
});

const propertySchema = z.object({
  title: z.string().nullish(),
  description: z.string().nullish(),
  price: z.number().nullish(),
  surface: z.number().nullish(),
  room: z.number().nullish(),
  floor: z.number().nullish(),
  elevator: z.boolean().nullish(),
  city: z.object({ name: z.string().nullish() }).nullish(),
  pictures: z.array(z.string()).nullish(),
  adverts: z.array(advertSchema).nullish(),
});

const collectionSchema = z.object({ 'hydra:member': z.array(propertySchema) });

type Property = z.infer<typeof propertySchema>;

export interface StreamEstateOptions {
  readonly apiKey: string;
  readonly criteria: SearchCriteria;
  /** Billed per item: after the first run, only what changed since then is requested. */
  readonly lastSuccess: () => Promise<Date | null>;
  readonly fetch?: typeof fetch;
}

/** Official Stream Estate API, which aggregates adverts from many French portals. */
export class StreamEstateSource implements ListingSource {
  readonly name = 'Stream Estate';
  readonly #options: StreamEstateOptions;
  readonly #fetch: typeof fetch;

  constructor(options: StreamEstateOptions) {
    this.#options = options;
    this.#fetch = options.fetch ?? fetch;
  }

  async collect({ onListing }: CollectionRun): Promise<CollectionOutcome> {
    const updatedSince = await this.#options.lastSuccess();
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const properties = await this.#fetchPage(page, updatedSince);
      for (const listing of properties.flatMap((property) => this.#toListing(property) ?? [])) await onListing(listing);
      if (properties.length < PAGE_SIZE) return { isExhaustive: updatedSince === null };
    }
    return { isExhaustive: false };
  }

  async #fetchPage(page: number, updatedSince: Date | null): Promise<Property[]> {
    const { criteria, apiKey } = this.#options;
    const query = new URLSearchParams({
      transactionType: '0',
      'propertyTypes[]': '0',
      'includedInseeCodes[]': LA_CIOTAT_INSEE_CODE,
      budgetMax: String(criteria.maxPrice),
      roomMin: String(criteria.rooms),
      roomMax: String(criteria.rooms),
      surfaceMin: String(criteria.minSurface),
      expired: 'false',
      itemsPerPage: String(PAGE_SIZE),
      page: String(page),
    });
    if (updatedSince) query.set('fromUpdatedAt', updatedSince.toISOString());
    const response = await this.#fetch(`${ENDPOINT}?${query}`, {
      headers: { 'X-API-KEY': apiKey, accept: 'application/ld+json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`l’API a répondu HTTP ${response.status}`);
    return collectionSchema.parse(await response.json())['hydra:member'];
  }

  #toListing(property: Property): Listing | null {
    const advert = property.adverts?.find(({ url }) => url);
    if (!advert?.url) return null;
    const description = advert.description ?? property.description ?? null;
    const text = [property.title, advert.title, description, ...advert.features ?? []].join(' ');
    const mentions = (pattern: RegExp) => pattern.test(text) || null;
    return {
      url: advert.url,
      source: this.name,
      title: advert.title ?? property.title ?? 'Appartement',
      city: property.city?.name ?? this.#options.criteria.city,
      price: advert.price ?? property.price ?? null,
      rooms: property.room ?? null,
      surface: advert.surface ?? property.surface ?? null,
      hasTerrace: mentions(/terrasse|terrace/i),
      hasBalcony: mentions(/balcon|balcony|loggia/i),
      hasParking: mentions(/parking|garage|stationnement/i),
      hasElevator: advert.elevator ?? property.elevator ?? null,
      floor: advert.floor ?? property.floor ?? null,
      energyClass: advert.energy?.category ?? null,
      neighbourhood: null,
      agency: advert.publisher?.name ?? null,
      summary: description?.slice(0, 280) ?? null,
      isLifeAnnuity: /viager/i.test(text),
      saleStatus: /sous (compromis|offre)/i.test(text) ? 'under_offer' : 'available',
      imageUrl: property.pictures?.find((picture) => picture.startsWith('https://')) ?? null,
    };
  }
}
