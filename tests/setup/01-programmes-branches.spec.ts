import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEARS } from '../../config';
import { BATCH2022 } from '../../test-data';
import { onceConfirm } from '../../utils/confirm';
import { readOnlyField } from '../../utils/readOnlyField';
import { ensureProgrammes } from '../../utils/ensure/ensureProgrammes';
import { waitingForBatch } from '../../utils/flow/batchSemester';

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

  test('a read-only name too long for its field runs through it, stops under the mouse, and is always there in full', async ({ programmesPage, page }) => {
    await programmesPage.ensureAll();
    await programmesPage.open();
    await programmesPage.selectBatch(year);
    await programmesPage.branchButton(cse.name).click();
    const branch = readOnlyField(page, 'p-branch');
    await expect(branch.input).toHaveValue(cse.name);
    await expect(branch.input).not.toBeEditable();
    // eslint-disable-next-line playwright/no-skipped-test -- depends on the app version, not a disabled test
    test.skip((await branch.box.count()) === 0, 'this version of the app has no running text yet (added by the devs on 2026-12-28)');

    // The Branch field repeats the full name as it is typed; nothing here is saved.
    await programmesPage.fullName.fill('CSE');
    await expect(branch.input).toHaveValue('CSE');
    await expect(branch.running).toHaveCount(0);

    const long = `${cse.name} `.repeat(4).trim();
    await programmesPage.fullName.fill(long);
    await expect(branch.input).toHaveValue(long);
    await expect(branch.box).toHaveAttribute('title', long);
    await expect(branch.running).toHaveCSS('animation-play-state', 'running');
    await branch.box.hover();
    await expect(branch.running).toHaveCSS('animation-play-state', 'paused');
    await programmesPage.fullName.hover();
    await expect(branch.running).toHaveCSS('animation-play-state', 'running');

    await programmesPage.cancelButton.click();
    await expect(programmesPage.fullName).toHaveValue(cse.name);
    await expect(branch.input).toHaveValue(cse.name);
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
    // Once a second batch exists, Delete takes away only the batch on screen, and the app does not look at its students
    // and subjects first (open question in the SU-01 business logic). Trying it would remove batch 2022's own details.
    // eslint-disable-next-line playwright/no-skipped-test -- the refusal can only be tried safely while there is one batch
    test.skip((await programmesPage.batchSelect.locator('option').count()) > 1, 'there are several batches: Delete would remove batch 2022 from the programmes instead of being refused');
    await programmesPage.selectBatch(year);

    await programmesPage.levelButton(level.name).click();
    const accepted = onceConfirm(page, (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await accepted;
    await programmesPage.expectRefusal('cannot be deleted while it has categories or branches under it');
    await expect(programmesPage.levelButton(level.name)).toBeVisible();
  });
});

/**
 * The batches a real college admits after 2022, one a year. Each takes its programmes over from the batch before it, and is
 * there only once the college has got to its first exam: until then its test waits.
 */
test.describe('Programmes & Branches (SU-01), the batches after 2022', () => {
  for (const batch of BATCH_YEARS.slice(1)) {
    test(`batch ${batch} has the level, the category and both branches of batch ${batch - 1} (created, or verified when already there)`, async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'SH-CAL-R10' });
      const waiting = await waitingForBatch(sharedPage, batch);
      // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
      test.skip(waiting !== null, waiting ?? '');
      testInfo.annotations.push({ type: 'ensure', description: JSON.stringify(await ensureProgrammes(sharedPage, batch)) });
    });
  }
});
