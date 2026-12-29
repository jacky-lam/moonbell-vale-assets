import { join } from 'node:path';
import { type Listing, readBytes } from './files.js';
import { readPngHeader, RGBA_COLOUR_TYPE } from './png.js';
import type { Problem } from './report.js';

export const ICON_SIZE = 16;

export interface IconsResult {
  problems: Problem[];
  /** Listed files that are good icons. */
  iconCount: number;
}

const isIconCandidate = (path: string): boolean =>
  path !== 'manifest.json' && !path.startsWith('atlas/');

export function checkIcons(
  originals: string,
  listing: Listing,
  listedFiles: ReadonlySet<string>,
): IconsResult {
  const problems: Problem[] = [];
  const onDisk = new Set(listing.files);
  let iconCount = 0;

  for (const path of listing.others) {
    problems.push({ check: 'V-4', message: `${path} is not a regular file` });
  }
  for (const path of listing.files.filter(isIconCandidate)) {
    if (!listedFiles.has(path)) {
      problems.push({ check: 'V-4', message: `${path} is not listed in the manifest` });
    }
  }

  for (const path of listedFiles) {
    const bytes = onDisk.has(path) ? readBytes(join(originals, path)) : null;
    if (bytes === null) {
      problems.push({ check: 'V-4', message: `${path} is listed but missing` });
      continue;
    }
    const header = readPngHeader(bytes);
    if (
      header?.width !== ICON_SIZE ||
      header.height !== ICON_SIZE ||
      header.bitDepth !== 8 ||
      header.colourType !== RGBA_COLOUR_TYPE
    ) {
      problems.push({ check: 'V-5', message: `${path} is not a 16x16 8-bit RGBA PNG` });
      continue;
    }
    iconCount += 1;
  }

  return { problems, iconCount };
}
