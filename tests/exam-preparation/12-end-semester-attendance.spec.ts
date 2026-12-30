import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { cycleOfSemester, shortDate } from '../../test-data';
import {
  ATTENDANCE_TEXT,
  absenteesExportTitle,
  absenteesOf,
  arrearPapers,
  attendancePapers,
  type AttendancePaperPlan,
  type PaperStudent,
} from '../../test-data/exam-preparation/end-semester-attendance.data';
import { EndSemesterAttendancePage } from '../../pages/exam-preparation/EndSemesterAttendancePage';
import { ensureExamTimetable } from '../../utils/ensure/ensureExamTimetable';
import { currentBatchSemester } from '../../utils/flow/batchSemester';
import { readAllCellText, readSheetRows } from '../../utils/excel';

/**
 * End Semester Attendance for semester 1 of batch 2022 (END SEMESTER NOV/DEC 2022): the invigilators' sheets of every
 * paper. Nobody is absent in semester 1 (the marks plan's only absence is Naveen Kumar, EC2002, in semester 2).
 */
const SEMESTER = 1;
const cycle = cycleOfSemester(SEMESTER);
const papers = attendancePapers(SEMESTER);
const [first, second] = papers as [AttendancePaperPlan, AttendancePaperPlan];
const [firstStudent] = first.students as [PaperStudent];
// Laboratories and projects are not dated on the timetable, so they add no date to the list.
const dates = [...new Set(papers.flatMap((p) => (p.timetable ? [p.timetable.examDate] : [])))].sort();
const [firstDate] = dates as [string];
/** Where the batch is now; the export test changes a saved sheet for a moment, which it only does in the batch's own semester. */
let batchSemester: number | null = null;

