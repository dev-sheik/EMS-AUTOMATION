import { Download, Locator, Page, expect } from '@playwright/test';
import ExcelJS from 'exceljs';
import fs from 'fs';
import path from 'path';
import { BATCH2022, BranchCode, batchKey, batchesInExam, cycleOfSemester } from '../../test-data';
import {
  INTERNAL_MARKS_TEXT,
  InternalMarkCell,
  internalMarkCells,
  internalMarkColumns,
  internalMarkStudents,
  semesterOptionLabel,
} from '../../test-data/exam-preparation/internal-tests.data';
import { BasePage } from '../BasePage';
import type { EnsureResult } from '../setup/ProgrammesBranchesPage';
import { BRANCH_NAME } from './InternalTestTimetablePage';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Internal Marks Processing (EP-15): the students of a saved nominal roll against their subjects; each cell is the
 * internal mark of the subject (out of its internal maximum), AB (absent) or AS (shortage of attendance). Marks are
 * typed, or imported from and exported to Excel.
 */
export class InternalMarksProcessingPage extends BasePage {
  readonly path = '/exam-preparation/internal-marks-processing';

  readonly cycleSelect: Locator;
  readonly batchSelect: Locator;
  readonly branchSelect: Locator;
  readonly sectionSelect: Locator;

  /** The SAVED / EDITING pill (the import result is a status too). */
  readonly status: Locator;
  readonly alert: Locator;
  readonly exportBlankButton: Locator;
  readonly importButton: Locator;
  readonly exportButton: Locator;
  readonly printButton: Locator;
  readonly cancelButton: Locator;
  readonly saveButton: Locator;

  readonly grid: Locator;
  /** "N students · M subjects. Enter a mark, AB for absent or AS for shortage of attendance." */
  readonly summary: Locator;
  readonly noRoll: Locator;

  /** The import panel (opened by "Import Excel"). */
  readonly fileInput: Locator;
  readonly checkFileButton: Locator;
  readonly runImportButton: Locator;
  readonly skipInvalidBox: Locator;
  readonly importResult: Locator;

  constructor(page: Page) {
    super(page);
    this.cycleSelect = page.locator('#im-cycle');
    this.batchSelect = page.locator('#im-batch');
    this.branchSelect = page.locator('#im-branch');
    this.sectionSelect = page.locator('#im-section');

    this.status = page.getByRole('status').filter({ hasText: /^(SAVED|EDITING)$/ });
    this.alert = page.getByRole('alert');
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    this.exportBlankButton = button('Export Blank');
    this.importButton = button('Import Excel');
    this.exportButton = button('Export Excel');
    this.printButton = button('Print PDF');
    this.cancelButton = button('Cancel');
    this.saveButton = button('Save');

    this.grid = page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Register No.', exact: true }) });
    this.summary = page.getByText(/^\d+ students · \d+ subjects\. Enter a mark/);
    this.noRoll = page.getByText(INTERNAL_MARKS_TEXT.noRoll, { exact: true });

    this.fileInput = page.getByLabel('Excel file', { exact: true });
    this.checkFileButton = button('Check file');
    this.runImportButton = button('Import');
    this.skipInvalidBox = page.getByRole('checkbox', { name: 'Skip rows with errors', exact: true });
    this.importResult = page.getByRole('status').filter({ hasText: /rows read:/ });
  }

  /* ---------- navigation and choices ---------- */

  async open(): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/internal-marks/screen'));
    await this.goto();
    await screen;
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  async semesterValue(semesterNo: number): Promise<string> {
    const option = this.cycleSelect.locator('option', { hasText: new RegExp(`^${escape(semesterOptionLabel(cycleOfSemester(semesterNo)))}( \\(current\\))?$`) });
    await expect(option, `semester ${semesterNo} must be offered`).toHaveCount(1);
    return (await option.getAttribute('value')) as string;
  }

