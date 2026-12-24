import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { SEMESTER_GRADE_SCHEME as scheme, TEMPORARY_SCHEME_YEAR } from '../../test-data';
import { onceConfirm } from '../../utils/confirm';

const TRIAL_YEAR = 2098; // never saved: used only for entries that are meant to be refused

test.describe(`Semester Grade Scheme (SU-05), batch ${BATCH_YEAR}`, () => {
  test.describe.configure({ mode: 'serial' });

  test(`the scheme for the ${scheme.effectiveFrom} batch onwards has the right ranges (added, or verified when already there)`, async ({ semesterGradesPage: grades }, testInfo) => {
    const result = await grades.ensureScheme(scheme);
    testInfo.annotations.push({ type: 'ensure', description: `${scheme.effectiveFrom} batch onwards: ${result}` });
    await grades.expectBands(scheme.bands);
  });

  test('the list shows the batch with its number of ranges', async ({ semesterGradesPage: grades }) => {
    await grades.open();
    await grades.expectRow(scheme);
    await expect(grades.batchButton(scheme.effectiveFrom)).toHaveText(`${scheme.effectiveFrom} batch onwards`);
  });

  test('a new batch starts as a copy of the latest one', async ({ semesterGradesPage: grades }) => {
    await grades.open();
    const latest = grades.page.getByRole('row').nth(1);
    const ranges = Number(await latest.getByRole('cell').nth(1).innerText());
    await grades.startNew();
    await expect(grades.batchYear).toHaveValue('');
    expect(await grades.bandCount()).toBe(ranges);
    await expect(grades.saveButton).toBeDisabled();
  });

  test('Save and Cancel stay disabled until something changes, and Cancel puts the values back', async ({ semesterGradesPage: grades }) => {
    await grades.open();
    await grades.select(scheme.effectiveFrom);
    await expect(grades.saveButton).toBeDisabled();
    await expect(grades.cancelButton).toBeDisabled();

    await grades.cell('Grade', 0).fill('Z');
    await expect(grades.status).toHaveText('EDITING');
    await expect(grades.saveButton).toBeEnabled();
    await grades.cancelButton.click();
    await grades.expectBands(scheme.bands);
    await expect(grades.saveButton).toBeDisabled();
  });

  test('ranges that overlap are refused, and nothing is saved', async ({ semesterGradesPage: grades }) => {
    await grades.open();
    await grades.startNew();
    await grades.batchYear.fill(String(TRIAL_YEAR));
    await grades.cell('Marks to', 1).fill('95'); // 81-95 runs into 91-100
    await grades.saveButton.click();
    await grades.expectRefusal('this range overlaps another range');
    await grades.open();
    await expect(grades.row(TRIAL_YEAR)).toHaveCount(0);
  });

  test('a range that ends before it starts is refused', async ({ semesterGradesPage: grades }) => {
    await grades.open();
    await grades.startNew();
    await grades.batchYear.fill(String(TRIAL_YEAR));
    await grades.cell('Marks from', 0).fill('100');
    await grades.cell('Marks to', 0).fill('91');
    await grades.saveButton.click();
    await grades.expectRefusal('the "from" value cannot be more than the "to" value');
    await grades.open();
    await expect(grades.row(TRIAL_YEAR)).toHaveCount(0);
  });

  test('a batch without a year, a range without a grade, and a scheme without ranges are refused', async ({ semesterGradesPage: grades }) => {
    await grades.open();
    await grades.startNew();
    await grades.cell('Grade', 0).fill('Q');
    await grades.saveButton.click();
    await grades.expectRefusal('Enter the batch year');

    await grades.batchYear.fill(String(TRIAL_YEAR));
    await grades.cell('Grade', 0).fill('');
    await grades.saveButton.click();
    await grades.expectRefusal('Enter the grade');

    await grades.clearBands();
    await expect(grades.page.getByText('No grade ranges yet.')).toBeVisible();
    await grades.saveButton.click();
    await grades.expectRefusal('Add at least one grade range');

    await grades.open();
    await expect(grades.row(TRIAL_YEAR)).toHaveCount(0);
  });

  test('a batch that already has a scheme is refused a second one', async ({ semesterGradesPage: grades }) => {
    await grades.open();
    await grades.startNew();
    await grades.batchYear.fill(String(scheme.effectiveFrom));
    await grades.cell('Grade', 0).fill('Z');
    await grades.saveButton.click();
    await grades.expectRefusal('A scheme already exists for that batch.');
    await grades.open();
    await grades.select(scheme.effectiveFrom);
    await grades.expectBands(scheme.bands);
  });

  test('starting a new batch with unsaved edits asks first: Cancel stays, OK moves on', async ({ semesterGradesPage: grades }) => {
    await grades.open();
    await grades.select(scheme.effectiveFrom);
    await grades.cell('Classification', 0).fill('Unsaved text');

    const cancelled = onceConfirm(grades.page, (dialog) => {
      expect(dialog.message()).toBe('Discard your unsaved changes?');
      return dialog.dismiss();
    });
    await grades.newButton.click();
    await cancelled;
    await expect(grades.batchYear).toHaveValue(String(scheme.effectiveFrom));
    await expect(grades.cell('Classification', 0)).toHaveValue('Unsaved text');

    const accepted = onceConfirm(grades.page, (dialog) => dialog.accept());
    await grades.newButton.click();
    await accepted;
    await expect(grades.batchYear).toHaveValue('');
    await grades.select(scheme.effectiveFrom);
    await grades.expectBands(scheme.bands);
  });

  test('a batch can be added, edited and deleted, leaving the list as it was', async ({ semesterGradesPage: grades }) => {
    const year = TEMPORARY_SCHEME_YEAR;
    const bands = [
      { 'Marks from': 50, 'Marks to': 100, Classification: 'Pass', Grade: 'P', 'Grade point': 5 },
      { 'Marks from': 0, 'Marks to': 49.5, Classification: 'Fail', Grade: 'F', 'Grade point': 0 },
    ];
    try {
      await grades.removeIfPresent(year);
      await grades.open();
      await grades.startNew();
      await grades.fillBatch({ effectiveFrom: year, bands });
      await grades.save();
      await grades.open();
      await grades.expectRow({ effectiveFrom: year, bands });
      await grades.select(year);
      await grades.expectBands(bands);

      // Edit: change a grade, take out the last range and add another.
      await grades.cell('Grade', 0).fill('PP');
      await grades.removeButtons.nth(1).click();
      await grades.addButton.click();
      await grades.cell('Marks from', 1).fill('0');
      await grades.cell('Marks to', 1).fill('49');
      await grades.cell('Classification', 1).fill('Re-appear');
      await grades.cell('Grade', 1).fill('U');
      await grades.cell('Grade point', 1).fill('0');
      await grades.save();
      await grades.open();
      await grades.select(year);
      await grades.expectBands([
        { ...bands[0]!, Grade: 'PP' },
        { 'Marks from': 0, 'Marks to': 49, Classification: 'Re-appear', Grade: 'U', 'Grade point': 0 },
      ]);

      // Delete: saying no keeps it, saying yes removes it.
      const cancelled = onceConfirm(grades.page, (dialog) => {
        expect(dialog.message()).toContain(`${year} batch`);
        return dialog.dismiss();
      });
      await grades.deleteButton.click();
      await cancelled;
      await expect(grades.row(year)).toHaveCount(1);
      await grades.deleteSelected();
      await expect(grades.row(year)).toHaveCount(0);
      await grades.open();
      await expect(grades.row(year)).toHaveCount(0);
    } finally {
      await grades.removeIfPresent(year);
    }
  });
});
