import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { NON_LETTER_GRADES, TEMPORARY_NON_LETTER_GRADE as temporary } from '../../test-data';
import { onceConfirm } from '../../utils/confirm';

const [distinction] = NON_LETTER_GRADES;

test.describe(`Non-Letter Grade Classes (SU-04), batch ${BATCH_YEAR}`, () => {
  test.describe.configure({ mode: 'serial' });

  for (const c of NON_LETTER_GRADES) {
    test(`class ${c.code} "${c.description}" is ${c.result} (added, or verified when already there)`, async ({ nonLetterGradesPage: grades }, testInfo) => {
      const result = await grades.ensureClass(c);
      testInfo.annotations.push({ type: 'ensure', description: `${c.code} ${c.description}: ${result}` });
      await grades.expectRow(c);
    });
  }

  test('the list shows every class with its result, in code order', async ({ nonLetterGradesPage: grades }) => {
    await grades.open();
    for (const c of NON_LETTER_GRADES) await grades.expectRow(c);
    const ours = new Set(NON_LETTER_GRADES.map((c) => c.code));
    const shown = (await grades.codesInList()).filter((code) => ours.has(code));
    expect(shown).toEqual(NON_LETTER_GRADES.map((c) => c.code));
  });

  test('PASS and RE-APPEAR cannot both be chosen', async ({ nonLetterGradesPage: grades }) => {
    await grades.open();
    await grades.startNew();
    await grades.pass.check();
    await grades.reappear.check();
    await expect(grades.reappear).toBeChecked();
    await expect(grades.pass).not.toBeChecked();
    await grades.pass.check();
    await expect(grades.pass).toBeChecked();
    await expect(grades.reappear).not.toBeChecked();
    await grades.cancelButton.click();
    await expect(grades.pass).not.toBeChecked();
  });

  test('a class is a pass, a re-appear or neither: a new one starts as Neither, and each choice replaces the one before', async ({ nonLetterGradesPage: grades }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'SU-04-R2' });
    await grades.open();
    await grades.startNew();
    // eslint-disable-next-line playwright/no-skipped-test -- depends on the app version, not a disabled test
    test.skip(!(await grades.hasNeither()), 'this version of the app has no "Neither" choice yet (added by the devs on 2026-12-28)');

    const choices = [grades.pass, grades.reappear, grades.neither];
    const expectOnly = async (chosen: (typeof choices)[number]): Promise<void> => {
      for (const choice of choices) await expect(choice).toBeChecked({ checked: choice === chosen });
    };
    await expectOnly(grades.neither);
    for (const choice of [grades.pass, grades.neither, grades.reappear, grades.neither]) {
      await choice.check();
      await expectOnly(choice);
    }
    await grades.pass.check();
    await grades.cancelButton.click();
    await expectOnly(grades.neither);
  });

  test('a pass changed to Neither is saved as a FAIL, and can be made a pass again', async ({ nonLetterGradesPage: grades }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'SU-04-R2' });
    try {
      await grades.removeIfPresent(temporary.code);
      await grades.open();
      await grades.startNew();
      await grades.fillForm(temporary);
      await grades.save();
      for (const result of ['FAIL', 'PASS'] as const) {
        await grades.setResult(result);
        await grades.save();
        await grades.open();
        await grades.expectRow({ ...temporary, result });
        await grades.select(temporary.code);
        await grades.expectForm({ ...temporary, result });
      }
    } finally {
      await grades.removeIfPresent(temporary.code);
    }
  });

  test('a class without a code, or without a description, is refused', async ({ nonLetterGradesPage: grades }) => {
    await grades.open();
    await grades.startNew();
    await grades.description.fill('NO CODE');
    await grades.saveButton.click();
    await grades.expectRefusal('Enter a code');

    await grades.description.fill('');
    await grades.code.fill('NODESC');
    await grades.saveButton.click();
    await grades.expectRefusal('Enter a description');
    await grades.open();
    await expect(grades.row('NODESC')).toHaveCount(0);
  });

  test('a code that is already used is refused', async ({ nonLetterGradesPage: grades }) => {
    await grades.open();
    await grades.startNew();
    await grades.fillForm({ ...temporary, code: distinction!.code });
    await grades.saveButton.click();
    await grades.expectRefusal('That code is already used.');
    await grades.open();
    await expect(grades.row(distinction!.code)).toHaveCount(1);
    await grades.expectRow(distinction!);
  });

  test('the code takes 10 characters and the description 60', async ({ nonLetterGradesPage: grades }) => {
    await grades.open();
    await grades.startNew();
    await grades.code.fill('ABCDEFGHIJKLMN');
    await grades.description.fill('D'.repeat(80));
    await expect(grades.code).toHaveValue('ABCDEFGHIJ');
    await expect(grades.description).toHaveValue('D'.repeat(60));
    await grades.cancelButton.click();
  });

  test('Save and Cancel stay disabled until something changes, and Cancel puts the values back', async ({ nonLetterGradesPage: grades }) => {
    await grades.open();
    await grades.select(distinction!.code);
    await expect(grades.saveButton).toBeDisabled();
    await expect(grades.cancelButton).toBeDisabled();

    await grades.description.fill('SOMETHING ELSE');
    await expect(grades.status).toHaveText('EDITING');
    await expect(grades.saveButton).toBeEnabled();
    await grades.cancelButton.click();
    await grades.expectForm(distinction!);
    await expect(grades.saveButton).toBeDisabled();
  });

  test('choosing another class with unsaved edits asks first: Cancel stays, OK moves on', async ({ nonLetterGradesPage: grades }) => {
    const [, second] = NON_LETTER_GRADES;
    await grades.open();
    await grades.select(distinction!.code);
    await grades.description.fill('UNSAVED TEXT');

    const cancelled = onceConfirm(grades.page, (dialog) => {
      expect(dialog.message()).toBe('Discard your unsaved changes?');
      return dialog.dismiss();
    });
    await grades.row(second!.code).getByRole('button', { name: second!.code, exact: true }).click();
    await cancelled;
    await expect(grades.code).toHaveValue(distinction!.code);
    await expect(grades.description).toHaveValue('UNSAVED TEXT');

    const accepted = onceConfirm(grades.page, (dialog) => dialog.accept());
    await grades.row(second!.code).getByRole('button', { name: second!.code, exact: true }).click();
    await accepted;
    await grades.expectForm(second!);
    await grades.select(distinction!.code);
    await grades.expectForm(distinction!);
  });

  test('a class can be added, edited and deleted, leaving the list as it was', async ({ nonLetterGradesPage: grades }) => {
    try {
      await grades.removeIfPresent(temporary.code);
      await grades.open();
      await grades.startNew();
      await grades.fillForm(temporary);
      await grades.save();
      await grades.open();
      await grades.expectRow(temporary);

      // Edit: change the description and make it a re-appear.
      await grades.select(temporary.code);
      const edited = { ...temporary, description: 'TEMPORARY EDITED', result: 'RE-APPEAR' as const };
      await grades.description.fill(edited.description);
      await grades.setResult(edited.result);
      await grades.save();
      await grades.open();
      await grades.expectRow(edited);

      // Delete: saying no keeps it, saying yes removes it.
      await grades.select(temporary.code);
      const cancelled = onceConfirm(grades.page, (dialog) => {
        expect(dialog.message()).toContain('TEMPORARY EDITED');
        return dialog.dismiss();
      });
      await grades.deleteButton.click();
      await cancelled;
      await expect(grades.row(temporary.code)).toHaveCount(1);
      await grades.deleteSelected();
      await expect(grades.row(temporary.code)).toHaveCount(0);
      await grades.open();
      await expect(grades.row(temporary.code)).toHaveCount(0);
    } finally {
      await grades.removeIfPresent(temporary.code);
    }
  });
});
