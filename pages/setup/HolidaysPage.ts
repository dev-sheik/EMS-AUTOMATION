import { Locator, Page, expect } from '@playwright/test';
import { HOLIDAYS, HOLIDAY_YEAR, HolidayData, SUNDAY_NATURE, displayDate, hoursText, romanOf, sundaysOf, weekdayOf } from '../../test-data';
import { BasePage } from '../BasePage';
import type { EnsureResult } from './ProgrammesBranchesPage';
import { onceConfirm } from '../../utils/confirm';
import { capturePrintedFrame } from '../../utils/print';

/** Holidays (SU-11): the holidays of one year on the left, one holiday (a whole day or some periods) on the right. */
export class HolidaysPage extends BasePage {
  readonly path = '/setup/holidays';

  readonly yearSelect: Locator;
  readonly newButton: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly deleteButton: Locator;
  readonly moreActions: Locator;
  readonly status: Locator;
  readonly alert: Locator;
  readonly date: Locator;
  readonly nature: Locator;
  readonly listTable: Locator;

  constructor(page: Page) {
    super(page);
    this.yearSelect = page.locator('#h-year');
    this.newButton = page.getByRole('button', { name: 'New holiday' });
    this.saveButton = page.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = page.getByRole('button', { name: 'Cancel', exact: true });
    this.deleteButton = page.getByRole('button', { name: 'Delete', exact: true });
    this.moreActions = page.getByRole('button', { name: 'More actions' });
    this.status = page.getByRole('status');
    this.alert = page.getByRole('alert');
    this.date = page.locator('#hd-date');
    this.nature = page.locator('#hd-nature');
    this.listTable = page.getByRole('table').first();
  }

  async open(year: number = HOLIDAY_YEAR): Promise<void> {
    const loaded = this.page.waitForResponse((r) => r.url().includes('/api/holidays') && r.request().method() === 'GET');
    await this.goto();
    await loaded;
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
    await expect(this.newButton).toBeVisible();
    await this.showYear(year);
  }

  async showYear(year: number): Promise<void> {
    if ((await this.yearSelect.inputValue()) === String(year)) return;
    const loaded = this.page.waitForResponse((r) => r.url().includes('/api/holidays') && r.url().includes(`year=${year}`));
    await this.yearSelect.selectOption(String(year));
    await loaded;
  }

  /* ---------- the list ---------- */

  dateButton(iso: string): Locator {
    return this.listTable.getByRole('button', { name: displayDate(iso), exact: true });
  }

  row(iso: string): Locator {
    return this.listTable.getByRole('row').filter({ has: this.page.getByRole('button', { name: displayDate(iso), exact: true }) });
  }

  /** Every date in the list, as ISO dates, in the order shown. */
  async listedDates(): Promise<string[]> {
    const shown = await this.listTable.locator('tbody tr td:nth-child(2) button').allInnerTexts();
    return shown.map((d) => d.split('-').reverse().join('-'));
  }

  async select(iso: string): Promise<void> {
    await this.dateButton(iso).click();
    await expect(this.row(iso)).toHaveAttribute('aria-current', 'true');
    await expect(this.date).toHaveValue(iso);
  }

  async startNew(): Promise<void> {
    await this.newButton.click();
    await expect(this.nature).toHaveValue('');
  }

  async expectRow(h: Pick<HolidayData, 'date' | 'nature' | 'fullDay' | 'periods'>): Promise<void> {
    const row = this.row(h.date);
    await expect(row, h.date).toHaveCount(1);
    const cells = row.getByRole('cell');
    await expect(cells.nth(2)).toHaveText(weekdayOf(h.date));
    await expect(cells.nth(3)).toHaveText(h.nature);
    await expect(cells.nth(4)).toHaveText(hoursText(h));
  }

  /** Prints the year's list (the app lays it out on a page of its own) and returns what would be on paper. */
  async printList(): Promise<{ headings: string[]; rows: string[][] }> {
    await this.moreActions.click();
    return capturePrintedFrame(this.page, () => this.page.getByRole('menuitem', { name: /^Print/ }).click());
  }

