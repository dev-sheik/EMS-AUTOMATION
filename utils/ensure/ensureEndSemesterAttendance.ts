import { Page } from '@playwright/test';
import { EndSemesterAttendancePage } from '../../pages/exam-preparation/EndSemesterAttendancePage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { ensureExamTimetable } from './ensureExamTimetable';
import { once } from './once';

/**
 * A semester's end-semester attendance. The screen lists the papers of the cycle's timetable that have a Q.P. code, with
 * the students on the saved nominal roll, so the timetable (and with it the roll and the codes) is ensured first.
 * A seating plan is not needed: when one is saved the sheet also shows each student's hall and seat.
 */
export async function ensureEndSemesterAttendance(page: Page, semesterNo: number): Promise<Record<string, EnsureResult>> {
  return once(`ensureEndSemesterAttendance:${semesterNo}`, async () => {
    await ensureExamTimetable(page, semesterNo);
    return new EndSemesterAttendancePage(page).ensureSemester(semesterNo);
  });
}
