import { Locator, Page, expect } from '@playwright/test';
import { BATCH2022, ExamCycleData, batchKey, batchSemester, batchesInExam, cycleOfSemester, cycleOptionLabel } from '../../test-data';
import { AnalysisLine, DEFAULT_ALLOWANCE, DEGREE, MODERATION_TEXT, ModerationExpectation, ModerationLine, expectedModeration } from '../../test-data/results/moderation.data';
import { onceConfirm } from '../../utils/confirm';
import { BasePage } from '../BasePage';
import type { EnsureResult } from '../setup/ProgrammesBranchesPage';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const num = (n: number | null) => (n === null ? '–' : String(n));

/** An analysis table's rows as shown and printed. */
export const analysisRows = (lines: AnalysisLine[]): string[][] =>
  lines.map((l, i) => [String(i + 1), l.label, String(l.registered), String(l.passedBefore), String(l.passPercentBefore), String(l.passedAfter), String(l.totalAfter), String(l.passPercentAfter)]);

/** The eligible students' rows as shown and printed (the tick boxes come after them, on screen only). */
export const eligibleRows = (rows: ModerationLine[], applied = 0): string[][] =>
  rows.map((r, i) => {
    const l = r.line;
    const s = l.subject;
    return [
      String(i + 1), r.branchName, l.registerNo, String(s.semester), s.code, num(s.credits), num(s.internalMax), num(s.internalMin), num(l.cia),
      num(s.externalMax), num(s.externalMin), num(l.val === 'AB' ? null : l.val), num(s.totalMin), num(l.total), String(r.required), applied > 0 ? `+${applied}` : '',
    ];
  });

/**
 * Moderation (RS-01): who fails exactly one subject of a semester by no more than the allowed marks. Run shows the
 * eligible students and the analysis without saving; Update adds the marks to the ticked rows as one run; Reverse
 * takes the latest run back.
 */
export class ModerationPage extends BasePage {
  readonly path = '/results/moderation';

  readonly region: Locator;
  readonly cycleSelect: Locator;
  readonly batchSelect: Locator;
  readonly degreeSelect: Locator;
  readonly semesterSelect: Locator;
  readonly allowanceInput: Locator;
  readonly subjectMaxInput: Locator;

  readonly runButton: Locator;
  readonly updateButton: Locator;
  readonly reverseButton: Locator;
  readonly pdfButton: Locator;
  /** The APPLIED badge, while the latest run of the scope stands. */
  readonly appliedBadge: Locator;
  readonly note: Locator;
  readonly alert: Locator;
  /** "Eligible students (N)" with its table, or the "No student is eligible" line. */
  readonly eligibleHeading: Locator;
  readonly eligibleTable: Locator;
  readonly courseTable: Locator;
  readonly subjectTable: Locator;

