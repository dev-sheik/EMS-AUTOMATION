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
    await ensureInternalTestTimetable(page, semesterNo);
    return new InternalTestAttendancePage(page).ensureSemester(semesterNo);
  });
}
