#!/usr/bin/env node
/**
 * Oracle for the "Send now" feedback on #/admin/email -> Reminders.
 *
 * The bug: runCampaign() tracked no in-flight state and only wrote an inline
 * note (far above the clicked button) after the send AND the list reload had
 * resolved, so a click looked like nothing happened.
 *
 * This runs the REAL shipped runCampaign() (bundled with esbuild, so it is the
 * module the app imports — not a copy) against a framework-free host: tiny
 * signal stubs plus a fake ToastService that records the live stack. The
 * decisive assertion is made BEFORE the API promise resolves: at that instant
 * the row must already be busy and a toast must already be up.
 *
 * Run: cd frontend && node scripts/test-campaign-send-feedback.mjs
 */
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // frontend/
const outfile = path.join('/tmp', `run-campaign-bundle-${process.pid}.mjs`);

await build({
  entryPoints: [path.join(root, 'src/app/admin/email/run-campaign.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outfile,
  logLevel: 'silent',
});

const { runCampaign } = await import(outfile);

let failures = 0;
function check(name, cond, actual) {
  if (cond) {
    console.log(`PASS  ${name}`);
  } else {
    failures++;
    console.log(`FAIL  ${name}${actual === undefined ? '' : ` — got ${JSON.stringify(actual)}`}`);
  }
}

/** Minimal WritableSignal stand-in: get()/set()/update(). */
function signal(initial) {
  let value = initial;
  const s = () => value;
  s.set = (v) => { value = v; };
  s.update = (fn) => { value = fn(value); };
  return s;
}

/** Fake ToastService with the same show()/dismiss() contract. */
function toastStub() {
  let nextId = 1;
  const live = [];
  return {
    live,
    show(message, level = 'info') {
      const id = nextId++;
      live.push({ id, message, level });
      return id;
    },
    dismiss(id) {
      const i = live.findIndex((t) => t.id === id);
      if (i >= 0) live.splice(i, 1);
    },
    text: () => live.map((t) => t.message).join(' | '),
  };
}

const CAMPAIGN = { id: 'camp_1', name: 'Weekly profile nudge', cadence: 'weekly' };

function makeHost(run) {
  const toast = toastStub();
  const reloads = [];
  return {
    toast,
    reloads,
    adminApi: { runEmailCampaign: run },
    campaignOk: signal(false),
    campaignStatus: signal('stale message from a previous action'),
    runningCampaignId: signal(null),
    loadCampaigns: async () => { reloads.push(1); },
  };
}

// ---- 1. in-flight: feedback must exist BEFORE the server answers ----
let release;
const pending = new Promise((resolve) => { release = resolve; });
const host = makeHost(() => pending);
const inFlight = runCampaign(host, CAMPAIGN);

check('row is marked busy synchronously on click', host.runningCampaignId() === CAMPAIGN.id, host.runningCampaignId());
check('a toast is raised before the send resolves', host.toast.live.length === 1, host.toast.text());
check('the pending toast names the send in progress',
  /sending/i.test(host.toast.text()) && host.toast.text().includes(CAMPAIGN.name), host.toast.text());
check('the stale inline note is replaced, not blanked', /sending/i.test(host.campaignStatus()), host.campaignStatus());

// A second click while busy must not fire a second send.
await runCampaign(host, CAMPAIGN);
check('a re-click while busy raises an explanatory info toast',
  host.toast.live.length === 2 && /still sending/i.test(host.toast.live[1].message) && host.toast.live[1].level === 'info',
  host.toast.text());
// Dismiss the guard toast so it does not pollute A's completion checks below.
host.toast.dismiss(host.toast.live[host.toast.live.length - 1].id);

release({ ok: true, sent: 3, skipped: 1, failed: 0 });
await inFlight;

check('the pending toast is replaced by the outcome toast', host.toast.live.length === 1, host.toast.text());
check('the outcome toast reports the ledger counts',
  host.toast.text() === 'Sent 3, already sent this week 1, failed 0.', host.toast.text());
check('the outcome toast is a success toast', host.toast.live[0].level === 'success', host.toast.live[0].level);
check('the busy flag is cleared when the send finishes', host.runningCampaignId() === null, host.runningCampaignId());
check('the campaign list is reloaded', host.reloads.length === 1, host.reloads.length);
check('the inline note still carries the outcome',
  host.campaignStatus() === 'Sent 3, already sent this week 1, failed 0.', host.campaignStatus());

// ---- 2. empty audience ----
const noTargets = makeHost(async () => ({ ok: true, sent: 0, skipped: 0, failed: 0, reason: 'no-targets' }));
await runCampaign(noTargets, CAMPAIGN);
check('an empty audience is explained in a toast',
  noTargets.toast.text() === 'Nobody matches this audience right now.', noTargets.toast.text());

// ---- 3. failure ----
const broken = makeHost(async () => { throw new Error('smtp unreachable'); });
await runCampaign(broken, CAMPAIGN);
check('a failed send raises an error toast',
  broken.toast.live.length === 1 && broken.toast.live[0].level === 'error'
    && broken.toast.text().includes('smtp unreachable'), broken.toast.text());
check('the busy flag is cleared after a failure', broken.runningCampaignId() === null, broken.runningCampaignId());

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
