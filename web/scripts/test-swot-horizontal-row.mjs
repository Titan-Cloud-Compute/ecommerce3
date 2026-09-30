#!/usr/bin/env node
/**
 * Source gate: the four SWOT quadrants sit side by side in ONE horizontal row.
 *
 * `.swot-grid` used to be `repeat(2, 1fr)` — a 2x2 block that pushed
 * Opportunities/Threats below the fold. It must now resolve to FOUR tracks on
 * desktop, with `align-items: start` so an expanded quadrant grows alone
 * instead of stretching its three collapsed siblings. Narrow viewports may
 * still fall back, but only inside a media query.
 *
 * `--self-test` restores the 2-column grid, drops the align-items rule and
 * un-scopes the narrow fallback, asserting the gate FAILS on each.
 */
import { DIR, read, stripComments, report, selfTest, finish } from './_swot-gate-lib.mjs';

const PATHS = {
  styles: `${DIR}/_diagnostic-component.styles.ts`,
  grid: `${DIR}/_diagnostic-swot-grid.template.ts`,
};
const loadSources = () => ({ styles: read(PATHS.styles), grid: read(PATHS.grid) });

/** The unconditional (non-media-query) `.swot-grid` declaration block. */
const baseGridRule = (styles) => {
  const lines = stripComments(styles).split('\n');
  const hit = lines.find((l) => /^\s*\.swot-grid\s*\{/.test(l));
  return hit || '';
};

function runChecks(src) {
  const styles = stripComments(src.styles);
  const grid = stripComments(src.grid);
  const base = baseGridRule(src.styles);
  const out = [];
  const add = (name, ok, detail) => out.push({ name, ok: !!ok, detail });

  add('an unconditional .swot-grid rule exists', base.length > 0);
  add('the grid is a CSS grid', /display:\s*grid/.test(base));
  add(
    'desktop grid declares FOUR equal tracks',
    /grid-template-columns:\s*repeat\(4,\s*1fr\)/.test(base),
    base.trim(),
  );
  add(
    'the old 2x2 block is gone from the base rule',
    !/grid-template-columns:\s*repeat\(2,\s*1fr\)/.test(base),
  );
  add(
    'an expanded quadrant does not stretch its siblings (align-items: start)',
    /align-items:\s*start/.test(base),
  );
  add('the quadrants still have a gap', /gap:\s*[\d.]+rem/.test(base));

  // Any narrower fallback must live INSIDE a media query, never unconditionally.
  const mediaFallbacks = styles
    .split('\n')
    .filter((l) => /@media[^{]*\{\s*\.swot-grid\s*\{/.test(l));
  const strayFallback = styles
    .split('\n')
    .some((l) => /^\s*\.swot-grid\s*\{/.test(l) && !/repeat\(4,\s*1fr\)/.test(l));
  add('no unconditional narrow fallback overrides the four-track row', !strayFallback);
  add('narrow-viewport fallbacks are media-query scoped', mediaFallbacks.length >= 1);

  // The row must still be exactly the four quadrants, each collapsible.
  add('grid renders one .swot-quadrant per key', /class="swot-quadrant"/.test(grid));
  add('quadrants come from swotQuadrants()', /@for \(q of swotQuadrants\(\); track q\.key\)/.test(grid));
  add('each quadrant title is a toggle button', /<button[\s\S]*?class="swot-title"[\s\S]*?\(click\)="toggleSwot\(q\.key\)"/.test(grid));
  for (const k of ['strengths', 'weaknesses', 'opportunities', 'threats']) {
    add(`.swot-${k} accent rule kept`, new RegExp(`\\.swot-${k}\\s*\\{`).test(styles));
  }

  return out;
}

const live = loadSources();
let failures = report('SWOT horizontal-row gate — live sources:', runChecks(live));

if (process.argv.includes('--self-test')) {
  failures += selfTest(
    live,
    [
      [
        'reverted to the 2x2 block',
        (s) => ({
          ...s,
          styles: s.styles.replace('repeat(4, 1fr); gap: 1rem; align-items: start;', 'repeat(2, 1fr); gap: 1rem; align-items: start;'),
        }),
      ],
      [
        'align-items: start dropped',
        (s) => ({ ...s, styles: s.styles.replace('gap: 1rem; align-items: start;', 'gap: 1rem;') }),
      ],
      [
        'single-column fallback un-scoped from its media query',
        (s) => ({
          ...s,
          styles: s.styles.replace(
            '@media (max-width: 560px) { .swot-grid { grid-template-columns: 1fr; } }',
            '.swot-grid { grid-template-columns: 1fr; }',
          ),
        }),
      ],
      [
        'display:grid removed',
        (s) => ({ ...s, styles: s.styles.replace('.swot-grid { display: grid;', '.swot-grid { display: block;') }),
      ],
      [
        'quadrant toggle button removed',
        (s) => ({ ...s, grid: s.grid.replace('(click)="toggleSwot(q.key)"', '') }),
      ],
      [
        'a quadrant accent rule deleted',
        (s) => ({ ...s, styles: s.styles.replace(/^\s*\.swot-threats\s*\{.*$/m, '') }),
      ],
    ],
    runChecks,
  );
}

finish(failures, 'SWOT horizontal-row');
