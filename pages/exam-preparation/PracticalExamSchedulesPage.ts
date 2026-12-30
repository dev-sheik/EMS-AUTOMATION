import { Download, Locator, Page, expect } from '@playwright/test';
import { ExamCycleData, StaffData, SubjectData, cycleOptionLabel } from '../../test-data';
import {
  PRACTICAL_COLUMNS,
  PRACTICAL_TEMP_MARK,
  PRACTICAL_TEXT,
  PracticalSittingData,
  practicalCells,
} from '../../test-data/exam-preparation/practical-schedules.data';
import { PrintedSheet, capturePrintedSheets } from '../../utils/print';
import { BasePage } from '../BasePage';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cyclePattern = (cycle: ExamCycleData) => new RegExp(`^${escape(cycleOptionLabel(cycle))}( \\(current\\))?$`);
/** A staff option reads "<name>, <designation>". */
const staffPattern = (s: StaffData) => new RegExp(`^${escape(s.name)}(, |$)`);
/** A course option reads "<code> · <name>" (plus " (<branch>)" when no department is chosen). */
const coursePattern = (s: SubjectData) => new RegExp(`^${escape(s.code)} · `);

/**
 * Practical Exam Schedules (EP-10): the sittings of an exam cycle's practical courses in one list, with filters
 * (cycle, batch, programme / branch, course, section) above it. New and a click on a line open the sitting in a modal
 * dialog (New sitting / Edit sitting) with Remove, Cancel and Save at the bottom.
 */
export class PracticalExamSchedulesPage extends BasePage {
  readonly path = '/exam-preparation/practical-schedules';

  // The list and its filters.
  readonly cycleSelect: Locator;
  readonly batchFilter: Locator;
  readonly branchFilter: Locator;
  readonly courseFilter: Locator;
  readonly sectionFilter: Locator;
  readonly newButton: Locator;
  readonly coverSheetsButton: Locator;
  readonly table: Locator;
  readonly rows: Locator;

  // The sitting dialog.
  readonly dialog: Locator;
  readonly dialogTitle: Locator;
  readonly departmentSelect: Locator;
  readonly batchSelect: Locator;
  readonly courseSelect: Locator;
  readonly sectionInput: Locator;
  readonly dateInput: Locator;
  readonly sessionSelect: Locator;
  readonly fromInput: Locator;
  readonly toInput: Locator;
  readonly venueInput: Locator;
  readonly regFromInput: Locator;
  readonly regToInput: Locator;
  readonly internalSelect: Locator;
  readonly externalSelect: Locator;
  readonly strengthInput: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly closeButton: Locator;
  readonly removeButton: Locator;
  /** The box of refusals that belong to no field. */
  readonly serverRefusal: Locator;

  constructor(page: Page) {
    super(page);
    this.cycleSelect = page.locator('#pr-cycle');
    this.batchFilter = page.locator('#pr-batch');
    this.branchFilter = page.locator('#pr-branch');
    this.courseFilter = page.locator('#pr-course');
    this.sectionFilter = page.locator('#pr-section');
    const list = page.getByRole('region', { name: 'Practical exam schedule' });
    this.newButton = list.getByRole('button', { name: 'New', exact: true });
    this.coverSheetsButton = list.getByRole('button', { name: /^Cover sheets \(\d+\)$/ });
    this.table = list.getByRole('table');
    this.rows = this.table.locator('tbody tr');

    this.dialog = page.locator('dialog[open]').filter({ has: page.locator('#pr-f-course') });
    this.dialogTitle = this.dialog.getByText(/^(New|Edit) sitting$/);
    this.departmentSelect = page.locator('#pr-f-branch');
    this.batchSelect = page.locator('#pr-f-batch');
    this.courseSelect = page.locator('#pr-f-course');
    this.sectionInput = page.locator('#pr-f-section');
    this.dateInput = page.locator('#pr-f-date');
    this.sessionSelect = page.locator('#pr-f-session');
    this.fromInput = page.locator('#pr-f-from');
    this.toInput = page.locator('#pr-f-to');
    this.venueInput = page.locator('#pr-f-venue');
    this.regFromInput = page.locator('#pr-f-regfrom');
    this.regToInput = page.locator('#pr-f-regto');
    this.internalSelect = page.locator('#pr-f-internal');
    this.externalSelect = page.locator('#pr-f-external');
    this.strengthInput = page.locator('#pr-f-strength');
    this.saveButton = this.dialog.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = this.dialog.getByRole('button', { name: 'Cancel', exact: true });
    this.closeButton = this.dialog.getByRole('button', { name: 'Close', exact: true });
    this.removeButton = this.dialog.getByRole('button', { name: 'Remove', exact: true });
    this.serverRefusal = this.dialog.getByRole('alert').filter({ hasText: PRACTICAL_TEXT.serverRefusal });
  }

