import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ATLAS_HEIGHT, ATLAS_WIDTH } from '../scripts/lib/atlas.js';
import { type AssetIndex, buildPack, type BuildResult } from '../scripts/lib/build-pack.js';
import { listFiles, sha256 } from '../scripts/lib/files.js';
import { formatProblem } from '../scripts/lib/report.js';
import { decodeRgba, type RgbaImage } from '../scripts/lib/png.js';
import { createPlayerPack, createSmallPack, EYE, SKIN, type Spoil } from './helpers/small-pack.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const temporary = mkdtempSync(join(tmpdir(), 'build-'));
const first = join(temporary, 'first');
const second = join(temporary, 'second');
let result: BuildResult;

const read = (folder: string, path: string): Buffer => readFileSync(join(folder, path));
const readIndex = (): AssetIndex =>
  // The test reads back what the build wrote, so the shape is known.
  JSON.parse(read(first, 'asset-index.json').toString('utf8')) as AssetIndex;

const readJson = (path: string): unknown =>
  JSON.parse(read(join(root, 'originals'), path).toString('utf8'));

const image = (folder: string, path: string): RgbaImage => {
  const decoded = decodeRgba(read(folder, path));
  if (!decoded) throw new Error(`${path} cannot be decoded`);
  return decoded;
};

beforeAll(() => {
  result = buildPack(root, first, '1.1.0');
  buildPack(root, second, '1.1.0');
});

afterAll(() => {
  rmSync(temporary, { recursive: true, force: true });
});

describe('the build of the published pack', () => {
  it('writes exactly three files, with the hash of the atlas in its name', () => {
    const { atlas_file } = readIndex();
    expect(result.ok).toBe(true);
    expect(listFiles(first).files).toEqual(['asset-index.json', atlas_file, 'manifest.json']);
    const hash = sha256(read(first, atlas_file)).slice(0, 8);
    expect(atlas_file).toBe(`atlas/moonbell_vale_atlas.${hash}.png`);
  });

  it('copies the manifest unchanged', () => {
    expect(read(first, 'manifest.json')).toEqual(read(join(root, 'originals'), 'manifest.json'));
  });

  // The table of PROTO-04B, written out here again, so that the build is held to it (D-126).
  it('corrects the 12 side pictures, pixel by pixel, and no other pixel', () => {
    const original = image(join(root, 'originals'), 'atlas/moonbell_vale_atlas.png');
    const built = image(first, readIndex().atlas_file);
    const positions = readJson('atlas/atlas_index.json') as Record<
      string,
      { x: number; y: number }
    >;
    const expected = Buffer.from(original.pixels);
    const at = (name: string, x: number, y: number): number => {
      const rect = positions[`player/${name}.png`];
      if (!rect) throw new Error(`There is no ${name}`);
      return ((rect.y + y) * original.width + rect.x + x) * 4;
    };
    const eye = Buffer.from(EYE);

    for (let version = 1; version <= 6; version += 1) {
      const left = `player_v${String(version)}_left`;
      const right = `player_v${String(version)}_right`;
      for (let y = 0; y < 16; y += 1) {
        original.pixels.copy(expected, at(right, 0, y), at(left, 0, y), at(left, 16, y));
        original.pixels.copy(expected, at(left, 0, y), at(right, 0, y), at(right, 16, y));
      }
      original.pixels.copy(expected, at(right, 5, 6), at(left, 8, 6), at(left, 9, 6));
      eye.copy(expected, at(right, 9, 6));
      original.pixels.copy(expected, at(left, 10, 6), at(right, 7, 6), at(right, 8, 6));
      eye.copy(expected, at(left, 6, 6));
    }

    const wrong: string[] = [];
    for (let index = 0; index < expected.length; index += 4) {
      if (expected.readUInt32BE(index) !== built.pixels.readUInt32BE(index)) {
        const pixel = index / 4;
        wrong.push(
          `${String(pixel % original.width)},${String(Math.floor(pixel / original.width))}`,
        );
      }
    }
    expect([built.width, built.height]).toEqual([original.width, original.height]);
    expect(wrong).toEqual([]);
    expect(built.pixels.equals(original.pixels)).toBe(false);
  });

  it('keeps every key, each at the position of its file in the atlas index', () => {
    const manifest = readJson('manifest.json') as { asset_key: string; file: string }[];
    const positions = readJson('atlas/atlas_index.json') as Record<string, object>;
    const index = readIndex();

    expect(index.version).toBe('1.1.0');
    expect(Object.keys(index.entries)).toHaveLength(1487);
    expect(index.entries).toEqual(
      Object.fromEntries(
        manifest.map(({ asset_key, file }) => [asset_key, { file, ...positions[file] }]),
      ),
    );
    const outside = Object.values(index.entries).filter(
      ({ x, y, w, h }) => x < 0 || y < 0 || x + w > ATLAS_WIDTH || y + h > ATLAS_HEIGHT,
    );
    expect(outside).toEqual([]);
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

  it('corrects a pack whose side pictures are as expected', () => {
    const pack = createPlayerPack();

    expect(buildPack(pack.root, join(pack.root, 'dist'), '1.0.0').ok).toBe(true);
    pack.remove();
  });

  it.each<[string, Spoil | undefined, string | undefined, string]>([
    [
      'no eye where the table paints over it',
      { key: 'player_v3_left', x: 5, y: 6, colour: SKIN },
      undefined,
      'player_v3_right cannot be corrected: in the supplied player_v3_left, ' +
        '(5, 6) is #ffd6aa, not the eye #14141c',
    ],
    [
      'no skin where the eye goes',
      { key: 'player_v2_right', x: 6, y: 6, colour: [0x26, 0x20, 0x30, 0xff] },
      undefined,
      'player_v2_left cannot be corrected: in the supplied player_v2_right, ' +
        '(6, 6) is #262030, not the skin #ffd6aa',
    ],
    [
      'nothing where the skin colour is read',
      { key: 'player_v6_left', x: 8, y: 6, colour: [0, 0, 0, 0] },
      undefined,
      '(8, 6) is transparent, not a skin colour',
    ],
    [
      'one side picture missing',
      undefined,
      'player_v4_right',
      'player_v4_right cannot be corrected: the pack has no picture player_v4_right',
    ],
  ])('stops and says why, for %s', (_case, spoil, without, message) => {
    const pack = createPlayerPack(spoil, without);
    const outDir = join(pack.root, 'dist');

    const built = buildPack(pack.root, outDir, '1.0.0');

    expect(built.ok ? '' : built.problems.map(formatProblem).join('\n')).toContain(message);
    expect(existsSync(outDir)).toBe(false);
    pack.remove();
  });
});
