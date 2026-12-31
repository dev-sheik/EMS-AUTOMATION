import { IS_THROWAWAY_DATABASE, THROWAWAY_REASON } from '../../config';
import { test, expect } from '../../fixtures/auth.fixture';
import { IndividualMarkEntryPage } from '../../pages/results/IndividualMarkEntryPage';
import { MarkEntryPage } from '../../pages/results/MarkEntryPage';
import { LATERAL_STUDENTS, SEMESTERS, STUDENTS, type StudentData, cycleOfSemester, expectedRegisterNo } from '../../test-data';
import { type EntryLine, type PracticalSheet, practicalSheets } from '../../test-data/results/external-marks.data';
import { INDIVIDUAL_TEXT, NOT_A_MARK, WITHHELD_OUTCOME, corrected, papersOfStudent } from '../../test-data/results/individual-mark-entry.data';
import { plannedOutcome } from '../../test-data/results/marks-plan.data';
import { onceConfirm } from '../../utils/confirm';
import { publishAgain, takeResultsBack } from '../../utils/flow/reopenedResults';

/**
 * Individual Mark Entry (RS-02): one student's registered subjects in an exam cycle, for single corrections ordered by
 * the COE. Checked against the owner's confirmed rules (2026-12-24):
 * - RS-02-R1: a student is found by register, roll or admission number, only among those on the cycle's nominal roll;
 *   a number two students share must be given as the register number;
 * - RS-02-R2: only the subjects the student is registered for in that cycle are shown;
 * - RS-02-R7: nothing can be changed once the cycle is published.
 *
 * Every regular cycle is published once the flow has passed it, so the corrections themselves (marks above the maximum, a
 * re-totalled mark) are tried in the second group: it takes the last exam's results back first and publishes them again at
 * the end, which leaves entries in the audit history for good, so it runs only on a throwaway copy of the database.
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

/* ---------- a mark corrected after the results are taken back ---------- */

// The last exam: no later exam has grown out of its results. Its first practical sheet (the project work) is used, because
// uploading that sheet once more brings back the valuation marks a correction clears.
const LAST = SEMESTERS;
const lastCycle = cycleOfSemester(LAST);
const project = practicalSheets(LAST)[0] as PracticalSheet;
const [first, second] = project.students.filter((s) => s.line.result === 'PASS') as [EntryLine, EntryLine];
const line = first.line;
const { code, internalMax, externalMax, externalMin } = line.subject;

/** Another mark within the maximum: `by` more, or less where that would be too much. */
const otherMark = (mark: number, max: number, by: number) => (mark + by <= max ? mark + by : mark - by);

