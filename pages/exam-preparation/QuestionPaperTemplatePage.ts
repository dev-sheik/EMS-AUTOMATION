import { Locator, Page, expect } from '@playwright/test';
import { ExamCycleData, cycleOptionLabel } from '../../test-data';
import { TemplatePart, partsTotal, templateColumns } from '../../test-data/exam-preparation/qp-template.data';
import { onceConfirm } from '../../utils/confirm';
import { readRows } from '../../utils/table';
import { BasePage } from '../BasePage';

const LETTERS = 'ABCDEFGHIJ';

/**
 * Question Paper Template (EP-16): the written papers of an exam cycle on the left, the chosen paper's layout (Standard,
 * Engineering Graphics or Custom parts), the mark entry columns it gives and each question's Bloom's level, CO and PO on
 * the right.
 */
export class QuestionPaperTemplatePage extends BasePage {
  readonly path = '/exam-preparation/qp-template';

  readonly cycleSelect: Locator;
  readonly searchBox: Locator;
  readonly paperRows: Locator;
  readonly status: Locator;
  readonly alert: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly standardButton: Locator;
  readonly layouts: Locator;
  readonly addPartButton: Locator;

  constructor(page: Page) {
    super(page);
    this.cycleSelect = page.locator('#qpt-cycle');
    this.searchBox = page.locator('#qpt-search');
    this.paperRows = page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Q.P. code', exact: true }) }).locator('tbody > tr');
    this.status = page.getByRole('status').filter({ hasText: /^(SAVED|EDITING)$/ });
    this.alert = page.getByRole('alert');
    this.saveButton = page.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = page.getByRole('button', { name: 'Cancel', exact: true });
    this.standardButton = page.getByRole('button', { name: 'Back to standard', exact: true });
    this.layouts = page.getByRole('radiogroup', { name: 'Layout', exact: true });
    this.addPartButton = page.getByRole('button', { name: 'Add part', exact: true });
  }

  /* ---------- papers ---------- */

  async openCycle(cycle: ExamCycleData): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/qp-templates/screen'));
    await this.goto();
    await screen;
    const value = await this.cycleSelect.locator('option', { hasText: cycleOptionLabel(cycle) }).first().getAttribute('value');
    expect(value, `${cycle.name} must be offered`).not.toBeNull();
    if ((await this.cycleSelect.inputValue()) !== value) {
      const loaded = this.page.waitForResponse((r) => r.url().includes('/api/qp-templates/screen'));
      await this.cycleSelect.selectOption(value as string);
      await loaded;
    }
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  paperRow(qpCode: string): Locator {
    return this.paperRows.filter({ has: this.page.getByRole('button', { name: qpCode, exact: true }) });
  }

  /** The Q.P. codes listed, top to bottom. */
  async listedCodes(): Promise<string[]> {
    return (await readRows(this.paperRows)).map((r) => r.cells[0] ?? '');
  }

  /** Clicks a paper (with unsaved edits the app asks first, so this does not wait for the paper to open). */
  async clickPaper(qpCode: string): Promise<void> {
    await this.paperRow(qpCode).getByRole('button', { name: qpCode, exact: true }).click();
  }

  async choosePaper(qpCode: string): Promise<void> {
    await this.clickPaper(qpCode);
    await expect(this.paperRow(qpCode)).toHaveAttribute('aria-current', 'true');
    await expect(this.layouts).toBeVisible();
  }

  /** The paper's line: which template it uses and "its total / what the paper is valued out of". */
  async expectListed(qpCode: string, layout: string | RegExp, total: number, valuedOutOf: number): Promise<void> {
    const cell = this.paperRow(qpCode).getByRole('cell').nth(2);
    await expect(cell).toContainText(layout);
    await expect(cell).toContainText(`${total} / ${valuedOutOf}`);
  }

  /* ---------- the layout ---------- */

  layout(name: 'Standard' | 'Engineering Graphics' | 'Custom'): Locator {
    return this.layouts.getByRole('radio', { name: new RegExp(`^${name}`) });
  }

