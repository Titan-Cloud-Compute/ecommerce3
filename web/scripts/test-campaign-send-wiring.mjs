#!/usr/bin/env node
/**
 * Structural wiring check for the reminder "Send now" feedback: the headless
 * oracle (test-campaign-send-feedback.mjs) proves runCampaign() behaves, this
 * proves the UI is actually wired to it — a busy, disabled button on the row
 * that was clicked, and a real toast queue (not a private inline note).
 *
 * Run: cd frontend && node scripts/test-campaign-send-wiring.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // frontend/
const read = (p) => readFileSync(path.join(root, p), 'utf8');

const template = read('src/app/admin/email/admin-email-reminders.template.ts');
// The console class was extracted into `admin-email.component.impl.ts`;
// `admin-email.component.ts` is now a re-export stub, so read whichever file
// actually holds the class.
const readIfAny = (...paths) => {
  for (const p of paths) {
    try { return read(p); } catch { /* try the next layout */ }
  }
  return '';
};
const stub = readIfAny('src/app/admin/email/admin-email.component.ts');
const component = stub.includes('runningCampaignId')
  ? stub
  : readIfAny('src/app/admin/email/admin-email.component.impl.ts') || stub;
const runner = read('src/app/admin/email/run-campaign.ts');
const toastHost = read('src/app/shared/toast-host.component.ts');
const appRoot = read('src/app/app.component.ts');

let failures = 0;
function check(name, cond, actual) {
  if (cond) {
    console.log(`PASS  ${name}`);
  } else {
    failures++;
    console.log(`FAIL  ${name}${actual === undefined ? '' : ` — got ${JSON.stringify(actual)}`}`);
  }
}

const runButton = /<button[^>]*data-testid]?="'campaign-run-' \+ c\.id"[^>]*>[^<]*<\/button>/.exec(template)
  ?? /<button[^>]*campaign-run-[^>]*>[\s\S]*?<\/button>/.exec(template);
check('the reminder row still has a "Send now" button', !!runButton);
const btn = runButton ? runButton[0] : '';

check('the run button is disabled while its own send is in flight',
  /\[disabled\]="runningCampaignId\(\) === c\.id"/.test(btn), btn);
check('the run button label flips to a busy label',
  /runningCampaignId\(\) === c\.id \? 'Sending…' : 'Send now'/.test(btn), btn);

check('the component owns a runningCampaignId signal',
  /readonly runningCampaignId = signal<string \| null>\(null\)/.test(component));
check('the component injects the shared ToastService',
  /inject\(ToastService\)/.test(component) && /toast\.service/.test(component));

check('runCampaign raises toasts', /toast\.show\(/.test(runner));
check('runCampaign sets the busy flag before awaiting the API',
  runner.indexOf('runningCampaignId.set(c.id)') > -1
    && runner.indexOf('runningCampaignId.set(c.id)') < runner.indexOf('await host.adminApi.runEmailCampaign'));
check('runCampaign clears the busy flag in a finally block',
  /finally \{[\s\S]*runningCampaignId\.set\(null\)/.test(runner));

check('the toast host renders a .toast-stack', /class="toast-stack"/.test(toastHost));
check('the toast host is mounted at the app root', /<app-toast-host>/.test(appRoot));

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
