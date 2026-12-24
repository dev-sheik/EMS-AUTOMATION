import { Page } from '@playwright/test';
import { DummyNumberingPage } from '../../pages/exam-preparation/DummyNumberingPage';
import { EndSemesterAttendancePage } from '../../pages/exam-preparation/EndSemesterAttendancePage';
import { ExamTimetablePage } from '../../pages/exam-preparation/ExamTimetablePage';
import { NominalRollPage } from '../../pages/exam-preparation/NominalRollPage';
import { SeatingPlansReportsPage } from '../../pages/exam-preparation/SeatingPlansReportsPage';
import { StudentStrengthAbstractPage } from '../../pages/reports/StudentStrengthAbstractPage';
import { ConsolidatedGradeSheetPage } from '../../pages/results/ConsolidatedGradeSheetPage';
import { IndividualMarkEntryPage } from '../../pages/results/IndividualMarkEntryPage';
import { MarkEntryPage } from '../../pages/results/MarkEntryPage';
import { PracticalMarkEntryPage } from '../../pages/results/PracticalMarkEntryPage';
import { TheoryMarkEntryPage } from '../../pages/results/TheoryMarkEntryPage';
import { ModerationPage } from '../../pages/results/ModerationPage';
import { ExamSettingsPage } from '../../pages/setup/ExamSettingsPage';
import { ResultPublicationPage } from '../../pages/setup/ResultPublicationPage';
import { EXAM_SETTINGS, MOVEMENT_SEMESTER, SEMESTERS, SUPPLEMENTARY_CYCLE, cycleOfSemester } from '../../test-data';
import { EXPECTED_STRENGTH } from '../../test-data/reports/student-strength.data';
import { type PublishedThrough, expectedGradeSheets } from '../../test-data/results/grade-sheet.data';
import { SUPPLEMENTARY_PUBLICATION_DATE } from '../../test-data/setup/result-publication.data';
import { ensureDummyNumbers } from '../ensure/ensureDummyNumbers';
import { ensureExamApplications } from '../ensure/ensureExamApplications';
import { ensureExamHalls } from '../ensure/ensureExamHalls';
import { ensureExamTimetable } from '../ensure/ensureExamTimetable';
import { ensureExaminerAppointments } from '../ensure/ensureExaminerAppointments';
import { ensureInternalMarks } from '../ensure/ensureInternalMarks';
import { ensureInternalTestAttendance } from '../ensure/ensureInternalTestAttendance';
import { ensureNominalRoll } from '../ensure/ensureNominalRoll';
import { ensureQpCodes } from '../ensure/ensureQpCodes';
import { ensureQpSetting } from '../ensure/ensureQpSetting';
import { ensureTransferRejoin } from '../ensure/ensureTransferRejoin';
import { resultsPublishedThrough } from './resultsPublished';

/** One step of a semester in batch 2022's life, run in order by the full flow. */
export interface SemesterStep {
  name: string;
  run: (page: Page) => Promise<unknown>;
}

/**
 * The semesters whose whole exam process is automated. The full flow conducts semesters 1 to this one and stops there,
 * so the batch is never moved on past a semester it has not sat (events such as the semester-7 transfers depend on
 * the earlier semesters having been conducted).
 *
 * "Automated" here means a semester's results are produced and published: registration (nominal roll, exam
 * applications), question paper codes, question paper setting and examiner appointments, the internal assessment
 * (internal test timetable, attendance and marks), the end-semester exam (timetable, exam halls, seating), end-semester
 * attendance, dummy numbering, mark entry, moderation and individual mark entry, and result publication. Practical Exam
 * Schedules and Duty Allotments & Claims (EP-10, EP-11) are still stubs and are not wired in: they are staffing screens
 * that do not gate any later step, so leaving them out does not block a semester's marks or results. The supplementary
 * examination after semester 8 is a separate exam cycle of its own: see `supplementarySteps` and `graduationSteps`.
 */
export const AUTOMATED_THROUGH_SEMESTER = 8;

