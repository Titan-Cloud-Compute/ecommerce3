// Static oracle for the login screen after the blue brand panel moved to
// /about: #/login is the sign-in form plus one short link out.
//
// Run: cd frontend && node scripts/test-login-form-only.mjs
import { readFileSync } from 'node:fs';

const results = [];
function check(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const ts = read('src/app/login/login.component.ts');
const css = read('src/app/login/login.component.css');

// 1) The flagged panel and its copy are gone from the login component.
check('no .brand-panel markup', !/class="brand-panel"/.test(ts));
check('no h1.brand-title', !/class="brand-title"/.test(ts));
check('no .brand-eyebrow / .brand-tagline', !/brand-eyebrow|brand-tagline/.test(ts));
check('no .journey-item list', !/journey-item/.test(ts));
check('journey data removed from LoginComponent', !/readonly journey\s*=/.test(ts));
check('brand/journey CSS rules removed',
  !/^\.brand-(panel|content|title|eyebrow|tagline)\s*\{/m.test(css) &&
  !/^\.journey[-\w]*\s*\{/m.test(css));

// 2) One short link out to the new about page.
const aboutLinks = (ts.match(/routerLink="\/about"/g) || []).length;
check('exactly one link to /about', aboutLinks === 1, `${aboutLinks} found`);

// 3) The sign-in form itself is intact.
check('email field present', /id="email"/.test(ts));
check('password field present', /id="password"/.test(ts));
check('submit button present', /type="submit"/.test(ts));
check('signup link kept', /routerLink="\/signup"/.test(ts));
check('language toggle kept', /class="lang-toggle"/.test(ts));
check('sticky footer still mounted', /<app-sticky-footer>/.test(ts));

const failed = results.filter((r) => !r.pass);
console.log(`\n=== ${results.length - failed.length}/${results.length} passed ===`);
process.exit(failed.length ? 1 : 0);
