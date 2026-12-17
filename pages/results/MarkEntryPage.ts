import { Download, Locator, Page, expect, test } from '@playwright/test';
import { BATCH2022, BranchCode, ExamCycleData, cycleOfSemester } from '../../test-data';
import { AttemptCycle } from '../../test-data/results/marks-plan.data';
import { MARK_ENTRY_TEXT, MARK_TABLE_HEADINGS, MarkLine, branchNameOf, markLinesOf, markSheetFileName, markSummary, majorOf } from '../../test-data/results/mark-entry.data';
import { readMarkSheet, writeMarkSheet } from '../../utils/markSheet';
import { BasePage } from '../BasePage';
import type { EnsureResult } from '../setup/ProgrammesBranchesPage';

/** One row of the screen's sheet, as text by heading (ESE Mark split from its moderation "+N"). */
export type MarkRow = Record<(typeof MARK_TABLE_HEADINGS)[number], string> & { moderation: string };

/** "CS1003" or "CS1003(A)" for an arrear. */
const codeCell = (l: Pick<MarkLine, 'subject' | 'kind'>) => `${l.subject.code}${l.kind === 'ARREAR' ? '(A)' : ''}`;
const fixed2 = (n: number) => n.toFixed(2);

/**
 * Mark Entry (RS-04, consolidated): the marks of an exam cycle for one batch and major. Marks come in through an Excel
 * upload only: Export the sheet (students, papers, dummy numbers and maxima filled in), fill CIA / OEX / VAL, Upload.
 * The upload is checked first and saved only when every row is correct.
 */
export class MarkEntryPage extends BasePage {
  readonly path = '/results/mark-entry';

  readonly region: Locator;
  readonly yearSelect: Locator;
  readonly batchSelect: Locator;
  readonly majorSelect: Locator;
  readonly qpSelect: Locator;
  readonly exportButton: Locator;
  readonly uploadButton: Locator;
  readonly table: Locator;
  /** "N papers · P pass · R RA · A absent · K without marks. Export the sheet, ..." */
  readonly summary: Locator;
  /** "Some columns are empty because their data is not in yet:" and its lines. */
  readonly missingNotice: Locator;
  readonly alert: Locator;
  readonly dialog: Locator;

