import { Locator, Page, expect } from '@playwright/test';
import { ExamCycleData, QpLine, cycleOfSemester, cycleOptionLabel, expectedQpLines } from '../../test-data';
import { BasePage } from '../BasePage';
import type { EnsureResult } from '../setup/ProgrammesBranchesPage';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Question Paper Code Assignment (EP-04): the Q.P. code of every subject written in an exam cycle. Typing a code on one
 * line sets it for every line of that subject code; it is kept for that subject code's later exams.
 */
export class QuestionPaperCodeAssignmentPage extends BasePage {
  readonly path = '/exam-preparation/qp-code-assignment';

  readonly cycleSelect: Locator;
  readonly courseSelect: Locator;
  readonly subjectsSelect: Locator;
  readonly studentsSelect: Locator;
  readonly onlyBlankBox: Locator;

  readonly status: Locator;
  readonly alert: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly clearButton: Locator;
  readonly autoGenerateButton: Locator;

  readonly table: Locator;
  /** "N lines · M subject codes · K without a question paper code". */
  readonly summary: Locator;

  constructor(page: Page) {
    super(page);
    this.cycleSelect = page.locator('#qp-cycle');
    this.courseSelect = page.locator('#qp-branch');
    this.subjectsSelect = page.locator('#qp-kind');
    this.studentsSelect = page.locator('#qp-registration');
    this.onlyBlankBox = page.getByRole('checkbox', { name: 'Only those without a Q.P. code' });

    this.status = page.getByRole('status').filter({ hasText: /^(SAVED|EDITING)$/ });
    this.alert = page.getByRole('alert');
    this.saveButton = page.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = page.getByRole('button', { name: 'Cancel', exact: true });
    this.autoGenerateButton = page.getByRole('button', { name: 'Auto-generate', exact: true });
    this.clearButton = page.getByRole('button', { name: 'Clear codes', exact: true });

    this.table = page.getByRole('region', { name: 'Question paper code assignment' }).getByRole('table');
    this.summary = page.getByText(/^\d+ lines · \d+ subject codes · /);
  }

  /* ---------- navigation ---------- */

  async open(): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/qp-codes/screen'));
    await this.goto();
    await screen;
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  /** The value of a cycle's option (its label gains " (current)" while it is the current cycle). */
  async cycleValue(cycle: ExamCycleData): Promise<string> {
    const option = this.cycleSelect.locator('option', { hasText: new RegExp(`^${escape(cycleOptionLabel(cycle))}( \\(current\\))?$`) });
    await expect(option, `cycle ${cycle.name} must be offered`).toHaveCount(1);
    return (await option.getAttribute('value')) as string;
  }

  /** Chooses the exam cycle (one more call when it is not the one the screen opened on). */
  async showCycle(cycle: ExamCycleData): Promise<void> {
    const value = await this.cycleValue(cycle);
    if ((await this.cycleSelect.inputValue()) !== value) {
      const loaded = this.page.waitForResponse((r) => r.request().method() === 'GET' && /\/api\/qp-codes\?/.test(r.url()));
      await this.cycleSelect.selectOption(value);
      await loaded;
    }
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  async openSemester(semesterNo: number): Promise<void> {
    await this.open();
    await this.showCycle(cycleOfSemester(semesterNo));
  }

  /* ---------- lines ---------- */

  /** The Q.P. code box of a subject as one batch of one department writes it. */
  codeBox(line: Pick<QpLine, 'subject' | 'course'> & { batchYear: number | null }): Locator {
    return this.page.getByRole('textbox', { name: `Q.P. code of ${line.subject.code}, ${line.course} ${line.batchYear ?? ''}`, exact: true });
  }

  /** The table row a code box is in. */
  rowOf(line: Pick<QpLine, 'subject' | 'course' | 'batchYear'>): Locator {
    return this.table.getByRole('row').filter({ has: this.codeBox(line) });
  }

  get lineRows(): Locator {
    return this.table.getByRole('row').filter({ has: this.page.getByRole('cell') });
  }

  async expectSummary(lines: number, subjectCodes: number, blank: number): Promise<void> {
    await expect(this.summary).toContainText(`${lines} lines · ${subjectCodes} subject codes · ${blank} without a question paper code`);
  }

  /** Each line: course, batch, subject name, semester, units and code (blank when `withCodes` is false). */
  async expectLines(lines: QpLine[], withCodes = true): Promise<void> {
    await expect(this.lineRows).toHaveCount(lines.length);
    for (const l of lines) {
      const cells = this.rowOf(l).getByRole('cell');
      await expect(cells.nth(1)).toHaveText(l.course);
      await expect(cells.nth(2)).toHaveText(new RegExp(`^${l.batchYear}${l.arrear ? '\\s*Arrear' : ''}$`));
      await expect(cells.nth(3)).toHaveText(l.subject.name);
      await expect(cells.nth(4)).toHaveText(String(l.subject.semester));
      // "registered / eligible": eligible counts the class as it is today, so it can have grown since the exam.
      await expect(cells.nth(5)).toHaveText(new RegExp(`^(${[l.units, l.laterUnits ?? l.units].map(escape).join('|')})$`));
      await expect(cells.nth(6)).toHaveText(l.subject.code);
      await expect(this.codeBox(l)).toHaveValue(withCodes ? l.qpCode : '');
    }
  }

  async save(): Promise<void> {
    await this.saveButton.click();
    await expect(this.status, `Save failed: ${await this.alert.allTextContents()}`).toHaveText('SAVED');
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * Every subject written in a semester's exam has its Q.P. code. Codes already there are only checked (a different
   * code fails the check: it is never overwritten); blank ones are typed and saved, then checked after a fresh visit.
   */
  async ensureSemester(semesterNo: number): Promise<Record<string, EnsureResult>> {
    const lines = expectedQpLines(semesterNo);
    await this.openSemester(semesterNo);
    await expect(this.lineRows).toHaveCount(lines.length);

    const result: Record<string, EnsureResult> = {};
    for (const l of lines) {
      const box = this.codeBox(l);
      const current = await box.inputValue();
      if (current === '') {
        await box.fill(l.qpCode);
        result[l.subject.code] = 'created';
      } else {
        expect(current, `Q.P. code of ${l.subject.code}`).toBe(l.qpCode);
        // Two batches' lines of one subject share the code: typing it on the first line filled the second.
        result[l.subject.code] ??= 'verified';
      }
    }
    if (Object.values(result).includes('created')) {
      await this.save();
      await this.openSemester(semesterNo);
    }
    await this.expectLines(lines);
    await this.expectSummary(lines.length, new Set(lines.map((l) => l.subject.code)).size, 0);
    return result;
  }
}
