import { Locator, Page, expect } from '@playwright/test';
import {
  ApplicationExpectation,
  BATCH2022,
  BranchCode,
  ExamCycleData,
  applicationTitle,
  cycleOfSemester,
  cycleOptionLabel,
  formAmount,
  rupees2,
  semesterWord,
} from '../../test-data';
import { PrintedSheet, capturePrintedSheets } from '../../utils/print';
import { BasePage } from '../BasePage';
import { expectRows } from '../../utils/table';

const BRANCH_NAME: Record<BranchCode, string> = {
  CSE: BATCH2022.branches[0].name,
  ECE: BATCH2022.branches[1].name,
};

const dmy = (iso: string) => iso.split('-').reverse().join('-');
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Exam Application Forms (EP-03): one application per student, worked out from the saved nominal roll and the fees.
 * The screen only shows and prints forms; nothing is entered here.
 */
export class ExamApplicationFormsPage extends BasePage {
  readonly path = '/exam-preparation/exam-application-forms';

  readonly cycleSelect: Locator;
  readonly batchSelect: Locator;
  readonly kindSelect: Locator;
  readonly branchSelect: Locator;

  /** The left-hand list of students and the right-hand form. */
  readonly list: Locator;
  readonly detail: Locator;
  /** The printed sheet shown on the right. */
  readonly sheet: Locator;
  /** Warnings about fees that are not set (they count as zero). */
  readonly warnings: Locator;

  constructor(page: Page) {
    super(page);
    this.cycleSelect = page.locator('#ap-cycle');
    this.batchSelect = page.locator('#ap-batch');
    this.kindSelect = page.locator('#ap-kind');
    this.branchSelect = page.locator('#ap-branch');
    // The list panel is named after the screen and the list (app main 5d09268; was just "Students").
    this.list = page.getByRole('complementary', { name: 'Exam application forms » Students', exact: true });
    this.detail = page.getByRole('region', { name: 'Application form' });
    this.sheet = this.detail.locator('article');
    this.warnings = this.detail.getByRole('status').getByRole('listitem');
  }

  /* ---------- navigation and filters ---------- */

  async open(): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/exam-applications/screen'));
    await this.goto();
    await screen;
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  /** Picks the exam cycle, the batch (2022 unless another is given), the branch and the kind of application, waiting for the forms of that choice. */
  async show(cycle: ExamCycleData, branch: BranchCode, kind: 'Both' | 'Regular' | 'Arrear' = 'Both', batch: number = BATCH2022.year): Promise<void> {
    const cycleOption = this.cycleSelect.locator('option', { hasText: new RegExp(`^${escape(cycleOptionLabel(cycle))}( \\(current\\))?$`) });
    await expect(cycleOption, `cycle ${cycle.name} must be offered`).toHaveCount(1);
    await this.choose(this.cycleSelect, (await cycleOption.getAttribute('value')) as string);

    const branchOption = this.branchSelect.locator('option', { hasText: new RegExp(`^${escape(BRANCH_NAME[branch])}$`) });
    await this.choose(this.branchSelect, (await branchOption.getAttribute('value')) as string);
    await this.choose(this.batchSelect, String(batch));
    await this.choose(this.kindSelect, kind.toUpperCase() === 'BOTH' ? 'BOTH' : kind.toUpperCase());
  }

