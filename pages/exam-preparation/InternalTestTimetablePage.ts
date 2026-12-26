import { Download, Locator, Page, expect } from '@playwright/test';
import { BATCH2022, BranchCode, batchKey, batchSemester, batchesInExam, cycleOfSemester } from '../../test-data';
import type { InternalTestData } from '../../test-data/setup/internal-test-settings.data';
import { INTERNAL_TEST_LEVEL } from '../../test-data/setup/internal-test-settings.data';
import {
  TIMETABLED_TESTS,
  TestPaperEntry,
  internalTestTimetable,
  paperColumns,
  semesterOptionLabel,
} from '../../test-data/exam-preparation/internal-tests.data';
import { BasePage } from '../BasePage';
import type { EnsureResult } from '../setup/ProgrammesBranchesPage';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const BRANCH_NAME: Record<BranchCode, string> = {
  CSE: BATCH2022.branches[0].name,
  ECE: BATCH2022.branches[1].name,
};

/**
 * Internal Test Timetable (EP-08): for an internal test of a semester, a grid of the programme category's branches
 * against paper numbers; each paper (a subject of the branch's semester) has a date and a session.
 */
export class InternalTestTimetablePage extends BasePage {
  readonly path = '/exam-preparation/internal-test-timetable';

  readonly cycleSelect: Locator;
  readonly testSelect: Locator;
  readonly batchSelect: Locator;
  readonly startDateInput: Locator;
  readonly fillDatesButton: Locator;

  /** The SAVED / EDITING pill. */
  readonly status: Locator;
  readonly alert: Locator;
  readonly exportButton: Locator;
  readonly printButton: Locator;
  readonly clearButton: Locator;
  readonly cancelButton: Locator;
  readonly saveButton: Locator;

  readonly grid: Locator;
  /** The print heading: "<test> timetable · <cycle> · batch <year> · semester <n>" (hidden on screen, always in the page). */
  readonly printHeading: Locator;

  constructor(page: Page) {
    super(page);
    this.cycleSelect = page.locator('#it-cycle');
    this.testSelect = page.locator('#it-test');
    this.batchSelect = page.locator('#it-batch');
    this.startDateInput = page.locator('#it-start');
    this.fillDatesButton = page.getByRole('button', { name: 'Fill dates', exact: true });

    this.status = page.getByRole('status').filter({ hasText: /^(SAVED|EDITING)$/ });
    this.alert = page.getByRole('alert');
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    this.exportButton = button('Export');
    this.printButton = button('Print');
    this.clearButton = button('Clear Ex.Date');
    this.cancelButton = button('Cancel');
    this.saveButton = button('Save');

    this.grid = page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Programme / branch', exact: true }) });
    this.printHeading = page.getByRole('heading', { level: 2, includeHidden: true }).filter({ hasText: ' timetable · ' });
  }

  /* ---------- navigation and choices ---------- */

  /** A fresh visit: the cycles, tests, batches and the starting timetable arrive in one call. */
  async open(): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/internal-test-timetable/screen'));
    await this.goto();
    await screen;
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  /** The option value of a semester ("2022 · Odd semester", with " (current)" while it is the current one). */
  async semesterValue(semesterNo: number): Promise<string> {
    const option = this.cycleSelect.locator('option', { hasText: new RegExp(`^${escape(semesterOptionLabel(cycleOfSemester(semesterNo)))}( \\(current\\))?$`) });
    await expect(option, `semester ${semesterNo} must be offered`).toHaveCount(1);
    return (await option.getAttribute('value')) as string;
  }

  /** The option value of a test: "<category> · <code> · <name>". */
  async testValue(test: InternalTestData): Promise<string> {
    const option = this.testSelect.locator('option', { hasText: `${INTERNAL_TEST_LEVEL} · ${test.code} · ${test.name}` });
    await expect(option, `test ${test.code} must be offered (Setup > Internal Test Settings)`).toHaveCount(1);
    return (await option.getAttribute('value')) as string;
  }

  /**
   * Shows one test of an exam's half-year for a batch (2022 unless another is given) and waits for its papers. The print heading names the test, cycle,
   * batch and the semester of the loaded data, so it only reads right once the chosen timetable is on screen.
   */
  async show(semesterNo: number, test: InternalTestData, batch: number = BATCH2022.year): Promise<void> {
    const cycleValue = await this.semesterValue(semesterNo);
    if ((await this.cycleSelect.inputValue()) !== cycleValue) await this.cycleSelect.selectOption(cycleValue);
    const testValue = await this.testValue(test);
    if ((await this.testSelect.inputValue()) !== testValue) await this.testSelect.selectOption(testValue);
    if ((await this.batchSelect.inputValue()) !== String(batch)) await this.batchSelect.selectOption(String(batch));
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
    await expect(this.printHeading).toHaveText(`${test.name} timetable · ${cycleOfSemester(semesterNo).name} · batch ${batch} · semester ${batchSemester(batch, semesterNo)}`);
  }

  async openTest(semesterNo: number, test: InternalTestData, batch: number = BATCH2022.year): Promise<void> {
    await this.open();
    await this.show(semesterNo, test, batch);
  }

