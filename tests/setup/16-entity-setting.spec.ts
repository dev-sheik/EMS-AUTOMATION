import type { Page } from '@playwright/test';
import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR, BATCH_YEARS } from '../../config';
import {
  BATCH2022, DEPARTMENT_ADDED_ON_STAFF, ENTITY_LISTS, ENTITY_REFUSALS, ENTRIES_IN_USE, LATER_REGULATION, LONGEST_NAME, TEMPORARY_BATCH, TEMPORARY_NAMES,
  TEMPORARY_REGULATION, entityList,
} from '../../test-data';
import { EntitySettingPage } from '../../pages/setup/EntitySettingPage';
import { ProgrammesBranchesPage } from '../../pages/setup/ProgrammesBranchesPage';
import { StaffPage } from '../../pages/setup/StaffPage';
import { StudentsPage } from '../../pages/setup/StudentsPage';
import { SubjectsPage } from '../../pages/setup/SubjectsPage';
import { ensureStaff } from '../../utils/ensure/ensureStaff';

/** The Batch drop-downs that must offer a listed batch, by screen. */
const batchDropDowns = (page: Page) => [
  { screen: new ProgrammesBranchesPage(page), batches: new ProgrammesBranchesPage(page).batchSelect },
  { screen: new SubjectsPage(page), batches: new SubjectsPage(page).yearSelect },
  { screen: new StudentsPage(page), batches: new StudentsPage(page).yearSelect },
];

/**
 * Checks on each of those screens whether a year is offered. Each opens on the newest batch, and one without branches has no
 * "New subject" button to wait for, so this waits for the drop-down to have the batch that is always there.
 */
async function expectBatchOffered(page: Page, year: number, offered: boolean): Promise<void> {
  for (const { screen, batches } of batchDropDowns(page)) {
    await screen.goto();
    await expect(batches.locator(`option[value="${BATCH_YEAR}"]`), `batch ${BATCH_YEAR} on ${screen.path}`).toHaveCount(1);
    await expect(batches.locator(`option[value="${year}"]`), `batch ${year} on ${screen.path}`).toHaveCount(offered ? 1 : 0);
  }
}

/** Deletes every temporary entry an interrupted run may have left, so that no test starts or ends with one. */
async function removeTemporaryEntries(lists: EntitySettingPage): Promise<void> {
  await lists.removeIfPresent('batches', TEMPORARY_BATCH);
  await lists.removeIfPresent('regulations', TEMPORARY_REGULATION, LATER_REGULATION);
  for (const t of TEMPORARY_NAMES) await lists.removeIfPresent(t.list, t.name, t.renamed);
  await lists.removeIfPresent('departments', DEPARTMENT_ADDED_ON_STAFF);
}

