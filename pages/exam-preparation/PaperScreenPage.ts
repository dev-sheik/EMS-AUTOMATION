import { Download, Locator, Page, expect } from '@playwright/test';
import { ExamCycleData, cycleOptionLabel } from '../../test-data';
import { BasePage } from '../BasePage';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * What End Semester Attendance and Dummy Numbering share: an exam cycle with date and session filters, the cycle's
 * question papers on the left (click one) and the chosen paper's students on the right.
 */
export abstract class PaperScreenPage extends BasePage {
  readonly cycleSelect: Locator;
  readonly dateSelect: Locator;
  readonly sessionSelect: Locator;
  readonly papersPanel: Locator;
  readonly paperRows: Locator;
  /** The right-hand panel (Attendance / Numbering). */
  readonly panel: Locator;
  readonly panelTitle: Locator;
  /** The SAVED / EDITING pill. */
  readonly status: Locator;
  readonly alert: Locator;

  /** Papers whose students were loaded since the last fresh visit (the app keeps them, so a second click fetches nothing). */
  private readonly fetched = new Set<string>();

  protected constructor(
    page: Page,
    /** The id prefix of the filters: at (attendance) or dn (dummy numbering). */
    prefix: string,
    /** The API path of the screen: exam-attendance or dummy-numbering. */
    private readonly api: string,
    panelName: string,
  ) {
    super(page);
    this.cycleSelect = page.locator(`#${prefix}-cycle`);
    this.dateSelect = page.locator(`#${prefix}-date`);
    this.sessionSelect = page.locator(`#${prefix}-session`);
    this.papersPanel = page.getByRole('region', { name: 'Papers', exact: true });
    this.paperRows = this.papersPanel.getByRole('row').filter({ has: page.getByRole('cell') });
    this.panel = page.getByRole('region', { name: panelName, exact: true });
    this.panelTitle = this.panel.locator('div').first().locator('span').first();
    this.status = page.getByRole('status').filter({ hasText: /^(SAVED|EDITING)$/ });
    this.alert = page.getByRole('alert');
  }

  /* ---------- navigation ---------- */

  async open(): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes(`/api/${this.api}/screen`));
    await this.goto();
    await screen;
    this.fetched.clear();
    await expect(this.papersPanel.getByText('Loading…')).toHaveCount(0);
  }

  /** The value of a cycle's option (its label gains " (current)" while it is the current cycle). */
  async cycleValue(cycle: ExamCycleData): Promise<string> {
    const option = this.cycleSelect.locator('option', { hasText: new RegExp(`^${escape(cycleOptionLabel(cycle))}( \\(current\\))?$`) });
    await expect(option, `cycle ${cycle.name} must be offered`).toHaveCount(1);
    return (await option.getAttribute('value')) as string;
  }

  async showCycle(cycle: ExamCycleData): Promise<void> {
    const value = await this.cycleValue(cycle);
    if ((await this.cycleSelect.inputValue()) !== value) {
      const loaded = this.page.waitForResponse((r) => r.request().method() === 'GET' && new RegExp(`/api/${this.api}\\?`).test(r.url()));
      await this.cycleSelect.selectOption(value);
      await loaded;
      this.fetched.clear();
    }
    await expect(this.papersPanel.getByText('Loading…')).toHaveCount(0);
  }

  async openCycle(cycle: ExamCycleData): Promise<void> {
    await this.open();
    await this.showCycle(cycle);
  }

  /* ---------- papers ---------- */

  paperRow(qpCode: string): Locator {
    return this.paperRows.filter({ has: this.page.getByRole('cell', { name: qpCode, exact: true }) });
  }

  /** The Q.P. codes listed, top to bottom. */
  async listedCodes(): Promise<string[]> {
    return (await this.paperRows.locator('td:first-child').allTextContents()).map((t) => t.trim());
  }

  /** Clicks a paper and waits until its students are on the right (the first paper is chosen on arrival). */
  async choosePaper(qpCode: string): Promise<void> {
    const row = this.paperRow(qpCode);
    await expect(row, `${qpCode} must be listed`).toHaveCount(1);
    if ((await row.getAttribute('aria-selected')) !== 'true') {
      const loaded = this.fetched.has(qpCode)
        ? Promise.resolve()
        : this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes(`/api/${this.api}/students`) && r.url().includes(`qpCode=${encodeURIComponent(qpCode)}`));
      await row.click();
      await loaded;
    }
    this.fetched.add(qpCode);
    await expect(row).toHaveAttribute('aria-selected', 'true');
    await expect(this.panelTitle).toHaveText(new RegExp(` · ${escape(qpCode)}$`));
    await expect(this.panel.getByText('Loading…')).toHaveCount(0);
  }

  protected async download(button: Locator): Promise<Download> {
    const download = this.page.waitForEvent('download');
    await button.click();
    return download;
  }
}
