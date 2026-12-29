import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { listFiles, readBytes, sha256 } from '../../scripts/lib/files.js';

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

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
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.alloc(rowBytes * height))),
    chunk('IEND', Buffer.alloc(0)),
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