test.describe(`Entity Setting (SU-17), batch ${BATCH_YEAR}`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    // Batch, regulation, departments and board of the data set, each used by programmes, subjects or staff.
    await ensureStaff(sharedPage);
    await removeTemporaryEntries(new EntitySettingPage(sharedPage));
  });

  test.afterAll(async ({ sharedPage }) => {
    await removeTemporaryEntries(new EntitySettingPage(sharedPage));
  });

  test('the four lists are shown with their number of entries, and choosing one shows exactly those entries', async ({ entitySettingPage: lists }) => {
    await lists.open('batches');
    await expect(lists.listsTable.getByRole('button')).toHaveText(ENTITY_LISTS.map((l) => l.title));
    for (const l of ENTITY_LISTS) {
      await lists.choose(l.key);
      const entries = await lists.entryRows.count();
      expect(entries, l.title).toBeGreaterThan(0);
      await expect(lists.listRow(l.key).getByRole('cell').nth(1), l.title).toHaveText(String(entries));
    }
  });

  test('batches and regulations are listed newest first, boards and departments by name', async ({ entitySettingPage: lists }) => {
    await lists.open('batches');
    for (const list of ['batches', 'regulations'] as const) {
      await lists.choose(list);
      const shown = (await lists.shownValues()).map(Number);
      expect(shown, list).toEqual([...shown].sort((a, b) => b - a));
    }
    for (const list of ['boards', 'departments'] as const) {
      await lists.choose(list);
      const shown = await lists.shownValues();
      expect(shown, list).toEqual([...shown].sort((a, b) => a.localeCompare(b)));
    }
  });

  test('every entry in use says what uses it, and cannot be deleted', async ({ entitySettingPage: lists }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'SU-17-R3 (DRAFT)' });
    for (const { list, value, usedBy } of ENTRIES_IN_USE) {
      await lists.open(list);
      await expect(lists.usedBy(value), value).toContainText(usedBy);
      const reason = await lists.usedBy(value).innerText();
      await expect(lists.deleteButton(value), value).toBeDisabled();
      await expect(lists.deleteButton(value), value).toHaveAttribute('title', `In use: ${reason}`);
    }
  });

  test('a year or name that is already in its list is refused, whatever its capitals, and the list stays as it was', async ({ entitySettingPage: lists }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'SU-17-R2 (DRAFT)' });
    for (const { list, value, refusal } of ENTRIES_IN_USE) {
      await lists.open(list);
      const before = await lists.entryRows.count();
      expect(await lists.add(list, value.toUpperCase()), `${value} again`).toBe(false);
      await lists.expectRefusal(refusal);
      await lists.open(list);
      await expect(lists.entryRows).toHaveCount(before);
    }
  });

  test('a year outside 2000 to 2100 is refused, and nothing is saved', async ({ entitySettingPage: lists }) => {
    for (const list of ['batches', 'regulations'] as const) {
      await lists.open(list);
      const before = await lists.entryRows.count();
      for (const year of [1999, 2101]) {
        expect(await lists.add(list, year), `${year} in ${list}`).toBe(false);
        await lists.expectRefusal(ENTITY_REFUSALS.year);
      }
      await lists.open(list);
      await expect(lists.entryRows).toHaveCount(before);
    }
  });

  test('the box for a year takes four digits only, the box for a name 120 characters, and Add waits for something to add', async ({ entitySettingPage: lists }) => {
    await lists.open('batches');
    await expect(lists.addButton).toBeDisabled();
    await lists.newYear.pressSequentially('20a6-2');
    await expect(lists.newYear).toHaveValue(String(TEMPORARY_BATCH));
    await lists.newYear.press('9');
    await expect(lists.newYear, 'a fifth digit is not taken').toHaveValue(String(TEMPORARY_BATCH));
    await expect(lists.addButton).toBeEnabled();

    // Another list starts with an empty box.
    await lists.choose('departments');
    await expect(lists.newYear).toHaveValue('');
    await expect(lists.addButton).toBeDisabled();
    await lists.newYear.pressSequentially('   ');
    await expect(lists.addButton).toBeDisabled();
    await expect(lists.newYear).toHaveAttribute('maxlength', String(LONGEST_NAME));
  });

  test('a new batch is offered by every Batch drop-down, and by none once it is deleted', async ({ sharedPage, entitySettingPage: lists }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'SU-17-R1 (DRAFT)' });
    try {
      await lists.open('batches');
      expect(await lists.add('batches', TEMPORARY_BATCH)).toBe(true);
      await expect(lists.notice).toHaveText(`${TEMPORARY_BATCH} added.`);
      await lists.open('batches');
      await expect(lists.usedBy(TEMPORARY_BATCH)).toHaveText('Not used');
      await expectBatchOffered(sharedPage, TEMPORARY_BATCH, true);

      // Declined, the batch stays; accepted, it goes.
      await lists.open('batches');
      expect(await lists.askDelete(TEMPORARY_BATCH, 'dismiss')).toBe(`Delete batch ${TEMPORARY_BATCH}?`);
      await lists.open('batches');
      await expect(lists.entry(TEMPORARY_BATCH)).toHaveCount(1);
      await lists.deleteEntry('batches', TEMPORARY_BATCH);
      await expect(lists.notice).toHaveText(`${TEMPORARY_BATCH} deleted.`);
      await lists.open('batches');
      await expect(lists.entry(TEMPORARY_BATCH)).toHaveCount(0);
      await expectBatchOffered(sharedPage, TEMPORARY_BATCH, false);
    } finally {
      await lists.removeIfPresent('batches', TEMPORARY_BATCH);
    }
  });

  test('a batch is offered the listed regulations up to its own year, never one that starts later', async ({ entitySettingPage: lists, programmesPage: programmes }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'SU-17-R1 (DRAFT)' }, { type: 'rule', description: 'SU-17-R4 (DRAFT)' });
    const offered = async (): Promise<string[]> => {
      await programmes.open();
      await programmes.selectBatch(BATCH_YEAR);
      await programmes.levelButton(BATCH2022.level.name).click();
      await expect(programmes.batchInput).toHaveValue(String(BATCH_YEAR));
      return (await programmes.regulationYear.locator('option').allInnerTexts()).map((t) => t.trim());
    };
    try {
      await lists.open('regulations');
      for (const year of [TEMPORARY_REGULATION, LATER_REGULATION]) expect(await lists.add('regulations', year)).toBe(true);
      const choices = await offered();
      expect(choices).toContain(String(BATCH_YEAR));
      expect(choices).toContain(String(TEMPORARY_REGULATION));
      expect(choices).not.toContain(String(LATER_REGULATION));

      await lists.open('regulations');
      for (const year of [TEMPORARY_REGULATION, LATER_REGULATION]) {
        await expect(lists.usedBy(year)).toHaveText('Not used');
        expect(await lists.deleteEntry('regulations', year)).toBe(`Delete regulation ${year}?`);
      }
      expect(await offered()).not.toContain(String(TEMPORARY_REGULATION));
    } finally {
      await lists.removeIfPresent('regulations', TEMPORARY_REGULATION, LATER_REGULATION);
    }
  });

  for (const t of TEMPORARY_NAMES) {
    const singular = entityList(t.list).singular;

    test(`a new ${singular} is offered on Staff and Subjects, takes its new name there when renamed, and is deleted again`, async ({ sharedPage, entitySettingPage: lists }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'SU-17-R5 (DRAFT)' });
      const taken = ENTRIES_IN_USE.find((e) => e.list === t.list)!;
      const staff = new StaffPage(sharedPage);
      const subjects = new SubjectsPage(sharedPage);
      /** The names both forms offer; a new record is only started, never saved. */
      const offered = async (): Promise<string[][]> => {
        await staff.open();
        await staff.startNew();
        const onStaff = await staff.field(singular).locator('option').allInnerTexts();
        await subjects.open();
        await subjects.newSubjectButton.click();
        const box = sharedPage.locator(`#s-${singular}`);
        await expect(box).toBeVisible();
        return [onStaff, await box.locator('option').allInnerTexts()];
      };
      try {
        await lists.open(t.list);
        expect(await lists.add(t.list, `  ${t.name}  `)).toBe(true);
        // Spaces around the name are dropped, or this line would not be found.
        await lists.open(t.list);
        await expect(lists.usedBy(t.name)).toHaveText('Not used');
        for (const names of await offered()) expect(names).toContain(t.name);

        // Cancel and the Escape key both leave the name as it was.
        await lists.open(t.list);
        await (await lists.startRename(t.name)).fill(t.renamed);
        await lists.cancelRenameButton.click();
        await expect(lists.entry(t.name)).toHaveCount(1);
        const box = await lists.startRename(t.name);
        await box.fill(t.renamed);
        await box.press('Escape');
        await expect(lists.entry(t.name)).toHaveCount(1);

        // A name that is taken is refused, an empty one cannot be saved.
        const again = await lists.startRename(t.name);
        await again.fill(taken.value.toLowerCase());
        expect(await lists.saveRename(t.list)).toBe(false);
        await lists.expectRefusal(taken.refusal);
        await again.fill('  ');
        await expect(lists.saveRenameButton).toBeDisabled();

        await again.fill(t.renamed);
        expect(await lists.saveRename(t.list)).toBe(true);
        await expect(lists.notice).toHaveText(`Renamed to ${t.renamed}.`);
        await lists.open(t.list);
        await expect(lists.entry(t.name)).toHaveCount(0);
        await expect(lists.entry(t.renamed)).toHaveCount(1);
        for (const names of await offered()) {
          expect(names).toContain(t.renamed);
          expect(names).not.toContain(t.name);
        }

        await lists.open(t.list);
        expect(await lists.askDelete(t.renamed, 'dismiss')).toBe(`Delete ${singular} ${t.renamed}?`);
        await expect(lists.entry(t.renamed)).toHaveCount(1);
        await lists.deleteEntry(t.list, t.renamed);
        for (const names of await offered()) expect(names).not.toContain(t.renamed);
      } finally {
        await lists.removeIfPresent(t.list, t.name, t.renamed);
      }
    });
  }

  test('a department added with "+" on the Staff form is in the list too, and can be deleted while nobody uses it', async ({ entitySettingPage: lists, staffPage: staff }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'SU-17-R5 (DRAFT)' });
    try {
      await staff.open();
      await staff.startNew();
      await staff.chooseLookup('department', DEPARTMENT_ADDED_ON_STAFF);
      await lists.open('departments');
      await expect(lists.usedBy(DEPARTMENT_ADDED_ON_STAFF)).toHaveText('Not used');
      await lists.deleteEntry('departments', DEPARTMENT_ADDED_ON_STAFF);
    } finally {
      await lists.removeIfPresent('departments', DEPARTMENT_ADDED_ON_STAFF);
    }
  });

  test('"New Batch" on Programmes & Branches leads here, and back to a new batch filled in from the newest one; left unsaved, nothing uses it', async ({ sharedPage, entitySettingPage: lists, programmesPage: programmes }) => {
    // A new batch starts from the one before it (SU-01), whichever batch is on screen.
    const newest = Math.max(...BATCH_YEARS);
    try {
      await programmes.open();
      await programmes.selectBatch(BATCH_YEAR);
      await programmes.levelButton(BATCH2022.level.name).click();
      await expect(programmes.batchInput).toHaveValue(String(BATCH_YEAR));
      await programmes.newBatchButton.click();

      await expect(lists.listRow('batches')).toHaveAttribute('aria-current', 'true');
      await expect(lists.newYear).toBeFocused();
      expect(await lists.add('batches', TEMPORARY_BATCH)).toBe(true);
      await expect(lists.notice).toHaveText(`${TEMPORARY_BATCH} added. Use "Back to Programmes & Branches" to return.`);
      await sharedPage.getByRole('button', { name: '← Back to Programmes & Branches', exact: true }).click();

      await expect(programmes.batchInput).toHaveValue(String(TEMPORARY_BATCH));
      await expect(programmes.status.filter({ hasText: `is filled in from its ${newest} details.` })).toBeVisible();
      await expect(programmes.regulationYear).toHaveValue(String(BATCH_YEAR));

      await lists.open('batches');
      await expect(lists.usedBy(TEMPORARY_BATCH)).toHaveText('Not used');
    } finally {
      await lists.removeIfPresent('batches', TEMPORARY_BATCH);
    }
  });
});

// On its own, so that a wrong message does not stop the tests above.
test.describe('Entity Setting (SU-17), wording', () => {
  test('a year that is too short is refused, and the message says what to type', async ({ entitySettingPage: lists }) => {
    await lists.open('batches');
    const before = await lists.entryRows.count();
    await lists.newYear.fill('202');
    await lists.addButton.click();
    await expect(lists.alert).toBeVisible();
    await expect(lists.entryRows).toHaveCount(before);
    await lists.expectRefusal(ENTITY_REFUSALS.year);
  });
});
