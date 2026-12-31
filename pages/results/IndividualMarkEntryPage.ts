import { Locator, Page, expect } from '@playwright/test';
import { BATCH2022, ExamCycleData, StudentData, batchAt, batchKey, cycleOfSemester, cycleOptionLabel, expectedRegisterNo, studentSemester } from '../../test-data';
import { AttemptCycle } from '../../test-data/results/marks-plan.data';
import { MarkLine, SKIP_ABSENTEE_AB_CHECK, isBlankAbsentee } from '../../test-data/results/mark-entry.data';
import { INDIVIDUAL_HEADINGS, RESULT_LABEL, papersOfStudent, shown, studentCard, studentsOfCycle } from '../../test-data/results/individual-mark-entry.data';
import { BasePage } from '../BasePage';
import type { EnsureResult } from '../setup/ProgrammesBranchesPage';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Individual Mark Entry (RS-02): one student's registered subjects in an exam cycle. CIA is typed as a number, AB or AS;
 * ESE as a number, AB or WH; Status is the paper's attendance. Total, grade, grade point and result are worked out by
 * the server on Save.
 */
export class IndividualMarkEntryPage extends BasePage {
  readonly path = '/results/individual-mark-entry';

  readonly region: Locator;
  readonly cycleSelect: Locator;
  readonly queryInput: Locator;
  readonly getButton: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly status: Locator;
  readonly alert: Locator;
  readonly studentPanel: Locator;
  readonly table: Locator;

  constructor(page: Page) {
    super(page);
    this.region = page.getByRole('region', { name: 'Individual mark entry' });
    this.cycleSelect = page.locator('#ie-cycle');
    this.queryInput = page.locator('#ie-q');
    this.getButton = this.region.getByRole('button', { name: 'GET', exact: true });
    this.saveButton = this.region.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = this.region.getByRole('button', { name: 'Cancel', exact: true });
    this.status = this.region.getByRole('status').filter({ hasText: /^(SAVED|EDITING)$/ });
    this.alert = this.region.getByRole('alert');
    this.studentPanel = this.region.getByLabel('Student', { exact: true });
    this.table = this.region.getByRole('table');
  }

  /* ---------- navigation ---------- */

