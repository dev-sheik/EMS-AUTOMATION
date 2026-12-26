import { Locator, Page, expect } from '@playwright/test';
import { ExamCycleData, StaffData, SubjectData, batchKey, cycleOfSemester, cycleOptionLabel } from '../../test-data';
import {
  AppointmentData,
  EXAMINER_MODE_VALUE,
  appointmentLine,
  appointmentsOfSemester,
  contactOf,
  examinerSubjectsOfSemester,
  subjectModeLabel,
  valuationText,
} from '../../test-data/exam-preparation/examiner-appointments.data';
import { onceConfirm } from '../../utils/confirm';
import { BasePage } from '../BasePage';
import type { EnsureResult } from '../setup/ProgrammesBranchesPage';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** How many valuation date rows the form always shows (EXAMINER_MAX_DATES in the app). */
export const DATE_ROWS = 5;

/**
 * Examiner Appointments (EP-06): the subjects students registered for in an exam cycle, each with the examiner(s)
 * appointed to value its scripts, the valuation dates and the reference number. Subjects on the left; the selected
 * subject's appointments and the appointment form on the right.
 */
export class ExaminerAppointmentsPage extends BasePage {
  readonly path = '/exam-preparation/examiner-appointments';

  readonly cycleSelect: Locator;
  readonly branchSelect: Locator;
  readonly semesterSelect: Locator;
  readonly boardSelect: Locator;
  readonly natureSelect: Locator;

  readonly subjects: Locator;
  readonly appointments: Locator;
  readonly appointButton: Locator;

  /** The SAVED / EDITING pill. */
  readonly status: Locator;
  /** The box of refusals that belong to no field ("That could not be done."). */
  readonly errorBox: Locator;

  // The appointment form.
  readonly formLegend: Locator;
  readonly departmentSelect: Locator;
  readonly examinerSelect: Locator;
  readonly examinerProfile: Locator;
  readonly modeSelect: Locator;
  readonly refInput: Locator;
  readonly letterDateInput: Locator;
  readonly scriptsInput: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;

  constructor(page: Page) {
    super(page);
    this.cycleSelect = page.locator('#ex-cycle');
    this.branchSelect = page.locator('#ex-branch');
    this.semesterSelect = page.locator('#ex-semester');
    this.boardSelect = page.locator('#ex-board');
    this.natureSelect = page.locator('#ex-nature');

    this.subjects = page.getByRole('region', { name: 'Subjects', exact: true });
    this.appointments = page.getByRole('region', { name: 'Appointments', exact: true });
    this.appointButton = page.getByRole('button', { name: 'Appoint examiner', exact: true });

    this.status = page.getByRole('status').filter({ hasText: /^(SAVED|EDITING)$/ });
    this.errorBox = page.getByRole('alert').filter({ hasText: 'That could not be done.' });

    this.formLegend = this.appointments.locator('legend');
    this.departmentSelect = page.locator('#ex-department');
    this.examinerSelect = page.locator('#ex-examiner');
    this.examinerProfile = page.getByLabel('Examiner profile', { exact: true });
    this.modeSelect = page.locator('#ex-mode');
    this.refInput = page.locator('#ex-ref');
    this.letterDateInput = page.locator('#ex-letter');
    this.scriptsInput = page.locator('#ex-scripts');
    this.saveButton = this.appointments.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = this.appointments.getByRole('button', { name: 'Cancel', exact: true });
  }

  /* ---------- navigation ---------- */

