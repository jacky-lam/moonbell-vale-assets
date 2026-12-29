import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { buildPack } from './lib/build-pack.js';
import { formatProblem } from './lib/report.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = fileURLToPath(new URL('../dist', import.meta.url));
const { version } = z
  .object({ version: z.string() })
  .parse(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')));

const result = buildPack(root, outDir, version);

if (result.ok) {
  for (const file of result.files) console.log(`dist/${file}`);
} else {
  for (const problem of result.problems) console.error(formatProblem(problem));
  console.error('Nothing was built.');
  process.exitCode = 1;
}