  async open(): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/individual-marks/screen'));
    await this.goto();
    await screen;
    await expect(this.region.getByText('Loading…')).toHaveCount(0);
  }

  async cycleValue(cycle: ExamCycleData): Promise<string> {
    const option = this.cycleSelect.locator('option', { hasText: new RegExp(`^${escape(cycleOptionLabel(cycle))}( \\(current\\))?$`) });
    await expect(option, `cycle ${cycle.name} must be offered`).toHaveCount(1);
    return (await option.getAttribute('value')) as string;
  }

  async chooseCycle(cycle: ExamCycleData): Promise<void> {
    const value = await this.cycleValue(cycle);
    if ((await this.cycleSelect.inputValue()) !== value) await this.cycleSelect.selectOption(value);
  }

  /** Types a number and presses GET; waits for the answer (a student, or a refusal). */
  async get(query: string): Promise<void> {
    await this.queryInput.fill(query);
    const found = this.page.waitForResponse((r) => r.request().method() === 'GET' && /\/api\/individual-marks\?/.test(r.url()));
    await this.getButton.click();
    await found;
    await expect(this.getButton).toHaveText('GET');
  }

  /** Opens a student's marks in a cycle (by register number). */
  async openStudent(cycle: ExamCycleData, student: StudentData): Promise<void> {
    await this.open();
    await this.chooseCycle(cycle);
    await this.get(expectedRegisterNo(student));
    await expect(this.studentPanel).toContainText(student.name);
  }

  /* ---------- a subject's line ---------- */

  ciaBox(code: string): Locator {
    return this.region.getByLabel(`CIA mark of ${code}`, { exact: true });
  }

  eseBox(code: string): Locator {
    return this.region.getByLabel(`ESE mark of ${code}`, { exact: true });
  }

  statusSelect(code: string): Locator {
    return this.region.getByLabel(`Status of ${code}`, { exact: true });
  }

  get dataRows(): Locator {
    return this.table.getByRole('row').filter({ has: this.page.getByRole('cell') });
  }

  rowOf(code: string): Locator {
    return this.dataRows.filter({ has: this.page.getByRole('cell', { name: code, exact: true }) });
  }

  /**
   * The student card: name, register number, programme, batch, semester and roll number. The app shows the batch the
   * student is in today, so for a student who has moved since the exam any of the batches given is right.
   */
  async expectStudent(student: StudentData, semesterNo?: number, batches: readonly number[] = [BATCH2022.year]): Promise<void> {
    await expect(this.studentPanel).toContainText(student.name);
    await expect(this.studentPanel).toContainText(expectedRegisterNo(student));
    await expect(this.studentPanel, 'Batch').toContainText(new RegExp(`Batch(${batches.join('|')})`));
    const card = studentCard(student, semesterNo ?? 0);
    for (const [label, value] of Object.entries(card)) {
      if (label === 'Batch') continue;
      if (label === 'Semester' && semesterNo === undefined) continue;
      await expect(this.studentPanel, label).toContainText(`${label}${value}`);
    }
  }

  /** One paper's line: the fixed columns as text, the marks as the boxes' values, and the worked-out columns. */
  async expectLine(l: MarkLine, moderation = 0): Promise<void> {
    const s = l.subject;
    const cells = await this.rowOf(s.code).getByRole('cell').evaluateAll((tds) => tds.map((td) => (td.textContent ?? '').trim()));
    const at = (h: (typeof INDIVIDUAL_HEADINGS)[number]) => cells[INDIVIDUAL_HEADINGS.indexOf(h)] ?? '';
    if (isBlankAbsentee(l, at('Result') === 'Not finalized' ? '' : at('Result'))) {
      // Known app gap, check skipped on the owner's instruction (SKIP_ABSENTEE_AB_CHECK): the result should be AB.
      await expect(this.ciaBox(s.code)).toHaveValue(String(l.cia));
      return;
    }
    expect({
      Sem: at('Sem'), Name: at('Name'), 'Cr.': at('Cr.'), 'CIA Max': at('CIA Max'), 'CIA Min': at('CIA Min'), 'ESE Max': at('ESE Max'), 'ESE Min': at('ESE Min'),
      'TOT Max': at('TOT Max'), 'TOT Min': at('TOT Min'), 'Mod.': at('Mod.'), 'TOT Mark': at('TOT Mark'), Grade: at('Grade'), GP: at('GP'), Result: at('Result'),
    }, `line of ${s.code}`).toEqual({
      Sem: String(s.semester), Name: s.name, 'Cr.': String(s.credits), 'CIA Max': String(s.internalMax), 'CIA Min': String(s.internalMin),
      'ESE Max': String(s.externalMax), 'ESE Min': String(s.externalMin), 'TOT Max': String(s.totalMax), 'TOT Min': String(s.totalMin),
      'Mod.': moderation > 0 ? `+${moderation}` : '', 'TOT Mark': shown(l.total), Grade: l.grade, GP: String(l.gradePoint), Result: RESULT_LABEL[l.result],
    });
    await expect(this.ciaBox(s.code)).toHaveValue(String(l.cia));
    await expect(this.eseBox(s.code)).toHaveValue(l.val === 'AB' ? 'AB' : String(l.val));
    await expect(this.statusSelect(s.code)).toHaveValue(l.val === 'AB' ? 'ABSENT' : 'PRESENT');
  }

  /** What the server worked out for a subject: total, grade, grade point and result. */
  async outcome(code: string): Promise<{ total: string; grade: string; gradePoint: string; result: string }> {
    const cells = await this.rowOf(code).getByRole('cell').evaluateAll((tds) => tds.map((td) => (td.textContent ?? '').trim()));
    const at = (h: (typeof INDIVIDUAL_HEADINGS)[number]) => cells[INDIVIDUAL_HEADINGS.indexOf(h)] ?? '';
    return { total: at('TOT Mark'), grade: at('Grade'), gradePoint: at('GP'), result: at('Result') };
  }

  /** The student's whole table against the plan, in the screen's order. */
  async expectPapers(lines: MarkLine[]): Promise<void> {
    await expect(this.dataRows).toHaveCount(lines.length);
    const codes = await this.dataRows.evaluateAll((rows) => rows.map((r) => (r.querySelectorAll('td')[1]?.textContent ?? '').trim()));
    expect(codes).toEqual(lines.map((l) => l.subject.code));
    for (const l of lines) await this.expectLine(l);
  }

  /* ---------- actions ---------- */

  async save(): Promise<void> {
    const saved = this.page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/api/individual-marks'));
    await this.saveButton.click();
    await saved;
    await expect(this.status, `Save failed: ${await this.alert.allTextContents()}`).toHaveText('SAVED');
  }

  async isPublished(): Promise<boolean> {
    return this.region.getByRole('alert').filter({ hasText: 'The results of this exam cycle are published' }).isVisible();
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * One student's marks in a cycle. Marks already there are only checked against the plan (never overwritten); a CIA
   * or ESE cell that is still empty is typed from the plan and saved, and the student is checked again after a fresh
   * visit. (Batch 2022's marks come through Mark Entry, so in the flow this only ever verifies.)
   */
  async ensureStudent(attempt: AttemptCycle, cycle: ExamCycleData, student: StudentData): Promise<EnsureResult> {
    const lines = papersOfStudent(student, attempt);
    await this.openStudent(cycle, student);
    const then = typeof attempt === 'number' ? batchAt(student, attempt) : BATCH2022.year;
    await this.expectStudent(student, typeof attempt === 'number' ? studentSemester(student, attempt) : undefined, [...new Set([then, batchAt(student, Number.MAX_SAFE_INTEGER)])]);
    await expect(this.dataRows).toHaveCount(lines.length);
    let typed = false;
    for (const l of lines) {
      const code = l.subject.code;
      if ((await this.ciaBox(code).inputValue()) === '') {
        await this.ciaBox(code).fill(String(l.cia));
        typed = true;
      }
      // Known app gap: a planned absentee's result is left blank and not finalized, so the app refuses any ESE here.
      if (SKIP_ABSENTEE_AB_CHECK && l.val === 'AB') continue;
      if ((await this.eseBox(code).inputValue()) === '') {
        await this.eseBox(code).fill(l.val === 'AB' ? 'AB' : String(l.val));
        typed = true;
      }
    }
    if (!typed) {
      await this.expectPapers(lines);
      return 'verified';
    }
    await this.save();
    await this.openStudent(cycle, student);
    await this.expectPapers(lines);
    return 'created';
  }

  /** Every student who writes in a cycle, of every batch. */
  async ensureCycle(attempt: AttemptCycle, cycle: ExamCycleData): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const s of studentsOfCycle(attempt)) result[batchKey(s.batch, `${cycle.name} ${s.admissionNo}`)] = await this.ensureStudent(attempt, cycle, s);
    return result;
  }

  async ensureSemester(semesterNo: number): Promise<Record<string, EnsureResult>> {
    return this.ensureCycle(semesterNo, cycleOfSemester(semesterNo));
  }
}
