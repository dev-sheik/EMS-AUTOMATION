import { Page, expect } from '@playwright/test';
import { SUPPLEMENTARY_CYCLE, type PublishedThrough } from '../../test-data/results/grade-sheet.data';
import { cycleOfSemester, type ExamCycleData } from '../../test-data/setup/exam-settings.data';
import { SEMESTERS } from '../../test-data/setup/subjects.data';

/** Opens Result Publication. A read-only look: nothing here ticks or saves anything. */
async function openPublications(page: Page): Promise<void> {
  const list = page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/result-publications'));
  await page.goto('/setup/result-publication');
  await list;
  await expect(page.getByText('Loading…')).toHaveCount(0);
}

/** Whether a cycle's Published box is ticked on the open screen (false when the cycle is not there). */
async function isPublished(page: Page, cycle: Pick<ExamCycleData, 'year' | 'semester' | 'term'>): Promise<boolean> {
  // The examination years are listed on the left ("2025", "N of M published"); the cycles of the chosen year on the right.
  // The year is the button's bold first line; the count line under it runs into the name, so match the bold text.
  const year = page.getByRole('button').filter({ has: page.locator('b', { hasText: new RegExp(`^${cycle.year}$`) }) });
  if ((await year.count()) === 0) return false;
  if ((await year.getAttribute('aria-current')) !== 'true') await year.click();
  await expect(page.getByText(`Examination year ${cycle.year}`)).toBeVisible();
  const box = page.getByRole('checkbox', { name: `Published: ${cycle.semester} semester, ${cycle.term}`, exact: true });
  return (await box.count()) === 1 && box.isChecked();
}

/**
 * How far batch 2022's results are published, read from Setup > Result Publication: 'SUPPLEMENTARY' when the
 * supplementary exam after semester 8 is published too, 'SEMESTER_8' when the semester-8 exam is, null otherwise.
 *
 * The consolidated grade sheet uses only published cycles, so a module that checks finished grade sheets asks this first
 * and waits (skips) until the batch's results are out.
 */
export async function resultsPublishedThrough(page: Page): Promise<PublishedThrough | null> {
  await openPublications(page);
  if (!(await isPublished(page, cycleOfSemester(SEMESTERS)))) return null;
  return (await isPublished(page, SUPPLEMENTARY_CYCLE)) ? 'SUPPLEMENTARY' : 'SEMESTER_8';
}

/**
 * Refuses something that belongs before an exam (a batch's admission, a lateral entry, a break, a rejoin) once that exam's
 * results are out: the exam is history, and nobody can join or leave it any more. A database that got there without it was
 * conducted with fewer batches than this run has, which EMS_BATCHES must say.
 */
export async function expectNotTooLate(page: Page, exam: number, what: string): Promise<void> {
  await openPublications(page);
  const cycle = cycleOfSemester(exam);
  if (!(await isPublished(page, cycle))) return;
  throw new Error(
    `${what} is missing, and it comes before ${cycle.name}, whose results are already published. This database was conducted with fewer batches: set EMS_BATCHES in .env to the ones it holds (EMS_BATCHES=2022 for batch 2022 alone).`,
  );
}
