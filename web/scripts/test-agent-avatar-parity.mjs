#!/usr/bin/env node
/**
 * Source gate for agent-avatar parity.
 *
 * BUG: the chat header rendered the robot glyph as a head path PLUS two eye
 * circles, while the in-line assistant message avatars (and the streaming
 * typing avatar) inlined only the head path. The same agent therefore showed
 * two different images — the in-line one read as an eyeless blob.
 *
 * FIX: one canonical `<app-agent-icon>` component owns the glyph and both the
 * header and the message list render it, so they cannot drift again.
 *
 * This gate proves:
 *   1. `agent-icon.component.ts` exists, is standalone, and its svg carries the
 *      head path plus exactly the two eye circles (cx=8/cx=16, cy=14, r=1.5).
 *   2. The header (`chat.component.impl.ts`) renders `<app-agent-icon>` inside
 *      `.agent-avatar` and no longer inlines its own robot `<svg>`.
 *   3. Both assistant avatars in `message-list.component.html` (the per-message
 *      one and the typing one) render `<app-agent-icon>` and no longer inline a
 *      robot `<svg>`; the user avatar keeps its person icon (`circle r="4"`).
 *   4. Both consumers import the component into their `imports:` array, so the
 *      template actually resolves at build time.
 *
 * `--self-test` mutates the sources in memory (re-inlining the eyeless svg,
 * dropping the eye circles, dropping the import) and asserts the gate FAILS on
 * each — proving it discriminates rather than passing vacuously.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');

const DIR = 'src/app/chat';
const PATHS = {
  icon: `${DIR}/agent-icon.component.ts`,
  iconBarrelFree: `${DIR}/agent-icon.component.ts`,
  header: `${DIR}/chat.component.impl.ts`,
  headerTs: `${DIR}/chat.component.impl.ts`,
  list: `${DIR}/message-list.component.html`,
  listTs: `${DIR}/message-list.component.ts`,
};

const HEAD_PATH_FRAGMENT = 'M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 0 1 7 7h1';

const loadSources = () => ({
  icon: read(PATHS.icon),
  header: read(PATHS.header),
  list: read(PATHS.list),
  listTs: read(PATHS.listTs),
});

const stripHtmlComments = (s) => s.replace(/<!--[\s\S]*?-->/g, '');
const stripLineComments = (s) =>
  s
    .split('\n')
    .filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*'))
    .join('\n');

/** Every `<svg ...>...</svg>` block in a source string. */
const svgBlocks = (s) => [...s.matchAll(/<svg[\s\S]*?<\/svg>/g)].map((m) => m[0]);

/** svg blocks that draw the robot head path. */
const robotSvgs = (s) => svgBlocks(s).filter((b) => b.includes(HEAD_PATH_FRAGMENT));

const countMatches = (s, re) => (s.match(re) ?? []).length;

function check(sources) {
  const failures = [];
  const icon = stripLineComments(sources.icon);
  const header = stripHtmlComments(stripLineComments(sources.header));
  const list = stripHtmlComments(sources.list);
  const listTs = stripLineComments(sources.listTs);

  // 1. The canonical icon component.
  if (!/selector:\s*'app-agent-icon'/.test(icon)) {
    failures.push('agent-icon.component.ts does not declare selector app-agent-icon');
  }
  if (!/standalone:\s*true/.test(icon)) {
    failures.push('agent-icon.component.ts is not a standalone component');
  }
  const iconSvgs = robotSvgs(icon);
  if (iconSvgs.length !== 1) {
    failures.push(`agent-icon.component.ts must render exactly 1 robot svg, found ${iconSvgs.length}`);
  } else {
    const svg = iconSvgs[0];
    if (!/viewBox="0 0 24 24"/.test(svg)) {
      failures.push('canonical agent icon lost viewBox="0 0 24 24" (eye coordinates would not line up)');
    }
    const circles = [...svg.matchAll(/<circle[^>]*>/g)].map((m) => m[0]);
    if (circles.length !== 2) {
      failures.push(`canonical agent icon must have exactly 2 eye circles, found ${circles.length}`);
    }
    for (const eye of ['cx="8"', 'cx="16"']) {
      if (!circles.some((c) => c.includes(eye) && c.includes('cy="14"') && c.includes('r="1.5"'))) {
        failures.push(`canonical agent icon missing eye circle ${eye} cy="14" r="1.5"`);
      }
    }
  }

  // 2. Header renders the shared icon and inlines no robot svg of its own.
  if (!/<div class="agent-avatar">[\s\S]{0,200}?<app-agent-icon/.test(header)) {
    failures.push('chat header .agent-avatar does not render <app-agent-icon>');
  }
  if (robotSvgs(header).length !== 0) {
    failures.push('chat header still inlines its own robot <svg> instead of the shared icon');
  }
  if (!/imports:\s*\[[^\]]*AgentIconComponent/.test(header)) {
    failures.push('chat.component.impl.ts does not import AgentIconComponent into its imports array');
  }

  // 3. Message list: both assistant avatars use the shared icon, user keeps person icon.
  const listIconUses = countMatches(list, /<app-agent-icon/g);
  if (listIconUses < 2) {
    failures.push(
      `message-list.component.html must render <app-agent-icon> for both the per-message and typing avatars, found ${listIconUses}`,
    );
  }
  if (robotSvgs(list).length !== 0) {
    failures.push('message-list.component.html still inlines an eyeless robot <svg>');
  }
  if (!/<circle cx="12" cy="7" r="4"\/>/.test(list)) {
    failures.push('message-list.component.html lost the user person icon (circle cx=12 cy=7 r=4)');
  }
  if (!/imports:\s*\[[^\]]*AgentIconComponent/.test(listTs)) {
    failures.push('message-list.component.ts does not import AgentIconComponent into its imports array');
  }

  return failures;
}

const selfTest = process.argv.includes('--self-test');
const base = loadSources();

if (selfTest) {
  const EYELESS_SVG = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="${HEAD_PATH_FRAGMENT}a1 1 0 0 1 1 1z"/>
        </svg>`;
  const mutants = [
    ['in-line avatar regressed to an inlined eyeless svg', () => ({
      ...base,
      list: base.list.replace('<app-agent-icon [size]="20" />', EYELESS_SVG),
    })],
    ['canonical icon lost its eye circles', () => ({
      ...base,
      icon: base.icon.replace(/<circle[^>]*>\s*/g, ''),
    })],
    ['header re-inlined its own robot svg', () => ({
      ...base,
      header: base.header.replace('<app-agent-icon [size]="24" />', EYELESS_SVG),
    })],
    ['message-list dropped the AgentIconComponent import', () => ({
      ...base,
      listTs: base.listTs.replace(/imports:\s*\[[^\]]*\]/, 'imports: [CommonModule]'),
    })],
  ];
  let ok = true;
  for (const [name, mutate] of mutants) {
    const failures = check(mutate());
    if (failures.length === 0) {
      ok = false;
      console.error(`SELF-TEST FAIL — gate passed the mutant "${name}"`);
    } else {
      console.log(`SELF-TEST ok — mutant "${name}" rejected (${failures[0]})`);
    }
  }
  if (!ok) process.exit(1);
}

const failures = check(base);
if (failures.length > 0) {
  for (const f of failures) console.error(`  - ${f}`);
  console.error(`RESULT: FAIL — ${failures.length} agent-avatar parity violation(s)`);
  process.exit(1);
}
console.log('RESULT: PASS — one canonical agent glyph (head + 2 eyes) renders in both the chat header and the message list');
