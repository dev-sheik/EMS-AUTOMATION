import { Page } from '@playwright/test';
import { ExamTimetablePage } from '../../pages/exam-preparation/ExamTimetablePage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { ensureQpCodes } from './ensureQpCodes';
import { once } from './once';

/**
 * A semester's published exam timetable. Papers are listed from the nominal roll and carry their question paper
 * codes, so the roll and the codes are ensured first.
 */
export async function ensureExamTimetable(page: Page, semesterNo: number): Promise<Record<string, EnsureResult>> {
  return once(`ensureExamTimetable:${semesterNo}`, async () => {
    await ensureQpCodes(page, semesterNo);
    return new ExamTimetablePage(page).ensureSemester(semesterNo);
  });
}
