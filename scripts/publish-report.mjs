// Publishes the last run's Playwright HTML report (with every test's DOM trace) to Surge and writes the link to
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
import { existsSync, writeFileSync } from 'node:fs';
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

const pad = (n) => String(n).padStart(2, '0');
const now = new Date();
const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
const prefix = (process.env.SURGE_PREFIX || 'ems-qa').toLowerCase().replace(/[^a-z0-9-]/g, '-');
// On Jenkins: jenkins-<build number>-ems-qa.surge.sh. Locally: local-<date-time>-<random>-ems-qa.surge.sh.
const domain = process.env.BUILD_NUMBER
  ? `jenkins-${process.env.BUILD_NUMBER}-${prefix}.surge.sh`
  : `local-${stamp}-${randomBytes(3).toString('hex')}-${prefix}.surge.sh`;

console.log(`Publishing ${reportDir} to https://${domain}`);
const surge = spawnSync('npx', ['surge', '--project', reportDir, '--domain', domain], {
  cwd: root,
  stdio: ['ignore', 'inherit', 'inherit'],
  shell: process.platform === 'win32',
});
if (surge.status !== 0) {
  console.error(`Surge publish failed (exit ${surge.status}).`);
  process.exit(surge.status ?? 1);
}

const url = `https://${domain}`;
writeFileSync(path.join(root, 'reports', 'published.json'), JSON.stringify({ url, publishedAt: now.toISOString() }, null, 2));
console.log(`Report published: ${url}`);
