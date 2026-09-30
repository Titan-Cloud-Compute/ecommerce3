#!/usr/bin/env node
/**
 * Oracle: chat table cells keep whole words and a too-wide table scrolls
 * inside the bubble at a 390px viewport.
 *
 * Assertions:
 *   1. (text) Every CSS rule targeting table/th/td/.md-table-scroll contains ::ng-deep
 *   2. No word inside any th/td spans two lines (measured with Range.getClientRects)
 *   3. The message bubble itself does not overflow (scrollWidth − clientWidth === 0)
 *   4. The md-table-scroll wrapper IS horizontally scrollable (proves the table is
 *      wider than the bubble — words are whole, not compressed to fit)
 *   5. A long-URL paragraph does not overflow the bubble
 *
 * Run: cd frontend && node scripts/test-chat-table-wordwrap.mjs
 */

import { build } from 'esbuild';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // frontend/
const outfile = path.join('/tmp', `md-sanitizer-ww-${process.pid}.mjs`);

// ------------------------------------------------------------------
// 1. Bundle the real sanitizer so the markup under test is the real
//    pipeline output, not a synthetic string.
// ------------------------------------------------------------------
await build({
  entryPoints: [path.join(root, 'src/app/shared/markdown-sanitizer.ts')],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  outfile,
  logLevel: 'silent',
});

// DOMPurify binds to the global window at import time — provide one first.
const { JSDOM } = await import('jsdom');
const dom = new JSDOM('<!doctype html><html><body></body></html>');
globalThis.window = dom.window;
globalThis.document = dom.window.document;

const { sanitizeMarkdown } = await import(outfile);

let failures = 0;
function check(name, cond, detail = '') {
  if (cond) {
    console.log(`  PASS  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL  ${name}${detail ? `\n        ${String(detail).slice(0, 300)}` : ''}`);
  }
}

// ------------------------------------------------------------------
// 2. CSS text assertion — every rule whose selector names a
//    markdown-generated table element must be scoped with ::ng-deep.
// ------------------------------------------------------------------
const cssPath = path.join(root, 'src/app/chat/message-list.component.css');
const cssText = readFileSync(cssPath, 'utf8');

// Match top-level rule blocks (selector + { … }).  @-rules that wrap rule
// blocks (e.g. @media) are handled by the inner loop below.
const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
let m;
const badSelectors = [];
while ((m = ruleRe.exec(cssText)) !== null) {
  const selector = m[1].trim();
  // Skip @-rule openers (e.g. "@keyframes typing {"), animation steps, etc.
  if (selector.startsWith('@')) continue;
  // Does this selector target a table-related markdown element?
  if (/\b(table|th|td)\b|\.md-table-scroll/.test(selector)) {
    if (!selector.includes('::ng-deep')) {
      badSelectors.push(selector);
    }
  }
}
check(
  'all table/th/td/.md-table-scroll selectors contain ::ng-deep',
  badSelectors.length === 0,
  badSelectors.join(' | '),
);

// ------------------------------------------------------------------
// 3. Generate real sanitizer output for the five-column test table.
// ------------------------------------------------------------------
const tableMarkdown = [
  '| Company | Processing | Certification | Manufacturing | Distribution |',
  '|---------|------------|---------------|---------------|--------------|',
  '| Alpha Corp | Active | ISO 9001 | North Plant | Zone 1 |',
  '| Beta Industries | Pending | ISO 14001 | South Plant | Zone 2 |',
  '| Gamma Ltd | Complete | ISO 45001 | East Plant | Zone 3 |',
].join('\n');

const sanitizedTable = sanitizeMarkdown(tableMarkdown);

const longUrlMd =
  'Check https://www.example.com/very/long/path/that/exceeds/the/bubble/width' +
  '/without/overflowing/the/message/box for details.';
const sanitizedUrl = sanitizeMarkdown(longUrlMd);

// ------------------------------------------------------------------
// 4. Find the headless_shell binary by scanning PLAYWRIGHT_BROWSERS_PATH.
// ------------------------------------------------------------------
const browsersRoot = process.env.PLAYWRIGHT_BROWSERS_PATH || '/ms-playwright';
let executablePath = null;
if (existsSync(browsersRoot)) {
  for (const entry of readdirSync(browsersRoot)) {
    if (entry.startsWith('chromium_headless_shell-')) {
      const candidate = path.join(browsersRoot, entry, 'chrome-linux', 'headless_shell');
      if (existsSync(candidate)) {
        executablePath = candidate; // keep scanning; last found = highest rev
      }
    }
  }
}
if (!executablePath) {
  throw new Error(
    `No headless_shell binary found under ${browsersRoot}. ` +
      'Set PLAYWRIGHT_BROWSERS_PATH to the directory that contains chromium_headless_shell-* folders.',
  );
}
console.log(`  INFO  browser: ${executablePath}`);

