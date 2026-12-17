import { Page } from '@playwright/test';
import { ExamApplicationFormsPage } from '../../pages/exam-preparation/ExamApplicationFormsPage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { expectedApplications } from '../../test-data';
import { ensureNominalRoll } from './ensureNominalRoll';
import { once } from './once';

/**
 * A semester's exam application forms. The app works them out from the saved nominal roll and the fees, so there is
 * nothing to create: the roll is ensured, then both branches' forms are checked against it.
 */
export async function ensureExamApplications(page: Page, semesterNo: number): Promise<Record<string, EnsureResult>> {
  return once(`ensureExamApplications:${semesterNo}`, async () => {
    await ensureNominalRoll(page, semesterNo);
    const forms = new ExamApplicationFormsPage(page);
    const result: Record<string, EnsureResult> = {};
    for (const branch of ['CSE', 'ECE'] as const) {
      await forms.openForms(semesterNo, branch);
      await forms.expectList(expectedApplications(branch, semesterNo));
      result[`semester ${semesterNo} ${branch} forms`] = 'verified';
    }
    return result;
  });
}