  /** The cycle the screen opened on (the current one): its sittings came with the screen itself. */
  private openedCycle = '';

  /** Opens the screen fresh (no filters left from an earlier test) and waits for its data. */
  async open(): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/practical-schedules/screen'));
    await this.goto();
    this.openedCycle = String(((await (await screen).json()) as { cycleId: number | null }).cycleId);
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  /** Shows a cycle's sittings (the screen starts on the current cycle; another is fetched when chosen). Needs `open()` first. */
  async showCycle(cycle: ExamCycleData): Promise<void> {
    const option = this.cycleSelect.locator('option', { hasText: cyclePattern(cycle) });
    await expect(option).toHaveCount(1);
    const value = (await option.getAttribute('value')) ?? '';
    if ((await this.cycleSelect.inputValue()) !== value) {
      // The opening cycle is never fetched again.
      const loaded = value === this.openedCycle ? undefined : this.page.waitForResponse((r) => r.request().method() === 'GET' && /\/api\/practical-schedules\?/.test(r.url()));
      await this.cycleSelect.selectOption(value);
      await loaded;
    }
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  /** Reloads the screen on a cycle: what a test sees here is what was saved. */
  async openCycle(cycle: ExamCycleData): Promise<void> {
    await this.open();
    await this.showCycle(cycle);
  }

  /** Is the cycle there and does it offer the course (students registered for it on the nominal roll)? */
  async offersCourse(cycle: ExamCycleData, course: SubjectData): Promise<boolean> {
    await this.open();
    if ((await this.cycleSelect.locator('option', { hasText: cyclePattern(cycle) }).count()) !== 1) return false;
    await this.showCycle(cycle);
    return (await this.courseFilter.locator('option', { hasText: coursePattern(course) }).count()) === 1;
  }

  /** Selects the one option whose text matches (labels carry extras such as the designation or the branch). */
  private async choose(select: Locator, text: RegExp): Promise<void> {
    const option = select.locator('option', { hasText: text });
    await expect(option).toHaveCount(1);
    await select.selectOption((await option.getAttribute('value')) ?? '');
  }

  /* ---------- the list ---------- */

  /** The line of a sitting, found by its venue (every temporary sitting has its own). */
  rowOf(venue: string): Locator {
    return this.rows.filter({ has: this.page.getByRole('cell', { name: venue, exact: true }) });
  }

  async filterBy(f: { batch?: number; branch?: string; course?: SubjectData }): Promise<void> {
    if (f.batch !== undefined) await this.batchFilter.selectOption(String(f.batch));
    if (f.branch !== undefined) await this.choose(this.branchFilter, new RegExp(`^${escape(f.branch)}$`));
    if (f.course !== undefined) await this.choose(this.courseFilter, coursePattern(f.course));
  }

  async expectRow(s: PracticalSittingData): Promise<void> {
    const row = this.rowOf(s.venue);
    await expect(row).toHaveCount(1);
    for (const [column, text] of Object.entries(practicalCells(s))) {
      const index = PRACTICAL_COLUMNS.indexOf(column as (typeof PRACTICAL_COLUMNS)[number]);
      await expect(row.getByRole('cell').nth(index), column).toHaveText(text);
    }
  }

  /** No temporary sitting is listed for the cycle (letter case ignored, as the app compares venues). */
  get temporaryRows(): Locator {
    return this.rows.filter({ hasText: new RegExp(escape(PRACTICAL_TEMP_MARK), 'i') });
  }

  /* ---------- the sitting dialog ---------- */

  /** Prints the cover sheet of every sitting listed. */
  async printCovers(): Promise<PrintedSheet[]> {
    return capturePrintedSheets(this.page, () => this.coverSheetsButton.click());
  }

  async exportReport(): Promise<Download> {
    const download = this.page.waitForEvent('download');
    await this.page.getByRole('button', { name: 'Consolidated report (Excel)', exact: true }).click();
    return download;
  }

  async startNew(): Promise<void> {
    await this.newButton.click();
    await expect(this.dialogTitle).toHaveText('New sitting');
  }

  async startEdit(venue: string): Promise<void> {
    await this.rowOf(venue).click();
    await expect(this.dialogTitle).toHaveText('Edit sitting');
  }

  /** Batch first (a course of another batch is cleared), then department, then the course it narrows to. */
  async fillForm(s: PracticalSittingData): Promise<void> {
    await this.batchSelect.selectOption(String(s.batchYear));
    await this.choose(this.departmentSelect, new RegExp(`^${escape(s.branch)}$`));
    await this.choose(this.courseSelect, coursePattern(s.subject));
    await this.sectionInput.fill(s.section);
    await this.dateInput.fill(s.examDate);
    await this.sessionSelect.selectOption(s.session);
    await this.fromInput.fill(s.fromTime);
    await this.toInput.fill(s.toTime);
    await this.venueInput.fill(s.venue);
    await this.regFromInput.fill(s.regFrom);
    await this.regToInput.fill(s.regTo);
    await this.chooseStaff(this.internalSelect, s.internal);
    await this.chooseStaff(this.externalSelect, s.external);
  }

  async chooseStaff(select: Locator, person: StaffData | null): Promise<void> {
    if (person === null) await select.selectOption('');
    else await this.choose(select, staffPattern(person));
  }

  async expectForm(s: PracticalSittingData): Promise<void> {
    await expect(this.courseSelect.locator('option:checked')).toHaveText(coursePattern(s.subject));
    await expect(this.batchSelect).toHaveValue(String(s.batchYear));
    await expect(this.sectionInput).toHaveValue(s.section);
    await expect(this.dateInput).toHaveValue(s.examDate);
    await expect(this.sessionSelect).toHaveValue(s.session);
    await expect(this.fromInput).toHaveValue(s.fromTime);
    await expect(this.toInput).toHaveValue(s.toTime);
    await expect(this.venueInput).toHaveValue(s.venue);
    await expect(this.regFromInput).toHaveValue(s.regFrom);
    await expect(this.regToInput).toHaveValue(s.regTo);
    await expect(this.internalSelect.locator('option:checked')).toHaveText(s.internal ? staffPattern(s.internal) : 'None');
    await expect(this.externalSelect.locator('option:checked')).toHaveText(s.external ? staffPattern(s.external) : 'None');
    await expect(this.strengthInput).toHaveValue(String(s.strength));
  }

  /** The people a staff list offers, by name (the designation after the comma dropped; "None" left out). */
  async staffOffered(select: Locator): Promise<string[]> {
    const texts = await select.locator('option').allTextContents();
    return texts.filter((t) => t !== 'None').map((t) => t.split(', ')[0] ?? t);
  }

  /** Save, and the dialog closes: the sitting was accepted. */
  async save(): Promise<void> {
    await this.saveButton.click();
    await expect(this.dialog).toHaveCount(0);
  }

  /** Adds a sitting on the cycle shown and checks its line. */
  async add(s: PracticalSittingData): Promise<void> {
    await this.startNew();
    await this.fillForm(s);
    await expect(this.strengthInput).toHaveValue(String(s.strength));
    await this.save();
    await this.expectRow(s);
  }

  /**
   * Remove from the open sitting, answering the app's own prompt. The sitting dialog is a modal <dialog> and the prompt
   * is not, so the prompt opens BEHIND it and cannot be clicked (app finding, 2026-12-24): a user has to close the
   * sitting (Esc) to reach it. `answerable` says whether it could be answered straight away; the removal goes on either way
   * so clean-up always works.
   */
  async removeOpen(accept: boolean): Promise<{ prompt: string; answerable: boolean }> {
    const confirm = this.page.getByRole('alertdialog', { name: 'Confirm' });
    await this.removeButton.click();
    await expect(confirm).toBeVisible();
    const prompt = (await confirm.locator('p').first().textContent()) ?? '';
    expect(prompt).toBe(PRACTICAL_TEXT.removePrompt);
    const cancel = confirm.getByRole('button', { name: 'Cancel' });
    const answerable = await cancel.click({ trial: true, timeout: 2_000 }).then(() => true, () => false);
    if (!answerable) await this.page.keyboard.press('Escape');
    await (accept ? confirm.getByRole('button').last() : cancel).click();
    await expect(confirm).toHaveCount(0);
    return { prompt, answerable };
  }

  /** Closes the sitting dialog with Cancel if it is still open (after a declined remove it may or may not be). */
  async closeIfOpen(): Promise<void> {
    if ((await this.dialog.count()) > 0) await this.cancelButton.click();
    await expect(this.dialog).toHaveCount(0);
  }

  /** Removes every temporary sitting (venue starting with the mark) of the cycle; nothing happens without the cycle. */
  async removeStrays(cycle: ExamCycleData): Promise<void> {
    await this.open();
    if ((await this.cycleSelect.locator('option', { hasText: cyclePattern(cycle) }).count()) !== 1) return;
    await this.showCycle(cycle);
    for (let left = await this.temporaryRows.count(); left > 0; left -= 1) {
      await this.temporaryRows.first().click();
      await expect(this.dialogTitle).toHaveText('Edit sitting');
      await this.removeOpen(true);
      await expect(this.dialog).toHaveCount(0);
      await expect(this.temporaryRows).toHaveCount(left - 1);
    }
  }
}
