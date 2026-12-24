import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { ResultPublicationPage } from '../../pages/setup/ResultPublicationPage';
import { EXAM_CYCLES, cycleOfSemester } from '../../test-data/setup/exam-settings.data';
import { FUTURE_PUBLICATION_DATE, PUBLICATION_STATUS, publicationDate } from '../../test-data/setup/result-publication.data';
import { currentBatchSemester } from '../../utils/flow/batchSemester';
import { onceConfirm } from '../../utils/confirm';

/**
 * Result Publication for semester 1 of batch 2022 (END SEMESTER NOV/DEC 2022): the controller publishes the semester's
 * results once every mark is in. Publishing locks the cycle's marks, so this runs only after mark entry.
 */
const SEMESTER = 1;
const cycle = cycleOfSemester(SEMESTER);
const date = publicationDate(SEMESTER);
const years = [...new Set(EXAM_CYCLES.map((c) => c.year))];

test.describe(`Result Publication (SU-14), batch ${BATCH_YEAR}, semester ${SEMESTER} (${cycle.name})`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    const at = await currentBatchSemester(sharedPage);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(at === null || at < SEMESTER, `batch ${BATCH_YEAR} is not in semester ${SEMESTER} yet (current: ${at ?? 'none'})`);
    const marksIn = await new ResultPublicationPage(sharedPage).marksEntered(SEMESTER);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(!marksIn, `the marks of semester ${SEMESTER} (${cycle.name}) are not all entered yet, and publishing would lock them`);
  });

  test(`the semester ${SEMESTER} results are published on ${date} (published, or verified when already)`, async ({ sharedPage }, testInfo) => {
    const result = await new ResultPublicationPage(sharedPage).ensureSemester(SEMESTER);
    testInfo.annotations.push({ type: 'ensure', description: JSON.stringify(result) });
  });

  test(`every examination year of the batch is listed, and ${cycle.year} shows semester ${SEMESTER} as live`, async ({ sharedPage }) => {
    const publications = new ResultPublicationPage(sharedPage);
    await publications.openCycle(cycle);
    for (const y of years) await expect(publications.yearButton(y)).toBeVisible();
    await publications.expectRow(cycle, true, date, PUBLICATION_STATUS.live);
    // The year's line counts its live cycles; semester 1 is one of them.
    await expect(publications.yearButton(cycle.year)).toContainText(/[1-9]\d* of \d+ published$/);
    // The semester's row reads: year, semester, term.
    const cells = publications.row(cycle).getByRole('cell');
    await expect(cells.nth(1)).toHaveText(String(cycle.year));
    await expect(cells.nth(2)).toHaveText(`${cycle.semester} semester`);
    await expect(cells.nth(3)).toHaveText(cycle.term);
    await expect(publications.status).toHaveCount(0);
  });

  test('Update and Cancel stay disabled until something changes, and undoing a change disables them again', async ({ sharedPage }) => {
    const publications = new ResultPublicationPage(sharedPage);
    await publications.openCycle(cycle);
    await expect(publications.updateButton).toBeDisabled();
    await expect(publications.cancelButton).toBeDisabled();
    await publications.publishedBox(cycle).uncheck();
    await expect(publications.status).toHaveText('EDITING');
    await expect(publications.updateButton).toBeEnabled();
    await publications.publishedBox(cycle).check();
    await expect(publications.updateButton).toBeDisabled();
    await expect(publications.status).toHaveCount(0);
    await publications.dateBox(cycle).fill(FUTURE_PUBLICATION_DATE);
    await publications.cancelButton.click();
    await publications.expectRow(cycle, true, date, PUBLICATION_STATUS.live);
  });

  test('a published row without a publication date is refused, and nothing is saved', async ({ sharedPage }) => {
    const publications = new ResultPublicationPage(sharedPage);
    await publications.openCycle(cycle);
    await publications.dateBox(cycle).fill('');
    await publications.updateButton.click();
    await publications.expectRefusal('Enter the publication date for every published row');
    await expect(publications.alert).toContainText('That could not be done.');
    await expect(publications.status).toHaveText('EDITING');
    await publications.openCycle(cycle);
    await publications.expectRow(cycle, true, date, PUBLICATION_STATUS.live);
  });

  test('a publication date still to come shows the results as scheduled (the date is put back)', async ({ sharedPage }) => {
    const publications = new ResultPublicationPage(sharedPage);
    try {
      await publications.openCycle(cycle);
      await publications.dateBox(cycle).fill(FUTURE_PUBLICATION_DATE);
      await publications.update();
      await publications.openCycle(cycle);
      await publications.expectRow(cycle, true, FUTURE_PUBLICATION_DATE, PUBLICATION_STATUS.scheduled);
    } finally {
      await publications.restore(cycle, true, date);
    }
    await publications.openCycle(cycle);
    await publications.expectRow(cycle, true, date, PUBLICATION_STATUS.live);
  });

  test('choosing another year with unsaved changes asks first: Cancel stays, OK moves on and drops the change', async ({ sharedPage }) => {
    const publications = new ResultPublicationPage(sharedPage);
    const other = cycleOfSemester(SEMESTER + 2);
    await publications.openCycle(cycle);
    await publications.dateBox(cycle).fill(FUTURE_PUBLICATION_DATE);

    const cancelled = onceConfirm(publications.page, (dialog) => {
      expect(dialog.message()).toBe('Discard your unsaved changes?');
      return dialog.dismiss();
    });
    await publications.yearButton(other.year).click();
    await cancelled;
    await expect(publications.heading).toHaveText(`Examination year ${cycle.year}`);
    await expect(publications.dateBox(cycle)).toHaveValue(FUTURE_PUBLICATION_DATE);

    const accepted = onceConfirm(publications.page, (dialog) => dialog.accept());
    await publications.yearButton(other.year).click();
    await accepted;
    await expect(publications.heading).toHaveText(`Examination year ${other.year}`);
    await publications.showYear(cycle.year);
    await publications.expectRow(cycle, true, date, PUBLICATION_STATUS.live);
  });
});
