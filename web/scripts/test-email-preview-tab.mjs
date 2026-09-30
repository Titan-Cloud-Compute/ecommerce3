#!/usr/bin/env node
/**
 * Structural oracle for the Email console's top-level Preview tab: the tab
 * strip offers a fifth "Preview" tab, the console can hold that state, and the
 * panel it opens renders the draft through the SERVER preview endpoint in a
 * sandboxed iframe (the same path the inline "Preview email" button uses).
 *
 * Run: cd frontend && node scripts/test-email-preview-tab.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // frontend/
const read = (p) => readFileSync(path.join(root, 'src/app/admin/email', p), 'utf8');

const tabs = read('admin-email-tabs.template.ts');
// The console class was extracted into `admin-email.component.impl.ts` for
// file size; `admin-email.component.ts` is now a re-export stub. Read whichever
// file actually holds the class so this check follows the code.
const readIfAny = (...names) => {
  for (const n of names) {
    try { return read(n); } catch { /* try the next layout */ }
  }
  return '';
};
const stub = readIfAny('admin-email.component.ts');
const component = stub.includes('activeTab')
  ? stub
  : readIfAny('admin-email.component.impl.ts') || stub;
const panelTemplate = read('admin-email-preview.template.ts');
const panel = read('email-preview-tab.component.ts');
const mapper = read('email-preview-source.ts');

let failures = 0;
const check = (name, cond, actual) => {
  if (cond) console.log(`PASS  ${name}`);
  else { failures++; console.error(`FAIL  ${name}${actual === undefined ? '' : ` — got ${JSON.stringify(String(actual).slice(0, 200))}`}`); }
};

// ---- the tab strip ----
const tabButtons = [...tabs.matchAll(/<button role="tab"[\s\S]*?<\/button>/g)].map((m) => m[0]);
check('the tab strip still has all four original tabs plus Preview', tabButtons.length === 5, tabButtons.length);
const previewBtn = tabButtons.find((b) => /data-testid="tab-preview"/.test(b)) ?? '';
check('there is a Preview tab button', !!previewBtn);
check('the Preview button is a real tab in the tablist', /role="tab"/.test(previewBtn) && /role="tablist"/.test(tabs));
check('the Preview button is labelled "Preview"', />\s*Preview\s*</.test(previewBtn), previewBtn);
check('clicking it switches the console tab', /\(click\)="setTab\('preview'\)"/.test(previewBtn), previewBtn);
check('it reflects selection to assistive tech', /\[attr\.aria-selected\]="activeTab === 'preview'"/.test(previewBtn), previewBtn);
for (const other of ['tab-reminders', 'tab-history']) {
  check(`the existing ${other} button survives`, tabButtons.some((b) => b.includes(other)));
}

// ---- console state ----
check("the activeTab union admits 'preview'",
  /activeTab: '[^']*'(?: \| '[^']*')* \| 'preview' = 'reminders';/.test(component)
  || /activeTab:[^=]*'preview'[^=]*=/.test(component));
check("setTab() accepts 'preview'", /setTab\(tab: [^)]*'preview'[^)]*\): void/.test(component));
check('opening the tab seeds the preview from the live draft', /if \(tab === 'preview'\) this\.seedEmailPreview\(\);/.test(component));
check('the seed uses the pure mapper', /pickEmailPreviewSource\(\{[\s\S]*?oneOff: this\.oneOff/.test(component));
check('the seeded value is a signal, not a per-render object',
  /readonly emailPreviewSource = signal<EmailPreviewSource>/.test(component));
check('the preview panel partial is interpolated into the console template',
  /\$\{ADMIN_EMAIL_PREVIEW_TAB_TEMPLATE\}/.test(component));
check('the panel component is declared in the console imports',
  /imports: \[[^\]]*EmailPreviewTabComponent[^\]]*\]/.test(component));

// ---- the panel ----
check("the panel renders only on the preview tab", /@if \(activeTab === 'preview'\)/.test(panelTemplate));
check('the panel sits inside the email-grid as a card', /<section class="card full"/.test(panelTemplate));
check('the panel hosts the preview component', /<app-email-preview-tab \[source\]="emailPreviewSource\(\)"/.test(panelTemplate));

check('the panel renders through the SERVER preview endpoint', /adminApi\.emailPreview\(/.test(panel));
check('the rendered mail is shown in a sandboxed iframe', /<iframe[^>]*sandbox[^>]*\[srcdoc\]="previewHtml\(\)"/.test(panel));
check('the previewed subject is shown', /data-testid="email-preview-subject"/.test(panel));
check('an empty draft gets an explanation instead of a blank frame', /data-testid="email-preview-empty"/.test(panel));
check('render failures are surfaced', /data-testid="email-preview-error"/.test(panel));
check('the panel can be re-rendered on demand', /data-testid="email-preview-refresh"/.test(panel));
check('the panel re-renders when handed a different draft', /ngOnChanges\(/.test(panel) && /void this\.reload\(\)/.test(panel));

// ---- the inline compose preview is untouched ----
const tools = read('email-compose-tools.component.ts');
check('the inline "Preview email" button still exists', /Preview email/.test(tools) && /preview-open/.test(tools));

// ---- the mapper is pure ----
check('the mapper has no Angular import', !/@angular/.test(mapper));
check('the mapper exports pickEmailPreviewSource', /export function pickEmailPreviewSource\(/.test(mapper));

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
