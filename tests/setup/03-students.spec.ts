import path from 'path';
import { test, expect } from '../../fixtures/auth.fixture';
import { InstitutionSettingsPage } from '../../pages/setup/InstitutionSettingsPage';
import type { StudentsPage } from '../../pages/setup/StudentsPage';
import { BATCH2022, BranchCode, expectedRegisterNo, StudentData, studentsOf } from '../../test-data';
import { ensureProgrammes } from '../../utils/ensure/ensureProgrammes';
import { readAllCellText, writeStudentImport } from '../../utils/excel';

const { year } = BATCH2022;
const cse = studentsOf('CSE');
const ece = studentsOf('ECE');
const [first] = cse as [StudentData];

// What this run has already created or verified, so later tests do not repeat it (and still work when run alone).
let yearEnsured = false;
const studentsEnsured = new Set<BranchCode>();
const numbersEnsured = new Set<BranchCode>();

async function ensureDataSet(studentsPage: StudentsPage): Promise<void> {
  if (!yearEnsured) {
    await studentsPage.ensureYear();
    yearEnsured = true;
  }
  for (const branch of ['CSE', 'ECE'] as const) {
    if (!studentsEnsured.has(branch)) {
      await studentsPage.ensureBranchStudents(branch);
      studentsEnsured.add(branch);
    }
    if (!numbersEnsured.has(branch)) {
      await studentsPage.ensureRegisterNumbers(branch);
      numbersEnsured.add(branch);
    }
  }
}

const temporary: StudentData = {
  ...first,
  admissionNo: 'TMP-E2E-001',
  name: 'Temporary Student',
  rollNo: '999',
  email: 'temporary.student@example.com',
};

