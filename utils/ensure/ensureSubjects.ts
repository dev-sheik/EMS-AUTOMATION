import { Page } from '@playwright/test';
import { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { SubjectsPage } from '../../pages/setup/SubjectsPage';
import { BATCH_YEAR } from '../../config';
import { ensureProgrammes } from './ensureProgrammes';
import { once } from './once';

/** The curriculum of a batch (2022 unless another is given) for CSE and ECE. Needs its branches, so those are ensured first. */
export async function ensureSubjects(page: Page, batch: number = BATCH_YEAR): Promise<Record<string, EnsureResult>> {
  return once(`ensureSubjects:${batch}`, async () => {
    await ensureProgrammes(page, batch);
    return new SubjectsPage(page).ensureAll(batch);
  });
}
