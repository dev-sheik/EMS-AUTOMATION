import { Download, Locator, Page, expect } from '@playwright/test';
import { ExamCycleData, cycleOfSemester } from '../../test-data';
import { AttemptCycle } from '../../test-data/results/marks-plan.data';
import { paperDateText, paperNameText } from '../../test-data/exam-preparation/end-semester-attendance.data';
import { DummyPaperPlan, bundleRefPrefix, dummyPapers } from '../../test-data/exam-preparation/dummy-numbering.data';
import { onceConfirm } from '../../utils/confirm';
import type { EnsureResult } from '../setup/ProgrammesBranchesPage';
import { PrintedSheet, capturePrintedSheets } from '../../utils/print';
import { PaperScreenPage } from './PaperScreenPage';
import { expectRows, readRows } from '../../utils/table';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Dummy Numbering (EP-14): each present student's answer script gets a confidential number per paper. Numbers are
 * worked out on screen (Ordered, Random shuffle, Sequence shuffle from "From") and stored on Save; Clear removes them.
 */
export class DummyNumberingPage extends PaperScreenPage {
  readonly path = '/exam-preparation/dummy-numbering';

  readonly fromInput: Locator;
  readonly toInput: Locator;
  readonly bundleRefBox: Locator;
  readonly orderedButton: Locator;
  readonly randomButton: Locator;
  readonly sequenceButton: Locator;
  readonly saveButton: Locator;
  readonly clearButton: Locator;
  readonly stickerButton: Locator;
  readonly printBookRefButton: Locator;
  readonly exportButton: Locator;
  /** "N students · M scripts per cover ...". */
  readonly summary: Locator;
  readonly numberRows: Locator;

  constructor(page: Page) {
    super(page, 'dn', 'dummy-numbering', 'Numbering');
    this.fromInput = page.locator('#dn-from');
    this.toInput = page.locator('#dn-to');
    this.bundleRefBox = page.locator('#dn-ref');
    const button = (name: string) => this.panel.getByRole('button', { name, exact: true });
    this.orderedButton = button('Ordered');
    this.randomButton = button('Random shuffle');
    this.sequenceButton = button('Sequence shuffle');
    this.saveButton = button('Save');
    this.clearButton = button('Clear');
    this.stickerButton = button('Sticker');
    this.printBookRefButton = button('Print B.REF');
    this.exportButton = button('Export');
    this.summary = this.panel.getByText(/^\d+ students · \d+ scripts per cover/);
    this.numberRows = this.panel.getByRole('table').getByRole('row').filter({ has: page.getByRole('cell') });
  }

  async openSemester(semesterNo: number): Promise<void> {
    await this.openCycle(cycleOfSemester(semesterNo));
  }

  /* ---------- reading ---------- */

  /** The numbers shown for the chosen paper (saved, or the unsaved preview), by register number; null where empty. */
  async shownNumbers(): Promise<Map<string, number | null>> {
    const rows = await readRows(this.numberRows);
    return new Map(rows.map(({ cells }) => [cells[1] ?? '', cells[3] === '' ? null : Number(cells[3])]));
  }

  /**
   * FOR MARK ENTRY (screen side): the saved dummy number of every numbered student of one paper of a cycle, by register
   * number. The same numbers follow from `dummyNumberOf` in the data file; this reads them from the app instead.
   */
  async readSavedNumbers(cycle: ExamCycleData, qpCode: string): Promise<Map<string, number | null>> {
    await this.openCycle(cycle);
    await this.choosePaper(qpCode);
    return this.shownNumbers();
  }

  /* ---------- checks ---------- */

  /** The paper's line: subject, date, registered, absent, appeared, From, To, and a B.R.No. of the cycle (or `bundleRef`). */
  async expectPaperRow(plan: DummyPaperPlan, cycle: ExamCycleData, numbered: boolean, bundleRef?: string): Promise<void> {
    const cells = this.paperRow(plan.qpCode).getByRole('cell');
    const registered = plan.paper.students.length;
    await expect(cells.nth(1)).toHaveText(paperNameText(plan.paper.subject.name));
    if (plan.paper.timetable) await expect(cells.nth(2)).toHaveText(paperDateText(plan.paper.timetable));
    await expect(cells.nth(3)).toHaveText(String(registered));
    await expect(cells.nth(4)).toHaveText(String(registered - plan.numbers.length));
    await expect(cells.nth(5)).toHaveText(String(plan.numbers.length));
    await expect(cells.nth(6)).toHaveText(numbered ? String(plan.fromNo ?? '') : '');
    await expect(cells.nth(7)).toHaveText(numbered ? String(plan.toNo ?? '') : '');
    await expect(cells.nth(8)).toHaveText(bundleRef ?? new RegExp(`^${bundleRefPrefix(cycle)}\\d{3}$`));
  }

  /** The chosen paper's students (present ones only), in register number order, with their planned numbers. */
  async expectNumbers(plan: DummyPaperPlan): Promise<void> {
    await expectRows(
      this.numberRows,
      (row) => row.cells,
      plan.numbers.map((n, i) => [String(i + 1), n.registerNo, n.student.name, String(n.dummyNo)]),
    );
    await expect(this.fromInput).toHaveValue(String(plan.fromNo));
  }

