import { createHash } from 'node:crypto';
import type { CollectionOutcome, CollectionRun, ExtractionCache, ListingExtractor, ListingSource, Logger, ReadingHistory } from '../../application/ports.ts';
import type { Listing, PropertyFacts } from '../../domain/listing.ts';
import type { PageFetcher } from '../http/page-fetcher.ts';
import { parseAdvertLinks, parseAdvertPage } from './page-parser.ts';
import type { WebsiteDefinition } from './website-definitions.ts';

export interface WebsiteSourceDependencies {
  readonly fetcher: PageFetcher;
  readonly extractor: ListingExtractor;
  readonly cache: ExtractionCache;
  readonly history: ReadingHistory;
  readonly logger: Logger;
  readonly rooms: number;
}

const MAX_PAGES = 12;

/** Reads the public adverts of one website. */
export class WebsiteSource implements ListingSource {
  readonly #website: WebsiteDefinition;
  readonly #dependencies: WebsiteSourceDependencies;

  constructor(website: WebsiteDefinition, dependencies: WebsiteSourceDependencies) {
    this.#website = website;
    this.#dependencies = dependencies;
  }

  get name(): string {
    return this.#website.name;
  }

  async collect({ deadline, onSeen, onListing }: CollectionRun): Promise<CollectionOutcome> {
    const { history } = this.#dependencies;
    const { urls, reachedEnd } = await this.#findAdverts();
    await onSeen(urls);
    let attempts = 0;
    let failures = 0;
    for (const url of await history.sortByUrgency(urls)) {
      if (Date.now() >= deadline.getTime()) break;
      attempts += 1;
      await history.markRead(url, new Date());
      try {
        const listing = await this.#readAdvert(url);
        if (listing) await onListing(listing);
      } catch (error) {
        failures += 1;
        this.#dependencies.logger.warn(`${this.name} : annonce ignorée, ${(error as Error).message}`);
      }
    }
    if (attempts > 0 && failures === attempts) throw new Error('aucune annonce n’a pu être lue');
    return { isExhaustive: reachedEnd };
  }

  async #findAdverts(): Promise<{ urls: string[]; reachedEnd: boolean }> {
    const { fetcher, rooms } = this.#dependencies;
    const seen = new Set<string>();
    const urls: string[] = [];
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const pageUrl = this.#website.pageUrl(page);
      const html = pageUrl && await fetcher.fetchPage(pageUrl);
      const links = pageUrl && html ? parseAdvertLinks(html, pageUrl, this.#website.advertPath) : [];
      const newLinks = links.filter(({ url }) => !seen.has(url));
      if (newLinks.length === 0) {
        if (page === 1) throw new Error('aucune annonce trouvée, la page a peut-être changé');
        return { urls, reachedEnd: true };
      }
      for (const link of newLinks) {
        seen.add(link.url);
        if (link.rooms === null || link.rooms === rooms) urls.push(link.url);
      }
    }
    return { urls, reachedEnd: false };
  }

  async #readAdvert(url: string): Promise<Listing | null> {
    const html = await this.#dependencies.fetcher.fetchPage(url);
    if (html === null) return null;
    const { text, imageUrl } = parseAdvertPage(html, url);
    return { ...await this.#factsOf(url, text), url, source: this.name, imageUrl };
  }

  async #factsOf(url: string, text: string): Promise<PropertyFacts> {
    const { cache, extractor } = this.#dependencies;
    const fingerprint = createHash('sha256').update(text).digest('hex');
    const cached = await cache.find(url, fingerprint);
    if (cached) return cached;
    const facts = await extractor.extract(text);
    await cache.store(url, fingerprint, facts);
    return facts;
  }
}
