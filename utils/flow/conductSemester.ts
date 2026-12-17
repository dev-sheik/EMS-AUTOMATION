import { Page } from '@playwright/test';
import { NominalRollPage } from '../../pages/exam-preparation/NominalRollPage';
import { ExamSettingsPage } from '../../pages/setup/ExamSettingsPage';
import { MOVEMENT_SEMESTER, cycleOfSemester } from '../../test-data';
import { ensureExamApplications } from '../ensure/ensureExamApplications';
import { QuestionPaperCodeAssignmentPage } from '../../pages/exam-preparation/QuestionPaperCodeAssignmentPage';
import { ExamTimetablePage } from '../../pages/exam-preparation/ExamTimetablePage';
import { ensureTransferRejoin } from '../ensure/ensureTransferRejoin';

/** One step of a semester in batch 2022's life, run in order by the full flow. */
export interface SemesterStep {
  name: string;
  run: (page: Page) => Promise<unknown>;
}

/**
 * The semesters whose whole exam process is automated. The full flow conducts semesters 1 to this one and stops there,
 * so the batch is never moved on past a semester it has not sat (events such as the semester-7 transfers depend on
 * the earlier semesters having been conducted). Raise it as the exam process modules are built.
 */
export const AUTOMATED_THROUGH_SEMESTER = 0;

/**
 * What happens in semester `n`, in real-life order:
 * 1. its end-semester exam cycle becomes the current one (the batch has moved into the semester);
 * 2. events of the batch's life that fall in this semester (semester 7: the transfers and the rejoin, see
 *    MOVEMENT_SEMESTER), before the roll is built so it reflects them;
 * 3. the exam process: the nominal roll and the exam applications (automated). Still to be automated, in this order: question paper codes,
 *    question paper setting and receipts, examiner appointments, exam timetable, seating plans, practical schedules,
 *    duty allotments, internal tests and internal marks, end-semester attendance, dummy numbering, mark entry,
 *    moderation, result publication (with the planned failures carried as arrears).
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
  steps.push({ name: 'check every student\'s exam application form against the roll', run: (page) => ensureExamApplications(page, n) });
  steps.push({ name: 'give every subject written this semester its question paper code', run: (page) => new QuestionPaperCodeAssignmentPage(page).ensureSemester(n) });
  steps.push({ name: 'publish the exam timetable: start dates, and every paper\'s date and session', run: (page) => new ExamTimetablePage(page).ensureSemester(n) });
  return steps;
}
