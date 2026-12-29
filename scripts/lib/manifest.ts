import { z } from 'zod';
import type { Problem } from './report.js';

const manifestRowSchema = z.object({
  asset_key: z.string(),
  display_name: z.string(),
  category: z.string(),
  rarity: z.string(),
  file: z.string(),
  shared_with: z.string(),
  notes: z.string(),
  milestone: z.string(),
});

export type ManifestRow = z.infer<typeof manifestRowSchema>;

const ASSET_KEY = /^[a-z0-9_]+$/;
// One folder and one name, so a listed path can never leave the originals folder.
const FILE_PATH = /^[a-z0-9_]+\/[a-z0-9_]+\.png$/;
const MILESTONES = new Set(['Prototype', 'MVP1', 'MVP2', 'MVP3']);
const RARITIES = new Set(['', 'Common', 'Uncommon', 'Rare', 'Epic']);

export interface ManifestResult {
  problems: Problem[];
  rowCount: number;
  /** Rows that passed V-1. */
  rows: ManifestRow[];
  keys: Set<string>;
  /** Listed files with a safe path (V-3). Only these are ever opened. */
  files: Set<string>;
}

export function checkManifest(data: unknown): ManifestResult {
  const result: ManifestResult = {
    problems: [],
    rowCount: 0,
    rows: [],
    keys: new Set(),
    files: new Set(),
  };
  const { problems, rows, keys, files } = result;

  if (!Array.isArray(data)) {
    problems.push({ check: 'V-1', message: 'manifest.json is missing or is not a JSON list' });
    return result;
  }
  result.rowCount = data.length;

  data.forEach((value: unknown, index) => {
    const parsed = manifestRowSchema.safeParse(value);
    if (!parsed.success) {
      const fields = parsed.error.issues.map((issue) => issue.path.join('.') || '(row)');
      problems.push({
        check: 'V-1',
        message: `row ${String(index)}: missing or not text: ${fields.join(', ')}`,
      });
      return;
    }
    const row = parsed.data;
    rows.push(row);

    if (!ASSET_KEY.test(row.asset_key)) {
      problems.push({ check: 'V-2', message: `row ${String(index)}: bad key "${row.asset_key}"` });
    }
    if (keys.has(row.asset_key)) {
      problems.push({ check: 'V-2', message: `duplicate key "${row.asset_key}"` });
    }
    keys.add(row.asset_key);

    if (FILE_PATH.test(row.file)) files.add(row.file);
    else problems.push({ check: 'V-3', message: `${row.asset_key}: bad file path "${row.file}"` });

    if (!MILESTONES.has(row.milestone)) {
      problems.push({
        check: 'V-7',
        message: `${row.asset_key}: unknown milestone "${row.milestone}"`,
      });
    }
    if (!RARITIES.has(row.rarity)) {
      problems.push({ check: 'V-8', message: `${row.asset_key}: unknown rarity "${row.rarity}"` });
    }
  });

  return result;
}
