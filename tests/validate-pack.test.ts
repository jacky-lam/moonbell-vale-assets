import { rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CheckId } from '../scripts/lib/report.js';
import { validatePack } from '../scripts/lib/validate-pack.js';
import {
  createSmallPack,
  makePng,
  smallRect,
  smallRow,
  type SmallPack,
} from './helpers/small-pack.js';

let pack: SmallPack;

beforeEach(() => {
  pack = createSmallPack();
});

afterEach(() => {
  pack.remove();
});

const failedChecks = (): CheckId[] => [
  ...new Set(validatePack(pack.root).problems.map((problem) => problem.check)),
];

const setRows = (...rows: unknown[]): void => {
  pack.writeJson('originals/manifest.json', rows);
  pack.seal();
};

const setPositions = (positions: Record<string, unknown>): void => {
  pack.writeJson('originals/atlas/atlas_index.json', positions);
  pack.seal();
};

const goodPositions = { 'items/one.png': smallRect(0), 'items/two.png': smallRect(16) };

describe('a small valid pack', () => {
  it('has no problems', () => {
    expect(validatePack(pack.root).problems).toEqual([]);
  });
});

describe('V-1 row shape', () => {
  it('reports a missing field', () => {
    const { notes, ...withoutNotes } = smallRow('one');
    expect(notes).toBe('');
    setRows(withoutNotes, smallRow('two'));
    expect(failedChecks()).toContain('V-1');
  });

  it('reports a field that is not text', () => {
    setRows(smallRow('one', { rarity: 3 }), smallRow('two'));
    expect(failedChecks()).toContain('V-1');
  });

  it('reports a manifest that is not JSON', () => {
    pack.write('originals/manifest.json', 'not json');
    pack.seal();
    expect(failedChecks()).toContain('V-1');
  });
});

describe('V-2 asset keys', () => {
  it('reports a repeated key', () => {
    setRows(smallRow('one'), smallRow('two', { asset_key: 'item_one' }));
    expect(failedChecks()).toEqual(['V-2']);
  });

  it('reports a key with other characters', () => {
    setRows(smallRow('one', { asset_key: 'Item-One' }), smallRow('two'));
    expect(failedChecks()).toEqual(['V-2']);
  });
});

describe('V-3 file paths', () => {
  it.each(['../secret.png', '/etc/one.png', 'items/../../one.png', 'items/one.jpg'])(
    'reports %s',
    (file) => {
      setRows(smallRow('one'), smallRow('two'), smallRow('three', { file }));
      expect(failedChecks()).toEqual(['V-3']);
    },
  );
});

describe('V-4 files on disk', () => {
  it('reports a listed file that is missing', () => {
    rmSync(join(pack.root, 'originals/items/two.png'));
    pack.seal();
    expect(failedChecks()).toEqual(['V-4']);
  });

  it('reports an icon that is not listed', () => {
    pack.write('originals/items/extra.png', makePng(16, 16));
    pack.seal();
    expect(failedChecks()).toEqual(['V-4']);
  });

  it('reports a link', () => {
    symlinkSync('one.png', join(pack.root, 'originals/items/link.png'));
    expect(failedChecks()).toEqual(['V-4']);
  });
});

describe('V-5 icon format', () => {
  it.each([
    ['the wrong size', makePng(32, 16)],
    ['16-bit channels', makePng(16, 16, 16)],
    ['no alpha channel', makePng(16, 16, 8, 2)],
    ['not a PNG', Buffer.from('plain text, long enough to hold a header')],
  ])('reports an icon with %s', (_, content) => {
    pack.write('originals/items/one.png', content);
    pack.seal();
    expect(failedChecks()).toEqual(['V-5']);
  });
});

describe('V-6 atlas', () => {
  it('reports an atlas of the wrong size', () => {
    pack.write('originals/atlas/moonbell_vale_atlas.png', makePng(512, 512));
    pack.seal();
    expect(failedChecks()).toEqual(['V-6']);
  });

  it.each([
    ['a missing position', { 'items/one.png': smallRect(0) }],
    ['a position outside the atlas', { ...goodPositions, 'items/two.png': smallRect(504) }],
    ['a position of the wrong size', { ...goodPositions, 'items/two.png': { x: 16, y: 0 } }],
    ['overlapping positions', { ...goodPositions, 'items/two.png': smallRect(8, 8) }],
    ['an unknown entry', { ...goodPositions, 'items/three.png': smallRect(32) }],
  ])('reports %s', (_, positions) => {
    setPositions(positions);
    expect(failedChecks()).toEqual(['V-6']);
  });
});

describe('V-7 milestone', () => {
  it('reports an unknown milestone', () => {
    setRows(smallRow('one', { milestone: 'Growth' }), smallRow('two'));
    expect(failedChecks()).toEqual(['V-7']);
  });
});

describe('V-8 rarity', () => {
  it('reports an unknown rarity', () => {
    setRows(smallRow('one', { rarity: 'Legendary' }), smallRow('two'));
    expect(failedChecks()).toEqual(['V-8']);
  });

  it('accepts an empty rarity', () => {
    setRows(smallRow('one', { rarity: '' }), smallRow('two'));
    expect(failedChecks()).toEqual([]);
  });
});

describe('V-9 checksums', () => {
  it('reports a changed file', () => {
    pack.write('originals/items/one.png', Buffer.concat([makePng(16, 16), Buffer.from([0])]));
    expect(failedChecks()).toEqual(['V-9']);
  });

  it('reports a file with no checksum', () => {
    pack.write('originals/atlas/notes.txt', 'extra');
    expect(failedChecks()).toEqual(['V-9']);
  });

  it('reports a checksum with no file', () => {
    pack.write('originals/atlas/notes.txt', 'extra');
    pack.seal();
    rmSync(join(pack.root, 'originals/atlas/notes.txt'));
    expect(failedChecks()).toEqual(['V-9']);
  });

  it('reports a missing checksum file', () => {
    rmSync(join(pack.root, 'CHECKSUMS.sha256'));
    expect(failedChecks()).toEqual(['V-9']);
  });
});

describe('more than one fault', () => {
  it('reports every problem', () => {
    setRows(smallRow('one', { milestone: 'Growth' }), smallRow('two', { rarity: 'Mythic' }));
    expect(failedChecks()).toEqual(['V-7', 'V-8']);
  });
});
