import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Listing } from '../src/domain/listing.ts';
import type { PageFetcher } from '../src/infrastructure/http/page-fetcher.ts';
import { openDatabase } from '../src/infrastructure/persistence/sqlite-database.ts';
import { SqliteExtractionCache } from '../src/infrastructure/persistence/sqlite-extraction-cache.ts';
import { parseAdvertLinks, parseAdvertPage } from '../src/infrastructure/sources/page-parser.ts';
import { StreamEstateSource } from '../src/infrastructure/sources/stream-estate-source.ts';
import { WebsiteSource } from '../src/infrastructure/sources/website-source.ts';
import { criteria, facts, silentLogger } from './support/builders.ts';

const SITE = 'https://agence.test';
const website = { name: 'Agence', pageUrl: (page: number) => `${SITE}/liste/${page}`, advertPath: /^\/bien\// };

function websiteSource(pages: Record<string, string | null>) {
  const extracted: string[] = [];
  const fetcher: PageFetcher = {
    fetchPage: async (url) => {
      const page = pages[url.replace(SITE, '')];
      if (page === undefined) throw new Error(`panne sur ${url}`);
      return page;
    },
  };
  const extractor = { extract: async (text: string) => { extracted.push(text); return facts(); } };
  const cache = new SqliteExtractionCache(openDatabase(':memory:'));
  return { extracted, source: new WebsiteSource(website, { fetcher, extractor, cache, logger: silentLogger, rooms: 3 }) };
}

describe('page parser', () => {
  it('merges the links of an advert and reads its room count', () => {
    const html = `<a href="/bien/1#photos">Photos</a><a href="/bien/1?from=list" title="Appartement - 3 pièce(s)">Voir</a>
      <a href="/bien/appartement-t2-centre">T2</a><a href="/contact">Contact</a><a href="javascript:alert(1)">x</a>
      <a href="https://169.254.169.254/bien/9">Autre site</a>`;
    assert.deepEqual(parseAdvertLinks(html, `${SITE}/liste/1`, /^\/bien\//), [
      { url: `${SITE}/bien/1`, rooms: 3 },
      { url: `${SITE}/bien/appartement-t2-centre`, rooms: 2 },
    ]);
  });
  it('keeps the advert text and drops scripts and navigation', () => {
    const page = parseAdvertPage('<title>T3</title><meta property="og:image" content="/a.jpg"><nav>Menu</nav><p>62 m²</p><p>Balcon</p><script>x()</script>', `${SITE}/bien/1`);
    assert.deepEqual(page, { text: 'T3 62 m² Balcon', imageUrl: `${SITE}/a.jpg` });
  });
});

describe('WebsiteSource', () => {
  const pages = {
    '/liste/1': '<a href="/bien/a">A</a><a href="/bien/b-5-pieces">B</a>',
    '/liste/2': '<a href="/bien/c">C</a>',
    '/liste/3': null,
    '/bien/a': '<p>Annonce A</p>',
    '/bien/c': '<p>Annonce C</p>',
  };

  it('follows the pages, skips other room counts and reuses past extractions', async () => {
    const { source, extracted } = websiteSource(pages);
    const urls: string[] = [];
    assert.deepEqual(await source.collect(({ url }) => urls.push(url)), { isExhaustive: true });
    assert.deepEqual(urls, [`${SITE}/bien/a`, `${SITE}/bien/c`]);
    await source.collect(() => {});
    assert.equal(extracted.length, 2);
  });
  it('is not exhaustive when an advert could not be read', async () => {
    const { '/bien/c': _, ...withoutC } = pages;
    assert.deepEqual(await websiteSource(withoutC).source.collect(() => {}), { isExhaustive: false });
  });
  it('fails loudly when the result page lists nothing', async () => {
    await assert.rejects(websiteSource({ '/liste/1': '<p>Nouveau site</p>' }).source.collect(() => {}), /aucune annonce/);
  });
});

describe('StreamEstateSource', () => {
  function streamEstate(lastSuccess: Date | null) {
    const requests: URL[] = [];
    const fakeFetch = async (url: string) => {
      requests.push(new URL(url));
      return Response.json({ 'hydra:member': [
        { room: 3, surface: 60, city: { name: 'La Ciotat' }, adverts: [{ url: 'https://portail.test/1', price: 300_000, description: 'Grand balcon' }] },
        { room: 3, adverts: [] },
      ] });
    };
    const source = new StreamEstateSource({ apiKey: 'k', criteria, lastSuccess: () => lastSuccess, fetch: fakeFetch as typeof fetch });
    return { source, requests };
  }

  it('maps properties and sends the criteria to the API', async () => {
    const { source, requests } = streamEstate(null);
    const listings: Listing[] = [];
    assert.deepEqual(await source.collect((item) => listings.push(item)), { isExhaustive: true });
    assert.equal(listings.length, 1);
    assert.equal(listings[0]?.hasBalcony, true);
    assert.equal(listings[0]?.hasTerrace, null);
    assert.equal(requests[0]?.searchParams.get('budgetMax'), '360000');
  });
  it('only asks for changes after a first success, to limit the bill', async () => {
    const { source, requests } = streamEstate(new Date(0));
    assert.deepEqual(await source.collect(() => {}), { isExhaustive: false });
    assert.equal(requests[0]?.searchParams.get('fromUpdatedAt'), '1970-01-01T00:00:00.000Z');
  });
});
