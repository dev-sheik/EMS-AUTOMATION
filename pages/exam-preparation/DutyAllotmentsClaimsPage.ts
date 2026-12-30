import { Download, Locator, Page, expect } from '@playwright/test';
import { ExamCycleData, cycleOptionLabel } from '../../test-data';
import {
  DUTY_TEXT,
  DutyData,
  RATE_COLUMN,
  RateAmounts,
  RateField,
  SESSION_SHOWN,
  SPEC_RATES,
  editableFields,
  rateOf,
  shownDate,
  staffOptionLabel,
  subjectOptionLabel,
} from '../../test-data/exam-preparation/duty-allotments.data';
import type { StaffData } from '../../test-data/setup/staff.data';
import { onceConfirm } from '../../utils/confirm';
import { BasePage } from '../BasePage';
import type { EnsureResult } from '../setup/ProgrammesBranchesPage';
import { InstitutionSettingsPage } from '../setup/InstitutionSettingsPage';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** One printed claim sheet: the person's name and the cell texts of every table row (lines, Total, Amount payable). */
export interface PrintedClaimSheet {
  name: string;
  rows: string[][];
}

/**
 * Duty Allotments and Claims (EP-11): filters on top (exam cycle, from / to date, duty, staff kind, name), three views
 * (Duties, Claims, Abstract). In Duties the list is on the left and the form ("New duty" / "Duty") on the right. Claims
 * are worked out from the allotments shown and the remuneration rates; one claim sheet per person can be printed.
 */
export class DutyAllotmentsClaimsPage extends BasePage {
  readonly path = '/exam-preparation/duty-allotments';

  readonly cycleSelect: Locator;
  readonly fromFilter: Locator;
  readonly toFilter: Locator;
  readonly nameFilter: Locator;

  readonly duties: Locator;
  readonly dutyRows: Locator;
  readonly form: Locator;
  readonly newButton: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly deleteButton: Locator;
  readonly status: Locator;
  readonly errorBox: Locator;

  readonly staffSelect: Locator;
  readonly dutySelect: Locator;
  readonly dateInput: Locator;
  readonly lastDayInput: Locator;
  readonly sessionSelect: Locator;
  readonly hallSelect: Locator;
  readonly subjectSelect: Locator;
  readonly quantityInput: Locator;

  readonly claims: Locator;
  readonly claimRows: Locator;
  readonly missingRateWarning: Locator;
  readonly printButton: Locator;

  constructor(page: Page) {
    super(page);
    this.cycleSelect = page.locator('#du-cycle');
    this.fromFilter = page.locator('#du-from');
    this.toFilter = page.locator('#du-to');
    this.nameFilter = page.locator('#du-search');

    this.duties = page.getByRole('region', { name: 'Duties', exact: true });
    this.dutyRows = this.duties.locator('tbody tr');
    this.form = page.getByRole('region', { name: 'Duty', exact: true });
    this.newButton = this.form.getByRole('button', { name: 'New', exact: true });
    this.saveButton = this.form.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = this.form.getByRole('button', { name: 'Cancel', exact: true });
    this.deleteButton = this.form.getByRole('button', { name: 'Delete', exact: true });
    this.status = this.form.getByRole('status');
    this.errorBox = page.getByRole('alert').filter({ hasText: 'That could not be done.' });

    this.staffSelect = page.locator('#du-f-staff');
    this.dutySelect = page.locator('#du-f-duty');
    this.dateInput = page.locator('#du-f-date');
    this.lastDayInput = page.locator('#du-f-last');
    this.sessionSelect = page.locator('#du-f-session');
    this.hallSelect = page.locator('#du-f-hall');
    this.subjectSelect = page.locator('#du-f-subject');
    this.quantityInput = page.locator('#du-f-qty');

    this.claims = page.getByRole('region', { name: 'Claims', exact: true });
    this.claimRows = this.claims.locator('tbody tr');
    this.missingRateWarning = this.claims.getByRole('alert').filter({ hasText: 'Rate not set for' });
    this.printButton = this.claims.getByRole('button', { name: /^Print claim sheets/ });
  }

  /* ---------- screen, cycle, filters, views ---------- */

