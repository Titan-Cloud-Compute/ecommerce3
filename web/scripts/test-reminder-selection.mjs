#!/usr/bin/env node
/**
 * Behavioural guard: exactly one reminder is always "the chosen one".
 *
 * The Reminders tab now shows a single reminder at a time, so the selection
 * state has to hold up on its own: while any reminder is visible the editor
 * must have one selected (falling back to the first visible reminder when the
 * remembered id is missing or filtered away), switching reminders must reload
 * the editor fields, and a refresh after Pause / Send now must NOT wipe
 * unsaved edits.
 *
 * Rather than regex the source, this extracts the real bodies of
 * `selectedCampaign` and `syncSelection` out of the component and runs them
 * against a signal stub — so the assertions exercise the shipped logic.
 *
 * Run:
 *   node scripts/test-reminder-selection.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // frontend/
const impl = readFileSync(
  path.join(root, 'src/app/admin/email/admin-email.component.impl.ts'),
  'utf8',
);

const failures = [];
const must = (name, cond) => { if (!cond) failures.push(name); else console.log(`ok    ${name}`); };

/** Pull a balanced `{ ... }` body starting at the first brace after `from`. */
function bodyAfter(source, marker) {
  const start = source.indexOf(marker);
  if (start < 0) return null;
  const open = source.indexOf('{', start);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') { depth--; if (depth === 0) return source.slice(open + 1, i); }
  }
  return null;
}

const selectedBody = bodyAfter(impl, 'readonly selectedCampaign = computed');
const syncBody = bodyAfter(impl, 'private syncSelection(): void');
const selectBody = bodyAfter(impl, 'selectCampaign(id: string): void');

must('the component declares a selectedCampaign computed', !!selectedBody);
must('the component declares syncSelection()', !!syncBody);
must('the component declares selectCampaign(id)', !!selectBody);
must('loadCampaigns() re-syncs the selection after every load',
  /loadCampaigns\(\)[\s\S]*?this\.syncSelection\(\);/.test(impl));
must('the dropdown state is a signal on the component',
  /readonly selectedCampaignId = signal<string \| null>\(null\)/.test(impl));

if (failures.length === 0) {
  const selected = new Function(selectedBody);
  const sync = new Function(syncBody);

  const sig = (v) => { const f = () => f.value; f.value = v; f.set = (x) => { f.value = x; }; return f; };
  const campaign = (id, name) => ({ id, name, subject: `${name} subject`, body: 'b', cadence: 'weekly', targetScope: 'all', inactiveDays: 30, active: true });

  const stub = (rows, selectedId, editingId = null) => {
    const loaded = [];
    const self = {
      campaigns: sig(rows),
      visibleCampaigns: sig(rows),
      selectedCampaignId: sig(selectedId),
      editingId: sig(editingId),
      loadEditDraft: (c) => { loaded.push(c.id); self.editingId.set(c.id); },
      loaded,
    };
    return self;
  };

  const a = campaign('a', 'Alpha'), b = campaign('b', 'Beta'), c = campaign('c', 'Gamma');

  must('with reminders present and nothing remembered, the first one is chosen',
    selected.call(stub([a, b, c], null))?.id === 'a');
  must('a remembered reminder stays chosen', selected.call(stub([a, b, c], 'b'))?.id === 'b');
  must('a reminder hidden by the filters falls back to the first visible one',
    selected.call(stub([b, c], 'a'))?.id === 'b');
  must('with no reminders at all, nothing is chosen', selected.call(stub([], 'a')) === null);

  let s = stub([a, b, c], 'b', 'b');
  sync.call(s);
  must('a refresh keeps the same reminder selected', s.selectedCampaignId() === 'b');
  must('a refresh does NOT refill the editor (unsaved edits survive Pause/Send now)', s.loaded.length === 0);

  s = stub([a, c], 'b', 'b');
  sync.call(s);
  must('deleting the selected reminder moves the selection to a surviving one', s.selectedCampaignId() === 'a');
  must('the editor is refilled when the selection moves', s.loaded.join() === 'a');

  s = stub([], 'a', 'a');
  sync.call(s);
  must('the last delete clears the selection', s.selectedCampaignId() === null && s.editingId() === null);

  must('selectCampaign() stores the id and loads that reminder into the editor',
    /this\.selectedCampaignId\.set\(id\)/.test(selectBody) && /this\.loadEditDraft\(c\)/.test(selectBody));
}

for (const f of failures) console.log(`FAIL  ${f}`);
console.log(failures.length ? '\nCHECKS FAILED' : '\nALL CHECKS PASSED');
process.exit(failures.length ? 1 : 0);
