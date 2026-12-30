import { Download, Locator, Page, expect } from '@playwright/test';
import { cycleOfSemester } from '../../test-data';
import type { InternalTestData } from '../../test-data/setup/internal-test-settings.data';
import { expectedRegisterNo } from '../../test-data/setup/students.data';
import { qpCodeOf } from '../../test-data/exam-preparation/qp-codes.data';
import {
  ATTENDANCE_TESTS,
  TestAttendanceLine,
  dmy,
  expectedTestAttendance,
  semesterOptionLabel,
} from '../../test-data/exam-preparation/internal-tests.data';
import { PrintedSheet, capturePrintedSheets } from '../../utils/print';
import { BasePage } from '../BasePage';
import type { EnsureResult } from '../setup/ProgrammesBranchesPage';
import { BRANCH_NAME } from './InternalTestTimetablePage';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Internal Test Attendance (EP-12): who was present at each paper of an internal test. Papers are the subjects dated on
 * the test's timetable; every student of the paper's branch in its semester writes it (no nominal roll). Everyone
 * starts as present and the absentees are unticked, as on the hall attendance sheet.
 */
export class InternalTestAttendancePage extends BasePage {
  readonly path = '/exam-preparation/internal-test-attendance';

  readonly cycleSelect: Locator;
  readonly testSelect: Locator;
  readonly dateSelect: Locator;
  readonly sessionSelect: Locator;
  readonly hallSelect: Locator;

  /** The SAVED / EDITING pill (the abstract line is a status too). */
  readonly status: Locator;
  readonly alert: Locator;
  readonly cancelButton: Locator;
  readonly saveButton: Locator;
  readonly exportButton: Locator;
  readonly printReportButton: Locator;
  readonly printLabelsButton: Locator;

  readonly subjectsPanel: Locator;
  readonly attendancePanel: Locator;
  /** "Total registered: N · Present: P · Absent: A". */
  readonly abstract: Locator;
  readonly studentTable: Locator;
  readonly absenteeTable: Locator;

  constructor(page: Page) {
    super(page);
    this.cycleSelect = page.locator('#ta-cycle');
    this.testSelect = page.locator('#ta-test');
    this.dateSelect = page.locator('#ta-date');
    this.sessionSelect = page.locator('#ta-session');
    this.hallSelect = page.locator('#ta-hall');

    this.status = page.getByRole('status').filter({ hasText: /^(SAVED|EDITING)$/ });
    this.alert = page.getByRole('alert');
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    this.cancelButton = button('Cancel');
    this.saveButton = button('Save');
    this.exportButton = button('Export Attendance');
    this.printReportButton = button('Print Attendance Report');
    this.printLabelsButton = button('Print Answer Booklet Cover Label');

    this.subjectsPanel = page.getByRole('region', { name: 'Subjects', exact: true });
    this.attendancePanel = page.getByRole('region', { name: 'Attendance', exact: true });
    this.abstract = page.getByRole('status', { name: 'Abstract' });
    this.studentTable = this.attendancePanel.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Present', exact: true }) });
    this.absenteeTable = this.attendancePanel.getByRole('table').filter({ hasNot: page.getByRole('columnheader', { name: 'Present', exact: true }) });
  }

  /* ---------- navigation and choices ---------- */

  async open(): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/test-attendance/screen'));
    await this.goto();
    await screen;
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  async semesterValue(semesterNo: number): Promise<string> {
    const option = this.cycleSelect.locator('option', { hasText: new RegExp(`^${escape(semesterOptionLabel(cycleOfSemester(semesterNo)))}( \\(current\\))?$`) });
    await expect(option, `semester ${semesterNo} must be offered`).toHaveCount(1);
    return (await option.getAttribute('value')) as string;
  }

  /** The option value of a test: "<code> · <name>". */
  async testValue(test: InternalTestData): Promise<string> {
    const option = this.testSelect.locator('option', { hasText: new RegExp(`^${escape(`${test.code} · ${test.name}`)}$`) });
    await expect(option, `test ${test.code} must be offered (Setup > Internal Test Settings)`).toHaveCount(1);
    return (await option.getAttribute('value')) as string;
  }

  /** Shows a test of a semester and waits until its first paper is listed. */
  async show(semesterNo: number, test: InternalTestData): Promise<void> {
    const cycleValue = await this.semesterValue(semesterNo);
    if ((await this.cycleSelect.inputValue()) !== cycleValue) await this.cycleSelect.selectOption(cycleValue);
    const testValue = await this.testValue(test);
    if ((await this.testSelect.inputValue()) !== testValue) await this.testSelect.selectOption(testValue);
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
    const first = expectedTestAttendance(test, semesterNo)[0];
    if (first) await expect(this.paperRow(first.entry.subject.code)).toBeVisible();
  }

  async openTest(semesterNo: number, test: InternalTestData): Promise<void> {
    await this.open();
    await this.show(semesterNo, test);
  }

