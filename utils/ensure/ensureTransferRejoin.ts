import { Page, expect } from '@playwright/test';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { TransferRejoinHandlingPage } from '../../pages/setup/TransferRejoinHandlingPage';
import { MOVEMENT_SEMESTER } from '../../test-data';
import { currentBatchSemester } from '../flow/batchSemester';
import { ensureStudents } from './ensureStudents';

/**
 * The recorded transfer, transfer back and rejoin of one batch-2022 student. These are real-time events of semester 7:
 * recording them earlier would take the student off the rolls of semesters 1 to 6, so this refuses unless the batch has
 * reached semester 7 (the full flow calls it at the start of semester 7). Needs the students, so those are ensured first.
 */
export async function ensureTransferRejoin(page: Page): Promise<Record<string, EnsureResult>> {
  const semester = await currentBatchSemester(page);
  expect(
    semester !== null && semester >= MOVEMENT_SEMESTER,
    `transfers and the rejoin happen in semester ${MOVEMENT_SEMESTER}; batch 2022 is at semester ${semester ?? 'none (no batch cycle is current)'}`,
  ).toBe(true);
  await ensureStudents(page);
  return new TransferRejoinHandlingPage(page).ensureAll();
}
