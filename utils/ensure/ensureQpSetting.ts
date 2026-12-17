import { Page } from '@playwright/test';
import { QuestionPaperSettingReceiptsPage } from '../../pages/exam-preparation/QuestionPaperSettingReceiptsPage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { StaffPage } from '../../pages/setup/StaffPage';
import { ensureQpCodes } from './ensureQpCodes';
import { once } from './once';

/**
 * What the requests need: the papers (the subjects on the semester's nominal roll, each with its Q.P. code) and the
 * setters (staff with the "Q.P. setting" preference). The codes chain already ensures the subjects, so the staff are
 * checked on their own screen rather than through ensureStaff, which would go over every subject again.
 */
export async function ensureQpSettingPrerequisites(page: Page, semesterNo: number): Promise<void> {
  await ensureQpCodes(page, semesterNo);
  await new StaffPage(page).ensureAll();
}

/** Every written paper of a semester's exam asked of its setter, received and used. */
export async function ensureQpSetting(page: Page, semesterNo: number): Promise<Record<string, EnsureResult>> {
  return once(`ensureQpSetting:${semesterNo}`, async () => {
    await ensureQpSettingPrerequisites(page, semesterNo);
    return new QuestionPaperSettingReceiptsPage(page).ensureSemester(semesterNo);
  });
}
