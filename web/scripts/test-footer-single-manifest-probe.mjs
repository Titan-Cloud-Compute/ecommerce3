// Static oracle for the manifest-reconciliation (3.1b) single-manifest e2e probe.
//
// Checks (source-level, no browser):
//   1. StickyFooterComponent renders <span data-probe="single-manifest-e2e"> as
//      the LAST child of <footer class="sticky-footer">.
//   2. The span's text is exactly "probe" and it is aria-hidden.
//   3. The component styles define the visually-hidden .probe-hidden rule
//      (absolute, 1x1, overflow hidden, clipped) so nothing shifts visually.
//   4. The visible Privacy · Terms row is untouched (two footer links remain).
//
// Run: node frontend/scripts/test-footer-single-manifest-probe.mjs
import { readFileSync } from 'node:fs';

const results = [];
function check(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const src = read('src/app/shared/sticky-footer.component.ts');

const footerStart = src.indexOf('<footer class="sticky-footer">');
const footerEnd = src.indexOf('</footer>');
check('sticky footer template block found', footerStart >= 0 && footerEnd > footerStart);
const footer = src.slice(footerStart, footerEnd);

const probeRe = /<span\s+data-probe="single-manifest-e2e"[^>]*>probe<\/span>/;
check('probe span present with exact text "probe"', probeRe.test(footer));
check('probe span is aria-hidden', /<span\s+data-probe="single-manifest-e2e"[^>]*aria-hidden="true"[^>]*>/.test(footer));
check('probe span carries the .probe-hidden class', /<span\s+data-probe="single-manifest-e2e"[^>]*class="probe-hidden"[^>]*>/.test(footer));

const probeIdx = footer.search(probeRe);
const contentCloseIdx = footer.lastIndexOf('</div>');
check('probe span is the last child of footer.sticky-footer',
  probeIdx > contentCloseIdx && footer.slice(probeIdx).replace(probeRe, '').trim() === '',
  `probe=${probeIdx} lastDivClose=${contentCloseIdx}`);

const styleStart = src.indexOf('.probe-hidden');
check('.probe-hidden style rule defined', styleStart >= 0);
const rule = styleStart >= 0 ? src.slice(styleStart, src.indexOf('}', styleStart)) : '';
check('.probe-hidden is position: absolute', /position:\s*absolute/.test(rule));
check('.probe-hidden is 1px wide', /width:\s*1px/.test(rule));
check('.probe-hidden is 1px tall', /height:\s*1px/.test(rule));
check('.probe-hidden hides overflow', /overflow:\s*hidden/.test(rule));
check('.probe-hidden is clipped', /clip:\s*rect\(/.test(rule));

const linkCount = (footer.match(/<a\s[^>]*class="footer-link"/g) || []).length;
check('visible Privacy · Terms row still renders both links', linkCount === 2, `links=${linkCount}`);
check('divider still present', /class="divider"/.test(footer));

const failed = results.filter((r) => !r.pass);
console.log(`\n=== ${results.length - failed.length}/${results.length} passed ===`);
process.exit(failed.length ? 1 : 0);
