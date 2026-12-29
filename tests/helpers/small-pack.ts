import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { listFiles, readBytes, sha256 } from '../../scripts/lib/files.js';
import { encodeRgba, pngChunk } from '../../scripts/lib/png.js';

/** A real, blank PNG. Colour type 6 is RGBA and 2 is RGB. */
export function makePng(width: number, height: number, bitDepth = 8, colourType = 6): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(bitDepth, 8);
  header.writeUInt8(colourType, 9);
  const channels = colourType === 6 ? 4 : 3;
  const rowBytes = 1 + width * channels * (bitDepth / 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(Buffer.alloc(rowBytes * height))),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export function smallRow(name: string, overrides: Record<string, unknown> = {}) {
  return {
    asset_key: `item_${name}`,
    display_name: name,
    category: 'raw_item',
    rarity: 'Common',
    file: `items/${name}.png`,
    shared_with: '',
    notes: '',
    milestone: 'Prototype',
    ...overrides,
  };
}

export const smallRect = (x: number, y = 0) => ({ x, y, w: 16, h: 16 });

export class SmallPack {
  readonly root = mkdtempSync(join(tmpdir(), 'pack-'));

  write(path: string, content: Buffer | string): void {
    const target = join(this.root, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }

  writeJson(path: string, value: unknown): void {
    this.write(path, JSON.stringify(value));
  }

  /** Records the files as they are now, so that only the fault under test is reported. */
  seal(): void {
    const originals = join(this.root, 'originals');
    const lines = listFiles(originals).files.map((path) => {
      const bytes = readBytes(join(originals, path)) ?? Buffer.alloc(0);
      return `${sha256(bytes)}  originals/${path}\n`;
    });
    this.write('CHECKSUMS.sha256', lines.join(''));
  }

  remove(): void {
    rmSync(this.root, { recursive: true, force: true });
  }
}

/** A valid pack with two icons. Tests change one thing and expect one check to fail. */
export function createSmallPack(): SmallPack {
  const pack = new SmallPack();
  pack.writeJson('originals/manifest.json', [smallRow('one'), smallRow('two')]);
  pack.write('originals/items/one.png', makePng(16, 16));
  pack.write('originals/items/two.png', makePng(16, 16));
  pack.write('originals/atlas/moonbell_vale_atlas.png', makePng(512, 672));
  pack.writeJson('originals/atlas/atlas_index.json', {
    'items/one.png': smallRect(0),
    'items/two.png': smallRect(16),
  });
  pack.seal();
  return pack;
}

export const EYE = [0x14, 0x14, 0x1c, 0xff];
export const SKIN = [0xff, 0xd6, 0xaa, 0xff];

/** A pixel of one of the side pictures, to draw differently. */
export interface Spoil {
  key: string;
  x: number;
  y: number;
  colour: number[];
}

/**
 * A pack with the 12 side pictures that the build corrects, each with the row of the face as it is
 * supplied: skin, and an eye against the far end.
 */
export function createPlayerPack(spoil?: Spoil, without?: string): SmallPack {
  const pack = new SmallPack();
  const keys = [1, 2, 3, 4, 5, 6]
    .flatMap((version) => [`player_v${String(version)}_left`, `player_v${String(version)}_right`])
    .filter((key) => key !== without);
  const atlas = { width: 512, height: 672, pixels: Buffer.alloc(512 * 672 * 4) };
  const paint = (index: number, x: number, y: number, colour: number[]): void => {
    atlas.pixels.set(colour, (y * atlas.width + index * 16 + x) * 4);
  };

  keys.forEach((key, index) => {
    const left = key.endsWith('_left');
    for (let x = 5; x <= 10; x += 1) paint(index, x, 6, x === (left ? 5 : 10) ? EYE : SKIN);
    if (spoil?.key === key) paint(index, spoil.x, spoil.y, spoil.colour);
    pack.write(`originals/player/${key}.png`, makePng(16, 16));
  });
  pack.writeJson(
    'originals/manifest.json',
    keys.map((key) => smallRow(key, { asset_key: key, file: `player/${key}.png` })),
  );
  pack.write('originals/atlas/moonbell_vale_atlas.png', encodeRgba(atlas));
  pack.writeJson(
    'originals/atlas/atlas_index.json',
    Object.fromEntries(keys.map((key, index) => [`player/${key}.png`, smallRect(index * 16)])),
  );
  pack.seal();
  return pack;
}
