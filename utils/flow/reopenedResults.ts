import { Page } from '@playwright/test';
import { MarkEntryPage } from '../../pages/results/MarkEntryPage';
import { PracticalMarkEntryPage } from '../../pages/results/PracticalMarkEntryPage';
import { ResultPublicationPage } from '../../pages/setup/ResultPublicationPage';
import { type PracticalSheet, UNLOCK_REASON } from '../../test-data/results/external-marks.data';
import { cycleOfSemester } from '../../test-data/setup/exam-settings.data';
import { publicationDate } from '../../test-data/setup/result-publication.data';

/**
 * Correcting marks after an exam's results are out: the college takes the results back first (Result Publication), corrects
 * them, and publishes again. Used only on a throwaway copy of the database (IS_THROWAWAY_DATABASE), and always as a pair.
 */

/** Takes an exam's published results back, so its marks can be corrected. Does nothing when they are not published. */
export async function takeResultsBack(page: Page, exam: number): Promise<void> {
  await new ResultPublicationPage(page).restore(cycleOfSemester(exam), false, publicationDate(exam));
}

/**
 * Puts everything back after the corrections: the practical sheet's planned marks uploaded once more (which also brings back
 * the valuation marks a correction on Individual Mark Entry clears), its results finalized and the exam published again.
 */
export async function publishAgain(page: Page, exam: number, sheet: PracticalSheet): Promise<void> {
  const cycle = cycleOfSemester(exam);
  const practical = new PracticalMarkEntryPage(page);
  await practical.open();
  await practical.loadSheet(cycle, sheet);
  if (await practical.isLocked()) await practical.unlock(UNLOCK_REASON);
  await practical.enterAndUpload(sheet);
  await new MarkEntryPage(page).ensureBranch(exam, cycle, sheet.branch, sheet.batch);
  await new ResultPublicationPage(page).restore(cycle, true, publicationDate(exam));
}
