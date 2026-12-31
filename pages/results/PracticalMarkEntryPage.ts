import { Locator, Page, expect } from '@playwright/test';
import { AttemptCycle } from '../../test-data/results/marks-plan.data';
import { ExamCycleData, batchKey, cycleOfSemester } from '../../test-data';
import { cycleOptionLabel } from '../../test-data/exam-preparation/exam-applications.data';
import { branchNameOf, movesLater } from '../../test-data/results/mark-entry.data';
import { EXTERNAL_MARKS_TEXT, PRACTICAL_OPEN_TEXT, PracticalSheet, VALUATION_SESSION, practicalSheets } from '../../test-data/results/external-marks.data';
import { StaffData } from '../../test-data/setup/staff.data';
import { onceConfirm } from '../../utils/confirm';
import { chooseStaff } from '../../utils/staffPicker';
import { PrintedSheet, capturePrintedSheets } from '../../utils/print';
import { BasePage } from '../BasePage';
import { readRows } from '../../utils/table';
import type { EnsureResult } from '../setup/ProgrammesBranchesPage';
import { choiceOption } from '../../utils/choice';

/**
 * Practical Mark Entry by register number (RS-06): choose the exam cycle, batch, programme and practical course, Load
 * students, and type one total (or a record and a practical mark) for each, or tick Absent. Upload checks every
 * student, writes the end-semester marks and locks the sheet.
 */
export class PracticalMarkEntryPage extends BasePage {
  readonly path = '/results/practical-mark-entry';

  readonly selection: Locator;
  readonly marks: Locator;
  readonly cycleSelect: Locator;
  readonly batchSelect: Locator;
  readonly branchSelect: Locator;
  readonly courseSelect: Locator;
  readonly loadButton: Locator;
  readonly uploadButton: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  /** The button above an uploaded sheet; the box it opens has another "Unlock" at the end. */
  readonly unlockButton: Locator;
  readonly unlockReason: Locator;
  readonly dateBox: Locator;
  readonly notice: Locator;
  readonly alert: Locator;

  constructor(page: Page) {
    super(page);
    this.selection = page.getByRole('region', { name: 'Select programme and subject' });
    this.marks = page.getByRole('region', { name: 'Marks entry' });
    this.cycleSelect = page.locator('#pm-cycle');
    this.batchSelect = page.locator('#pm-batch');
    this.branchSelect = page.locator('#pm-branch');
    this.courseSelect = page.locator('#pm-course');
    this.loadButton = this.selection.getByRole('button', { name: /^Load students( again)?$/ });
    this.uploadButton = this.marks.getByRole('button', { name: 'Upload marks', exact: true });
    this.saveButton = this.marks.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = this.marks.getByRole('button', { name: 'Cancel', exact: true });
    this.unlockButton = this.marks.getByRole('button', { name: 'Unlock', exact: true }).first();
    this.unlockReason = page.locator('#pm-reason');
    this.dateBox = page.locator('#pm-date');
    this.notice = page.getByRole('status').filter({ hasText: EXTERNAL_MARKS_TEXT.practicalUploaded });
    this.alert = this.marks.getByRole('alert');
  }

  /* ---------- navigation ---------- */