  /** What the line above the grid says for the roll of a batch's branch in an exam. */
  summaryText(branch: BranchCode, semesterNo: number, batch: number = BATCH2022.year): string {
    return `${internalMarkStudents(branch, semesterNo, batch).length} students · ${internalMarkColumns(branch, semesterNo, batch).length} subjects. Enter a mark, AB for absent or AS for shortage of attendance.`;
  }

  /**
   * Shows a branch's grid for an exam (batch 2022 unless another is given) and waits for it: the summary names the number of students and
   * subjects of that roll, so it only reads right once the chosen grid is on screen.
   */
  async show(semesterNo: number, branch: BranchCode, batch: number = BATCH2022.year): Promise<void> {
    const cycleValue = await this.semesterValue(semesterNo);
    if ((await this.cycleSelect.inputValue()) !== cycleValue) await this.cycleSelect.selectOption(cycleValue);
    if ((await this.batchSelect.inputValue()) !== String(batch)) await this.batchSelect.selectOption(String(batch));
    const option = this.branchSelect.locator('option', { hasText: BRANCH_NAME[branch] });
    await expect(option, `${BRANCH_NAME[branch]} must be offered`).toHaveCount(1);
    const value = (await option.getAttribute('value')) as string;
    if ((await this.branchSelect.inputValue()) !== value) await this.branchSelect.selectOption(value);
    // A whole semester's grid can take a while after quick cycle / branch switches (once seen stuck past 5 s).
    await expect(this.page.getByText('Loading…')).toHaveCount(0, { timeout: 20_000 });
    await expect(this.noRoll, `the nominal roll of ${branch} batch ${batch} for ${cycleOfSemester(semesterNo).name} must be saved first`).toHaveCount(0);
    await expect(this.summary).toHaveText(this.summaryText(branch, semesterNo, batch));
  }

  async openGrid(semesterNo: number, branch: BranchCode, batch: number = BATCH2022.year): Promise<void> {
    await this.open();
    await this.show(semesterNo, branch, batch);
  }

  /* ---------- the grid ---------- */

  cellBox(registerNo: string, code: string): Locator {
    return this.page.getByLabel(`${registerNo} ${code}`, { exact: true });
  }

  /** The column headings (code over "max N"), the students in register-number order, and every mark. */
  async expectGrid(branch: BranchCode, semesterNo: number): Promise<void> {
    const columns = internalMarkColumns(branch, semesterNo);
    await expect(this.grid.getByRole('columnheader')).toHaveText(['S.No', 'Register No.', 'Name', ...columns.map((s) => `${s.code}max ${s.internalMax}`)]);
    const rows = this.grid.getByRole('row').filter({ has: this.page.getByRole('cell') });
    const students = internalMarkStudents(branch, semesterNo);
    await expect(rows).toHaveCount(students.length);
    for (const [i, s] of students.entries()) {
      const cells = rows.nth(i).getByRole('cell');
      await expect(cells.nth(0)).toHaveText(String(i + 1));
      await expect(cells.nth(1)).toHaveText(s.registerNo);
      await expect(cells.nth(2)).toHaveText(s.student.name);
    }
    for (const c of internalMarkCells(branch, semesterNo)) await expect(this.cellBox(c.registerNo, c.subject.code)).toHaveValue(String(c.mark));
  }

  /* ---------- actions ---------- */

  async save(): Promise<void> {
    const saved = this.page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/api/internal-marks'));
    await this.saveButton.click();
    expect((await saved).ok(), `Save failed: ${await this.alert.allTextContents()}`).toBe(true);
    await expect(this.status).toHaveText('SAVED');
  }

  async download(button: Locator): Promise<Download> {
    const download = this.page.waitForEvent('download');
    await button.click();
    return download;
  }

  /** Opens the import panel when it is closed. */
  async openImport(): Promise<void> {
    if (!(await this.fileInput.isVisible())) await this.importButton.click();
    await expect(this.fileInput).toBeVisible();
  }

