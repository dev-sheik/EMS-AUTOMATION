import { Locator, Page, expect } from '@playwright/test';
import { BATCH2022, BranchCode, ExamCycleData, batchKey, batchesInExam, cycleOfSemester } from '../../test-data';
import { AttemptCycle } from '../../test-data/results/marks-plan.data';
import { MARK_TABLE_HEADINGS, MarkLine, branchNameOf, isBlankAbsentee, linesAfterMoves, markLinesOf, markSummary, majorOf, valuedOutOf } from '../../test-data/results/mark-entry.data';
import { onceConfirm } from '../../utils/confirm';
import { BasePage } from '../BasePage';
import type { EnsureResult } from '../setup/ProgrammesBranchesPage';
import { choiceOption } from '../../utils/choice';

/** One row of the screen's sheet, as text by heading (ESE Mark split from its moderation "+N"). */
export type MarkRow = Record<(typeof MARK_TABLE_HEADINGS)[number], string> & { moderation: string };

/** "CS1003" or "CS1003(A)" for an arrear. */
const codeCell = (l: Pick<MarkLine, 'subject' | 'kind'>) => `${l.subject.code}${l.kind === 'ARREAR' ? '(A)' : ''}`;
const fixed2 = (n: number) => n.toFixed(2);

/**
 * Final Mark Review (RS-04, consolidated; was Mark Entry before app main 5d09268): the marks of an exam cycle for one
 * batch and major, as on the mark sheet, for the Controller of Examinations to check. Nothing is entered here: CIA comes
 * from Internal Marks Processing, VAL from Theory Mark Entry (by dummy number) and Practical Mark Entry (by register
 * number). Update finalizes the results shown; only finalized results go on to Moderation and Individual Mark Entry.
 */
export class MarkEntryPage extends BasePage {
  readonly path = '/results/mark-entry';

  readonly region: Locator;
  readonly yearSelect: Locator;
  readonly batchSelect: Locator;
  readonly majorSelect: Locator;
  readonly qpSelect: Locator;
  readonly exportButton: Locator;
  readonly table: Locator;
  /** "N papers · P pass · R RA · A absent · K without marks. Export the sheet, ..." */
  readonly summary: Locator;
  /** "Some columns are empty because their data is not in yet:" and its lines. */
  readonly missingNotice: Locator;
  readonly alert: Locator;

