#!/usr/bin/env node
/**
 * Oracle for the standardised Europe/Sofia timestamp rendering.
 *
 * Default run  — asserts the shared formatter converts real instants to Sofia
 *                wall-clock with the right EET/EEST label, and that every
 *                timestamp surface goes through the `sofiaDate` pipe instead
 *                of the browser-local built-in `date` pipe.
 * --self-test   — proves the oracle has teeth: deliberately wrong renderings
 *                must be rejected, and the formatter must give identical
 *                output no matter what TZ the machine running it is in.
 *
 * Run from the repo root:  node frontend/scripts/test-sofia-time.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');
const SELF = path.join(repoRoot, 'frontend/scripts/test-sofia-time.mjs');

const SOFIA_TIME = path.join(repoRoot, 'frontend/src/app/shared/sofia-time.ts');
const SOFIA_PIPE = path.join(repoRoot, 'frontend/src/app/shared/sofia-date.pipe.ts');
const APP_CONFIG = path.join(repoRoot, 'frontend/src/app/app.config.ts');
const PIPE_CONSUMERS = [
  'frontend/src/app/integrations/connections-list.component.ts',
  'frontend/src/app/integrations/business-apps.component.ts',
  'frontend/src/app/admin/email/admin-email-outbox.template.ts',
  'frontend/src/app/admin/email/admin-email-history.template.ts',
  'frontend/src/app/admin/email/admin-email-reminders.template.ts',
  'frontend/src/app/admin/conversations/admin-conversations.component.ts',
  'frontend/src/app/admin/traceability/admin-traceability.component.ts',
  'frontend/src/app/admin/organizations/org-detail.component.ts',
];

let failures = 0;
const fail = (msg) => { console.error('FAIL:', msg); failures++; };
const pass = (msg) => console.log('PASS:', msg);
const check = (cond, msg) => (cond ? pass(msg) : fail(msg));
const read = (p) => fs.readFileSync(p, 'utf8');

/**
 * Load the real implementation. Node >= 22.18 strips the type annotations from
 * the .ts source on its own; older 22.x needs the explicit flag, so re-exec
 * once with it rather than duplicating the logic here.
 */
async function loadFormatter() {
  try {
    return await import(pathToFileURL(SOFIA_TIME).href);
  } catch (err) {
    if (process.env.SOFIA_ORACLE_REEXEC === '1') throw err;
    const res = spawnSync(
      process.execPath,
      ['--experimental-strip-types', '--no-warnings', SELF, ...process.argv.slice(2)],
      { stdio: 'inherit', env: { ...process.env, SOFIA_ORACLE_REEXEC: '1' } },
    );
    process.exit(res.status === null ? 1 : res.status);
  }
}

const sofia = await loadFormatter();
const { formatSofia, sofiaZoneLabel, sofiaUtcOffset, SOFIA_TIME_ZONE } = sofia;

// ── 1. Behaviour: Sofia wall clock + explicit zone label ───────────────────

const CASES = [
  // [ instant (UTC), format, expected rendering ]
  ['2026-03-01T00:00:00Z', 'dd MMM yyyy, HH:mm', '01 Mar 2026, 02:00 EET'],   // winter: UTC+2
  ['2026-06-30T23:00:00Z', 'dd MMM yyyy, HH:mm', '01 Jul 2026, 02:00 EEST'],  // summer: UTC+3, next day
  ['2026-06-30T23:00:00Z', 'dd MMM, HH:mm', '01 Jul, 02:00 EEST'],            // business-apps format
  ['2026-03-01T00:00:00Z', 'dd MMM yyyy', '01 Mar 2026'],                     // date-only: no label
  ['2026-06-30T23:00:00Z', 'dd MMM yyyy', '01 Jul 2026'],
  ['2026-01-15T14:05:09Z', 'medium', '15 Jan 2026, 16:05:09 EET'],
  ['2026-07-15T14:05:09Z', 'short', '15/07/2026, 17:05 EEST'],
  // DST boundaries (last Sunday of March / October, 03:00 / 04:00 local)
  ['2026-03-29T00:59:00Z', 'dd MMM yyyy, HH:mm', '29 Mar 2026, 02:59 EET'],
  ['2026-03-29T01:00:00Z', 'dd MMM yyyy, HH:mm', '29 Mar 2026, 04:00 EEST'],
  ['2026-10-25T00:00:00Z', 'dd MMM yyyy, HH:mm', '25 Oct 2026, 03:00 EEST'],
  ['2026-10-25T01:00:00Z', 'dd MMM yyyy, HH:mm', '25 Oct 2026, 03:00 EET'],
];

for (const [iso, format, expected] of CASES) {
  const actual = formatSofia(iso, format);
  check(actual === expected, `formatSofia('${iso}', '${format}') === '${expected}' (got '${actual}')`);
}

check(formatSofia(new Date('2026-06-30T23:00:00Z'), 'dd MMM, HH:mm') === '01 Jul, 02:00 EEST',
  'formatSofia accepts a Date instance');
check(formatSofia(Date.parse('2026-06-30T23:00:00Z'), 'dd MMM, HH:mm') === '01 Jul, 02:00 EEST',
  'formatSofia accepts epoch millis');
