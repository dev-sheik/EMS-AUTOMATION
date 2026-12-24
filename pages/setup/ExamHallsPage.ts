import { Locator, Page, expect } from '@playwright/test';
import { EXAM_HALLS, HallData, availableSeats, expectedSeatGrid } from '../../test-data';
import { BasePage } from '../BasePage';
import type { EnsureResult } from './ProgrammesBranchesPage';
import { onceConfirm } from '../../utils/confirm';

/** Exam Halls (SU-10): halls on the left; on the right the layout form and a seating preview you can click. */
export class ExamHallsPage extends BasePage {
  readonly path = '/setup/exam-halls';

  readonly newButton: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly deleteButton: Locator;
  readonly status: Locator;
  readonly alert: Locator;
  readonly name: Locator;
  readonly rows: Locator;
  readonly columns: Locator;
  readonly occupants: Locator;
  readonly capacity: Locator;
  readonly rowsProblem: Locator;
  readonly columnsProblem: Locator;
  readonly listTable: Locator;

  constructor(page: Page) {
    super(page);
    this.newButton = page.getByRole('button', { name: 'New hall' });
    this.saveButton = page.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = page.getByRole('button', { name: 'Cancel', exact: true });
    this.deleteButton = page.getByRole('button', { name: 'Delete', exact: true });
    this.status = page.getByRole('status');
    this.alert = page.getByRole('alert');
    this.name = page.locator('#h-name');
    this.rows = page.getByLabel('Rows', { exact: true });
    this.columns = page.getByLabel('Columns', { exact: true });
    this.occupants = page.locator('#h-occupants');
    this.capacity = page.getByTestId('seat-capacity');
    this.rowsProblem = page.getByTestId('rows-problem');
    this.columnsProblem = page.getByTestId('columns-problem');
    this.listTable = page.getByRole('table').first();
  }

  async open(): Promise<void> {
    const loaded = this.page.waitForResponse((r) => r.url().includes('/api/exam-halls') && r.request().method() === 'GET');
    await this.goto();
    await loaded;
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
    await expect(this.newButton).toBeVisible();
  }

  /* ---------- the list ---------- */

  hallButton(name: string): Locator {
    return this.listTable.getByRole('button', { name, exact: true });
  }

  /** The list row of a hall. */
  row(name: string): Locator {
    return this.listTable.getByRole('row').filter({ has: this.page.getByRole('button', { name, exact: true }) });
  }

  async select(name: string): Promise<void> {
    await this.hallButton(name).click();
    await expect(this.row(name)).toHaveAttribute('aria-current', 'true');
    await expect(this.name).toHaveValue(name);
  }

  async startNew(): Promise<void> {
    await this.newButton.click();
    await expect(this.name).toHaveValue('');
  }

  /* ---------- the form ---------- */

  choice(legend: string): Locator {
    return this.page.getByRole('group', { name: legend, exact: true });
  }

  async choose(legend: string, label: string): Promise<void> {
    await this.choice(legend).getByRole('checkbox', { name: label, exact: true }).check();
  }

  /** A seat in the preview, by its position on the grid. */
  seat(row: number, column: number): Locator {
    return this.page.locator(`table[aria-label="Seating arrangement preview"] button[data-row="${row}"][data-column="${column}"]`);
  }

  get seats(): Locator {
    return this.page.locator('table[aria-label="Seating arrangement preview"] button[data-row]');
  }

  async setDamaged(row: number, column: number, damaged: boolean): Promise<void> {
    const seat = this.seat(row, column);
    if ((await seat.getAttribute('aria-pressed')) !== String(damaged)) await seat.click();
    await expect(seat).toHaveAttribute('aria-pressed', String(damaged));
  }

  async fillForm(h: HallData): Promise<void> {
    await this.name.fill(h.name);
    await this.rows.fill(String(h.rows));
    await this.columns.fill(String(h.columns));
    await this.occupants.fill(String(h.occupants));
    await this.choose('Numbering order', h.numberingOrder);
    await this.choose('Direction', h.direction);
    // The seats are marked last: a mark belongs to a grid position, which only exists once the size is set.
    for (const d of h.damaged) await this.setDamaged(d.row, d.column, true);
  }

  async expectForm(h: HallData): Promise<void> {
    await expect(this.name).toHaveValue(h.name);
    await expect(this.rows).toHaveValue(String(h.rows));
    await expect(this.columns).toHaveValue(String(h.columns));
    await expect(this.occupants).toHaveValue(String(h.occupants));
    await expect(this.choice('Numbering order').getByRole('checkbox', { name: h.numberingOrder, exact: true })).toBeChecked();
    await expect(this.choice('Direction').getByRole('checkbox', { name: h.direction, exact: true })).toBeChecked();
    await this.expectSeating(h);
  }

  /** Every seat of the preview carries the number the numbering rules give it, and the damaged marks sit on the right seats. */
  async expectSeating(h: HallData): Promise<void> {
    const grid = expectedSeatGrid(h);
    await expect(this.seats).toHaveCount(h.occupants);
    for (const [r, line] of grid.entries()) {
      for (const [c, number] of line.entries()) {
        const seat = this.seat(r + 1, c + 1);
        if (number === null) {
          await expect(seat, `no seat at row ${r + 1}, column ${c + 1}`).toHaveCount(0);
          continue;
        }
        const broken = h.damaged.some((d) => d.row === r + 1 && d.column === c + 1);
        await expect(seat, `row ${r + 1}, column ${c + 1}`).toHaveText(String(number));
        await expect(seat).toHaveAttribute('aria-pressed', String(broken));
      }
    }
    await this.expectCapacity(h);
  }

  async expectCapacity(h: HallData): Promise<void> {
    await expect(this.capacity).toContainText(`Total seats: ${h.occupants}`);
    await expect(this.capacity).toContainText(`Damaged: ${h.occupants - availableSeats(h)}`);
    await expect(this.capacity).toContainText(`Available capacity: ${availableSeats(h)}`);
  }

  async expectListRow(h: HallData): Promise<void> {
    const row = this.row(h.name);
    await expect(row).toHaveCount(1);
    await expect(row.getByRole('cell').nth(1)).toHaveText(String(h.occupants));
    await expect(row.getByRole('cell').nth(2)).toHaveText(String(availableSeats(h)));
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

  async removeIfPresent(name: string): Promise<void> {
    await this.open();
    if ((await this.row(name).count()) === 0) return;
    await this.select(name);
    await this.deleteSelected();
    await expect(this.row(name)).toHaveCount(0);
  }

  /* ---------- ensure ---------- */

  async ensureHall(h: HallData): Promise<EnsureResult> {
    await this.open();
    if (await this.row(h.name).count()) {
      await this.expectListRow(h);
      await this.select(h.name);
      await this.expectForm(h);
      return 'verified';
    }

    await this.startNew();
    await this.fillForm(h);
    await this.save();
    await this.open();
    await this.expectListRow(h);
    await this.select(h.name);
    await this.expectForm(h);
    return 'created';
  }

  async ensureAll(): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const h of EXAM_HALLS) result[h.name] = await this.ensureHall(h);
    return result;
  }
}
