#!/usr/bin/env node
/**
 * Oracle for S4-F5 (markdown pipe XSS): proves the pure sanitizeMarkdown()
 * neutralizes XSS vectors while preserving legitimate markdown rendering.
 *
 * Bundles the TypeScript module with esbuild (so the test runs the real
 * shipped code, not a copy), executes it against a jsdom window, and asserts
 * on the sanitized output. Also structurally verifies the pipe delegates to
 * the sanitizer and the hand-rolled escaper is gone.
 *
 * Run: cd frontend && node scripts/test-markdown-sanitize.mjs
 */
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // frontend/
const entry = path.join(root, 'src/app/shared/markdown-sanitizer.ts');
const outfile = path.join('/tmp', `md-sanitize-bundle-${process.pid}.mjs`);

await build({
  entryPoints: [entry],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  outfile,
  logLevel: 'silent',
});

// dompurify binds to the global window at import time — provide one first.
const dom = new JSDOM('<!doctype html><html><body></body></html>');
globalThis.window = dom.window;
globalThis.document = dom.window.document;

const { sanitizeMarkdown } = await import(outfile);

let failures = 0;
function check(name, cond, actual) {
  if (cond) {
    console.log(`  PASS  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL  ${name}\n        got: ${String(actual).slice(0, 200)}`);
  }
}

// --- XSS vectors must be neutralized ---
const img = sanitizeMarkdown('hello <img src=x onerror=alert(1)> world');
check('img onerror handler stripped', !/onerror/i.test(img), img);

const script = sanitizeMarkdown('<script>alert(1)</script>ok');
check('script tag stripped, text kept', !/<script/i.test(script) && script.includes('ok'), script);

const jsHref = sanitizeMarkdown('[click](javascript:alert(1))');
check('javascript: href neutralized', !/javascript:/i.test(jsHref), jsHref);

const svg = sanitizeMarkdown('<svg onload=alert(1)></svg>');
check('svg onload stripped', !/onload/i.test(svg), svg);

const iframe = sanitizeMarkdown('<iframe src="https://evil.example"></iframe>');
check('iframe stripped', !/<iframe/i.test(iframe), iframe);

// --- legitimate markdown must still render with the md-* classes CSS expects ---
const legit = sanitizeMarkdown('## Title\n\n**bold** and `code` and [link](https://example.com)\n\n- item');
check('heading carries md-h2 class', legit.includes('md-h2'), legit);
check('bold renders', legit.includes('<strong>bold</strong>'), legit);
check('inline code carries md-inline-code', legit.includes('md-inline-code'), legit);
check('link carries md-link + noopener', legit.includes('md-link') && /noopener/.test(legit), legit);
check('list carries md-ul', legit.includes('md-ul'), legit);

const empty = sanitizeMarkdown('');
check('empty input yields empty output', empty === '', JSON.stringify(empty));

// --- structural: pipe must delegate; hand-rolled escaper must be gone ---
const pipeSrc = readFileSync(path.join(root, 'src/app/shared/markdown.pipe.ts'), 'utf8');
check('pipe imports sanitizeMarkdown', pipeSrc.includes('sanitizeMarkdown'), 'markdown.pipe.ts');
check('hand-rolled escapeHtml deleted', !pipeSrc.includes('escapeHtml'), 'markdown.pipe.ts');

if (failures) {
  console.error(`\n${failures} check(s) FAILED`);
  process.exit(1);
}
console.log('\nAll checks passed');
