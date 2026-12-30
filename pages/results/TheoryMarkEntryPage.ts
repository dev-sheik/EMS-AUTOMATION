import { Locator, Page, expect } from '@playwright/test';
import { AttemptCycle } from '../../test-data/results/marks-plan.data';
import { ExamCycleData, cycleOfSemester } from '../../test-data';
import { cycleOptionLabel } from '../../test-data/exam-preparation/exam-applications.data';
import { StaffData } from '../../test-data/setup/staff.data';
import { EXTERNAL_MARKS_TEXT, TheorySheet, VALUATION_SESSION, scriptMarks, theorySheets } from '../../test-data/results/external-marks.data';
import { onceConfirm } from '../../utils/confirm';
import { chooseStaff } from '../../utils/staffPicker';
import { BasePage } from '../BasePage';
import { PrintedSheet, capturePrintedSheets } from '../../utils/print';
import { readRows } from '../../utils/table';
import type { EnsureResult } from '../setup/ProgrammesBranchesPage';
import { choiceOption } from '../../utils/choice';

/**
 * Theory Mark Entry by dummy number (RS-05), as at the valuation camp: choose the exam cycle and Q.P. code, a range of
 * up to 30 dummy numbers, Load scripts, then type each script's marks question by question against the paper's
 * template. Upload checks every script, writes the end-semester marks and locks the sheet (only someone allowed to
 * unlock can change it again). Names and register numbers are never shown: the dummy number is all the examiner sees.
 */
export class TheoryMarkEntryPage extends BasePage {
  readonly path = '/results/theory-mark-entry';

  readonly region: Locator;
  readonly cycleSelect: Locator;
  readonly qpSelect: Locator;
  readonly fromBox: Locator;
  readonly toBox: Locator;
  readonly loadButton: Locator;
  readonly uploadButton: Locator;
  readonly dateBox: Locator;
  readonly notice: Locator;
  readonly alert: Locator;

  constructor(page: Page) {
    super(page);
    this.region = page.getByRole('region', { name: 'Theory mark entry by dummy number' });
    this.cycleSelect = page.locator('#tm-cycle');
    this.qpSelect = page.locator('#tm-qp');
    this.fromBox = page.locator('#tm-from');
    this.toBox = page.locator('#tm-to');
    this.loadButton = this.region.getByRole('button', { name: 'Load scripts', exact: true });
    this.uploadButton = this.region.getByRole('button', { name: 'Upload marks', exact: true });
    this.dateBox = page.locator('#tm-date');
    this.notice = this.region.getByRole('status').filter({ hasText: EXTERNAL_MARKS_TEXT.theoryUploaded });
    this.alert = this.region.getByRole('alert');
  }

  /* ---------- navigation ---------- */

