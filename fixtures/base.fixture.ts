import { test as base, expect } from '@playwright/test';
import { DashboardPage } from '../pages/DashboardPage';
import { LoginPage } from '../pages/LoginPage';
import { ProgrammesBranchesPage } from '../pages/setup/ProgrammesBranchesPage';
import { InstitutionSettingsPage } from '../pages/setup/InstitutionSettingsPage';
import { NonLetterGradeClassesPage } from '../pages/setup/NonLetterGradeClassesPage';
import { FinalClassificationSchemePage } from '../pages/setup/FinalClassificationSchemePage';
import { SemesterGradeSchemePage } from '../pages/setup/SemesterGradeSchemePage';
import { StaffPage } from '../pages/setup/StaffPage';
import { StudentsPage } from '../pages/setup/StudentsPage';
import { SubjectsPage } from '../pages/setup/SubjectsPage';

type Pages = {
  loginPage: LoginPage;
  dashboardPage: DashboardPage;
  programmesPage: ProgrammesBranchesPage;
  subjectsPage: SubjectsPage;
  studentsPage: StudentsPage;
  institutionSettingsPage: InstitutionSettingsPage;
  nonLetterGradesPage: NonLetterGradeClassesPage;
  semesterGradesPage: SemesterGradeSchemePage;
  finalClassificationPage: FinalClassificationSchemePage;
  staffPage: StaffPage;
};

/** Injects page objects into tests so specs never call `new XPage()` themselves. */
export const test = base.extend<Pages>({
  loginPage: async ({ page }, use) => use(new LoginPage(page)),
  dashboardPage: async ({ page }, use) => use(new DashboardPage(page)),
  programmesPage: async ({ page }, use) => use(new ProgrammesBranchesPage(page)),
  subjectsPage: async ({ page }, use) => use(new SubjectsPage(page)),
  studentsPage: async ({ page }, use) => use(new StudentsPage(page)),
  institutionSettingsPage: async ({ page }, use) => use(new InstitutionSettingsPage(page)),
  nonLetterGradesPage: async ({ page }, use) => use(new NonLetterGradeClassesPage(page)),
  semesterGradesPage: async ({ page }, use) => use(new SemesterGradeSchemePage(page)),
  finalClassificationPage: async ({ page }, use) => use(new FinalClassificationSchemePage(page)),
  staffPage: async ({ page }, use) => use(new StaffPage(page)),
});

export { expect };
