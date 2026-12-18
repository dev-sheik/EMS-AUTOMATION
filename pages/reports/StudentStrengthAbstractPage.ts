import { Download, Locator, Page, expect } from '@playwright/test';
import { type StrengthLine, strengthCycleLabel } from '../../test-data/reports/student-strength.data';
import type { ExamCycleData } from '../../test-data/setup/exam-settings.data';
import { BasePage } from '../BasePage';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Student Strength Abstract (RP-01): the students on the saved nominal rolls of the chosen exam cycle, by programme and
 * batch, with male, female and total counts. A report only: it follows the cycle picker, there is nothing to save.
 * The PDF button opens the browser print dialog, so it is never clicked.
 */
export class StudentStrengthAbstractPage extends BasePage {
  readonly path = '/reports/student-strength-abstract';

  readonly cycleSelect: Locator;
  readonly excelButton: Locator;
  readonly pdfButton: Locator;
  readonly heading: Locator;
  readonly table: Locator;

  constructor(page: Page) {
    super(page);
    this.cycleSelect = page.locator('#sr-cycle');
    this.excelButton = page.getByRole('button', { name: 'Excel', exact: true });
    this.pdfButton = page.getByRole('button', { name: 'PDF', exact: true });
    this.heading = page.getByRole('heading', { level: 2, name: /^Students strength · / });
    this.table = page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Degree / Branch', exact: true }) });
  }

  /** A fresh visit: the cycles and the current cycle's report arrive in one call. */
  async open(): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/student-strength/screen'));
    await this.goto();
    await screen;
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  /** The option of a cycle (its label gains " (current)" while it is the current cycle). */
  cycleOption(cycle: Pick<ExamCycleData, 'year' | 'semester' | 'term'>): Locator {
    return this.cycleSelect.locator('option', { hasText: new RegExp(`^${escape(strengthCycleLabel(cycle))}( \\(current\\))?$`) });
  }

  /** Shows a cycle's report and waits until it is on screen (a report, or the "no students" text). */
  async showCycle(cycle: Pick<ExamCycleData, 'year' | 'semester' | 'term'>): Promise<void> {
    const option = this.cycleOption(cycle);
    await expect(option, `cycle ${strengthCycleLabel(cycle)} must be offered`).toHaveCount(1);
    const value = (await option.getAttribute('value')) as string;
    if ((await this.cycleSelect.inputValue()) !== value) await this.cycleSelect.selectOption(value);
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  async openCycle(cycle: Pick<ExamCycleData, 'year' | 'semester' | 'term'>): Promise<void> {
    await this.open();
    await this.showCycle(cycle);
  }

  /** The lines of the report (the header and the "Total" line left out). */
  get lines(): Locator {
    return this.table.getByRole('row').filter({ has: this.page.getByRole('cell') }).filter({ hasNot: this.page.getByRole('cell', { name: 'Total', exact: true }) });
  }

  get totalLine(): Locator {
    return this.table.getByRole('row').filter({ has: this.page.getByRole('cell', { name: 'Total', exact: true }) });
  }

  /** A branch and batch's line: the "Degree / Branch" text ends with the branch name, the batch is its own column. */
  lineOf(line: Pick<StrengthLine, 'branchName' | 'batchYear'>): Locator {
    return this.lines
      .filter({ has: this.page.getByRole('cell', { name: new RegExp(`(^|› )${escape(line.branchName)}$`) }) })
      .filter({ has: this.page.getByRole('cell', { name: String(line.batchYear), exact: true }) });
  }

  /** A line's counts: M, F and TOT (the "Not stated" column shows only when some student has no gender). */
  async expectLine(line: StrengthLine): Promise<void> {
    const row = this.lineOf(line);
    await expect(row, `${line.branchName} ${line.batchYear} must be listed once`).toHaveCount(1);
    const cells = row.getByRole('cell');
    await expect(cells.nth(2)).toHaveText(String(line.batchYear));
    await expect(cells.nth(3), `${line.branch}: male`).toHaveText(String(line.male));
    await expect(cells.nth(4), `${line.branch}: female`).toHaveText(String(line.female));
    await expect(cells.last(), `${line.branch}: total`).toHaveText(String(line.total));
  }

  /** Reads every line's numbers (M, F, TOT) and the Total line, to check that the totals add up. */
  async readCounts(): Promise<{ lines: number[][]; total: number[] }> {
    const numbers = async (row: Locator, from: number) => (await row.getByRole('cell').allTextContents()).slice(from).map((t) => Number(t.trim()));
    const lines: number[][] = [];
    for (const row of await this.lines.all()) lines.push(await numbers(row, 3));
    return { lines, total: await numbers(this.totalLine, 1) };
  }

  async exportExcel(): Promise<Download> {
    const download = this.page.waitForEvent('download');
    await this.excelButton.click();
    return download;
  }

  /**
   * A report has nothing to create: the cycle's report (built from its saved nominal rolls) must show every expected
   * line, and the Total line must add them up.
   */
  async verifyCycle(cycle: Pick<ExamCycleData, 'year' | 'semester' | 'term' | 'name'>, expected: readonly StrengthLine[]): Promise<Record<string, 'verified'>> {
    await this.openCycle(cycle);
    await expect(this.heading).toContainText(strengthCycleLabel(cycle));
    for (const line of expected) await this.expectLine(line);
    const { lines, total } = await this.readCounts();
    const sum = (i: number) => lines.reduce((n, l) => n + (l[i] ?? 0), 0);
    expect(total, `the Total line of ${cycle.name} adds up its lines`).toEqual(total.map((_, i) => sum(i)));
    return { [`${cycle.name} strength`]: 'verified' };
  }
}
