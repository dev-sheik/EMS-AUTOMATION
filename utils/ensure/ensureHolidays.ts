import { Page } from '@playwright/test';
import { HolidaysPage } from '../../pages/setup/HolidaysPage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { once } from './once';

/** The 2026 holidays (and every Sunday) of the 2022 data set. Needs no other module. */
export async function ensureHolidays(page: Page): Promise<Record<string, EnsureResult>> {
  return once('ensureHolidays', async () => {
    return new HolidaysPage(page).ensureAll();
  });
}