  /**
   * Writes a filled template the way the screen reads it: "Register no" and one column per subject code (the text in
   * brackets of the exported heading is ignored), one row per student.
   */
  static async writeMarksFile(file: string, codes: string[], rows: { registerNo: string; marks: Record<string, string | number> }[]): Promise<string> {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Internal marks');
    sheet.addRow(['Register no', 'Name', ...codes]);
    for (const r of rows) sheet.addRow([r.registerNo, '', ...codes.map((c) => r.marks[c] ?? '')]);
    await workbook.xlsx.writeFile(file);
    return file;
  }

  /** Where the spec's workbooks go (test-data/generated, gitignored). */
  static generatedFile(name: string): string {
    const dir = path.resolve(__dirname, '../../test-data/generated');
    fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, name);
  }

  /** Every row of a workbook's first sheet as cell texts (from column 1 to the sheet's last column). */
  static async readFirstSheet(file: string): Promise<string[][]> {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(file);
    const sheet = workbook.worksheets[0] as ExcelJS.Worksheet;
    const rows: string[][] = [];
    sheet.eachRow((row) => rows.push(Array.from({ length: sheet.columnCount }, (_, i) => String(row.getCell(i + 1).text ?? '').trim())));
    return rows;
  }

  /** Downloads a button's workbook into test-data/generated. */
  async saveDownload(button: Locator, name: string): Promise<string> {
    const file = InternalMarksProcessingPage.generatedFile(name);
    await (await this.download(button)).saveAs(file);
    return file;
  }

  /**
   * Chooses a file in the import panel and presses "Check file" (dryRun) or "Import", then waits for the answer and its result line.
   */
  async importFile(file: string, dryRun: boolean): Promise<void> {
    await this.openImport();
    await this.fileInput.setInputFiles(file);
    const done = this.page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/api/internal-marks/import'));
    await (dryRun ? this.checkFileButton : this.runImportButton).click();
    await done;
    await expect(this.importResult).toBeVisible();
  }

  /** The value of a branch in the Programme / branch list. */
  async branchValue(branch: BranchCode): Promise<string> {
    const option = this.branchSelect.locator('option', { hasText: BRANCH_NAME[branch] });
    await expect(option, `${BRANCH_NAME[branch]} must be offered`).toHaveCount(1);
    return (await option.getAttribute('value')) as string;
  }

  /** Picks a value in one of the choice lists and waits for the grid of the new choice (or its empty text). */
  private async choose(select: Locator, value: string): Promise<void> {
    if ((await select.inputValue()) === value) return;
    // The screen's first choice comes with the screen itself and fetches nothing; any other choice fetches its grid.
    const fetched = this.page.waitForResponse((r) => r.request().method() === 'GET' && /\/api\/internal-marks\?/.test(r.url()), { timeout: 5_000 }).catch(() => null);
    await select.selectOption(value);
    await fetched;
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  /**
   * EP-15-R1: looks for a choice the screen offers whose cycle, batch and branch have no saved nominal roll: batch 2022
   * in a cycle outside its eight semesters, then every other batch in each cycle. Returns what it chose (the screen
   * stays on it) or null when every choice offered has a roll.
   */
  async findChoiceWithoutRoll(): Promise<{ cycle: string; batch: string } | null> {
    await this.open();
    const options = (select: Locator) => select.locator('option').evaluateAll((os) => os.map((o) => ({ value: (o as HTMLOptionElement).value, label: (o.textContent ?? '').trim() })));
    const cycles = await options(this.cycleSelect);
    const batches = (await options(this.batchSelect)).filter((b) => b.value !== '');
    const ownCycles = new Set(Array.from({ length: 8 }, (_, i) => semesterOptionLabel(cycleOfSemester(i + 1))));
    const own = String(BATCH2022.year);
    const candidates = [
      ...cycles.filter((c) => !ownCycles.has(c.label.replace(/ \(current\)$/, ''))).map((c) => ({ cycle: c, batch: own })),
      ...batches.filter((b) => b.value !== own).flatMap((b) => cycles.map((c) => ({ cycle: c, batch: b.value }))),
    ];
    for (const { cycle, batch } of candidates) {
      if (!batches.some((b) => b.value === batch)) continue;
      await this.choose(this.cycleSelect, cycle.value);
      await this.choose(this.batchSelect, batch);
      if (await this.noRoll.isVisible()) return { cycle: cycle.label, batch };
    }
    return null;
  }

  /**
   * Puts one cell back to its mark when a test may have changed it, and checks it after a fresh visit. Returns whether
   * it had to (the app saved a change it should have refused).
   */
  async restoreMark(semesterNo: number, branch: BranchCode, cell: Pick<InternalMarkCell, 'registerNo' | 'subject' | 'mark'>): Promise<boolean> {
    await this.openGrid(semesterNo, branch);
    const box = this.cellBox(cell.registerNo, cell.subject.code);
    if ((await box.inputValue()) === String(cell.mark)) return false;
    await box.fill(String(cell.mark));
    await this.save();
    await this.openGrid(semesterNo, branch);
    await expect(box, `${cell.registerNo} ${cell.subject.code} must be back to ${cell.mark}`).toHaveValue(String(cell.mark));
    return true;
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * The internal marks of a batch's branch for an exam: every student's mark of every subject on the roll (arrears written in
   * this cycle included) equals `internalMark()` of the marks plan. Empty cells are typed and saved; filled ones are
   * only checked (a different mark fails: it is never overwritten).
   */
  async ensureBranch(semesterNo: number, branch: BranchCode, batch: number = BATCH2022.year): Promise<Record<string, EnsureResult>> {
    const cells: InternalMarkCell[] = internalMarkCells(branch, semesterNo, batch);
    const result: Record<string, EnsureResult> = {};
    await this.openGrid(semesterNo, branch, batch);
    for (const c of cells) {
      const key = `${c.student.admissionNo} ${c.subject.code}`;
      const box = this.cellBox(c.registerNo, c.subject.code);
      await expect(box, `${key} must be on the semester ${semesterNo} roll`).toBeVisible();
      const value = await box.inputValue();
      if (value === '') {
        await box.fill(String(c.mark));
        result[key] = 'created';
      } else {
        expect(value, `internal mark of ${key}`).toBe(String(c.mark));
        result[key] = 'verified';
      }
    }
    if (Object.values(result).includes('created')) {
      await this.save();
      await this.openGrid(semesterNo, branch, batch);
      for (const c of cells) await expect(this.cellBox(c.registerNo, c.subject.code)).toHaveValue(String(c.mark));
    }
    return result;
  }

  /** The internal marks for an exam: one line per grid (a batch's branch), 'created' when any mark had to be typed. */
  async ensureSemester(semesterNo: number): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const batch of batchesInExam(semesterNo)) {
      for (const branch of ['CSE', 'ECE'] as const) {
        const cells = await this.ensureBranch(semesterNo, branch, batch);
        // Batch 2022 lists every mark (as its spec expects); four batches' marks would drown the report.
        if (batch === BATCH2022.year) Object.assign(result, cells);
        else result[batchKey(batch, `${branch} internal marks (${Object.keys(cells).length})`)] = Object.values(cells).includes('created') ? 'created' : 'verified';
      }
    }
    return result;
  }

  /** A branch's grid for a semester as one result: 'created' when any mark had to be typed, otherwise 'verified'. */
  async ensureGrid(semesterNo: number, branch: BranchCode): Promise<EnsureResult> {
    const cells = await this.ensureBranch(semesterNo, branch);
    return Object.values(cells).includes('created') ? 'created' : 'verified';
  }
}
