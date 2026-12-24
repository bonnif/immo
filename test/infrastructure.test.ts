import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GlmChatModel } from '../src/infrastructure/extraction/glm-chat-model.ts';
import { LlmListingExtractor } from '../src/infrastructure/extraction/llm-listing-extractor.ts';
import { PolitePageFetcher } from '../src/infrastructure/http/polite-page-fetcher.ts';
import { facts } from './support/builders.ts';

describe('LlmListingExtractor', () => {
  const extract = (answer: object, text: string) =>
    new LlmListingExtractor({ completeJson: async () => JSON.stringify(answer) }).extract(text);

  it('keeps a price written in the advert, whatever its formatting', async () => {
    for (const text of ['Prix 320 000 €', '320.000 €', '320000€', '320\u202f000 €']) {
      assert.equal((await extract(facts(), text)).price, 320_000, text);
    }
  });
  it('drops an invented price and malformed fields', async () => {
    const result = await extract({ ...facts(), rooms: 'trois', energyClass: 'Z' }, 'Prix : nous consulter');
    assert.deepEqual([result.price, result.rooms, result.energyClass], [null, null, null]);
  });
});

describe('GlmChatModel', () => {
  const answer = () => Response.json({ choices: [{ message: { content: '{}' } }] });
  function model(...responses: Response[]) {
    return new GlmChatModel({ apiKey: 'k', model: 'm', retryDelayMs: 1, fetch: async () => responses.shift()! });
  }
  it('retries when rate limited', async () => {
    assert.equal(await model(new Response('', { status: 429 }), answer()).completeJson('', ''), '{}');
  });
  it('does not retry an invalid key', async () => {
    await assert.rejects(model(new Response('clé invalide', { status: 401 }), answer()).completeJson('', ''), /401/);
  });
});

describe('PolitePageFetcher', () => {
  function fetcher(robots: Response) {
    const requested: string[] = [];
    const fakeFetch = async (url: string) => {
      requested.push(new URL(url).pathname);
      if (url.endsWith('/robots.txt')) return robots;
      return url.endsWith('/gone') ? new Response('', { status: 410 }) : new Response('page');
    };
    return { requested, fetcher: new PolitePageFetcher({ userAgent: 'Test/1.0', delayMs: 1, timeoutMs: 1_000, fetch: fakeFetch as typeof fetch }) };
  }
  it('never requests a page forbidden by robots.txt', async () => {
    const { fetcher: polite, requested } = fetcher(new Response('User-agent: *\nDisallow: /prive'));
    await assert.rejects(polite.fetchPage('https://a.test/prive/1'), /robots/);
    assert.equal(await polite.fetchPage('https://a.test/public'), 'page');
    assert.deepEqual(requested, ['/robots.txt', '/public']);
  });
  it('returns null for a page that is gone', async () => {
    assert.equal(await fetcher(new Response('', { status: 404 })).fetcher.fetchPage('https://a.test/gone'), null);
  });
  it('follows redirects within the site only', async () => {
    const requested: string[] = [];
    const targets: Record<string, string> = { '/moved': '/new', '/trap': 'https://127.0.0.1/admin', '/downgrade': 'http://a.test/new', '/loop': '/loop' };
    const fakeFetch = async (url: string) => {
      requested.push(url);
      const { pathname } = new URL(url);
      const location = targets[pathname];
      return location ? new Response(null, { status: 302, headers: { location } }) : new Response(pathname === '/new' ? 'page' : '');
    };
    const polite = new PolitePageFetcher({ userAgent: 'Test/1.0', delayMs: 1, timeoutMs: 1_000, fetch: fakeFetch as typeof fetch });
    assert.equal(await polite.fetchPage('https://a.test/moved'), 'page');
    await assert.rejects(polite.fetchPage('https://a.test/trap'), /redirection refusée/);
    await assert.rejects(polite.fetchPage('https://a.test/downgrade'), /redirection refusée/);
    await assert.rejects(polite.fetchPage('https://a.test/loop'), /trop de redirections/);
    assert.ok(requested.every((url) => url.startsWith('https://a.test/')));
  });
  it('stays away when robots.txt cannot be read', async () => {
    await assert.rejects(fetcher(new Response('', { status: 503 })).fetcher.fetchPage('https://a.test/x'), /503/);
  });
});
