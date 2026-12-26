import { Locator, Page, expect } from '@playwright/test';
import { BATCH2022, LevelData, NodeData } from '../../test-data';
import { onceConfirm } from '../../utils/confirm';
import { EntitySettingPage } from './EntitySettingPage';
import { BasePage } from '../BasePage';

export type EnsureResult = 'created' | 'verified';

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Programmes & Branches (SU-01): Level > Category > Branch, per batch. */
export class ProgrammesBranchesPage extends BasePage {
  readonly path = '/setup/programmes-branches';

  readonly batchSelect: Locator;
  readonly searchBox: Locator;
  readonly newLevelButton: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly status: Locator;
  readonly alert: Locator;

  readonly code: Locator;
  readonly fullName: Locator;
  readonly shortName: Locator;
  readonly parent: Locator;
  readonly batchInput: Locator;
  readonly regulationYear: Locator;
  readonly years: Locator;
  readonly semesters: Locator;

  constructor(page: Page) {
    super(page);
    this.batchSelect = page.locator('#programme-batch');
    this.searchBox = page.getByRole('searchbox', { name: 'Search programmes and branches' });
    this.newLevelButton = page.getByRole('button', { name: 'New level' });
    this.saveButton = page.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = page.getByRole('button', { name: 'Cancel', exact: true });
    this.status = page.getByRole('status');
    this.alert = page.getByRole('alert');

    this.code = page.getByLabel('Code', { exact: true });
    this.fullName = page.getByLabel('Full name', { exact: true });
    this.shortName = page.getByLabel('Short name', { exact: true });
    this.parent = page.getByLabel('Programme (parent)');
    this.batchInput = page.locator('#p-academic-year');
    this.regulationYear = page.getByLabel('Regulation year');
    this.years = page.getByLabel('Number of years');
    this.semesters = page.getByLabel('Semesters', { exact: true });
  }

  /* ---------- navigation ---------- */

  async open(): Promise<void> {
    await this.goto();
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
    await expect(this.newLevelButton).toBeVisible();
  }

  /** Shows the given batch in the list. False when no record has details for that batch yet. */
  async selectBatch(year: number): Promise<boolean> {
    if ((await this.batchSelect.locator(`option[value="${year}"]`).count()) === 0) return false;
    await this.batchSelect.selectOption(String(year));
    return true;
  }

  /* ---------- locators ---------- */

  levelButton(name: string): Locator {
    return this.page.getByRole('button', { name, exact: true });
  }

  categoryButton(name: string): Locator {
    return this.page.getByRole('button', { name, exact: true });
  }

  branchButton(name: string): Locator {
    return this.page.getByRole('button', { name: new RegExp(`^${escapeRegExp(name)}`) });
  }

  private rowOf(nodeButton: Locator): Locator {
    return this.page.locator('div[aria-current]').filter({ has: nodeButton });
  }

  addCategoryButton(levelName: string): Locator {
    return this.rowOf(this.levelButton(levelName)).getByRole('button', { name: '+ category' });
  }

  addBranchButton(categoryName: string): Locator {
    return this.rowOf(this.categoryButton(categoryName)).getByRole('button', { name: '+ branch' });
  }

  /* ---------- low-level actions ---------- */

  async save(): Promise<void> {
    await this.saveButton.click();
    await expect(this.status, `Save failed: ${await this.alert.allTextContents()}`).toHaveText('SAVED');
  }

  private async fillBasics(data: NodeData): Promise<void> {
    await this.code.fill(data.code);
    await this.fullName.fill(data.name);
    await this.shortName.fill(data.shortName);
  }

  private async fillLevel(data: LevelData): Promise<void> {
    await this.fillBasics(data);
    await this.years.fill(String(data.years));
    await this.semesters.fill(String(data.semesters));
    for (const [label, amount] of Object.entries(data.fees)) {
      await this.page.getByLabel(label, { exact: true }).fill(String(amount));
    }
  }

  /* ---------- verification ---------- */

  async expectBasics(data: NodeData, parentLabel: string, batch: number = BATCH2022.year): Promise<void> {
    await expect(this.code).toHaveValue(data.code);
    await expect(this.fullName).toHaveValue(data.name);
    await expect(this.shortName).toHaveValue(data.shortName);
    await expect(this.batchInput).toHaveValue(String(batch));
    await expect(this.parent).toHaveValue(parentLabel || 'None (top level)');
  }

