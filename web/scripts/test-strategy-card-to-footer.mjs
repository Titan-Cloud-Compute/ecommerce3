#!/usr/bin/env node
/**
 * Source gate: the Strategy card reaches DOWN TO the support footer.
 *
 * `.diagnostic-main` pads the whole diagnostic region by 2rem. On the Strategy
 * tab that bottom gutter left a strip of page background between the card and
 * `app-support-footer`, so the card visibly stopped short. The variant scoped
 * with `:has(> .strategy-section)` must zero the BOTTOM padding only — the side
 * (and top) gutters are the page measure and must survive — while the card
 * itself keeps `flex: 1 1 auto` so it grows into the freed space.
 *
 * `--self-test` restores the bottom gutter, zeroes the side gutters instead,
 * and drops the card's flex-grow, asserting the gate FAILS on each.
 */
import { DIR, read, stripComments, report, selfTest, finish } from './_swot-gate-lib.mjs';

const PATHS = { layout: `${DIR}/_diagnostic-component.layout.styles.ts` };
const loadSources = () => ({ layout: read(PATHS.layout) });

/** Every declaration block whose line starts with `selector`. The strategy
 *  region is targeted by more than one rule (a shared flex-column rule it
 *  shares with the 4C section, plus the gutter override), so collect them all. */
const rulesFor = (css, selector) =>
  css
    .split('\n')
    .filter((l) => l.trim().startsWith(selector) && l.includes('{') && !l.trim().startsWith('@media'));
const ruleFor = (css, selector) => rulesFor(css, selector)[0] || '';

function runChecks(src) {
  const css = stripComments(src.layout);
  const out = [];
  const add = (name, ok, detail) => out.push({ name, ok: !!ok, detail });

  const base = ruleFor(css, '.diagnostic-main {');
  const strategyMainRules = rulesFor(css, '.diagnostic-main:has(> .strategy-section) {');
  const strategyMain = strategyMainRules.join('\n');
  const card = ruleFor(css, '.diagnostic-main:has(> .strategy-section) > .strategy-section {');

  add('the base .diagnostic-main rule still exists', base.length > 0);
  add('the base region still has its 2rem gutter', /padding:\s*2rem/.test(base), base.trim());

  add(
    'a strategy-scoped .diagnostic-main override exists',
    strategyMainRules.length > 0,
    'expected `.diagnostic-main:has(> .strategy-section) { padding-bottom: 0; }`',
  );
  add(
    'the strategy region bottom gutter is zeroed',
    strategyMainRules.some((r) => /padding-bottom:\s*0(?![.\d])/.test(r)),
    strategyMain.trim(),
  );
  add(
    'the side gutters are NOT removed along with the bottom one',
    !/padding(-left|-right|-inline[a-z-]*)?:\s*0(?![.\d])/.test(strategyMain) &&
      !/\bpadding:\s*0(?![.\d])/.test(strategyMain),
    strategyMain.trim(),
  );

  add('the strategy card rule exists', card.length > 0);
  add('the card grows to fill the region', /flex:\s*1 1 auto/.test(card), card.trim());
  add('the card can shrink below its content (min-height: 0)', /min-height:\s*0/.test(card));
  add('the card scrolls internally rather than overflowing the footer', /overflow-y:\s*auto/.test(card));
  add(
    'the strategy region is a flex column so the card can stretch',
    /\.diagnostic-main:has\(> \.strategy-section\) \{ display: flex; flex-direction: column;/.test(
      css.replace(/,\n\s*/g, ',\n').replace(/\n/g, '\n'),
    ) || /:has\(> \.strategy-section\) \{[^}]*display: flex[^}]*flex-direction: column/.test(css),
  );

  return out;
}

const live = loadSources();
let failures = report('Strategy-card-to-footer gate — live sources:', runChecks(live));

if (process.argv.includes('--self-test')) {
  failures += selfTest(
    live,
    [
      [
        'bottom gutter restored',
        (s) => ({
          ...s,
          layout: s.layout.replace(
            '.diagnostic-main:has(> .strategy-section) { padding-bottom: 0; }',
            '.diagnostic-main:has(> .strategy-section) { padding-bottom: 2rem; }',
          ),
        }),
      ],
      [
        'the whole override removed',
        (s) => ({
          ...s,
          layout: s.layout.replace(
            '\n    .diagnostic-main:has(> .strategy-section) { padding-bottom: 0; }',
            '',
          ),
        }),
      ],
      [
        'all padding zeroed (side gutters lost too)',
        (s) => ({
          ...s,
          layout: s.layout.replace(
            '.diagnostic-main:has(> .strategy-section) { padding-bottom: 0; }',
            '.diagnostic-main:has(> .strategy-section) { padding: 0; }',
          ),
        }),
      ],
      [
        'side gutters explicitly zeroed',
        (s) => ({
          ...s,
          layout: s.layout.replace(
            '.diagnostic-main:has(> .strategy-section) { padding-bottom: 0; }',
            '.diagnostic-main:has(> .strategy-section) { padding-bottom: 0; padding-left: 0; }',
          ),
        }),
      ],
      [
        "the card's flex-grow dropped",
        (s) => ({
          ...s,
          layout: s.layout.replace(
            '> .strategy-section { flex: 1 1 auto;',
            '> .strategy-section { flex: 0 0 auto;',
          ),
        }),
      ],
      [
        'base region gutter deleted',
        (s) => ({ ...s, layout: s.layout.replace('overflow-y: auto; padding: 2rem;', 'overflow-y: auto;') }),
      ],
    ],
    runChecks,
  );
}

finish(failures, 'strategy-card-to-footer');
