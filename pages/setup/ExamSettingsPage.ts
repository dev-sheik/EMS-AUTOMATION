import { Locator, Page, expect } from '@playwright/test';
import { EXAM_CYCLES, EXAM_SETTINGS, ExamCycleData } from '../../test-data';
import type { EnsureResult } from './ProgrammesBranchesPage';
import { SettingsScreenPage } from './SettingsScreenPage';

export const CYCLES_GROUP = 'Exam cycles';

/** Exam Settings (SU-13): the exam cycles, plus form groups for registration, timetable, precision and more. */
export class ExamSettingsPage extends SettingsScreenPage {
  readonly path = '/setup/exam-settings';
  protected readonly firstGroup = CYCLES_GROUP;
  protected readonly screenApi = '/api/settings/exam';

  readonly cycleYear: Locator;
  readonly cycleSemester: Locator;
  readonly cycleTerm: Locator;
  readonly cycleName: Locator;
  readonly makeCurrentBox: Locator;
  readonly addCycleButton: Locator;

  constructor(page: Page) {
    super(page);
    this.cycleYear = page.locator('#c-year');
    this.cycleSemester = page.locator('#c-sem');
    this.cycleTerm = page.locator('#c-term');
    this.cycleName = page.locator('#c-name');
    this.makeCurrentBox = page.getByLabel('Make it the current cycle');
    this.addCycleButton = page.getByRole('button', { name: 'Add cycle' });
  }

  /* ---------- exam cycles ---------- */

  /** The table row of a cycle, found by its name (the table is the first one on the screen). */
  cycleRow(c: Pick<ExamCycleData, 'name'>): Locator {
    return this.page.getByRole('row').filter({ has: this.page.getByRole('cell', { name: c.name, exact: true }) });
  }

  get currentCycleRows(): Locator {
    return this.page.getByRole('row').filter({ has: this.page.getByText('Current', { exact: true }) });
  }

  /**
   * The cycle's year, semester and term. Which cycle is current moves on as the batch goes through its semesters, so it
   * is checked only when `current` is given.
   */
  async expectCycleRow(c: ExamCycleData, current?: boolean): Promise<void> {
    const row = this.cycleRow(c);
    await expect(row, c.name).toHaveCount(1);
    const cells = row.getByRole('cell');
    await expect(cells.nth(0)).toHaveText(String(c.year));
    await expect(cells.nth(1)).toHaveText(c.semester);
    await expect(cells.nth(2)).toHaveText(c.term);
    if (current !== undefined) await expect(cells.nth(4)).toHaveText(current ? 'Current' : 'Make current');
  }

  /** The name of the cycle that is current now (exactly one must be). */
  async currentCycleName(): Promise<string> {
    await expect(this.currentCycleRows).toHaveCount(1);
    return ((await this.currentCycleRows.getByRole('cell').nth(3).textContent()) ?? '').trim();
  }

  /** Makes this cycle current, unless it already is. */
  async ensureCurrent(c: Pick<ExamCycleData, 'name'>): Promise<void> {
    await this.openFresh(CYCLES_GROUP);
    if (await this.cycleRow(c).getByRole('button', { name: 'Make current' }).count()) await this.makeCurrent(c);
    await expect(this.cycleRow(c).getByRole('cell').nth(4)).toHaveText('Current');
  }

  async fillCycle(c: Pick<ExamCycleData, 'year' | 'semester' | 'term' | 'name'>, makeCurrent: boolean): Promise<void> {
    await this.cycleYear.fill(String(c.year));
    await this.cycleSemester.selectOption({ label: c.semester });
    await this.cycleTerm.selectOption({ label: c.term });
    await this.cycleName.fill(c.name);
    await this.makeCurrentBox.setChecked(makeCurrent);
  }

  async makeCurrent(c: Pick<ExamCycleData, 'name'>): Promise<void> {
    await this.cycleRow(c).getByRole('button', { name: 'Make current' }).click();
    await expect(this.cycleRow(c).getByRole('cell').nth(4)).toHaveText('Current');
  }

  /** The cycle is in the table; if not it is added (the current one is made current when it is added). */
  async ensureCycle(c: ExamCycleData): Promise<EnsureResult> {
    await this.openFresh(CYCLES_GROUP);
    if (await this.cycleRow(c).count()) {
      await this.expectCycleRow(c);
      return 'verified';
    }

    // Only the first semester's cycle is made current when added: on a fresh system the batch starts there.
    await this.fillCycle(c, c.current);
    await this.addCycleButton.click();
    await expect(this.cycleRow(c), `Adding ${c.name} failed: ${await this.alert.allTextContents()}`).toHaveCount(1);
    await this.openFresh(CYCLES_GROUP);
    await this.expectCycleRow(c, c.current ? true : undefined);
    return 'created';
  }

  async ensureAll(): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const c of EXAM_CYCLES) result[c.name] = await this.ensureCycle(c);
    for (const data of EXAM_SETTINGS) result[data.group] = await this.ensureGroup(data);
    return result;
  }
}
