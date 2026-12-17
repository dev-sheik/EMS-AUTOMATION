import { Page } from '@playwright/test';
import { DummyNumberingPage } from '../../pages/exam-preparation/DummyNumberingPage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { ensureEndSemesterAttendance } from './ensureEndSemesterAttendance';

/**
 * A semester's dummy numbers. Absentees are left out of a paper's numbering only once its attendance is saved, so the
 * attendance (and before it the timetable, roll and Q.P. codes) is ensured first.
 */
export async function ensureDummyNumbers(page: Page, semesterNo: number): Promise<Record<string, EnsureResult>> {
  await ensureEndSemesterAttendance(page, semesterNo);
  return new DummyNumberingPage(page).ensureSemester(semesterNo);
}
