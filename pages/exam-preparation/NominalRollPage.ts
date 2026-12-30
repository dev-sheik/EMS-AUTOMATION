import { Download, Locator, Page, expect } from '@playwright/test';
import { BATCH2022, BranchCode, ExamCycleData, RollLine, SUPPLEMENTARY_CYCLE, batchKey, batchesInExam, cycleOfSemester, expectedRollOf, rollSummary, rupees } from '../../test-data';
import type { AttemptCycle } from '../../test-data/results/marks-plan.data';
import { BasePage } from '../BasePage';
import { PrintedSheet, capturePrintedSheets } from '../../utils/print';
import { TableRow, readRows } from '../../utils/table';
import type { EnsureResult } from '../setup/ProgrammesBranchesPage';
import { onceConfirm } from '../../utils/confirm';
import { choiceOption } from '../../utils/choice';

/** The exam cycle of an attempt: a semester's end-semester cycle, or the supplementary one after semester 8. */
const cycleOf = (attempt: AttemptCycle): ExamCycleData => (attempt === 'SUPPLEMENTARY' ? SUPPLEMENTARY_CYCLE : cycleOfSemester(attempt));

const BRANCH_NAME: Record<BranchCode, string> = {
  CSE: BATCH2022.branches[0].name,
  ECE: BATCH2022.branches[1].name,
};

/** Nominal Roll (EP-01): for an exam cycle, batch and branch, which subjects each student registers for. */
export class NominalRollPage extends BasePage {
  readonly path = '/exam-preparation/nominal-roll';

  readonly yearSelect: Locator;
  readonly batchSelect: Locator;
  readonly branchSelect: Locator;
  readonly status: Locator;
  readonly alert: Locator;

  readonly autoButton: Locator;
  readonly editButton: Locator;
  readonly saveButton: Locator;
  readonly loadButton: Locator;
  readonly exportGridButton: Locator;
  readonly exportListButton: Locator;
  readonly optionsButton: Locator;

  /** The roll table and the line above it ("N students · M registrations · fees payable Rs. X"). */
  readonly table: Locator;
  readonly summary: Locator;
  /** What the screen says when there is no roll to show. */
  readonly notSavedYet: Locator;
  readonly noSuchExam: Locator;

  readonly editTools: Locator;
  /** What the chosen Edit tool shows (a list with tick boxes and the counts). */
  readonly toolPanel: Locator;
  readonly subjectPicker: Locator;
  readonly optionsDialog: Locator;
  readonly printButton: Locator;

  constructor(page: Page) {
    super(page);
    this.yearSelect = page.locator('#nr-year');
    this.batchSelect = page.locator('#nr-batch');
    this.branchSelect = page.locator('#nr-branch');
    this.status = page.getByRole('status');
    this.alert = page.getByRole('alert');

    const button = (name: string) => page.getByRole('button', { name, exact: true });
    this.autoButton = button('Auto');
    this.editButton = button('Edit');
    this.saveButton = button('Save');
    this.loadButton = button('Load');
    this.exportGridButton = button('Export #1');
    this.exportListButton = button('Export #2');
    this.optionsButton = button('Options');

    // The Edit tools add tables of their own above the roll; the roll is the one with the "Improvement / additional" column.
    this.table = page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Improvement / additional', exact: true }) });
    this.summary = page.getByText(/^\d+ students · \d+ registrations/);
    this.notSavedYet = page.getByText('No nominal roll has been saved for this cycle, batch and branch yet. Click Auto to build it.');
    this.noSuchExam = page.getByText(/^No (odd|even) semester .+ exam has been set up for /);

    this.editTools = page.getByRole('tablist', { name: 'Edit tools' });
    this.toolPanel = page.getByRole('tabpanel');
    this.subjectPicker = page.locator('#nr-tool-subject');
    this.printButton = button('Print');
    this.optionsDialog = page.locator('dialog[open]');
  }

  /* ---------- navigation and filters ---------- */

  /** A fresh visit. The screen's first view (filters plus the roll of the current cycle) arrives in one call. */
  async open(): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/nominal-roll/screen'));
    await this.goto();
    await screen;
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  private semesterBox(semester: ExamCycleData['semester']): Locator {
    return choiceOption(this.page, `${semester} Semester`);
  }

  private termBox(term: ExamCycleData['term']): Locator {
    return choiceOption(this.page, term === 'End semester' ? 'End Semester' : 'Supplementary');
  }