  /* ---------- actions ---------- */

  /** Clicks Ordered / Random shuffle / Sequence shuffle; answers "Number it again?" with `again` when it is asked. */
  async assign(button: Locator, again?: boolean): Promise<void> {
    const answered =
      again === undefined
        ? undefined
        : onceConfirm(this.page, (d) => {
            expect(d.message()).toBe('This paper already has dummy numbers. Number it again?');
            return again ? d.accept() : d.dismiss();
          });
    await button.click();
    await answered;
    if (again !== undefined) await expect(this.page.getByRole('alertdialog', { name: 'Confirm' })).toHaveCount(0);
  }

  async save(): Promise<void> {
    const saved = this.page.waitForResponse((r) => r.request().method() === 'PUT' && /\/api\/dummy-numbering$/.test(new URL(r.url()).pathname));
    await this.saveButton.click();
    expect((await saved).ok(), `dummy numbers must save: ${await this.alert.allTextContents()}`).toBe(true);
    await expect(this.status).toHaveText('SAVED');
  }

  /** Clears the chosen paper's numbers, accepting the "Clear the dummy numbers of ...?" prompt. */
  async clear(qpCode: string): Promise<void> {
    const cleared = this.page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes('/api/dummy-numbering'));
    const accepted = onceConfirm(this.page, (d) => {
      expect(d.message()).toBe(`Clear the dummy numbers of ${qpCode}?`);
      return d.accept();
    });
    await this.clearButton.click();
    await accepted;
    expect((await cleared).ok(), 'dummy numbers must clear').toBe(true);
  }

  /** Prints the stickers, or the book reference slips, of the paper on screen. */
  async print(button: Locator): Promise<PrintedSheet[]> {
    return capturePrintedSheets(this.page, () => button.click());
  }

  /** How many answer scripts go under one cover (Exam Settings), as the panel says. */
  async scriptsPerCover(): Promise<number> {
    const text = (await this.panel.getByText(/ scripts per cover/).first().textContent()) ?? '';
    return Number(/(\d+) scripts per cover/.exec(text)?.[1]);
  }

  async exportFile(): Promise<Download> {
    return this.download(this.exportButton);
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * One paper's numbers. None saved: From is typed, Ordered is applied, the preview checked and saved ('created').
   * Saved: every number is checked against the plan ('verified'); different numbers fail, they are never replaced.
   * A paper with every student absent has nothing to number and is only checked to be empty.
   */
  async ensurePaper(plan: DummyPaperPlan): Promise<EnsureResult> {
    await this.choosePaper(plan.qpCode);
    if (plan.numbers.length === 0) {
      await expect(this.panel.getByText('Nobody is registered for this paper on the saved nominal roll.')).toBeVisible();
      return 'verified';
    }
    await expect(this.numberRows, `${plan.qpCode}: the present students`).toHaveCount(plan.numbers.length);
    const shown = await this.shownNumbers();
    if ([...shown.values()].every((n) => n === null)) {
      await this.fromInput.fill(String(plan.fromNo));
      await this.assign(this.orderedButton);
      await expect(this.status).toHaveText('EDITING');
      await this.expectNumbers(plan);
      await this.save();
      await this.expectNumbers(plan);
      return 'created';
    }
    await this.expectNumbers(plan);
    return 'verified';
  }

  /**
   * The dummy numbers of every paper of a cycle (`attempt` as in the marks plan, `cycle` the exam cycle on screen): the
   * screen must list exactly the plan's papers; after any save the cycle is visited afresh and each line checked.
   */
  async ensureCycle(cycle: ExamCycleData, attempt: AttemptCycle): Promise<Record<string, EnsureResult>> {
    const plans = dummyPapers(attempt);
    const result: Record<string, EnsureResult> = {};
    await this.openCycle(cycle);
    expect((await this.listedCodes()).sort(), `the papers of ${cycle.name} (regular and arrear) must all be on the timetable with a Q.P. code`).toEqual(
      plans.map((p) => p.qpCode).sort(),
    );
    for (const plan of plans) result[plan.qpCode] = await this.ensurePaper(plan);
    if (Object.values(result).includes('created')) await this.openCycle(cycle);
    for (const plan of plans) await this.expectPaperRow(plan, cycle, plan.numbers.length > 0);
    return result;
  }

  async ensureSemester(semesterNo: number): Promise<Record<string, EnsureResult>> {
    return this.ensureCycle(cycleOfSemester(semesterNo), semesterNo);
  }

  /** The B.R.No. a paper shows in its box once chosen. */
  async expectBundleRef(qpCode: string, bundleRef: string | RegExp): Promise<void> {
    await this.choosePaper(qpCode);
    await expect(this.bundleRefBox).toHaveValue(typeof bundleRef === 'string' ? new RegExp(`^${escape(bundleRef)}$`) : bundleRef);
  }
}
