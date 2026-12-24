import { Locator, Page, expect } from '@playwright/test';
import { NON_LETTER_GRADES, NonLetterGradeData, NonLetterResult } from '../../test-data';
import { BasePage } from '../BasePage';
import type { EnsureResult } from './ProgrammesBranchesPage';
import { onceConfirm } from '../../utils/confirm';

/** Non-Letter Grade Classes (SU-04): the ECA classifications, listed on the left and edited on the right. */
export class NonLetterGradeClassesPage extends BasePage {
  readonly path = '/setup/non-letter-grades';

  readonly newButton: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly deleteButton: Locator;
  readonly status: Locator;
  readonly alert: Locator;
  readonly code: Locator;
  readonly description: Locator;
  readonly pass: Locator;
  readonly reappear: Locator;

  constructor(page: Page) {
    super(page);
    this.newButton = page.getByRole('button', { name: 'New classification' });
    this.saveButton = page.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = page.getByRole('button', { name: 'Cancel', exact: true });
    this.deleteButton = page.getByRole('button', { name: 'Delete', exact: true });
    this.status = page.getByRole('status');
    this.alert = page.getByRole('alert');
    this.code = page.locator('#nl-code');
    this.description = page.locator('#nl-description');
    this.pass = page.getByLabel('PASS', { exact: true });
    this.reappear = page.getByLabel('RE-APPEAR', { exact: true });
  }

  async open(): Promise<void> {
    await this.goto();
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
    await expect(this.newButton).toBeVisible();
  }

  /** The list row of a class, found by the code in its first column. */
  row(code: string): Locator {
    return this.page.locator('tbody tr').filter({ has: this.page.getByRole('button', { name: code, exact: true }) });
  }

  async codesInList(): Promise<string[]> {
    return this.page.locator('tbody tr td:first-child').allInnerTexts();
  }

  async select(code: string): Promise<void> {
    await this.row(code).getByRole('button', { name: code, exact: true }).click();
    await expect(this.row(code)).toHaveAttribute('aria-current', 'true');
    await expect(this.code).toHaveValue(code);
  }

  async startNew(): Promise<void> {
    await this.newButton.click();
    await expect(this.code).toHaveValue('');
  }

  /** Ticks exactly the boxes the result needs. */
  async setResult(result: NonLetterResult): Promise<void> {
    await this.pass.setChecked(result === 'PASS');
    await this.reappear.setChecked(result === 'RE-APPEAR');
  }

  async fillForm(c: NonLetterGradeData): Promise<void> {
    await this.code.fill(c.code);
    await this.description.fill(c.description);
    await this.setResult(c.result);
  }

  async expectForm(c: NonLetterGradeData): Promise<void> {
    await expect(this.code).toHaveValue(c.code);
    await expect(this.description).toHaveValue(c.description);
    await expect(this.pass).toBeChecked({ checked: c.result === 'PASS' });
    await expect(this.reappear).toBeChecked({ checked: c.result === 'RE-APPEAR' });
  }

  async expectRow(c: NonLetterGradeData): Promise<void> {
    const row = this.row(c.code);
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(c.description);
    await expect(row.locator('td').nth(2)).toHaveText(c.result);
  }

  async save(): Promise<void> {
    await this.saveButton.click();
    await expect(this.status, `Save failed: ${await this.alert.allTextContents()}`).toHaveText('SAVED');
  }

  async deleteSelected(): Promise<void> {
    const accepted = onceConfirm(this.page, (dialog) => dialog.accept());
    await this.deleteButton.click();
    await accepted;
  }

  /** Deletes a class if it is there; used to clean up after a test, whatever happened in it. */
  async removeIfPresent(code: string): Promise<void> {
    await this.open();
    if ((await this.row(code).count()) === 0) return;
    await this.select(code);
    await this.deleteSelected();
    await expect(this.row(code)).toHaveCount(0);
  }

  /** The class is in the list with these values; if it is not, it is added. */
  async ensureClass(c: NonLetterGradeData): Promise<EnsureResult> {
    await this.open();
    if (await this.row(c.code).count()) {
      await this.expectRow(c);
      await this.select(c.code);
      await this.expectForm(c);
      return 'verified';
    }

    await this.startNew();
    await this.fillForm(c);
    await this.save();
    await this.open();
    await this.expectRow(c);
    await this.select(c.code);
    await this.expectForm(c);
    return 'created';
  }

  async ensureAll(): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const c of NON_LETTER_GRADES) result[c.code] = await this.ensureClass(c);
    return result;
  }
}
