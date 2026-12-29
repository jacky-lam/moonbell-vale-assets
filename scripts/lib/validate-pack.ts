import { join } from 'node:path';
import { ATLAS_INDEX_PATH, ATLAS_PATH, checkAtlas, type Rect } from './atlas.js';
import { checkChecksums } from './checksums.js';
import { listFiles, parseJson, readBytes } from './files.js';
import { checkIcons } from './icons.js';
import { checkManifest, type ManifestRow } from './manifest.js';
import type { Problem } from './report.js';

export interface Pack {
  manifest: Buffer;
  atlas: Buffer;
  rows: ManifestRow[];
  positions: Map<string, Rect>;
}

export interface Summary {
  rows: number;
  keys: number;
  files: number;
  icons: number;
  atlasEntries: number;
  checksummed: number;
}

export interface Report {
  problems: Problem[];
  summary: Summary;
  /** `null` unless every check passed. */
  pack: Pack | null;
}

/** Runs V-1 to V-9 on a folder that holds `originals/` and `CHECKSUMS.sha256`. */
export function validatePack(root: string): Report {
  const originals = join(root, 'originals');
  const listing = listFiles(originals);
  const manifestBytes = readBytes(join(originals, 'manifest.json'));
  const atlasBytes = readBytes(join(originals, ATLAS_PATH));

  const manifest = checkManifest(parseJson(manifestBytes));
  const icons = checkIcons(originals, listing, manifest.files);
  const atlas = checkAtlas(
    atlasBytes,
    parseJson(readBytes(join(originals, ATLAS_INDEX_PATH))),
    manifest.files,
  );
  const checksums = checkChecksums(root, listing);

  const problems = [
    ...manifest.problems,
    ...icons.problems,
    ...atlas.problems,
    ...checksums.problems,
  ];
  const summary: Summary = {
    rows: manifest.rowCount,
    keys: manifest.keys.size,
    files: manifest.files.size,
    icons: icons.iconCount,
    atlasEntries: atlas.entryCount,
    checksummed: checksums.matched,
  };
  const pack =
    problems.length === 0 && manifestBytes !== null && atlasBytes !== null
      ? {
          manifest: manifestBytes,
          atlas: atlasBytes,
          rows: manifest.rows,
          positions: atlas.positions,
        }
      : null;

  return { problems, summary, pack };
}
