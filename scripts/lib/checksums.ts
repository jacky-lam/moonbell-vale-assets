import { join } from 'node:path';
import { type Listing, readBytes, sha256 } from './files.js';
import type { Problem } from './report.js';

export const CHECKSUMS_FILE = 'CHECKSUMS.sha256';

// The format that `shasum -a 256` writes, with paths relative to the repository root.
const LINE = /^([0-9a-f]{64}) [ *]originals\/(.+)$/;

export interface ChecksumsResult {
  problems: Problem[];
  /** Files whose content matches their line. */
  matched: number;
}

const problem = (message: string): Problem => ({ check: 'V-9', message });

export function checkChecksums(root: string, listing: Listing): ChecksumsResult {
  const text = readBytes(join(root, CHECKSUMS_FILE))?.toString('utf8');
  if (text === undefined) {
    return { problems: [problem(`${CHECKSUMS_FILE} is missing`)], matched: 0 };
  }

  const problems: Problem[] = [];
  const expected = new Map<string, string>();
  for (const line of text.split(/\r?\n/).filter((value) => value !== '')) {
    const [, hash, path] = LINE.exec(line) ?? [];
    if (hash === undefined || path === undefined) {
      problems.push(problem(`bad line in ${CHECKSUMS_FILE}: "${line}"`));
    } else if (expected.has(path)) {
      problems.push(problem(`${path} appears twice in ${CHECKSUMS_FILE}`));
    } else {
      expected.set(path, hash);
    }
  }

  let matched = 0;
  const onDisk = new Set(listing.files);
  for (const path of listing.files) {
    if (!expected.has(path)) problems.push(problem(`${path} has no checksum`));
  }
  for (const [path, hash] of expected) {
    const bytes = onDisk.has(path) ? readBytes(join(root, 'originals', path)) : null;
    if (bytes === null) problems.push(problem(`${path} has a checksum but is missing`));
    else if (sha256(bytes) !== hash) problems.push(problem(`${path} does not match its checksum`));
    else matched += 1;
  }

  return { problems, matched };
}