for (const empty of [null, undefined, '', 'not-a-date']) {
  check(formatSofia(empty, 'dd MMM yyyy') === '', `formatSofia(${JSON.stringify(empty)}) renders nothing`);
}
check(SOFIA_TIME_ZONE === 'Europe/Sofia', "SOFIA_TIME_ZONE is 'Europe/Sofia'");
check(sofiaZoneLabel('2026-03-01T00:00:00Z') === 'EET', 'winter label is EET');
check(sofiaZoneLabel('2026-06-30T23:00:00Z') === 'EEST', 'summer label is EEST');
check(sofiaUtcOffset('2026-03-01T00:00:00Z') === '+0200', 'winter offset is +0200');
check(sofiaUtcOffset('2026-07-01T00:00:00Z') === '+0300', 'summer offset is +0300');

// ── 2. Wiring: the pipe exists and every timestamp surface uses it ─────────

const pipeSrc = read(SOFIA_PIPE);
check(/name:\s*'sofiaDate'/.test(pipeSrc), "sofia-date.pipe.ts declares the 'sofiaDate' pipe");
check(pipeSrc.includes('formatSofia'), 'the pipe delegates to the shared formatSofia formatter');
check(/standalone:\s*true/.test(pipeSrc), 'the pipe is standalone');

for (const rel of PIPE_CONSUMERS) {
  const src = read(path.join(repoRoot, rel));
  check(!/\|\s*date\s*:/.test(src), `${rel} no longer uses the browser-local built-in date pipe`);
  check(/\|\s*sofiaDate\s*:/.test(src), `${rel} renders timestamps through sofiaDate`);
}

for (const rel of PIPE_CONSUMERS.filter((r) => r.endsWith('.component.ts'))) {
  const src = read(path.join(repoRoot, rel));
  check(src.includes('SofiaDatePipe'), `${rel} imports SofiaDatePipe into the component`);
}
const emailImpl = read(path.join(repoRoot, 'frontend/src/app/admin/email/admin-email.component.impl.ts'));
check(emailImpl.includes('SofiaDatePipe'),
  'admin-email.component.impl.ts imports SofiaDatePipe for its templates');

const configSrc = read(APP_CONFIG);
check(configSrc.includes('DATE_PIPE_DEFAULT_TIMEZONE'),
  'app.config.ts pins a global DATE_PIPE_DEFAULT_TIMEZONE fallback');
check(configSrc.includes('sofiaUtcOffset'),
  'the global fallback resolves the Sofia offset from the shared module');

// ── 3. --self-test: the oracle must reject wrong renderings ───────────────

if (process.argv.includes('--self-test')) {
  console.log('\n-- self-test --');

  // 3a. Negative controls: the old, wrong renderings must NOT be produced.
  const forbidden = [
    ['2026-03-01T00:00:00Z', 'dd MMM yyyy, HH:mm', '01 Mar 2026, 00:00'],  // raw UTC
    ['2026-06-30T23:00:00Z', 'dd MMM yyyy, HH:mm', '30 Jun 2026, 23:00'],  // raw UTC, wrong day
    ['2026-06-30T23:00:00Z', 'dd MMM, HH:mm', '30 Jun, 23:00'],
  ];
  for (const [iso, format, wrong] of forbidden) {
    const actual = formatSofia(iso, format);
    check(!actual.startsWith(wrong), `formatSofia('${iso}') must not render UTC '${wrong}' (got '${actual}')`);
  }

  // 3b. Every clock-bearing rendering carries a zone label; date-only ones don't.
  check(/\b(EET|EEST)$/.test(formatSofia('2026-05-05T10:00:00Z', 'dd MMM yyyy, HH:mm')),
    'clock renderings end with the zone label');
  check(!/(EET|EEST)/.test(formatSofia('2026-05-05T10:00:00Z', 'dd MMM yyyy')),
    'date-only renderings carry no zone label');

  // 3c. Viewer-independence: the same instant renders identically no matter
  //     what timezone the process is running in (this is the actual bug).
  const probe = "'2026-06-30T23:00:00Z'";
  const script =
    `const m = await import(${JSON.stringify(pathToFileURL(SOFIA_TIME).href)});` +
    `process.stdout.write(m.formatSofia(${probe}, 'dd MMM yyyy, HH:mm'));`;
  for (const tz of ['UTC', 'America/Los_Angeles', 'Asia/Tokyo', 'Europe/Sofia', 'Pacific/Kiritimati']) {
    const res = spawnSync(
      process.execPath,
      ['--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', script],
      { encoding: 'utf8', env: { ...process.env, TZ: tz, SOFIA_ORACLE_REEXEC: '1' } },
    );
    const out = (res.stdout || '').trim();
    check(out === '01 Jul 2026, 02:00 EEST', `TZ=${tz} still renders '01 Jul 2026, 02:00 EEST' (got '${out}')`);
  }

  // 3d. The formatter source itself must not read the ambient zone.
  const formatterSrc = read(SOFIA_TIME);
  check(formatterSrc.includes("timeZone: SOFIA_TIME_ZONE"),
    'the formatter pins Intl to the Sofia zone explicitly');
  check(!/getTimezoneOffset|toLocaleString\(\)/.test(formatterSrc),
    'the formatter never falls back to the ambient machine timezone');
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