// playwright-core ships alongside the Python playwright package.
const pwCorePath =
  '/usr/local/lib/python3.11/dist-packages/playwright/driver/package/index.mjs';
const { chromium } = await import(pwCorePath);

// ------------------------------------------------------------------
// 5. Strip ::ng-deep (Angular removes it at compile time; the real
//    browser never sees it).
// ------------------------------------------------------------------
const browserCss = cssText.replace(/::ng-deep\s*/g, ' ');

// ------------------------------------------------------------------
// 6. Launch browser, build the real DOM hierarchy, and measure.
// ------------------------------------------------------------------
const browser = await chromium.launch({ executablePath, headless: true });
const context = await browser.newContext();
const page = await context.newPage();
await page.setViewportSize({ width: 390, height: 800 });

await page.setContent(`<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; padding: 8px; font-family: sans-serif; font-size: 15px; line-height: 1.6; }
  .message-list { display: flex; flex-direction: column; gap: 1rem; }
${browserCss}
</style>
</head>
<body>
<div class="message-list">
  <div class="message assistant">
    <div class="message-avatar" style="width:32px;height:32px;flex-shrink:0;background:#ccc;border-radius:8px;"></div>
    <div class="message-content" style="flex:1;min-width:0;">
      <div class="message-text" id="bubble-table">
        <div class="lang-body">${sanitizedTable}</div>
      </div>
    </div>
  </div>
  <div class="message assistant" style="margin-top:1rem;">
    <div class="message-avatar" style="width:32px;height:32px;flex-shrink:0;background:#ccc;border-radius:8px;"></div>
    <div class="message-content" style="flex:1;min-width:0;">
      <div class="message-text" id="bubble-url">
        <div class="lang-body">${sanitizedUrl}</div>
      </div>
    </div>
  </div>
</div>
</body>
</html>`);

// ------------------------------------------------------------------
// 7. Measure inside the page.
// ------------------------------------------------------------------
const results = await page.evaluate(() => {
  const out = {
    splitWords: [],
    bubbleOverflow: 0,
    wrapperScrollWidth: 0,
    wrapperClientWidth: 0,
    urlOverflow: 0,
  };

  const bubble = document.getElementById('bubble-table');

  // --- Check each word in every th/td ---
  const cells = Array.from(bubble.querySelectorAll('th, td'));
  for (const cell of cells) {
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    let textNode;
    while ((textNode = walker.nextNode())) {
      const text = textNode.textContent || '';
      // Walk every whitespace-delimited token
      const wordRe = /\S+/g;
      let wm;
      while ((wm = wordRe.exec(text)) !== null) {
        const word = wm[0];
        const idx = wm.index;
        const range = document.createRange();
        range.setStart(textNode, idx);
        range.setEnd(textNode, idx + word.length);
        const rects = Array.from(range.getClientRects());
        if (rects.length > 1) {
          const tops = rects.map((r) => Math.round(r.top));
          if (new Set(tops).size > 1) {
            out.splitWords.push(word);
          }
        }
      }
    }
  }

  // --- Bubble must not overflow ---
  out.bubbleOverflow = bubble.scrollWidth - bubble.clientWidth;

  // --- Scroll wrapper must be horizontally scrollable ---
  const wrapper = bubble.querySelector('.md-table-scroll');
  if (wrapper) {
    out.wrapperScrollWidth = wrapper.scrollWidth;
    out.wrapperClientWidth = wrapper.clientWidth;
  }

  // --- Long-URL paragraph must not overflow the bubble ---
  const urlBubble = document.getElementById('bubble-url');
  out.urlOverflow = urlBubble.scrollWidth - urlBubble.clientWidth;

  return out;
});

await browser.close();

check(
  'no words split across lines inside th/td',
  results.splitWords.length === 0,
  `split: ${results.splitWords.join(', ')}`,
);
check(
  'bubble does not overflow (scrollWidth − clientWidth === 0)',
  results.bubbleOverflow === 0,
  `overflow: ${results.bubbleOverflow}px`,
);
check(
  'md-table-scroll wrapper is horizontally scrollable',
  results.wrapperScrollWidth > results.wrapperClientWidth,
  `scrollWidth=${results.wrapperScrollWidth} clientWidth=${results.wrapperClientWidth}`,
);
check(
  'long-URL paragraph does not overflow bubble',
  results.urlOverflow === 0,
  `url bubble overflow: ${results.urlOverflow}px`,
);

if (failures) {
  console.error(`\n${failures} check(s) FAILED`);
  process.exit(1);
}
console.log('\nAll checks passed');
