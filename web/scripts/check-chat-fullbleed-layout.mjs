#!/usr/bin/env node
/**
 * Hermetic (no network, no browser, no build) pre-merge guard for the
 * collapsed-chat-history layout contract.
 *
 * PROPERTY UNDER TEST: when the chat history sidebar is collapsed, the root
 * `.chat-layout` container must go full-bleed — no `max-width` cap, no
 * centering margin, no inter-column gap — so the conversation fills the whole
 * content area (left nav tabs -> right page border). While the history is
 * docked the 1200px reading width is still allowed.
 *
 * It asserts on two things, which together are the whole mechanism:
 *   (1) chat.component.ts binds `[class.sidebar-collapsed]="!sidebarOpen()"`
 *       on the `.chat-layout` element (otherwise the rule never applies), and
 *   (2) chat-layout.styles.ts declares a `.chat-layout.sidebar-collapsed`
 *       rule that neutralises the cap (`max-width: none`), the centering
 *       (`margin: 0`) and the column gap (`gap: 0`).
 *
 * `--self-test` proves the guard is not vacuous: each mutant below reintroduces
 * exactly one way the bug could come back, and the guard must reject all of
 * them while accepting the real sources.
 *
 * Usage:
 *   node scripts/check-chat-fullbleed-layout.mjs
 *   node scripts/check-chat-fullbleed-layout.mjs --self-test
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

const STYLES_PATH = resolve(root, 'src/app/chat/chat-layout.styles.ts');
const COMPONENT_PATH = resolve(root, 'src/app/chat/chat.component.ts');

/** Extract the declaration block of the first rule whose selector list matches. */
function ruleBody(css, selector) {
  const idx = css.indexOf(selector);
  if (idx === -1) return null;
  const open = css.indexOf('{', idx);
  const close = css.indexOf('}', open);
  if (open === -1 || close === -1) return null;
  return css.slice(open + 1, close);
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

/**
 * @returns {string[]} list of failure messages (empty === contract holds)
 */
export function runChecks({ styles, component }) {
  const failures = [];
  const check = (name, ok, detail = '') => {
    if (!ok) failures.push(`${name}${detail ? ' — ' + detail : ''}`);
    return ok;
  };

  // --- (1) the collapsed state reaches the DOM -----------------------------
  const layoutTag = component.match(/<div\s+class="chat-layout"[^>]*>/);
  check('chat.component.ts renders the root <div class="chat-layout">', !!layoutTag);
  const tag = layoutTag ? layoutTag[0] : '';
  check(
    '.chat-layout binds [class.sidebar-collapsed]="!sidebarOpen()"',
    /\[class\.sidebar-collapsed\]="!sidebarOpen\(\)"/.test(tag),
    tag.slice(0, 120),
  );
  check(
    'the component still declares a sidebarOpen signal to drive it',
    /sidebarOpen\s*=\s*signal\(/.test(component),
  );
  // The history must remain collapsible and re-expandable (round-trip).
  check(
    'the "Chat history" toggle still flips sidebarOpen',
    /sidebarOpen\.set\(!sidebarOpen\(\)\)/.test(component),
  );

  // --- (2) the collapsed rule actually goes full-bleed ---------------------
  const collapsed = decls(ruleBody(styles, '.chat-layout.sidebar-collapsed'));
  check(
    'chat-layout.styles.ts declares .chat-layout.sidebar-collapsed',
    Object.keys(collapsed).length > 0,
  );
  check(
    'collapsed layout drops the width cap (max-width: none)',
    collapsed['max-width'] === 'none',
    `got ${collapsed['max-width'] ?? '(unset)'}`,
  );
  check(
    'collapsed layout drops the centering margin (margin: 0)',
    /^0(px)?$/.test(collapsed['margin'] ?? ''),
    `got ${collapsed['margin'] ?? '(unset)'}`,
  );
  check(
    'collapsed layout fills its container (width: 100%)',
    collapsed['width'] === '100%',
    `got ${collapsed['width'] ?? '(unset)'}`,
  );
  check(
    'collapsed layout leaves no left gutter from the column gap (gap: 0)',
    /^0(px|rem)?$/.test(collapsed['gap'] ?? ''),
    `got ${collapsed['gap'] ?? '(unset)'}`,
  );

  // The base rule may keep its reading width, but the collapsed rule must be
  // declared AFTER it so it wins at equal-or-higher specificity.
  const baseIdx = styles.indexOf('.chat-layout {');
  const collapsedIdx = styles.indexOf('.chat-layout.sidebar-collapsed');
  check(
    'the collapsed rule is declared after the base .chat-layout rule',
    baseIdx !== -1 && collapsedIdx > baseIdx,
  );

  return failures;
}

function report(label, failures) {
  for (const f of failures) console.error(`FAIL  ${f}`);
  if (failures.length === 0) console.log(`  ok  ${label}`);
  return failures.length === 0;
}

const styles = readFileSync(STYLES_PATH, 'utf8');
const component = readFileSync(COMPONENT_PATH, 'utf8');

if (process.argv.includes('--self-test')) {
  // Each mutant reintroduces one concrete regression; the guard must reject it.
  const mutants = [
    {
      name: 'binding removed from .chat-layout',
      input: {
        styles,
        component: component.replace(' [class.sidebar-collapsed]="!sidebarOpen()"', ''),
      },
    },
    {
      name: 'collapsed rule deleted entirely',
      input: {
        styles: styles.replace('.chat-layout.sidebar-collapsed', '.chat-layout.never-matches'),
        component,
      },
    },
    {
      name: 'collapsed rule keeps the 1200px cap',
      input: {
        styles: styles.replace(
          /(\.chat-layout\.sidebar-collapsed\s*\{[^}]*?)max-width:\s*none;/,
          '$1max-width: 1200px;',
        ),
        component,
      },
    },
    {
      name: 'collapsed rule keeps the centering margin',
      input: {
        styles: styles.replace(
          /(\.chat-layout\.sidebar-collapsed\s*\{[^}]*?)margin:\s*0;/,
          '$1margin: 0 auto;',
        ),
        component,
      },
    },
    {
      name: 'collapsed rule keeps the 1rem left gutter',
      input: {
        styles: styles.replace(
          /(\.chat-layout\.sidebar-collapsed\s*\{[^}]*?)gap:\s*0;/,
          '$1gap: 1rem;',
        ),
        component,
      },
    },
  ];

  let bad = 0;
  for (const m of mutants) {
    const survived = runChecks(m.input).length === 0;
    if (survived) {
      bad++;
      console.error(`FAIL  self-test: mutant survived — ${m.name}`);
    } else {
      console.log(`  ok  self-test: mutant killed — ${m.name}`);
    }
  }
  if (runChecks({ styles, component }).length !== 0) {
    bad++;
    console.error('FAIL  self-test: the real sources do not satisfy the guard');
  }
  if (bad > 0) process.exit(1);
  console.log('RESULT: PASS — chat full-bleed guard is mutation-proven');
  process.exit(0);
}

const ok = report('collapsed chat history yields a full-bleed .chat-layout', runChecks({ styles, component }));
if (!ok) {
  console.error('RESULT: FAIL — collapsed chat layout is not full-bleed');
  process.exit(1);
}
console.log('RESULT: PASS — collapsed chat layout is full-bleed');
