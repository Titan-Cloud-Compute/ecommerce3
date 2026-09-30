// Static oracle for the public /about page that took over the brand copy and
// product journey from the blue panel on the login screen.
//
// Run: cd frontend && node scripts/test-about-page.mjs
import { readFileSync } from 'node:fs';

const results = [];
function check(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const about = read('src/app/about/about.component.ts');
const routes = read('src/app/app.routes.ts');

check("component selector is 'app-about'", /selector:\s*'app-about'/.test(about));
check('component is standalone', /standalone:\s*true/.test(about));
check('renders h1.brand-title', /<h1 class="brand-title"/.test(about));
check('renders .brand-eyebrow', /class="brand-eyebrow"/.test(about));
check('renders .brand-tagline', /class="brand-tagline"/.test(about));
check('renders .journey-item rows', /class="journey-item"/.test(about));
const steps = (about.match(/key:\s*'/g) || []).length;
check('journey carries all four steps', steps >= 4, `${steps} steps`);
check('links back to the sign-in page', /routerLink="\/login"/.test(about));
check('carries no sign-in form', !/id="email"/.test(about) && !/id="password"/.test(about));

check("route path: 'about' registered", /path:\s*'about'/.test(routes));
check('route loads AboutComponent',
  /about\/about\.component'\)\.then\(m => m\.AboutComponent\)/.test(routes));
const aboutIdx = routes.indexOf("path: 'about'");
const guardedIdx = routes.indexOf('rendersSupportFooterInLayout');
check('about route is public (declared before the guarded layout route)',
  aboutIdx >= 0 && guardedIdx >= 0 && aboutIdx < guardedIdx,
  `about=${aboutIdx} layout=${guardedIdx}`);

const failed = results.filter((r) => !r.pass);
console.log(`\n=== ${results.length - failed.length}/${results.length} passed ===`);
process.exit(failed.length ? 1 : 0);
