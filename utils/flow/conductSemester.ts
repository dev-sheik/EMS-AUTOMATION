import { Page } from '@playwright/test';
import { ExamTimetablePage } from '../../pages/exam-preparation/ExamTimetablePage';
import { NominalRollPage } from '../../pages/exam-preparation/NominalRollPage';
import { QuestionPaperCodeAssignmentPage } from '../../pages/exam-preparation/QuestionPaperCodeAssignmentPage';
import { SeatingPlansReportsPage } from '../../pages/exam-preparation/SeatingPlansReportsPage';
import { IndividualMarkEntryPage } from '../../pages/results/IndividualMarkEntryPage';
import { MarkEntryPage } from '../../pages/results/MarkEntryPage';
import { ModerationPage } from '../../pages/results/ModerationPage';
import { ExamSettingsPage } from '../../pages/setup/ExamSettingsPage';
import { ResultPublicationPage } from '../../pages/setup/ResultPublicationPage';
import { MOVEMENT_SEMESTER, cycleOfSemester } from '../../test-data';
import { ensureDummyNumbers } from '../ensure/ensureDummyNumbers';
import { ensureExamApplications } from '../ensure/ensureExamApplications';
import { ensureExamHalls } from '../ensure/ensureExamHalls';
import { ensureExaminerAppointments } from '../ensure/ensureExaminerAppointments';
import { ensureInternalMarks } from '../ensure/ensureInternalMarks';
import { ensureInternalTestAttendance } from '../ensure/ensureInternalTestAttendance';
import { ensureQpSetting } from '../ensure/ensureQpSetting';
import { ensureTransferRejoin } from '../ensure/ensureTransferRejoin';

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
 * examination after semester 8 is a separate exam cycle of its own and is not part of this per-semester chain.
 */
export const AUTOMATED_THROUGH_SEMESTER = 8;

/**
 * What happens in semester `n`, in real-life order:
 * 1. its end-semester exam cycle becomes the current one (the batch has moved into the semester);
 * 2. events of the batch's life that fall in this semester (semester 7: the transfers and the rejoin, see
 *    MOVEMENT_SEMESTER), before the roll is built so it reflects them;
 * 3. registration: the nominal roll, then the exam applications (derived from it);
 * 4. question paper codes, then question paper setting (request, receipt, use) and examiner appointments (both only
 *    need the codes and the staff, so their order between themselves does not matter);
 * 5. the internal assessment, held during the semester: internal test timetable, internal test attendance, then the
 *    internal marks of every subject;
 * 6. the end-semester exam: the published timetable, exam halls, then the seating plan of every written session;
 * 7. exam day: end-semester attendance, then dummy numbering (absentees are left out once attendance is saved);
 * 8. mark entry (the marks plan's planned failures, the one absence, and the arrears that follow), moderation (the
 *    plan makes nobody eligible, so none is ever applied), individual mark entry (verifies the same marks, since
 *    they all come through Mark Entry);
 * 9. result publication, once the marks are in.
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
  steps.push({ name: 'build and save the nominal roll of both branches', run: (page) => new NominalRollPage(page).ensureSemester(n) });
  steps.push({ name: "check every student's exam application form against the roll", run: (page) => ensureExamApplications(page, n) });
  steps.push({ name: 'give every subject written this semester its question paper code', run: (page) => new QuestionPaperCodeAssignmentPage(page).ensureSemester(n) });
  steps.push({ name: "send, receive and use every written paper's question paper request", run: (page) => ensureQpSetting(page, n) });
  steps.push({ name: 'appoint the examiner of every subject', run: (page) => ensureExaminerAppointments(page, n) });
  steps.push({ name: 'internal assessment: timetable, attendance and marks of the internal tests', run: (page) => ensureInternalTestAttendance(page, n).then(() => ensureInternalMarks(page, n)) });
  steps.push({ name: "publish the exam timetable: start dates, and every paper's date and session", run: (page) => new ExamTimetablePage(page).ensureSemester(n) });
  steps.push({
    name: 'build the seating plan of every written session',
    run: (page) => ensureExamHalls(page).then(() => new SeatingPlansReportsPage(page).ensureSemester(n)),
  });
  steps.push({ name: 'give every paper its dummy numbers (the exam-day attendance is ensured first)', run: (page) => ensureDummyNumbers(page, n) });
  steps.push({
    name: 'enter the end-semester marks (internal, valuation) of both branches',
    run: (page) => ensureDummyNumbers(page, n).then(() => new MarkEntryPage(page).ensureSemester(n)),
  });
  steps.push({ name: 'moderation: nobody is moderated (the plan has no eligible paper)', run: (page) => new ModerationPage(page).ensureSemester(n) });
  steps.push({ name: "verify every student's marks under Individual Mark Entry", run: (page) => new IndividualMarkEntryPage(page).ensureSemester(n) });
  steps.push({ name: 'publish the results of the semester', run: (page) => new ResultPublicationPage(page).ensureSemester(n) });
  return steps;
}
