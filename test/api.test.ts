import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PostgresLoginThrottle } from '../src/infrastructure/persistence/postgres-login-throttle.ts';
import { createApi } from '../src/infrastructure/web/api.ts';
import { criteria, silentLogger } from './support/builders.ts';
import { emptyDatabase } from './support/database.ts';

const PASSWORD = 'mot-de-passe-de-test';
const SECRET = 'x'.repeat(32);
// Browsers send it with every form or fetch that changes something.
const SAME_ORIGIN = { origin: 'http://localhost' };

async function setUp(password = PASSWORD) {
  const favorites: [number, boolean][] = [];
  const background: Promise<unknown>[] = [];
  const api = createApi({
    catalog: { list: async () => [], setFavorite: async (id, value) => { favorites.push([id, value]); return id === 1; } },
    collection: { isRunning: async () => false, execute: async () => [] },
    log: { latestReports: async () => [] },
    authentication: { password, sessionSecret: SECRET, throttle: new PostgresLoginThrottle(await emptyDatabase()) },
    criteria, logger: silentLogger, runInBackground: (work) => background.push(work),
  });
  const signIn = (attempt: string, headers: Record<string, string> = {}) =>
    api.request('/api/session', { method: 'POST', body: new URLSearchParams({ password: attempt }), headers: { ...SAME_ORIGIN, ...headers } });
  const call = (path: string, cookie = '', method = 'GET', headers: Record<string, string> = {}) =>
    api.request(path, { method, headers: { cookie, ...SAME_ORIGIN, ...headers } });
  return { favorites, background, signIn, call };
}

const cookieOf = (response: Response) => response.headers.get('set-cookie')?.split(';')[0] ?? '';

describe('API access', () => {
  it('refuses every data route without a session', async () => {
    const { call, favorites, background } = await setUp();
    for (const [method, path] of [['GET', '/api/properties'], ['POST', '/api/collection'], ['PUT', '/api/listings/1/favorite'], ['GET', '/api/unknown']] as const) {
      assert.equal((await call(path, '', method)).status, 401, path);
    }
    assert.deepEqual([favorites.length, background.length], [0, 0]);
  });

  it('opens a lasting session with the right password only', async () => {
    const { signIn, call } = await setUp();
    const refused = await signIn('mauvais');
    assert.equal(refused.status, 401);
    assert.equal(refused.headers.get('set-cookie'), null);
    const accepted = await signIn(PASSWORD, { 'x-forwarded-proto': 'https' });
    assert.match(accepted.headers.get('set-cookie')!, /Max-Age=31536000.*HttpOnly; Secure; SameSite=Lax/);
    assert.equal((await call('/api/properties', cookieOf(accepted))).status, 200);
  });

  it('rejects a forged session and one signed with a former password', async () => {
    const former = await setUp('ancien-mot-de-passe');
    const formerCookie = cookieOf(await former.signIn('ancien-mot-de-passe'));
    const { call, signIn } = await setUp();
    const valid = cookieOf(await signIn(PASSWORD));
    for (const cookie of [formerCookie, 'session=9999999999999', valid.replace('=1', '=9')]) {
      assert.equal((await call('/api/properties', cookie)).status, 401, cookie);
    }
  });

  it('blocks an address after ten failures, even with the right password', async () => {
    const { signIn } = await setUp();
    const from = (address: string) => ({ 'x-real-ip': address });
    for (let i = 0; i < 10; i += 1) assert.equal((await signIn('mauvais', from('1.1.1.1'))).status, 401);
    assert.equal((await signIn(PASSWORD, from('1.1.1.1'))).status, 429);
    assert.equal((await signIn(PASSWORD, from('2.2.2.2'))).status, 200);
  });
});

describe('API routes', () => {
  it('manages favourites and starts a collection in the background', async () => {
    const { signIn, call, favorites, background } = await setUp();
    const cookie = cookieOf(await signIn(PASSWORD));
    assert.equal((await call('/api/listings/1/favorite', cookie, 'PUT')).status, 200);
    assert.equal((await call('/api/listings/2/favorite', cookie, 'DELETE')).status, 404);
    assert.deepEqual(favorites, [[1, true], [2, false]]);
    assert.equal((await call('/api/collection', cookie, 'POST')).status, 202);
    assert.equal(background.length, 1);
  });

  it('refuses a form posted from another website', async () => {
    const { signIn, call, background } = await setUp();
    const cookie = cookieOf(await signIn(PASSWORD));
    assert.equal((await call('/api/collection', cookie, 'POST', { origin: 'https://pirate.test' })).status, 403);
    assert.equal(background.length, 0);
  });
});