  private partBox(i: number, what: 'questions' | 'answered' | 'mark each'): Locator {
    return this.page.getByLabel(`Part ${LETTERS[i]} ${what}`, { exact: true });
  }

  questionsBox(i: number): Locator {
    return this.partBox(i, 'questions');
  }

  markBox(i: number): Locator {
    return this.partBox(i, 'mark each');
  }

  /** The parts on the form, whatever the layout. */
  async shownParts(): Promise<TemplatePart[]> {
    const count = await this.page.getByLabel(/^Part [A-T] questions$/).count();
    const parts: TemplatePart[] = [];
    for (let i = 0; i < count; i++) {
      parts.push({
        count: Number(await this.questionsBox(i).inputValue()),
        answered: ((await this.partBox(i, 'answered').locator('option:checked').textContent()) ?? '') as TemplatePart['answered'],
        mark: Number(await this.markBox(i).inputValue()),
      });
    }
    return parts;
  }

  /** Types the parts of a Custom layout, adding and removing rows until there are as many as wanted. */
  async fillParts(parts: readonly TemplatePart[]): Promise<void> {
    const rows = this.page.getByLabel(/^Part [A-T] questions$/);
    while ((await rows.count()) < parts.length) await this.addPartButton.click();
    while ((await rows.count()) > parts.length) await this.page.getByRole('button', { name: /^Remove part [A-T]$/ }).last().click();
    for (const [i, p] of parts.entries()) {
      await this.questionsBox(i).fill(String(p.count));
      await this.partBox(i, 'answered').selectOption({ label: p.answered });
      await this.markBox(i).fill(String(p.mark));
    }
  }

  /** The parts, their total and the columns the mark entry screen gets from them. */
  async expectParts(parts: readonly TemplatePart[]): Promise<void> {
    // The number first: while one layout replaces another, a part just counted may be gone before its boxes are read.
    await expect(this.page.getByLabel(/^Part [A-T] questions$/)).toHaveCount(parts.length);
    await expect.poll(() => this.shownParts()).toEqual(parts);
    const table = this.page.getByRole('table').filter({ has: this.page.getByRole('columnheader', { name: 'Dummy Number', exact: true }) });
    const columns = templateColumns(parts);
    await expect(table.getByRole('columnheader')).toHaveText(['S.No.', 'Dummy Number', ...columns.map((c) => c.label), 'TOT']);
    await expect(table.getByRole('cell')).toHaveText(['Maximum', ...columns.map((c) => String(c.max)), String(partsTotal(parts))]);
  }

  /* ---------- Bloom's level, CO and PO of a question ---------- */

  async openMapping(): Promise<void> {
    await this.page.getByText(/^3 · Bloom/).click();
  }

  mapping(question: string): { btLevel: Locator; co: Locator; po: Locator } {
    const box = (what: string) => this.page.getByLabel(`${question} ${what}`, { exact: true });
    return { btLevel: box('BT level'), co: box('CO'), po: box('PO') };
  }

  /* ---------- saving ---------- */

  async save(): Promise<void> {
    const saved = this.page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/api/qp-templates'));
    await this.saveButton.click();
    const response = await saved;
    if (!response.ok()) throw new Error(`Saving the template was refused: ${await response.text()}`);
    await expect(this.status).toHaveText('SAVED');
  }

  /** Takes the saved template off, so the paper uses the standard one again. Returns what the app asked first. */
  async backToStandard(accept: boolean): Promise<string> {
    let asked = '';
    const answered = onceConfirm(this.page, (d) => {
      asked = d.message();
      return accept ? d.accept() : d.dismiss();
    });
    const removed = accept ? this.page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes('/api/qp-templates')) : Promise.resolve();
    await this.standardButton.click();
    await answered;
    await removed;
    return asked;
  }

  /** Clean-up: takes the paper's own template off when it has one. */
  async removeSavedTemplate(cycle: ExamCycleData, qpCode: string): Promise<void> {
    await this.openCycle(cycle);
    if ((await this.paperRow(qpCode).count()) === 0) return;
    await this.choosePaper(qpCode);
    await expect(this.saveButton).toBeVisible();
    if ((await this.standardButton.count()) > 0) await this.backToStandard(true);
  }
}
