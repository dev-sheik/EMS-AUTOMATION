import { Locator, Page, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import type { EnsureResult } from './ProgrammesBranchesPage';
import { onceConfirm } from '../../utils/confirm';

export interface SchemeColumn {
  /** Column heading, as used in each cell's accessible name. */
  label: string;
  kind: 'decimal' | 'text';
}

/** One range of a scheme: column label to value. */
export type SchemeBand = Record<string, string | number>;

export interface SchemeData {
  effectiveFrom: number;
  bands: readonly SchemeBand[];
}

/**
 * Screens that keep a scheme per batch year (Semester Grade Scheme, Final Classification): batches listed on the left,
 * the batch year and an editable table of ranges on the right.
 */
export abstract class BatchSchemePage extends BasePage {
  protected abstract readonly columns: readonly SchemeColumn[];
  /** For example "grade range": the word the screen uses in its buttons and cell names. */
  protected abstract readonly rangeNoun: string;

  readonly newButton: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly deleteButton: Locator;
  readonly status: Locator;
  readonly alert: Locator;
  readonly batchYear: Locator;

  protected constructor(page: Page) {
    super(page);
    this.newButton = page.getByRole('button', { name: 'New batch' });
    this.saveButton = page.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = page.getByRole('button', { name: 'Cancel', exact: true });
    this.deleteButton = page.getByRole('button', { name: 'Delete', exact: true });
    this.status = page.getByRole('status');
    this.alert = page.getByRole('alert');
    this.batchYear = page.locator('#scheme-from');
  }

  async open(): Promise<void> {
    await this.goto();
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
    await expect(this.newButton).toBeVisible();
  }

  batchButton(year: number): Locator {
    return this.page.getByRole('button', { name: `${year} batch onwards`, exact: true });
  }

  /** The list row of a batch. */
  row(year: number): Locator {
    return this.page.getByRole('row').filter({ has: this.batchButton(year) });
  }

  async select(year: number): Promise<void> {
    await this.batchButton(year).click();
    await expect(this.row(year)).toHaveAttribute('aria-current', 'true');
    await expect(this.batchYear).toHaveValue(String(year));
  }

  async startNew(): Promise<void> {
    await this.newButton.click();
    await expect(this.batchYear).toBeVisible();
  }

  /* ---------- the table of ranges ---------- */

  cell(column: string, index: number): Locator {
    return this.page.getByLabel(`${column}, ${this.rangeNoun} ${index + 1}`, { exact: true });
  }

  get removeButtons(): Locator {
    return this.page.getByRole('button', { name: new RegExp(`^Remove ${this.rangeNoun} \\d+$`) });
  }

  get addButton(): Locator {
    return this.page.getByRole('button', { name: `Add a ${this.rangeNoun}`, exact: true });
  }

  async bandCount(): Promise<number> {
    return this.removeButtons.count();
  }

  async clearBands(): Promise<void> {
    while ((await this.bandCount()) > 0) await this.removeButtons.first().click();
  }

  async fillBands(bands: readonly SchemeBand[]): Promise<void> {
    for (let n = 0; n < bands.length; n += 1) await this.addButton.click();
    for (const [i, band] of bands.entries()) {
      for (const column of this.columns) await this.cell(column.label, i).fill(String(band[column.label] ?? ''));
    }
  }

  /** Empties the table and types the wanted ranges in. */
  async setBands(bands: readonly SchemeBand[]): Promise<void> {
    await this.clearBands();
    await this.fillBands(bands);
  }

  async fillBatch(data: SchemeData): Promise<void> {
    await this.batchYear.fill(String(data.effectiveFrom));
    await this.setBands(data.bands);
  }

  async expectBands(bands: readonly SchemeBand[]): Promise<void> {
    await expect(this.removeButtons).toHaveCount(bands.length);
    for (const [i, band] of bands.entries()) {
      for (const column of this.columns) {
        const wanted = band[column.label] ?? '';
        const cell = this.cell(column.label, i);
        if (column.kind === 'decimal') {
          await expect(cell, `${column.label}, ${this.rangeNoun} ${i + 1}`).toHaveValue(new RegExp(`^${Number(wanted)}(\\.0+)?$`));
        } else {
          await expect(cell, `${column.label}, ${this.rangeNoun} ${i + 1}`).toHaveValue(String(wanted));
        }
      }
    }
  }

  async expectRow(data: SchemeData): Promise<void> {
    await expect(this.row(data.effectiveFrom)).toHaveCount(1);
    await expect(this.row(data.effectiveFrom).getByRole('cell').nth(1)).toHaveText(String(data.bands.length));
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

  /** Deletes a batch's scheme if there is one; used to clean up after a test whatever happened in it. */
  async removeIfPresent(year: number): Promise<void> {
    await this.open();
    if ((await this.row(year).count()) === 0) return;
    await this.select(year);
    await this.deleteSelected();
    await expect(this.row(year)).toHaveCount(0);
  }

  /** The batch is in the list with these ranges; if it is not, it is added. */
  async ensureScheme(data: SchemeData): Promise<EnsureResult> {
    await this.open();
    if (await this.row(data.effectiveFrom).count()) {
      await this.expectRow(data);
      await this.select(data.effectiveFrom);
      await this.expectBands(data.bands);
      return 'verified';
    }

    await this.startNew();
    await this.fillBatch(data);
    await this.save();
    await this.open();
    await this.expectRow(data);
    await this.select(data.effectiveFrom);
    await this.expectBands(data.bands);
    return 'created';
  }
}
