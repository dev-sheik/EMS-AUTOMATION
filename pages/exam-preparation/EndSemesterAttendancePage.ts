import { Download, Locator, Page, expect } from '@playwright/test';
import { ExamCycleData, cycleOfSemester } from '../../test-data';
import { AttemptCycle } from '../../test-data/results/marks-plan.data';
import {
  ATTENDANCE_TEXT,
  AttendancePaperPlan,
  PaperStudent,
  absenteesOf,
  abstractText,
  attendancePapers,
  paperDateText,
  paperNameText,
} from '../../test-data/exam-preparation/end-semester-attendance.data';
import type { EnsureResult } from '../setup/ProgrammesBranchesPage';
import { PrintedSheet, capturePrintedSheets } from '../../utils/print';
import { PaperScreenPage } from './PaperScreenPage';
import { expectRows } from '../../utils/table';

/**
 * End Semester Attendance (EP-13): for each question paper of an exam cycle, who was present. Everyone starts present;
 * absentees are unticked and the whole paper is saved. A saved sheet leaves the absentees out of dummy numbering.
 */
export class EndSemesterAttendancePage extends PaperScreenPage {
  readonly path = '/exam-preparation/end-semester-attendance';

  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly hallSelect: Locator;
  readonly hallNote: Locator;
  readonly printReportButton: Locator;
  readonly printAbsenteesButton: Locator;
  readonly exportAbsenteesButton: Locator;
  /** "Total registered: N · Present: P · Absent: A". */
  readonly abstract: Locator;
  readonly studentRows: Locator;
  readonly absenteesTable: Locator;

  constructor(page: Page) {
    super(page, 'at', 'exam-attendance', 'Attendance');
    this.saveButton = this.panel.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = this.panel.getByRole('button', { name: 'Cancel', exact: true });
    this.hallSelect = page.locator('#at-hall');
    this.hallNote = this.hallSelect.locator('xpath=following-sibling::span[1]');
    this.printReportButton = this.panel.getByRole('button', { name: 'Print Attendance Report', exact: true });
    this.printAbsenteesButton = this.panel.getByRole('button', { name: 'Print Absentees', exact: true });
    this.exportAbsenteesButton = this.panel.getByRole('button', { name: 'Export Absentees', exact: true });
    this.abstract = page.getByRole('status', { name: 'Abstract', exact: true });
    // The sheet is the panel's table with the Present column; the absentees list is the one with a plain Name column.
    this.studentRows = this.panel
      .getByRole('table')
      .filter({ has: page.getByRole('columnheader', { name: 'Present', exact: true }) })
      .getByRole('row')
      .filter({ has: page.getByRole('cell') });
    this.absenteesTable = this.panel.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Name', exact: true }) });
  }

  async openSemester(semesterNo: number): Promise<void> {
    await this.openCycle(cycleOfSemester(semesterNo));
  }

  presentBox(registerNo: string): Locator {
    return this.page.getByRole('checkbox', { name: `Present: ${registerNo}`, exact: true });
  }

  studentRow(registerNo: string): Locator {
    return this.studentRows.filter({ has: this.presentBox(registerNo) });
  }

  /* ---------- checks ---------- */

  /**
   * The paper's line: Q.P. code, subject, date and session (regular papers; an arrear paper's date is the timetable's),
   * registered, and present / absent once taken ("–" before).
   */
  async expectPaperRow(paper: AttendancePaperPlan, taken: boolean): Promise<void> {
    const cells = this.paperRow(paper.qpCode).getByRole('cell');
    await expect(cells.nth(1)).toHaveText(paperNameText(paper.subject.name));
    if (paper.timetable) await expect(cells.nth(2)).toHaveText(paperDateText(paper.timetable));
    const absent = absenteesOf(paper).length;
    await expect(cells.nth(3)).toHaveText(String(paper.students.length));
    await expect(cells.nth(4)).toHaveText(taken ? String(paper.students.length - absent) : '–');
    await expect(cells.nth(5)).toHaveText(taken ? String(absent) : '–');
  }

  /**
   * The chosen paper's sheet: every registered student in register number order with name and the Present tick as
   * `presentOf` says (the plan's by default), the abstract and the absentees list.
   */
  async expectSheet(paper: AttendancePaperPlan, presentOf: (s: PaperStudent) => boolean = (s) => s.present): Promise<void> {
    // Every line of the sheet at once: number, register number, name and the Present tick.
    await expectRows(
      this.studentRows,
      (row) => [...row.cells.slice(0, 3), row.boxes[0]?.checked ?? false],
      paper.students.map((s, i) => [String(i + 1), s.registerNo, s.student.name, presentOf(s)]),
    );
    const absentees = paper.students.filter((s) => !presentOf(s));
    await expect(this.abstract).toContainText(abstractText(paper.students.length, absentees.length));
    if (absentees.length === 0) {
      await expect(this.panel.getByText(ATTENDANCE_TEXT.nobodyAbsent, { exact: true })).toBeVisible();
    } else {
      const rows = this.absenteesTable.getByRole('row').filter({ has: this.page.getByRole('cell') });
      await expect(rows).toHaveCount(absentees.length);
      for (const [i, s] of absentees.entries()) {
        await expect(rows.nth(i).getByRole('cell')).toHaveText([String(i + 1), s.registerNo, s.student.name]);
      }
    }
  }

