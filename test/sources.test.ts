import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CollectionRun } from '../src/application/ports.ts';
import type { Listing } from '../src/domain/listing.ts';
import type { PageFetcher } from '../src/infrastructure/http/page-fetcher.ts';
import { PostgresAdvertMemory } from '../src/infrastructure/persistence/postgres-advert-memory.ts';
import { parseAdvertLinks, parseAdvertPage } from '../src/infrastructure/sources/page-parser.ts';
import { StreamEstateSource } from '../src/infrastructure/sources/stream-estate-source.ts';
import { WebsiteSource } from '../src/infrastructure/sources/website-source.ts';
import { criteria, facts, silentLogger } from './support/builders.ts';
import { emptyDatabase } from './support/database.ts';

const SITE = 'https://agence.test';
const website = { name: 'Agence', pageUrl: (page: number) => `${SITE}/liste/${page}`, advertPath: /^\/bien\// };

function recordRun(deadline = new Date(Date.now() + 60_000)) {
  const seen: string[] = [];
  const listings: Listing[] = [];
  const run: CollectionRun = {
    deadline,
    onSeen: async (urls) => { seen.push(...urls); },
    onListing: async (item) => { listings.push(item); },
  };
  return { run, seen, listings };
}

async function websiteSource(pages: Record<string, string | null>) {
  const extracted: string[] = [];
  const fetcher: PageFetcher = {
    fetchPage: async (url) => {
      const page = pages[url.replace(SITE, '')];
      if (page === undefined) throw new Error(`panne sur ${url}`);
      return page;
    },
  };
  const extractor = { extract: async (text: string) => { extracted.push(text); return facts(); } };
  const memory = new PostgresAdvertMemory(await emptyDatabase());
  return { extracted, memory, source: new WebsiteSource(website, { fetcher, extractor, cache: memory, history: memory, logger: silentLogger, rooms: 3 }) };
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
    const { source, extracted } = await websiteSource(pages);
    const { run, listings } = recordRun();
    assert.deepEqual(await source.collect(run), { isExhaustive: true });
    assert.deepEqual(listings.map(({ url }) => url), [`${SITE}/bien/a`, `${SITE}/bien/c`]);
    await source.collect(run);
    assert.equal(extracted.length, 2);
  });
  it('still reports an advert as online when it could not be read', async () => {
    const { '/bien/c': _, ...withoutC } = pages;
    const { source } = await websiteSource(withoutC);
    const { run, seen, listings } = recordRun();
    assert.deepEqual(await source.collect(run), { isExhaustive: true });
    assert.equal(listings.length, 1);
    assert.equal(seen.length, 2);
  });
  it('reports every advert as online but reads none past the deadline', async () => {
    const { source, extracted } = await websiteSource(pages);
    const { run, seen } = recordRun(new Date(0));
    await source.collect(run);
    assert.equal(seen.length, 2);
    assert.equal(extracted.length, 0);
  });
  it('starts with adverts never read, then the least recently read', async () => {
    const { memory } = await websiteSource(pages);
    await memory.markRead('recent', new Date(2_000));
    await memory.markRead('old', new Date(1_000));
    assert.deepEqual(await memory.sortByUrgency(['recent', 'old', 'new']), ['new', 'old', 'recent']);
  });
  it('fails loudly when the result page lists nothing', async () => {
    const { source } = await websiteSource({ '/liste/1': '<p>Nouveau site</p>' });
    await assert.rejects(source.collect(recordRun().run), /aucune annonce/);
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
    const source = new StreamEstateSource({ apiKey: 'k', criteria, lastSuccess: async () => lastSuccess, fetch: fakeFetch as typeof fetch });
    return { source, requests };
  }

  it('maps properties and sends the criteria to the API', async () => {
    const { source, requests } = streamEstate(null);
    const { run, listings } = recordRun();
    assert.deepEqual(await source.collect(run), { isExhaustive: true });
    assert.equal(listings.length, 1);
    assert.equal(listings[0]?.hasBalcony, true);
    assert.equal(listings[0]?.hasTerrace, null);
    assert.equal(requests[0]?.searchParams.get('budgetMax'), '360000');
  });
  it('only asks for changes after a first success, to limit the bill', async () => {
    const { source, requests } = streamEstate(new Date(0));
    assert.deepEqual(await source.collect(recordRun().run), { isExhaustive: false });
    assert.equal(requests[0]?.searchParams.get('fromUpdatedAt'), '1970-01-01T00:00:00.000Z');
  });
});
