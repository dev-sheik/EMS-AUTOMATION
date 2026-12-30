import path from 'path';
import type { Locator } from '@playwright/test';
import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEARS } from '../../config';
import type { BranchCode } from '../../test-data';
import type { SubjectsPage } from '../../pages/setup/SubjectsPage';
import { BATCH2022, TEMPORARY_OUTCOMES, subjectByCode, subjectsOf } from '../../test-data';
import { onceConfirm } from '../../utils/confirm';
import { readAllCellText, readSheetRows, writeSubjectImport } from '../../utils/excel';
import { ensureProgrammes } from '../../utils/ensure/ensureProgrammes';
import { ensureSubjects } from '../../utils/ensure/ensureSubjects';
import { waitingForBatch } from '../../utils/flow/batchSemester';

const { year } = BATCH2022;
const cse = subjectsOf('CSE');
const ece = subjectsOf('ECE');
/** A semester-7 theory subject, used as the template for the form checks (codes CS7998/CS7999 next to it). */
const cloud = subjectByCode('CS7001');

// What this run has already created or verified, so later tests do not repeat it (and still work when run alone).
const ensured = new Set<BranchCode>();
let yearEnsured = false;

async function ensureDataSet(subjectsPage: SubjectsPage): Promise<void> {
  if (!yearEnsured) {
    await subjectsPage.ensureYear();
    yearEnsured = true;
  }
  for (const branch of ['CSE', 'ECE'] as const) {
    if (ensured.has(branch)) continue;
    await subjectsPage.ensureBranchSubjects(branch);
    ensured.add(branch);
  }
}