  /* ---------- the grid ---------- */

  dateBox(e: Pick<TestPaperEntry, 'subject' | 'branch'>): Locator {
    return this.page.getByLabel(`Date of ${e.subject.code} for ${BRANCH_NAME[e.branch]}`, { exact: true });
  }

  sessionSelect(e: Pick<TestPaperEntry, 'subject' | 'branch'>): Locator {
    return this.page.getByLabel(`Session of ${e.subject.code} for ${BRANCH_NAME[e.branch]}`, { exact: true });
  }

  branchRow(branch: BranchCode): Locator {
    return this.grid.getByRole('row').filter({ has: this.page.getByRole('rowheader', { name: BRANCH_NAME[branch], exact: true }) });
  }

  /** The cell of a paper: its "Paper #n" column in the branch's row. */
  cellOf(e: Pick<TestPaperEntry, 'branch' | 'paperNo'>): Locator {
    return this.branchRow(e.branch).getByRole('cell').nth(e.paperNo - 1);
  }

  /** Every paper of the test shows its code, name, date and session, in its column, with no holiday flag ("semesterNo": the batch's own semester). */
  async expectEntries(entries: TestPaperEntry[], semesterNo: number): Promise<void> {
    const columns = paperColumns(semesterNo);
    await expect(this.grid.getByRole('columnheader')).toHaveText(['Programme / branch', ...Array.from({ length: columns }, (_, i) => `Paper #${i + 1}`)]);
    for (const e of entries) {
      const cell = this.cellOf(e);
      await expect(cell).toContainText(e.subject.code);
      await expect(cell).toContainText(e.subject.name);
      await expect(cell).not.toContainText('Holiday:');
      await expect(this.dateBox(e)).toHaveValue(e.date);
      await expect(this.sessionSelect(e)).toHaveValue(e.session);
    }
  }

  /* ---------- actions ---------- */

  async save(): Promise<void> {
    const saved = this.page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/api/internal-test-timetable'));
    await this.saveButton.click();
    expect((await saved).ok(), `Save failed: ${await this.alert.allTextContents()}`).toBe(true);
    await expect(this.status).toHaveText('SAVED');
  }

  async exportFile(): Promise<Download> {
    const download = this.page.waitForEvent('download');
    await this.exportButton.click();
    return download;
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * One test's timetable of a batch. Dates already there are only checked (a different one fails: it is never
   * overwritten); missing ones are entered, saved and checked again after a fresh visit.
   */
  async ensureTest(semesterNo: number, test: InternalTestData, batch: number = BATCH2022.year): Promise<Record<string, EnsureResult>> {
    const entries = internalTestTimetable(test, semesterNo, batch);
    const result: Record<string, EnsureResult> = {};
    await this.openTest(semesterNo, test, batch);
    for (const e of entries) {
      const key = batchKey(batch, `${test.code} ${e.subject.code}`);
      // Fails clearly when the paper is not offered at all (see the report: subjects are looked up by the cycle's year).
      await expect(this.dateBox(e), `${e.subject.code} must be a paper of ${BRANCH_NAME[e.branch]} in semester ${batchSemester(batch, semesterNo)}`).toBeVisible();
      const date = await this.dateBox(e).inputValue();
      const session = await this.sessionSelect(e).inputValue();
      if (date === '' && session === '') {
        await this.dateBox(e).fill(e.date);
        await this.sessionSelect(e).selectOption(e.session);
        result[key] = 'created';
      } else {
        expect(`${date} ${session}`, `date and session of ${key}`).toBe(`${e.date} ${e.session}`);
        result[key] = 'verified';
      }
    }
    if (Object.values(result).includes('created')) {
      await this.save();
      await this.openTest(semesterNo, test, batch);
      await this.expectEntries(entries, batchSemester(batch, semesterNo));
    }
    return result;
  }

  /**
   * Whether the screen offers the semester's papers at all. Until 2026-12-20 the app looked subjects up by the CYCLE's
   * year, so from semester 3 on it offered none (trap 12). It now uses the batch year; this stays as a guard for an older
   * app, which says "No subjects are set up for semester N of YEAR for this batch.", and for the new wording
   * "No theory or theory cum practical subjects are set up for semester N of batch YEAR."
   */
  async papersOffered(semesterNo: number, batch: number = BATCH2022.year): Promise<boolean> {
    await this.openTest(semesterNo, TIMETABLED_TESTS[0] as InternalTestData, batch);
    return (await this.page.getByText(/^No (theory or theory cum practical )?subjects are set up for semester \d+ of (batch )?\d+/).count()) === 0;
  }

  /**
   * Every internal test's timetable (CIA1, CIA2, MODEL) of each batch studying when the exam comes up; a batch the app
   * offers no papers for has none (see papersOffered; batch 2022's semester 8 has only the project).
   */
  async ensureSemester(semesterNo: number): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const batch of batchesInExam(semesterNo)) {
      if (!(await this.papersOffered(semesterNo, batch))) continue;
      for (const test of TIMETABLED_TESTS) Object.assign(result, await this.ensureTest(semesterNo, test, batch));
    }
    return result;
  }
}
