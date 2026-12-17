import { Page } from '@playwright/test';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { StaffPage } from '../../pages/setup/StaffPage';
import { ensureSubjects } from './ensureSubjects';
import { once } from './once';

/** The batch-2022 staff, with the subjects they handle. Needs the subjects (and so the branches), so those are ensured first. */
export async function ensureStaff(page: Page): Promise<Record<string, EnsureResult>> {
  return once('ensureStaff', async () => {
    await ensureSubjects(page);
    return new StaffPage(page).ensureAll();
  });
}
