import { Locator, Page, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import type { EnsureResult } from './ProgrammesBranchesPage';
import { ExamCycleData, cycleOfSemester } from '../../test-data/setup/exam-settings.data';
import { cycleOptionLabel } from '../../test-data/exam-preparation/exam-applications.data';
import { expectedRoll } from '../../test-data/exam-preparation/nominal-roll.data';
import { batchesInExam } from '../../test-data/setup/batches.data';
import { PUBLICATION_STATUS, publicationDate, publicationRowLabel } from '../../test-data/setup/result-publication.data';

type CycleKey = Pick<ExamCycleData, 'year' | 'semester' | 'term'>;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Result Publication (SU-14): examination years on the left ("N of M published"); on the right every exam cycle of the
 * chosen year with a Published box, a publication date and a status (Live / Scheduled / Not published). All changes
 * of the year are saved together with Update.
 *
 * Publishing a cycle locks its marks, so a semester is published only after all its marks are in (`marksEntered`).
 */
export class ResultPublicationPage extends BasePage {
  readonly path = '/setup/result-publication';

  readonly yearList: Locator;
  readonly updateButton: Locator;
  readonly cancelButton: Locator;
  readonly status: Locator;
  readonly alert: Locator;
  readonly heading: Locator;

  constructor(page: Page) {
    super(page);
    this.yearList = page.getByRole('complementary', { name: 'Examination years', exact: true });
    this.updateButton = page.getByRole('button', { name: 'Update', exact: true });
    this.cancelButton = page.getByRole('button', { name: 'Cancel', exact: true });
    this.status = page.getByRole('status');
    this.alert = page.getByRole('alert');
    this.heading = page.getByText(/^Examination year \d{4}$/);
  }

  /* ---------- navigation ---------- */

  async open(): Promise<void> {
    const loaded = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/result-publications'));
    await this.goto();
    await loaded;
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  /** A year's button on the left: the year in bold, then "1 of 2 published". */
  yearButton(year: number): Locator {
    return this.yearList.getByRole('button').filter({ has: this.page.getByText(String(year), { exact: true }) });
  }

  async showYear(year: number): Promise<void> {
    const button = this.yearButton(year);
    if ((await button.getAttribute('aria-current')) !== 'true') await button.click();
    await expect(button).toHaveAttribute('aria-current', 'true');
    await expect(this.heading).toHaveText(`Examination year ${year}`);
  }

  async openCycle(cycle: CycleKey): Promise<void> {
    await this.open();
    await this.showYear(cycle.year);
  }

  /* ---------- a cycle's row ---------- */

  publishedBox(cycle: CycleKey): Locator {
    return this.page.getByRole('checkbox', { name: `Published: ${publicationRowLabel(cycle)}`, exact: true });
  }

  dateBox(cycle: CycleKey): Locator {
    return this.page.getByLabel(`Publication date: ${publicationRowLabel(cycle)}`, { exact: true });
  }

  row(cycle: CycleKey): Locator {
    return this.page.getByRole('row').filter({ has: this.publishedBox(cycle) });
  }

  /** S.No, Ex. year, Semester, Term, Published, Publication on, Status: the last cell. */
  statusCell(cycle: CycleKey): Locator {
    return this.row(cycle).getByRole('cell').nth(6);
  }

  async expectRow(cycle: CycleKey, published: boolean, date: string, status: string): Promise<void> {
    await expect(this.row(cycle)).toHaveCount(1);
    await expect(this.publishedBox(cycle)).toBeChecked({ checked: published });
    await expect(this.dateBox(cycle)).toHaveValue(date);
    await expect(this.statusCell(cycle)).toHaveText(status);
  }

  /* ---------- actions ---------- */

  async update(): Promise<void> {
    const saved = this.page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/api/result-publications'));
    await this.updateButton.click();
    expect((await saved).ok(), `Update failed: ${await this.alert.allTextContents()}`).toBe(true);
    await expect(this.status).toHaveText('SAVED');
  }

  /** Puts a cycle's publication back to what it was (used after a test that changed it). Does nothing when it already is. */
  async restore(cycle: CycleKey, published: boolean, date: string): Promise<void> {
    await this.openCycle(cycle);
    if ((await this.publishedBox(cycle).isChecked()) === published && (await this.dateBox(cycle).inputValue()) === date) return;
    await this.publishedBox(cycle).setChecked(published);
    await this.dateBox(cycle).fill(date);
    await this.update();
  }

  /* ---------- the real-time gate ---------- */

  /**
   * Whether every mark of an exam's cycle is in: for each student on its rolls (every batch), Individual Mark Entry
   * (Results) lists their papers and none of them is still "Pending". Only reads the screen. Publishing a cycle before
   * this would lock it with marks missing.
   */
  async marksEntered(semesterNo: number): Promise<boolean> {
    const cycle = cycleOfSemester(semesterNo);
    const loaded = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/individual-marks/screen'));
    await this.page.goto('/results/individual-mark-entry');
    await loaded;
    const cycleSelect = this.page.locator('#ie-cycle');
    const option = cycleSelect.locator('option', { hasText: new RegExp(`^${escape(cycleOptionLabel(cycle))}( \\(current\\))?$`) });
    if ((await option.count()) !== 1) return false;
    await cycleSelect.selectOption((await option.getAttribute('value')) as string);

    const section = this.page.getByRole('region', { name: 'Individual mark entry', exact: true });
    const students = batchesInExam(semesterNo).flatMap((batch) => [...expectedRoll('CSE', semesterNo, batch), ...expectedRoll('ECE', semesterNo, batch)]);
    for (const s of students) {
      await this.page.locator('#ie-q').fill(s.registerNo);
      const found = this.page.waitForResponse((r) => r.request().method() === 'GET' && /\/api\/individual-marks\?/.test(r.url()));
      await this.page.getByRole('button', { name: 'GET', exact: true }).click();
      if (!(await found).ok()) return false;
      const rows = section.getByRole('table').getByRole('row').filter({ has: this.page.getByRole('cell') });
      await expect(section.getByLabel('Student', { exact: true })).toContainText(s.registerNo);
      if ((await rows.count()) === 0) return false;
      const results = await rows.evaluateAll((trs) => trs.map((tr) => tr.lastElementChild?.textContent?.trim() ?? ''));
      if (results.some((r) => r === 'Pending' || r === '')) return false;
    }
    return true;
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * A cycle's results published from `date`. Already published: the date is only checked (a different one fails, it is
   * never overwritten). Not published yet: ticked, dated, updated, and checked again after a fresh visit.
   */
  async ensureCycle(cycle: CycleKey, date: string): Promise<EnsureResult> {
    const today = new Date().toISOString().slice(0, 10);
    const status = date <= today ? PUBLICATION_STATUS.live : PUBLICATION_STATUS.scheduled;
    await this.openCycle(cycle);
    if (await this.publishedBox(cycle).isChecked()) {
      await this.expectRow(cycle, true, date, status);
      return 'verified';
    }
    await this.publishedBox(cycle).check();
    await this.dateBox(cycle).fill(date);
    await expect(this.status).toHaveText('EDITING');
    await this.update();
    await this.openCycle(cycle);
    await this.expectRow(cycle, true, date, status);
    return 'created';
  }

  /** Publishes the results of an end-semester cycle, for every batch that wrote it at once, on its publication date. Call only once its marks are in. */
  async ensureSemester(semesterNo: number): Promise<Record<string, EnsureResult>> {
    const cycle = cycleOfSemester(semesterNo);
    return { [cycle.name]: await this.ensureCycle(cycle, publicationDate(semesterNo)) };
  }
}