test.describe(`Subjects (SU-02), batch ${year}`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    // Subjects hang off the branches, so make sure Programmes & Branches is in place first.
    await ensureProgrammes(sharedPage);
  });

  test('batch 2022 is on the Subjects screen (loaded by Excel import when it is the first subject)', async ({ subjectsPage }, testInfo) => {
    const result = await subjectsPage.ensureYear();
    yearEnsured = true;
    testInfo.annotations.push({ type: 'ensure', description: `year ${year}: ${result}` });
  });

  test('CSE subjects exist with the right values (created, or verified when already there)', async ({ subjectsPage }, testInfo) => {
    await subjectsPage.ensureYear();
    yearEnsured = true;
    const result = await subjectsPage.ensureBranchSubjects('CSE');
    ensured.add('CSE');
    testInfo.annotations.push({ type: 'ensure', description: JSON.stringify(result) });
  });

  test('ECE subjects exist with the right values (created, or verified when already there)', async ({ subjectsPage }, testInfo) => {
    await subjectsPage.ensureYear();
    yearEnsured = true;
    const result = await subjectsPage.ensureBranchSubjects('ECE');
    ensured.add('ECE');
    testInfo.annotations.push({ type: 'ensure', description: JSON.stringify(result) });
  });

  test('the semester filter shows only that semester, and the list survives a reload', async ({ subjectsPage, page }) => {
    await ensureDataSet(subjectsPage);
    await page.reload();
    await expect(page.getByText('Loading…')).toHaveCount(0);
    await subjectsPage.show('CSE');

    for (const subject of cse) await expect(subjectsPage.subjectButton(subject.code)).toBeVisible();

    await subjectsPage.semesterFilter.selectOption('8');
    await expect(subjectsPage.subjectButton('CS8001')).toBeVisible();
    await expect(subjectsPage.subjectButton('CS7001')).toHaveCount(0);

    await subjectsPage.semesterFilter.selectOption('7');
    await expect(subjectsPage.subjectButton('CS7001')).toBeVisible();
    await expect(subjectsPage.subjectButton('CS8001')).toHaveCount(0);
  });

  test('each branch lists only its own subjects', async ({ subjectsPage }) => {
    await ensureDataSet(subjectsPage);
    await subjectsPage.show('ECE');
    for (const subject of ece) await expect(subjectsPage.subjectButton(subject.code)).toBeVisible();
    for (const subject of cse) await expect(subjectsPage.subjectButton(subject.code)).toHaveCount(0);
  });

  test('a subject without a code, name or semester is refused', async ({ subjectsPage }) => {
    await ensureDataSet(subjectsPage);
    await subjectsPage.open();
    await subjectsPage.show('CSE');

    await subjectsPage.newSubjectButton.click();
    await expect(subjectsPage.saveButton).toBeDisabled();
    await subjectsPage.serial.fill('9');
    await expect(subjectsPage.status).toHaveText('EDITING');
    await subjectsPage.saveButton.click();

    await subjectsPage.expectRefusal('Enter the semester number');
    await subjectsPage.expectRefusal('Enter the subject code');
    await subjectsPage.expectRefusal('Enter the subject name');
  });

  test('total marks must equal internal plus external', async ({ subjectsPage }) => {
    await ensureDataSet(subjectsPage);
    await subjectsPage.open();
    await subjectsPage.show('CSE');

    await subjectsPage.newSubjectButton.click();
    await subjectsPage.fillForm({ ...cloud, code: 'CS7999', name: 'Mark check subject' });
    await expect(subjectsPage.totalMax).toHaveValue('100');

    await subjectsPage.totalMax.fill('90');
    await subjectsPage.saveButton.click();
    await subjectsPage.expectRefusal('Total maximum must equal the internal maximum plus the external maximum');
    await expect(subjectsPage.status).toHaveText('EDITING');
  });

  test('a minimum above its maximum is refused', async ({ subjectsPage }) => {
    await ensureDataSet(subjectsPage);
    await subjectsPage.open();
    await subjectsPage.show('CSE');

    await subjectsPage.newSubjectButton.click();
    await subjectsPage.fillForm({ ...cloud, code: 'CS7998', name: 'Minimum check subject' });
    await subjectsPage.internalMin.fill('50');
    await subjectsPage.saveButton.click();
    await subjectsPage.expectRefusal('Internal: the minimum cannot be more than the maximum');
  });

  test('a subject code already used for this year and branch is refused', async ({ subjectsPage }) => {
    await ensureDataSet(subjectsPage);
    await subjectsPage.open();
    await subjectsPage.show('CSE');

    await subjectsPage.newSubjectButton.click();
    await subjectsPage.fillForm({ ...cloud, name: 'Duplicate of Cloud Computing' });
    await subjectsPage.saveButton.click();
    await subjectsPage.expectRefusal('That subject code is already used for this academic year and branch.');
  });

  test('the code of a saved subject is locked until Change code is confirmed; Cancel locks it again', async ({ subjectsPage, page }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'SU-02-R8' });
    await ensureDataSet(subjectsPage);
    await subjectsPage.open();
    await subjectsPage.show('CSE');
    await subjectsPage.subjectButton(cloud.code).click();
    await expect(subjectsPage.code).toHaveValue(cloud.code);
    await expect(subjectsPage.code).not.toBeEditable();

    const changeCode = page.getByRole('button', { name: 'Change code', exact: true });
    const kept = onceConfirm(page, (dialog) => {
      expect(dialog.message()).toContain(`Change the subject code "${cloud.code}"?`);
      return dialog.dismiss();
    });
    await changeCode.click();
    await kept;
    await expect(subjectsPage.code).not.toBeEditable();

    const unlocked = onceConfirm(page, (dialog) => dialog.accept());
    await changeCode.click();
    await unlocked;
    await expect(subjectsPage.code).toBeEditable();
    await subjectsPage.code.fill('CS7999');
    await subjectsPage.cancelButton.click();
    await expect(subjectsPage.code).toHaveValue(cloud.code);
    await expect(subjectsPage.code).not.toBeEditable();
    await expect(subjectsPage.subjectButton('CS7999')).toHaveCount(0);
  });

  test('a subject has exactly one type and one category: choosing another replaces the one before', async ({ subjectsPage }) => {
    await ensureDataSet(subjectsPage);
    await subjectsPage.open();
    await subjectsPage.show('CSE');
    await subjectsPage.newSubjectButton.click();
    for (const [legend, first, second] of [['Subject type', 'Common', 'Optional'], ['Category', 'Theory', 'Practical']] as const) {
      const option = (label: string): Locator => subjectsPage.group(legend).getByLabel(label, { exact: true });
      await expect(option(first), `a new subject starts as ${first}`).toBeChecked();
      await option(second).check();
      await expect(option(first)).not.toBeChecked();
      await option(first).check();
      await expect(option(second)).not.toBeChecked();
    }
  });

  test('a subject can be cloned and the copy deleted, leaving the data as it was', async ({ subjectsPage }) => {
    await ensureDataSet(subjectsPage);
    await subjectsPage.open();
    await subjectsPage.removeCopies('CSE');

    await subjectsPage.subjectButton(cloud.code).click();
    await subjectsPage.cloneButton.click();
    await expect(subjectsPage.code).not.toHaveValue(cloud.code);
    const copyCode = await subjectsPage.code.inputValue();
    try {
      await expect(subjectsPage.name).toHaveValue(`${cloud.name} (copy)`);
      await expect(subjectsPage.subjectButton(copyCode)).toBeVisible();
    } finally {
      await subjectsPage.deleteSelected();
    }
    await expect(subjectsPage.subjectButton(copyCode)).toHaveCount(0);
    await expect(subjectsPage.subjectButton(cloud.code)).toBeVisible();
  });

  test('course outcomes with their programme outcomes and Bloom level are saved with a subject, and the ones after a removed outcome move up', async ({ subjectsPage }) => {
    await ensureDataSet(subjectsPage);
    await subjectsPage.open();
    await subjectsPage.removeCopies('CSE');
    const copy = `${cloud.code}-COPY`;
    const [co1, co2, co3] = TEMPORARY_OUTCOMES;
    const reopen = async () => {
      await subjectsPage.open();
      await subjectsPage.show('CSE');
      await subjectsPage.subjectButton(copy).click();
      await expect(subjectsPage.code).toHaveValue(copy);
    };
    try {
      // On a copy, so the curriculum itself stays as it is.
      await subjectsPage.subjectButton(cloud.code).click();
      await subjectsPage.cloneButton.click();
      await expect(subjectsPage.code).toHaveValue(copy);
      await expect(subjectsPage.removeOutcomeButton).toBeDisabled();
      for (const outcome of TEMPORARY_OUTCOMES) await subjectsPage.addOutcome(outcome);
      await subjectsPage.save();
      await reopen();
      expect(await subjectsPage.shownOutcomes()).toEqual([co1, co2, co3]);

      await subjectsPage.outcomePick(2).check();
      await subjectsPage.removeOutcomeButton.click();
      expect(await subjectsPage.shownOutcomes()).toEqual([co1, co3]);
      await subjectsPage.save();
      await reopen();
      expect(await subjectsPage.shownOutcomes()).toEqual([co1, co3]);
    } finally {
      await subjectsPage.open();
      await subjectsPage.removeCopies('CSE');
    }
  });

  test('migrating a subject to another course copies it with its outcomes under the new code; a code already used there is refused', async ({ subjectsPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'SU-02-R9 (DRAFT)' }, { type: 'rule', description: 'SU-02-R1 (DRAFT)' });
    await ensureDataSet(subjectsPage);
    const copy = `${cloud.code}-COPY`;
    const [outcome] = TEMPORARY_OUTCOMES;
    await subjectsPage.open();
    await subjectsPage.removeCopies('ECE');
    await subjectsPage.removeCopies('CSE');
    try {
      await subjectsPage.subjectButton(cloud.code).click();
      await subjectsPage.cloneButton.click();
      await expect(subjectsPage.code).toHaveValue(copy);
      await subjectsPage.addOutcome(outcome);
      await subjectsPage.save();

      await subjectsPage.openMigration();
      await subjectsPage.importDialog.getByRole('button', { name: 'All No', exact: true }).click();
      await expect(subjectsPage.migrateButton).toHaveText('Migrate 0 subjects');
      await expect(subjectsPage.migrateButton).toBeDisabled();
      await subjectsPage.migrateSwitch(copy).click();

      // To its own course, and to the other one under a code used there: refused beside the code. So is no code at all.
      await subjectsPage.migrateTo('CSE', year);
      await expect(subjectsPage.migrationRow(copy)).toContainText('This code already exists there.');
      await expect(subjectsPage.migrateButton).toBeDisabled();
      await subjectsPage.migrateTo('ECE', year);
      await subjectsPage.newCodeBox(copy).fill('EC1001');
      await expect(subjectsPage.migrationRow(copy)).toContainText('This code already exists there.');
      await subjectsPage.newCodeBox(copy).fill('');
      await expect(subjectsPage.migrationRow(copy)).toContainText('Enter the new code.');
      await expect(subjectsPage.migrateButton).toBeDisabled();

      await subjectsPage.newCodeBox(copy).fill(copy);
      await expect(subjectsPage.migrateButton).toHaveText('Migrate 1 subject');
      await subjectsPage.migrateButton.click();
      await expect(subjectsPage.importSummary).toContainText(`Migrated 1 subjects to ${year} · ${BATCH2022.branches[1].name}.`);
      await subjectsPage.closeImportDialog();

      // There with the same values and outcomes, and still where it came from.
      await subjectsPage.open();
      await subjectsPage.show('ECE');
      await subjectsPage.subjectButton(copy).click();
      await subjectsPage.expectValues({ ...cloud, code: copy, name: `${cloud.name} (copy)` });
      expect(await subjectsPage.shownOutcomes()).toEqual([outcome]);
      await subjectsPage.show('CSE');
      await expect(subjectsPage.subjectButton(copy)).toBeVisible();
    } finally {
      await subjectsPage.open();
      await subjectsPage.removeCopies('ECE');
      await subjectsPage.removeCopies('CSE');
    }
  });

  test('exporting all branches gives one workbook with the curriculum of both departments', async ({ subjectsPage }) => {
    await ensureDataSet(subjectsPage);
    await subjectsPage.open();
    await subjectsPage.show('CSE');
    const download = await subjectsPage.exportAllBranches();
    expect(download.suggestedFilename()).toBe(`subjects-${year}-all-branches.xlsx`);
    const [, ...rows] = await readSheetRows(download, 'Subjects');
    expect(rows).toHaveLength(cse.length + ece.length);
    for (const subject of [...cse, ...ece]) expect(rows.filter((r) => r.includes(subject.code) && r.includes(subject.name)), subject.code).toHaveLength(1);
  });

  test('importing a sheet whose subjects already exist is refused, and nothing is saved', async ({ subjectsPage }) => {
    await ensureDataSet(subjectsPage);
    await subjectsPage.open();

    const file = await writeSubjectImport(`subjects-${year}-duplicate.xlsx`, year, [cloud]);
    await subjectsPage.openImportDialog();
    await subjectsPage.chooseImportFile(file);

    await expect(subjectsPage.importSummary).toContainText('1 of 1 rows have problems');
    await expect(subjectsPage.importDialog).toContainText('This code is already saved for this year and branch.');
    await expect(subjectsPage.importDialog.getByRole('button', { name: 'Import', exact: true })).toBeDisabled();
    await subjectsPage.closeImportDialog();
  });

  test('exporting a branch gives a workbook holding its subjects', async ({ subjectsPage }, testInfo) => {
    await ensureDataSet(subjectsPage);
    await subjectsPage.open();
    await subjectsPage.show('CSE');

    const download = await subjectsPage.exportBranch();
    expect(download.suggestedFilename()).toMatch(new RegExp(`^subjects-${year}-.*\\.xlsx$`));

    const file = path.join(testInfo.outputDir, download.suggestedFilename());
    await download.saveAs(file);
    const cells = await readAllCellText(file);
    for (const subject of cse) {
      expect(cells, `export should hold ${subject.code}`).toContain(subject.code);
      expect(cells).toContain(subject.name);
    }
    for (const subject of ece) expect(cells).not.toContain(subject.code);
  });
});

/** Every batch has its own copy of the 8-semester curriculum, loaded when the batch is admitted. */
test.describe('Subjects (SU-02), the batches after 2022', () => {
  for (const batch of BATCH_YEARS.slice(1)) {
    test(`batch ${batch} has the whole curriculum of both branches (created, or verified when already there)`, async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'SH-CAL-R10' });
      const waiting = await waitingForBatch(sharedPage, batch);
      // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
      test.skip(waiting !== null, waiting ?? '');
      test.slow(); // about 100 subjects are opened and checked
      testInfo.annotations.push({ type: 'ensure', description: JSON.stringify(await ensureSubjects(sharedPage, batch)) });
    });
  }
});