  constructor(page: Page) {
    super(page);
    this.region = page.getByRole('region', { name: 'Mark entry' });
    // Each filter is a <select> inside its own label, so the label's words start the accessible name.
    this.yearSelect = this.region.getByRole('combobox', { name: /^For the exam's held/ });
    this.batchSelect = this.region.getByRole('combobox', { name: /^Batch/ });
    this.majorSelect = this.region.getByRole('combobox', { name: /^Major/ });
    this.qpSelect = this.region.getByRole('combobox', { name: /^QP\. Code/ });
    this.exportButton = this.region.getByRole('button', { name: 'Export', exact: true });
    this.uploadButton = this.region.getByRole('button', { name: 'Upload', exact: true });
    this.table = this.region.getByRole('table');
    this.summary = this.region.getByText(/^\d+ papers · /);
    this.missingNotice = this.region.getByRole('status').filter({ hasText: 'Some columns are empty because their data is not in yet:' });
    this.alert = this.region.getByRole('alert');
    this.dialog = page.locator('dialog[open]');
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
    return this.region.getByRole('checkbox', { name, exact: true });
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

  /** The exam held (year, odd/even semester, term), batch 2022, a major, and which papers (regular, arrear, both). */
  async show(cycle: ExamCycleData, branch: BranchCode, papers: 'Regular' | 'Arrear' | 'Both' = 'Both'): Promise<void> {
    await this.select(this.yearSelect, String(cycle.year));
    await this.choose(this.tick(`${cycle.semester} Semester`));
    await this.choose(this.tick(cycle.term === 'End semester' ? 'End Semester' : 'Supplementary'));
    await this.select(this.batchSelect, String(BATCH2022.year));
    const option = this.majorSelect.locator('option', { hasText: new RegExp(`${branchNameOf(branch)}$`) }).first();
    const value = await option.getAttribute('value');
    expect(value, `${branchNameOf(branch)} must be offered as a major`).not.toBeNull();
    await this.select(this.majorSelect, value as string);
    await this.choose(this.tick(papers));
    await this.settled();
  }

  async openSheet(cycle: ExamCycleData, branch: BranchCode, papers: 'Regular' | 'Arrear' | 'Both' = 'Both'): Promise<void> {
    await this.open();
    await this.show(cycle, branch, papers);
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
    return this.alert.filter({ hasText: MARK_ENTRY_TEXT.published }).isVisible();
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
      'S.No': String(serial), 'Register Number': l.registerNo, Batch: String(BATCH2022.year), Major: majorOf(l.branch), 'Q.P.Code': l.qpCode,
      'Sub.Code': codeCell(l), 'CR.': fixed2(s.credits), 'CIA Max': String(s.internalMax), 'CIA Min': String(s.internalMin), 'ESE Max': String(s.externalMax),
      'ESE Min': String(s.externalMin), 'OEX Max': '0', 'VAL Max': String(s.externalMax), 'CON Max': String(s.externalMax), 'TOT Max': String(s.totalMax),
      'TOT Min': String(s.totalMin), SEM: String(s.semester),
    });
  }

  /**
   * The marks columns of a row against the plan. `valuation` false accepts an empty VAL / CON (a mark typed on
   * Individual Mark Entry replaces the valuation); the results must agree either way. No moderation is expected.
   */
  expectMarks(row: MarkRow, l: MarkLine, valuation = true): void {
    const absent = l.val === 'AB';
    const val = absent ? 'AB' : String(l.val);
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
    for (const [i, l] of lines.entries()) {
      const row = rows[i] as MarkRow;
      this.expectIdentity(row, l, i + 1);
      this.expectMarks(row, l);
    }
    await expect(this.summary).toContainText(markSummary(lines));
    await expect(this.missingNotice).toHaveCount(0);
  }

  /* ---------- export and upload ---------- */

  async exportFile(): Promise<Download> {
    const download = this.page.waitForEvent('download');
    await this.exportButton.click();
    return download;
  }

  /** Exports the sheet on screen and saves it as `file`. */
  async exportTo(file: string): Promise<string> {
    const download = await this.exportFile();
    await download.saveAs(file);
    return file;
  }

  async openUpload(): Promise<void> {
    await this.uploadButton.click();
    await expect(this.dialog.getByText(MARK_ENTRY_TEXT.uploadTitle, { exact: true })).toBeVisible();
  }

  /** Chooses the file in the open upload dialog and waits for the check (a dry run that saves nothing). */
  async chooseFile(file: string): Promise<void> {
    const checked = this.page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/api/mark-entry/import') && r.url().includes('dryRun=true'));
    await this.dialog.getByLabel('Excel file').setInputFiles(file);
    await checked;
    await expect(this.dialog.getByText('Checking the file…')).toHaveCount(0);
  }

  get dialogStatus(): Locator {
    return this.dialog.getByRole('status');
  }

  /** The check's row-by-row table in the dialog: Row, Register Number, Paper, Goes to, Problems / notes. */
  get checkRows(): Locator {
    return this.dialog.getByRole('table').getByRole('row').filter({ has: this.page.getByRole('cell') });
  }

  async closeUpload(): Promise<void> {
    await this.dialog.getByRole('button', { name: /^(Cancel|Close)$/ }).last().click();
    await expect(this.dialog).toHaveCount(0);
  }

  /** Uploads a sheet whose every row is correct: checked, imported, and the dialog closed. */
  async upload(file: string, rows: number): Promise<void> {
    await this.openUpload();
    await this.chooseFile(file);
    await expect(this.dialogStatus).toHaveText(`All ${rows} rows are correct and ready to import.`);
    const saved = this.page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/api/mark-entry/import') && r.url().includes('dryRun=false'));
    await this.dialog.getByRole('button', { name: `Import ${rows} ${MARK_ENTRY_TEXT.noun}`, exact: true }).click();
    expect((await saved).ok(), 'the mark sheet must be saved').toBe(true);
    await expect(this.dialogStatus).toHaveText(`Imported ${rows} ${MARK_ENTRY_TEXT.noun}.`);
    await this.closeUpload();
  }

  /** The plan's CIA and VAL marks for the lines of an exported sheet (OEX stays empty: no online exam). */
  static planCells(l: MarkLine): { 'CIA Mark': number; 'VAL Mark': number | string; 'OEX Mark': null } {
    return { 'CIA Mark': l.cia, 'VAL Mark': l.val, 'OEX Mark': null };
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * The marks of one branch in one cycle. Papers whose marks are in are only checked against the plan (a different mark
   * fails: it is never overwritten). Papers still without marks, or whose valuation mark was cleared by Individual Mark
   * Entry, are filled from the plan into the sheet Export gives (with its dummy numbers), uploaded, and every paper is
   * checked again after a fresh visit.
   */
  async ensureBranch(attempt: AttemptCycle, cycle: ExamCycleData, branch: BranchCode): Promise<EnsureResult> {
    const lines = markLinesOf(branch, attempt);
    await this.openSheet(cycle, branch);
    await expect(this.dataRows, `the ${branch} papers of ${cycle.name} (nominal roll)`).toHaveCount(lines.length);
    if (lines.length === 0) return 'verified';

    const rows = await this.readRows();
    const todo = new Set<string>();
    for (const [i, l] of lines.entries()) {
      const row = rows[i] as MarkRow;
      this.expectIdentity(row, l, i + 1);
      if (row['RES.'] === '') {
        todo.add(`${l.registerNo} ${l.subject.code}`);
        expect(row['Dummy Number'] !== '' || l.val === 'AB', `${l.registerNo} ${l.qpCode} needs its dummy number first (Dummy Numbering)`).toBe(true);
        continue;
      }
      this.expectMarks(row, l, false);
      if (row['VAL Mark'] === '' && l.val !== 'AB') todo.add(`${l.registerNo} ${l.subject.code}`);
    }
    if (todo.size === 0) return 'verified';
    expect(await this.isPublished(), `${cycle.name} is published, so its missing marks cannot be uploaded`).toBe(false);

    const exported = await this.exportTo(test.info().outputPath(markSheetFileName(branch)));
    const exportedLines = await readMarkSheet(exported);
    expect(exportedLines.map((x) => `${x['Register Number']} ${x['Sub.Code']}`)).toEqual(lines.map((l) => `${l.registerNo} ${l.subject.code}`));
    const byKey = new Map(lines.map((l) => [`${l.registerNo} ${l.subject.code}`, l]));
    const file = await writeMarkSheet(exported, `marks-${cycle.year}-${cycle.semester}-${cycle.term.replace(/ /g, '')}-${branch}.xlsx`, (x) => {
      const key = `${x['Register Number']} ${x['Sub.Code']}`;
      return todo.has(key) ? MarkEntryPage.planCells(byKey.get(key) as MarkLine) : 'drop';
    });
    await this.upload(file, todo.size);

    await this.openSheet(cycle, branch);
    await this.expectSheet(lines);
    return 'created';
  }

  /** Both branches' marks in a cycle: a semester's own end-semester cycle, or the supplementary one (pass its data). */
  async ensureCycle(attempt: AttemptCycle, cycle: ExamCycleData): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const branch of ['CSE', 'ECE'] as const) result[`${cycle.name} ${branch}`] = await this.ensureBranch(attempt, cycle, branch);
    return result;
  }

  async ensureSemester(semesterNo: number): Promise<Record<string, EnsureResult>> {
    return this.ensureCycle(semesterNo, cycleOfSemester(semesterNo));
  }
}
