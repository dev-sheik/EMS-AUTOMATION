import { Download, Locator, Page, expect } from '@playwright/test';
import ExcelJS from 'exceljs';
import { BATCH2022, BranchCode, cycleOfSemester } from '../../test-data';
import {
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
    this.noRoll = page.getByText('No nominal roll has been saved for this cycle, batch and branch yet. Build it under Exam Preparation → Nominal Roll first.');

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

  /** What the line above the grid says for a branch's roll in a semester. */
  summaryText(branch: BranchCode, semesterNo: number): string {
    return `${internalMarkStudents(branch, semesterNo).length} students · ${internalMarkColumns(branch, semesterNo).length} subjects. Enter a mark, AB for absent or AS for shortage of attendance.`;
  }

  /**
   * Shows a branch's grid for a semester of batch 2022 and waits for it: the summary names the number of students and
   * subjects of that roll, so it only reads right once the chosen grid is on screen.
   */
  async show(semesterNo: number, branch: BranchCode): Promise<void> {
    const cycleValue = await this.semesterValue(semesterNo);
    if ((await this.cycleSelect.inputValue()) !== cycleValue) await this.cycleSelect.selectOption(cycleValue);
    if ((await this.batchSelect.inputValue()) !== String(BATCH2022.year)) await this.batchSelect.selectOption(String(BATCH2022.year));
    const option = this.branchSelect.locator('option', { hasText: BRANCH_NAME[branch] });
    await expect(option, `${BRANCH_NAME[branch]} must be offered`).toHaveCount(1);
    const value = (await option.getAttribute('value')) as string;
    if ((await this.branchSelect.inputValue()) !== value) await this.branchSelect.selectOption(value);
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
    await expect(this.noRoll, `the semester ${semesterNo} nominal roll of ${branch} must be saved first`).toHaveCount(0);
    await expect(this.summary).toHaveText(this.summaryText(branch, semesterNo));
  }

  async openGrid(semesterNo: number, branch: BranchCode): Promise<void> {
    await this.open();
    await this.show(semesterNo, branch);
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

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * A branch's internal marks for a semester: every student's mark of every subject on the roll (arrears written in
   * this cycle included) equals `internalMark()` of the marks plan. Empty cells are typed and saved; filled ones are
   * only checked (a different mark fails: it is never overwritten).
   */
  async ensureBranch(semesterNo: number, branch: BranchCode): Promise<Record<string, EnsureResult>> {
    const cells: InternalMarkCell[] = internalMarkCells(branch, semesterNo);
    const result: Record<string, EnsureResult> = {};
    await this.openGrid(semesterNo, branch);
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
      await this.openGrid(semesterNo, branch);
      for (const c of cells) await expect(this.cellBox(c.registerNo, c.subject.code)).toHaveValue(String(c.mark));
    }
    return result;
  }

  /** Both branches' internal marks for a semester. */
  async ensureSemester(semesterNo: number): Promise<Record<string, EnsureResult>> {
    return { ...(await this.ensureBranch(semesterNo, 'CSE')), ...(await this.ensureBranch(semesterNo, 'ECE')) };
  }
}
