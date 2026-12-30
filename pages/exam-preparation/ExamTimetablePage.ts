import { Download, Locator, Page, expect } from '@playwright/test';
import {
  BATCH2022,
  ExamCycleData,
  SUPPLEMENTARY_CYCLE,
  TimetableEntry,
  cycleOfSemester,
  cycleOptionLabel,
  examStartDate,
  supplementaryTimetable,
  timetableOfSemester,
} from '../../test-data';
import { readRows } from '../../utils/table';
import { BasePage } from '../BasePage';
import type { EnsureResult } from '../setup/ProgrammesBranchesPage';

/** One line of the timetable as it stands on screen, saved or not. */
export interface TimetableLine {
  code: string;
  qpCode: string;
  date: string;
  session: string;
  arrear: boolean;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' });

/**
 * Exam Timetable (EP-07): the date and session of every paper of an exam cycle, current subjects and arrear subjects in
 * separate panels. It shares its entries (and the question paper codes) with Question Paper Code Assignment.
 */
export class ExamTimetablePage extends BasePage {
  readonly path = '/exam-preparation/exam-timetable';

  readonly cycleSelect: Locator;
  readonly batchSelect: Locator;
  readonly branchSelect: Locator;
  readonly subjectsSelect: Locator;

  /** The SAVED / EDITING pill (the generator's notice box is a status too, so it is told apart by its text). */
  readonly status: Locator;
  readonly notice: Locator;
  readonly alert: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly exportButton: Locator;
  readonly printButton: Locator;
  readonly abstractButton: Locator;

  readonly generateButton: Locator;
  readonly scheduleAgainBox: Locator;
  readonly gapDaysInput: Locator;
  readonly seatsInput: Locator;
  readonly startDatesButton: Locator;
  readonly saveStartsButton: Locator;

  readonly currentPanel: Locator;
  readonly arrearPanel: Locator;
  readonly abstractTable: Locator;

  readonly dayOrderBox: Locator;
  readonly clearDatesButton: Locator;
  readonly clashCheckTab: Locator;
  readonly subjectsTab: Locator;
  /** The verdict over the clash check: a green line, or a red one while somebody has a clash. */
  readonly noClashes: Locator;
  readonly clashAlert: Locator;
  readonly findStudentBox: Locator;

  constructor(page: Page) {
    super(page);
    this.cycleSelect = page.locator('#tt-cycle');
    this.batchSelect = page.locator('#tt-batch');
    this.branchSelect = page.locator('#tt-branch');
    this.subjectsSelect = page.locator('#tt-kind');

    this.status = page.getByRole('status').filter({ hasText: /^(SAVED|EDITING)$/ });
    this.notice = page.getByRole('status').filter({ has: page.getByRole('listitem') });
    this.alert = page.getByRole('alert');
    this.saveButton = page.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = page.getByRole('button', { name: 'Cancel', exact: true });
    this.exportButton = page.getByRole('button', { name: 'Export', exact: true });
    this.printButton = page.getByRole('button', { name: 'Print', exact: true });
    this.abstractButton = page.getByRole('button', { name: 'Abstract', exact: true });

    this.generateButton = page.getByRole('button', { name: 'Generate timetable' });
    this.scheduleAgainBox = page.getByRole('checkbox', { name: 'Schedule again (replace dates already set)' });
    this.gapDaysInput = page.getByRole('spinbutton', { name: 'Days between papers' });
    this.seatsInput = page.getByRole('spinbutton', { name: 'Seats per session' });
    this.startDatesButton = page.getByRole('button', { name: /^Start dates/ });
    this.saveStartsButton = page.getByRole('button', { name: 'Save start dates', exact: true });

    this.dayOrderBox = page.getByRole('checkbox', { name: 'Day order by batch' });
    this.clearDatesButton = page.getByRole('button', { name: 'Clear dates', exact: true });
    this.clashCheckTab = page.getByRole('tab', { name: 'Clash check (calendar)' });
    this.subjectsTab = page.getByRole('tab', { name: 'Subjects', exact: true });
    this.noClashes = page.getByRole('status').filter({ hasText: 'No clashes.' });
    this.clashAlert = page.getByRole('alert').filter({ hasText: / ha(s|ve) a clash/ });
    this.findStudentBox = page.getByRole('textbox', { name: 'Find a student by name or register number' });

    // Each panel is a bordered box whose heading names it; its table is the one inside.
    const panel = (title: string) => page.locator('div.rounded.border').filter({ has: page.getByRole('checkbox', { name: `Select all in ${title}`, exact: true }) });
    this.currentPanel = panel('Current subjects');
    this.arrearPanel = panel('Arrear subjects');
    this.abstractTable = page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Papers', exact: true }) });
  }

