import { test as base, expect } from '@playwright/test';
import { DashboardPage } from '../pages/DashboardPage';
import { LoginPage } from '../pages/LoginPage';
import { ProgrammesBranchesPage } from '../pages/setup/ProgrammesBranchesPage';
import { InstitutionSettingsPage } from '../pages/setup/InstitutionSettingsPage';
import { NonLetterGradeClassesPage } from '../pages/setup/NonLetterGradeClassesPage';
import { FinalClassificationSchemePage } from '../pages/setup/FinalClassificationSchemePage';
import { SemesterGradeSchemePage } from '../pages/setup/SemesterGradeSchemePage';
import { StaffPage } from '../pages/setup/StaffPage';
import { EntitySettingPage } from '../pages/setup/EntitySettingPage';
import { TransferRejoinHandlingPage } from '../pages/setup/TransferRejoinHandlingPage';
import { ExamHallsPage } from '../pages/setup/ExamHallsPage';
import { HolidaysPage } from '../pages/setup/HolidaysPage';
import { ExamSettingsPage } from '../pages/setup/ExamSettingsPage';
import { StudentsPage } from '../pages/setup/StudentsPage';
import { SubjectsPage } from '../pages/setup/SubjectsPage';
import { NominalRollPage } from '../pages/exam-preparation/NominalRollPage';
import { ExamApplicationFormsPage } from '../pages/exam-preparation/ExamApplicationFormsPage';
import { QuestionPaperCodeAssignmentPage } from '../pages/exam-preparation/QuestionPaperCodeAssignmentPage';
import { ExamTimetablePage } from '../pages/exam-preparation/ExamTimetablePage';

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
  transferRejoinPage: TransferRejoinHandlingPage;
  examHallsPage: ExamHallsPage;
  holidaysPage: HolidaysPage;
  examSettingsPage: ExamSettingsPage;
  entitySettingPage: EntitySettingPage;
  nominalRollPage: NominalRollPage;
  examApplicationsPage: ExamApplicationFormsPage;
  qpCodesPage: QuestionPaperCodeAssignmentPage;
  examTimetablePage: ExamTimetablePage;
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
  transferRejoinPage: async ({ page }, use) => use(new TransferRejoinHandlingPage(page)),
  examHallsPage: async ({ page }, use) => use(new ExamHallsPage(page)),
  holidaysPage: async ({ page }, use) => use(new HolidaysPage(page)),
  examSettingsPage: async ({ page }, use) => use(new ExamSettingsPage(page)),
  entitySettingPage: async ({ page }, use) => use(new EntitySettingPage(page)),
  nominalRollPage: async ({ page }, use) => use(new NominalRollPage(page)),
  examApplicationsPage: async ({ page }, use) => use(new ExamApplicationFormsPage(page)),
  qpCodesPage: async ({ page }, use) => use(new QuestionPaperCodeAssignmentPage(page)),
  examTimetablePage: async ({ page }, use) => use(new ExamTimetablePage(page)),
});

export { expect };
