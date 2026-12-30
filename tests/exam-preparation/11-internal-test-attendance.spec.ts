import { test, expect } from '../../fixtures/auth.fixture';
import { InternalTestAttendancePage } from '../../pages/exam-preparation/InternalTestAttendancePage';
import { SEMESTERS } from '../../test-data/setup/subjects.data';
import { expectedRegisterNo } from '../../test-data/setup/students.data';
import {
  ATTENDANCE_TESTS,
  TEST_ATTENDANCE_TEXT,
  TEST_WITHOUT_ATTENDANCE,
  type TestAttendanceLine,
  expectedTestAttendance,
  firstWrittenElective,
  subjectsWithoutTest,
  testPapers,
  testWriters,
} from '../../test-data/exam-preparation/internal-tests.data';
import { ensureInternalTestAttendance } from '../../utils/ensure/ensureInternalTestAttendance';
import { onceConfirm } from '../../utils/confirm';
import { readSheetRows } from '../../utils/excel';

/**
 * Internal Test Attendance (EP-12), against the rules the owner confirmed (2026-12-24):
 * - EP-12-R1: attendance is taken only for papers on the test's timetable: written papers (Theory, Theory-cum-practical),
 *   never a laboratory, project or internship.
 * - EP-12-R2: the sheet holds exactly the students who write the subject: the branch's students in that semester, and
 *   for an elective only those who chose it.
 * - EP-12-R3: everyone is present until marked absent; saving replaces the paper's whole sheet.
 *
 * The full flow takes every semester's CIA1 / CIA2 attendance; this spec verifies semester 1's and changes one sheet
 * only to put it back exactly as it was (restored in a finally and checked after a reload). The screen is not locked by
 * publication, so a published semester is still editable here.
 */
const SEMESTER = 1;
const ELECTIVE_SEMESTER = 5;
const semesters = Array.from({ length: SEMESTERS }, (_, i) => i + 1);
const CIA1 = ATTENDANCE_TESTS[0] as (typeof ATTENDANCE_TESTS)[number];
const lines = expectedTestAttendance(CIA1, SEMESTER);
/** A paper with a planned absentee (semester 1 CIA1: Naveen Kumar at EC1002), for the "whole sheet" check. */
const withAbsentee = lines.find((l) => l.absentees.length > 0) as TestAttendanceLine;
/** Two papers with nobody absent, for the unsaved-change prompt. */
const [plainA, plainB] = lines.filter((l) => l.absentees.length === 0) as [TestAttendanceLine, TestAttendanceLine];
const absentRegs = (line: TestAttendanceLine) => new Set(line.absentees.map((s) => expectedRegisterNo(s)));

