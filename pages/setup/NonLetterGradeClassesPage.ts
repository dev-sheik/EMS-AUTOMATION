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
  /** A class that is neither a pass nor a re-appear; app versions before 2026-12-28 leave both boxes empty instead. */
  readonly neither: Locator;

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
    this.neither = page.getByRole('radio', { name: 'Neither', exact: true });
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

  /** Whether the result is a choice of PASS / RE-APPEAR / Neither (app since 2026-12-28) instead of two tick boxes. */
  async hasNeither(): Promise<boolean> {
    return (await this.neither.count()) > 0;
  }

  /** Chooses the result; a radio button cannot be unticked, so a FAIL is chosen with "Neither" where the app has it. */
  async setResult(result: NonLetterResult): Promise<void> {
    if (result === 'PASS') await this.pass.check();
    else if (result === 'RE-APPEAR') await this.reappear.check();
    else if (await this.hasNeither()) await this.neither.check();
    else {
      await this.pass.uncheck();
      await this.reappear.uncheck();
    }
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
    if (await this.hasNeither()) await expect(this.neither).toBeChecked({ checked: c.result === 'FAIL' });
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