  /** A fresh load (clears every filter and view left by an earlier test); waits for the screen's data. */
  async open(): Promise<void> {
    const loaded = this.page.waitForResponse((r) => r.url().includes('/api/duty-allotments/screen') && r.request().method() === 'GET');
    await this.goto();
    await loaded;
    await expect(this.cycleSelect.locator('option').first()).toBeAttached();
  }

  /** The value of a cycle's option (its label gains " (current)" while it is the current cycle). */
  async cycleValue(cycle: ExamCycleData): Promise<string> {
    const option = this.cycleSelect.locator('option', { hasText: new RegExp(`^${escape(cycleOptionLabel(cycle))}( \\(current\\))?$`) });
    await expect(option, `cycle ${cycle.name} must be offered`).toHaveCount(1);
    return (await option.getAttribute('value')) ?? '';
  }

  /** Chooses the cycle; any other than the one the screen opened on is one more call, waited for. */
  async showCycle(cycle: ExamCycleData): Promise<void> {
    const value = await this.cycleValue(cycle);
    if ((await this.cycleSelect.inputValue()) === value) return;
    const loaded = this.page.waitForResponse((r) => /\/api\/duty-allotments\?/.test(r.url()) && r.request().method() === 'GET');
    await this.cycleSelect.selectOption(value);
    await loaded;
  }

  async filterDates(from: string, to: string): Promise<void> {
    await this.fromFilter.fill(from);
    await this.toFilter.fill(to);
  }

  /** Fresh load, the cycle, and the date window. */
  async openWindow(cycle: ExamCycleData, from: string, to: string): Promise<void> {
    await this.open();
    await this.showCycle(cycle);
    await this.filterDates(from, to);
  }

