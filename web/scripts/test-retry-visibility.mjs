#!/usr/bin/env node
/**
 * Unit gate for the composer Retry affordance.
 *
 * 1. ChatService must expose an explicit failure signal that is set only when
 *    a send actually fails and cleared on start/success/thread-switch.
 * 2. `shouldShowRetry` must be a pure predicate that is false for every
 *    "normal conversation" state — the bug was a permanently rendered,
 *    permanently disabled Retry button.
 *
 * Runs without a build: the predicate source is tiny and transpile-free apart
 * from its type annotations, which are stripped before evaluation.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');

let failures = 0;
const check = (name, ok, detail = '') => {
  if (ok) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`FAIL  ${name}${detail ? ' — ' + detail : ''}`);
  }
};

// ---------------------------------------------------------------- predicate
const src = read('src/app/chat/retry-visibility.ts');
// Strip TS: interface block, type annotations on the exported function.
const jsBody = src
  .replace(/export interface [\s\S]*?\n}\n/, '')
  .replace(/export function shouldShowRetry\(state: RetryVisibilityState\): boolean/,
           'function shouldShowRetry(state)');
const shouldShowRetry = new Function(`${jsBody}\nreturn shouldShowRetry;`)();

const base = {
  lastMessageFailed: false,
  lastSentText: '',
  isStreaming: false,
  uploading: false,
};
const withState = (o) => ({ ...base, ...o });

check('fresh composer, nothing sent -> hidden', shouldShowRetry(base) === false);
check(
  'normal conversation, message sent successfully -> hidden',
  shouldShowRetry(withState({ lastSentText: 'hello' })) === false,
);
check(
  'streaming a reply -> hidden',
  shouldShowRetry(withState({ lastSentText: 'hi', isStreaming: true, lastMessageFailed: true })) === false,
);
check(
  'uploading attachments -> hidden',
  shouldShowRetry(withState({ lastSentText: 'hi', uploading: true, lastMessageFailed: true })) === false,
);
check(
  'failed but nothing to resend -> hidden',
  shouldShowRetry(withState({ lastMessageFailed: true })) === false,
);
check(
  'failed with whitespace-only text -> hidden',
  shouldShowRetry(withState({ lastMessageFailed: true, lastSentText: '   ' })) === false,
);
check(
  'send failed and text is resendable -> shown',
  shouldShowRetry(withState({ lastMessageFailed: true, lastSentText: 'hello' })) === true,
);

// ------------------------------------------------------- ChatService state
const service = read('src/app/chat/chat.service.ts');
check(
  'ChatService declares a lastSendFailed signal',
  /lastSendFailed\s*=\s*signal\(false\)/.test(service),
);
check(
  'switching threads clears the failure state',
  /activeSessionId\.set\(id\);[\s\S]{0,200}?lastSendFailed\.set\(false\)/.test(service),
);

const send = read('src/app/chat/chat-send-message.ts');
check(
  'a new attempt clears the failure state',
  /isTyping\.set\(true\);[\s\S]{0,220}?lastSendFailed\.set\(false\)/.test(send),
);
check(
  'the failure path sets it',
  /lastSendFailed\.set\(!quota\)/.test(send),
);
check(
  'the success path clears it',
  /ensureTranslations/.test(send) &&
    /lastSendFailed\.set\(false\);\s*\n\s*void self\.ensureTranslations/.test(send),
);

// ------------------------------------------------------------ template wiring
const input = read('src/app/chat/chat-input.component.impl.ts');
check(
  'retry row is wrapped in an @if guard',
  /@if \(showRetry\) \{[\s\S]{0,200}class="retry-row"/.test(input),
);
check(
  'retry button is never rendered disabled',
  !/class="retry-btn"[\s\S]{0,400}?\[disabled\]/.test(input),
);
check(
  'component exposes lastMessageFailed input',
  /@Input\(\) lastMessageFailed = false;/.test(input),
);
check(
  'component delegates visibility to the pure predicate',
  /shouldShowRetry\(\{/.test(input) && /from '\.\/retry-visibility'/.test(input),
);

const shell = read('src/app/chat/chat.component.ts');
check(
  'chat shell binds the service failure signal to the composer',
  /\[lastMessageFailed\]="chatService\.lastSendFailed\(\)"/.test(shell),
);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nretry-visibility: all checks passed');
