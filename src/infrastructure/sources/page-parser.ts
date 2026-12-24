import { load } from 'cheerio';

export interface AdvertLink {
  readonly url: string;
  /** Room count announced by the link itself, null when it says nothing. */
  readonly rooms: number | null;
}

export interface AdvertPage {
  readonly text: string;
  readonly imageUrl: string | null;
}

const MAX_TEXT_LENGTH = 6_000;
const ROOMS_PATTERNS = [/(\d+)[\s-]*pi[eè]ce/i, /-t(\d+)-/i];

export function parseAdvertLinks(html: string, pageUrl: string, advertPath: RegExp): AdvertLink[] {
  const $ = load(html);
  const { origin } = new URL(pageUrl);
  const links = new Map<string, AdvertLink>();
  $('a[href]').each((_, element) => {
    const anchor = $(element);
    const url = resolveUrl(anchor.attr('href') ?? '', pageUrl);
    // A page must not be able to send the collector to another host.
    if (url?.origin !== origin || !advertPath.test(url.pathname)) return;
    const canonicalUrl = url.origin + url.pathname;
    const label = [anchor.attr('title'), anchor.attr('data-title'), url.pathname].join(' ');
    const rooms = links.get(canonicalUrl)?.rooms ?? findRooms(label);
    links.set(canonicalUrl, { url: canonicalUrl, rooms });
  });
  return [...links.values()];
}

export function parseAdvertPage(html: string, pageUrl: string): AdvertPage {
  const $ = load(html);
  const image = $('meta[property="og:image"]').attr('content');
  const title = $('title').first().text();
  $('head, script, style, svg, noscript, template, header, nav, footer').remove();
  // Block boundaries would otherwise glue neighbouring words together.
  $('*').append(' ');
  const body = $('body').text();
  return {
    text: `${title}\n${body}`.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT_LENGTH),
    imageUrl: image ? resolveUrl(image, pageUrl)?.href ?? null : null,
  };
}

function findRooms(label: string): number | null {
  for (const pattern of ROOMS_PATTERNS) {
    const rooms = pattern.exec(label)?.[1];
    if (rooms) return Number(rooms);
  }
  return null;
}

function resolveUrl(href: string, base: string): URL | null {
  const url = URL.parse(href, base);
  return url?.protocol === 'https:' ? url : null;
}