  constructor(page: Page) {
    super(page);
    this.region = page.getByRole('region', { name: 'Final mark review' });
    // Each filter is a <select> inside its own label, so the label's words start the accessible name.
    this.yearSelect = this.region.getByRole('combobox', { name: /^For the exam's held/ });
    this.batchSelect = this.region.getByRole('combobox', { name: /^Batch/ });
    this.majorSelect = this.region.getByRole('combobox', { name: /^Major/ });
    this.qpSelect = this.region.getByRole('combobox', { name: /^QP\. Code/ });
    this.exportButton = this.region.getByRole('button', { name: 'Export', exact: true });
    this.table = this.region.getByRole('table');
    this.summary = this.region.getByText(/^\d+ papers · /);
    this.missingNotice = this.region.getByRole('status').filter({ hasText: 'Some columns are empty because their data is not in yet:' });
    this.alert = this.region.getByRole('alert');
  }

  /* ---------- navigation and filters ---------- */

  async open(): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/mark-entry/screen'));
    await this.goto();
    await screen;
    await this.settled();
  }

  /** The rows arrive after the filters; "Loading…" shows while either is on its way. */
  async settled(): Promise<void> {
    await expect(this.region.getByText('Loading…')).toHaveCount(0);
  }

  tick(name: string): Locator {
    return choiceOption(this.region, name);
  }

  private async choose(box: Locator): Promise<void> {
    if (!(await box.isChecked())) {
      await box.check();
      await this.settled();
    }
  }

  private async select(select: Locator, value: string): Promise<void> {
    if ((await select.inputValue()) !== value) {
      await select.selectOption(value);
      await this.settled();
    }
  }

  /** The exam held (year, odd/even semester, term), a batch (2022 unless another is given), a major, and which papers (regular, arrear, both). */
  async show(cycle: ExamCycleData, branch: BranchCode, papers: 'Regular' | 'Arrear' | 'Both' = 'Both', batch: number = BATCH2022.year): Promise<void> {
    await this.select(this.yearSelect, String(cycle.year));
    await this.choose(this.tick(`${cycle.semester} Semester`));
    await this.choose(this.tick(cycle.term === 'End semester' ? 'End Semester' : 'Supplementary'));
    await this.select(this.batchSelect, String(batch));
    const option = this.majorSelect.locator('option', { hasText: new RegExp(`${branchNameOf(branch)}$`) }).first();
    const value = await option.getAttribute('value');
    expect(value, `${branchNameOf(branch)} must be offered as a major`).not.toBeNull();
    await this.select(this.majorSelect, value as string);
    await this.choose(this.tick(papers));
    await this.settled();
  }

  async openSheet(cycle: ExamCycleData, branch: BranchCode, papers: 'Regular' | 'Arrear' | 'Both' = 'Both', batch: number = BATCH2022.year): Promise<void> {
    await this.open();
    await this.show(cycle, branch, papers, batch);
  }

  /* ---------- reading the sheet ---------- */

  get dataRows(): Locator {
    return this.table.getByRole('row').filter({ has: this.page.getByRole('cell') });
  }

  /** Every row on screen, read in one go (the sheet has one row per student and paper). */
  async readRows(): Promise<MarkRow[]> {
    const cells = await this.dataRows.evaluateAll((rows) => rows.map((r) => Array.from(r.querySelectorAll('td')).map((td) => (td.textContent ?? '').trim())));
    return cells.map((c) => {
      const row = Object.fromEntries(MARK_TABLE_HEADINGS.map((h, i) => [h, c[i] ?? ''])) as MarkRow;
      const [ese, moderation] = row['ESE Mark'].split('+');
      row['ESE Mark'] = ese ?? '';
      row.moderation = moderation ?? '';
      return row;
    });
  }

  /** Is the cycle's result published (marks can no longer be uploaded)? */
  async isPublished(): Promise<boolean> {
    return this.alert.filter({ hasText: 'The results of this exam cycle are published' }).isVisible();
  }

  /** The papers that still wait for a dummy number (absentees need none). */
  async missingDummyNumbers(): Promise<string[]> {
    return (await this.readRows()).filter((r) => r['Dummy Number'] === '' && r['VAL Mark'] !== 'AB').map((r) => `${r['Register Number']} ${r['Sub.Code']}`);
  }

  /** The identity and maxima columns of a row: what Export fills in and nobody changes. */
  expectIdentity(row: MarkRow, l: MarkLine, serial: number): void {
    const s = l.subject;
    expect({
      'S.No': row['S.No'], 'Register Number': row['Register Number'], Batch: row.Batch, Major: row.Major, 'Q.P.Code': row['Q.P.Code'],
      'Sub.Code': row['Sub.Code'], 'CR.': row['CR.'], 'CIA Max': row['CIA Max'], 'CIA Min': row['CIA Min'], 'ESE Max': row['ESE Max'],
      'ESE Min': row['ESE Min'], 'OEX Max': row['OEX Max'], 'VAL Max': row['VAL Max'], 'CON Max': row['CON Max'], 'TOT Max': row['TOT Max'],
      'TOT Min': row['TOT Min'], SEM: row.SEM,
    }, `identity of ${l.registerNo} ${s.code}`).toEqual({
      'S.No': String(serial), 'Register Number': l.registerNo, Batch: String(l.batch), Major: majorOf(l.branch), 'Q.P.Code': l.qpCode,
      'Sub.Code': codeCell(l), 'CR.': fixed2(s.credits), 'CIA Max': String(s.internalMax), 'CIA Min': String(s.internalMin), 'ESE Max': String(s.externalMax),
      'ESE Min': String(s.externalMin), 'OEX Max': '0', 'VAL Max': String(valuedOutOf(s)), 'CON Max': String(valuedOutOf(s)), 'TOT Max': String(s.totalMax),
      'TOT Min': String(s.totalMin), SEM: String(s.semester),
    });
  }

  /**
   * The marks columns of a row against the plan. `valuation` false accepts an empty VAL / CON (a mark typed on
   * Individual Mark Entry replaces the valuation); the results must agree either way. No moderation is expected.
   */
  expectMarks(row: MarkRow, l: MarkLine, valuation = true): void {
    if (isBlankAbsentee(l, row['RES.'])) {
      // Known app gap, check skipped on the owner's instruction (SKIP_ABSENTEE_AB_CHECK): the result should be AB.
      expect({ 'CIA Mark': row['CIA Mark'], 'VAL Mark': row['VAL Mark'], 'TOT Mark': row['TOT Mark'], 'GR.': row['GR.'] }, `blank result of absentee ${l.registerNo} ${l.subject.code}`)
        .toEqual({ 'CIA Mark': String(l.cia), 'VAL Mark': '', 'TOT Mark': '', 'GR.': '' });
      return;
    }
    const absent = l.valMark === 'AB';
    // VAL is the script total out of 100 (Theory / Practical Mark Entry). A cycle whose marks came through the old Mark
    // Entry upload (before app main 5d09268) holds the ESE mark itself as VAL; ESE, total and result agree either way.
    const legacy = !absent && row['VAL Mark'] === String(l.val) && row['VAL Mark'] !== String(l.valMark);
    const val = absent ? 'AB' : legacy ? String(l.val) : String(l.valMark);
    const cleared = !valuation && !absent && row['VAL Mark'] === '';
    expect({
      'CIA Mark': row['CIA Mark'],
      'VAL Mark': cleared ? val : row['VAL Mark'],
      'CON Mark': cleared ? val : row['CON Mark'],
      'ESE Mark': row['ESE Mark'], moderation: row.moderation, 'TOT Mark': row['TOT Mark'], 'RES.': row['RES.'], 'GR.': row['GR.'], 'G.P.': row['G.P.'],
    }, `marks of ${l.registerNo} ${l.subject.code}`).toEqual({
      'CIA Mark': String(l.cia),
      'VAL Mark': val,
      'CON Mark': absent ? '' : val,
      'ESE Mark': l.ese === null ? '' : String(l.ese), moderation: '', 'TOT Mark': l.total === null ? '' : String(l.total), 'RES.': l.result, 'GR.': l.grade,
      'G.P.': l.gradePoint.toFixed(1),
    });
  }

  /** The sheet on screen is exactly the plan's: every paper in order, its identity, marks and results, and the summary line. */
  async expectSheet(lines: MarkLine[]): Promise<void> {
    await expect(this.dataRows).toHaveCount(lines.length);
    const rows = await this.readRows();
    let blank = 0;
    for (const [i, l] of lines.entries()) {
      const row = rows[i] as MarkRow;
      this.expectIdentity(row, l, i + 1);
      this.expectMarks(row, l);
      if (isBlankAbsentee(l, row['RES.'])) {
        blank += 1;
        continue;
      }
      expect(row.Final, `${l.registerNo} ${l.subject.code} must be finalized`).toBe("✓");
    }
    await expect(this.summary).toContainText(markSummary(lines, blank));
    if (blank === 0) await expect(this.missingNotice).toHaveCount(0);
  }

  /* ---------- finalizing ---------- */

  get updateButton(): Locator {
    return this.region.getByRole('button', { name: /^(Update|Updating…)$/ });
  }

  /**
   * Finalizes the results shown (Update): only then do Moderation and Individual Mark Entry use them. The app asks
   * "Finalize N results shown? …" first.
   */
  async finalize(count: number): Promise<void> {
    onceConfirm(this.page, (d) => {
      expect(d.message()).toContain(`Finalize ${count} result${count === 1 ? '' : 's'} shown?`);
      return d.accept();
    });
    const done = this.page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/api/mark-entry/finalize'));
    await this.updateButton.click();
    const response = await done;
    if (!response.ok()) throw new Error(`Finalizing was refused: ${await response.text()}`);
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * The consolidated marks of one batch's branch in one cycle. Nothing is entered here: internal marks come from Internal Marks
   * Processing, end-semester marks from Theory and Practical Mark Entry (ensured before this). Every paper is checked
   * against the plan (a different mark fails); results not yet finalized are finalized with Update and checked again.
   */
  async ensureBranch(attempt: AttemptCycle, cycle: ExamCycleData, branch: BranchCode, batch: number = BATCH2022.year): Promise<EnsureResult> {
    const planned = markLinesOf(branch, attempt, batch);
    // On a later visit a past sheet no longer lists a student who has moved to another batch since.
    const staying = linesAfterMoves(planned);
    await this.openSheet(cycle, branch, 'Both', batch);
    await expect(async () => expect([planned.length, staying.length], `the ${branch} papers of batch ${batch} in ${cycle.name} (nominal roll)`).toContain(await this.dataRows.count())).toPass({ timeout: 10_000 });
    const lines = (await this.dataRows.count()) === planned.length ? planned : staying;
    if (lines.length === 0) return 'verified';

    const rows = await this.readRows();
    let pending = 0;
    for (const [i, l] of lines.entries()) {
      const row = rows[i] as MarkRow;
      this.expectIdentity(row, l, i + 1);
      this.expectMarks(row, l, false);
      if (isBlankAbsentee(l, row['RES.'])) continue; // known app gap: cannot be finalized
      if (row.Final !== '✓') pending += 1;
    }
    if (pending === 0) return 'verified';
    expect(await this.isPublished(), `${cycle.name} is published, so its results cannot be finalized`).toBe(false);
    await this.finalize(pending);

    await this.openSheet(cycle, branch, 'Both', batch);
    await this.expectSheet(lines);
    return 'created';
  }

  /** Every batch's and branch's marks in a cycle: an end-semester exam's own cycle, or the supplementary one (pass its data). */
  async ensureCycle(attempt: AttemptCycle, cycle: ExamCycleData): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const batch of batchesInExam(attempt)) {
      for (const branch of ['CSE', 'ECE'] as const) result[batchKey(batch, `${cycle.name} ${branch}`)] = await this.ensureBranch(attempt, cycle, branch, batch);
    }
    return result;
  }

  async ensureSemester(semesterNo: number): Promise<Record<string, EnsureResult>> {
    return this.ensureCycle(semesterNo, cycleOfSemester(semesterNo));
  }
}
