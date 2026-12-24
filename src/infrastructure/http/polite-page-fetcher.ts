import { setTimeout as sleep } from 'node:timers/promises';
import robotsParser from 'robots-parser';
import { HttpError, type PageFetcher } from './page-fetcher.ts';

type Robots = ReturnType<typeof robotsParser>;

interface PageResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly body: string;
}

const MAX_REDIRECTS = 5;

export interface PolitePageFetcherOptions {
  readonly userAgent: string;
  readonly delayMs: number;
  readonly timeoutMs: number;
  readonly fetch?: typeof fetch;
}

/** Identifies itself, obeys robots.txt and sends each host one spaced request at a time. */
export class PolitePageFetcher implements PageFetcher {
  readonly #options: PolitePageFetcherOptions;
  readonly #fetch: typeof fetch;
  readonly #queues = new Map<string, Promise<unknown>>();
  readonly #robots = new Map<string, Promise<Robots>>();

  constructor(options: PolitePageFetcherOptions) {
    this.#options = options;
    this.#fetch = options.fetch ?? fetch;
  }

  async fetchPage(url: string): Promise<string | null> {
    const { origin } = new URL(url);
    const robots = await this.#robotsOf(origin);
    if (robots.isAllowed(url, this.#options.userAgent) === false) {
      throw new Error(`robots.txt interdit ${url}`);
    }
    const response = await this.#enqueue(origin, url);
    if (response.status === 404 || response.status === 410) return null;
    if (!response.ok) throw new HttpError(url, response.status);
    return response.body;
  }

  #robotsOf(origin: string): Promise<Robots> {
    let robots = this.#robots.get(origin);
    if (!robots) {
      robots = this.#loadRobots(origin);
      this.#robots.set(origin, robots);
      robots.catch(() => this.#robots.delete(origin));
    }
    return robots;
  }

  async #loadRobots(origin: string): Promise<Robots> {
    const url = `${origin}/robots.txt`;
    const response = await this.#enqueue(origin, url);
    if (response.status >= 500 || response.status === 429) throw new HttpError(url, response.status);
    return robotsParser(url, response.ok ? response.body : '');
  }

  #enqueue(origin: string, url: string) {
    const previous = this.#queues.get(origin);
    const request = (async () => {
      if (previous) {
        await previous.catch(() => undefined);
        await sleep(this.#options.delayMs);
      }
      return this.#request(url);
    })();
    this.#queues.set(origin, request);
    return request;
  }

  /** Follows redirects by hand, so that none can lead outside the original site. */
  async #request(url: string, redirectsLeft = MAX_REDIRECTS): Promise<PageResponse> {
    const response = await this.#fetch(url, {
      redirect: 'manual',
      headers: { 'user-agent': this.#options.userAgent, 'accept-language': 'fr-FR' },
      signal: AbortSignal.timeout(this.#options.timeoutMs),
    });
    const location = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
    if (location !== null) {
      await response.body?.cancel();
      const target = URL.parse(location, url);
      if (target?.origin !== new URL(url).origin) throw new Error(`redirection refusée depuis ${url}`);
      if (redirectsLeft === 0) throw new Error(`trop de redirections depuis ${url}`);
      return this.#request(target.href, redirectsLeft - 1);
    }
    return { ok: response.ok, status: response.status, body: await response.text() };
  }
}
