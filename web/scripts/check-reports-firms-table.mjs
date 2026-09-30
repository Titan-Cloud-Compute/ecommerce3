#!/usr/bin/env node
/**
 * Hermetic (no network, no browser, no build) guard for the admin report
 * drill-down firms table.
 *
 * PROPERTY UNDER TEST: the firm list must render one real table row per firm
 * inside a bounded, vertically scrollable viewport with a sticky header.
 *
 * The regression this guards against: the table used to render the whole list
 * as ONE `<tr>` holding one `<td class="rep-col">` per column, each stacking
 * the firms as `<div class="rep-cell">` with a fixed `height: 1.4rem` *plus*
 * `0.6rem` vertical padding. Under the global `box-sizing: border-box` that
 * left a ~0.2rem content box for 1.4rem-tall text, so every firm's text spilled
 * over its neighbours' borders. The wrapper also only set `overflow-x`, so the
 * list grew down the page instead of scrolling inside its own box.
 *
 * Asserted here:
 *   (1) `.rep-tablewrap` scrolls vertically (`overflow: auto`) and is bounded
 *       (`max-height`), and carries data-testid="report-firms-table".
 *   (2) the tbody loops firms OUTSIDE columns — one `<tr
 *       data-testid="report-firm-row">` per firm, one `<td>` per column.
 *   (3) the stacked-cell markup/styles (`.rep-col` / `.rep-cell`) are gone.
 *   (4) `.rep-table th` is `position: sticky; top: 0` so the header survives
 *       scrolling, and no cell re-introduces a fixed `height`.
 *
 * `--self-test` proves the guard is not vacuous: each mutant reintroduces
 * exactly one way the bug could come back, and the guard must reject all of
 * them while accepting the real source.
 *
 * Usage:
 *   node scripts/check-reports-firms-table.mjs
 *   node scripts/check-reports-firms-table.mjs --self-test
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const COMPONENT_PATH = resolve(root, 'src/app/admin/reports/admin-reports.component.ts');

/** Declaration block of the first CSS rule whose selector text matches. */
function ruleBody(src, selector) {
  const idx = src.indexOf(selector + ' {');
  if (idx === -1) return null;
  const open = src.indexOf('{', idx);
  const close = src.indexOf('}', open);
  if (open === -1 || close === -1) return null;
  return src.slice(open + 1, close);
}

/** Parse `prop: value;` pairs out of a declaration block. */
function decls(body) {
  const out = {};
  for (const part of (body ?? '').split(';')) {
    const i = part.indexOf(':');
    if (i === -1) continue;
    const prop = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (prop && !prop.startsWith('/*')) out[prop] = value;
  }
  return out;
}

