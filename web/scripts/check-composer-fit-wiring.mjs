#!/usr/bin/env node
/**
 * Wiring gate: the composer must RE-MEASURE itself whenever the text can
 * rewrap, and its CSS must never squeeze the box below the width its prompt
 * needs.
 *
 * A correct height formula is not enough — the pre-fix composer only resized
 * on `input`, so the very first paint (placeholder, nothing typed) and every
 * later width change (sidebar toggle, window resize, buttons wrapping onto a
 * new row) left the box at its stale one-line height and clipped the text.
 *
 * Usage:
 *   node frontend/scripts/check-composer-fit-wiring.mjs            # check the tree
 *   node frontend/scripts/check-composer-fit-wiring.mjs --self-test # + prove the
 *                                                                   # matchers can fail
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

/**
 * The matchers, as data, so --self-test can replay every one of them against a
 * reconstruction of the pre-fix component and assert that it FAILS.
 */
const RULES = [
  {
    name: 're-measures after the view is rendered (first paint, no input yet)',
    test: (s) => /ngAfterViewChecked\s*\(\)/.test(s) && /fitComposer\(\)/.test(s),
  },
  {
    name: 're-measures when the viewport resizes',
    test: (s) => /@HostListener\('window:resize'\)/.test(s),
  },
  {
    name: 're-measures while the user types',
    test: (s) => /\(input\)="autoResize\(\$event\)"/.test(s),
  },
  {
    name: 're-measure is keyed on prompt + text + box width',
    test: (s) => /\$\{this\.placeholder\}\|\$\{this\.inputText\.length\}\|\$\{textarea\.clientWidth\}/.test(s),
  },
  {
    name: 'measures the real element, not just the event target',
    test: (s) => /@ViewChild\('composerTextarea'\)/.test(s) && /#composerTextarea/.test(s),
  },
  {
    name: 'height comes from the shared policy, not an inline formula',
    test: (s) => /composerHeightPx\(/.test(s) && !/Math\.min\([^)]*scrollHeight/.test(s),
  },
  {
    name: 'prompt text is run through the shared fit policy',
    test: (s) => /\[placeholder\]="fittedPlaceholder"/.test(s) && /fitPlaceholder\(/.test(s),
  },
  {
    name: 'textarea has a floor width so the prompt cannot be squeezed',
    test: (s) => /min-width:\s*2[2-9]\dpx/.test(s) && !/min-width:\s*0\s*;/.test(s),
  },
  {
    name: 'textarea has a floor height so the first line is never clipped',
    test: (s) => /min-height:\s*5[2-9]px/.test(s),
  },
  {
    name: 'controls wrap to their own row instead of crushing the textarea',
    test: (s) => /\.input-wrapper\s*\{[^}]*flex-wrap:\s*wrap/.test(s),
  },
  {
    name: 'overflowing text scrolls rather than being cut off',
    test: (s) => /overflow-y:\s*auto/.test(s),
  },
];

// --------------------------------------------------------------- self-test
if (process.argv.includes('--self-test')) {
  // Reconstruction of the pre-fix composer: one-line box, raw placeholder,
  // resize only on input, min-width:0, inline Math.min height formula.
  const BROKEN = `
    <div class="input-wrapper">
      <textarea
        [(ngModel)]="inputText"
        name="message"
        [placeholder]="placeholder"
        rows="1"
        (keydown)="onKeyDown($event)"
        (input)="autoResize($event)"
      ></textarea>
    </div>
    .input-wrapper { display: flex; gap: 0.75rem; align-items: flex-end; }
    textarea { flex: 1; min-width: 0; max-height: 120px; }
    autoResize(event: Event) {
      const textarea = event.target as HTMLTextAreaElement;
      textarea.style.height = 'auto';
      textarea.style.height = Math.min(textarea.scrollHeight, 120) + 'px';
    }
  `;
  let selfFailures = 0;
  for (const rule of RULES) {
    // Every rule except the "while the user types" one must reject the broken
    // source; that one legitimately passed before the fix too.
    const expectFail = rule.name !== 're-measures while the user types';
    const got = rule.test(BROKEN);
    if (expectFail === (got === false)) {
      console.log(`  ok  self-test: "${rule.name}" behaves correctly on the pre-fix source`);
    } else {
      selfFailures++;
      console.error(`FAIL  self-test: "${rule.name}" returned ${got} on the pre-fix source`);
    }
  }
  if (selfFailures > 0) {
    console.error(`\nself-test: ${selfFailures} matcher(s) cannot detect the original bug`);
    process.exit(1);
  }
  console.log('  --- self-test passed; running the real checks ---');
}

// ------------------------------------------------------------ real checks
const component = read('src/app/chat/chat-input.component.impl.ts');
for (const rule of RULES) check(rule.name, rule.test(component));

const policy = read('src/app/chat/composer-fit.ts');
check('the sizing policy module is pure (no Angular, no DOM)',
  !/@angular|document\.|window\./.test(policy));
check('the component imports the policy from one module',
  /from '\.\/composer-fit'/.test(component));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\ncomposer-fit-wiring: all checks passed');
