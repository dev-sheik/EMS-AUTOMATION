import { Page } from '@playwright/test';
import { QuestionPaperCodeAssignmentPage } from '../../pages/exam-preparation/QuestionPaperCodeAssignmentPage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { ensureNominalRoll } from './ensureNominalRoll';
import { once } from './once';

/**
 * The Q.P. codes of every subject written in a semester's exam. The screen lists what the students registered for, so
 * the semester's nominal roll is ensured first.
 */
export async function ensureQpCodes(page: Page, semesterNo: number): Promise<Record<string, EnsureResult>> {
  return once(`ensureQpCodes:${semesterNo}`, async () => {
    await ensureNominalRoll(page, semesterNo);
    return new QuestionPaperCodeAssignmentPage(page).ensureSemester(semesterNo);
  });
}
