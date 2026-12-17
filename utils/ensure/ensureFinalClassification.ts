import { Page } from '@playwright/test';
import { FinalClassificationSchemePage } from '../../pages/setup/FinalClassificationSchemePage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { FINAL_CLASSIFICATION_SCHEME } from '../../test-data';
import { once } from './once';

/** The final classification for the 2022 batch onwards. Needs no other module. */
export async function ensureFinalClassification(page: Page): Promise<EnsureResult> {
  return once('ensureFinalClassification', async () => {
    return new FinalClassificationSchemePage(page).ensureScheme(FINAL_CLASSIFICATION_SCHEME);
  });
}
