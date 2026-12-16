import { Page } from '@playwright/test';
import type { EnsureResult } from '../../pages/setup/ProgrammesBranchesPage';
import { TransferRejoinHandlingPage } from '../../pages/setup/TransferRejoinHandlingPage';
import { ensureStudents } from './ensureStudents';

/** The recorded transfer, transfer back and rejoin of one batch-2022 student. Needs the students, so those are ensured first. */
export async function ensureTransferRejoin(page: Page): Promise<Record<string, EnsureResult>> {
  await ensureStudents(page);
  return new TransferRejoinHandlingPage(page).ensureAll();
}