  /**
   * Picks the exam held (year, odd/even semester, term), the batch (2022 unless another is given) and the branch. The screen offers the years of the
   * batches set up under Programmes & Branches plus the current cycle's year, so a later semester's cycle must be the
   * current one (the full flow makes it so) before its roll can be opened.
   */
  async show(cycle: ExamCycleData, branch: BranchCode, batch: number = BATCH2022.year): Promise<void> {
    await this.pick(this.yearSelect, String(cycle.year));
    for (const box of [this.semesterBox(cycle.semester), this.termBox(cycle.term)]) {
      if (await box.isChecked()) continue;
      await box.check();
      await this.expectSettled();
    }
    await this.pick(this.batchSelect, String(batch));

    const option = this.branchSelect.locator('option', { hasText: BRANCH_NAME[branch] }).first();
    const value = await option.getAttribute('value');
    expect(value, `${BRANCH_NAME[branch]} must be offered as a major`).not.toBeNull();
    await this.pick(this.branchSelect, value as string);

    await this.expectSettled();
    await expect(this.batchSelect, 'the batch chosen must still be the one on screen').toHaveValue(String(batch));
  }

  /**
   * Makes one choice and waits for the roll it brings before the next one, as a person does. The wait matters: when the
   * major is chosen while the roll of a batch just chosen is still loading, the app drops that batch and shows the newest
   * one instead (app finding of 2026-12-26).
   */
  private async pick(select: Locator, value: string): Promise<void> {
    if ((await select.inputValue()) === value) return;
    await select.selectOption(value);
    // The box goes back to its old value until the screen has taken the choice over.
    await expect(select).toHaveValue(value);
    await this.expectSettled();
  }

  /** Opens the screen on one branch's roll of an end-semester exam (or of the supplementary exam). */
  async openRoll(attempt: AttemptCycle, branch: BranchCode, batch: number = BATCH2022.year): Promise<void> {
    await this.open();
    await this.show(cycleOf(attempt), branch, batch);
  }

  /**
   * Waits until the screen shows a roll, the "nothing saved yet" text, or that the year, semester and term chosen so far
   * have no exam (not a list that is still loading).
   */
  async expectSettled(): Promise<void> {
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
    await expect(this.summary.or(this.notSavedYet).or(this.noSuchExam).first()).toBeVisible();
  }

  /* ---------- the roll ---------- */

  /** The table rows of students (the header row excluded), in the order the screen lists them. */
  get studentRows(): Locator {
    // Arrear papers sit on lines of their own under the student (tick boxes named "<name>: arrear <code>"): not students.
    return this.table.getByRole('row').filter({ has: this.page.getByRole('cell') }).filter({ hasNot: this.page.getByRole('checkbox', { name: /: arrear / }) });
  }

  /** A student's tick box of an arrear paper, on the arrear line under the student. */
  arrearTick(studentName: string, code: string): Locator {
    return this.table.getByRole('checkbox', { name: `${studentName}: arrear ${code}`, exact: true });
  }

  rowOf(line: Pick<RollLine, 'registerNo'>): Locator {
    return this.studentRows.filter({ has: this.page.getByRole('cell', { name: line.registerNo, exact: true }) });
  }

  /** A student's tick box of one subject (paper columns, improvement chips and arrear lines share this label). */
  tick(studentName: string, code: string): Locator {
    return this.page.getByRole('checkbox', { name: `${studentName}: ${code}`, exact: true });
  }

  /* ---------- changing the roll by hand (nothing is stored until Save) ---------- */

  async openTool(tool: 'Edit by student' | 'Edit by subject' | 'Add improvement / additional'): Promise<void> {
    if ((await this.editTools.count()) === 0) await this.editButton.click();
    await this.editTools.getByRole('tab', { name: tool, exact: true }).click();
  }

  /** Chooses the student in the open tool ("by student" and "improvement / additional" each have their own list). */
  async pickStudent(line: Pick<RollLine, 'registerNo' | 'student'>): Promise<void> {
    await this.studentPicker.selectOption({ label: `${line.registerNo} · ${line.student.name}` });
  }

  get studentPicker(): Locator {
    return this.toolPanel.getByRole('combobox', { name: 'Register number' });
  }

  /** A tick box in the open tool (the roll below has boxes of the same name). */
  toolTick(studentName: string, code: string): Locator {
    return this.toolPanel.getByRole('checkbox', { name: `${studentName}: ${code}`, exact: true });
  }

  /** Every line of the open tool's list, without its heading. */
  async toolRows(): Promise<TableRow[]> {
    return readRows(this.toolPanel.locator('tbody > tr'));
  }

  /** What the roll's line of a student says at the end: how many subjects, and the fees payable. */
  async expectTotals(line: Pick<RollLine, 'registerNo'>, subjects: number, fee: number): Promise<void> {
    const cells = this.rowOf(line).getByRole('cell');
    await expect(cells.nth(-2)).toHaveText(String(subjects));
    await expect(cells.nth(-1)).toHaveText(rupees(fee));
  }

  /** Prints the roll and returns it as laid out on paper. */
  async print(): Promise<PrintedSheet> {
    const [sheet] = await capturePrintedSheets(this.page, () => this.printButton.click());
    return sheet as PrintedSheet;
  }

  async expectSummary(branch: BranchCode, attempt: AttemptCycle, batch: number = BATCH2022.year): Promise<void> {
    const s = rollSummary(branch, attempt, batch);
    await expect(this.summary).toContainText(`${s.students} students · ${s.registrations} registrations`);
    await expect(this.summary).toContainText(`fees payable Rs. ${rupees(s.fees)}`);
  }