  constructor(page: Page) {
    super(page);
    this.region = page.getByRole('region', { name: 'Moderation' });
    this.cycleSelect = page.locator('#mo-cycle');
    this.batchSelect = page.locator('#mo-batch');
    this.degreeSelect = page.locator('#mo-level');
    this.semesterSelect = page.locator('#mo-sem');
    this.allowanceInput = page.locator('#mo-allow');
    this.subjectMaxInput = page.locator('#mo-subject');

    const button = (name: string) => this.region.getByRole('button', { name, exact: true });
    this.runButton = button('Run');
    this.updateButton = button('Update');
    this.reverseButton = button('Reverse');
    this.pdfButton = button('PDF');
    this.appliedBadge = this.region.getByRole('status').filter({ hasText: /^APPLIED$/ });
    this.note = this.region.getByRole('status').filter({ hasText: /^(Moderation marks were added|The latest moderation was reversed)/ });
    this.alert = this.region.getByRole('alert');
    this.eligibleHeading = this.region.getByRole('heading', { name: /^Eligible students \(\d+\)$/ });
    this.eligibleTable = this.region.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'REQ.', exact: true }) });
    // The two analysis tables are told apart by their label column; the eligible table also has "Programme", but has REQ.
    const header = (name: string) => page.getByRole('columnheader', { name, exact: true });
    this.courseTable = this.region.getByRole('table').filter({ has: header('Programme'), hasNot: header('REQ.') });
    this.subjectTable = this.region.getByRole('table').filter({ has: header('Subject code') });
  }

  /* ---------- navigation and filters ---------- */

  /** A fresh visit; the first view (filters and the current cycle's own result) comes in one call. */
  async open(): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/moderation/screen'));
    await this.goto();
    await screen;
    await expect(this.region.getByText('Loading…')).toHaveCount(0);
  }

  async cycleValue(cycle: ExamCycleData): Promise<string> {
    const option = this.cycleSelect.locator('option', { hasText: new RegExp(`^${escape(cycleOptionLabel(cycle))}( \\(current\\))?$`) });
    await expect(option, `cycle ${cycle.name} must be offered`).toHaveCount(1);
    return (await option.getAttribute('value')) as string;
  }

  /** Picks the cycle, the batch (2022 unless another is given), the degree, the batch's semester and the allowances (the default ones unless given). */
  async choose(cycle: ExamCycleData, semesterNo: number, maxPerSemester = DEFAULT_ALLOWANCE, maxPerSubject: number | null = null, batch: number = BATCH2022.year): Promise<void> {
    const value = await this.cycleValue(cycle);
    if ((await this.cycleSelect.inputValue()) !== value) await this.cycleSelect.selectOption(value);
    if ((await this.batchSelect.inputValue()) !== String(batch)) await this.batchSelect.selectOption(String(batch));
    const degree = await this.degreeSelect.locator('option', { hasText: DEGREE }).first().getAttribute('value');
    if ((await this.degreeSelect.inputValue()) !== degree) await this.degreeSelect.selectOption(degree as string);
    if ((await this.semesterSelect.inputValue()) !== String(semesterNo)) await this.semesterSelect.selectOption(String(semesterNo));
    if ((await this.allowanceInput.inputValue()) !== String(maxPerSemester)) await this.allowanceInput.fill(String(maxPerSemester));
    const subject = maxPerSubject === null ? '' : String(maxPerSubject);
    if ((await this.subjectMaxInput.inputValue()) !== subject) await this.subjectMaxInput.fill(subject);
  }

  /** Run: works out who is eligible (saves nothing). */
  async run(): Promise<void> {
    const ran = this.page.waitForResponse((r) => r.request().method() === 'GET' && /\/api\/moderation\?/.test(r.url()));
    await this.runButton.click();
    expect((await ran).ok(), 'Run must work').toBe(true);
    await expect(this.runButton).toHaveText('Run');
  }

  /** Opens the screen and runs a semester (in its own end-semester cycle unless another is given). */
  async runSemester(semesterNo: number, maxPerSemester = DEFAULT_ALLOWANCE, maxPerSubject: number | null = null, cycle = cycleOfSemester(semesterNo)): Promise<void> {
    await this.open();
    await this.choose(cycle, semesterNo, maxPerSemester, maxPerSubject);
    await this.run();
  }

  /* ---------- what Run shows ---------- */

  /** A summary tile: its label and, under it, the value (the tiles come before the analysis tables, whose headers repeat some labels). */
  tile(label: string): Locator {
    return this.region.getByText(label, { exact: true }).first().locator('..');
  }

  rowTick(row: ModerationLine): Locator {
    return this.region.getByRole('checkbox', { name: `Select ${row.line.registerNo} ${row.line.subject.code}`, exact: true });
  }

  async expectSummary(e: ModerationExpectation): Promise<void> {
    const s = e.summary;
    await expect(this.tile('Total registered')).toContainText(String(s.registered));
    await expect(this.tile('Passed')).toContainText(String(s.passedBefore));
    await expect(this.tile('Pass %')).toContainText(String(s.passPercentBefore));
    await expect(this.tile('Beneficiary')).toContainText(String(s.passedAfter));
    await expect(this.tile('After moderation')).toContainText(`${s.totalAfter} (${s.passPercentAfter}%)`);
  }

  async expectAnalysis(table: Locator, lines: AnalysisLine[]): Promise<void> {
    const rows = table.getByRole('row').filter({ has: this.page.getByRole('cell') });
    await expect(rows).toHaveCount(lines.length);
    const cells = await rows.evaluateAll((rs) => rs.map((r) => Array.from(r.querySelectorAll('td')).map((td) => (td.textContent ?? '').trim())));
    expect(cells).toEqual(analysisRows(lines));
  }

  /** The eligible rows: programme, register number, semester, subject, credits, maxima, marks, REQ. and Applied. */
  async expectEligible(rows: ModerationLine[], applied = 0): Promise<void> {
    await expect(this.eligibleHeading).toHaveText(`Eligible students (${rows.length})`);
    if (rows.length === 0) {
      await expect(this.region.getByText(MODERATION_TEXT.noneEligible)).toBeVisible();
      return;
    }
    const body = this.eligibleTable.getByRole('row').filter({ has: this.page.getByRole('cell') });
    await expect(body).toHaveCount(rows.length);
    const cells = await body.evaluateAll((rs) => rs.map((r) => Array.from(r.querySelectorAll('td')).slice(0, 16).map((td) => (td.textContent ?? '').trim())));
    expect(cells).toEqual(eligibleRows(rows, applied));
  }

  /** Everything Run shows against the plan. */
  async expectResult(e: ModerationExpectation, applied = 0): Promise<void> {
    await this.expectSummary(e);
    await this.expectEligible(e.rows, applied);
    await this.expectAnalysis(this.courseTable, e.course);
    await this.expectAnalysis(this.subjectTable, e.subject);
  }

  async isPublished(): Promise<boolean> {
    return this.alert.filter({ hasText: MODERATION_TEXT.published }).isVisible();
  }

  /* ---------- update and reverse ---------- */

  async update(): Promise<void> {
    const done = this.page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/api/moderation/update'));
    await this.updateButton.click();
    expect((await done).ok(), `Update failed: ${await this.alert.allTextContents()}`).toBe(true);
    await expect(this.note).toHaveText(MODERATION_TEXT.updated);
    await expect(this.appliedBadge).toBeVisible();
  }

  async reverse(): Promise<void> {
    const done = this.page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/api/moderation/reverse'));
    onceConfirm(this.page, (d) => d.accept());
    await this.reverseButton.click();
    expect((await done).ok(), `Reverse failed: ${await this.alert.allTextContents()}`).toBe(true);
    await expect(this.note).toHaveText(MODERATION_TEXT.reversed);
    await expect(this.appliedBadge).toHaveCount(0);
  }

  /** Takes back a run a test applied, if it still stands (for try/finally clean-up). */
  async reverseIfApplied(semesterNo: number, cycle = cycleOfSemester(semesterNo)): Promise<void> {
    await this.open();
    await this.choose(cycle, semesterNo);
    await this.run();
    if (await this.appliedBadge.isVisible()) await this.reverse();
  }

  /* ---------- ensure: there is nothing to create, only to verify ---------- */

  /**
   * An exam's moderation as the examination board decided it, batch by batch (each in its own semester): Run with the
   * default allowance shows exactly the students the plan makes eligible, and NO moderation is applied (the planned
   * failures stay failures). An applied run fails the check rather than being reversed: it would mean marks the plan
   * does not have.
   */
  async ensureSemester(exam: number): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const batch of batchesInExam(exam)) {
      const semesterNo = batchSemester(batch, exam);
      await this.open();
      await this.choose(cycleOfSemester(exam), semesterNo, DEFAULT_ALLOWANCE, null, batch);
      await this.run();
      await expect(this.appliedBadge, `no moderation may be applied to semester ${semesterNo} of batch ${batch}: the marks plan has none`).toHaveCount(0);
      await this.expectResult(expectedModeration(exam, DEFAULT_ALLOWANCE, null, batch));
      result[batchKey(batch, `semester ${semesterNo} moderation (none applied)`)] = 'verified';
    }
    return result;
  }
}
