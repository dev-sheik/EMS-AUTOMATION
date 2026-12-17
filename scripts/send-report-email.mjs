// Emails the last run's summary (from reports/results.json) and the published report link (reports/published.json).
//
// Needs in .env (or the environment):
//   SMTP_USER  the sending account (e.g. a Gmail address)
//   SMTP_PASS  its app password (Gmail: myaccount.google.com/apppasswords, needs 2-Step Verification), never the
//              normal account password
//   REPORT_TO  recipients, comma-separated
// Optional: SMTP_HOST (default smtp.gmail.com), SMTP_PORT (default 465, SSL).
import 'dotenv/config';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const resultsFile = path.join(root, 'reports', 'results.json');
const publishedFile = path.join(root, 'reports', 'published.json');

const { SMTP_USER, SMTP_PASS, REPORT_TO } = process.env;
if (!SMTP_USER || !SMTP_PASS || !REPORT_TO) {
  console.error('SMTP_USER, SMTP_PASS and REPORT_TO must be set (in .env) to send the report email.');
  process.exit(1);
}
if (!existsSync(resultsFile)) {
  console.error(`No ${resultsFile}. Run the tests first.`);
  process.exit(1);
}

const results = JSON.parse(readFileSync(resultsFile, 'utf8'));
const stats = results.stats ?? {};
const passed = stats.expected ?? 0;
const failed = stats.unexpected ?? 0;
const flaky = stats.flaky ?? 0;
const skipped = stats.skipped ?? 0;
const minutes = Math.round((stats.duration ?? 0) / 60000);
const link = existsSync(publishedFile) ? JSON.parse(readFileSync(publishedFile, 'utf8')).url : null;

// The failed tests' titles and first error line, so the email says what broke without opening the report.
const failures = [];
const walk = (suite, trail) => {
  for (const spec of suite.specs ?? []) {
    for (const t of spec.tests ?? []) {
      const last = t.results?.[t.results.length - 1];
      if (t.status === 'unexpected') {
        const error = (last?.error?.message ?? '').replace(/\u001b\[[0-9;]*m/g, '').split('\n')[0];
        failures.push({ title: [...trail, spec.title].filter(Boolean).join(' › '), error });
      }
    }
  }
  for (const child of suite.suites ?? []) walk(child, [...trail, child.title]);
};
for (const suite of results.suites ?? []) walk(suite, [suite.title]);

const verdict = failed > 0 ? 'FAILURE' : 'SUCCESS';
const env = process.env.EMS_BASE_URL || 'http://localhost:5173';
const run = process.env.BUILD_NUMBER ? ` - Jenkins #${process.env.BUILD_NUMBER}` : '';
const subject = `EMS Playwright QA Run ${verdict}${run}: ${passed} passed, ${failed} failed, ${skipped} skipped`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const html = `
<p><b>EMS automation run: ${verdict}</b></p>
<table cellpadding="4" style="border-collapse:collapse">
  <tr><td>Passed</td><td><b>${passed}</b></td></tr>
  <tr><td>Failed</td><td><b>${failed}</b></td></tr>
  <tr><td>Flaky</td><td>${flaky}</td></tr>
  <tr><td>Skipped</td><td>${skipped}</td></tr>
  <tr><td>Duration</td><td>${minutes} min</td></tr>
  <tr><td>App under test</td><td>${esc(env)}</td></tr>
</table>
${link ? `<p>Full report with a video of every test (open a test, then "Videos"):<br><a href="${link}">${link}</a></p>` : '<p>(The report was not published, so there is no link.)</p>'}
${failures.length ? `<p><b>Failed tests</b></p><ul>${failures.map((f) => `<li>${esc(f.title)}<br><small>${esc(f.error)}</small></li>`).join('')}</ul>` : ''}
`;

const port = Number(process.env.SMTP_PORT || 465);
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port,
  secure: port === 465,
  auth: { user: SMTP_USER, pass: SMTP_PASS },
});

try {
  await transporter.sendMail({
    from: SMTP_USER,
    to: REPORT_TO,
    subject,
    html,
    attachments: existsSync(path.join(root, 'reports', 'junit.xml')) ? [{ filename: 'junit.xml', path: path.join(root, 'reports', 'junit.xml') }] : [],
  });
} catch (error) {
  // A refused sign-in is the usual first problem: say what to do instead of printing a stack trace.
  if (error?.code === 'EAUTH') {
    console.error(
      `Email NOT sent: the mail server refused the sign-in for ${SMTP_USER} (${error.responseCode ?? 'EAUTH'}).\n` +
        'For Gmail, SMTP_PASS must be a 16-letter App Password (myaccount.google.com/apppasswords, needs 2-Step\n' +
        'Verification), typed without spaces. The normal account password is always refused.',
    );
  } else {
    console.error(`Email NOT sent: ${error?.message ?? error}`);
  }
  process.exit(1);
}
console.log(`Report email sent to ${REPORT_TO}: ${subject}`);
