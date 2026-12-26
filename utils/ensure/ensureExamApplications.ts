import { Page } from '@playwright/test';
import { ExamApplicationFormsPage } from '../../pages/exam-preparation/ExamApplicationFormsPage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { batchKey, batchesInExam, expectedApplications } from '../../test-data';
import { ensureNominalRoll } from './ensureNominalRoll';
import { once } from './once';

/**
 * An exam's application forms. The app works them out from the saved nominal roll and the fees, so there is nothing to
 * create: the rolls are ensured, then both branches' forms of every batch are checked against them.
 */
export async function ensureExamApplications(page: Page, semesterNo: number): Promise<Record<string, EnsureResult>> {
  return once(`ensureExamApplications:${semesterNo}`, async () => {
    await ensureNominalRoll(page, semesterNo);
    const forms = new ExamApplicationFormsPage(page);
    const result: Record<string, EnsureResult> = {};
    for (const batch of batchesInExam(semesterNo)) {
      for (const branch of ['CSE', 'ECE'] as const) {
        await forms.openForms(semesterNo, branch, 'Both', batch);
        await forms.expectList(expectedApplications(branch, semesterNo, batch));
        result[batchKey(batch, `semester ${semesterNo} ${branch} forms`)] = 'verified';
      }
    }
    return result;
  });
}