test.describe('Internal Test Attendance (EP-12)', () => {
  test.describe.configure({ mode: 'serial' });

  test(`semester ${SEMESTER}: the attendance of every test that has it is on record (created if missing, else verified)`, async ({ sharedPage }, testInfo) => {
    const result = await ensureInternalTestAttendance(sharedPage, SEMESTER);
    for (const [item, outcome] of Object.entries(result)) testInfo.annotations.push({ type: 'ensure', description: `${item}: ${outcome}` });
    expect(Object.keys(result), 'every CIA1 / CIA2 paper of the semester is covered').toHaveLength(lines.length * ATTENDANCE_TESTS.length);
  });

  test(`semester ${SEMESTER}: each paper's sheet shows its planned absentees unticked and listed, everyone else present`, async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-12-R3' });
    const att = new InternalTestAttendancePage(sharedPage);
    for (const test of ATTENDANCE_TESTS) {
      await att.openTest(SEMESTER, test);
      for (const line of expectedTestAttendance(test, SEMESTER)) {
        await att.expectPaperLine(line, true);
        await att.choosePaper(line);
        await att.expectSheet(line);
      }
    }
  });

  for (const n of semesters) {
    test(`semester ${n}: the papers offered are exactly the written papers on the ${CIA1.code} timetable, no laboratory or project`, async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'EP-12-R1' });
      const att = new InternalTestAttendancePage(sharedPage);
      await att.open();
      // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
      test.skip(!(await att.offersSemester(n)), `semester ${n} has not been held yet`);
      await att.show(n, CIA1);
      const expected = expectedTestAttendance(CIA1, n).map((l) => l.entry.subject.code);
      await expect(async () => expect([...(await att.listedPaperCodes())].sort()).toEqual([...expected].sort())).toPass();
      const listed = await att.listedPaperCodes();
      for (const subject of [...subjectsWithoutTest('CSE', n), ...subjectsWithoutTest('ECE', n)]) {
        expect(listed, `${subject.code} (${subject.category}) has no written test`).not.toContain(subject.code);
      }
    });
  }

  test('a sheet never saved shows every student present, with the "not taken yet" note and "–" counts', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-12-R3' });
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(TEST_WITHOUT_ATTENDANCE === undefined, 'every internal test of the data set takes attendance, so no sheet is left unsaved');
    const model = TEST_WITHOUT_ATTENDANCE as NonNullable<typeof TEST_WITHOUT_ATTENDANCE>;
    const att = new InternalTestAttendancePage(sharedPage);
    await att.openTest(SEMESTER, model);
    const untaken = att.paperRows.filter({ has: sharedPage.getByRole('cell', { name: TEST_ATTENDANCE_TEXT.notTakenCount, exact: true }) });
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip((await untaken.count()) === 0, `every ${model.code} paper of semester ${SEMESTER} already has attendance saved by someone`);
    await untaken.first().click();
    await expect(att.abstract).toContainText(TEST_ATTENDANCE_TEXT.notTakenNote);
    const regs = await att.sheetRegisterNos();
    expect(regs.length, 'the unsaved sheet still lists its students').toBeGreaterThan(0);
    for (const reg of regs) await expect(att.presentBox(reg), `${reg} present by default`).toBeChecked();
    await expect(att.abstract).toContainText(`Total registered: ${regs.length} · Present: ${regs.length} · Absent: 0`);
    await expect(att.attendancePanel.getByText(TEST_ATTENDANCE_TEXT.nobodyAbsent)).toBeVisible();
    await expect(att.saveButton, 'nothing to save until someone is marked absent').toBeDisabled();
  });

  test(`saving replaces the whole sheet: on ${withAbsentee.entry.subject.code} the old absentee becomes present and a new one absent, then all is put back`, async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-12-R3' });
    const att = new InternalTestAttendancePage(sharedPage);
    const planned = absentRegs(withAbsentee);
    const newcomer = testWriters(withAbsentee.entry.subject, SEMESTER).find((w) => !planned.has(w.registerNo)) as ReturnType<typeof testWriters>[number];
    const changed: TestAttendanceLine = { ...withAbsentee, absentees: [newcomer.student], present: withAbsentee.registered - 1 };

    await att.openTest(SEMESTER, CIA1);
    await att.choosePaper(withAbsentee);
    await att.expectSheet(withAbsentee);
    try {
      expect(await att.markAbsent(new Set([newcomer.registerNo])), 'the sheet changes').toBe(true);
      await expect(att.status).toHaveText('EDITING');
      await att.save();

      // After a reload only the newcomer is absent: the earlier absentee was not kept alongside.
      await att.openTest(SEMESTER, CIA1);
      await att.expectPaperCounts(changed, true);
      await att.choosePaper(withAbsentee);
      await att.expectSheet(changed);
    } finally {
      await att.putBack(SEMESTER, CIA1, withAbsentee);
    }
    await att.openTest(SEMESTER, CIA1);
    await att.expectPaperCounts(withAbsentee, true);
    await att.choosePaper(withAbsentee);
    await att.expectSheet(withAbsentee);
  });

  test(`the report, the Excel file and the answer booklet labels of ${withAbsentee.entry.subject.code} agree with its sheet; an absentee gets no label`, async ({ sharedPage }) => {
    const att = new InternalTestAttendancePage(sharedPage);
    const { subject, date } = withAbsentee.entry;
    const absent = absentRegs(withAbsentee);
    await att.openTest(SEMESTER, CIA1);
    await att.choosePaper(withAbsentee);
    const onSheet = await att.sheetRegisterNos();
    const expected = onSheet.map((r) => `${r} ${absent.has(r) ? 'Absent' : 'Present'}`);

    const [report] = await att.print(att.printReportButton);
    expect(report?.text).toContain(`${CIA1.name}: attendance report`);
    expect(report?.text).toContain(`Subject: ${subject.code} · ${subject.name}`);
    expect(report?.text).toContain(`${date.split('-').reverse().join('-')} FN`);
    expect(report?.text).toContain(`Registered: ${onSheet.length} · Present: ${onSheet.length - absent.size} · Absent: ${absent.size}`);
    expect(report?.rows.map((r) => `${r[1]} ${r[3]}`)).toEqual(expected);

    const rows = await readSheetRows(await att.exportFile(), 'Attendance');
    expect(rows[0]?.[0]).toBe(`${CIA1.name} attendance: ${subject.code} ${subject.name} ${date} FN`);
    expect(rows.filter((r) => /^\d+$/.test(r[0] ?? '')).map((r) => `${r[1]} ${r[3]}`)).toEqual(expected);

    const labels = await att.print(att.printLabelsButton);
    // Each label's barcode has the register number under it.
    expect(labels.flatMap((sheet) => sheet.drawn)).toEqual(onSheet.filter((r) => !absent.has(r)));
  });

  test('Save and Cancel wake up only after a change, and Cancel puts the sheet back as saved', async ({ sharedPage }) => {
    const att = new InternalTestAttendancePage(sharedPage);
    const student = testWriters(plainA.entry.subject, SEMESTER)[0] as ReturnType<typeof testWriters>[number];
    await att.openTest(SEMESTER, CIA1);
    await att.choosePaper(plainA);
    await expect(att.saveButton).toBeDisabled();
    await expect(att.cancelButton).toBeDisabled();

    await att.presentBox(student.registerNo).uncheck();
    await expect(att.status).toHaveText('EDITING');
    await expect(att.saveButton).toBeEnabled();
    await expect(att.cancelButton).toBeEnabled();
    // Counted from the sheet: the app also lists who joined the class later (EP-12-R2, checked in the group below).
    await expect(att.abstract).toContainText(`Present: ${(await att.presentBoxes.count()) - 1} · Absent: 1`);

    await att.cancelButton.click();
    await expect(att.presentBox(student.registerNo)).toBeChecked();
    await expect(att.saveButton).toBeDisabled();
    await att.expectSheet(plainA);
  });

  test('leaving a changed sheet asks "Discard your unsaved changes?": No stays on it, Yes moves on and nothing is saved', async ({ sharedPage }) => {
    const att = new InternalTestAttendancePage(sharedPage);
    const student = testWriters(plainA.entry.subject, SEMESTER)[0] as ReturnType<typeof testWriters>[number];
    const box = att.presentBox(student.registerNo);
    await att.openTest(SEMESTER, CIA1);
    await att.choosePaper(plainA);
    try {
      await box.uncheck();
      await expect(att.status).toHaveText('EDITING');

      let asked = '';
      onceConfirm(sharedPage, async (d) => {
        asked = d.message();
        await d.dismiss();
      });
      await att.clickPaper(plainB.entry.subject.code);
      await expect.poll(() => asked).toBe(TEST_ATTENDANCE_TEXT.discardPrompt);
      await expect(att.attendancePanel).toContainText(`Attendance · ${plainA.entry.subject.code}`);
      await expect(box).not.toBeChecked();
      await expect(att.status).toHaveText('EDITING');

      onceConfirm(sharedPage, (d) => d.accept());
      await att.clickPaper(plainB.entry.subject.code);
      await att.expectSheetOf(plainB);
      await expect(att.status).toHaveCount(0);

      // Nothing was saved, so the reloaded sheet is exactly as before.
      await att.openTest(SEMESTER, CIA1);
      await att.expectPaperCounts(plainA, true);
      await att.choosePaper(plainA);
      await att.expectSheet(plainA);
    } finally {
      await att.putBack(SEMESTER, CIA1, plainA);
    }
  });
});