  /** A level's values for a batch. Every batch follows the 2022 regulation: a new one takes over the regulation in use. */
  async expectLevel(data: LevelData, batch: number = BATCH2022.year): Promise<void> {
    await expect(this.regulationYear).toHaveValue(String(BATCH2022.year));
    await this.expectBasics(data, '', batch);
    await expect(this.years).toHaveValue(String(data.years));
    await expect(this.semesters).toHaveValue(String(data.semesters));
    for (const [label, amount] of Object.entries(data.fees)) {
      await expect(this.page.getByLabel(label, { exact: true })).toHaveValue(String(amount));
    }
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  async ensureLevel(data: LevelData = BATCH2022.level): Promise<EnsureResult> {
    // The Batch drop-down is fed from Entity Setting, so the batch must be listed there first.
    await new EntitySettingPage(this.page).ensureYear('batches', BATCH2022.year);
    await this.open();
    const hasBatch = await this.selectBatch(BATCH2022.year);
    const existing = this.levelButton(data.name);
    if (hasBatch && (await existing.count()) > 0) {
      await existing.click();
      await this.expectLevel(data);
      return 'verified';
    }

    await this.newLevelButton.click();
    await this.fillLevel(data);
    await this.batchInput.selectOption(String(BATCH2022.year));
    await this.save();
    await expect(this.levelButton(data.name)).toBeVisible();
    await this.expectLevel(data);
    return 'created';
  }

  async ensureCategory(levelName: string, data: NodeData = BATCH2022.category): Promise<EnsureResult> {
    await this.ensureLevelVisible(levelName);
    const existing = this.categoryButton(data.name);
    if ((await existing.count()) > 0) {
      await existing.click();
      await this.expectBasics(data, levelName);
      return 'verified';
    }

    await this.addCategoryButton(levelName).click();
    await expect(this.code).toBeFocused();
    await this.fillBasics(data);
    await expect(this.batchInput).toHaveValue(String(BATCH2022.year));
    await this.save();
    await expect(this.categoryButton(data.name)).toBeVisible();
    await this.expectBasics(data, levelName);
    return 'created';
  }

  async ensureBranch(levelName: string, categoryName: string, data: NodeData): Promise<EnsureResult> {
    await this.ensureLevelVisible(levelName);
    const existing = this.branchButton(data.name);
    if ((await existing.count()) > 0) {
      await existing.click();
      await this.expectBasics(data, `${levelName} › ${categoryName}`);
      return 'verified';
    }

    await this.addBranchButton(categoryName).click();
    await this.fillBasics(data);
    await expect(this.batchInput).toHaveValue(String(BATCH2022.year));
    await this.save();
    await expect(this.branchButton(data.name)).toBeVisible();
    await this.expectBasics(data, `${levelName} › ${categoryName}`);
    return 'created';
  }

  /** Makes sure batch 2022 is on screen with the level's list expanded. */
  private async ensureLevelVisible(levelName: string): Promise<void> {
    if (!(await this.levelButton(levelName).isVisible()) || (await this.batchSelect.inputValue()) !== String(BATCH2022.year)) {
      await this.open();
      await this.selectBatch(BATCH2022.year);
    }
    await expect(this.levelButton(levelName)).toBeVisible();
  }

  /* ---------- a new batch: the next year's version of the same programmes ---------- */

  /** The button that starts a new batch of the level now open. */
  get newBatchButton(): Locator {
    return this.page.getByRole('button', { name: 'New Batch', exact: true });
  }

  /** "Batch 2023 of ... is filled in from its 2022 details ..." and "2 brought into 2023." */
  private notice(text: string | RegExp): Locator {
    return this.status.filter({ hasText: text });
  }

  /** Whether a batch already has its version of the whole programme: level, category and every branch. */
  private async hasProgrammesOf(batch: number): Promise<{ level: boolean; category: boolean; branches: boolean }> {
    await this.open();
    if (!(await this.selectBatch(batch))) return { level: false, category: false, branches: false };
    const { level, category, branches } = BATCH2022;
    if ((await this.levelButton(level.name).count()) === 0) return { level: false, category: false, branches: false };
    if ((await this.categoryButton(category.name).count()) === 0) return { level: true, category: false, branches: false };
    let all = true;
    for (const b of branches) all &&= (await this.branchButton(b.name).count()) > 0;
    return { level: true, category: true, branches: all };
  }

  /** Whether a batch has been opened: the level has its details. */
  async hasBatch(batch: number): Promise<boolean> {
    return (await this.hasProgrammesOf(batch)).level;
  }

  /**
   * A new batch the way the office opens one: from the level of the batch before, "New Batch" leads to the Batches list of
   * Entity Setting, where the year is added; back on Programmes & Branches the level is filled in from last year's details
   * and saved.
   */
  private async openNewBatch(level: LevelData, batch: number): Promise<void> {
    await this.open();
    await this.selectBatch(batch - 1);
    await this.levelButton(level.name).click();
    await this.expectLevel(level, batch - 1);
    await this.newBatchButton.click();

    const lists = new EntitySettingPage(this.page);
    await expect(lists.newYear).toBeVisible();
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
    if ((await lists.yearRow(batch).count()) === 0) {
      await lists.newYear.fill(String(batch));
      await lists.addButton.click();
      await expect(lists.yearRow(batch)).toHaveCount(1);
      await this.page.getByRole('button', { name: /^← Back to / }).click();
    } else {
      // The year was already listed (an earlier run stopped here): the screen takes the new batch from the address too.
      await this.page.goto(`${this.path}?batch=${batch}`);
    }
    await expect(this.notice(`Batch ${batch} of "${level.name}" is filled in from its ${batch - 1} details.`)).toBeVisible();
    await expect(this.batchInput).toHaveValue(String(batch));
    await this.saveButton.click();
    await expect(this.status.filter({ hasText: /^SAVED$/ }), `Save failed: ${await this.alert.allTextContents()}`).toBeVisible();
    await this.expectLevel(level, batch);
  }

  /** Brings what is under a node of the tree (the categories of a level, the branches of a category) into the new batch. */
  private async bringInto(batch: number, kind: 'categories' | 'branches', parent: string, count: number): Promise<void> {
    await this.open();
    await this.selectBatch(batch);
    const answered = onceConfirm(this.page, (d) => {
      expect(d.message()).toContain(`under "${parent}" its own details for ${batch}`);
      return d.accept();
    });
    await this.page.getByRole('button', { name: `Bring the ${kind} of ${parent} into ${batch}`, exact: true }).click();
    await answered;
    await expect(this.notice(`${count} brought into ${batch}.`), `Bringing the ${kind} into ${batch} failed: ${await this.alert.allTextContents()}`).toBeVisible();
  }

  /**
   * The programmes of a batch that joins after batch 2022: the same level, category and branches, taken over from the
   * batch before. What the batch already has is only checked; what is missing is brought in the way the screen offers it.
   */
  async ensureBatch(batch: number): Promise<Record<string, EnsureResult>> {
    if (batch === BATCH2022.year) return this.ensureAll();
    const { level, category, branches } = BATCH2022;
    // Every batch follows the 2022 regulation, and a save refuses a regulation that is not listed.
    await new EntitySettingPage(this.page).ensureYear('regulations', BATCH2022.year);

    const had = await this.hasProgrammesOf(batch);
    if (!had.level) await this.openNewBatch(level, batch);
    if (!had.category) await this.bringInto(batch, 'categories', level.name, 1);
    if (!had.branches) await this.bringInto(batch, 'branches', category.name, branches.length);

    await this.open();
    expect(await this.selectBatch(batch), `batch ${batch} must be offered`).toBe(true);
    const result: Record<string, EnsureResult> = {};
    await this.levelButton(level.name).click();
    await this.expectLevel(level, batch);
    result[`${batch} ${level.name}`] = had.level ? 'verified' : 'created';
    await this.categoryButton(category.name).click();
    await this.expectBasics(category, level.name, batch);
    result[`${batch} ${category.name}`] = had.category ? 'verified' : 'created';
    for (const branch of branches) {
      await this.branchButton(branch.name).click();
      await this.expectBasics(branch, `${level.name} › ${category.name}`, batch);
      result[`${batch} ${branch.name}`] = had.branches ? 'verified' : 'created';
    }
    return result;
  }

  /** Level, category and all branches of the batch-2022 data set. Other modules call this first. */
  async ensureAll(): Promise<Record<string, EnsureResult>> {
    const { level, category, branches } = BATCH2022;
    const result: Record<string, EnsureResult> = {};
    result[level.name] = await this.ensureLevel(level);
    result[category.name] = await this.ensureCategory(level.name, category);
    for (const branch of branches) {
      result[branch.name] = await this.ensureBranch(level.name, category.name, branch);
    }
    return result;
  }
}
