import { Locator, Page, expect } from '@playwright/test';
import { BATCH2022, type BranchCode } from '../../test-data/setup/programmes-branches.data';
import { type ExpectedGradeSheet, notClearedWarning, shown } from '../../test-data/results/grade-sheet.data';
import { BasePage } from '../BasePage';
import { type PrintedSheet, capturePrintedSheets } from '../../utils/print';
import { expectRows } from '../../utils/table';
import { isSampled } from '../../test-data/setup/students.data';

const BRANCH_NAME: Record<BranchCode, string> = {
  CSE: BATCH2022.branches[0].name,
  ECE: BATCH2022.branches[1].name,
};

/** yyyy-mm-dd as the sheet prints it: dd-mm-yyyy. */
const dmy = (iso: string) => iso.split('-').reverse().join('-');

/** A line of the issue register: one printed sheet. */
export interface IssueRecord {
  serialNo: string;
  folioNo: string;
  /** dd-mm-yyyy */
  printed: string;
  /** "Original", or "Duplicate of <serial>". */
  type: string;
}

/**
 * Consolidated Grade Sheet (UG) (RS-03): pick a batch and branch, a student on the left, and the sheet as it would
 * print is previewed on the right. Printing records a numbered issue in a register that cannot be undone, so `print`
 * is for a throwaway copy of the database only (config: IS_THROWAWAY_DATABASE); everything else here only reads.
 */
export class ConsolidatedGradeSheetPage extends BasePage {
  readonly path = '/results/consolidated-grade-sheet';

  readonly batchSelect: Locator;
  readonly branchSelect: Locator;
  readonly searchBox: Locator;

  /** The student list (left) and the grade sheet panel (right). */
  readonly studentsPanel: Locator;
  readonly studentsTable: Locator;
  readonly sheetPanel: Locator;
  /** The previewed sheet itself, laid out for A4. */
  readonly sheet: Locator;
  readonly detailsTable: Locator;
  readonly coursesTable: Locator;
  readonly summaryTable: Locator;

  readonly printButton: Locator;
  readonly duplicateBox: Locator;
  readonly folioInput: Locator;
  readonly serialInput: Locator;
  /** Where the sheet starts on pre-printed stationery, in millimetres from the top and from the left. */
  readonly topInput: Locator;
  readonly leftInput: Locator;
  /** The "N registered course(s) are not cleared yet ..." warning, and the save-error box. */
  readonly alert: Locator;

  constructor(page: Page) {
    super(page);
    this.batchSelect = page.locator('#gs-batch');
    this.branchSelect = page.locator('#gs-branch');
    this.searchBox = page.locator('#gs-search');

    this.studentsPanel = page.getByRole('complementary', { name: 'Students', exact: true });
    this.studentsTable = this.studentsPanel.getByRole('table');
    this.sheetPanel = page.getByRole('region', { name: 'Grade sheet', exact: true });
    this.sheet = this.sheetPanel.locator('article');
    this.detailsTable = this.sheet.getByRole('table').filter({ has: page.getByRole('cell', { name: 'Name of the student', exact: true }) });
    this.coursesTable = this.sheet.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Course code', exact: true }) });
    this.summaryTable = this.sheet.getByRole('table').filter({ has: page.getByRole('cell', { name: 'Total credits earned', exact: true }) });

    this.printButton = this.sheetPanel.getByRole('button', { name: /^Print( duplicate)?$/ });
    this.duplicateBox = this.sheetPanel.getByRole('checkbox', { name: 'Print as duplicate', exact: true });
    this.folioInput = page.locator('#gs-folio');
    this.serialInput = page.locator('#gs-serial');
    this.topInput = page.locator('#gs-top');
    this.leftInput = page.locator('#gs-left');
    this.alert = this.sheetPanel.getByRole('alert');
  }

  /* ---------- navigation ---------- */