/**
 * EP-12-R2 is not followed by the app yet (CLAUDE.md, section 9): an elective's sheet lists the whole branch, and a past
 * sheet lists today's class, so semester 1's holds the student who joined in semester 3. A group of its own, not serial,
 * so these failures do not stop the other tests.
 */
test.describe('Internal Test Attendance (EP-12): who is on the sheet', () => {
  for (const branch of ['CSE', 'ECE'] as const) {
    test(`semester ${SEMESTER} ${branch}: a regular paper's sheet lists exactly the branch's students of that semester, in register-number order`, async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'EP-12-R2' });
      const line = lines.find((l) => l.entry.branch === branch) as TestAttendanceLine;
      const writers = testWriters(line.entry.subject, SEMESTER);
      const att = new InternalTestAttendancePage(sharedPage);
      await att.openTest(SEMESTER, CIA1);
      await expect(att.paperRow(line.entry.subject.code).getByRole('cell').nth(3)).toHaveText(String(writers.length));
      await att.choosePaper(line);
      expect(await att.sheetRegisterNos()).toEqual(writers.map((w) => w.registerNo));
      for (const w of writers) await expect(att.studentRow(w.registerNo)).toContainText(w.student.name);
    });
  }

  test(`semester ${ELECTIVE_SEMESTER}: an elective's sheet lists only the students who chose it (nobody chose one in this batch)`, async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-12-R2' });
    const elective = firstWrittenElective('CSE', ELECTIVE_SEMESTER);
    expect(elective, `the CSE curriculum has a written elective in semester ${ELECTIVE_SEMESTER}`).toBeDefined();
    const subject = elective as NonNullable<typeof elective>;
    const writers = testWriters(subject, ELECTIVE_SEMESTER);
    const att = new InternalTestAttendancePage(sharedPage);
    await att.open();
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(!(await att.offersSemester(ELECTIVE_SEMESTER)), `semester ${ELECTIVE_SEMESTER} has not been held yet`);
    await att.show(ELECTIVE_SEMESTER, CIA1);
    // The elective is a written paper, so it is on the test's timetable (EP-08) and listed here (EP-12-R1).
    expect(testPapers('CSE', ELECTIVE_SEMESTER).map((s) => s.code)).toContain(subject.code);
    await expect(att.paperRow(subject.code).getByRole('cell').nth(3), `${subject.code}: only those who chose it are registered`).toHaveText(String(writers.length));
    await att.clickPaper(subject.code);
    await expect(att.attendancePanel).toContainText(`Attendance · ${subject.code}`);
    await expect(att.presentBoxes, `${subject.code}: nobody who did not choose it can be marked`).toHaveCount(writers.length);
  });
});
