#!/usr/bin/env node
/**
 * Unit gate for the Growth Plan goal disclosure.
 *
 * 1. Groups are COLLAPSED BY DEFAULT — an empty expanded-set means nothing is
 *    open, so the page loads with no sub-goal/action-item text rendered.
 * 2. Toggling is a pure, reversible, immutable set transition (click to open,
 *    click again to close).
 * 3. Strategies (sub-goals) are rolled under the goal they relate to, and no
 *    strategy is ever dropped — extras fall back to the last goal, and an
 *    objective with no goals gets a single fallback bucket.
 *
 * Runs without a build: the model source is type-annotation-only TS, stripped
 * before evaluation.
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

// ------------------------------------------------------------------ load model
const src = read('src/app/diagnostic/_growth-collapse.ts');
const jsBody = src
  .replace(/export function (\w+)\(([^)]*)\)\s*:\s*[^{]+\{/g, (_m, name, params) => {
    const p = params
      .split(',')
      .map((s) => s.split(':')[0].trim())
      .filter(Boolean)
      .join(', ');
    return `function ${name}(${p}) {`;
  })
  .replace(/\[\] as any\[\]/g, '[]');
const model = new Function(
  `${jsBody}\nreturn { isGrowthGroupExpanded, toggleGrowthGroup, attachStrategiesToGoals };`,
)();
const { isGrowthGroupExpanded, toggleGrowthGroup, attachStrategiesToGoals } = model;

// ------------------------------------------------------ 1. collapsed by default
const empty = new Set();
check('fresh page, nothing expanded -> goal group collapsed', isGrowthGroupExpanded(empty, 'g1', false) === false);
check('unknown key -> collapsed', isGrowthGroupExpanded(new Set(['g2']), 'g1', false) === false);
check('blank key -> collapsed', isGrowthGroupExpanded(new Set(['']), '', false) === false);
check('expanded key -> open', isGrowthGroupExpanded(new Set(['g1']), 'g1', false) === true);
check(
  'an active completion filter does NOT auto-open groups (collapsed by default always)',
  isGrowthGroupExpanded(empty, 'g1', true) === false,
);

// -------------------------------------------------------- 2. toggle round-trip
const opened = toggleGrowthGroup(empty, 'g1');
check('click opens the group', isGrowthGroupExpanded(opened, 'g1', false) === true);
const closed = toggleGrowthGroup(opened, 'g1');
check('clicking again re-collapses the group', isGrowthGroupExpanded(closed, 'g1', false) === false);
check('toggle does not mutate the previous set (signal-safe)', empty.size === 0 && opened.size === 1);
check('toggling one group leaves the others alone', (() => {
  const two = toggleGrowthGroup(toggleGrowthGroup(empty, 'a'), 'b');
  const afterClose = toggleGrowthGroup(two, 'a');
  return isGrowthGroupExpanded(afterClose, 'a', false) === false && isGrowthGroupExpanded(afterClose, 'b', false) === true;
})());

// ------------------------------------------------- 3. strategies roll under goals
const goal = (k) => ({ itemKey: k, goal: k, measures: [] });
const strat = (n) => ({ strategy: n, tactics: [{ text: n + '-t', itemKey: n + '-t' }] });
const fallback = { itemKey: 'other', goal: 'Other', measures: [] };

const even = attachStrategiesToGoals([goal('a'), goal('b')], [strat('s1'), strat('s2')], fallback);
check('one strategy per goal, index aligned', even.length === 2 && even[0].strategies[0].strategy === 's1' && even[1].strategies[0].strategy === 's2');

const extra = attachStrategiesToGoals([goal('a')], [strat('s1'), strat('s2'), strat('s3')], fallback);
check('extra strategies fall back to the last goal, none dropped', extra.length === 1 && extra[0].strategies.length === 3);

const noGoals = attachStrategiesToGoals([], [strat('s1')], fallback);
check('objective with no goals gets one fallback bucket carrying the strategies', noGoals.length === 1 && noGoals[0].itemKey === 'other' && noGoals[0].strategies.length === 1);

check('nothing at all -> nothing rendered', attachStrategiesToGoals([], [], fallback).length === 0);
check('goals with no strategies still render, with an empty nested list', (() => {
  const r = attachStrategiesToGoals([goal('a')], [], fallback);
  return r.length === 1 && Array.isArray(r[0].strategies) && r[0].strategies.length === 0;
})());
check('total strategies are conserved', (() => {
  const ss = [strat('s1'), strat('s2'), strat('s3'), strat('s4')];
  const r = attachStrategiesToGoals([goal('a'), goal('b')], ss, fallback);
  return r.reduce((n, g) => n + g.strategies.length, 0) === ss.length;
})());
check('goal fields survive the roll-up', even[0].goal === 'a' && even[0].itemKey === 'a');

console.log(failures === 0 ? '\nAll growth-collapse model checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