  /** A fresh visit: the batches, branches and the first batch's student list arrive in one call. */
  async open(): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/grade-sheets/screen'));
    await this.goto();
    await screen;
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  /** Shows a batch (2022 unless another is given) and one branch (each choice reloads the list), then waits for the first student's sheet. */
  async show(branch: BranchCode, batch: number = BATCH2022.year): Promise<void> {
    if ((await this.batchSelect.inputValue()) !== String(batch)) {
      const loaded = this.screenResponse();
      await this.batchSelect.selectOption(String(batch));
      await loaded;
    }
    const value = await this.branchSelect.locator('option', { hasText: BRANCH_NAME[branch] }).first().getAttribute('value');
    expect(value, `${BRANCH_NAME[branch]} must be offered for batch ${batch}`).not.toBeNull();
    if ((await this.branchSelect.inputValue()) !== value) {
      const loaded = this.screenResponse();
      await this.branchSelect.selectOption(value as string);
      await loaded;
    }
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  async openBranch(branch: BranchCode, batch: number = BATCH2022.year): Promise<void> {
    await this.open();
    await this.show(branch, batch);
  }

  private screenResponse() {
    return this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/grade-sheets/screen'));
  }

  /* ---------- the student list ---------- */

  get studentRows(): Locator {
    return this.studentsTable.getByRole('row').filter({ has: this.page.getByRole('cell') });
  }

  rowOf(registerNo: string): Locator {
    return this.studentRows.filter({ has: this.page.getByRole('cell', { name: registerNo, exact: true }) });
  }

  /** The list in register-number order: register no., name, cleared, not cleared (blank for none), CGPA. */
  async expectStudentList(sheets: readonly ExpectedGradeSheet[]): Promise<void> {
    // Register number, name, courses cleared, courses not cleared and CGPA of the whole list at once.
    await expectRows(
      this.studentRows,
      (row) => row.cells.slice(0, 5),
      sheets.map((s) => [s.registerNo, s.student.name, String(s.courses.length), s.notCleared === 0 ? '' : String(s.notCleared), shown(s.cgpa)]),
    );
  }

  /** Picks a student on the left and waits for the sheet to load. */
  async choose(registerNo: string): Promise<void> {
    const row = this.rowOf(registerNo);
    if ((await row.getAttribute('aria-selected')) !== 'true') {
      const loaded = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/grade-sheets/student/'));
      await row.click();
      await loaded;
    }
    await expect(row).toHaveAttribute('aria-selected', 'true');
    await expect(this.detailsTable.getByRole('cell', { name: registerNo, exact: true })).toBeVisible();
  }

  /* ---------- the sheet ---------- */

  private detail(label: string): Locator {
    return this.detailsTable.getByRole('row').filter({ has: this.page.getByRole('cell', { name: label, exact: true }) }).getByRole('cell').nth(1);
  }

  private summary(label: string): Locator {
    return this.summaryTable.getByRole('row').filter({ has: this.page.getByRole('cell', { name: label, exact: true }) }).getByRole('cell').nth(1);
  }

  /** The picture of a signature above its title at the foot of the sheet ("Principal", "Controller of Examinations"). */
  signaturePicture(title: string): Locator {
    return this.sheet.getByText(title, { exact: true }).locator('xpath=preceding-sibling::div[1]').locator('img');
  }

  /**
   * The whole sheet: the student's particulars, every cleared course (the semester number only on a semester's first
   * line), the total credits, CGPA and final classification.
   */
  async expectSheet(s: ExpectedGradeSheet, medium: string): Promise<void> {
    await expect(this.sheet.getByRole('heading', { level: 2 })).toHaveText(/^Consolidated grade sheet( \(duplicate\))?$/);
    await expect(this.detail('Name of the student')).toHaveText(s.student.name);
    await expect(this.detail('Register number')).toHaveText(s.registerNo);
    await expect(this.detail('Date of birth')).toHaveText(dmy(s.student.dateOfBirth));
    await expect(this.detail('Programme and branch')).toHaveText(BRANCH_NAME[s.student.branch]);
    await expect(this.detail('Last appearance')).toHaveText(s.lastAppearance);
    await expect(this.detail('Medium of instruction')).toHaveText(medium);

    // Every course of the sheet, compared as one list: asked for cell by cell, 200 students take most of ten minutes.
    await expectRows(
      this.coursesTable.locator('tbody > tr'),
      (row) => row.cells.map((text) => text.replace(/\s+/g, ' ')),
      s.courses.map((c, i) => {
        const firstOfSemester = i === 0 || s.courses[i - 1]!.semesterNo !== c.semesterNo;
        return [firstOfSemester ? String(c.semesterNo) : '', c.code, c.title, shown(c.credits), c.grade, shown(c.gradePoint), c.passedOn];
      }),
      `${s.student.name}: the courses`,
    );

    await expect(this.summary('Total credits earned'), `${s.student.name}: credits`).toHaveText(shown(s.totalCredits));
    await expect(this.summary('Cumulative grade point average (CGPA)'), `${s.student.name}: CGPA`).toHaveText(shown(s.cgpa));
    await expect(this.summary('Final classification'), `${s.student.name}: classification`).toHaveText(s.classification);
  }

  /**
   * Whether a sheet can be printed: a student with a course still to clear is warned and Print stays off; everyone else
   * has no warning and Print is on. Print is not clicked here (an issue is permanent history; see `print`).
   */
  async expectPrintable(s: ExpectedGradeSheet): Promise<void> {
    if (s.notCleared > 0) {
      await expect(this.alert, `${s.student.name} has ${s.notCleared} course(s) to clear`).toHaveText(notClearedWarning(s.notCleared));
      await expect(this.printButton).toBeDisabled();
      for (const code of s.notClearedCodes) await expect(this.coursesTable.getByRole('cell', { name: code, exact: true })).toHaveCount(0);
    } else {
      await expect(this.alert, `${s.student.name} has cleared every course`).toHaveCount(0);
      await expect(this.printButton).toBeEnabled();
    }
  }

  /* ---------- printing (a throwaway database only) ---------- */

  /** The serial number of the student's last printed sheet, as the list shows it ('' when none was printed). */
  async lastSerial(registerNo: string): Promise<string> {
    return (await this.rowOf(registerNo).getByRole('cell').nth(5).innerText()).trim();
  }

  /** The serial number the next print gets when the box is left empty. */
  async nextSerial(): Promise<string> {
    return (await this.serialInput.getAttribute('placeholder')) ?? '';
  }

  /** The student's issue register, newest first. It is folded away on screen, so it is read as it is in the page. */
  async issues(): Promise<IssueRecord[]> {
    const rows = await this.sheetPanel.locator('details tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.children].map((td) => (td.textContent ?? '').trim())));
    return rows.map(([serialNo = '', folioNo = '', printed = '', type = '']) => ({ serialNo, folioNo, printed, type }));
  }

  /** Presses Print (or Print duplicate) for the student on screen and returns the sheet of paper. This is recorded for good. */
  async print(): Promise<PrintedSheet> {
    const sheets = await capturePrintedSheets(this.page, async () => {
      expect((await this.pressPrint()).ok(), 'the sheet must be printed').toBe(true);
    });
    expect(sheets).toHaveLength(1);
    return sheets[0] as PrintedSheet;
  }

  /** Presses Print and returns the server's answer, for a print that may be refused. */
  async pressPrint() {
    const answer = this.page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/api/grade-sheets/issue'));
    await this.printButton.click();
    return answer;
  }

  /**
   * Every sheet of a branch, as the published results stand (`sheets` from `expectedGradeSheets`): the list, then each
   * student's sheet and whether it can be printed. A read-only screen, so there is nothing to create, only to verify.
   */
  async verifyBranch(branch: BranchCode, sheets: readonly ExpectedGradeSheet[], medium: string): Promise<Record<string, 'verified'>> {
    const result: Record<string, 'verified'> = {};
    await this.openBranch(branch);
    await this.expectStudentList(sheets);
    // The list above covers every student; the sheets opened are those with a story of their own and the samples.
    for (const s of sheets.filter((x) => isSampled(x.student))) {
      await this.choose(s.registerNo);
      await this.expectSheet(s, medium);
      await this.expectPrintable(s);
      result[`${s.registerNo} CGPA ${shown(s.cgpa)} ${s.classification}`] = 'verified';
    }
    return result;
  }

  /**
   * The student list of a batch still studying: the courses each student has cleared so far, the ones not cleared, and the
   * CGPA so far. Their sheets are not checked here: a consolidated sheet is given at the end of the programme.
   */
  async verifyList(branch: BranchCode, sheets: readonly ExpectedGradeSheet[], batch: number): Promise<Record<string, 'verified'>> {
    await this.openBranch(branch, batch);
    await this.expectStudentList(sheets);
    return { [`batch ${batch} ${branch}: ${sheets.length} students so far`]: 'verified' };
  }
}