  async open(): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/theory-marks/screen'));
    await this.goto();
    await screen;
    await expect(this.cycleSelect.locator('option').first()).toBeAttached();
  }

  /** Chooses the exam cycle (its option reads "2022 · Odd semester · End semester (current)"). */
  async chooseCycle(cycle: ExamCycleData): Promise<void> {
    const option = this.cycleSelect.locator('option', { hasText: cycleOptionLabel(cycle) }).first();
    const value = await option.getAttribute('value');
    expect(value, `${cycle.name} must be offered`).not.toBeNull();
    if ((await this.cycleSelect.inputValue()) !== value) {
      const screen = this.page.waitForResponse((r) => r.url().includes('/api/theory-marks/screen'));
      await this.cycleSelect.selectOption(value as string);
      await screen;
    }
  }

  /** The Q.P. code's option: "QPCS1001 · Engineering Mathematics I (6 scripts)", " · no template" when it has none. */
  qpOption(qpCode: string): Locator {
    return this.qpSelect.locator('option', { hasText: new RegExp(`^${qpCode} `) });
  }

  /** The chip of a sheet already made: "1001–1006 · uploaded · entered 6/6" (or "draft"). */
  sheetChip(sheet: Pick<TheorySheet, 'from' | 'to'>): Locator {
    return this.region.getByRole('button', { name: new RegExp(`^${sheet.from}–${sheet.to} · `) });
  }

  /** Chooses the paper and loads the sheet's dummy numbers. */
  async loadSheet(cycle: ExamCycleData, sheet: TheorySheet): Promise<void> {
    await this.chooseCycle(cycle);
    await expect(this.qpOption(sheet.qpCode), `${sheet.qpCode} must have its dummy numbers (Dummy Numbering)`).toHaveCount(1);
    await this.qpSelect.selectOption({ value: sheet.qpCode });
    await this.fromBox.fill(String(sheet.from));
    await this.toBox.fill(String(sheet.to));
    const loaded = this.page.waitForResponse((r) => r.request().method() === 'GET' && /\/api\/theory-marks\?/.test(r.url()));
    await this.loadButton.click();
    expect((await loaded).ok(), `the scripts ${sheet.from}–${sheet.to} of ${sheet.qpCode} must load`).toBe(true);
    await expect(this.statusSelect(sheet.from)).toBeVisible();
  }

  /* ---------- the sheet ---------- */

  cell(dummyNo: number, question: string): Locator {
    return this.region.getByRole('textbox', { name: `Dummy number ${dummyNo}, question ${question}`, exact: true });
  }

  statusSelect(dummyNo: number): Locator {
    return this.region.getByRole('combobox', { name: `Dummy number ${dummyNo}, status`, exact: true });
  }

  /** The script's row; its last cell is the total (VAL mark, AB or WH). */
  totalCell(dummyNo: number): Locator {
    // filter({ has }) searches inside the row, so the status box is built from the page, not the region (trap 2).
    const status = this.page.getByRole('combobox', { name: `Dummy number ${dummyNo}, status`, exact: true });
    return this.region.getByRole('row').filter({ has: status }).getByRole('cell').last();
  }

  /** Is the cycle published (the sheet can no longer take marks)? */
  async isPublished(): Promise<boolean> {
    return this.region.getByRole('status').filter({ hasText: EXTERNAL_MARKS_TEXT.published }).isVisible();
  }

  /** Is the sheet on screen uploaded and locked? */
  async isLocked(): Promise<boolean> {
    return this.region.getByText(EXTERNAL_MARKS_TEXT.locked, { exact: true }).isVisible();
  }

  /** Picks a member of staff in one of the type-to-search pickers (by staff code, which only they match). */
  async pickStaff(picker: Locator, staff: StaffData): Promise<void> {
    await chooseStaff(this.page, picker, staff);
  }

  /** Types one script's marks box by box, as an examiner does. */
  private async typeScript(dummyNo: number, valMark: number | 'AB'): Promise<void> {
    if (valMark === 'AB') {
      await this.statusSelect(dummyNo).selectOption('ABSENT');
      return;
    }
    for (const { label, mark } of scriptMarks(valMark)) await this.cell(dummyNo, label).fill(String(mark));
    await expect(this.totalCell(dummyNo), `total of script ${dummyNo}`).toHaveText(String(valMark));
  }

  /**
   * Enters many scripts' marks at once: each box is given its mark the way typing does (an input event), one after the
   * other, so a bundle of 30 takes seconds. The totals are then checked together.
   */
  private async enterScripts(scripts: TheorySheet['scripts']): Promise<void> {
    const cells = scripts.flatMap((s) =>
      s.valMark === 'AB' ? [] : scriptMarks(s.valMark).map(({ label, mark }) => ({ box: `Dummy number ${s.dummyNo}, question ${label}`, mark: String(mark) })),
    );
    await this.region.evaluate(async (region, entries) => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      for (const { box, mark } of entries) {
        const input = region.querySelector<HTMLInputElement>(`input[aria-label="${box}"]`);
        if (!input || input.disabled) throw new Error(`no open box "${box}"`);
        setValue.call(input, mark);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        // Lets the screen take the mark over before the next one.
        await new Promise((taken) => setTimeout(taken, 0));
      }
    }, cells);
    for (const s of scripts.filter((x) => x.valMark === 'AB')) await this.statusSelect(s.dummyNo as number).selectOption('ABSENT');
  }

  /** Every script of the bundle shows its total (the VAL mark), read in one go. */
  private async expectTotals(sheet: TheorySheet): Promise<void> {
    await expect
      .poll(async () => {
        const totals = new Map((await readRows(this.region.locator('tbody > tr'))).map((r) => [r.cells[1], r.cells.at(-1)]));
        return sheet.scripts.map((s) => `${s.dummyNo}: ${totals.get(String(s.dummyNo)) ?? 'not on the sheet'}`);
      }, { message: `${sheet.qpCode} ${sheet.from}–${sheet.to}` })
      .toEqual(sheet.scripts.map((s) => `${s.dummyNo}: ${s.valMark}`));
  }

  /** Enters every script's marks, fills the valuation details, and uploads (accepting the warning). */
  async enterAndUpload(sheet: TheorySheet): Promise<void> {
    const [first, ...rest] = sheet.scripts;
    await this.typeScript(first!.dummyNo as number, first!.valMark);
    await this.enterScripts(rest);
    await this.expectTotals(sheet);
    await this.pickStaff(this.page.locator('#tm-examiner'), sheet.examiner);
    await this.pickStaff(this.page.locator('#tm-chief'), sheet.chief);
    await this.pickStaff(this.page.locator('#tm-entered'), sheet.enteredBy);
    await this.dateBox.fill(sheet.valuationDate);
    const session = choiceOption(this.region, VALUATION_SESSION);
    if (!(await session.isChecked())) await session.check();

    onceConfirm(this.page, (d) => {
      expect(d.message()).toBe(EXTERNAL_MARKS_TEXT.theoryUploadWarning);
      return d.accept();
    });
    const uploaded = this.page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/api/theory-marks/upload'));
    await this.uploadButton.click();
    const response = await uploaded;
    if (!response.ok()) throw new Error(`Uploading ${sheet.qpCode} ${sheet.from}–${sheet.to} was refused: ${await response.text()}`);
    await expect(this.notice).toBeVisible();
  }

  /** The sheet on screen holds exactly the plan's totals, and is locked. */
  async expectSheet(sheet: TheorySheet): Promise<void> {
    await this.expectTotals(sheet);
    expect(await this.isLocked(), `${sheet.qpCode} ${sheet.from}–${sheet.to} must be uploaded and locked`).toBe(true);
  }

  /** Prints the mark statement of the sheet on screen: totals in figures and words (Short) or question by question (Detailed). */
  async print(kind: 'Short' | 'Detailed'): Promise<PrintedSheet[]> {
    return capturePrintedSheets(this.page, () => this.region.getByRole('button', { name: `Print ${kind}`, exact: true }).click());
  }

  /* ---------- unlocking (RS-05-R9: only with a written reason) ---------- */

  get unlockButton(): Locator {
    return this.region.getByRole('button', { name: 'Unlock', exact: true });
  }

  get reasonBox(): Locator {
    return this.page.locator('#tm-reason');
  }

  get unlockMarksButton(): Locator {
    return this.region.getByRole('button', { name: 'Unlock marks', exact: true });
  }

  get saveButton(): Locator {
    return this.region.getByRole('button', { name: 'Save', exact: true });
  }

  /** Unlocks the uploaded sheet on screen with a reason; the screen then says it is unlocked. */
  async unlock(reason: string): Promise<void> {
    await this.unlockButton.click();
    await this.reasonBox.fill(reason);
    const done = this.page.waitForResponse((r) => r.request().method() === 'POST' && /\/api\/theory-marks\/\d+\/unlock/.test(r.url()));
    await this.unlockMarksButton.click();
    const response = await done;
    if (!response.ok()) throw new Error(`Unlocking was refused: ${await response.text()}`);
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * The bundles of one paper: an uploaded one is only checked (a different mark fails: it is never overwritten); every
   * other one is entered and uploaded, and then checked again after a fresh visit to the paper.
   */
  private async ensurePaper(cycle: ExamCycleData, bundles: readonly TheorySheet[]): Promise<EnsureResult[]> {
    const { qpCode } = bundles[0]!;
    const visit = async () => {
      await this.open();
      await this.chooseCycle(cycle);
      await this.qpSelect.selectOption({ value: qpCode });
    };
    await visit();
    const uploaded: boolean[] = [];
    for (const sheet of bundles) uploaded.push((await this.sheetChip(sheet).count()) > 0 && /· uploaded ·/.test((await this.sheetChip(sheet).textContent()) ?? ''));
    const results: EnsureResult[] = [];
    for (const [i, sheet] of bundles.entries()) {
      await this.loadSheet(cycle, sheet);
      if (uploaded[i]) {
        await this.expectSheet(sheet);
        results.push('verified');
        continue;
      }
      // A cycle published before these screens existed (app main 5d09268) had its marks uploaded on the old Mark Entry
      // sheet: there is no theory sheet to enter or check, and Final Mark Review checks those marks instead.
      if (await this.isPublished()) {
        results.push('verified');
        continue;
      }
      await this.enterAndUpload(sheet);
      results.push('created');
    }
    if (results.includes('created')) {
      await visit();
      for (const [i, sheet] of bundles.entries()) {
        if (results[i] !== 'created') continue;
        await this.loadSheet(cycle, sheet);
        await this.expectSheet(sheet);
      }
    }
    return results;
  }

  /** Every written paper of a semester's cycle. */
  async ensureSemester(semesterNo: number): Promise<Record<string, EnsureResult>> {
    return this.ensureCycle(semesterNo, cycleOfSemester(semesterNo));
  }

  /** Every written paper of a cycle: a semester's own end-semester exam, or the supplementary one (pass its data). */
  async ensureCycle(attempt: AttemptCycle, cycle: ExamCycleData): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    const sheets = theorySheets(attempt);
    for (const qpCode of new Set(sheets.map((s) => s.qpCode))) {
      const bundles = sheets.filter((s) => s.qpCode === qpCode);
      const ensured = await this.ensurePaper(cycle, bundles);
      bundles.forEach((sheet, i) => (result[`${sheet.qpCode} ${sheet.from}–${sheet.to}`] = ensured[i]!));
    }
    return result;
  }
}
