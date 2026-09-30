#!/usr/bin/env node
/**
 * Unit gate for the Growth Plan SUPPORTING GOALS (measures) disclosure.
 *
 * Property under test: the supporting-goal list under an action item is
 *   1. rendered ONLY inside the per-goal disclosure region, so it is
 *      COLLAPSED BY DEFAULT (the expanded-set signal starts empty), and
 *   2. reversible — one click opens it, the next click re-collapses it, and
 *   3. the goal label no longer carries a literal 🎯 archery emoji.
 *
 * Fail-to-pass before the change: `<ul class="gs-measures">` sat OUTSIDE the
 * `@if (isGrowthGoalExpanded(...))` block, so the measures were always visible.
 *
 * Runs without a build: the collapse model is type-annotation-only TS, stripped
 * before evaluation; the template is a plain string constant.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');

let failures = 0;
const check = (name, ok, detail = '') => {
  if (ok) console.log(`  ok  ${name}`);
  else {
    failures++;
    console.error(`FAIL  ${name}${detail ? ' — ' + detail : ''}`);
  }
};

// ------------------------------------------------------------- collapse model
const modelSrc = read('src/app/diagnostic/_growth-collapse.ts');
const jsBody = modelSrc
  .replace(/export function (\w+)\(([^)]*)\)\s*:\s*[^{]+\{/g, (_m, name, params) => {
    const p = params
      .split(',')
      .map((s) => s.split(':')[0].trim())
      .filter(Boolean)
      .join(', ');
    return `function ${name}(${p}) {`;
  })
  .replace(/\[\] as any\[\]/g, '[]');
const { isGrowthGroupExpanded, toggleGrowthGroup } = new Function(
  `${jsBody}\nreturn { isGrowthGroupExpanded, toggleGrowthGroup };`,
)();

const empty = new Set();
check('supporting goals start collapsed for every action item', isGrowthGroupExpanded(empty, 'goal-1', false) === false);
const opened = toggleGrowthGroup(empty, 'goal-1');
check('clicking the disclosure opens that goal', isGrowthGroupExpanded(opened, 'goal-1', false) === true);
check('opening one goal leaves the others collapsed', isGrowthGroupExpanded(opened, 'goal-2', false) === false);
const reclosed = toggleGrowthGroup(opened, 'goal-1');
check('clicking again re-collapses the goal', isGrowthGroupExpanded(reclosed, 'goal-1', false) === false);
check('toggling is immutable (signal-safe)', empty.size === 0 && opened.size === 1);

// --------------------------------------------------------------- goal markup
const tpl = read('src/app/diagnostic/_diagnostic-growth-objective.template.ts');

check('no archery emoji anywhere in the growth objective markup', !tpl.includes('\u{1F3AF}'));

const measuresAt = tpl.indexOf('class="gs-measures"');
check('supporting-goal list still exists', measuresAt !== -1);

const disclosureAt = tpl.indexOf('@if (isGrowthGoalExpanded(g.itemKey))');
check('goal disclosure block exists', disclosureAt !== -1);
check(
  'supporting-goal list is rendered INSIDE the goal disclosure block',
  measuresAt > disclosureAt,
  `gs-measures@${measuresAt} vs disclosure@${disclosureAt}`,
);

const subAt = tpl.indexOf('class="gs-goal-sub"');
check('supporting-goal list lives inside the collapsible region wrapper', subAt !== -1 && measuresAt > subAt);

check('goal row still renders an aria-expanded disclosure control', /class="gs-goal-toggle"/.test(tpl) && /\[attr\.aria-expanded\]="isGrowthGoalExpanded\(g\.itemKey\)"/.test(tpl));
check('the disclosure control is NOT conditional on strategies existing', (() => {
  const toggleAt = tpl.indexOf('class="gs-goal-toggle"');
  const between = tpl.slice(tpl.indexOf('<div class="gs-goal gs-trackable"'), toggleAt);
  return toggleAt !== -1 && !between.includes('@if (g.strategies.length)');
})());
check('the disclosure control toggles the goal group', /\(click\)="toggleGrowthGoal\(g\.itemKey\)"/.test(tpl));
check('component state starts with nothing expanded', /expandedGrowthGoals = signal<ReadonlySet<string>>\(new Set<string>\(\)\)/.test(read('src/app/diagnostic/_diagnostic-component-impl.ts')));

console.log(failures === 0 ? '\nAll growth supporting-goal disclosure checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
