import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Listing {
  /** Regular files, relative to the folder, with `/` separators, sorted. */
  files: string[];
  /** Links and other entries that are neither a file nor a folder. */
  others: string[];
}

// Finder writes this into any folder it opens. Git ignores it, so the checks do too.
const IGNORED_NAMES = new Set(['.DS_Store']);

export function listFiles(folder: string): Listing {
  const listing: Listing = { files: [], others: [] };
  const walk = (prefix: string): void => {
    for (const entry of readdirSync(join(folder, prefix), { withFileTypes: true })) {
      if (IGNORED_NAMES.has(entry.name)) continue;
      const path = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) listing.files.push(path);
      else listing.others.push(path);
    }
  };
  if (existsSync(folder)) walk('');
  listing.files.sort();
  listing.others.sort();
  return listing;
}

export function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function readBytes(path: string): Buffer | null {
  return existsSync(path) ? readFileSync(path) : null;
}

/** Returns `undefined` when the text is missing or is not JSON. */
export function parseJson(bytes: Buffer | null): unknown {
  if (bytes === null) return undefined;
  try {
    return JSON.parse(bytes.toString('utf8'));
  } catch {
    return undefined;
  }
}
