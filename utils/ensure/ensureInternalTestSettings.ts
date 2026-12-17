import { Page } from '@playwright/test';
import { InternalTestSettingsPage } from '../../pages/setup/InternalTestSettingsPage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { ensureProgrammes } from './ensureProgrammes';
import { once } from './once';

/**
 * The internal tests of batch 2022's programme category (CIA1, CIA2, MODEL under UG). Tests belong to a level, so the
 * programmes are ensured first.
 */
export async function ensureInternalTestSettings(page: Page): Promise<Record<string, EnsureResult>> {
  return once('ensureInternalTestSettings', async () => {
    await ensureProgrammes(page);
    return new InternalTestSettingsPage(page).ensureAll();
  });
}
