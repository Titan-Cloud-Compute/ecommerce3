#!/usr/bin/env node
/**
 * Oracle: verify the gear SVG appears AFTER the label text in sidebar.template.ts,
 * and that no forbidden CSS tricks are used in sidebar.component.ts.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');

const templatePath = path.join(repoRoot, 'frontend/src/app/shared/layout/sidebar.template.ts');
const componentPath = path.join(repoRoot, 'frontend/src/app/shared/layout/sidebar.component.ts');

let failures = 0;

function fail(msg) {
  console.error('FAIL:', msg);
  failures++;
}

function pass(msg) {
  console.log('PASS:', msg);
}

// ── 1. Template: extract the button block ──────────────────────────────────

const templateSrc = fs.readFileSync(templatePath, 'utf8');

// Find the settings-link button block
const btnStart = templateSrc.indexOf('<button class="settings-link"');
if (btnStart === -1) {
  fail('Could not find <button class="settings-link"> in template');
  process.exit(1);
}

const btnEnd = templateSrc.indexOf('</button>', btnStart);
if (btnEnd === -1) {
  fail('Could not find closing </button> for settings-link');
  process.exit(1);
}

const btnBlock = templateSrc.slice(btnStart, btnEnd + '</button>'.length);

const svgIdx = btnBlock.indexOf('<svg');
const labelIdx = btnBlock.indexOf('{{');

if (svgIdx === -1) {
  fail('No <svg> found inside settings-link button block');
} else if (labelIdx === -1) {
  fail('No {{ interpolation found inside settings-link button block');
} else if (svgIdx > labelIdx) {
  pass('SVG appears after label interpolation in source order');
} else {
  fail(`SVG (pos ${svgIdx}) appears BEFORE label interpolation (pos ${labelIdx}) — must be after`);
}

// ── 2. Component CSS: check for forbidden patterns & required rule ─────────

const componentSrc = fs.readFileSync(componentPath, 'utf8');

// Extract all .settings-link* CSS blocks
const cssBlocks = [];
const cssRe = /\.settings-link[^{]*\{([^}]*)\}/g;
let m;
while ((m = cssRe.exec(componentSrc)) !== null) {
  cssBlocks.push({ selector: m[0].split('{')[0].trim(), body: m[1] });
}

if (cssBlocks.length === 0) {
  fail('No .settings-link CSS blocks found in sidebar.component.ts');
}

for (const block of cssBlocks) {
  // Use negative lookbehind to avoid matching "border:", "border-radius:", etc.
  if (/(?<![a-zA-Z-])order\s*:/.test(block.body)) {
    fail(`Forbidden "order:" found in CSS block: ${block.selector}`);
  }
  if (/row-reverse/.test(block.body)) {
    fail(`Forbidden "row-reverse" found in CSS block: ${block.selector}`);
  }
  if (/position\s*:\s*absolute/.test(block.body)) {
    fail(`Forbidden "position: absolute" found in CSS block: ${block.selector}`);
  }
}

// Check that .settings-link svg has flex-shrink: 0
const svgBlock = cssBlocks.find(b => /\.settings-link\s+svg/.test(b.selector) || /\.settings-link svg/.test(b.selector));
if (!svgBlock) {
  fail('No .settings-link svg CSS block found — must add flex-shrink: 0');
} else if (!/flex-shrink\s*:\s*0/.test(svgBlock.body)) {
  fail('.settings-link svg block found but missing "flex-shrink: 0"');
} else {
  pass('.settings-link svg has flex-shrink: 0');
}

if (failures === 0) {
  console.log('\nAll checks PASSED.');
  process.exit(0);
} else {
  console.error(`\n${failures} check(s) FAILED.`);
  process.exit(1);
}
