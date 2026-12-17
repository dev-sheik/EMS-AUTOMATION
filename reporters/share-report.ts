import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import type { Reporter } from '@playwright/test/reporter';

const note = (text: string) => process.stdout.write('[share-report] ' + text + '\n');

/**
 * Shares every run automatically once it is over: publishes the HTML report (with each test's video) to Surge, then
 * emails the summary and the link. Listed last in playwright.config.ts and run in onExit, so the HTML and JSON
 * reports are already written.
 *
 * - Publishing needs SURGE_LOGIN and SURGE_TOKEN; the email needs SMTP_USER, SMTP_PASS and REPORT_TO (all in .env,
 *   which config/index.ts loads). A step whose settings are missing is skipped with a note.
 * - REPORT_SHARE=false turns both off (e.g. while debugging one test).
 * - A sharing problem is reported but never changes the test result.
 */
export default class ShareReportReporter implements Reporter {
  private ran = 0;

  onTestEnd(): void {
    this.ran++;
  }


  async onExit(): Promise<void> {
    if (process.env.REPORT_SHARE === 'false' || this.ran === 0) return;
    const root = path.resolve(__dirname, '..');
    const run = (script: string) => spawnSync(process.execPath, [path.join(root, 'scripts', script)], { cwd: root, stdio: 'inherit', env: process.env }).status === 0;

    // An old link must never be mailed with this run's results.
    rmSync(path.join(root, 'reports', 'published.json'), { force: true });

    if (process.env.SURGE_LOGIN && process.env.SURGE_TOKEN) {
      if (!run('publish-report.mjs')) note('Publishing the report to Surge failed (see above).');
    } else {
      note('Report not published: SURGE_LOGIN / SURGE_TOKEN are not set in .env.');
    }

    if (process.env.SMTP_USER && process.env.SMTP_PASS && process.env.REPORT_TO) {
      if (!run('send-report-email.mjs')) note('Sending the report email failed (see above).');
    } else {
      note('Report not emailed: SMTP_USER / SMTP_PASS / REPORT_TO are not set in .env.');
    }
  }
}
