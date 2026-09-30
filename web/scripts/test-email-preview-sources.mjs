#!/usr/bin/env node
/**
 * Oracle for the Preview tab's draft precedence: proves the pure
 * pickEmailPreviewSource() picks the reminder being edited over the new-reminder
 * draft over the one-off compose form, and never lets an EMPTY form shadow a
 * filled one further down that list.
 *
 * Imports the real TypeScript module (Node strips the types; esbuild is the
 * fallback), so this runs the shipped code rather than a copy of its logic.
 *
 * Run: cd frontend && node scripts/test-email-preview-sources.mjs
 */
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // frontend/
const entry = path.join(root, 'src/app/admin/email/email-preview-source.ts');

/**
 * Load the real module. Node >= 22.18 strips the types itself; older runtimes
 * fall back to an esbuild bundle. Either way this exercises the shipped file,
 * never a copy of its logic.
 */
async function loadModule() {
  try {
    return await import(pathToFileURL(entry).href);
  } catch {
    const { build } = await import('esbuild');
    const outfile = path.join('/tmp', `email-preview-source-${process.pid}.mjs`);
    await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'neutral', outfile, logLevel: 'silent' });
    return await import(outfile);
  }
}

const { pickEmailPreviewSource } = await loadModule();

let failures = 0;
const check = (name, cond, actual) => {
  if (cond) console.log(`PASS  ${name}`);
  else { failures++; console.error(`FAIL  ${name}${actual === undefined ? '' : ` — got ${JSON.stringify(actual)}`}`); }
};

const oneOff = { subject: 'One-off subject', body: 'One-off body' };
const draft = { subject: 'Reminder subject', body: 'Reminder body' };
const editDraft = { subject: 'Edited subject', body: 'Edited body' };
const empty = { subject: '', body: '' };

let r = pickEmailPreviewSource({});
check('no drafts at all => origin "none" and not ready', r.origin === 'none' && r.ready === false, r);
check('the empty source still carries a label for the panel header', typeof r.label === 'string' && r.label.length > 0, r);

r = pickEmailPreviewSource({ oneOff });
check('the one-off compose form is previewed when nothing else is filled',
  r.origin === 'one-off' && r.subject === 'One-off subject' && r.body === 'One-off body' && r.ready === true, r);

r = pickEmailPreviewSource({ draft, oneOff });
check('the new-reminder draft wins over the one-off form', r.origin === 'reminder-draft' && r.subject === 'Reminder subject', r);

r = pickEmailPreviewSource({ editDraft, editing: true, draft, oneOff });
check('the reminder being edited wins over everything', r.origin === 'reminder-edit' && r.body === 'Edited body', r);

r = pickEmailPreviewSource({ editDraft, editing: false, draft, oneOff });
check('an edit panel that is closed does not win', r.origin === 'reminder-draft', r);

r = pickEmailPreviewSource({ draft: empty, oneOff });
check('an EMPTY reminder draft does not shadow a filled one-off form', r.origin === 'one-off', r);

r = pickEmailPreviewSource({ draft: { subject: '   ', body: '\n ' }, oneOff });
check('whitespace-only counts as empty', r.origin === 'one-off', r);

r = pickEmailPreviewSource({ draft: { subject: '  Trim me  ', body: null }, oneOff });
check('values are trimmed and a null body is tolerated',
  r.origin === 'reminder-draft' && r.subject === 'Trim me' && r.body === '', r);

r = pickEmailPreviewSource({ draft: { subject: '', body: 'Body only' } });
check('a body with no subject is still previewable', r.origin === 'reminder-draft' && r.ready === true, r);

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