  /**
   * The hall choice: with a saved seating plan for the paper's session the sheet shows each student's hall and seat and
   * the hall filter offers the halls used; without one the filter is off and the screen says how to get one.
   * Returns whether the paper has seats.
   */
  async expectHallChoice(): Promise<boolean> {
    const hasSeats = await this.hallSelect.isEnabled();
    const headers = this.panel.getByRole('table').first().getByRole('columnheader');
    if (hasSeats) {
      await expect(this.hallNote).toHaveText(ATTENDANCE_TEXT.withSeats);
      await expect(headers).toHaveText(['S.No', 'Register No.', 'Name of the student', 'Hall', 'Seat', 'Present']);
      await expect(this.hallSelect.locator('option').first()).toHaveText('All halls');
    } else {
      await expect(this.hallNote).toHaveText(ATTENDANCE_TEXT.noSeats);
      await expect(headers).toHaveText(['S.No', 'Register No.', 'Name of the student', 'Present']);
      await expect(this.hallSelect.locator('option')).toHaveText(['All halls']);
    }
    return hasSeats;
  }

  /* ---------- actions ---------- */

  async setPresent(registerNo: string, present: boolean): Promise<void> {
    await this.presentBox(registerNo).setChecked(present);
  }

  async save(): Promise<void> {
    const saved = this.page.waitForResponse((r) => r.request().method() === 'PUT' && /\/api\/exam-attendance$/.test(new URL(r.url()).pathname));
    await this.saveButton.click();
    expect((await saved).ok(), `attendance must save: ${await this.alert.allTextContents()}`).toBe(true);
    await expect(this.status).toHaveText('SAVED');
  }

  /** Puts a paper's saved sheet back to the plan after a test changed it (saves only when something differs). */
  async restorePaper(cycle: ExamCycleData, paper: AttendancePaperPlan): Promise<void> {
    await this.openCycle(cycle);
    await this.choosePaper(paper.qpCode);
    for (const s of paper.students) await this.setPresent(s.registerNo, s.present);
    if ((await this.status.count()) > 0 && (await this.status.textContent()) === 'EDITING') await this.save();
    await this.expectSheet(paper);
  }

  async exportAbsentees(): Promise<Download> {
    return this.download(this.exportAbsenteesButton);
  }

  /** Prints the attendance report, or the list of absentees, of the paper on screen. */
  async print(button: Locator): Promise<PrintedSheet[]> {
    return capturePrintedSheets(this.page, () => button.click());
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * One paper's sheet. Not taken yet: the plan's absentees are unticked and the sheet is saved ('created'). Taken: every
   * tick is checked against the plan ('verified'); a different saved sheet fails, it is never overwritten.
   */
  async ensurePaper(paper: AttendancePaperPlan): Promise<EnsureResult> {
    await this.choosePaper(paper.qpCode);
    await expect(this.studentRows, `${paper.qpCode}: the registered students`).toHaveCount(paper.students.length);
    const taken = (await this.paperRow(paper.qpCode).getByRole('cell').nth(4).textContent())?.trim() !== '–';
    if (taken) {
      await this.expectSheet(paper);
      return 'verified';
    }
    await expect(this.abstract).toContainText(ATTENDANCE_TEXT.notTaken);
    for (const s of absenteesOf(paper)) await this.setPresent(s.registerNo, false);
    await this.save();
    await this.expectSheet(paper);
    return 'created';
  }

  /**
   * The attendance of every paper of a cycle: `attempt` names the cycle in the marks plan (the semester, or
   * 'SUPPLEMENTARY'), `cycle` is the exam cycle on screen. The screen must list exactly the plan's papers (regular and
   * arrear); after any save the cycle is visited afresh and every line checked again.
   */
  async ensureCycle(cycle: ExamCycleData, attempt: AttemptCycle): Promise<Record<string, EnsureResult>> {
    const papers = attendancePapers(attempt);
    const result: Record<string, EnsureResult> = {};
    await this.openCycle(cycle);
    expect((await this.listedCodes()).sort(), `the papers of ${cycle.name} (regular and arrear) must all be on the timetable with a Q.P. code`).toEqual(
      papers.map((p) => p.qpCode).sort(),
    );
    for (const paper of papers) result[paper.qpCode] = await this.ensurePaper(paper);
    if (Object.values(result).includes('created')) await this.openCycle(cycle);
    for (const paper of papers) await this.expectPaperRow(paper, true);
    return result;
  }

  async ensureSemester(semesterNo: number): Promise<Record<string, EnsureResult>> {
    return this.ensureCycle(cycleOfSemester(semesterNo), semesterNo);
  }
}
