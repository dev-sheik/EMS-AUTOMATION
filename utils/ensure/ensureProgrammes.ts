import { Page } from '@playwright/test';
import { EnsureResult, ProgrammesBranchesPage } from '../../pages/setup/ProgrammesBranchesPage';
import { BATCH_YEAR } from '../../config';
import { examOfSemester } from '../../test-data';
import { expectNotTooLate } from '../flow/resultsPublished';
import { once } from './once';

/**
 * Level > Category > Branches of a batch (2022 unless another is given). Creates what is missing, verifies what is there;
 * a later batch takes its programmes over from the batch before, so those are ensured first. A later batch is never added
 * once its first exam is over.
 */
export async function ensureProgrammes(page: Page, batch: number = BATCH_YEAR): Promise<Record<string, EnsureResult>> {
  return once(`ensureProgrammes:${batch}`, async () => {
    const programmes = new ProgrammesBranchesPage(page);
    if (batch > BATCH_YEAR) {
      await ensureProgrammes(page, batch - 1);
      if (!(await programmes.hasBatch(batch))) await expectNotTooLate(page, examOfSemester(batch, 1), `Batch ${batch}`);
    }
    return programmes.ensureBatch(batch);
  });
}
