import { test as base, expect } from '@playwright/test';
import { DashboardPage } from '../pages/DashboardPage';
import { LoginPage } from '../pages/LoginPage';
import { ProgrammesBranchesPage } from '../pages/setup/ProgrammesBranchesPage';
import { SubjectsPage } from '../pages/setup/SubjectsPage';

type Pages = {
  loginPage: LoginPage;
  dashboardPage: DashboardPage;
  programmesPage: ProgrammesBranchesPage;
  subjectsPage: SubjectsPage;
};

/** Injects page objects into tests so specs never call `new XPage()` themselves. */
export const test = base.extend<Pages>({
  loginPage: async ({ page }, use) => use(new LoginPage(page)),
  dashboardPage: async ({ page }, use) => use(new DashboardPage(page)),
  programmesPage: async ({ page }, use) => use(new ProgrammesBranchesPage(page)),
  subjectsPage: async ({ page }, use) => use(new SubjectsPage(page)),
});

export { expect };
