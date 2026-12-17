import { Page } from '@playwright/test';
import { SemesterGradeSchemePage } from '../../pages/setup/SemesterGradeSchemePage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { SEMESTER_GRADE_SCHEME } from '../../test-data';
import { once } from './once';

/** The grade scheme for the 2022 batch onwards. Needs no other module. */
export async function ensureSemesterGrades(page: Page): Promise<EnsureResult> {
  return once('ensureSemesterGrades', async () => {
    return new SemesterGradeSchemePage(page).ensureScheme(SEMESTER_GRADE_SCHEME);
  });
}