/**
 * What happens in semester `n`, in real-life order:
 * 1. its end-semester exam cycle becomes the current one (the batch has moved into the semester);
 * 2. events of the batch's life that fall in this semester (semester 7: the transfers and the rejoin, see
 *    MOVEMENT_SEMESTER), before the roll is built so it reflects them;
 * 3. registration: the nominal roll (and the Student Strength Abstract report, counted from it), then the exam
 *    applications (derived from it);
 * 4. question paper codes, then question paper setting (request, receipt, use) and examiner appointments (both only
 *    need the codes and the staff, so their order between themselves does not matter);
 * 5. the internal assessment, held during the semester: internal test timetable, internal test attendance, then the
 *    internal marks of every subject;
 * 6. the end-semester exam: the published timetable, exam halls, then the seating plan of every written session;
 * 7. exam day: end-semester attendance, then dummy numbering (absentees are left out once attendance is saved);
 * 8. mark entry (the marks plan's planned failures, the one absence, and the arrears that follow), moderation (the
 *    plan makes nobody eligible, so none is ever applied), individual mark entry (verifies the same marks, since
 *    they all come through Mark Entry);
 * 9. result publication, once the marks are in;
 * 10. after the final semester only: the consolidated grade sheets as the results stand (one paper is still to clear).
 * Every step below calls each module's own ensure helper, which chains its own prerequisites (so the same subjects,
 * roll and staff are only ever verified again, never re-created). Still to be wired in: Practical Exam Schedules and
 * Duty Allotments & Claims (EP-10, EP-11), still stubs.
 */
export function semesterSteps(n: number): SemesterStep[] {
  const cycle = cycleOfSemester(n);
  const steps: SemesterStep[] = [
    { name: `make ${cycle.name} the current exam cycle`, run: (page) => new ExamSettingsPage(page).ensureCurrent(cycle) },
  ];
  if (n === MOVEMENT_SEMESTER) {
    steps.push({ name: 'record the transfers and the rejoin of the semester', run: (page) => ensureTransferRejoin(page) });
  }
  steps.push({ name: 'build and save the nominal roll of both branches', run: (page) => ensureNominalRoll(page, n) });
  steps.push({ name: 'count the students sitting the exam (Student Strength Abstract report)', run: (page) => new StudentStrengthAbstractPage(page).verifyCycle(cycle, EXPECTED_STRENGTH) });
  steps.push({ name: "check every student's exam application form against the roll", run: (page) => ensureExamApplications(page, n) });
  steps.push({ name: 'give every subject written this semester its question paper code', run: (page) => ensureQpCodes(page, n) });
  steps.push({ name: "send, receive and use every written paper's question paper request", run: (page) => ensureQpSetting(page, n) });
  steps.push({ name: 'appoint the examiner of every subject', run: (page) => ensureExaminerAppointments(page, n) });
  steps.push({ name: 'internal assessment: timetable, attendance and marks of the internal tests', run: (page) => ensureInternalTestAttendance(page, n).then(() => ensureInternalMarks(page, n)) });
  steps.push({ name: "publish the exam timetable: start dates, and every paper's date and session", run: (page) => ensureExamTimetable(page, n) });
  steps.push({
    name: 'build the seating plan of every written session',
    run: (page) => ensureExamHalls(page).then(() => new SeatingPlansReportsPage(page).ensureSemester(n)),
  });
  steps.push({ name: 'give every paper its dummy numbers (the exam-day attendance is ensured first)', run: (page) => ensureDummyNumbers(page, n) });
  steps.push({
    name: 'value every written paper by dummy number (Theory Mark Entry)',
    run: (page) => ensureDummyNumbers(page, n).then(() => new TheoryMarkEntryPage(page).ensureSemester(n)),
  });
  steps.push({ name: 'enter every practical by register number (Practical Mark Entry)', run: (page) => new PracticalMarkEntryPage(page).ensureSemester(n) });
  steps.push({ name: 'review and finalize the consolidated marks of both branches (Final Mark Review)', run: (page) => new MarkEntryPage(page).ensureSemester(n) });
  steps.push({ name: 'moderation: nobody is moderated (the plan has no eligible paper)', run: (page) => new ModerationPage(page).ensureSemester(n) });
  steps.push({ name: "verify every student's marks under Individual Mark Entry", run: (page) => new IndividualMarkEntryPage(page).ensureSemester(n) });
  steps.push({ name: 'publish the results of the semester', run: (page) => new ResultPublicationPage(page).ensureSemester(n) });
  if (n === SEMESTERS) {
    steps.push({ name: 'check every consolidated grade sheet as the final results stand', run: (page) => verifyGradeSheets(page) });
  }
  return steps;
}

/** The medium of instruction the grade sheets print (Exam Settings > Grade sheets). */
const GRADE_SHEET_MEDIUM = String(EXAM_SETTINGS.find((g) => g.group === 'Grade sheets')?.values['Medium of instruction on grade sheets']);

