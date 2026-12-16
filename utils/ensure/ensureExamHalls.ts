import { Page } from '@playwright/test';
import { ExamHallsPage } from '../../pages/setup/ExamHallsPage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';

/** The three exam halls of the 2022 data set. Needs no other module. */
export async function ensureExamHalls(page: Page): Promise<Record<string, EnsureResult>> {
  return new ExamHallsPage(page).ensureAll();
}