test.describe(`End Semester Attendance (EP-13), batch ${BATCH_YEAR}, semester ${SEMESTER} (${cycle.name})`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    batchSemester = await currentBatchSemester(sharedPage);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(batchSemester === null || batchSemester < SEMESTER, `batch ${BATCH_YEAR} is not in semester ${SEMESTER} yet (current: ${batchSemester ?? 'none'})`);
    // The papers are the timetable's (with their Q.P. codes) and the students are the saved nominal roll's.
    await ensureExamTimetable(sharedPage, SEMESTER);
  });

  test(`every paper of semester ${SEMESTER} has its attendance saved (absentees unticked, or verified when already there)`, async ({ sharedPage }, testInfo) => {
    const result = await new EndSemesterAttendancePage(sharedPage).ensureSemester(SEMESTER);
    testInfo.annotations.push({ type: 'ensure', description: JSON.stringify(result) });
  });

  test('every paper is listed in exam order with its date, registered, present and absent students; semester 1 has no arrears', async ({ sharedPage }) => {
    const att = new EndSemesterAttendancePage(sharedPage);
    expect(arrearPapers(SEMESTER)).toHaveLength(0);
    await att.openSemester(SEMESTER);
    expect(await att.listedCodes()).toEqual(papers.map((p) => p.qpCode));
    for (const p of papers) await att.expectPaperRow(p, true);
    // The first paper is chosen on arrival; a fresh visit shows no SAVED / EDITING pill.
    await expect(att.paperRow(first.qpCode)).toHaveAttribute('aria-selected', 'true');
    await expect(att.panelTitle).toHaveText(`Attendance · ${first.qpCode}`);
    await expect(att.status).toHaveCount(0);
  });

  test('a paper\'s sheet lists its students in register number order, all present, with the abstract and no absentees', async ({ sharedPage }) => {
    const att = new EndSemesterAttendancePage(sharedPage);
    await att.openSemester(SEMESTER);
    await att.choosePaper(second.qpCode);
    await att.expectSheet(second);
    await expect(att.abstract).not.toContainText(ATTENDANCE_TEXT.notTaken);
    // Saved and untouched: nothing to save or cancel; with nobody absent there is nothing to print or export as absentees.
    await expect(att.saveButton).toBeDisabled();
    await expect(att.cancelButton).toBeDisabled();
    await expect(att.printAbsenteesButton).toBeDisabled();
    await expect(att.exportAbsenteesButton).toBeDisabled();
    await expect(att.printReportButton).toBeEnabled();
  });

  test('the sheet shows halls and seats only when the paper\'s session has a saved seating plan', async ({ sharedPage }) => {
    const att = new EndSemesterAttendancePage(sharedPage);
    await att.openSemester(SEMESTER);
    await att.choosePaper(first.qpCode);
    await att.expectHallChoice();
    await att.expectSheet(first);
  });

  test('the printed attendance report lists every student of the paper as present or absent, with the totals', async ({ sharedPage }) => {
    const att = new EndSemesterAttendancePage(sharedPage);
    await att.openSemester(SEMESTER);
    await att.choosePaper(first.qpCode);
    const sheets = await att.print(att.printReportButton);
    expect(sheets).toHaveLength(1);
    expect(sheets[0]?.text).toContain('Attendance report');
    expect(sheets[0]?.text).toContain(`Question paper: ${first.qpCode} · ${first.subject.name} · ${shortDate(first.timetable?.examDate ?? '')}`);
    expect(sheets[0]?.text).toContain(`Registered: ${first.students.length} · Present: ${first.students.length} · Absent: 0`);
    expect(sheets[0]?.rows.map((r) => r.slice(0, 4))).toEqual(first.students.map((s, i) => [String(i + 1), s.registerNo, s.student.name, 'Present']));
    // Nobody is absent, so there is no list of absentees to print or export.
    await expect(att.printAbsenteesButton).toBeDisabled();
    await expect(att.exportAbsenteesButton).toBeDisabled();
  });

  test('a paper with an absentee prints and exports the list of absentees, with nobody else on it', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-13-R5' });
    const EXAM = 2;
    const paper = attendancePapers(EXAM).find((p) => absenteesOf(p).length > 0) as AttendancePaperPlan;
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip((batchSemester ?? 0) <= EXAM, `exam ${EXAM} (the first with an absentee) is not over yet`);
    const absentees = absenteesOf(paper);
    const att = new EndSemesterAttendancePage(sharedPage);
    await att.openSemester(EXAM);
    await att.choosePaper(paper.qpCode);
    const [sheet] = await att.print(att.printAbsenteesButton);
    expect(sheet?.text).toContain('Absentees');
    expect(sheet?.text).toContain(`Registered: ${paper.students.length} · Present: ${paper.students.length - absentees.length} · Absent: ${absentees.length}`);
    expect(sheet?.rows.map((r) => r.slice(0, 3))).toEqual(absentees.map((s, i) => [String(i + 1), s.registerNo, s.student.name]));

    const download = await att.exportAbsentees();
    expect(download.suggestedFilename()).toBe(ATTENDANCE_TEXT.exportFile);
    const rows = await readSheetRows(download, 'Absentees');
    expect(rows[0]?.[0]).toBe(absenteesExportTitle(paper.timetable as NonNullable<AttendancePaperPlan['timetable']>));
    expect(rows.filter((r) => /^\d+$/.test(r[0] ?? '')).map((r) => r.slice(1, 3))).toEqual(absentees.map((s) => [s.registerNo, s.student.name]));
  });

  test('the date and session filters narrow the papers', async ({ sharedPage }) => {
    const att = new EndSemesterAttendancePage(sharedPage);
    await att.openSemester(SEMESTER);
    await expect(att.dateSelect.locator('option')).toHaveText(['All', ...dates.map(shortDate)]);
    await expect(att.sessionSelect.locator('option')).toHaveText(['All', 'FN', 'AN']);
    await att.dateSelect.selectOption(firstDate);
    await expect.poll(() => att.listedCodes()).toEqual(papers.filter((p) => p.timetable?.examDate === firstDate).map((p) => p.qpCode));
    await att.sessionSelect.selectOption('FORENOON');
    await expect.poll(() => att.listedCodes()).toEqual(papers.filter((p) => p.timetable?.examDate === firstDate).map((p) => p.qpCode));
    // Every semester 1 paper is in the forenoon.
    await att.sessionSelect.selectOption('AFTERNOON');
    await expect(att.paperRows).toHaveCount(0);
    await expect(att.papersPanel.getByText(ATTENDANCE_TEXT.noMatch, { exact: true })).toBeVisible();
  });

  test('unticking a student marks the sheet as edited and lists the absentee; Cancel puts the saved sheet back and nothing is saved', async ({ sharedPage }) => {
    const att = new EndSemesterAttendancePage(sharedPage);
    const presentExceptFirst = (s: PaperStudent) => s.registerNo !== firstStudent.registerNo;
    await att.openSemester(SEMESTER);
    await att.choosePaper(first.qpCode);
    await att.setPresent(firstStudent.registerNo, false);
    await expect(att.status).toHaveText('EDITING');
    await att.expectSheet(first, presentExceptFirst);
    await expect(att.saveButton).toBeEnabled();
    await expect(att.cancelButton).toBeEnabled();
    // Printing and exporting wait for the save.
    await expect(att.printReportButton).toBeDisabled();
    await expect(att.exportAbsenteesButton).toBeDisabled();
    await att.cancelButton.click();
    await expect(att.status).toHaveCount(0);
    await att.expectSheet(first);
    await att.openSemester(SEMESTER);
    await att.expectPaperRow(first, true);
    await att.choosePaper(first.qpCode);
    await att.expectSheet(first);
  });

  test('choosing another paper drops unsaved ticks without asking (this screen has no discard prompt), and nothing is saved', async ({ sharedPage }) => {
    const att = new EndSemesterAttendancePage(sharedPage);
    await att.openSemester(SEMESTER);
    await att.choosePaper(first.qpCode);
    await att.setPresent(firstStudent.registerNo, false);
    await expect(att.status).toHaveText('EDITING');
    await att.choosePaper(second.qpCode);
    await expect(att.page.getByRole('alertdialog', { name: 'Confirm' })).toHaveCount(0);
    await expect(att.status).toHaveCount(0);
    await att.choosePaper(first.qpCode);
    await att.expectSheet(first);
    await att.openSemester(SEMESTER);
    await att.expectPaperRow(first, true);
  });

  test('a saved absentee can be exported to Excel; the sheet is put back afterwards', async ({ sharedPage }) => {
    // eslint-disable-next-line playwright/no-skipped-test -- only while semester 1 is the batch's current one: later its sheets feed marks already entered
    test.skip(batchSemester !== SEMESTER, `semester ${SEMESTER} is no longer current (now ${batchSemester}); its saved sheets are left alone`);
    const att = new EndSemesterAttendancePage(sharedPage);
    const presentExceptFirst = (s: PaperStudent) => s.registerNo !== firstStudent.registerNo;
    try {
      await att.openSemester(SEMESTER);
      await att.choosePaper(first.qpCode);
      await att.setPresent(firstStudent.registerNo, false);
      await att.save();
      await att.expectSheet(first, presentExceptFirst);
      await expect(att.paperRow(first.qpCode).getByRole('cell').nth(5)).toHaveText('1');
      await expect(att.printAbsenteesButton).toBeEnabled();
      const download = await att.exportAbsentees();
      expect(download.suggestedFilename()).toBe(ATTENDANCE_TEXT.exportFile);
      const file = test.info().outputPath(ATTENDANCE_TEXT.exportFile);
      await download.saveAs(file);
      const cells = await readAllCellText(file);
      expect(cells).toContain(absenteesExportTitle(first.timetable as NonNullable<AttendancePaperPlan['timetable']>));
      expect(cells).toEqual(expect.arrayContaining(['S.No', 'Register No.', 'Student name', firstStudent.registerNo, firstStudent.student.name]));
      // Only the absentee is in the file.
      for (const s of first.students.slice(1)) expect(cells).not.toContain(s.registerNo);
    } finally {
      await att.restorePaper(cycle, first);
    }
    await att.openSemester(SEMESTER);
    await att.expectPaperRow(first, true);
  });
});
