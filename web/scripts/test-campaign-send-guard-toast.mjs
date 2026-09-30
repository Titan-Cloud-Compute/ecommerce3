#!/usr/bin/env node
/**
 * Oracle for the "Send now" guard-toast: when a send is already in flight,
 * a second call must surface an info toast and must NOT start a new request.
 *
 * Run: cd frontend && node scripts/test-campaign-send-guard-toast.mjs
 */
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // frontend/
const outfile = path.join('/tmp', `run-campaign-guard-bundle-${process.pid}.mjs`);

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

const CAMPAIGN_A = { id: 'camp_a', name: 'Weekly profile nudge', cadence: 'weekly' };
const CAMPAIGN_B = { id: 'camp_b', name: 'Monthly digest', cadence: 'monthly' };

// Build a host with a call counter
let apiCallCount = 0;
let releaseA;
const pendingA = new Promise((resolve) => { releaseA = resolve; });

function signal2(initial) { return signal(initial); }

const toast = toastStub();
const reloads = [];
const host = {
  toast,
  reloads,
  adminApi: {
    runEmailCampaign: (id) => {
      apiCallCount++;
      return pendingA;
    },
  },
  campaignOk: signal2(false),
  campaignStatus: signal2('idle'),
  runningCampaignId: signal2(null),
  loadCampaigns: async () => { reloads.push(1); },
};

// Start campaign A — holds in-flight
const inFlightA = runCampaign(host, CAMPAIGN_A);

// Verify A's in-flight state is established
check('A is in-flight: runningCampaignId is A', host.runningCampaignId() === CAMPAIGN_A.id, host.runningCampaignId());
check('A is in-flight: one pending toast exists', host.toast.live.length === 1, host.toast.text());

// Capture A's pending toast id (it's the first one)
const pendingToastA = host.toast.live[0];
const toastCountBeforeB = host.toast.live.length;

// Now call runCampaign for B while A is still in flight
await runCampaign(host, CAMPAIGN_B);

// The guard must have shown exactly ONE additional info toast explaining the wait
check('guard toast was added (total toasts is now 2)',
  host.toast.live.length === toastCountBeforeB + 1, host.toast.live.length);

const guardToast = host.toast.live[host.toast.live.length - 1];
check("guard toast level is 'info'", guardToast.level === 'info', guardToast.level);
check('guard toast message matches /still sending/i',
  /still sending/i.test(guardToast.message), guardToast.message);

// A's in-flight state must be untouched
check("runningCampaignId still points to A's id",
  host.runningCampaignId() === CAMPAIGN_A.id, host.runningCampaignId());

// A's pending toast must still be live
check("A's pending toast is still live",
  host.toast.live.some((t) => t.id === pendingToastA.id), host.toast.live.map(t => t.id));

// No second API call was fired
check('runEmailCampaign was called exactly once (no second request)',
  apiCallCount === 1, apiCallCount);

// campaignStatus was updated with the guard message (not A's status)
check('campaignStatus reflects the guard message',
  /still sending/i.test(host.campaignStatus()), host.campaignStatus());

// Now let A finish and confirm its state is unaffected by B's refusal
releaseA({ ok: true, sent: 5, skipped: 0, failed: 0 });
await inFlightA;

check('after A finishes, runningCampaignId is cleared', host.runningCampaignId() === null, host.runningCampaignId());
check('after A finishes, the campaign list was reloaded', host.reloads.length === 1, host.reloads.length);

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
