import { test, expect } from '../../fixtures/auth.fixture';
import { IndividualMarkEntryPage } from '../../pages/results/IndividualMarkEntryPage';
import { LATERAL_STUDENTS, STUDENTS, type StudentData, cycleOfSemester, expectedRegisterNo } from '../../test-data';
import { INDIVIDUAL_TEXT, papersOfStudent } from '../../test-data/results/individual-mark-entry.data';
import { plannedOutcome } from '../../test-data/results/marks-plan.data';

/**
 * Individual Mark Entry (RS-02): one student's registered subjects in an exam cycle, for single corrections ordered by
 * the COE. Checked against the owner's confirmed rules (2026-12-24):
 * - RS-02-R1: a student is found by register, roll or admission number, only among those on the cycle's nominal roll;
 *   a number two students share must be given as the register number;
 * - RS-02-R2: only the subjects the student is registered for in that cycle are shown;
 * - RS-02-R7: nothing can be changed once the cycle is published.
 *
 * Every regular cycle of batch 2022 is published by now and the supplementary result is not finalized (an app finding,
 * CLAUDE.md section 9), so no correction can be saved here: the corrections themselves (marks above the maximum, a
 * re-totalled mark) wait for an unpublished, finalized cycle. The lookups and the published state are checked.
 */
const SEMESTER = 2;
const cycle = cycleOfSemester(SEMESTER);
const byAdmission = (no: string) => STUDENTS.find((s) => s.admissionNo === no) as StudentData;
// Bharath Kumar writes semester 2's papers and his semester-1 arrear in the same cycle.
const arrearStudent = byAdmission(STUDENTS.find((s) => plannedOutcome(s.admissionNo, 'CS1003'))?.admissionNo as string);
const karthik = STUDENTS[0] as StudentData;
const sharedRoll = karthik.rollNo;
// A roll number only one student on the roll has. With full classes both branches use every number up to 100, so it is the
// lateral entry student's, who is on the rolls from semester 3 (there is none with batch 2022 alone and full classes).
const alone = STUDENTS.find((s) => STUDENTS.filter((o) => o.rollNo === s.rollNo).length === 1);
const lateral = LATERAL_STUDENTS[0];
const byRoll = alone ? { student: alone, semester: SEMESTER } : lateral ? { student: lateral, semester: lateral.lateralFrom as number } : undefined;
const lookups: readonly [string, StudentData, string, number][] = [
  ['register number', karthik, expectedRegisterNo(karthik), SEMESTER],
  ['admission number', karthik, karthik.admissionNo, SEMESTER],
  ...(byRoll ? [['roll number', byRoll.student, byRoll.student.rollNo, byRoll.semester] as [string, StudentData, string, number]] : []),
];

test.describe(`Individual Mark Entry (RS-02), semester ${SEMESTER}`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    const ie = new IndividualMarkEntryPage(sharedPage);
    await ie.openStudent(cycle, karthik);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(!(await ie.isPublished()), `semester ${SEMESTER}'s results are not published yet (the full flow publishes them)`);
  });

  test('a student is found by register number, by admission number, and by a roll number only they have', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-02-R1' });
    const ie = new IndividualMarkEntryPage(sharedPage);
    for (const [how, student, query, semester] of lookups) {
      await test.step(`${how} ${query}`, async () => {
        await ie.open();
        await ie.chooseCycle(cycleOfSemester(semester));
        await ie.get(query);
        await ie.expectStudent(student, semester);
      });
    }
  });

  test('a roll number two students share is refused: the register number is needed', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-02-R1' });
    const ie = new IndividualMarkEntryPage(sharedPage);
    expect(STUDENTS.filter((s) => s.rollNo === sharedRoll).length, `roll ${sharedRoll} is in both branches`).toBeGreaterThan(1);
    await ie.open();
    await ie.chooseCycle(cycle);
    await ie.get(sharedRoll);
    await expect(ie.alert).toContainText(INDIVIDUAL_TEXT.ambiguous(sharedRoll));
    await expect(ie.table).toHaveCount(0);
  });

  test('a number nobody on the cycle\'s nominal roll has is refused', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-02-R1' });
    const ie = new IndividualMarkEntryPage(sharedPage);
    await ie.open();
    await ie.chooseCycle(cycle);
    await ie.get(INDIVIDUAL_TEXT.unknownNumber);
    await expect(ie.alert).toContainText(INDIVIDUAL_TEXT.notOnRoll(INDIVIDUAL_TEXT.unknownNumber));
  });

  test('only the subjects the student is registered for in the cycle are shown: the semester\'s papers and the arrear, with their marks', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-02-R2' });
    const ie = new IndividualMarkEntryPage(sharedPage);
    const papers = papersOfStudent(arrearStudent, SEMESTER);
    expect(papers.some((l) => l.kind === 'ARREAR'), `${arrearStudent.name} writes an arrear in semester ${SEMESTER}`).toBe(true);
    await ie.openStudent(cycle, arrearStudent);
    await ie.expectPapers(papers);
  });

  test('a published cycle can no longer be changed: every mark and status box is disabled, and so is Save', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-02-R7' });
    const ie = new IndividualMarkEntryPage(sharedPage);
    await ie.openStudent(cycle, arrearStudent);
    await expect(ie.region.getByText(INDIVIDUAL_TEXT.published)).toBeVisible();
    for (const l of papersOfStudent(arrearStudent, SEMESTER)) {
      await expect(ie.ciaBox(l.subject.code), `${l.subject.code} CIA`).toBeDisabled();
      await expect(ie.eseBox(l.subject.code), `${l.subject.code} ESE`).toBeDisabled();
      await expect(ie.statusSelect(l.subject.code), `${l.subject.code} status`).toBeDisabled();
    }
    await expect(ie.saveButton).toBeDisabled();
  });
});