  /* ---------- the subjects list ---------- */

  get paperRows(): Locator {
    return this.subjectsPanel.getByRole('row').filter({ has: this.page.getByRole('cell') });
  }

  paperRow(code: string): Locator {
    return this.paperRows.filter({ hasText: `(${code})` });
  }

  /**
   * How many students a paper can show as writing it: the class of that time, or its later size. The app lists a past
   * test's writers from the class as it is today, so someone who joined later is added (as present) and someone who left
   * is dropped, while the saved present and absent counts stay.
   */
  private sizes(line: TestAttendanceLine): RegExp {
    return new RegExp(`^(${[line.registered, ...line.registeredLater].join('|')})$`);
  }

  /** Registered, present and absent of a paper ("–" until its attendance is taken). */
  async expectPaperCounts(line: TestAttendanceLine, taken: boolean): Promise<void> {
    const cells = this.paperRow(line.entry.subject.code).getByRole('cell');
    await expect(cells.nth(3)).toHaveText(this.sizes(line));
    await expect(cells.nth(4)).toHaveText(taken ? String(line.present) : '–');
    await expect(cells.nth(5)).toHaveText(taken ? String(line.absentees.length) : '–');
  }

  /** The whole line: QP code, subject name (code) with the branch under it, "dd-mm-yyyy FN" and the counts. */
  async expectPaperLine(line: TestAttendanceLine, taken: boolean): Promise<void> {
    const { subject, branch, date } = line.entry;
    const cells = this.paperRow(subject.code).getByRole('cell');
    // The app keeps one Q.P. code per subject and replaces it when a later arrear / supplementary exam gives the
    // subject a new one, so a past test's sheet shows the latest code. Whether a past cycle should keep its own code
    // is EP-04-R1 (still DRAFT, asked of the owner), so either is accepted for now.
    await expect(cells.nth(0)).toHaveText(new RegExp(`^${qpCodeOf(subject)}(A\\d+|S)?$`));
    await expect(cells.nth(1)).toContainText(`${subject.name} (${subject.code})`);
    await expect(cells.nth(1)).toContainText(BRANCH_NAME[branch]);
    await expect(cells.nth(2)).toHaveText(`${dmy(date)} FN`);
    await this.expectPaperCounts(line, taken);
  }

  /** Opens a paper's sheet (on the right) and waits for its students. */
  async choosePaper(line: TestAttendanceLine): Promise<void> {
    await this.paperRow(line.entry.subject.code).click();
    await this.expectSheetOf(line);
  }

  async expectSheetOf(line: TestAttendanceLine): Promise<void> {
    await expect(this.attendancePanel).toContainText(`Attendance · ${line.entry.subject.code}`);
    await expect(async () => expect([line.registered, ...line.registeredLater], `students on the sheet of ${line.entry.subject.code}`).toContain(await this.presentBoxes.count())).toPass({ timeout: 10_000 });
  }

  /* ---------- the sheet ---------- */

  get presentBoxes(): Locator {
    return this.attendancePanel.getByRole('checkbox', { name: /^Present: / });
  }

  presentBox(registerNo: string): Locator {
    return this.attendancePanel.getByRole('checkbox', { name: `Present: ${registerNo}`, exact: true });
  }

  /** The sheet as saved: the absentees unticked and listed, everyone else ticked, and the abstract's counts. */
  async expectSheet(line: TestAttendanceLine): Promise<void> {
    const listed = await this.presentBoxes.count(); // the class of that time, or its later size (see sizes)
    await expect(this.abstract).toContainText(`Total registered: ${listed} · Present: ${listed - line.absentees.length} · Absent: ${line.absentees.length}`);
    const absent = new Set(line.absentees.map((s) => expectedRegisterNo(s)));
    for (const box of await this.presentBoxes.all()) {
      const name = (await box.getAttribute('aria-label')) as string;
      const reg = name.replace('Present: ', '');
      if (absent.has(reg)) await expect(box, `${reg} absent`).not.toBeChecked();
      else await expect(box, `${reg} present`).toBeChecked();
    }
    if (line.absentees.length === 0) {
      await expect(this.attendancePanel.getByText('Nobody is absent.')).toBeVisible();
    } else {
      const rows = this.absenteeTable.getByRole('row').filter({ has: this.page.getByRole('cell') });
      await expect(rows).toHaveCount(line.absentees.length);
      for (const s of line.absentees) await expect(rows.filter({ hasText: expectedRegisterNo(s) })).toContainText(s.name);
    }
  }

  async save(): Promise<void> {
    const saved = this.page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/api/test-attendance'));
    await this.saveButton.click();
    expect((await saved).ok(), `Save failed: ${await this.alert.allTextContents()}`).toBe(true);
    await expect(this.status).toHaveText('SAVED');
  }

  /* ---------- reading and changing a sheet (the spec's checks) ---------- */

