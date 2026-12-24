import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { InternalTestSettingsPage } from '../../pages/setup/InternalTestSettingsPage';
import {
  EDITED_TEMPORARY_INTERNAL_TEST as edited,
  INTERNAL_TESTS,
  INTERNAL_TEST_LEVEL,
  TEMPORARY_INTERNAL_TEST as temporary,
} from '../../test-data/setup/internal-test-settings.data';
import { ensureProgrammes } from '../../utils/ensure/ensureProgrammes';
import { onceConfirm } from '../../utils/confirm';

const [cia1, cia2, model] = INTERNAL_TESTS as readonly [(typeof INTERNAL_TESTS)[number], (typeof INTERNAL_TESTS)[number], (typeof INTERNAL_TESTS)[number]];

test.describe(`Internal Test Settings (SU-15), batch ${BATCH_YEAR} (${INTERNAL_TEST_LEVEL})`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    // Tests belong to a programme category (level), which comes from Programmes & Branches.
    await ensureProgrammes(sharedPage);
  });

  for (const t of INTERNAL_TESTS) {
    test(`${t.code} "${t.name}" has its components and maximum marks (added, or verified when already there)`, async ({ sharedPage }, testInfo) => {
      const tests = new InternalTestSettingsPage(sharedPage);
      const result = await tests.ensureTest(t);
      testInfo.annotations.push({ type: 'ensure', description: `${t.code}: ${result}` });
      await tests.expectForm(t);
    });
  }

  test('the list shows every test of the category with ticks for Mark, TQA and attendance', async ({ sharedPage }) => {
    const tests = new InternalTestSettingsPage(sharedPage);
    await tests.open();
    await expect(tests.levelSelect.locator('option:checked')).toHaveText(INTERNAL_TEST_LEVEL);
    for (const t of INTERNAL_TESTS) await tests.expectListRow(t);
    // A fresh visit shows no SAVED / EDITING pill.
    await expect(tests.status).toHaveCount(0);
  });

  test('the components decide which boxes can be filled: unticking Mark locks the test marks, ticking TQA and Attendance opens theirs', async ({ sharedPage }) => {
    const tests = new InternalTestSettingsPage(sharedPage);
    await tests.open();
    await tests.select(model.code);
    await expect(tests.testMax('Theory')).toBeEnabled();
    await expect(tests.tqaMax('Theory')).toBeDisabled();
    await expect(tests.closureDate).toBeDisabled();
    await expect(tests.prescribedHours).toBeDisabled();
    // Hours per mark can always be filled.
    await expect(tests.hoursPerMark('Theory')).toBeEnabled();

    await tests.hasMark.uncheck();
    await expect(tests.testMax('Theory')).toBeDisabled();
    await expect(tests.testMax('Practical')).toBeDisabled();
    await expect(tests.testMax('Project')).toBeDisabled();
    await tests.hasTqa.check();
    await expect(tests.tqaMax('Theory')).toBeEnabled();
    await tests.hasAttendance.check();
    await expect(tests.closureDate).toBeEnabled();
    await expect(tests.prescribedHours).toBeEnabled();
    await expect(tests.status).toHaveText('EDITING');

    await tests.cancelButton.click();
    await tests.expectForm(model);
  });

  test('a new test without a code or a name is refused, and nothing is saved', async ({ sharedPage }) => {
    const tests = new InternalTestSettingsPage(sharedPage);
    await tests.open();
    const before = await tests.listTable.getByRole('row').count();
    await tests.startNew();
    await tests.testMax('Theory').fill('50');
    await tests.saveButton.click();
    await tests.expectRefusal('Enter the test code');
    await tests.expectRefusal('Enter the test name');
    await expect(tests.status).toHaveText('EDITING');
    await tests.open();
    await expect(tests.listTable.getByRole('row')).toHaveCount(before);
  });

  test('negative, fractional and over-1000 maximum marks are refused beside their boxes, and nothing is saved', async ({ sharedPage }) => {
    const tests = new InternalTestSettingsPage(sharedPage);
    try {
      await tests.removeIfPresent(temporary.code);
      await tests.startNew();
      await tests.code.fill(temporary.code);
      await tests.name.fill(temporary.name);
      await tests.testMax('Theory').fill('-5');
      await tests.testMax('Practical').fill('2.5');
      await tests.testMax('Project').fill('1001');
      await tests.saveButton.click();
      await tests.expectRefusal('The theory test mark cannot be negative');
      await tests.expectRefusal('The practical test mark must be a whole number');
      await tests.expectRefusal('The project test mark cannot be more than 1000');
      await expect(tests.testMax('Theory')).toHaveAttribute('aria-invalid', 'true');

      // Correcting a box clears its message.
      await tests.testMax('Theory').fill('50');
      await expect(tests.testMax('Theory')).not.toHaveAttribute('aria-invalid', 'true');
      await expect(tests.page.getByRole('alert').filter({ hasText: 'The theory test mark cannot be negative' })).toHaveCount(0);

      await tests.open();
      await expect(tests.row(temporary.code)).toHaveCount(0);
    } finally {
      await tests.removeIfPresent(temporary.code);
    }
  });

  test('a test code already used in the category is refused', async ({ sharedPage }) => {
    const tests = new InternalTestSettingsPage(sharedPage);
    await tests.open();
    await tests.startNew();
    await tests.code.fill(cia1.code);
    await tests.name.fill('Duplicate of CIA1');
    await tests.saveButton.click();
    await tests.expectRefusal('That test code is already used in this programme category.');
    await expect(tests.alert.first()).toContainText('That could not be done.');
    await tests.open();
    await expect(tests.row(cia1.code)).toHaveCount(1);
    await tests.select(cia1.code);
    await tests.expectForm(cia1);
  });

  test('Save and Cancel stay disabled until something changes', async ({ sharedPage }) => {
    const tests = new InternalTestSettingsPage(sharedPage);
    await tests.open();
    await tests.select(cia1.code);
    await expect(tests.saveButton).toBeDisabled();
    await expect(tests.cancelButton).toBeDisabled();
    await tests.name.fill('Changed name');
    await expect(tests.status).toHaveText('EDITING');
    await expect(tests.saveButton).toBeEnabled();
    // Typing the old value back is no change at all.
    await tests.name.fill(cia1.name);
    await expect(tests.saveButton).toBeDisabled();
    await tests.prescribedHours.fill('50');
    await tests.cancelButton.click();
    await tests.expectForm(cia1);
    await expect(tests.saveButton).toBeDisabled();
  });

  test('choosing another test with unsaved edits asks first: Cancel stays, OK moves on and drops the edit', async ({ sharedPage }) => {
    const tests = new InternalTestSettingsPage(sharedPage);
    await tests.open();
    await tests.select(cia1.code);
    await tests.testMax('Theory').fill('60');

    const cancelled = onceConfirm(tests.page, (dialog) => {
      expect(dialog.message()).toBe('Discard your unsaved changes?');
      return dialog.dismiss();
    });
    await tests.testButton(cia2.code).click();
    await cancelled;
    await expect(tests.code).toHaveValue(cia1.code);
    await expect(tests.testMax('Theory')).toHaveValue('60');

    const accepted = onceConfirm(tests.page, (dialog) => dialog.accept());
    await tests.testButton(cia2.code).click();
    await accepted;
    await expect(tests.code).toHaveValue(cia2.code);
    await tests.select(cia1.code);
    await tests.expectForm(cia1);
  });

  test('a test can be added, edited and deleted, leaving the list as it was', async ({ sharedPage }) => {
    const tests = new InternalTestSettingsPage(sharedPage);
    try {
      await tests.removeIfPresent(temporary.code);
      await tests.startNew();
      await tests.fillForm(temporary);
      await tests.save();
      await tests.open();
      await tests.expectListRow(temporary);
      await tests.select(temporary.code);
      await tests.expectForm(temporary);

      // Edit: TQA and attendance switched on, with their marks, closure date and hours.
      await tests.fillForm(edited);
      await tests.save();
      await tests.open();
      await tests.expectListRow(edited);
      await tests.select(edited.code);
      await tests.expectForm(edited);

      // Delete: saying no keeps it, saying yes removes it.
      const cancelled = onceConfirm(tests.page, (dialog) => {
        expect(dialog.message()).toBe(`Delete "${edited.name}"? This cannot be undone.`);
        return dialog.dismiss();
      });
      await tests.deleteButton.click();
      await cancelled;
      await expect(tests.row(edited.code)).toHaveCount(1);
      await tests.deleteSelected();
      await expect(tests.row(edited.code)).toHaveCount(0);
      await tests.open();
      await expect(tests.row(edited.code)).toHaveCount(0);
      for (const t of INTERNAL_TESTS) await tests.expectListRow(t);
    } finally {
      await tests.removeIfPresent(temporary.code);
    }
  });
});
