import { fileURLToPath } from 'node:url';
import { formatProblem } from './lib/report.js';
import { validatePack } from './lib/validate-pack.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const { problems, summary } = validatePack(root);

if (problems.length > 0) {
  for (const problem of problems) console.error(formatProblem(problem));
  console.error(`${String(problems.length)} problem(s) found.`);
  process.exitCode = 1;
} else {
  console.log(
    `OK: ${String(summary.rows)} rows, ${String(summary.icons)} icons, ` +
      `${String(summary.atlasEntries)} atlas entries, ${String(summary.checksummed)} checksums.`,
  );
}