  async showView(view: 'Duties' | 'Claims' | 'Abstract'): Promise<void> {
    const tab = this.page.getByRole('button', { name: view, exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-pressed', 'true');
  }

  /* ---------- the list ---------- */

  private cell(text: string): Locator {
    return this.page.getByRole('cell', { name: text, exact: true });
  }

  /** The list rows of one person on one date and session (built from page-wide cells: trap 2). */
  rowsAt(staff: StaffData, date: string, session: DutyData['session']): Locator {
    return this.dutyRows.filter({ has: this.cell(staff.name) }).filter({ has: this.cell(shownDate(date)) }).filter({ has: this.cell(SESSION_SHOWN[session]) });
  }

  /** The list row of one duty. */
  rowOf(d: DutyData): Locator {
    return this.rowsAt(d.staff, d.date, d.session).filter({ has: this.cell(d.duty) });
  }

  /** The rows of one person, whatever the date. */
  rowsOf(staff: StaffData): Locator {
    return this.dutyRows.filter({ has: this.cell(staff.name) });
  }

  /** A row's cells without the S.No: Date, Session, Duty, Hall name, Name of the staff, Institution, Sub. code, Quantity. */
  async rowCells(row: Locator): Promise<string[]> {
    return (await row.locator('td').allTextContents()).slice(1).map((t) => t.trim());
  }

  /** The row as the list should show it. */
  expectedCells(d: DutyData): string[] {
    return [shownDate(d.date), SESSION_SHOWN[d.session], d.duty, d.hall, d.staff.name, d.staff.institution, d.subject?.code ?? '', d.quantity === null ? '' : String(d.quantity)];
  }

  async expectListed(d: DutyData): Promise<void> {
    const row = this.rowOf(d);
    await expect(row, `${d.staff.name}: ${d.duty} on ${d.date} ${d.session}`).toHaveCount(1);
    expect(await this.rowCells(row)).toEqual(this.expectedCells(d));
  }

  /* ---------- the form ---------- */

  async startNew(): Promise<void> {
    await this.newButton.click();
    await expect(this.form.getByText('New duty', { exact: true })).toBeVisible();
    await expect(this.status).toHaveText('EDITING');
  }

  /** Chooses a hall by its name: while a seating plan uses it the option reads "<hall> · N students · ...". */
  async chooseHall(hall: string): Promise<void> {
    if (hall === '') {
      await this.hallSelect.selectOption('');
      return;
    }
    const option = this.hallSelect.locator('option', { hasText: new RegExp(`^${escape(hall)}( ·|$)`) });
    await expect(option).toHaveCount(1);
    await this.hallSelect.selectOption((await option.getAttribute('value')) ?? '');
  }

  /** Fills every field of the form; `lastDay` makes it a range (new duties only). */
  async fillForm(d: DutyData, lastDay = ''): Promise<void> {
    await this.staffSelect.selectOption({ label: staffOptionLabel(d.staff) });
    await this.dutySelect.selectOption({ label: d.duty });
    await this.dateInput.fill(d.date);
    if (lastDay !== '') await this.lastDayInput.fill(lastDay);
    await this.sessionSelect.selectOption(d.session);
    await this.chooseHall(d.hall);
    await this.subjectSelect.selectOption(d.subject ? { label: subjectOptionLabel(d.subject) } : '');
    await this.quantityInput.fill(d.quantity === null ? '' : String(d.quantity));
  }

  private async selectedText(select: Locator): Promise<string> {
    return select.evaluate((el) => (el as HTMLSelectElement).selectedOptions[0]?.textContent?.trim() ?? '');
  }

  /** The form shows the duty as saved. */
  async expectForm(d: DutyData): Promise<void> {
    expect(await this.selectedText(this.staffSelect)).toBe(staffOptionLabel(d.staff));
    expect(await this.selectedText(this.dutySelect)).toBe(d.duty);
    await expect(this.dateInput).toHaveValue(d.date);
    await expect(this.sessionSelect).toHaveValue(d.session);
    expect(await this.selectedText(this.hallSelect)).toMatch(d.hall === '' ? /^None$/ : new RegExp(`^${escape(d.hall)}( ·|$)`));
    expect(await this.selectedText(this.subjectSelect)).toBe(d.subject ? subjectOptionLabel(d.subject) : 'None');
    await expect(this.quantityInput).toHaveValue(d.quantity === null ? '' : String(d.quantity));
  }

  /** Save that is expected to go through: the form closes and the status turns SAVED. */
  async save(): Promise<void> {
    await this.saveButton.click();
    await expect(this.status, `Save failed: ${await this.page.getByRole('alert').allTextContents()}`).toHaveText('SAVED');
  }

  /** Save that is expected to be refused: the form stays open. */
  async saveRefused(message: string): Promise<void> {
    await this.saveButton.click();
    await this.expectRefusal(message);
    await expect(this.status).toHaveText('EDITING');
  }

  async select(d: DutyData): Promise<void> {
    await this.rowOf(d).click();
    await expect(this.rowOf(d)).toHaveAttribute('aria-selected', 'true');
  }

  /** Delete on the open duty; the app's prompt is answered with `accept`. */
  async deleteOpen(accept: boolean): Promise<string> {
    let asked = '';
    onceConfirm(this.page, async (dialog) => {
      asked = dialog.message();
      await (accept ? dialog.accept() : dialog.dismiss());
    });
    await this.deleteButton.click();
    await expect.poll(() => asked, { message: 'the delete must be confirmed' }).not.toBe('');
    return asked;
  }

  /** Allots a duty unless the list already has it (in the open cycle and window). */
  async ensureDuty(d: DutyData): Promise<EnsureResult> {
    await expect(this.duties).toBeVisible();
    if ((await this.rowOf(d).count()) === 1) {
      expect(await this.rowCells(this.rowOf(d))).toEqual(this.expectedCells(d));
      return 'verified';
    }
    await this.startNew();
    await this.fillForm(d);
    await this.save();
    await this.expectListed(d);
    return 'created';
  }

  /**
   * Deletes every duty of the given people in the cycle and date window: they are the spec's own, left by an earlier,
   * interrupted run (the data set keeps no duties).
   */
  async removeStrays(cycle: ExamCycleData, window: { from: string; to: string }, people: readonly StaffData[]): Promise<number> {
    await this.openWindow(cycle, window.from, window.to);
    let removed = 0;
    for (const person of people) {
      await this.nameFilter.fill(person.name);
      const rows = this.rowsOf(person);
      for (let left = await rows.count(); left > 0; left -= 1) {
        await rows.first().click();
        await this.deleteOpen(true);
        await expect(rows).toHaveCount(left - 1);
        removed += 1;
      }
    }
    return removed;
  }

  /* ---------- claims ---------- */

  /** A person's row in the Claims view: S.No, Name, Institution, Duties, Claim, D.A., Total. */
  claimRow(staff: StaffData): Locator {
    return this.claimRows.filter({ has: this.cell(staff.name) });
  }

  async claimCells(staff: StaffData): Promise<string[]> {
    await expect(this.claimRow(staff), `${staff.name} must have a claim`).toHaveCount(1);
    return (await this.claimRow(staff).locator('td').allTextContents()).slice(1).map((t) => t.trim());
  }

  /** The last cell of the "All staff" row. */
  get grandTotal(): Locator {
    return this.claimRows.filter({ has: this.cell('All staff') }).locator('td').last();
  }

  /**
   * Prints the claim sheets of the people listed, with the browser's print dialog swapped for a stand-in (it blocks a
   * headed run) that keeps each sheet's name and table rows.
   */
  async printClaimSheets(): Promise<PrintedClaimSheet[]> {
    await this.page.evaluate(() => {
      const w = window as unknown as { emsClaimSheets: { name: string; rows: string[][] }[] };
      w.emsClaimSheets = [];
      window.print = () => {
        for (const sheet of document.querySelectorAll('.page-application article')) {
          w.emsClaimSheets.push({
            name: sheet.querySelector('p b')?.textContent?.trim() ?? '',
            rows: [...sheet.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent ?? '').trim())),
          });
        }
        window.dispatchEvent(new Event('afterprint'));
      };
    });
    await this.printButton.click();
    const sheets = () => this.page.evaluate(() => (window as unknown as { emsClaimSheets: PrintedClaimSheet[] }).emsClaimSheets);
    await expect.poll(async () => (await sheets()).length, { message: 'claim sheets must be sent to the printer' }).toBeGreaterThan(0);
    return sheets();
  }

