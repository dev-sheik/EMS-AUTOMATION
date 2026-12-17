import { Page } from '@playwright/test';
import { InstitutionSettingsPage } from '../../pages/setup/InstitutionSettingsPage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { once } from './once';

/** Every Institution Settings group holds the batch-2022 data set. Needs no other module. */
export async function ensureInstitutionSettings(page: Page): Promise<Record<string, EnsureResult>> {
  return once('ensureInstitutionSettings', async () => {
    return new InstitutionSettingsPage(page).ensureAll();
  });
}
