import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};

export interface StaticFile {
  readonly body: Buffer;
  readonly contentType: string;
}

export async function readStaticFile(root: string, pathname: string): Promise<StaticFile | null> {
  // URL pathnames are absolute, so normalising them cannot climb above the root.
  const path = normalize(pathname === '/' ? '/index.html' : pathname);
  const contentType = CONTENT_TYPES[extname(path)];
  if (!contentType) return null;
  try {
    return { body: await readFile(join(root, path)), contentType };
  } catch {
    return null;
  }
}
