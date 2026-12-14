import { Page } from '@playwright/test';
import { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { SubjectsPage } from '../../pages/setup/SubjectsPage';
import { ensureProgrammes } from './ensureProgrammes';

/** Batch-2022 subjects for CSE and ECE. Needs the branches, so those are ensured first. */
export async function ensureSubjects(page: Page): Promise<Record<string, EnsureResult>> {
  await ensureProgrammes(page);
  return new SubjectsPage(page).ensureAll();
}
