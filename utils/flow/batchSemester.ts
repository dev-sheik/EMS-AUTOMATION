import { Page } from '@playwright/test';
import { CYCLES_GROUP, ExamSettingsPage } from '../../pages/setup/ExamSettingsPage';
import { EXAM_CYCLES, SUPPLEMENTARY_CYCLE } from '../../test-data';
import type { AttemptCycle } from '../../test-data/results/marks-plan.data';

/**
 * How far batch 2022 has got: the semester of the exam cycle that is current now (Setup > Exam Settings), or null when
 * no cycle of the batch is current yet (a fresh system before Exam Settings, or a database still on another cycle).
 *
 * Real-time events (a transfer, a break, a rejoin) happen at a point in the batch's life; a module that records one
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
