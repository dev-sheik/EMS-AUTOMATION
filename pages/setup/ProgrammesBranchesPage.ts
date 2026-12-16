import { Locator, Page, expect } from '@playwright/test';
import { BATCH2022, LevelData, NodeData } from '../../test-data';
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

  async expectBasics(data: NodeData, parentLabel: string): Promise<void> {
    await expect(this.code).toHaveValue(data.code);
    await expect(this.fullName).toHaveValue(data.name);
    await expect(this.shortName).toHaveValue(data.shortName);
    await expect(this.batchInput).toHaveValue(String(BATCH2022.year));
    await expect(this.parent).toHaveValue(parentLabel || 'None (top level)');
  }

  async expectLevel(data: LevelData): Promise<void> {
    await expect(this.regulationYear).toHaveValue(String(BATCH2022.year));
    await this.expectBasics(data, '');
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
    if (!(await this.levelButton(levelName).isVisible())) {
      await this.open();
      await this.selectBatch(BATCH2022.year);
    }
    await expect(this.levelButton(levelName)).toBeVisible();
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
