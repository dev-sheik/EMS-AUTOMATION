import { Page } from '@playwright/test';
import { ExamSettingsPage } from '../../pages/setup/ExamSettingsPage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { once } from './once';

/** The exam cycles and every Exam Settings group of the 2022 data set. Needs no other module. */
export async function ensureExamSettings(page: Page): Promise<Record<string, EnsureResult>> {
  return once('ensureExamSettings', async () => {
    return new ExamSettingsPage(page).ensureAll();
  });
}
