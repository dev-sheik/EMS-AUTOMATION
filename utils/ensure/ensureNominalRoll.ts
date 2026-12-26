import { Page, expect } from '@playwright/test';
import { NominalRollPage } from '../../pages/exam-preparation/NominalRollPage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { ExamSettingsPage } from '../../pages/setup/ExamSettingsPage';
import { cycleOfSemester } from '../../test-data';
import { currentBatchSemester } from '../flow/batchSemester';
import { ensureClasses } from './ensureClasses';
import { ensureStudents } from './ensureStudents';
import { ensureSubjects } from './ensureSubjects';
import { once } from './once';

/**
 * What an exam's rolls need: batch 2022's curriculum and numbered students, the exam's cycle, and, once the college has
 * reached the exam, the other batches that write it and the students who joined, paused or came back until then.
 */
export async function ensureNominalRollPrerequisites(page: Page, semesterNo: number): Promise<void> {
  await ensureSubjects(page);
  await ensureStudents(page);
  await new ExamSettingsPage(page).ensureCycle(cycleOfSemester(semesterNo));
  const at = await currentBatchSemester(page);
  if (at !== null && at >= semesterNo) await ensureClasses(page, semesterNo);
}

/**
 * The saved nominal rolls for an end-semester exam: both branches of every batch that writes it. A college builds the
 * roll when the exam comes up, so this refuses an exam not reached yet (its cycle, or a later one, must be current;
 * exams are counted by batch 2022's semester).
 */
export async function ensureNominalRoll(page: Page, semesterNo: number): Promise<Record<string, EnsureResult>> {
  return once(`ensureNominalRoll:${semesterNo}`, async () => {
    await ensureNominalRollPrerequisites(page, semesterNo);
    const at = await currentBatchSemester(page);
    expect(at !== null && at >= semesterNo, `the semester ${semesterNo} roll is built once batch 2022 is in semester ${semesterNo}; it is at semester ${at ?? 'none'}`).toBe(true);
    return new NominalRollPage(page).ensureSemester(semesterNo);
  });
}
