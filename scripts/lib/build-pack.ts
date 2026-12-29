import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Rect } from './atlas.js';
import { correctAtlas } from './corrections.js';
import { sha256 } from './files.js';
import type { Problem } from './report.js';
import { type Pack, validatePack } from './validate-pack.js';

export interface AssetIndex {
  version: string;
  atlas_file: string;
  entries: Record<string, { file: string } & Rect>;
}

export type BuildResult = { ok: true; files: string[] } | { ok: false; problems: Problem[] };

function createIndex({ rows, positions }: Pack, version: string, atlasFile: string): AssetIndex {
  const entries = rows.map(({ asset_key, file }) => {
    const rect = positions.get(file);
    if (rect === undefined) throw new Error(`No atlas position for ${file}`);
    return [asset_key, { file, ...rect }] as const;
  });
  return { version, atlas_file: atlasFile, entries: Object.fromEntries(entries) };
}

/** Where each asset key lies in the atlas. */
function positionsByKey({ rows, positions }: Pack): Map<string, Rect> {
  return new Map(
    rows.flatMap(({ asset_key, file }) => {
      const rect = positions.get(file);
      return rect === undefined ? [] : [[asset_key, rect] as const];
    }),
  );
}

/**
 * Validates the pack, corrects the pictures that need it, then replaces `outDir` with the three
 * published files.
 */
export function buildPack(root: string, outDir: string, version: string): BuildResult {
  const { problems, pack } = validatePack(root);
  if (pack === null) return { ok: false, problems };

  const corrected = correctAtlas(pack.atlas, positionsByKey(pack));
  if (!corrected.ok) return { ok: false, problems: corrected.problems };
  const { atlas } = corrected;

  // The name holds part of the hash, so that a changed image gets a new address.
  const atlasFile = `atlas/moonbell_vale_atlas.${sha256(atlas).slice(0, 8)}.png`;
  const index = createIndex(pack, version, atlasFile);
  const outputs: [string, Buffer | string][] = [
    ['manifest.json', pack.manifest],
    [atlasFile, atlas],
    ['asset-index.json', `${JSON.stringify(index, null, 2)}\n`],
  ];

  rmSync(outDir, { recursive: true, force: true });
  for (const [path, content] of outputs) {
    const target = join(outDir, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  return { ok: true, files: outputs.map(([path]) => path) };
}