  async open(): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/practical-marks/screen'));
    await this.goto();
    await screen;
    await expect(this.cycleSelect.locator('option').first()).toBeAttached();
  }

  private async selectByText(select: Locator, text: string | RegExp, what: string): Promise<void> {
    const option = select.locator('option', { hasText: text }).first();
    const value = await option.getAttribute('value');
    expect(value, `${what} must be offered`).not.toBeNull();
    if ((await select.inputValue()) !== value) await select.selectOption(value as string);
  }

  /** Cycle, the sheet's batch, branch and course, then Load students. */
  async loadSheet(cycle: ExamCycleData, sheet: PracticalSheet): Promise<void> {
    await this.selectByText(this.cycleSelect, cycleOptionLabel(cycle), cycle.name);
    await this.selectByText(this.batchSelect, String(sheet.batch), `batch ${sheet.batch}`);
    await expect(this.branchSelect).toBeEnabled();
    await this.selectByText(this.branchSelect, branchNameOf(sheet.branch), branchNameOf(sheet.branch));
    // The course list arrives with the programme: "CS1006 · Problem Solving … (6 students)".
    await expect(this.courseSelect.locator('option', { hasText: new RegExp(`^${sheet.subject.code} · `) }), `${sheet.subject.code} must be a practical course of ${sheet.branch}`).toHaveCount(1);
    await this.selectByText(this.courseSelect, new RegExp(`^${sheet.subject.code} · `), sheet.subject.code);
    await expect(this.loadButton).toBeEnabled();
    const loaded = this.page.waitForResponse((r) => r.request().method() === 'GET' && /\/api\/practical-marks\?/.test(r.url()));
    await this.loadButton.click();
    expect((await loaded).ok(), `the students of ${sheet.subject.code} must load`).toBe(true);
    await expect(this.absentBox((sheet.students[0] as PracticalSheet['students'][number]).line.registerNo)).toBeVisible();
  }

  /* ---------- the sheet ---------- */

  totalBox(registerNo: string): Locator {
    return this.marks.getByRole('textbox', { name: `${registerNo} total mark`, exact: true });
  }

  /** The two boxes of a student when record and practical marks are entered apart. */
  recordBox(registerNo: string): Locator {
    return this.marks.getByRole('textbox', { name: `${registerNo} record mark`, exact: true });
  }

  practicalBox(registerNo: string): Locator {
    return this.marks.getByRole('textbox', { name: `${registerNo} practical mark`, exact: true });
  }

  absentBox(registerNo: string): Locator {
    return this.marks.getByRole('checkbox', { name: `${registerNo} absent`, exact: true });
  }

  /** The student's row; the Total cell comes before the ESE mark, the row's last cell. */
  row(registerNo: string): Locator {
    // filter({ has }) searches inside the row, so the box is built from the page, not the region (trap 2).
    return this.marks.getByRole('row').filter({ has: this.page.getByRole('checkbox', { name: `${registerNo} absent`, exact: true }) });
  }

  /** Is the cycle published (the sheet can no longer take marks)? */
  async isPublished(): Promise<boolean> {
    return this.marks.getByText(EXTERNAL_MARKS_TEXT.practicalPublished).isVisible();
  }

  async isLocked(): Promise<boolean> {
    return this.marks.getByText('LOCKED', { exact: true }).isVisible();
  }

  /** Gives the reason and presses the box's own Unlock (Unlock must be open). */
  async giveReason(reason: string): Promise<void> {
    await this.unlockReason.fill(reason);
    await this.marks.getByRole('button', { name: 'Unlock', exact: true }).last().click();
  }

  /** Opens an uploaded sheet for correction, with a reason. */
  async unlock(reason: string): Promise<void> {
    await this.unlockButton.click();
    await this.giveReason(reason);
    await expect(this.marks.getByText(PRACTICAL_OPEN_TEXT.unlocked, { exact: true })).toBeVisible();
    expect(await this.isLocked()).toBe(false);
  }

  /** Presses Upload marks and says Yes to "Upload the marks of N student(s) …"; fails when the app refuses it. */
  async upload(sheet: PracticalSheet): Promise<void> {
    onceConfirm(this.page, (d) => {
      expect(d.message()).toContain(`Upload the marks of ${sheet.students.length} student(s) in ${sheet.subject.code}`);
      return d.accept();
    });
    const uploaded = this.page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/api/practical-marks/upload'));
    await this.uploadButton.click();
    const response = await uploaded;
    if (!response.ok()) throw new Error(`Uploading ${sheet.subject.code} (${sheet.branch}) was refused: ${await response.text()}`);
    await expect(this.notice).toBeVisible();
  }

  async pickStaff(picker: Locator, staff: StaffData): Promise<void> {
    await chooseStaff(this.page, picker, staff);
  }

  async enterAndUpload(sheet: PracticalSheet): Promise<void> {
    for (const s of sheet.students) {
      if (s.valMark === 'AB') await this.absentBox(s.line.registerNo).check();
      else await this.totalBox(s.line.registerNo).fill(String(s.valMark));
    }
    await this.pickStaff(this.page.locator('#pm-internal'), sheet.internalExaminer);
    await this.pickStaff(this.page.locator('#pm-external'), sheet.externalExaminer);
    await this.pickStaff(this.page.locator('#pm-entered'), sheet.enteredBy);
    await this.dateBox.fill(sheet.valuationDate);
    const session = choiceOption(this.selection, VALUATION_SESSION);
    if (!(await session.isChecked())) await session.check();
    await this.upload(sheet);
  }

  /** Every student's total (or AB) as the plan gives it, and the sheet locked. Someone who has moved to another batch since is no longer listed. */
  async expectSheet(sheet: PracticalSheet): Promise<void> {
    await expect
      .poll(
        async () => {
          // Each row's Total (the cell before the ESE mark), by the register number its "absent" box names.
          const totals = new Map((await readRows(this.marks.locator('tbody > tr'))).map((r) => [r.boxes.find((b) => b.label.endsWith(' absent'))?.label.replace(/ absent$/, ''), r.cells.at(-2)]));
          return sheet.students.map((s) => {
            const total = totals.get(s.line.registerNo) ?? (movesLater(s.line) ? String(s.valMark) : 'not listed');
            return `${s.line.registerNo}: ${total}`;
          });
        },
        { message: `${sheet.subject.code} ${sheet.branch}` },
      )
      .toEqual(sheet.students.map((s) => `${s.line.registerNo}: ${s.valMark}`));
    expect(await this.isLocked(), `${sheet.subject.code} (${sheet.branch}) must be uploaded and locked`).toBe(true);
  }

  /** Prints the sheet on screen: the attendance sheet the hall signs, or the mark statement the examiners sign. */
  async print(what: 'attendance' | 'statement'): Promise<PrintedSheet> {
    const [sheet] = await capturePrintedSheets(this.page, () => this.page.getByRole('button', { name: `Print ${what}`, exact: true }).click());
    return sheet as PrintedSheet;
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  async ensureSheet(cycle: ExamCycleData, sheet: PracticalSheet): Promise<EnsureResult> {
    await this.open();
    await this.loadSheet(cycle, sheet);
    if (await this.isLocked()) {
      await this.expectSheet(sheet);
      return 'verified';
    }
    // Published before these screens existed: the marks came from the old Mark Entry upload (see Final Mark Review).
    if (await this.isPublished()) return 'verified';
    await this.enterAndUpload(sheet);
    await this.open();
    await this.loadSheet(cycle, sheet);
    await this.expectSheet(sheet);
    return 'created';
  }

  /** Every laboratory and project of an exam's cycle: both branches of every batch that writes it. */
  async ensureSemester(semesterNo: number): Promise<Record<string, EnsureResult>> {
    return this.ensureCycle(semesterNo, cycleOfSemester(semesterNo));
  }

  /** Every laboratory and project of a cycle: a semester's own end-semester exam, or the supplementary one. */
  async ensureCycle(attempt: AttemptCycle, cycle: ExamCycleData): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const sheet of practicalSheets(attempt)) result[batchKey(sheet.batch, `${sheet.subject.code} ${sheet.branch}`)] = await this.ensureSheet(cycle, sheet);
    return result;
  }
}
