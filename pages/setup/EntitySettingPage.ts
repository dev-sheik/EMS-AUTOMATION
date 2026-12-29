import { expect, Locator, Page } from '@playwright/test';
import { BasePage } from '../BasePage';
import type { EnsureResult } from './ProgrammesBranchesPage';

/**
 * Entity Setting (SU-17): the lists other screens choose from. Batches and regulations are years; every batch and
 * regulation drop-down in the app (Programmes, Subjects, Students ...) is fed from here, so a batch has to be listed
 * here before it can be picked anywhere.
 */
export type YearList = 'batches' | 'regulations';

const LIST_TITLE: Record<YearList, string> = { batches: 'Batches', regulations: 'Regulations' };

export class EntitySettingPage extends BasePage {
  readonly path = '/setup/academic-masters';
  readonly newYear: Locator;
  readonly addButton: Locator;

  constructor(page: Page) {
    super(page);
    this.newYear = page.locator('#m-new');
    this.addButton = page.getByRole('button', { name: 'Add', exact: true });
  }

  /** Opens the screen on one list. Waits for the lists to load so "No ... yet" is not read too early. */
  async open(list: YearList): Promise<void> {
    const loaded = this.page.waitForResponse((r) => r.url().includes('/api/masters') && r.request().method() === 'GET');
    await this.page.goto(`${this.path}?list=${list}`);
    await loaded;
    await expect(this.newYear).toBeVisible();
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  yearRow(year: number): Locator {
    return this.page.getByRole('row').filter({ has: this.page.getByRole('cell', { name: String(year), exact: true }) });
  }

  /** Makes sure the year is on the list (batch or regulation): verified when there, otherwise added through the form. */
  async ensureYear(list: YearList, year: number): Promise<EnsureResult> {
    await this.open(list);
    if ((await this.yearRow(year).count()) > 0) return 'verified';
    // Wait for the server's answer: reopening straight after the click cancels the request before it is sent.
    const added = this.page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes(`/api/masters/${list}/years`));
    await this.newYear.fill(String(year));
    await this.addButton.click();
    const response = await added;
    if (!response.ok()) throw new Error(`Adding ${year} to the list of ${list} was refused: ${await response.text()}`);
    await this.open(list);
    await expect(this.yearRow(year)).toHaveCount(1);
    return 'created';
  }

  title(list: YearList): string {
    return LIST_TITLE[list];
  }
}
