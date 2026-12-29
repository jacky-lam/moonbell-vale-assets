import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ATLAS_HEIGHT, ATLAS_WIDTH } from '../scripts/lib/atlas.js';
import { type AssetIndex, buildPack, type BuildResult } from '../scripts/lib/build-pack.js';
import { listFiles } from '../scripts/lib/files.js';
import { createSmallPack } from './helpers/small-pack.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const temporary = mkdtempSync(join(tmpdir(), 'build-'));
const first = join(temporary, 'first');
const second = join(temporary, 'second');
const ATLAS_FILE = 'atlas/moonbell_vale_atlas.f8c1e87d.png';
let result: BuildResult;

const read = (folder: string, path: string): Buffer => readFileSync(join(folder, path));
const readIndex = (): AssetIndex =>
  // The test reads back what the build wrote, so the shape is known.
  JSON.parse(read(first, 'asset-index.json').toString('utf8')) as AssetIndex;

beforeAll(() => {
  result = buildPack(root, first, '1.0.0');
  buildPack(root, second, '1.0.0');
});

afterAll(() => {
  rmSync(temporary, { recursive: true, force: true });
});

describe('the build of the published pack', () => {
  it('writes exactly three files', () => {
    expect(result.ok).toBe(true);
    expect(listFiles(first).files).toEqual(['asset-index.json', ATLAS_FILE, 'manifest.json']);
  });

  it('copies the manifest and the atlas unchanged', () => {
    const originals = join(root, 'originals');
    expect(read(first, 'manifest.json')).toEqual(read(originals, 'manifest.json'));
    expect(read(first, ATLAS_FILE)).toEqual(read(originals, 'atlas/moonbell_vale_atlas.png'));
  });

  it('gives every key a position inside the atlas', () => {
    const index = readIndex();
    const entries = Object.values(index.entries);
    expect(index.version).toBe('1.0.0');
    expect(index.atlas_file).toBe(ATLAS_FILE);
    expect(Object.keys(index.entries)).toHaveLength(1487);
    expect(new Set(entries.map(({ w, h }) => `${String(w)}x${String(h)}`))).toEqual(
      new Set(['16x16']),
    );
    expect(
      entries.filter(
        ({ x, y, w, h }) => x < 0 || y < 0 || x + w > ATLAS_WIDTH || y + h > ATLAS_HEIGHT,
      ),
    ).toEqual([]);
  });

  it('takes positions from the atlas index by file path', () => {
    const positions = JSON.parse(
      read(join(root, 'originals'), 'atlas/atlas_index.json').toString('utf8'),
    ) as Record<string, unknown>;
    const berries = readIndex().entries['item_berries'];
    expect(berries).toEqual({
      file: 'items/berries.png',
      ...(positions['items/berries.png'] as object),
    });
  });

  it('gives the same bytes for the same input', () => {
    for (const path of listFiles(first).files) {
      expect(read(second, path).equals(read(first, path))).toBe(true);
    }
  });
});

describe('the build of a broken pack', () => {
  it('writes nothing', () => {
    const pack = createSmallPack();
    pack.write('originals/items/extra.png', 'not listed');
    const outDir = join(pack.root, 'dist');

    expect(buildPack(pack.root, outDir, '1.0.0').ok).toBe(false);
    expect(existsSync(outDir)).toBe(false);
    pack.remove();
  });
});
