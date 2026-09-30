// Shared helpers for the Strategy-tab SWOT source gates.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
export const read = (p) => readFileSync(resolve(root, p), 'utf8');
export const DIR = 'src/app/diagnostic';

/** Comments legitimately describe the OLD behaviour; only real code counts. */
export const stripComments = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*'))
    .join('\n');

export const report = (title, results) => {
  console.log(title);
  let failures = 0;
  for (const r of results) {
    if (r.ok) console.log(`  ok  ${r.name}`);
    else {
      failures++;
      console.error(`FAIL  ${r.name}${r.detail ? ' — ' + r.detail : ''}`);
    }
  }
  return failures;
};

export const selfTest = (live, mutations, runChecks) => {
  console.log('\nSelf-test — each mutation must be caught:');
  let failures = 0;
  for (const [name, mutate] of mutations) {
    const mutated = mutate(structuredClone(live));
    const changed = JSON.stringify(mutated) !== JSON.stringify(live);
    const caught = changed && runChecks(mutated).some((r) => !r.ok);
    if (caught) console.log(`  ok  oracle rejects: ${name}`);
    else {
      failures++;
      console.error(
        `FAIL  oracle did NOT reject: ${name}${changed ? '' : ' (mutation did not apply)'}`,
      );
    }
  }
  return failures;
};

export const finish = (failures, label) => {
  console.log(failures === 0 ? `\nAll ${label} checks passed.` : `\n${failures} check(s) failed.`);
  process.exit(failures === 0 ? 0 : 1);
};
