import { Page } from '@playwright/test';
import { InternalTestAttendancePage } from '../../pages/exam-preparation/InternalTestAttendancePage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { ensureInternalTestTimetable } from './ensureInternalTestTimetable';
import { once } from './once';

/**
 * The attendance of every internal test that has attendance (CIA1, CIA2) in a semester. Its papers are the ones dated
 * on the test's timetable, so the timetable is ensured first.
 */
export async function ensureInternalTestAttendance(page: Page, semesterNo: number): Promise<Record<string, EnsureResult>> {
  return once(`ensureInternalTestAttendance:${semesterNo}`, async () => {
    // No timetable (the app offers no papers for this semester, see InternalTestTimetablePage.papersOffered) means no
    // dated tests to take attendance at.
    const timetable = await ensureInternalTestTimetable(page, semesterNo);
    if (Object.keys(timetable).length === 0) return {};
    return new InternalTestAttendancePage(page).ensureSemester(semesterNo);
  });
}
