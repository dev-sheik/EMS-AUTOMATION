import { Page } from '@playwright/test';
import { CYCLES_GROUP, ExamSettingsPage } from '../../pages/setup/ExamSettingsPage';
import { EXAM_CYCLES, SUPPLEMENTARY_CYCLE, examOfSemester } from '../../test-data';
import type { AttemptCycle } from '../../test-data/results/marks-plan.data';

/**
 * How far the college has got: the exam whose cycle is current now (Setup > Exam Settings), counted by batch 2022's
 * semester (exam 3 is batch 2022's semester 3 and batch 2023's semester 1, see test-data/setup/batches.data.ts), or null
 * when none of them is current yet (a fresh system before Exam Settings, or a database still on another cycle).
 *
 * Real-time events (a new batch, a transfer, a break, a rejoin) happen at a point in a batch's life; a module that records one
 * checks this first, so running it on its own can never put the event before the semesters that come earlier.
 */
export async function currentBatchSemester(page: Page): Promise<number | null> {
  const settings = new ExamSettingsPage(page);
  await settings.openFresh(CYCLES_GROUP);
  const current = settings.currentCycleRows;
  if ((await current.count()) !== 1) return null;
  const name = ((await current.getByRole('cell').nth(3).textContent()) ?? '').trim();
  return [...EXAM_CYCLES, SUPPLEMENTARY_CYCLE].find((c) => c.name === name)?.semesterNo ?? null;
}

/** Why something that happens before an exam cannot be there yet, or null once the college has got to that exam. */
export async function waitingForExam(page: Page, exam: number, what: string): Promise<string | null> {
  const at = await currentBatchSemester(page);
  return at !== null && at >= exam ? null : `${what} before exam ${exam}; the college is at ${at === null ? 'none yet' : `exam ${at}`}`;
}

/** Why a batch is not there yet, or null once it is: a batch is admitted when the college moves on to its first exam. */
export const waitingForBatch = (page: Page, batch: number): Promise<string | null> => waitingForExam(page, examOfSemester(batch, 1), `batch ${batch} is admitted`);

/** Whether the supplementary exam has been set up yet: its cycle is added only after the final semester's results. */
export async function hasSupplementaryCycle(page: Page): Promise<boolean> {
  const settings = new ExamSettingsPage(page);
  await settings.openFresh(CYCLES_GROUP);
  return (await settings.cycleRow(SUPPLEMENTARY_CYCLE).count()) > 0;
}

/** The exam the batch is at now: a semester's end-semester cycle (1–8), 'SUPPLEMENTARY', or null. */
export async function currentAttemptCycle(page: Page): Promise<AttemptCycle | null> {
  const settings = new ExamSettingsPage(page);
  await settings.openFresh(CYCLES_GROUP);
  const current = settings.currentCycleRows;
  if ((await current.count()) !== 1) return null;
  const name = ((await current.getByRole('cell').nth(3).textContent()) ?? '').trim();
  if (name === SUPPLEMENTARY_CYCLE.name) return 'SUPPLEMENTARY';
  return EXAM_CYCLES.find((c) => c.name === name)?.semesterNo ?? null;
}
