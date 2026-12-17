import { Page } from '@playwright/test';
import { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { InstitutionSettingsPage } from '../../pages/setup/InstitutionSettingsPage';
import { StudentsPage } from '../../pages/setup/StudentsPage';
import { ensureProgrammes } from './ensureProgrammes';
import { once } from './once';

/**
 * Batch-2022 students of both branches, with register numbers. Needs the branches (Programmes & Branches) and the
 * institution code (Institution Settings), so those are ensured first.
 */
export async function ensureStudents(page: Page): Promise<Record<string, EnsureResult>> {
  return once('ensureStudents', async () => {
    await ensureProgrammes(page);
    await new InstitutionSettingsPage(page).ensureInstitutionCode();
    return new StudentsPage(page).ensureAll();
  });
}