  async exportFile(): Promise<Download> {
    const download = this.page.waitForEvent('download');
    await this.page.getByRole('button', { name: 'Export (Excel)', exact: true }).click();
    return download;
  }

  /* ---------- remuneration rates (Setup > Institution Settings) ---------- */

  private rateInput(settings: InstitutionSettingsPage, duty: string, field: RateField): Locator {
    return settings.page.getByLabel(`${duty}: ${RATE_COLUMN[field]}`, { exact: true });
  }

  /** The amounts of the spec's duties as they are now, to put back afterwards. */
  async readRates(): Promise<Record<string, RateAmounts>> {
    const settings = new InstitutionSettingsPage(this.page);
    await settings.openFresh('Remuneration rates');
    const out: Record<string, RateAmounts> = {};
    for (const rate of SPEC_RATES) {
      const amounts = {} as RateAmounts;
      for (const field of Object.keys(RATE_COLUMN) as RateField[]) {
        amounts[field] = await settings.rateValue(this.rateInput(settings, rate.duty, field));
      }
      out[rate.duty] = amounts;
    }
    return out;
  }

  /** Writes the amounts (editable cells only) and saves when anything differs; reloads and checks. */
  async writeRates(wanted: Record<string, RateAmounts>): Promise<EnsureResult> {
    const settings = new InstitutionSettingsPage(this.page);
    await settings.openFresh('Remuneration rates');
    let changed = false;
    for (const [duty, amounts] of Object.entries(wanted)) {
      for (const field of editableFields(rateOf(duty))) {
        const input = this.rateInput(settings, duty, field);
        if ((await settings.rateValue(input)) === amounts[field]) continue;
        await input.fill(amounts[field] === null ? '' : String(amounts[field]));
        changed = true;
      }
    }
    if (!changed) return 'verified';
    await settings.save();
    await settings.openFresh('Remuneration rates');
    for (const [duty, amounts] of Object.entries(wanted)) {
      for (const field of editableFields(rateOf(duty))) {
        expect(await settings.rateValue(this.rateInput(settings, duty, field)), `${duty}: ${RATE_COLUMN[field]}`).toBe(amounts[field]);
      }
    }
    return 'created';
  }

  /** The spec's own rates. */
  async ensureSpecRates(): Promise<EnsureResult> {
    return this.writeRates(Object.fromEntries(SPEC_RATES.map((r) => [r.duty, r.amounts])));
  }

  /** The wording of a missing-rate warning for these duties. */
  static missingRateText(duties: readonly string[]): string {
    return DUTY_TEXT.missingRate(duties.join(', '));
  }
}
