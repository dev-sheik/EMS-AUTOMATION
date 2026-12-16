import path from 'path';
import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { BOARDS, DEPARTMENTS, IMPORTED_STAFF, STAFF, StaffData, TEMPORARY_STAFF as temporary, staffByCode } from '../../test-data';
import { ensureSubjects } from '../../utils/ensure/ensureSubjects';
import { readAllCellText, writeStaffImport } from '../../utils/excel';

const [first] = STAFF as readonly [StaffData, ...StaffData[]];
const internal = STAFF.filter((s) => s.category === 'Internal');
const external = STAFF.filter((s) => s.category === 'External');

test.describe(`Staff (SU-07), batch ${BATCH_YEAR}`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    // Staff are given subjects to handle, so the batch-2022 subjects (and their branches) must exist first.
    await ensureSubjects(sharedPage);
  });

  for (const s of STAFF) {
    test(`${s.code} ${s.name} (${s.category}) has the right details (added, or verified when already there)`, async ({ staffPage: staff }, testInfo) => {
      const result = await staff.ensureStaff(s);
      testInfo.annotations.push({ type: 'ensure', description: `${s.code} ${s.name}: ${result}` });
      await staff.expectForm(s);
    });
  }

  test('the lookup lists hold the departments and the board', async ({ staffPage: staff }) => {
    await staff.open();
    await staff.select(first.name);
    for (const department of DEPARTMENTS) await expect(staff.field('department').locator('option', { hasText: department })).toHaveCount(1);
    for (const board of BOARDS) await expect(staff.field('board').locator('option', { hasText: board })).toHaveCount(1);
  });

  test('the list shows every staff member with department or board, and can be filtered', async ({ staffPage: staff }) => {
    await staff.open();
    for (const s of STAFF) {
      await expect(staff.row(s.name)).toContainText(s.department ?? s.board ?? '');
      await expect(staff.row(s.name)).toContainText(s.institution);
    }
    await expect(staff.row(staffByCode('STF005').name)).toContainText('(retired)');

    await staff.categoryFilter.selectOption({ label: 'External' });
    for (const s of external) await expect(staff.row(s.name)).toBeVisible();
    for (const s of internal) await expect(staff.row(s.name)).toHaveCount(0);

    await staff.categoryFilter.selectOption({ label: 'Internal' });
    await staff.departmentFilter.selectOption({ label: DEPARTMENTS[1] });
    for (const s of internal.filter((x) => x.department === DEPARTMENTS[1])) await expect(staff.row(s.name)).toBeVisible();
    for (const s of internal.filter((x) => x.department === DEPARTMENTS[0])) await expect(staff.row(s.name)).toHaveCount(0);
  });

  test('search finds staff by name or by code', async ({ staffPage: staff }) => {
    await staff.open();
    await staff.find('murugesan');
    await expect(staff.row(staffByCode('STF003').name)).toBeVisible();
    await expect(staff.row(first.name)).toHaveCount(0);
    await staff.find('EXT001');
    await expect(staff.row(staffByCode('EXT001').name)).toBeVisible();
    await staff.find('nobody-by-this-name');
    await expect(staff.page.getByText('Nobody matches these filters.')).toBeVisible();
  });

  test('the subjects a member handles are listed with their section and survive a reload', async ({ staffPage: staff }) => {
    await staff.openMember(first);
    await expect(staff.handlingRow('CS7001')).toContainText('Cloud Computing');
    await expect(staff.handlingRow('CS7002').getByLabel('Section for CS7002')).toHaveValue('A');
    await expect(staff.page.getByText('2 assigned')).toBeVisible();
  });

  test('a subject that is already assigned cannot be ticked again', async ({ staffPage: staff }) => {
    await staff.openMember(first);
    await staff.page.getByLabel('Year', { exact: true }).selectOption(String(2022));
    await staff.page.getByLabel('Course', { exact: true }).selectOption({ label: (await staff.page.getByLabel('Course', { exact: true }).locator('option').allInnerTexts()).find((o) => o.startsWith(DEPARTMENTS[0]))! });
    await expect(staff.handlingPicker.getByRole('checkbox', { name: /CS7001/ })).toBeDisabled();
    await expect(staff.handlingPicker.getByRole('checkbox', { name: /CS7003/ })).toBeEnabled();
  });

  test('removing a handled subject can be undone with Cancel', async ({ staffPage: staff }) => {
    await staff.openMember(first);
    await staff.page.getByRole('button', { name: 'Remove CS7002' }).click();
    await expect(staff.handlingRow('CS7002')).toHaveCount(0);
    await expect(staff.status).toHaveText('EDITING');
    await staff.cancelButton.click();
    await staff.expectHandling(first.handling);
  });

  test('Save and Cancel stay disabled until something changes, and Cancel puts the values back', async ({ staffPage: staff }) => {
    await staff.openMember(first);
    await expect(staff.saveButton).toBeDisabled();
    await expect(staff.cancelButton).toBeDisabled();
    await staff.field('designation').fill('Something else');
    await expect(staff.status).toHaveText('EDITING');
    await expect(staff.saveButton).toBeEnabled();
    await staff.cancelButton.click();
    await expect(staff.field('designation')).toHaveValue(first.designation);
    await expect(staff.saveButton).toBeDisabled();
  });

  test('a member without a name is refused', async ({ staffPage: staff }) => {
    await staff.open();
    await staff.startNew();
    await staff.field('code').fill('NONAME1');
    await staff.saveButton.click();
    await expect(staff.alert).toContainText('That could not be done.');
    await expect(staff.alert).toContainText('Enter the staff name');
  });

  test('a bad email, an unreasonable experience and a retirement before birth are refused', async ({ staffPage: staff }) => {
    await staff.open();
    await staff.startNew();
    await staff.field('name').fill('Invalid Entry');
    await staff.field('collegeEmail').fill('not-an-email');
    await staff.saveButton.click();
    await expect(staff.alert).toContainText('Enter a valid email address');

    await staff.field('collegeEmail').fill('');
    await staff.field('yearsOfExperience').fill('85');
    await staff.saveButton.click();
    await expect(staff.alert).toContainText('Experience cannot be more than 80 years');

    await staff.field('yearsOfExperience').fill('5');
    await staff.field('dateOfBirth').fill('1990-01-01');
    await staff.field('dateOfRetirement').fill('1980-01-01');
    await staff.saveButton.click();
    await expect(staff.alert).toContainText('The retirement date cannot be before the date of birth');

    await staff.open();
    await staff.find('Invalid Entry');
    await expect(staff.row('Invalid Entry')).toHaveCount(0);
  });

  test('a login ID already used by another member is refused', async ({ staffPage: staff }) => {
    await staff.open();
    await staff.startNew();
    await staff.field('name').fill('Duplicate Login');
    await staff.field('loginId').fill(first.loginId);
    await staff.saveButton.click();
    await expect(staff.alert).toContainText('That login ID is already used by another staff member.');
    await staff.open();
    await staff.find('Duplicate Login');
    await expect(staff.row('Duplicate Login')).toHaveCount(0);
  });

  test('a department or board added with + needs a name', async ({ staffPage: staff }) => {
    await staff.open();
    await staff.startNew();
    await staff.page.getByRole('button', { name: 'Add a new department' }).click();
    await staff.page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(staff.alert.filter({ hasText: 'Enter a name' })).toBeVisible();
    await staff.page.getByLabel('New department name').press('Escape');
    await expect(staff.page.getByLabel('New department name')).toHaveCount(0);
  });

  test('choosing another member with unsaved edits asks first: Cancel stays, OK moves on', async ({ staffPage: staff }) => {
    const second = staffByCode('STF002');
    await staff.openMember(first);
    await staff.field('designation').fill('Unsaved text');
    await staff.find('');

    staff.page.once('dialog', (dialog) => {
      expect(dialog.message()).toBe('Discard your unsaved changes?');
      void dialog.dismiss();
    });
    await staff.staffButton(second.name).click();
    await expect(staff.field('name')).toHaveValue(first.name);
    await expect(staff.field('designation')).toHaveValue('Unsaved text');

    staff.page.once('dialog', (dialog) => void dialog.accept());
    await staff.staffButton(second.name).click();
    await expect(staff.field('name')).toHaveValue(second.name);
    await staff.select(first.name);
    await expect(staff.field('designation')).toHaveValue(first.designation);
  });

  test('a member who handles subjects cannot be deleted', async ({ staffPage: staff }) => {
    await staff.openMember(first);
    await staff.deleteSelected();
    await expect(staff.alert).toContainText('cannot be deleted');
    await expect(staff.alert).toContainText('Relieved or Retired');
    await staff.open();
    await staff.find(first.code);
    await expect(staff.row(first.name)).toBeVisible();
  });

  test('a member can be added, edited and deleted, leaving the list as it was', async ({ staffPage: staff }) => {
    try {
      await staff.removeIfPresent(temporary);
      await staff.open();
      await staff.startNew();
      await staff.fillForm(temporary);
      await staff.save();
      expect(await staff.openMember(temporary)).toBe(true);
      await staff.expectForm(temporary);

      // Edit: a new designation, and the member is relieved.
      await staff.field('designation').fill('Visiting Faculty');
      await staff.choose('Status', 'Relieved');
      await staff.save();
      await staff.openMember(temporary);
      await expect(staff.field('designation')).toHaveValue('Visiting Faculty');
      await expect(staff.row(temporary.name)).toContainText('(relieved)');

      // Delete: saying no keeps the member, saying yes removes them.
      staff.page.once('dialog', (dialog) => {
        expect(dialog.message()).toContain(temporary.name);
        void dialog.dismiss();
      });
      await staff.deleteButton.click();
      await expect(staff.row(temporary.name)).toHaveCount(1);
      await staff.deleteSelected();
      await expect(staff.row(temporary.name)).toHaveCount(0);
      await staff.open();
      await staff.find(temporary.code);
      await expect(staff.row(temporary.name)).toHaveCount(0);
    } finally {
      await staff.removeIfPresent(temporary);
    }
  });

  test('a staff workbook can be imported, and a code that is already saved is refused', async ({ staffPage: staff }) => {
    try {
      for (const s of IMPORTED_STAFF) await staff.removeIfPresent(s);

      // A row whose code is already saved is refused and nothing is imported.
      const clash = await writeStaffImport('staff-clash.xlsx', [{ ...IMPORTED_STAFF[0]!, code: first.code, loginId: 'clashlogin' }]);
      await staff.open();
      await staff.openImportDialog();
      await staff.chooseImportFile(clash);
      await expect(staff.dialog).toContainText('This staff code is already used by a saved staff member.');
      await expect(staff.dialog.getByRole('button', { name: /^Import \d+ staff/ })).toHaveCount(0);
      await staff.closeDialog();

      // A correct workbook is checked, then imported.
      const file = await writeStaffImport('staff-import.xlsx', IMPORTED_STAFF);
      await staff.openImportDialog();
      await staff.chooseImportFile(file);
      await expect(staff.importSummary).toContainText('All 2 rows are correct and ready to import.');
      await staff.dialog.getByRole('button', { name: 'Import 2 staff' }).click();
      await expect(staff.importSummary).toContainText('Imported 2 staff.');
      await staff.closeDialog();

      for (const s of IMPORTED_STAFF) {
        expect(await staff.openMember(s), s.name).toBe(true);
        await expect(staff.field('code')).toHaveValue(s.code);
        await expect(staff.field('loginId')).toHaveValue(s.loginId);
        expect(await staff.selectedText('department')).toBe(s.department);
      }
    } finally {
      for (const s of IMPORTED_STAFF) await staff.removeIfPresent(s);
    }
  });

  test('exporting gives a workbook holding the staff', async ({ staffPage: staff }) => {
    await staff.open();
    const download = await staff.exportStaff();
    const file = path.join(test.info().outputDir, 'staff.xlsx');
    await (await download).saveAs(file);
    const cells = await readAllCellText(file);
    for (const s of STAFF) {
      expect(cells, s.name).toContain(s.name);
      expect(cells, s.code).toContain(s.code);
    }
  });
});
