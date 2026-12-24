import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH2022 } from '../../test-data';
import { onceConfirm } from '../../utils/confirm';

const { level, category, branches, year } = BATCH2022;
const [cse, ece] = branches;

test.describe(`Programmes & Branches (SU-01), batch ${year}`, () => {
  test.describe.configure({ mode: 'serial' });

  test('level Under Graduate exists for the batch (created, or verified when already there)', async ({
    programmesPage,
  }, testInfo) => {
    const result = await programmesPage.ensureLevel();
    testInfo.annotations.push({ type: 'ensure', description: `${level.name}: ${result}` });
  });

  test('category Engineering exists under the level', async ({ programmesPage }, testInfo) => {
    await programmesPage.ensureLevel();
    const result = await programmesPage.ensureCategory(level.name);
    testInfo.annotations.push({ type: 'ensure', description: `${category.name}: ${result}` });
  });

  for (const branch of branches) {
    test(`branch ${branch.code} exists under Engineering`, async ({ programmesPage }, testInfo) => {
      await programmesPage.ensureLevel();
      await programmesPage.ensureCategory(level.name);
      const result = await programmesPage.ensureBranch(level.name, category.name, branch);
      testInfo.annotations.push({ type: 'ensure', description: `${branch.name}: ${result}` });
    });
  }

  test('the hierarchy and its values are still there after a reload', async ({ programmesPage, page }) => {
    await programmesPage.ensureAll();
    await page.reload();
    await expect(page.getByText('Loading…')).toHaveCount(0);

    expect(await programmesPage.selectBatch(year)).toBe(true);
    await expect(programmesPage.levelButton(level.name)).toBeVisible();
    await expect(programmesPage.categoryButton(category.name)).toBeVisible();
    for (const branch of branches) await expect(programmesPage.branchButton(branch.name)).toBeVisible();

    await programmesPage.branchButton(cse.name).click();
    await programmesPage.expectBasics(cse, `${level.name} › ${category.name}`);
    await programmesPage.branchButton(ece.name).click();
    await programmesPage.expectBasics(ece, `${level.name} › ${category.name}`);
  });

  test('the batch list offers the batch', async ({ programmesPage }) => {
    await programmesPage.ensureAll();
    await programmesPage.open();
    await expect(programmesPage.batchSelect.locator(`option[value="${year}"]`)).toHaveCount(1);
  });

  test('search narrows the list to the matching branch', async ({ programmesPage }) => {
    await programmesPage.ensureAll();
    await programmesPage.open();
    await programmesPage.selectBatch(year);

    await programmesPage.searchBox.fill(ece.code);
    await expect(programmesPage.branchButton(ece.name)).toBeVisible();
    await expect(programmesPage.branchButton(cse.name)).toHaveCount(0);

    await programmesPage.searchBox.fill('no-such-programme');
    await expect(programmesPage.page.getByText('Nothing matches.')).toBeVisible();

    await programmesPage.searchBox.fill('');
    await expect(programmesPage.branchButton(cse.name)).toBeVisible();
  });

  test('a new level without a code is refused and nothing is saved', async ({ programmesPage }) => {
    await programmesPage.ensureAll();
    await programmesPage.open();
    await programmesPage.selectBatch(year);

    await programmesPage.newLevelButton.click();
    await expect(programmesPage.code).toBeFocused();
    await expect(programmesPage.saveButton).toBeDisabled();

    await programmesPage.fullName.fill('Level without a code');
    await expect(programmesPage.status).toHaveText('EDITING');
    await programmesPage.saveButton.click();
    // The server refuses with 'Enter a code', but the Programmes screen does not pass its field messages to the form
    // (dev bug, reported), so no wording shows. What the user can see: still editing, and nothing was added.
    await expect(programmesPage.status).toHaveText('EDITING');
    await programmesPage.open();
    await programmesPage.selectBatch(year);
    await expect(programmesPage.page.getByRole('button', { name: /Level without a code/ })).toHaveCount(0);
  });

  test('a branch code already used under the same category is refused', async ({ programmesPage }) => {
    await programmesPage.ensureAll();
    await programmesPage.open();
    await programmesPage.selectBatch(year);

    await programmesPage.addBranchButton(category.name).click();
    await programmesPage.code.fill(cse.code);
    await programmesPage.fullName.fill('Duplicate of CSE');
    await programmesPage.saveButton.click();
    await programmesPage.expectRefusal('That code is already used here.');
    await programmesPage.cancelButton.click();
    await expect(programmesPage.branchButton('Duplicate of CSE')).toHaveCount(0);
  });

  test('a level that still has items under it cannot be deleted', async ({ programmesPage, page }) => {
    await programmesPage.ensureAll();
    await programmesPage.open();
    await programmesPage.selectBatch(year);

    await programmesPage.levelButton(level.name).click();
    const accepted = onceConfirm(page, (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await accepted;
    await programmesPage.expectRefusal('cannot be deleted while it has categories or branches under it');
    await expect(programmesPage.levelButton(level.name)).toBeVisible();
  });
});