test.describe(`Individual Mark Entry (RS-02), corrections after the semester ${LAST} results are taken back`, () => {
  test.describe.configure({ mode: 'serial' });
  let ready = false;

  test.beforeAll(async ({ sharedPage }) => {
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(!IS_THROWAWAY_DATABASE, THROWAWAY_REASON);
    const ie = new IndividualMarkEntryPage(sharedPage);
    await ie.openStudent(lastCycle, line.student);
    ready = await ie.isPublished();
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(!ready, `semester ${LAST}'s results are not published yet (the full flow publishes them)`);
    await takeResultsBack(sharedPage, LAST);
  });

  test.beforeEach(async ({ sharedPage }) => {
    await new IndividualMarkEntryPage(sharedPage).openStudent(lastCycle, line.student);
  });

  test.afterAll(async ({ sharedPage }) => {
    if (ready) await publishAgain(sharedPage, LAST, project);
  });

  test('a mark above the maximum is refused with the subject and its maximum, something that is not a mark is marked red, and nothing is saved', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-02-R4 (DRAFT)' });
    const ie = new IndividualMarkEntryPage(sharedPage);
    await ie.ciaBox(code).fill(String(internalMax + 1));
    await ie.eseBox(code).fill(String(externalMax + 1));
    await ie.saveButton.click();
    await expect(ie.alert).toContainText(INDIVIDUAL_TEXT.ciaAboveMax(code, internalMax + 1, internalMax));
    await expect(ie.alert).toContainText(INDIVIDUAL_TEXT.eseAboveMax(code, externalMax + 1, externalMax));
    for (const box of [ie.ciaBox(code), ie.eseBox(code)]) {
      await box.fill(NOT_A_MARK);
      await expect(box).toHaveAttribute('aria-invalid', 'true');
      await expect(ie.saveButton).toBeDisabled();
    }
    await ie.cancelButton.click();
    await ie.expectLine(line);
    await ie.openStudent(lastCycle, line.student);
    await ie.expectLine(line);
  });

  test('a corrected internal or end semester mark is worked into the total, grade, grade point and result', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-02-R2' }, { type: 'rule', description: 'RS-02-R5 (DRAFT)' });
    const ie = new IndividualMarkEntryPage(sharedPage);
    const changes: [string, { cia?: number; ese?: number }][] = [
      ['a retotalled script', { ese: otherMark(Number(line.val), externalMax, 5) }],
      ['a late internal mark', { cia: otherMark(line.cia, internalMax, 2) }],
      ['a mark under the pass mark', { ese: externalMin - 1 }],
    ];
    for (const [what, marks] of changes) {
      await test.step(what, async () => {
        const after = corrected(line, marks);
        await ie.ciaBox(code).fill(String(after.cia));
        await ie.eseBox(code).fill(String(after.val));
        await ie.save();
        await ie.expectLine(after);
        // Kept, not only shown: the same after a fresh visit.
        await ie.openStudent(lastCycle, line.student);
        await ie.expectLine(after);
      });
    }
    expect(corrected(line, { ese: externalMin - 1 }).result, 'the last of them is a failure').toBe('RA');
    await ie.ciaBox(code).fill(String(line.cia));
    await ie.eseBox(code).fill(String(line.val));
    await ie.save();
    await ie.expectLine(line);
  });

  test('a mark typed here replaces the valuation: Final Mark Review shows the result without its valuation mark', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-02-R5 (DRAFT)' });
    const review = new MarkEntryPage(sharedPage);
    await review.openSheet(lastCycle, project.branch, 'Both', project.batch);
    const rows = (await review.readRows()).filter((r) => r['Sub.Code'].startsWith(code));
    const rowOf = (s: EntryLine) => rows.find((r) => r['Register Number'] === s.line.registerNo);
    expect(rowOf(first)).toMatchObject({ 'VAL Mark': '', 'ESE Mark': String(line.ese), 'TOT Mark': String(line.total), 'GR.': line.grade });
    expect(rowOf(second), 'a student nobody corrected').toMatchObject({ 'VAL Mark': String(second.valMark), 'ESE Mark': String(second.line.ese) });
  });

  test('a withheld result shows WH, without a total or a grade point, until the mark is given', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-02 real-time scenario: malpractice' });
    const ie = new IndividualMarkEntryPage(sharedPage);
    await ie.eseBox(code).fill('wh');
    await ie.save();
    await expect(ie.eseBox(code)).toHaveValue('WH');
    expect(await ie.outcome(code)).toEqual(WITHHELD_OUTCOME);
    await ie.eseBox(code).fill(String(line.val));
    await ie.save();
    await ie.expectLine(line);
  });

  test('looking up another student with unsaved marks asks first: Cancel stays, OK moves on and drops them', async ({ sharedPage }) => {
    const ie = new IndividualMarkEntryPage(sharedPage);
    await ie.eseBox(code).fill(String(externalMin));
    await ie.queryInput.fill(second.line.registerNo);
    const stayed = onceConfirm(sharedPage, (d) => {
      expect(d.message()).toBe(INDIVIDUAL_TEXT.discard);
      return d.dismiss();
    });
    await ie.getButton.click();
    await stayed;
    await expect(ie.studentPanel).toContainText(line.registerNo);
    await expect(ie.eseBox(code)).toHaveValue(String(externalMin));

    const left = onceConfirm(sharedPage, (d) => d.accept());
    await ie.getButton.click();
    await left;
    await expect(ie.studentPanel).toContainText(second.line.registerNo);
    await ie.expectLine(second.line);
    await ie.openStudent(lastCycle, line.student);
    await ie.expectLine(line);
  });
});