  /** Selects a value when it is not already chosen, waiting for the forms the new choice loads. */
  private async choose(select: Locator, value: string): Promise<void> {
    if ((await select.inputValue()) === value) return;
    const loaded = this.page.waitForResponse((r) => r.request().method() === 'GET' && /\/api\/exam-applications\?/.test(r.url()));
    await select.selectOption(value);
    await loaded;
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  async openForms(semesterNo: number, branch: BranchCode, kind: 'Both' | 'Regular' | 'Arrear' = 'Both', batch: number = BATCH2022.year): Promise<void> {
    await this.open();
    await this.show(cycleOfSemester(semesterNo), branch, kind, batch);
  }

  /* ---------- the list ---------- */

  /** The student rows of the list (the header row excluded), in order. */
  get studentRows(): Locator {
    return this.list.getByRole('row').filter({ has: this.page.getByRole('cell') });
  }

  async expectList(expected: ApplicationExpectation[]): Promise<void> {
    await expectRows(
      this.list.locator('tbody > tr'),
      (row) => row.cells.slice(0, 4),
      expected.map((e) => [e.line.registerNo, e.line.student.name, String(e.courses.length), rupees2(e.total)]),
    );
  }

  async selectStudent(name: string): Promise<void> {
    await this.list.getByRole('button', { name, exact: true }).click();
    await expect(this.sheet.getByText(name.toUpperCase(), { exact: true })).toBeVisible();
  }

  /** Prints the form on screen, or every form of the list, and returns the sheets. */
  async print(which: 'this form' | 'all'): Promise<PrintedSheet[]> {
    const button = this.page.getByRole('button', { name: which === 'all' ? /^Print all \(\d+ forms\)$/ : 'Print this form' });
    return capturePrintedSheets(this.page, () => button.click());
  }

  /* ---------- the form ---------- */

  /** A line of the "Fee payment particulars": its label, paper count (when it has one) and fee, as one run of text. */
  feeLine(label: string, count: string | null, fee: string): Locator {
    const text = `^${escape(label)}${count === null ? '' : escape(count)}${escape(fee)}$`;
    return this.sheet.locator('div').filter({ hasText: new RegExp(text) });
  }

  /** The sheet on screen is this student's form: heading, particulars, courses applied for and fees payable. */
  async expectForm(e: ApplicationExpectation, cycle: ExamCycleData): Promise<void> {
    const s = this.sheet;
    const { student } = e.line;
    await expect(s.getByText(applicationTitle(cycle), { exact: true })).toBeVisible();
    await expect(s.getByText(student.name.toUpperCase(), { exact: true })).toBeVisible();
    await expect(s.getByText(semesterWord(e.line.semester), { exact: true })).toBeVisible();
    // Printed among the particulars and again under the barcode.
    await expect(s.getByText(e.line.registerNo, { exact: true }).first()).toBeVisible();
    await expect(s.getByText(BRANCH_NAME[student.branch].toUpperCase(), { exact: true })).toBeVisible();
    await expect(s.getByText(dmy(student.dateOfBirth), { exact: true })).toBeVisible();

    // Courses: every regular paper of the semester, first appearance.
    for (const c of e.courses) {
      await expect(s.getByText(c.code, { exact: true })).toBeVisible();
      await expect(s.getByText(c.title, { exact: true })).toBeVisible();
    }
    // F: first appearance (regular papers), R: re-appearance (arrears).
    await expect(s.getByText('F', { exact: true })).toHaveCount(e.courses.filter((c) => c.appearance === 'F').length);
    await expect(s.getByText('R', { exact: true })).toHaveCount(e.courses.filter((c) => c.appearance === 'R').length);

    // Fees: a count of no papers prints as "-", an amount of nothing as "--".
    const count = (n: number) => (n > 0 ? String(n) : '-');
    await expect(this.feeLine('REGULAR THEORY PAPERS', count(e.theory.papers), formAmount(e.theory.amount))).toHaveCount(1);
    await expect(this.feeLine('REGULAR PRACTICAL PAPERS', count(e.practical.papers), formAmount(e.practical.amount))).toHaveCount(1);
    await expect(this.feeLine('APPLICATION / PROCESSING FEE', null, formAmount(e.applicationFee)).last()).toBeVisible();
    await expect(this.feeLine('SUB TOTAL FOR REGULAR (A)', null, formAmount(e.subtotalRegular))).toHaveCount(1);
    await expect(this.feeLine('ARREAR THEORY PAPERS', count(e.arrearTheory.papers), formAmount(e.arrearTheory.amount))).toHaveCount(1);
    await expect(this.feeLine('ARREAR PRACTICAL PAPERS', count(e.arrearPractical.papers), formAmount(e.arrearPractical.amount))).toHaveCount(1);
    await expect(this.feeLine('SUB TOTAL FOR ARREAR (B)', null, formAmount(e.subtotalArrear))).toHaveCount(1);
    await expect(this.feeLine('TOTAL AMOUNT (A)+(B)', null, String(e.total))).toHaveCount(1);
  }
}
