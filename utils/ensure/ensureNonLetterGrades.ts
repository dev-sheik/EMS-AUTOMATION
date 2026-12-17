import { Page } from '@playwright/test';
import { NonLetterGradeClassesPage } from '../../pages/setup/NonLetterGradeClassesPage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { once } from './once';

/** The ECA classifications of the 2022 data set. Needs no other module. */
export async function ensureNonLetterGrades(page: Page): Promise<Record<string, EnsureResult>> {
  return once('ensureNonLetterGrades', async () => {
    return new NonLetterGradeClassesPage(page).ensureAll();
  });
}