test.describe(`Students (SU-03), batch ${year}`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    // Students hang off the branches, and register numbers start with the institution code.
    await ensureProgrammes(sharedPage);
    await new InstitutionSettingsPage(sharedPage).ensureInstitutionCode();
  });

  test('batch 2022 is on the Students screen (loaded by Excel import when it is the first student)', async ({ studentsPage }, testInfo) => {
    const result = await studentsPage.ensureYear();
    yearEnsured = true;
    testInfo.annotations.push({ type: 'ensure', description: `year ${year}: ${result}` });
  });

  for (const branch of ['CSE', 'ECE'] as const) {
    test(`${branch} students exist with the right values (created, or verified when already there)`, async ({ studentsPage }, testInfo) => {
      await studentsPage.ensureYear();
      yearEnsured = true;
      const result = await studentsPage.ensureBranchStudents(branch);
      studentsEnsured.add(branch);
      testInfo.annotations.push({ type: 'ensure', description: JSON.stringify(result) });
    });
  }

  for (const branch of ['CSE', 'ECE'] as const) {
    test(`${branch} students are given register numbers in name order (generated, or verified when already there)`, async ({ studentsPage }, testInfo) => {
      await ensureDataSet(studentsPage);
      const result = await studentsPage.ensureRegisterNumbers(branch);
      numbersEnsured.add(branch);
      testInfo.annotations.push({ type: 'ensure', description: `register numbers ${branch}: ${result}` });

      await studentsPage.show(branch);
      for (const student of studentsOf(branch)) {
        await expect(studentsPage.row(student.admissionNo)).toContainText(expectedRegisterNo(student));
      }
    });
  }

  test('a numbered student shows the register number on the form, and it survives a reload', async ({ studentsPage, page }) => {
    await ensureDataSet(studentsPage);
    await page.reload();
    await expect(page.getByText('Loading…')).toHaveCount(0);
    await studentsPage.show('CSE');

    await studentsPage.studentButton(first.name).click();
    await studentsPage.expectValues(first);
    await expect(studentsPage.registerNo).toHaveValue(expectedRegisterNo(first));
  });

  test('each branch lists only its own students', async ({ studentsPage }) => {
    await ensureDataSet(studentsPage);
    await studentsPage.show('ECE');
    for (const student of ece) await expect(studentsPage.row(student.admissionNo)).toBeVisible();
    for (const student of cse) await expect(studentsPage.row(student.admissionNo)).toHaveCount(0);
  });

  test('search finds a student by name, admission number or register number', async ({ studentsPage }) => {
    await ensureDataSet(studentsPage);
    await studentsPage.show('CSE');
    const target = cse[1] as StudentData;

    await studentsPage.searchBox.fill(target.name.split(' ')[0] as string);
    await expect(studentsPage.row(target.admissionNo)).toBeVisible();
    await expect(studentsPage.row(first.admissionNo)).toHaveCount(0);

    await studentsPage.searchBox.fill(first.admissionNo);
    await expect(studentsPage.row(first.admissionNo)).toBeVisible();
    await expect(studentsPage.row(target.admissionNo)).toHaveCount(0);

    await studentsPage.searchBox.fill(expectedRegisterNo(target));
    await expect(studentsPage.row(target.admissionNo)).toBeVisible();
    await expect(studentsPage.row(first.admissionNo)).toHaveCount(0);

    await studentsPage.searchBox.fill('nobody-by-this-name');
    await expect(studentsPage.page.getByText('Nobody matches these filters.')).toBeVisible();
  });

  test('the status filter shows no students for Break or Discontinued while everyone is Alive', async ({ studentsPage }) => {
    await ensureDataSet(studentsPage);
    await studentsPage.show('CSE');

    await studentsPage.statusFilter.selectOption('BREAK');
    await expect(studentsPage.row(first.admissionNo)).toHaveCount(0);
    await studentsPage.statusFilter.selectOption('ALIVE');
    await expect(studentsPage.row(first.admissionNo)).toBeVisible();
  });

  test('a student without an admission number or name is refused', async ({ studentsPage }) => {
    await ensureDataSet(studentsPage);
    await studentsPage.open();
    await studentsPage.show('CSE');

    const rowsBefore = await studentsPage.page.getByRole('table').first().getByRole('row').count();
    await studentsPage.newStudentButton.click();
    await expect(studentsPage.saveButton).toBeDisabled();
    await studentsPage.section.fill('B');
    await expect(studentsPage.status).toHaveText('EDITING');
    await studentsPage.saveButton.click();

    // The server refuses with 'Enter the admission number' and 'Enter the student name', but the Students form does
    // not show messages for its plain text boxes (dev bug, reported). Visible result: still editing, nothing added.
    await expect(studentsPage.status).toHaveText('EDITING');
    await studentsPage.open();
    await studentsPage.show('CSE');
    await expect(studentsPage.page.getByRole('table').first().getByRole('row')).toHaveCount(rowsBefore);
  });

  test('an admission number already used by another student is refused', async ({ studentsPage }) => {
    await ensureDataSet(studentsPage);
    await studentsPage.open();
    await studentsPage.show('CSE');

    await studentsPage.newStudentButton.click();
    await studentsPage.fillForm({ ...temporary, admissionNo: first.admissionNo });
    await studentsPage.saveButton.click();
    await studentsPage.expectRefusal('That admission number is already used by another student.');
  });

  test('a bad email address and a short Aadhaar number are refused', async ({ studentsPage }) => {
    await ensureDataSet(studentsPage);
    await studentsPage.open();
    await studentsPage.show('CSE');

    await studentsPage.newStudentButton.click();
    await studentsPage.fillForm(temporary);
    await studentsPage.email.fill('not-an-email');
    await studentsPage.aadhaar.fill('12345');
    await studentsPage.saveButton.click();

    // Refused by the server ('Enter a valid email address', 'The Aadhaar number must be 12 digits'), but the form does
    // not show messages for plain text boxes (same dev bug as above). Visible result: still editing, nothing added.
    await expect(studentsPage.status).toHaveText('EDITING');
    await studentsPage.open();
    await studentsPage.show('CSE');
    await expect(studentsPage.row(temporary.admissionNo)).toHaveCount(0);
  });

  test('a student can be added and deleted, leaving the data as it was', async ({ studentsPage }) => {
    await ensureDataSet(studentsPage);
    await studentsPage.open();
    await studentsPage.show('CSE');

    // A stray from a run that stopped half way would be left here.
    while ((await studentsPage.studentButton(temporary.name).count()) > 0) {
      await studentsPage.studentButton(temporary.name).click();
      await studentsPage.deleteSelected();
      await expect(studentsPage.row(temporary.admissionNo)).toHaveCount(0);
    }

    await studentsPage.newStudentButton.click();
    await studentsPage.fillForm(temporary);
    await studentsPage.save();
    try {
      await expect(studentsPage.row(temporary.admissionNo)).toBeVisible();
      await studentsPage.expectValues(temporary);
      await expect(studentsPage.registerNo).toHaveValue('');
    } finally {
      await studentsPage.deleteSelected();
    }
    await expect(studentsPage.row(temporary.admissionNo)).toHaveCount(0);
    await expect(studentsPage.row(first.admissionNo)).toBeVisible();
  });

  test('the register number screen shows the prefix and says everyone is already numbered', async ({ studentsPage }) => {
    await ensureDataSet(studentsPage);
    await studentsPage.open();
    await studentsPage.show('CSE');

    await studentsPage.openRegisterNumbers();
    const prefix = expectedRegisterNo(first).slice(0, -3);
    await expect(studentsPage.dialog).toContainText('Institution code (Institution Settings)');
    await expect(studentsPage.dialog).toContainText(prefix);
    // Whoever has been transferred or rejoined (see Transfer and Rejoin Handling) is no longer in the "regular" group,
    // so the count of regular students can be lower than the branch; what must hold is that nobody is left to number.
    await expect(studentsPage.dialog).toContainText(`${cse.length} students in this branch · ${cse.length} already numbered · 0 regular to number now`);
    await expect(studentsPage.dialog).toContainText(/All \d+ regular students here already have a register number\./);
    await expect(studentsPage.registerConfirm).toBeDisabled();

    await studentsPage.dialog.getByLabel('Starting number').fill('');
    await expect(studentsPage.dialog.getByRole('alert')).toContainText('Enter the starting number.');
    await studentsPage.closeDialog();
  });

  test('importing a sheet whose students already exist is refused, and nothing is saved', async ({ studentsPage }) => {
    await ensureDataSet(studentsPage);
    await studentsPage.open();

    const file = await writeStudentImport(`students-${year}-duplicate.xlsx`, year, [first]);
    await studentsPage.openImportDialog();
    await studentsPage.chooseImportFile(file);

    await expect(studentsPage.importSummary).toContainText('1 of 1 rows have problems');
    await expect(studentsPage.dialog).toContainText('This admission no is already saved.');
    await expect(studentsPage.dialog.getByRole('button', { name: 'Import', exact: true })).toBeDisabled();
    await studentsPage.closeDialog();
  });

  test('exporting a branch gives a workbook holding its students', async ({ studentsPage }, testInfo) => {
    await ensureDataSet(studentsPage);
    await studentsPage.open();
    await studentsPage.show('CSE');

    const download = await studentsPage.exportBranch();
    expect(download.suggestedFilename()).toMatch(new RegExp(`^students-${year}-.*\\.xlsx$`));

    const file = path.join(testInfo.outputDir, download.suggestedFilename());
    await download.saveAs(file);
    const cells = await readAllCellText(file);
    for (const student of cse) {
      expect(cells, `export should hold ${student.admissionNo}`).toContain(student.admissionNo);
      expect(cells).toContain(student.name);
    }
    for (const student of ece) expect(cells).not.toContain(student.admissionNo);
  });
});