/**
 * Every consolidated grade sheet of the batch, as the published results stand now: after semester 8, a student with a
 * paper for the supplementary exam is warned and cannot be printed; after the supplementary exam, every sheet is
 * complete and printable. Which applies is read from Result Publication, so the check is right on any later run too.
 */
export async function verifyGradeSheets(page: Page, mustBeThrough?: PublishedThrough): Promise<Record<string, 'verified'>> {
  const through = await resultsPublishedThrough(page);
  if (through === null) throw new Error(`the semester ${SEMESTERS} results are not published, so there are no grade sheets to check`);
  if (mustBeThrough !== undefined && through !== mustBeThrough) throw new Error(`the grade sheets are checked once the results are published through ${mustBeThrough}; they are through ${through}`);
  const sheets = new ConsolidatedGradeSheetPage(page);
  const result: Record<string, 'verified'> = {};
  for (const branch of ['CSE', 'ECE'] as const) Object.assign(result, await sheets.verifyBranch(branch, expectedGradeSheets(branch, through), GRADE_SHEET_MEDIUM));
  return result;
}

/**
 * The supplementary examination after semester 8 (JUN/JUL 2026), for the papers still pending when the final results
 * came out (the marks plan leaves one: Divya Lakshmi's CS7002). It is an exam cycle of its own with arrears only:
 * 1. the cycle is added under Exam Settings and made current;
 * 2. the nominal roll: Auto registers the pending arrears (every student is listed, in semester 8);
 * 3. the timetable dates each arrear paper (its Q.P. code carries over from its first exam by itself);
 * 4. exam day: attendance, then dummy numbers;
 * 5. mark entry (internal and valuation marks of the attempt), then individual mark entry verifies them;
 * 6. the results are published.
 * Not part of it: question paper setting and examiner appointments (the paper's were made for its first exam),
 * seating (one candidate; the attendance screen does not need a plan), moderation (the app never moderates an arrear:
 * only the subjects of the chosen semester count) and the internal tests (held within a semester, not here).
 */
export function supplementarySteps(): SemesterStep[] {
  const cycle = SUPPLEMENTARY_CYCLE;
  return [
    {
      name: `add ${cycle.name} and make it the current exam cycle`,
      run: async (page) => {
        const settings = new ExamSettingsPage(page);
        const added = await settings.ensureCycle(cycle);
        await settings.ensureCurrent(cycle);
        return { [cycle.name]: added };
      },
    },
    { name: 'build and save the supplementary nominal roll of both branches (pending arrears only)', run: (page) => new NominalRollPage(page).ensureSupplementary() },
    { name: 'date every arrear paper on the supplementary timetable', run: (page) => new ExamTimetablePage(page).ensureSupplementary() },
    { name: 'take the exam-day attendance of every paper', run: (page) => new EndSemesterAttendancePage(page).ensureCycle(cycle, 'SUPPLEMENTARY') },
    { name: 'give every paper its dummy numbers', run: (page) => new DummyNumberingPage(page).ensureCycle(cycle, 'SUPPLEMENTARY') },
    { name: 'value every written arrear paper by dummy number (Theory Mark Entry)', run: (page) => new TheoryMarkEntryPage(page).ensureCycle('SUPPLEMENTARY', cycle) },
    { name: 'enter every practical arrear by register number (Practical Mark Entry)', run: (page) => new PracticalMarkEntryPage(page).ensureCycle('SUPPLEMENTARY', cycle) },
    { name: 'review and finalize the supplementary marks of both branches (Final Mark Review)', run: (page) => new MarkEntryPage(page).ensureCycle('SUPPLEMENTARY', cycle) },
    { name: "verify every candidate's marks under Individual Mark Entry", run: (page) => new IndividualMarkEntryPage(page).ensureCycle('SUPPLEMENTARY', cycle) },
    { name: 'publish the supplementary results', run: async (page) => ({ [cycle.name]: await new ResultPublicationPage(page).ensureCycle(cycle, SUPPLEMENTARY_PUBLICATION_DATE) }) },
  ];
}

/**
 * The end of the batch's life, once every result is out: each student's consolidated grade sheet with every course
 * cleared, the CGPA and the final classification, ready to print.
 */
export function graduationSteps(): SemesterStep[] {
  return [{ name: 'check every consolidated grade sheet: all courses cleared, CGPA and classification', run: (page) => verifyGradeSheets(page, 'SUPPLEMENTARY') }];
}
