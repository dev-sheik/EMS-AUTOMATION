import { Page, expect } from '@playwright/test';
import { NominalRollPage } from '../../pages/exam-preparation/NominalRollPage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { ExamSettingsPage } from '../../pages/setup/ExamSettingsPage';
import { cycleOfSemester } from '../../test-data';
import { currentBatchSemester } from '../flow/batchSemester';
import { ensureStudents } from './ensureStudents';
import { ensureSubjects } from './ensureSubjects';
import { once } from './once';

/** What a semester's roll needs: the curriculum, the numbered students and the semester's exam cycle. */
export async function ensureNominalRollPrerequisites(page: Page, semesterNo: number): Promise<void> {
  await ensureSubjects(page);
  await ensureStudents(page);
  await new ExamSettingsPage(page).ensureCycle(cycleOfSemester(semesterNo));
}

/**
 * Both branches' saved nominal rolls for a semester's end-semester exam. A college builds the roll when the semester's
 * exam comes up, so this refuses a semester batch 2022 has not reached yet (its cycle, or a later one, must be current).
 */
export async function ensureNominalRoll(page: Page, semesterNo: number): Promise<Record<string, EnsureResult>> {
  return once(`ensureNominalRoll:${semesterNo}`, async () => {
    await ensureNominalRollPrerequisites(page, semesterNo);
    const at = await currentBatchSemester(page);
    expect(at !== null && at >= semesterNo, `the semester ${semesterNo} roll is built once batch 2022 is in semester ${semesterNo}; it is at semester ${at ?? 'none'}`).toBe(true);
    return new NominalRollPage(page).ensureSemester(semesterNo);
  });
}
