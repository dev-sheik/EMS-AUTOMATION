import { Page } from '@playwright/test';
import { InternalMarksProcessingPage } from '../../pages/exam-preparation/InternalMarksProcessingPage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { ensureNominalRoll } from './ensureNominalRoll';
import { once } from './once';

/**
 * The internal marks for an exam, both branches of every batch, as the marks plan has them. The grid is the saved nominal roll, so the
 * roll is ensured first (it also refuses a semester the batch has not reached). In the app the marks do not depend on
 * the tests' timetable or attendance (the internal mark is entered whole), so they are not chained here; the full flow
 * runs the tests before the marks, in real-life order.
 */
export async function ensureInternalMarks(page: Page, semesterNo: number): Promise<Record<string, EnsureResult>> {
  return once(`ensureInternalMarks:${semesterNo}`, async () => {
    await ensureNominalRoll(page, semesterNo);
    return new InternalMarksProcessingPage(page).ensureSemester(semesterNo);
  });
}
