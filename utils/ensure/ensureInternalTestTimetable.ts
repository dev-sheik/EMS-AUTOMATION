import { Page, expect } from '@playwright/test';
import { InternalTestTimetablePage } from '../../pages/exam-preparation/InternalTestTimetablePage';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { currentBatchSemester } from '../flow/batchSemester';
import { ensureInternalTestSettings } from './ensureInternalTestSettings';
import { ensureNominalRollPrerequisites } from './ensureNominalRoll';
import { once } from './once';

/** Internal tests are held while the semester runs, so a semester batch 2022 has not reached yet is refused. */
export async function expectBatchInSemester(page: Page, semesterNo: number): Promise<void> {
  const at = await currentBatchSemester(page);
  expect(at !== null && at >= semesterNo, `semester ${semesterNo}'s internal tests are held once batch 2022 is in semester ${semesterNo}; it is at semester ${at ?? 'none'}`).toBe(true);
}

/**
 * Every internal test's timetable of a semester (CIA1, CIA2, MODEL). The papers are the subjects of each branch's
 * semester (no nominal roll is needed), so the curriculum, the students, the semester's cycle and the tests themselves
 * are ensured first.
 */
export async function ensureInternalTestTimetable(page: Page, semesterNo: number): Promise<Record<string, EnsureResult>> {
  return once(`ensureInternalTestTimetable:${semesterNo}`, async () => {
    await ensureNominalRollPrerequisites(page, semesterNo);
    await ensureInternalTestSettings(page);
    await expectBatchInSemester(page, semesterNo);
    return new InternalTestTimetablePage(page).ensureSemester(semesterNo);
  });
}
