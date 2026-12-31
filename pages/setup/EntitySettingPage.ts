import { expect, Locator, Page } from '@playwright/test';
import { type EntityList, type NameList, type YearList, entityList } from '../../test-data/setup/entity-setting.data';
import { onceConfirm } from '../../utils/confirm';
import { BasePage } from '../BasePage';
import type { EnsureResult } from './ProgrammesBranchesPage';

/**
 * Entity Setting (SU-17): the lists other screens choose from. Batches and regulations are years, boards and departments
 * are names. Every batch and regulation drop-down in the app (Programmes, Subjects, Students ...) is fed from here, so a
 * batch has to be listed here before it can be picked anywhere.
 */
export class EntitySettingPage extends BasePage {
  readonly path = '/setup/academic-masters';
  /** The box for a new entry: a year or a name, whichever the list on screen holds. */
  readonly newYear: Locator;
  readonly addButton: Locator;
  /** "E2E Department added." and the like. */
  readonly notice: Locator;
  readonly alert: Locator;
  /** The four lists on the left, and the entries of the chosen one on the right. */
  readonly listsTable: Locator;
  readonly entriesTable: Locator;
  /** The buttons of the line whose name is being changed. */
  readonly saveRenameButton: Locator;
  readonly cancelRenameButton: Locator;

  constructor(page: Page) {
    super(page);
    this.newYear = page.locator('#m-new');
    this.addButton = page.getByRole('button', { name: 'Add', exact: true });
    this.notice = page.getByRole('status');
    this.alert = page.getByRole('alert');
    this.listsTable = page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Entries', exact: true }) });
    this.entriesTable = page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Used by', exact: true }) });
    this.saveRenameButton = this.entriesTable.getByRole('button', { name: 'Save', exact: true });
    this.cancelRenameButton = this.entriesTable.getByRole('button', { name: 'Cancel', exact: true });
  }

  /** Opens the screen on one list. Waits for the lists to load so "No ... yet" is not read too early. */
  async open(list: EntityList): Promise<void> {
    await this.openToRead(list);
    await expect(this.newYear).toBeVisible();
  }

  /** The same for a user who may only read: there is no box for a new entry to wait for. */
  async openToRead(list: EntityList): Promise<void> {
    const loaded = this.page.waitForResponse((r) => r.url().includes('/api/masters') && r.request().method() === 'GET');
    await this.page.goto(`${this.path}?list=${list}`);
    await loaded;
    await expect(this.listRow(list)).toHaveAttribute('aria-current', 'true');
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  /* ---------- the lists and their entries ---------- */

  listRow(list: EntityList): Locator {
    return this.listsTable.getByRole('row').filter({ has: this.page.getByRole('button', { name: entityList(list).title, exact: true }) });
  }

  async choose(list: EntityList): Promise<void> {
    await this.listRow(list).getByRole('button').click();
    await expect(this.listRow(list)).toHaveAttribute('aria-current', 'true');
  }

  get entryRows(): Locator {
    return this.entriesTable.getByRole('row').filter({ has: this.page.getByRole('cell') });
  }

  /** The years or names as listed, from the top. */
  shownValues(): Promise<string[]> {
    return this.entriesTable.locator('tbody tr td:nth-child(2)').allInnerTexts();
  }

  /** The line of an entry, by its year or its name. */
  entry(value: string | number): Locator {
    return this.entryRows.filter({ has: this.page.getByRole('cell', { name: String(value), exact: true }) });
  }

  yearRow(year: number): Locator {
    return this.entry(year);
  }

  usedBy(value: string | number): Locator {
    return this.entry(value).getByRole('cell').nth(2);
  }

  deleteButton(value: string | number): Locator {
    return this.entry(value).getByRole('button', { name: 'Delete', exact: true });
  }

  /* ---------- adding, renaming, deleting ---------- */

  /** Types an entry and presses Add, then waits for the server's answer. Returns whether it was accepted. */
  async add(list: EntityList, value: string | number): Promise<boolean> {
    const answer = this.page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes(`/api/masters/${list}/`));
    await this.newYear.fill(String(value));
    await this.addButton.click();
    return (await answer).ok();
  }

  /** Opens the line of a name for renaming and returns its box. */
  async startRename(name: string): Promise<Locator> {
    await this.entry(name).getByRole('button', { name: 'Rename', exact: true }).click();
    const box = this.page.getByRole('textbox', { name: `New name for ${name}`, exact: true });
    await expect(box).toHaveValue(name);
    return box;
  }

  /** Saves the name typed in the open box and waits for the server's answer. Returns whether it was accepted. */
  async saveRename(list: NameList): Promise<boolean> {
    const answer = this.page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes(`/api/masters/${list}/names/`));
    await this.saveRenameButton.click();
    return (await answer).ok();
  }

  /**
   * Presses Delete and answers the question; returns how it was worded. This screen still asks in the browser's own window,
   * where every other one has the app's dialog, so both are listened for.
   */
  async askDelete(value: string | number, answer: 'accept' | 'dismiss'): Promise<string> {
    let asked = '';
    const own = (dialog: { message(): string; accept(): Promise<void>; dismiss(): Promise<void> }) => {
      asked = dialog.message();
      return dialog[answer]();
    };
    this.page.once('dialog', own);
    try {
      await this.deleteButton(value).click();
      if (asked === '') await onceConfirm(this.page, own);
    } finally {
      this.page.off('dialog', own);
    }
    return asked;
  }

  /** Deletes an entry and waits until the server has done it. */
  async deleteEntry(list: EntityList, value: string | number): Promise<string> {
    const answer = this.page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes(`/api/masters/${list}/`));
    const asked = await this.askDelete(value, 'accept');
    expect((await answer).ok(), `${value} must be deleted`).toBe(true);
    await expect(this.entry(value)).toHaveCount(0);
    return asked;
  }

  /** Clears a temporary entry an earlier run may have left behind. Never touches one that is in use. */
  async removeIfPresent(list: EntityList, ...values: readonly (string | number)[]): Promise<void> {
    await this.open(list);
    for (const value of values) if ((await this.entry(value).count()) > 0) await this.deleteEntry(list, value);
  }

  /* ---------- ensure ---------- */

  /** Makes sure the year is on the list (batch or regulation): verified when there, otherwise added through the form. */
  async ensureYear(list: YearList, year: number): Promise<EnsureResult> {
    await this.open(list);
    if ((await this.yearRow(year).count()) > 0) return 'verified';
    // Wait for the server's answer: reopening straight after the click cancels the request before it is sent.
    const added = await this.add(list, year);
    if (!added) throw new Error(`Adding ${year} to the list of ${list} was refused: ${(await this.alert.allInnerTexts()).join(' ')}`);
    await this.open(list);
    await expect(this.yearRow(year)).toHaveCount(1);
    return 'created';
  }
}
