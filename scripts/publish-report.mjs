// Publishes the last run's Playwright HTML report (with every test's video) to Surge and writes the link to
// reports/published.json for the email step.
//
// Needs in .env (or the environment): SURGE_LOGIN (the Surge account's email) and SURGE_TOKEN (from `npx surge token`).
// Optional: SURGE_PREFIX (default "ems-run").
//
// Each run gets its own hard-to-guess address. Anyone who has the link can open it (Surge's free plan has no
// password), so share it only with the team. Old reports stay up until `npx surge teardown <domain>`.
import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reportDir = path.join(root, 'reports', 'playwright-report');

if (!process.env.SURGE_LOGIN || !process.env.SURGE_TOKEN) {
  console.error('SURGE_LOGIN and SURGE_TOKEN must be set (in .env). Run `npx surge login`, then `npx surge token`.');
  process.exit(1);
}
if (!existsSync(path.join(reportDir, 'index.html'))) {
  console.error(`No report at ${reportDir}. Run the tests first.`);
  process.exit(1);
}

// What goes public is a copy of the report WITHOUT trace files (.zip): a trace records every network call of the run,
// including the sign-in, and the published site is open to anyone with the link. Videos and screenshots stay.
const siteDir = path.join(root, 'reports', 'surge-site');
rmSync(siteDir, { recursive: true, force: true });
cpSync(reportDir, siteDir, { recursive: true, filter: (src) => !src.toLowerCase().endsWith('.zip') });

// Last guard: never publish when a secret of this machine shows up in the results or in any text file of the site
// (e.g. a step named after a typed password). Refusing is better than a leak.
// A password that is also a login name (e.g. admin/admin) cannot be told apart from the login, which reports show on
// purpose ("Signed in as admin"), so it is not searched for.
const logins = new Set([process.env.ADMIN_LOGIN || 'admin', process.env.ADMIN_LOGIN_DEV].filter(Boolean));
const secrets = ['ADMIN_PASSWORD', 'ADMIN_PASSWORD_DEV', 'SURGE_TOKEN', 'SMTP_PASS']
  .map((k) => process.env[k])
  .filter((v) => v && v.length >= 4 && !logins.has(v));
const textFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return textFiles(p);
    return /\.(html|js|json|txt|md|css|xml)$/i.test(e.name) ? [p] : [];
  });
const resultsFile = path.join(root, 'reports', 'results.json');
const checked = [...textFiles(siteDir), ...(existsSync(resultsFile) ? [resultsFile] : [])];
const leaks = checked.filter((f) => {
  const text = readFileSync(f, 'utf8');
  return secrets.some((s) => text.includes(s));
});
if (leaks.length) {
  console.error('NOT published: a secret from .env appears in these report files:');
  for (const f of leaks) console.error(`  ${path.relative(root, f)}`);
  rmSync(siteDir, { recursive: true, force: true });
  process.exit(1);
}

const pad = (n) => String(n).padStart(2, '0');
const now = new Date();
const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
const prefix = (process.env.SURGE_PREFIX || 'ems-qa').toLowerCase().replace(/[^a-z0-9-]/g, '-');
// On Jenkins: jenkins-<build number>-ems-qa.surge.sh. Locally: local-<date-time>-<random>-ems-qa.surge.sh.
const domain = process.env.BUILD_NUMBER
  ? `jenkins-${process.env.BUILD_NUMBER}-${prefix}.surge.sh`
  : `local-${stamp}-${randomBytes(3).toString('hex')}-${prefix}.surge.sh`;

console.log(`Publishing ${siteDir} to https://${domain}`);
// Surge's own CLI is run with node directly, never through a shell: a shell splits the project path at its spaces
// ("ems automation"), and Surge then publishes the wrong folder.
const surgeCli = path.join(root, 'node_modules', 'surge', 'bin', 'surge');
const surge = spawnSync(process.execPath, [surgeCli, siteDir, domain], {
  cwd: siteDir,
  stdio: ['ignore', 'inherit', 'inherit'],
  shell: false,
});
if (surge.status !== 0) {
  console.error(`Surge publish failed (exit ${surge.status}).`);
  process.exit(surge.status ?? 1);
}

const url = `https://${domain}`;
writeFileSync(path.join(root, 'reports', 'published.json'), JSON.stringify({ url, publishedAt: now.toISOString() }, null, 2));
console.log(`Report published: ${url}`);
