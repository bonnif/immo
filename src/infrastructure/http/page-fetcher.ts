export interface PageFetcher {
  /** Resolves to the page body, or null when the page no longer exists. */
  fetchPage(url: string): Promise<string | null>;
}

export class HttpError extends Error {
  readonly status: number;

  constructor(url: string, status: number) {
    super(`HTTP ${status} sur ${url}`);
    this.name = 'HttpError';
    this.status = status;
  }
}