  /**
   * The roll on screen is exactly the expected one: every student in order, their semester, papers (ticked in an
   * end-semester exam, left unticked in the supplementary one), arrears and fee.
   */
  async expectRoll(branch: BranchCode, attempt: AttemptCycle, batch: number = BATCH2022.year): Promise<void> {
    const roll = expectedRollOf(branch, attempt, batch);
    const papers = roll[0]?.papers.length ?? 0;
    await expect(this.table.getByRole('columnheader', { name: /^Paper \d+$/ })).toHaveCount(papers);

    const expected = roll.map((line, i) => ({
      student: `${i + 1} ${line.registerNo} ${line.student.name}, semester ${line.semester}`,
      papers: line.papers.map((code) => `${code}${line.papersTicked ? ' ticked' : ''}`),
      arrears: line.arrears.map((s) => s.code).sort(),
      subjects: String(line.subjects),
      fee: rupees(line.fee),
    }));
    // The whole roll is read at once: a student's line, and under it the lines of their arrear papers.
    await expect
      .poll(async () => {
        const shown: typeof expected = [];
        for (const row of await readRows(this.table.locator('tbody > tr'))) {
          const ticks = row.boxes.map((b) => ({ code: b.label.slice(b.label.lastIndexOf(': ') + 2), checked: b.checked }));
          if (row.cells[0] === '') {
            shown.at(-1)?.arrears.push(...ticks.filter((t) => t.checked).map((t) => t.code.replace(/^arrear /, '')));
            shown.at(-1)?.arrears.sort();
            continue;
          }
          shown.push({
            student: `${row.cells[0]} ${row.cells[1]} ${row.cells[2]}, semester ${row.cells[3]}`,
            papers: ticks.map((t) => `${t.code}${t.checked ? ' ticked' : ''}`),
            arrears: [],
            subjects: row.cells[4 + papers + 1] ?? '',
            fee: row.cells[4 + papers + 2] ?? '',
          });
        }
        return shown;
      })
      .toEqual(expected);
    await this.expectSummary(branch, attempt, batch);
  }

  /* ---------- actions ---------- */

  /** Builds the roll with Auto. Nothing is stored until Save. */
  async auto(): Promise<void> {
    await this.autoButton.click();
    await expect(this.status).toHaveText('EDITING');
  }

  async save(): Promise<void> {
    await this.saveButton.click();
    await expect(this.status, `Save failed: ${await this.alert.allTextContents()}`).toHaveText('SAVED');
  }

  async exportFile(button: Locator): Promise<Download> {
    const download = this.page.waitForEvent('download');
    await button.click();
    return download;
  }

  async openOptions(): Promise<void> {
    await this.optionsButton.click();
    await expect(this.optionsDialog.getByText('» Nominal roll options')).toBeVisible();
  }

  async closeOptions(): Promise<void> {
    await this.optionsDialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(this.optionsDialog).toHaveCount(0);
  }

  /** Drops an unsaved roll with Load, confirming the "Discard your unsaved changes?" prompt. */
  async discardWithLoad(): Promise<void> {
    onceConfirm(this.page, (d) => d.accept());
    await this.loadButton.click();
    await this.expectSettled();
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * The saved roll of a batch's branch for an end-semester exam (or the supplementary exam): if one is saved, it is
   * checked against the data; otherwise it is built with Auto, checked before saving, saved, and checked again after a
   * fresh visit.
   */
  async ensureRoll(attempt: AttemptCycle, branch: BranchCode, batch: number = BATCH2022.year): Promise<EnsureResult> {
    await this.openRoll(attempt, branch, batch);
    if (await this.summary.isVisible()) {
      await this.expectRoll(branch, attempt, batch);
      return 'verified';
    }

    await this.auto();
    // A roll that has never been saved says so until it is.
    await expect(this.summary).toContainText('not saved yet');
    await this.expectRoll(branch, attempt, batch);
    await this.save();

    await this.openRoll(attempt, branch, batch);
    await this.expectRoll(branch, attempt, batch);
    return 'created';
  }

  /** The rolls of an exam: both branches of every batch that writes it (each batch in its own semester). */
  async ensureSemester(semesterNo: number): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const batch of batchesInExam(semesterNo)) {
      for (const branch of ['CSE', 'ECE'] as const) result[batchKey(batch, `semester ${semesterNo} ${branch}`)] = await this.ensureRoll(semesterNo, branch, batch);
    }
    return result;
  }

  /**
   * Both branches' rolls of the graduating batch for the supplementary exam after semester 8. Auto puts every student on (in semester 8) and
   * registers only the arrears still pending; a branch with none is saved too, as a college would, with nobody writing.
   */
  async ensureSupplementary(): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const branch of ['CSE', 'ECE'] as const) result[`${SUPPLEMENTARY_CYCLE.name} ${branch}`] = await this.ensureRoll('SUPPLEMENTARY', branch);
    return result;
  }
}
