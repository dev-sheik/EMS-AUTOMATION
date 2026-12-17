import { Page } from '@playwright/test';
import { EnsureResult, ProgrammesBranchesPage } from '../../pages/setup/ProgrammesBranchesPage';
import { once } from './once';

/** Batch-2022 Level > Category > Branches. Creates what is missing, verifies what is there. */
export async function ensureProgrammes(page: Page): Promise<Record<string, EnsureResult>> {
  return once('ensureProgrammes', async () => {
    return new ProgrammesBranchesPage(page).ensureAll();
  });
}
