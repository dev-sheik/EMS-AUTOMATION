import { Locator, Page, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import type { EnsureResult } from './ProgrammesBranchesPage';
import { onceConfirm } from '../../utils/confirm';
import { INTERNAL_TESTS, INTERNAL_TEST_LEVEL, InternalTestData, PAPER_KINDS } from '../../test-data/setup/internal-test-settings.data';

const text = (n: number | null): string => (n === null ? '' : String(n));

/**
 * Internal Test Settings (SU-15): the internal tests of a programme category on the left (code, name and ticks for
 * Mark / TQA / ATT); on the right the test's components, its maximum marks per kind of paper, attendance and general
 * information.
 */
export class InternalTestSettingsPage extends BasePage {
  readonly path = '/setup/internal-test-settings';

  readonly levelSelect: Locator;
  readonly newButton: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly deleteButton: Locator;
  readonly status: Locator;
  readonly alert: Locator;
  readonly listTable: Locator;

  readonly code: Locator;
  readonly name: Locator;
  readonly hasMark: Locator;
  readonly hasTqa: Locator;
  readonly hasAttendance: Locator;
  readonly closureDate: Locator;
  readonly prescribedHours: Locator;
  readonly generalCode: Locator;
  readonly generalName: Locator;

  constructor(page: Page) {
    super(page);
    this.levelSelect = page.locator('#it-level');
    this.newButton = page.getByRole('button', { name: 'New test', exact: true });
    this.saveButton = page.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = page.getByRole('button', { name: 'Cancel', exact: true });
    this.deleteButton = page.getByRole('button', { name: 'Delete', exact: true });
    this.status = page.getByRole('status');
    this.alert = page.getByRole('alert');
    this.listTable = page.getByRole('complementary', { name: 'Internal tests', exact: true }).getByRole('table');

    this.code = page.locator('#it-code');
    this.name = page.locator('#it-name');
    // The component boxes are labelled by their text only ("Mark", "TQA", "Attendance").
    const components = page.getByRole('group', { name: 'Components', exact: true });
    this.hasMark = components.getByRole('checkbox', { name: 'Mark', exact: true });
    this.hasTqa = components.getByRole('checkbox', { name: 'TQA', exact: true });
    this.hasAttendance = components.getByRole('checkbox', { name: 'Attendance', exact: true });
    this.closureDate = page.locator('#it-closure');
    this.prescribedHours = page.locator('#it-hours');
    this.generalCode = page.locator('#it-gcode');
    this.generalName = page.locator('#it-gname');
  }

  /* ---------- navigation ---------- */

  async open(): Promise<void> {
    const loaded = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/internal-tests/screen'));
    await this.goto();
    await loaded;
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
    await this.showLevel();
  }

  /** The batch's programme category (the drop-down starts on the first category, which may be another one). */
  async showLevel(): Promise<void> {
    const option = this.levelSelect.locator('option', { hasText: INTERNAL_TEST_LEVEL });
    await expect(option, `programme category ${INTERNAL_TEST_LEVEL} must be offered`).toHaveCount(1);
    const value = (await option.getAttribute('value')) as string;
    if ((await this.levelSelect.inputValue()) !== value) await this.levelSelect.selectOption(value);
    await expect(this.newButton).toBeVisible();
  }

  /* ---------- the list ---------- */

  testButton(code: string): Locator {
    return this.listTable.getByRole('button', { name: code, exact: true });
  }

  /** The list row of a test. */
  row(code: string): Locator {
    return this.listTable.getByRole('row').filter({ has: this.page.getByRole('button', { name: code, exact: true }) });
  }

  async select(code: string): Promise<void> {
    await this.testButton(code).click();
    await expect(this.row(code)).toHaveAttribute('aria-current', 'true');
    await expect(this.code).toHaveValue(code);
  }

  async startNew(): Promise<void> {
    await this.newButton.click();
    await expect(this.code).toHaveValue('');
  }

  /** Code, name, then a tick (✓) or nothing under Mark, TQA and ATT. */
  async expectListRow(t: InternalTestData): Promise<void> {
    const cells = this.row(t.code).getByRole('cell');
    await expect(this.row(t.code)).toHaveCount(1);
    await expect(cells.nth(1)).toHaveText(t.name);
    await expect(cells.nth(2)).toHaveText(t.hasMark ? '✓' : '');
    await expect(cells.nth(3)).toHaveText(t.hasTqa ? '✓' : '');
    await expect(cells.nth(4)).toHaveText(t.hasAttendance ? '✓' : '');
  }

  /* ---------- the form ---------- */

  testMax(kind: string): Locator {
    return this.page.getByRole('spinbutton', { name: `${kind} maximum test mark`, exact: true });
  }

  tqaMax(kind: string): Locator {
    return this.page.getByRole('spinbutton', { name: `${kind} maximum TQA mark`, exact: true });
  }

  hoursPerMark(kind: string): Locator {
    return this.page.getByRole('spinbutton', { name: `${kind} maximum hours per mark`, exact: true });
  }

  /**
   * Fills the form. The components are set first: the mark boxes of a component that is not ticked are disabled, and
   * so are the attendance boxes without Attendance; a disabled box is left alone (its value is kept as it was).
   */
  async fillForm(t: InternalTestData): Promise<void> {
    await this.code.fill(t.code);
    await this.name.fill(t.name);
    await this.hasMark.setChecked(t.hasMark);
    await this.hasTqa.setChecked(t.hasTqa);
    await this.hasAttendance.setChecked(t.hasAttendance);
    for (const k of PAPER_KINDS) {
      if (t.hasMark) await this.testMax(k.label).fill(text(t[k.key].test));
      if (t.hasTqa) await this.tqaMax(k.label).fill(text(t[k.key].tqa));
      await this.hoursPerMark(k.label).fill(text(t[k.key].hoursPerMark));
    }
    if (t.hasAttendance) {
      await this.closureDate.fill(t.closureDate);
      await this.prescribedHours.fill(text(t.prescribedHours));
    }
    await this.generalCode.fill(t.generalCode);
    await this.generalName.fill(t.generalName);
  }

  async expectForm(t: InternalTestData): Promise<void> {
    await expect(this.code).toHaveValue(t.code);
    await expect(this.name).toHaveValue(t.name);
    await expect(this.hasMark).toBeChecked({ checked: t.hasMark });
    await expect(this.hasTqa).toBeChecked({ checked: t.hasTqa });
    await expect(this.hasAttendance).toBeChecked({ checked: t.hasAttendance });
    for (const k of PAPER_KINDS) {
      if (t.hasMark) await expect(this.testMax(k.label), `${k.label} test mark`).toHaveValue(text(t[k.key].test));
      if (t.hasTqa) await expect(this.tqaMax(k.label), `${k.label} TQA mark`).toHaveValue(text(t[k.key].tqa));
      await expect(this.hoursPerMark(k.label), `${k.label} hours per mark`).toHaveValue(text(t[k.key].hoursPerMark));
      await expect(this.testMax(k.label)).toBeEnabled({ enabled: t.hasMark });
      await expect(this.tqaMax(k.label)).toBeEnabled({ enabled: t.hasTqa });
    }
    if (t.hasAttendance) {
      await expect(this.closureDate).toHaveValue(t.closureDate);
      await expect(this.prescribedHours).toHaveValue(text(t.prescribedHours));
    }
    await expect(this.closureDate).toBeEnabled({ enabled: t.hasAttendance });
    await expect(this.prescribedHours).toBeEnabled({ enabled: t.hasAttendance });
    await expect(this.generalCode).toHaveValue(t.generalCode);
    await expect(this.generalName).toHaveValue(t.generalName);
  }

  /* ---------- actions ---------- */

  async save(): Promise<void> {
    await this.saveButton.click();
    await expect(this.status, `Save failed: ${await this.alert.allTextContents()}`).toHaveText('SAVED');
  }

  async deleteSelected(): Promise<void> {
    const accepted = onceConfirm(this.page, (dialog) => dialog.accept());
    await this.deleteButton.click();
    await accepted;
  }

  async removeIfPresent(code: string): Promise<void> {
    await this.open();
    if ((await this.row(code).count()) === 0) return;
    await this.select(code);
    await this.deleteSelected();
    await expect(this.row(code)).toHaveCount(0);
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  async ensureTest(t: InternalTestData): Promise<EnsureResult> {
    await this.open();
    if (await this.row(t.code).count()) {
      await this.expectListRow(t);
      await this.select(t.code);
      await this.expectForm(t);
      return 'verified';
    }

    await this.startNew();
    await this.fillForm(t);
    await this.save();
    await this.open();
    await this.expectListRow(t);
    await this.select(t.code);
    await this.expectForm(t);
    return 'created';
  }

  async ensureAll(): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const t of INTERNAL_TESTS) result[t.code] = await this.ensureTest(t);
    return result;
  }
}
