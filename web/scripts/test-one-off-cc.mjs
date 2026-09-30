#!/usr/bin/env node
/**
 * Structural check for Cc on the one-off "Send email" compose form.
 *
 * The browser checks prove the box is on the card; this proves it is WIRED:
 * bound to `oneOff.cc`, parsed like `to` but optional, and carried to the API
 * exactly once per send in BOTH addressing modes — a colleague copied on a
 * send to ten people must get one copy, not ten.
 *
 * Run: cd frontend && node scripts/test-one-off-cc.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // frontend/
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const readIfAny = (...paths) => {
  for (const p of paths) {
    try { return read(p); } catch { /* try the next layout */ }
  }
  return '';
};

const template = read('src/app/admin/email/admin-email-send.template.ts');
const stub = readIfAny('src/app/admin/email/admin-email.component.ts');
const component = stub.includes('sendOneOff')
  ? stub
  : readIfAny('src/app/admin/email/admin-email.component.impl.ts') || stub;
const api = read('src/app/shared/api/admin-api.service.ts');

let failures = 0;
function check(name, cond, actual) {
  if (cond) {
    console.log(`PASS  ${name}`);
  } else {
    failures++;
    console.log(`FAIL  ${name}${actual === undefined ? '' : ` — got ${JSON.stringify(actual)}`}`);
  }
}

// ----- the form -----
const ccInput = /<input[^>]*id="one-off-cc"[^>]*>/.exec(template);
check('the compose form has a Cc input', !!ccInput);
const input = ccInput ? ccInput[0] : '';
check('the Cc input is bound to oneOff.cc', /\[\(ngModel\)\]="oneOff\.cc"/.test(input), input);
check('the Cc input is a plain text box, not disabled or required',
  /type="text"/.test(input) && !/disabled/.test(input) && !/required/.test(input), input);
check('the Cc input is labelled "Cc"',
  /<label for="one-off-cc">\s*Cc\b/.test(template));

const iTo = template.indexOf('id="one-off-to"');
const iCc = template.indexOf('id="one-off-cc"');
const iSubject = template.indexOf('id="one-off-subject"');
check('Cc sits between To and Subject', iTo > -1 && iTo < iCc && iCc < iSubject, [iTo, iCc, iSubject]);

const hint = /data-testid="one-off-cc-hint"[^>]*>([^<]*)</.exec(template);
check('a hint explains the copied address gets one copy',
  !!hint && /one copy/i.test(hint[1]), hint && hint[1]);
check('the Cc box is not advertised as a stub',
  !/coming soon|not yet/i.test(template));

// ----- the component -----
check('the compose model carries a cc field',
  /oneOff = \{[^}]*\bcc: ''/.test(component));
check('cc is parsed the same way as to',
  /const cc = this\.oneOff\.cc\.split\(','\)\.map\(\(s\) => s\.trim\(\)\)\.filter\(Boolean\)/.test(component));

const send = /async sendOneOff\(\)[\s\S]*?\n  \}/.exec(component);
check('sendOneOff() was found', !!send);
const body = send ? send[0] : '';
check('an empty Cc never blocks the send',
  /if \(to\.length === 0 \|\| !this\.oneOff\.subject \|\| !this\.oneOff\.body\)/.test(body)
    && !/cc\.length === 0/.test(body), body.slice(0, 400));
check('group mode passes the cc list to the API',
  /sendEmail\(to, this\.oneOff\.subject, this\.oneOff\.body, this\.attachments\(\), cc\)/.test(body));
check('individual mode spends the cc list on the first message only',
  /let ccPending = cc;/.test(body)
    && /sendEmail\(\[addr\], this\.oneOff\.subject, this\.oneOff\.body, this\.attachments\(\), ccPending\)/.test(body)
    && /ccPending = \[\];/.test(body));

// ----- the API client -----
check('sendEmail() takes an optional cc list', /cc: string\[\] = \[\],/.test(api));
check('sendEmail() posts cc only when there is one',
  /\.\.\.\(cc\.length \? \{ cc \} : \{\}\)/.test(api));

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
