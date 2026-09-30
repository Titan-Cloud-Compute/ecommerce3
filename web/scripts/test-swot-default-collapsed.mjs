#!/usr/bin/env node
/**
 * Source gate: every SWOT quadrant on the Strategy tab starts COLLAPSED.
 *
 * `createOpenSwotQuadrants()` seeds the open-quadrant set. It used to seed all
 * four keys, so Strengths/Weaknesses/Opportunities/Threats all rendered
 * expanded and the user had to scroll to reach the lower two. It must now seed
 * an EMPTY set, while the per-quadrant toggle keeps working.
 *
 * `--self-test` re-seeds the set (all four, and a single key) and strips the
 * toggle wiring, asserting the gate FAILS on each.
 */
import { DIR, read, stripComments, report, selfTest, finish } from './_swot-gate-lib.mjs';

const PATHS = {
  open: `${DIR}/_swot-quadrant-open.ts`,
  grid: `${DIR}/_diagnostic-swot-grid.template.ts`,
  impl: `${DIR}/_diagnostic-component-impl.ts`,
};
const loadSources = () => ({
  open: read(PATHS.open),
  grid: read(PATHS.grid),
  impl: read(PATHS.impl),
});

const KEYS = ['strengths', 'weaknesses', 'opportunities', 'threats'];

function runChecks(src) {
  const open = stripComments(src.open);
  const grid = stripComments(src.grid);
  const impl = stripComments(src.impl);
  const out = [];
  const add = (name, ok, detail) => out.push({ name, ok: !!ok, detail });

  add('createOpenSwotQuadrants() still exists', /export function createOpenSwotQuadrants\(\)/.test(open));
  add(
    'the open-quadrant set is seeded EMPTY',
    /return signal<Set<string>>\(new Set<string>\(\)\);/.test(open.replace(/\s+/g, ' ')),
  );
  for (const k of KEYS) {
    add(`"${k}" is not pre-opened`, !new RegExp(`['"]${k}['"]`).test(open));
  }
  add('no seed array literal left in the factory', !/new Set<string>\(\s*\[/.test(open));

  // The quadrants must still be collapsible both ways.
  add('body render is gated on isSwotOpen', /@if \(isSwotOpen\(q\.key\)\)/.test(grid));
  add('title button toggles the quadrant', /\(click\)="toggleSwot\(q\.key\)"/.test(grid));
  add('aria-expanded reflects the open state', /\[attr\.aria-expanded\]="isSwotOpen\(q\.key\)"/.test(grid));
  add('chevron reflects the open state', /isSwotOpen\(q\.key\) \? '▾' : '▸'/.test(grid));
  add('toggleSwot adds when closed and deletes when open', /toggleSwot\(key: string\): void \{[\s\S]*?next\.delete\(key\)[\s\S]*?next\.add\(key\)[\s\S]*?openSwotQuadrants\.set\(next\)/.test(impl));
  add('openSwotQuadrants is wired to the factory', /openSwotQuadrants = createOpenSwotQuadrants\(\)/.test(impl));

  return out;
}

const live = loadSources();
let failures = report('SWOT default-collapsed gate — live sources:', runChecks(live));

if (process.argv.includes('--self-test')) {
  failures += selfTest(
    live,
    [
      [
        'all four quadrants re-seeded open',
        (s) => ({
          ...s,
          open: s.open.replace(
            'new Set<string>()',
            "new Set<string>(['strengths', 'weaknesses', 'opportunities', 'threats'])",
          ),
        }),
      ],
      [
        'a single quadrant re-seeded open',
        (s) => ({ ...s, open: s.open.replace('new Set<string>()', "new Set<string>(['strengths'])") }),
      ],
      [
        'collapse/expand toggle removed',
        (s) => ({ ...s, grid: s.grid.replace('(click)="toggleSwot(q.key)"', '') }),
      ],
      [
        'body no longer gated on open state',
        (s) => ({ ...s, grid: s.grid.replace('@if (isSwotOpen(q.key))', '@if (true)') }),
      ],
      [
        'toggleSwot no longer writes the signal',
        (s) => ({ ...s, impl: s.impl.replace('this.openSwotQuadrants.set(next);', '') }),
      ],
    ],
    runChecks,
  );
}

finish(failures, 'SWOT default-collapsed');
