import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { sha256 } from '../scripts/lib/files.js';
import { validatePack } from '../scripts/lib/validate-pack.js';

// The counts describe the current pack. A later pack changes them here, not in the checks.
const root = fileURLToPath(new URL('..', import.meta.url));
const report = validatePack(root);

function countBy(values: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}

describe('the published pack', () => {
  it('passes every check', () => {
    expect(report.problems).toEqual([]);
  });

  it('has the expected numbers for V-1 to V-6 and V-9', () => {
    expect(report.summary).toEqual({
      rows: 1487,
      keys: 1487,
      files: 1337,
      icons: 1337,
      atlasEntries: 1337,
      checksummed: 1340,
    });
  });

  it('has the expected rows per milestone (V-7)', () => {
    expect(countBy((report.pack?.rows ?? []).map((row) => row.milestone))).toEqual({
      Prototype: 120,
      MVP1: 685,
      MVP2: 513,
      MVP3: 169,
    });
  });

  it('has the expected rows per rarity (V-8)', () => {
    expect(countBy((report.pack?.rows ?? []).map((row) => row.rarity))).toEqual({
      '': 797,
      Common: 303,
      Uncommon: 245,
      Rare: 107,
      Epic: 35,
    });
  });

  it.each([
    ['manifest.json', '51a18cb3628d6db95a3b88d29b447b7db63c4a7f984a2233b1307dbc7495f1e2'],
    [
      'atlas/moonbell_vale_atlas.png',
      'f8c1e87d655b7a51f25fbdcb7668197c6e301c06fb294b0a7b71e9c54ecdb726',
    ],
    ['atlas/atlas_index.json', '13131821de8d48179cf0a12d1e216f92730804edc0fb46d441e70e64a67104c8'],
  ])('holds %s byte for byte', (path, hash) => {
    expect(sha256(readFileSync(new URL(`../originals/${path}`, import.meta.url)))).toBe(hash);
  });
});
