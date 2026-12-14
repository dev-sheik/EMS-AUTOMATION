import { Page } from '@playwright/test';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { StaffPage } from '../../pages/setup/StaffPage';
import { ensureSubjects } from './ensureSubjects';

/** The batch-2022 staff, with the subjects they handle. Needs the subjects (and so the branches), so those are ensured first. */
export async function ensureStaff(page: Page): Promise<Record<string, EnsureResult>> {
  await ensureSubjects(page);
  return new StaffPage(page).ensureAll();
}
