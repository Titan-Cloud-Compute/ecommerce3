#!/usr/bin/env node
/**
 * Guard: the admin Email console's Reminders tab shows ONE reminder at a time.
 *
 * An admin picks the reminder from a single labelled native dropdown
 * (`reminder-select`) and the page renders exactly one editor panel
 * (`reminder-detail`) for the selected reminder — with its name, subject,
 * message and Save control, plus Pause / Send now / Download / Delete. The old
 * stacked list (one `.campaign-row` card per reminder with an inline
 * `campaign-edit-panel`) must be gone: it forced a scroll past every other
 * reminder to reach the one being worked on.
 *
 * Run:
 *   node scripts/test-reminder-dropdown.mjs
 *   node scripts/test-reminder-dropdown.mjs --self-test
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // frontend/
const read = (p) => readFileSync(path.join(root, p), 'utf8');

const TEMPLATE = 'src/app/admin/email/admin-email-reminders.template.ts';

/** @returns {string[]} failure messages (empty === gate passes) */
function gate({ template }) {
  const fail = [];
  const must = (name, cond) => { if (!cond) fail.push(name); };

  // --- the dropdown ---
  const selects = template.match(/<select[^>]*data-testid="reminder-select"[\s\S]*?<\/select>/g) ?? [];
  must('exactly one <select data-testid="reminder-select"> exists', selects.length === 1);
  const sel = selects[0] ?? '';
  must('the dropdown carries an id a <label for> can point at', /id="reminder-select"/.test(sel));
  must('a visible <label for="reminder-select"> names the dropdown',
    /<label for="reminder-select">\s*\S[^<]*<\/label>/.test(template));
  must('the dropdown is bound to the selected reminder',
    /\[ngModel\]="selectedCampaignId\(\)"/.test(sel));
  must('choosing an option switches the editor via selectCampaign($event)',
    /\(ngModelChange\)="selectCampaign\(\$event\)"/.test(sel));
  must('the dropdown lists one option per reminder',
    /@for \(c of visibleCampaigns\(\); track c\.id\)/.test(sel));
  must('each option carries the reminder id as its value', /<option \[ngValue\]="c\.id"/.test(sel));
  must('each option is named after the reminder', /<option[^>]*>\s*\{\{ c\.name \}\}/.test(sel));

  // --- the single editor panel ---
  const details = template.match(/data-testid="reminder-detail"/g) ?? [];
  must('exactly one data-testid="reminder-detail" panel is declared', details.length === 1);
  must('the detail panel renders only for the selected reminder',
    /@if \(selectedCampaign\(\); as c\) \{/.test(template));
  const detail = /data-testid="reminder-detail"[\s\S]*?\n          \}/.exec(template)?.[0] ?? '';
  for (const t of ['campaign-edit-name', 'campaign-edit-subject', 'campaign-edit-body', 'campaign-edit-save']) {
    must(`the editor keeps ${t}`, detail.includes(`data-testid="${t}"`));
  }
  for (const t of ['campaign-toggle-', 'campaign-run-', 'campaign-download-', 'campaign-delete-']) {
    must(`the selected reminder keeps its ${t} action`, detail.includes(`'${t}' + c.id`));
  }

  // --- the stacked list is gone ---
  for (const dead of ['campaign-row', 'campaign-open', 'campaign-list', 'campaign-edit-panel']) {
    must(`no ${dead} markup remains`, !template.includes(dead));
  }
  must('no @for loop stacks every reminder as a card',
    !/@for \(c of visibleCampaigns\(\); track c\.id; let i = \$index\)/.test(template));

  return fail;
}

const sources = { template: read(TEMPLATE) };
const failures = gate(sources);
for (const f of failures) console.log(`FAIL  ${f}`);
if (failures.length === 0) console.log('PASS  one dropdown, one reminder editor, no stacked list');

let selfTestFailed = false;
if (process.argv.includes('--self-test')) {
  console.log('\nself-test: each mutant must be caught by the gate');
  const mutants = [
    { name: 'the dropdown disappears', apply: (s) => ({ template: s.template.replace('data-testid="reminder-select"', '') }) },
    { name: 'the dropdown loses its label', apply: (s) => ({ template: s.template.replace(/<label for="reminder-select">[^<]*<\/label>/, '') }) },
    { name: 'options lose their reminder name', apply: (s) => ({ template: s.template.replace('{{ c.name }} — {{ c.subject }}', 'Reminder') }) },
    { name: 'choosing an option stops switching reminders', apply: (s) => ({ template: s.template.replace('(ngModelChange)="selectCampaign($event)"', '') }) },
    { name: 'the single editor panel disappears', apply: (s) => ({ template: s.template.replace('data-testid="reminder-detail"', '') }) },
    { name: 'the editor loses its Save button', apply: (s) => ({ template: s.template.replace('data-testid="campaign-edit-save"', '') }) },
    { name: 'the editor loses Send now', apply: (s) => ({ template: s.template.replace("'campaign-run-' + c.id", "'run'") }) },
    { name: 'the stacked card list comes back', apply: (s) => ({ template: s.template.replace('<div class="reminder-picker fg">', '<div class="campaign-row">') }) },
  ];
  for (const m of mutants) {
    const caught = gate(m.apply(sources)).length > 0;
    console.log(`  ${caught ? 'ok  ' : 'FAIL'}  mutant ${caught ? 'killed' : 'SURVIVED (blind spot!)'} — ${m.name}`);
    if (!caught) selfTestFailed = true;
  }
}

const bad = failures.length > 0 || selfTestFailed;
console.log(bad ? '\nCHECKS FAILED' : '\nALL CHECKS PASSED');
process.exit(bad ? 1 : 0);