/** @returns {string[]} failure messages (empty === contract holds) */
export function runChecks(component) {
  const failures = [];
  const check = (name, ok, detail = '') => {
    if (!ok) failures.push(`${name}${detail ? ' — ' + detail : ''}`);
    return ok;
  };

  // --- (1) bounded, vertically scrollable viewport -------------------------
  check(
    'the firms table wrapper carries data-testid="report-firms-table"',
    /class="rep-tablewrap"\s+data-testid="report-firms-table"/.test(component),
  );
  const wrap = decls(ruleBody(component, '.rep-tablewrap'));
  check('.rep-tablewrap rule exists', Object.keys(wrap).length > 0);
  check(
    '.rep-tablewrap scrolls vertically (overflow: auto|scroll)',
    /^(auto|scroll)$/.test(wrap['overflow'] ?? '') ||
      /^(auto|scroll)$/.test(wrap['overflow-y'] ?? ''),
    `overflow=${wrap['overflow'] ?? '(unset)'} overflow-y=${wrap['overflow-y'] ?? '(unset)'}`,
  );
  const maxH = wrap['max-height'] ?? '';
  check(
    '.rep-tablewrap is bounded by a positive max-height',
    /^\d*\.?\d+(px|rem|em|vh|%)$/.test(maxH) && parseFloat(maxH) > 0,
    `got ${maxH || '(unset)'}`,
  );

  // --- (2) one row per firm, one cell per column ---------------------------
  const tbodyStart = component.indexOf('<tbody>');
  const tbodyEnd = component.indexOf('</tbody>');
  check('the template still has a <tbody>', tbodyStart !== -1 && tbodyEnd > tbodyStart);
  const tbody = tbodyStart === -1 ? '' : component.slice(tbodyStart, tbodyEnd);

  const firmLoop = tbody.search(/@for\s*\(\s*f of pagedFirms\(\)/);
  const colLoop = tbody.search(/@for\s*\(\s*c of activeMetric\(\)!\.columns/);
  const rowTag = tbody.search(/<tr[^>]*data-testid="report-firm-row"/);
  check('tbody loops the paged firms', firmLoop !== -1);
  check('tbody loops the metric columns', colLoop !== -1);
  check(
    'each firm gets its own <tr data-testid="report-firm-row">',
    rowTag !== -1,
  );
  check(
    'the firm loop is OUTSIDE the column loop (row per firm, not column per row)',
    firmLoop !== -1 && colLoop !== -1 && firmLoop < colLoop,
    `firm@${firmLoop} col@${colLoop}`,
  );
  check(
    'the firm <tr> sits inside the firm loop and wraps the column loop',
    firmLoop !== -1 && rowTag > firmLoop && colLoop > rowTag,
  );
  check(
    'the column loop emits a plain <td> cell',
    /@for\s*\(\s*c of activeMetric\(\)!\.columns[^]*?<td[\s>]/.test(tbody),
  );

  // --- (3) the stacked-cell markup is gone ---------------------------------
  check('no .rep-cell stacked-div markup or style remains', !/rep-cell/.test(component));
  check('no .rep-col stacked-column markup or style remains', !/rep-col\b/.test(component));

  // --- (4) sticky header + no fixed cell height ----------------------------
  const th = decls(ruleBody(component, '.rep-table th'));
  check('.rep-table th rule exists', Object.keys(th).length > 0);
  check(
    'the column header is sticky',
    th['position'] === 'sticky',
    `got ${th['position'] ?? '(unset)'}`,
  );
  check(
    'the sticky header is pinned to the top of the scroll box',
    /^0(px|rem)?$/.test(th['top'] ?? ''),
    `got ${th['top'] ?? '(unset)'}`,
  );
  check(
    'the sticky header is opaque so rows do not show through',
    !!th['background'] || !!th['background-color'],
  );

  const cells = decls(ruleBody(component, '.rep-table th, .rep-table td'));
  check('.rep-table th/td rule exists', Object.keys(cells).length > 0);
  check(
    'firm cells have no fixed height that could clip their text',
    cells['height'] === undefined,
    `got height: ${cells['height']}`,
  );

  return failures;
}

const component = readFileSync(COMPONENT_PATH, 'utf8');

function report(label, failures) {
  for (const f of failures) console.error(`FAIL  ${f}`);
  if (failures.length === 0) console.log(`  ok  ${label}`);
  return failures.length === 0;
}

if (process.argv.includes('--self-test')) {
  const mutants = [
    {
      name: 'wrapper loses its max-height (list grows down the page)',
      input: component.replace(' max-height: 60vh;', ''),
    },
    {
      name: 'wrapper goes back to overflow-x only (no vertical scroll)',
      input: component.replace(
        /\.rep-tablewrap \{[^}]*\}/,
        '.rep-tablewrap { overflow-x: auto; }',
      ),
    },
    {
      name: 'header stops being sticky',
      input: component.replace('th { position: sticky; top: 0;', 'th { '),
    },
    {
      name: 'per-firm row loses its data-testid hook',
      input: component.replace('<tr data-testid="report-firm-row">', '<tr>'),
    },
    {
      name: 'old stacked column/cell markup comes back',
      input: component.replace(
        /<tbody>[^]*<\/tbody>/,
        `<tbody>
              <tr>
                @for (c of activeMetric()!.columns; track c) {
                  <td class="rep-col">
                    @for (f of pagedFirms(); track f.firmId) {
                      <div class="rep-cell">{{ cellValue(f, c) }}</div>
                    }
                  </td>
                }
              </tr>
            </tbody>`,
      ),
    },
    {
      name: 'a fixed cell height is reintroduced (text clips)',
      input: component.replace(
        '.rep-table th, .rep-table td { text-align: left;',
        '.rep-table th, .rep-table td { height: 1.4rem; text-align: left;',
      ),
    },
  ];

  let bad = 0;
  for (const m of mutants) {
    if (m.input === component) {
      bad++;
      console.error(`FAIL  self-test: mutant is a no-op — ${m.name}`);
      continue;
    }
    const survived = runChecks(m.input).length === 0;
    if (survived) {
      bad++;
      console.error(`FAIL  self-test: mutant survived — ${m.name}`);
    } else {
      console.log(`  ok  self-test: mutant killed — ${m.name}`);
    }
  }
  if (runChecks(component).length !== 0) {
    bad++;
    console.error('FAIL  self-test: the real source does not satisfy the guard');
    report('real source', runChecks(component));
  }
  process.exit(bad > 0 ? 1 : 0);
}

process.exit(report('admin report firms table: one scrollable row per firm', runChecks(component)) ? 0 : 1);
