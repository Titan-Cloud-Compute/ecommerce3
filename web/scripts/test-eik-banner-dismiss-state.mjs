#!/usr/bin/env node
/**
 * Behavioural gate for dismissing the green "registration confirmed" banner.
 *
 * The banner used to be a dead-end: `confirmed` was set to true in `confirm()`
 * and never reset, so the owner had no way to clear the notice. This oracle
 * executes the component's own state methods (extracted from the source and
 * run against signal / sessionStorage stubs — no Angular bootstrap needed) and
 * proves:
 *
 *   1. `dismissConfirmed()` hides the banner (confirmed -> false).
 *   2. The dismissal is remembered, so a re-mount (`ngOnInit`) on the next
 *      visit to intake chat does NOT bring the banner back.
 *   3. A confirmation that has NOT been dismissed survives a re-mount, so the
 *      "stays gone" guarantee comes from the dismissal and not from the state
 *      being lost on navigation.
 *   4. Storage failures (private mode) never throw out of the component.
 *
 * `--self-test` re-breaks each behaviour in memory and asserts the gate FAILS,
 * proving it discriminates rather than passing vacuously.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const SRC = 'src/app/dashboard/reg-candidate-banner.component.ts';
const source = readFileSync(resolve(root, SRC), 'utf8');

/** Extract a method body by name using brace matching. */
function methodBody(src, name) {
  const re = new RegExp(`\\n\\s*(?:private\\s+)?${name}\\s*\\(([^)]*)\\)\\s*(?::[^{]+)?\\{`);
  const m = re.exec(src);
  if (!m) return null;
  let i = m.index + m[0].length;
  let depth = 1;
  const start = i;
  while (i < src.length && depth > 0) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    i++;
  }
  // Parameter names only — TypeScript annotations and defaults are dropped.
  const params = m[1]
    .split(',')
    .map((p) => p.split(':')[0].split('=')[0].trim())
    .filter(Boolean);
  return { params, body: src.slice(start, i - 1) };
}

/** Build a runnable component stand-in from the source under test. */
function makeComponent(src) {
  const keyMatch = /CONFIRMED_KEY\s*=\s*'([^']+)'/.exec(src);
  const storageKey = keyMatch ? keyMatch[1] : null;
  const bodies = {};
  for (const name of ['ngOnInit', 'dismissConfirmed', 'readFlag', 'writeFlag', 'confirm']) {
    bodies[name] = methodBody(src, name) ?? { params: [], body: '' };
  }
  const store = new Map();
  const sessionStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const signal = (initial) => {
    let v = initial;
    const s = () => v;
    s.set = (n) => {
      v = n;
    };
    return s;
  };

  const strip = (body) =>
    (body ?? '')
      .replace(/EikCandidateBannerComponent\.CONFIRMED_KEY/g, JSON.stringify(storageKey))
      .replace(/\bas\s+[A-Za-z<>[\]|]+/g, '');

  const mount = () => {
    const self = {
      candidate: signal(null),
      confirmed: signal(false),
      busy: signal(false),
      firmApi: {
        setEik: () => Promise.resolve({}),
        getMyFirm: () => Promise.resolve(null),
        declineEikCandidate: () => Promise.resolve({}),
      },
      reload() {},
    };
    const bind = (name) =>
      new Function(
        'sessionStorage',
        `return function ${name}(${bodies[name].params.join(', ')}) {${strip(bodies[name].body)}};`,
      )(sessionStorage);
    for (const name of Object.keys(bodies)) self[name] = bind(name).bind(self);
    return self;
  };

  return { mount, store, storageKey, bodies };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

async function run(src) {
  const problems = [];
  const { mount, storageKey, bodies } = makeComponent(src);

  if (!storageKey) problems.push('no persisted session key for the confirmed banner');
  if (!bodies.dismissConfirmed || !bodies.dismissConfirmed.body.trim()) {
    problems.push('component has no dismissConfirmed() method');
  }

  try {
    // --- 1. confirm() shows the banner, dismissConfirmed() clears it.
    const a = mount();
    a.candidate.set({ regNumber: '123456789', name: 'Acme OOD' });
    a.confirm();
    await flush();
    if (a.confirmed() !== true) problems.push('confirm() does not show the confirmation banner');
    a.dismissConfirmed();
    if (a.confirmed() !== false) problems.push('dismissConfirmed() does not hide the confirmation banner');

    // --- 2. the dismissal survives a re-mount (returning to intake chat).
    const b = mount();
    b.ngOnInit();
    if (b.confirmed() === true) problems.push('dismissed banner comes back on re-mount');

    // --- 3. an undismissed confirmation survives a re-mount.
    const { mount: mount2 } = makeComponent(src);
    const c = mount2();
    c.candidate.set({ regNumber: '123456789', name: 'Acme OOD' });
    c.confirm();
    await flush();
    const d = mount2();
    d.ngOnInit();
    if (d.confirmed() !== true) problems.push('confirmation state is not persisted across a re-mount');
  } catch (err) {
    problems.push(`component state methods threw: ${err && err.message}`);
  }

  // --- 4. storage failures are swallowed.
  try {
    const hostile = makeComponent(src);
    const e = hostile.mount();
    const boom = () => {
      throw new Error('storage disabled');
    };
    const bind = (name) =>
      new Function(
        'sessionStorage',
        `return function ${name}(${hostile.bodies[name].params.join(', ')}) {${hostile.bodies[name].body.replace(
          /EikCandidateBannerComponent\.CONFIRMED_KEY/g,
          '"k"',
        )}};`,
      )({ getItem: boom, setItem: boom, removeItem: boom });
    for (const name of Object.keys(hostile.bodies)) e[name] = bind(name).bind(e);
    e.ngOnInit();
    e.dismissConfirmed();
  } catch (err) {
    problems.push(`component throws when sessionStorage is unavailable: ${err && err.message}`);
  }

  return problems;
}

const problems = await run(source);
for (const p of problems) console.log(`✗ FAIL  ${p}`);

if (process.argv.includes('--self-test')) {
  const mutations = [
    ['dismissConfirmed() no longer hides the banner', source.replace('this.confirmed.set(false);\n    this.writeFlag', '// removed\n    this.writeFlag')],
    ['dismissal is not remembered', source.replace("this.writeFlag('dismissed');", '// not persisted')],
    ['confirmation not restored on re-mount', source.replace("if (this.readFlag() === 'shown') this.confirmed.set(true);", '// not restored')],
  ];
  let blind = 0;
  for (const [label, mutated] of mutations) {
    if (mutated === source) {
      console.log(`✗ self-test  ${label} → mutation did not apply (gate cannot be trusted)`);
      blind++;
      continue;
    }
    const caught = (await run(mutated)).length > 0;
    console.log(`${caught ? '✓' : '✗'} self-test  ${label} → gate ${caught ? 'fails' : 'PASSES (blind spot!)'}`);
    if (!caught) blind++;
  }
  if (blind) process.exit(1);
}

if (problems.length) {
  console.log(`\nRESULT: FAIL — ${problems.length} problem(s)`);
  process.exit(1);
}
console.log('✓ PASS  confirmed registration banner can be dismissed and stays dismissed for the session');
