import { z } from 'zod';
import { ICON_SIZE } from './icons.js';
import { readPngHeader } from './png.js';
import type { Problem } from './report.js';

export const ATLAS_PATH = 'atlas/moonbell_vale_atlas.png';
export const ATLAS_INDEX_PATH = 'atlas/atlas_index.json';
export const ATLAS_WIDTH = 512;
export const ATLAS_HEIGHT = 672;

const rectSchema = z.object({
  x: z.int().nonnegative(),
  y: z.int().nonnegative(),
  w: z.literal(ICON_SIZE),
  h: z.literal(ICON_SIZE),
});

export type Rect = z.infer<typeof rectSchema>;

export interface AtlasResult {
  problems: Problem[];
  entryCount: number;
  /** Positions that are well formed and inside the atlas, by file path. */
  positions: Map<string, Rect>;
}

const problem = (message: string): Problem => ({ check: 'V-6', message });

function findOverlaps(positions: ReadonlyMap<string, Rect>): Problem[] {
  // Every rectangle has the same size, so after sorting by row only near neighbours can touch.
  const sorted = [...positions].sort(([, a], [, b]) => a.y - b.y || a.x - b.x);
  const problems: Problem[] = [];
  sorted.forEach(([path, rect], index) => {
    for (let next = index + 1; next < sorted.length; next += 1) {
      const other = sorted[next];
      if (other === undefined) break;
      const [otherPath, otherRect] = other;
      if (otherRect.y >= rect.y + rect.h) break;
      if (otherRect.x < rect.x + rect.w && rect.x < otherRect.x + otherRect.w) {
        problems.push(problem(`${path} and ${otherPath} overlap`));
      }
    }
  });
  return problems;
}

export function checkAtlas(
  atlas: Buffer | null,
  index: unknown,
  listedFiles: ReadonlySet<string>,
): AtlasResult {
  const result: AtlasResult = { problems: [], entryCount: 0, positions: new Map() };
  const { problems, positions } = result;

  const header = atlas === null ? null : readPngHeader(atlas);
  if (header?.width !== ATLAS_WIDTH || header.height !== ATLAS_HEIGHT) {
    problems.push(
      problem(`${ATLAS_PATH} is not a ${String(ATLAS_WIDTH)}x${String(ATLAS_HEIGHT)} PNG`),
    );
  }

  const entries = z.record(z.string(), z.unknown()).safeParse(index);
  if (!entries.success) {
    problems.push(problem(`${ATLAS_INDEX_PATH} is missing or is not a JSON object`));
    return result;
  }
  result.entryCount = Object.keys(entries.data).length;

  for (const [path, value] of Object.entries(entries.data)) {
    if (!listedFiles.has(path)) {
      problems.push(problem(`${path} has a position but is not in the manifest`));
    }
    const rect = rectSchema.safeParse(value);
    if (!rect.success) {
      problems.push(problem(`${path} has no 16x16 position with whole x and y`));
      continue;
    }
    const { x, y, w, h } = rect.data;
    if (x + w > ATLAS_WIDTH || y + h > ATLAS_HEIGHT) {
      problems.push(problem(`${path} lies outside the atlas`));
      continue;
    }
    positions.set(path, rect.data);
  }

  for (const path of listedFiles) {
    if (!Object.hasOwn(entries.data, path)) {
      problems.push(problem(`${path} has no position in the atlas`));
    }
  }
  problems.push(...findOverlaps(positions));
  return result;
}