  /* ---------- the form ---------- */

  get appliesTo(): Locator {
    return this.page.getByRole('group', { name: 'Applies to', exact: true });
  }

  get fullBox(): Locator {
    return this.appliesTo.getByRole('checkbox', { name: 'Full', exact: true });
  }

  periodBox(period: number): Locator {
    return this.appliesTo.getByRole('checkbox', { name: romanOf(period), exact: true });
  }

  async fillForm(h: HolidayData): Promise<void> {
    await this.date.fill(h.date);
    await this.nature.fill(h.nature);
    await this.fullBox.setChecked(h.fullDay);
    if (!h.fullDay) for (let p = 1; p <= 8; p += 1) await this.periodBox(p).setChecked(h.periods.includes(p));
  }

  async expectForm(h: HolidayData): Promise<void> {
    await expect(this.date).toHaveValue(h.date);
    await expect(this.nature).toHaveValue(h.nature);
    await expect(this.fullBox).toBeChecked({ checked: h.fullDay });
    for (let p = 1; p <= 8; p += 1) await expect(this.periodBox(p), romanOf(p)).toBeChecked({ checked: h.periods.includes(p) });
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

  async removeIfPresent(iso: string): Promise<void> {
    await this.open();
    if ((await this.row(iso).count()) === 0) return;
    await this.select(iso);
    await this.deleteSelected();
    await expect(this.row(iso)).toHaveCount(0);
  }

  /* ---------- Add all Sundays ---------- */

  /** Opens the More actions menu and clicks an item; the menu opens on hover and can re-render, so it retries. */
  private async clickMenuItem(name: string): Promise<void> {
    const item = this.page.getByRole('menuitem', { name });
    await expect(async () => {
      if (!(await item.isVisible())) await this.moreActions.click();
      await item.click({ timeout: 2000 });
    }).toPass({ timeout: 15_000 });
  }

  async addAllSundays(): Promise<void> {
    const accepted = onceConfirm(this.page, (dialog) => {
      expect(dialog.message()).toBe(`Add every Sunday of ${HOLIDAY_YEAR} as a full-day holiday? Dates that already have a holiday are left alone.`);
      return dialog.accept();
    });
    const added = this.page.waitForResponse((r) => r.url().includes('/api/holidays/sundays') && r.request().method() === 'POST');
    await this.clickMenuItem('Add all Sundays');
    await accepted;
    expect((await added).ok(), 'Add all Sundays succeeded').toBe(true);
  }

  /* ---------- ensure ---------- */

  async ensureHoliday(h: HolidayData): Promise<EnsureResult> {
    await this.open();
    if (await this.row(h.date).count()) {
      await this.expectRow(h);
      await this.select(h.date);
      await this.expectForm(h);
      return 'verified';
    }

    await this.startNew();
    await this.fillForm(h);
    await this.save();
    await this.open();
    await this.expectRow(h);
    await this.select(h.date);
    await this.expectForm(h);
    return 'created';
  }

  /** Every Sunday of the year is in the list. Sundays that already hold another holiday keep it. */
  async ensureSundays(): Promise<EnsureResult> {
    await this.open();
    const sundays = sundaysOf(HOLIDAY_YEAR);
    const missing = async () => {
      const listed = new Set(await this.listedDates());
      return sundays.filter((d) => !listed.has(d));
    };
    let result: EnsureResult = 'verified';
    if ((await missing()).length > 0) {
      await this.addAllSundays();
      await expect.poll(async () => (await missing()).length, { message: 'every Sunday is listed' }).toBe(0);
      result = 'created';
    }
    const special = new Map(HOLIDAYS.map((h) => [h.date, h]));
    for (const date of sundays) {
      const own = special.get(date);
      await expect(this.row(date).getByRole('cell').nth(3), date).toHaveText(own ? own.nature : SUNDAY_NATURE);
    }
    return result;
  }

  async ensureAll(): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const h of HOLIDAYS) result[h.date] = await this.ensureHoliday(h);
    result.sundays = await this.ensureSundays();
    return result;
  }
}
