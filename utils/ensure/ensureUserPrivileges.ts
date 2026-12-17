import { Page } from '@playwright/test';
import { UserPrivilegesPage } from '../../pages/setup/UserPrivilegesPage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { once } from './once';

/** The exam office accounts of the 2022 data set (neither can sign in). Needs no other module. */
export async function ensureUserPrivileges(page: Page): Promise<Record<string, EnsureResult>> {
  return once('ensureUserPrivileges', async () => {
    return new UserPrivilegesPage(page).ensureAll();
  });
}