  /** Whether a semester is on the "Year · semester" list yet (its end-semester cycle exists). */
  async offersSemester(semesterNo: number): Promise<boolean> {
    const label = new RegExp(`^${escape(semesterOptionLabel(cycleOfSemester(semesterNo)))}( \\(current\\))?$`);
    return (await this.cycleSelect.locator('option', { hasText: label }).count()) > 0;
  }

  /** The subject codes on the paper list, in the screen's order (the code is in brackets after the subject name). */
  async listedPaperCodes(): Promise<string[]> {
    const names = await this.paperRows.locator('td:nth-child(2)').allTextContents();
    return names.map((n) => /\(([A-Z0-9]+)\)/.exec(n)?.[1] ?? n);
  }

  /** Clicks a paper's row without waiting for its sheet (a dirty sheet asks first). */
  async clickPaper(code: string): Promise<void> {
    await this.paperRow(code).click();
  }

  /** The register numbers on the open sheet, top to bottom. */
  async sheetRegisterNos(): Promise<string[]> {
    const labels = await this.presentBoxes.evaluateAll((boxes) => boxes.map((b) => b.getAttribute('aria-label') ?? ''));
    return labels.map((l) => l.replace('Present: ', ''));
  }

  /** A student's row on the open sheet. */
  studentRow(registerNo: string): Locator {
    return this.studentTable.getByRole('row').filter({ has: this.page.getByRole('cell', { name: registerNo, exact: true }) });
  }

  /** Unticks exactly the given register numbers and ticks everyone else; true when anything changed (then Save is needed). */
  async markAbsent(absent: ReadonlySet<string>): Promise<boolean> {
    let changed = false;
    for (const reg of await this.sheetRegisterNos()) {
      const box = this.presentBox(reg);
      const present = !absent.has(reg);
      if ((await box.isChecked()) !== present) {
        await box.setChecked(present);
        changed = true;
      }
    }
    return changed;
  }

  /** Puts a paper's sheet back to exactly these absentees (saving only if it differs), for a test's cleanup. */
  async putBack(semesterNo: number, test: InternalTestData, line: TestAttendanceLine): Promise<void> {
    await this.openTest(semesterNo, test);
    await this.choosePaper(line);
    if (await this.markAbsent(new Set(line.absentees.map((s) => expectedRegisterNo(s))))) await this.save();
  }

  async exportFile(): Promise<Download> {
    const download = this.page.waitForEvent('download');
    await this.exportButton.click();
    return download;
  }

  /** Prints the attendance report, or the answer booklet cover labels, of the sheet on screen. */
  async print(button: Locator): Promise<PrintedSheet[]> {
    return capturePrintedSheets(this.page, () => button.click());
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * One test's attendance in a semester. A paper whose attendance is not taken yet ("–") gets its sheet: the planned
   * absentees unticked, everyone else present, saved. A paper already taken is only checked against the plan. The app
   * saves only after a change, so a sheet with nobody absent is made "changed" by unticking and ticking one box.
   */
  async ensureTest(semesterNo: number, test: InternalTestData): Promise<Record<string, EnsureResult>> {
    const lines = expectedTestAttendance(test, semesterNo);
    const result: Record<string, EnsureResult> = {};
    await this.openTest(semesterNo, test);
    // A database timetabled before 2026-12-21 also holds dated laboratory papers: the app now timetables theory only, so
    // those rows cannot be removed from the screen. They are tolerated; every planned theory paper must be listed.
    await expect(async () => expect(await this.paperRows.count(), `the ${test.code} papers come from its timetable (Internal Test Timetable)`).toBeGreaterThanOrEqual(lines.length)).toPass();
    for (const line of lines) {
      const key = `${test.code} ${line.entry.subject.code}`;
      const cells = this.paperRow(line.entry.subject.code).getByRole('cell');
      await expect(cells.nth(3), `students writing ${key}`).toHaveText(this.sizes(line));
      if (((await cells.nth(4).textContent()) ?? '').trim() === '–') {
        await this.choosePaper(line);
        if (line.absentees.length === 0) {
          const first = this.presentBoxes.first();
          await first.uncheck();
          await first.check();
        }
        for (const s of line.absentees) await this.presentBox(expectedRegisterNo(s)).uncheck();
        await this.save();
        result[key] = 'created';
      } else {
        await this.expectPaperCounts(line, true);
        result[key] = 'verified';
      }
    }
    if (Object.values(result).includes('created')) {
      await this.openTest(semesterNo, test);
      for (const line of lines) await this.expectPaperCounts(line, true);
    }
    return result;
  }

  /** The attendance of every test that has attendance (CIA1 and CIA2) in a semester. */
  async ensureSemester(semesterNo: number): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const test of ATTENDANCE_TESTS) Object.assign(result, await this.ensureTest(semesterNo, test));
    return result;
  }
}
