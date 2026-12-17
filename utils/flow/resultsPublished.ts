import { Page, expect } from '@playwright/test';
import { SUPPLEMENTARY_CYCLE, type PublishedThrough } from '../../test-data/results/grade-sheet.data';
import { cycleOfSemester, type ExamCycleData } from '../../test-data/setup/exam-settings.data';
import { SEMESTERS } from '../../test-data/setup/subjects.data';

/**
 * How far batch 2022's results are published, read from Setup > Result Publication: 'SUPPLEMENTARY' when the
 * supplementary exam after semester 8 is published too, 'SEMESTER_8' when the semester-8 exam is, null otherwise.
 *
 * A read-only look (nothing is ticked or saved). The consolidated grade sheet uses only published cycles, so a module
 * that checks finished grade sheets asks this first and waits (skips) until the batch's results are out.
 */
export async function resultsPublishedThrough(page: Page): Promise<PublishedThrough | null> {
  const list = page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/result-publications'));
  await page.goto('/setup/result-publication');
  await list;
  await expect(page.getByText('Loading…')).toHaveCount(0);

  const published = async (cycle: Pick<ExamCycleData, 'year' | 'semester' | 'term'>): Promise<boolean> => {
    // The examination years are listed on the left ("2025", "N of M published"); the cycles of the chosen year on the right.
    // The year is the button's bold first line; the count line under it runs into the name, so match the bold text.
    const year = page.getByRole('button').filter({ has: page.locator('b', { hasText: new RegExp(`^${cycle.year}$`) }) });
    if ((await year.count()) === 0) return false;
    if ((await year.getAttribute('aria-current')) !== 'true') await year.click();
    await expect(page.getByText(`Examination year ${cycle.year}`)).toBeVisible();
    const box = page.getByRole('checkbox', { name: `Published: ${cycle.semester} semester, ${cycle.term}`, exact: true });
    return (await box.count()) === 1 && box.isChecked();
  };

  if (!(await published(cycleOfSemester(SEMESTERS)))) return null;
  return (await published(SUPPLEMENTARY_CYCLE)) ? 'SUPPLEMENTARY' : 'SEMESTER_8';
}
