#!/usr/bin/env node
/**
 * Oracle for the diagnostic -> chat hand-off return param.
 *
 * Verifies that:
 *   (a) openTopic() includes queryParams.returnTo when the argument is supplied,
 *       while topicKind/topicKey/topicLabel are unchanged.
 *   (b) openTopic() omits the returnTo key entirely when the argument is omitted.
 *   (c) returnToRoute() accepts the five whitelisted diagnostic tabs and rejects
 *       invalid values (empty string, path traversal, absolute URLs).
 *
 * Hermetic: bundles the real TypeScript source with esbuild so the test
 * exercises the actual shipped code. Exits non-zero if any check fails.
 *
 * Run: cd frontend && node scripts/test-open-topic-return.mjs
 */
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // frontend/

const openTopicEntry  = path.join(root, 'src/app/diagnostic/_open-topic.ts');
const returnToEntry   = path.join(root, 'src/app/chat/chat-return-to.ts');
const openTopicOut    = path.join('/tmp', `open-topic-bundle-${process.pid}.mjs`);
const returnToOut     = path.join('/tmp', `chat-return-to-bundle-${process.pid}.mjs`);

await build({
  entryPoints: [openTopicEntry],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  outfile: openTopicOut,
  logLevel: 'silent',
  // Angular stubs — the module only uses types from these
  external: ['@angular/core', '@angular/router'],
});

await build({
  entryPoints: [returnToEntry],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  outfile: returnToOut,
  logLevel: 'silent',
});

const { openTopic, originPath } = await import(openTopicOut);
const { returnToRoute }         = await import(returnToOut);

let failures = 0;
function check(name, cond, actual) {
  if (cond) {
    console.log(`  PASS  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL  ${name}\n        got: ${String(actual).slice(0, 200)}`);
  }
}

// ------------------------------------------------------------ (a) returnTo present
const calls = [];
const router = {
  url: '/diagnostic/growth',
  navigate: (cmds, extras) => { calls.push({ cmds, extras }); return Promise.resolve(true); },
};
const openingTopic = { _v: null, set(v) { this._v = v; } };

await openTopic({ router, openingTopic }, 'growth-item', 'item-1', 'Grow leads', 'diagnostic/growth');

const call1 = calls[0];
check('navigates to /chat', call1?.cmds[0] === '/chat');
const qp1 = call1?.extras?.queryParams ?? {};
check('(a) topicKind unchanged', qp1.topicKind === 'growth-item', JSON.stringify(qp1));
check('(a) topicKey unchanged',  qp1.topicKey  === 'item-1',      JSON.stringify(qp1));
check('(a) topicLabel unchanged', qp1.topicLabel === 'Grow leads', JSON.stringify(qp1));
check('(a) returnTo carries diagnostic tab', qp1.returnTo === 'diagnostic/growth', JSON.stringify(qp1));
check('(a) from still present',  qp1.from === 'diagnostic/growth', JSON.stringify(qp1));

// ------------------------------------------------------------ (b) returnTo absent
calls.length = 0;
await openTopic({ router, openingTopic }, 'metric', 'rev:churn', 'Churn rate');

const qp2 = calls[0]?.extras?.queryParams ?? {};
check('(b) topicKind still set',  qp2.topicKind === 'metric',     JSON.stringify(qp2));
check('(b) returnTo key omitted', !('returnTo' in qp2),           JSON.stringify(qp2));

// ------------------------------------------------------------ (c) returnToRoute whitelist
check('(c) accepts diagnostic/company',   returnToRoute('diagnostic/company')   === '/diagnostic/company');
check('(c) accepts diagnostic/fourc',     returnToRoute('diagnostic/fourc')     === '/diagnostic/fourc');
check('(c) accepts diagnostic/strategy',  returnToRoute('diagnostic/strategy')  === '/diagnostic/strategy');
check('(c) accepts diagnostic/growth',    returnToRoute('diagnostic/growth')    === '/diagnostic/growth');
check('(c) accepts diagnostic/advantage', returnToRoute('diagnostic/advantage') === '/diagnostic/advantage');
check('(c) rejects empty string',         returnToRoute('')   === null);
check('(c) rejects ../admin',             returnToRoute('../admin') === null);
check('(c) rejects https://evil.com',     returnToRoute('https://evil.com') === null);
check('(c) rejects diagnostic/../admin',  returnToRoute('diagnostic/../admin') === null);
check('(c) rejects null',                 returnToRoute(null) === null);

if (failures) {
  console.error(`\n${failures} check(s) FAILED`);
  process.exit(1);
}
console.log('\nAll checks passed');
