import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { FINAL_CLASSIFICATION_SCHEME as scheme, TEMPORARY_SCHEME_YEAR } from '../../test-data';

const TRIAL_YEAR = 2098; // never saved: used only for entries that are meant to be refused
const FIRST = 'Classification: first attempt';

test.describe(`Final Classification Scheme (SU-06), batch ${BATCH_YEAR}`, () => {
  test.describe.configure({ mode: 'serial' });

  test(`the scheme for the ${scheme.effectiveFrom} batch onwards has the right ranges (added, or verified when already there)`, async ({ finalClassificationPage: scale }, testInfo) => {
    const result = await scale.ensureScheme(scheme);
    testInfo.annotations.push({ type: 'ensure', description: `${scheme.effectiveFrom} batch onwards: ${result}` });
    await scale.expectBands(scheme.bands);
  });

  test('the list shows the batch with its number of ranges', async ({ finalClassificationPage: scale }) => {
    await scale.open();
    await scale.expectRow(scheme);
    await expect(scale.batchButton(scheme.effectiveFrom)).toHaveText(`${scheme.effectiveFrom} batch onwards`);
  });

  test('a new batch starts as a copy of the latest one', async ({ finalClassificationPage: scale }) => {
    await scale.open();
    const ranges = Number(await scale.page.getByRole('row').nth(1).getByRole('cell').nth(1).innerText());
    await scale.startNew();
    await expect(scale.batchYear).toHaveValue('');
    expect(await scale.bandCount()).toBe(ranges);
    await expect(scale.saveButton).toBeDisabled();
  });

  test('Save and Cancel stay disabled until something changes, and Cancel puts the values back', async ({ finalClassificationPage: scale }) => {
    await scale.open();
    await scale.select(scheme.effectiveFrom);
    await expect(scale.saveButton).toBeDisabled();
    await expect(scale.cancelButton).toBeDisabled();

    await scale.cell('Grade', 0).fill('Z');
    await expect(scale.status).toHaveText('EDITING');
    await expect(scale.saveButton).toBeEnabled();
    await scale.cancelButton.click();
    await scale.expectBands(scheme.bands);
    await expect(scale.saveButton).toBeDisabled();
  });

  test('CGPA ranges that overlap are refused, and nothing is saved', async ({ finalClassificationPage: scale }) => {
    await scale.open();
    await scale.startNew();
    await scale.batchYear.fill(String(TRIAL_YEAR));
    await scale.cell('CGPA to', 1).fill('9'); // 7-9 runs into 8.5-10
    await scale.saveButton.click();
    await expect(scale.alert).toContainText('That could not be done.');
    await expect(scale.alert).toContainText('CGPA: this range overlaps another range');
    await scale.open();
    await expect(scale.row(TRIAL_YEAR)).toHaveCount(0);
  });

  test('a range that ends before it starts is refused', async ({ finalClassificationPage: scale }) => {
    await scale.open();
    await scale.startNew();
    await scale.batchYear.fill(String(TRIAL_YEAR));
    await scale.cell('CGPA from', 0).fill('10');
    await scale.cell('CGPA to', 0).fill('8.5');
    await scale.saveButton.click();
    await expect(scale.alert).toContainText('the "from" value cannot be more than the "to" value');
    await scale.open();
    await expect(scale.row(TRIAL_YEAR)).toHaveCount(0);
  });

  test('a CGPA above 10 is refused', async ({ finalClassificationPage: scale }) => {
    await scale.open();
    await scale.startNew();
    await scale.batchYear.fill(String(TRIAL_YEAR));
    await scale.cell('CGPA to', 0).fill('11');
    await scale.saveButton.click();
    await expect(scale.alert).toContainText('CGPA cannot be more than 10');
    await scale.open();
    await expect(scale.row(TRIAL_YEAR)).toHaveCount(0);
  });

  test('the CGPA boxes take only digits and two decimals', async ({ finalClassificationPage: scale }) => {
    await scale.open();
    await scale.startNew();
    await scale.cell('CGPA from', 0).clear();
    await scale.cell('CGPA from', 0).pressSequentially('a-8.756');
    await expect(scale.cell('CGPA from', 0)).toHaveValue('8.75');
    await scale.cancelButton.click();
  });

  test('a long classification, a batch without a year, a range without a grade and a scheme without ranges are refused', async ({ finalClassificationPage: scale }) => {
    await scale.open();
    await scale.startNew();
    await scale.cell('Grade', 0).fill('Q');
    await scale.saveButton.click();
    await expect(scale.alert).toContainText('Enter the batch year');

    await scale.batchYear.fill(String(TRIAL_YEAR));
    await scale.cell(FIRST, 0).fill('X'.repeat(61));
    await scale.saveButton.click();
    await expect(scale.alert).toContainText('can be up to 60 characters');

    await scale.cell(FIRST, 0).fill('Ok');
    await scale.cell('Grade', 0).fill('');
    await scale.saveButton.click();
    await expect(scale.alert).toContainText('Enter the grade');

    await scale.clearBands();
    await expect(scale.page.getByText('No CGPA ranges yet.')).toBeVisible();
    await scale.saveButton.click();
    await expect(scale.alert).toContainText('Add at least one CGPA range');

    await scale.open();
    await expect(scale.row(TRIAL_YEAR)).toHaveCount(0);
  });

  test('a batch that already has a scheme is refused a second one', async ({ finalClassificationPage: scale }) => {
    await scale.open();
    await scale.startNew();
    await scale.batchYear.fill(String(scheme.effectiveFrom));
    await scale.cell('Grade', 0).fill('Z');
    await scale.saveButton.click();
    await expect(scale.alert).toContainText('A scheme already exists for that batch.');
    await scale.open();
    await scale.select(scheme.effectiveFrom);
    await scale.expectBands(scheme.bands);
  });

  test('starting a new batch with unsaved edits asks first: Cancel stays, OK moves on', async ({ finalClassificationPage: scale }) => {
    await scale.open();
    await scale.select(scheme.effectiveFrom);
    await scale.cell(FIRST, 0).fill('Unsaved text');

    scale.page.once('dialog', (dialog) => {
      expect(dialog.message()).toBe('Discard your unsaved changes?');
      void dialog.dismiss();
    });
    await scale.newButton.click();
    await expect(scale.batchYear).toHaveValue(String(scheme.effectiveFrom));
    await expect(scale.cell(FIRST, 0)).toHaveValue('Unsaved text');

    scale.page.once('dialog', (dialog) => void dialog.accept());
    await scale.newButton.click();
    await expect(scale.batchYear).toHaveValue('');
    await scale.select(scheme.effectiveFrom);
    await scale.expectBands(scheme.bands);
  });

  test('a batch can be added, edited and deleted, leaving the list as it was', async ({ finalClassificationPage: scale }) => {
    const year = TEMPORARY_SCHEME_YEAR;
    const bands = [
      { 'CGPA from': 5, 'CGPA to': 10, Grade: 'P', [FIRST]: 'Pass', 'Classification: cleared with arrear': 'Pass', 'Classification: for rejoin categories': 'Pass' },
      { 'CGPA from': 0, 'CGPA to': 4.5, Grade: 'F', [FIRST]: 'Fail', 'Classification: cleared with arrear': '', 'Classification: for rejoin categories': '' },
    ];
    try {
      await scale.removeIfPresent(year);
      await scale.open();
      await scale.startNew();
      await scale.fillBatch({ effectiveFrom: year, bands });
      await scale.save();
      await scale.open();
      await scale.expectRow({ effectiveFrom: year, bands });
      await scale.select(year);
      await scale.expectBands(bands);

      // Edit: change a grade and the classification of the second range.
      await scale.cell('Grade', 0).fill('PP');
      await scale.cell(FIRST, 1).fill('Not classified');
      await scale.save();
      await scale.open();
      await scale.select(year);
      await scale.expectBands([{ ...bands[0]!, Grade: 'PP' }, { ...bands[1]!, [FIRST]: 'Not classified' }]);

      // Delete: saying no keeps it, saying yes removes it.
      scale.page.once('dialog', (dialog) => {
        expect(dialog.message()).toContain(`${year} batch`);
        void dialog.dismiss();
      });
      await scale.deleteButton.click();
      await expect(scale.row(year)).toHaveCount(1);
      await scale.deleteSelected();
      await expect(scale.row(year)).toHaveCount(0);
      await scale.open();
      await expect(scale.row(year)).toHaveCount(0);
    } finally {
      await scale.removeIfPresent(year);
    }
  });
});