  async open(): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/examiner-appointments/screen'));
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
      const loaded = this.page.waitForResponse((r) => r.request().method() === 'GET' && /\/api\/examiner-appointments\?/.test(r.url()));
      await this.cycleSelect.selectOption(value);
      await loaded;
    }
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  /** Is a cycle on the screen's list yet (the supplementary cycle is added only after semester 8's results)? Opens the screen. */
  async hasCycle(cycle: ExamCycleData): Promise<boolean> {
    await this.open();
    return (await this.cycleSelect.locator('option', { hasText: new RegExp(`^${escape(cycleOptionLabel(cycle))}( \\(current\\))?$`) }).count()) === 1;
  }

  async openSemester(semesterNo: number): Promise<void> {
    await this.open();
    await this.showCycle(cycleOfSemester(semesterNo));
  }

  /* ---------- subjects ---------- */

  get subjectRows(): Locator {
    return this.subjects.getByRole('row').filter({ has: this.page.getByRole('cell') });
  }

  /**
   * A subject's line. A paper that two batches write (the seniors' arrear, the juniors' regular paper) has a line for
   * each, with the same code and no batch shown: give the scripts to value as well, the only thing that tells them apart.
   */
  subjectRow(code: string, scripts?: number): Locator {
    const rows = this.subjects.getByRole('row').filter({ has: this.page.getByRole('cell', { name: code, exact: true }) });
    return scripts === undefined ? rows : rows.filter({ has: this.page.locator('td:nth-child(5)', { hasText: new RegExp(`^\\s*${scripts}\\s*$`) }) });
  }

  /** Picks a subject in the list (with its scripts when two batches write it); its appointments show on the right. */
  async selectSubject(subject: Pick<SubjectData, 'code'>, scripts?: number): Promise<void> {
    const row = this.subjectRow(subject.code, scripts);
    if ((await row.getAttribute('aria-selected')) !== 'true') await row.click();
    await expect(row).toHaveAttribute('aria-selected', 'true');
    await expect(this.appointments).toContainText(`Examiners · ${subject.code}`);
  }

  /** A subject's line without its appointments: code, mode, name and scripts. */
  async expectSubject(subject: SubjectData, scripts: number): Promise<void> {
    const cells = this.subjectRow(subject.code, scripts).getByRole('cell');
    await expect(cells.nth(1)).toHaveText(subject.code);
    await expect(cells.nth(2)).toHaveText(subjectModeLabel(subject));
    await expect(cells.nth(3)).toHaveText(subject.name);
    await expect(cells.nth(4)).toHaveText(String(scripts));
  }

  /** A subject's line with its first appointment: valuation dates, reference number, examiner (+ others) and phone. */
  async expectSubjectAppointment(a: AppointmentData, registered: number, others = 0): Promise<void> {
    await this.expectSubject(a.subject, registered);
    const cells = this.subjectRow(a.subject.code, registered).getByRole('cell');
    await expect(cells.nth(6)).toHaveText(valuationText(a.dates));
    await expect(cells.nth(7)).toHaveText(a.refNo);
    await expect(cells.nth(8)).toHaveText(`${a.examiner.name}${others > 0 ? ` (+${others})` : ''}`);
    await expect(cells.nth(9)).toHaveText(contactOf(a.examiner));
  }

  /* ---------- appointments of the selected subject ---------- */

  /** The card of one examiner's appointment. */
  card(examiner: Pick<StaffData, 'name'>): Locator {
    return this.appointments.locator('div.rounded').filter({ has: this.page.getByText(examiner.name, { exact: true }) });
  }

  /** An appointment's card: examiner, reference number and the "mode · valuation dates · students" line. */
  async expectCard(a: AppointmentData): Promise<void> {
    const card = this.card(a.examiner);
    await expect(card).toHaveCount(1);
    await expect(card).toContainText(a.refNo);
    await expect(card).toContainText(appointmentLine(a));
  }

  /* ---------- the form ---------- */

  dateInput(i: number): Locator {
    return this.page.getByLabel(`Appointment date ${i + 1}`, { exact: true });
  }

  sessionSelect(i: number): Locator {
    return this.page.getByLabel(`Session of appointment date ${i + 1}`, { exact: true });
  }

  async startNew(): Promise<void> {
    await this.appointButton.click();
    await expect(this.formLegend).toHaveText('Appoint examiner');
    await expect(this.status).toHaveText('EDITING');
  }

  async startEdit(examiner: Pick<StaffData, 'name'>): Promise<void> {
    await this.card(examiner).getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(this.formLegend).toHaveText('Edit appointment');
  }

  /** Picks an examiner from the list, after showing every department. */
  async chooseExaminer(examiner: StaffData): Promise<void> {
    await this.departmentSelect.selectOption({ label: 'All' });
    const option = this.examinerSelect.locator('option', { hasText: new RegExp(`^${escape(examiner.name)}(,| \\[| \\(| ·|$)`) });
    await expect(option, `${examiner.name} must be offered as an examiner`).toHaveCount(1);
    await this.examinerSelect.selectOption((await option.getAttribute('value')) as string);
  }

  /** Fills the form (mode before the reference number: the screen re-numbers a reference it made itself when the mode changes). */
  async fillForm(a: AppointmentData): Promise<void> {
    await this.chooseExaminer(a.examiner);
    await this.modeSelect.selectOption(EXAMINER_MODE_VALUE[a.mode]);
    await this.refInput.fill(a.refNo);
    await this.letterDateInput.fill(a.letterDate);
    for (let i = 0; i < DATE_ROWS; i++) {
      const d = a.dates[i];
      await this.dateInput(i).fill(d?.date ?? '');
      await this.sessionSelect(i).selectOption(d?.session ?? 'FORENOON');
    }
    await this.scriptsInput.fill(String(a.scripts));
  }

  async expectForm(a: AppointmentData): Promise<void> {
    await expect(this.examinerSelect.locator('option:checked')).toHaveText(new RegExp(`^${escape(a.examiner.name)}`));
    await expect(this.modeSelect).toHaveValue(EXAMINER_MODE_VALUE[a.mode]);
    await expect(this.refInput).toHaveValue(a.refNo);
    await expect(this.letterDateInput).toHaveValue(a.letterDate);
    for (let i = 0; i < DATE_ROWS; i++) {
      await expect(this.dateInput(i)).toHaveValue(a.dates[i]?.date ?? '');
      await expect(this.sessionSelect(i)).toHaveValue(a.dates[i]?.session ?? 'FORENOON');
    }
    await expect(this.scriptsInput).toHaveValue(String(a.scripts));
  }

  /** Every valuation date box of the form. */
  get dateInputs(): Locator {
    return this.page.getByLabel(/^Appointment date \d+$/);
  }

  /** Presses Save without expecting it to succeed (refusal tests check the message themselves). */
  async clickSave(): Promise<void> {
    await this.saveButton.click();
  }

  async save(): Promise<void> {
    await this.saveButton.click();
    await expect(this.status, `Save failed: ${await this.page.getByRole('alert').allTextContents()}`).toHaveText('SAVED');
  }

  /** Removes one examiner's appointment for a subject if it is there (clean-up of the temporary appointment). */
  async removeIfPresent(semesterNo: number, subject: Pick<SubjectData, 'code'>, examiner: Pick<StaffData, 'name'>): Promise<void> {
    await this.openSemester(semesterNo);
    await this.selectSubject(subject);
    if ((await this.card(examiner).count()) === 0) return;
    onceConfirm(this.page, (d) => d.accept());
    await this.card(examiner).getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(this.card(examiner)).toHaveCount(0);
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * Every subject of an exam has its examiner appointed, batch by batch. Appointments already there are only checked (a
   * different value fails the check: nothing is overwritten); missing ones are made through the form and saved, then
   * everything is checked again after a fresh visit.
   */
  async ensureSemester(semesterNo: number): Promise<Record<string, EnsureResult>> {
    const subjects = examinerSubjectsOfSemester(semesterNo);
    const appointments = appointmentsOfSemester(semesterNo);
    await this.openSemester(semesterNo);
    await expect(this.subjectRows).toHaveCount(subjects.length);

    const result: Record<string, EnsureResult> = {};
    for (const a of appointments) {
      const key = batchKey(a.batch, a.subject.code);
      await this.selectSubject(a.subject, a.scripts);
      if ((await this.card(a.examiner).count()) === 0) {
        await this.startNew();
        await this.fillForm(a);
        await this.save();
        result[key] = 'created';
      } else {
        result[key] = 'verified';
      }
      await this.expectCard(a);
    }
    if (Object.values(result).includes('created')) await this.openSemester(semesterNo);
    await expect(this.subjectRows).toHaveCount(subjects.length);
    for (const a of appointments) await this.expectSubjectAppointment(a, a.scripts);
    return result;
  }
}
