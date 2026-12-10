import { hash } from 'node:crypto';

export const cacheHashLength = 16;
export const createCacheHash = (content: string | Uint8Array): string =>
  hash('sha256', content, 'base64url').slice(0, cacheHashLength);