  /* ---------- navigation ---------- */

  async open(): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/exam-timetable/screen'));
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

  async showCycle(cycle: ExamCycleData): Promise<void> {
    const value = await this.cycleValue(cycle);
    if ((await this.cycleSelect.inputValue()) !== value) {
      const loaded = this.page.waitForResponse((r) => r.request().method() === 'GET' && /\/api\/exam-timetable\?/.test(r.url()));
      await this.cycleSelect.selectOption(value);
      await loaded;
    }
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  async openSemester(semesterNo: number): Promise<void> {
    await this.open();
    await this.showCycle(cycleOfSemester(semesterNo));
  }

  /**
   * Shows the papers of one batch only (the list is filtered on screen, nothing is fetched). A paper two batches write has
   * a line in each, with the same labels, so a line is always looked up within its batch.
   */
  async showBatch(batch: number): Promise<void> {
    if ((await this.batchSelect.inputValue()) !== String(batch)) await this.batchSelect.selectOption(String(batch));
    await expect(this.batchSelect).toHaveValue(String(batch));
  }

  /* ---------- a subject's line ---------- */

  dateBox(code: string): Locator {
    return this.page.getByLabel(`Exam date of ${code}`, { exact: true });
  }

  sessionSelect(code: string): Locator {
    return this.page.getByLabel(`Session of ${code}`, { exact: true });
  }

  qpBox(code: string): Locator {
    return this.page.getByLabel(`Q.P. code of ${code}`, { exact: true });
  }

  rowOf(code: string): Locator {
    return this.page.getByRole('row').filter({ has: this.page.getByRole('checkbox', { name: `Select ${code}`, exact: true }) });
  }

  panelRows(panel: Locator): Locator {
    return panel.getByRole('row').filter({ has: this.page.getByRole('cell') });
  }

  /** Sem, code, name, students (out of the department), Q.P. code, date with its weekday, session. */
  async expectEntries(entries: TimetableEntry[]): Promise<void> {
    const current = entries.filter((e) => !e.arrear);
    const arrears = entries.filter((e) => e.arrear);
    await expect(this.currentPanel).toContainText(`${current.length} subjects`);
    await expect(this.panelRows(this.currentPanel)).toHaveCount(current.length);
    if ((await this.arrearPanel.count()) > 0) {
      await expect(this.arrearPanel).toContainText(`${arrears.length} subjects`);
      await expect(this.panelRows(this.arrearPanel)).toHaveCount(arrears.length);
    }
    for (const e of entries) await this.expectEntry(e);
  }

  /** One paper's line: sem, code, name, students, Q.P. code, date with its weekday, session. */
  async expectEntry(e: TimetableEntry): Promise<void> {
    const cells = this.rowOf(e.subject.code).getByRole('cell');
    await expect(cells.nth(1)).toHaveText(String(e.subject.semester));
    await expect(cells.nth(2)).toHaveText(e.subject.code);
    await expect(cells.nth(3)).toHaveText(new RegExp(`^${escape(e.subject.name)}$`));
    await expect(cells.nth(4)).toHaveText(String(e.writers));
    await expect(this.qpBox(e.subject.code)).toHaveValue(e.qpCode);
    await expect(this.dateBox(e.subject.code)).toHaveValue(e.examDate);
    await expect(cells.nth(6)).toContainText(weekday(e.examDate));
    await expect(this.sessionSelect(e.subject.code)).toHaveValue(e.session);
  }

  /** Every line shown (of the batch chosen, or of all), read at once: its codes, date and session. */
  async shownLines(): Promise<TimetableLine[]> {
    const lines: TimetableLine[] = [];
    for (const [panel, arrear] of [[this.currentPanel, false], [this.arrearPanel, true]] as const) {
      for (const row of await readRows(panel.locator('tbody > tr'))) {
        const box = (label: string) => row.boxes.find((b) => b.label.startsWith(label))?.value ?? '';
        lines.push({ code: row.cells[2] ?? '', qpCode: box('Q.P. code of '), date: box('Exam date of '), session: box('Session of '), arrear });
      }
    }
    return lines;
  }

  /** A paper's line as it is printed: tick box, sem, code, name, students, Q.P. code, date with its weekday, session. */
  static printedLine(e: TimetableEntry): string[] {
    return ['', String(e.subject.semester), e.subject.code, e.subject.name, String(e.writers), e.qpCode, `${e.examDate} ${weekday(e.examDate)}`, e.session === 'FORENOON' ? 'FN' : 'AN'];
  }

  /* ---------- day order and clash check ---------- */

  /** The exam day a batch writes its first regular paper on ("Day order by batch"). */
  dayBox(batch: number): Locator {
    return this.page.locator(`#tt-day-${batch}`);
  }

  /** A number over the clash check: "Exam days", "Papers with a date", "Students with a clash" ... */
  async expectTile(label: string, value: number): Promise<void> {
    await expect(this.page.getByText(label, { exact: true }).locator('xpath=following-sibling::div'), label).toHaveText(String(value));
  }

  /** The line of one exam day in the clash check's calendar. */
  calendarRow(date: string): Locator {
    return this.page.getByRole('row').filter({ has: this.page.getByRole('button', { name: /No clash|student/ }) }).filter({ hasText: date.split('-').reverse().join('-') });
  }

  /** One student's own timetable in the clash check, as [date, forenoon, afternoon] rows. */
  async studentTimetable(registerNo: string): Promise<string[][]> {
    await this.findStudentBox.fill(registerNo);
    await this.page.getByRole('button', { name: new RegExp(`· ${registerNo}$`) }).click();
    const table = this.page.getByRole('table').filter({ has: this.page.getByRole('columnheader', { name: 'Afternoon', exact: true }) });
    await expect(table).toBeVisible();
    return (await readRows(table.locator('tbody > tr'))).map((r) => r.cells);
  }

  /* ---------- start dates ---------- */

  startDateBox(branchName: string): Locator {
    return this.page.getByLabel(`Start date of ${branchName}`, { exact: true });
  }

  async showStartDates(): Promise<void> {
    if ((await this.startDatesButton.getAttribute('aria-expanded')) !== 'true') await this.startDatesButton.click();
  }

  async saveStartDates(): Promise<void> {
    const saved = this.page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/api/exam-timetable/starts'));
    await this.saveStartsButton.click();
    expect((await saved).ok(), 'start dates must save').toBe(true);
    await expect(this.saveStartsButton).toBeDisabled();
  }

  /** Puts a department's start date back after a test cleared it (does nothing when it is already set). */
  async restoreStartDate(semesterNo: number, branchName: string, date: string): Promise<void> {
    await this.openSemester(semesterNo);
    await this.showStartDates();
    if ((await this.startDateBox(branchName).inputValue()) === '') {
      await this.startDateBox(branchName).fill(date);
      await this.saveStartDates();
    }
  }

  /* ---------- actions ---------- */

  async save(): Promise<void> {
    await this.saveButton.click();
    await expect(this.status, `Save failed: ${await this.alert.allTextContents()}`).toHaveText('SAVED');
  }

  async generate(): Promise<void> {
    const done = this.page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/api/exam-timetable/generate'));
    await this.generateButton.click();
    await done;
  }

  async exportFile(): Promise<Download> {
    const download = this.page.waitForEvent('download');
    await this.exportButton.click();
    return download;
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * The published timetable of an exam: each department's start date and every paper's date and session, batch by batch.
   * Values already there are only checked (a different one fails: it is never overwritten); missing ones are entered,
   * saved, and checked again after a fresh visit. A paper two batches write is dated once: the app gives both lines the
   * same date and session.
   */
  async ensureSemester(semesterNo: number): Promise<Record<string, EnsureResult>> {
    // Since the dev change of 2026-12-21 the screen lists written (theory) papers only; practicals and projects have
    // their own schedule and no row here.
    const entries = timetableOfSemester(semesterNo).filter((e) => e.written);
    const start = examStartDate(semesterNo);
    const result: Record<string, EnsureResult> = {};
    await this.openSemester(semesterNo);

    await this.showStartDates();
    let startsMissing = false;
    for (const b of BATCH2022.branches) {
      const box = this.startDateBox(b.name);
      const value = await box.inputValue();
      if (value === '') {
        await box.fill(start);
        startsMissing = true;
      } else {
        expect(value, `start date of ${b.name}`).toBe(start);
      }
    }
    result['start dates'] = startsMissing ? 'created' : 'verified';
    if (startsMissing) await this.saveStartDates();

    const batches = [...new Set(entries.map((e) => e.batch))];
    for (const batch of batches) {
      await this.showBatch(batch);
      for (const e of entries.filter((x) => x.batch === batch)) {
        const code = e.subject.code;
        await expect(this.qpBox(code), `${code} needs its Q.P. code first (Question Paper Code Assignment)`).toHaveValue(e.qpCode);
        const date = await this.dateBox(code).inputValue();
        const session = await this.sessionSelect(code).inputValue();
        if (date === '' && session === '') {
          await this.dateBox(code).fill(e.examDate);
          await this.sessionSelect(code).selectOption(e.session);
          result[code] = 'created';
        } else {
          expect(`${date} ${session}`, `date and session of ${code}`).toBe(`${e.examDate} ${e.session}`);
          result[code] ??= 'verified';
        }
      }
    }
    if (Object.values(result).includes('created')) {
      if (entries.some((e) => result[e.subject.code] === 'created')) await this.save();
      await this.openSemester(semesterNo);
      await this.showStartDates();
      for (const b of BATCH2022.branches) await expect(this.startDateBox(b.name)).toHaveValue(start);
      for (const batch of batches) {
        await this.showBatch(batch);
        for (const e of entries.filter((x) => x.batch === batch)) {
          await expect(this.dateBox(e.subject.code)).toHaveValue(e.examDate);
          await expect(this.sessionSelect(e.subject.code)).toHaveValue(e.session);
        }
      }
    }
    return result;
  }

  /**
   * The supplementary exam's timetable: its arrear papers only (the batch writes no regular paper in it). Since the dev
   * change of 2026-12-21 a Q.P. code belongs to one exam cycle and is not carried over, so each paper gets its new code
   * here first (the date and session boxes stay disabled until it is typed), then its date and session. No department start dates: they belong to an end-semester exam's own papers.
   */
  async ensureSupplementary(): Promise<Record<string, EnsureResult>> {
    const entries = supplementaryTimetable();
    const result: Record<string, EnsureResult> = {};
    await this.open();
    await this.showCycle(SUPPLEMENTARY_CYCLE);
    await expect(this.panelRows(this.arrearPanel), `the arrear papers of ${SUPPLEMENTARY_CYCLE.name} (nominal roll)`).toHaveCount(entries.length);
    for (const e of entries) {
      const code = e.subject.code;
      if ((await this.qpBox(code).inputValue()) === '') await this.qpBox(code).fill(e.qpCode);
      await expect(this.qpBox(code), `Q.P. code of ${code}`).toHaveValue(e.qpCode);
      const date = await this.dateBox(code).inputValue();
      const session = await this.sessionSelect(code).inputValue();
      if (date === '' && session === '') {
        await this.dateBox(code).fill(e.examDate);
        await this.sessionSelect(code).selectOption(e.session);
        result[code] = 'created';
      } else {
        expect(`${date} ${session}`, `date and session of ${code}`).toBe(`${e.examDate} ${e.session}`);
        result[code] = 'verified';
      }
    }
    if (Object.values(result).includes('created')) {
      await this.save();
      await this.open();
      await this.showCycle(SUPPLEMENTARY_CYCLE);
    }
    for (const e of entries) await this.expectEntry(e);
    return result;
  }
}
