import { Locator, Page, expect } from '@playwright/test';
import { BATCH2022, BREAK_FROM_SEMESTER, BranchCode, BreakData, MOVING_STUDENT, MovementData, MOVEMENTS, StudentData, rejoinMovement } from '../../test-data';
import { BasePage } from '../BasePage';
import type { EnsureResult } from './ProgrammesBranchesPage';
import { StudentsPage } from './StudentsPage';
import { onceConfirm } from '../../utils/confirm';

const BRANCH_NAME: Record<BranchCode, string> = { CSE: BATCH2022.branches[0].name, ECE: BATCH2022.branches[1].name };
const dmy = (iso: string) => iso.split('-').reverse().join('-');

/** Transfer and Rejoin Handling (SU-09): students on the left; on the right the move form and the student's history. */
export class TransferRejoinHandlingPage extends BasePage {
  readonly path = '/setup/transfer-rejoin';

  readonly yearFilter: Locator;
  readonly branchFilter: Locator;
  readonly search: Locator;
  readonly listTable: Locator;
  readonly alert: Locator;
  readonly date: Locator;
  readonly toYear: Locator;
  readonly toBranch: Locator;
  readonly semester: Locator;
  readonly regulation: Locator;
  readonly reference: Locator;
  readonly remarks: Locator;
  readonly transferButton: Locator;
  readonly rejoinButton: Locator;
  readonly done: Locator;

  constructor(page: Page) {
    super(page);
    this.yearFilter = page.locator('#f-year');
    this.branchFilter = page.locator('#f-branch');
    this.search = page.getByRole('searchbox', { name: 'Search students by name, admission number or register number' });
    this.listTable = page.getByRole('table').first();
    this.alert = page.getByRole('alert');
    this.date = page.locator('#m-date');
    this.toYear = page.locator('#m-year');
    this.toBranch = page.locator('#m-branch');
    this.semester = page.locator('#m-sem');
    this.regulation = page.locator('#m-reg');
    this.reference = page.locator('#m-ref');
    this.remarks = page.locator('#m-remarks');
    this.transferButton = page.getByRole('button', { name: 'Transfer student' });
    this.rejoinButton = page.getByRole('button', { name: 'Rejoin student' });
    this.done = page.getByText(/ is now in \d{4}, /);
  }

  async open(): Promise<void> {
    const loaded = this.page.waitForResponse((r) => r.url().includes('/api/transfer-rejoin/screen'));
    await this.goto();
    await loaded;
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
    await expect(this.yearFilter).toBeVisible();
  }

  /* ---------- the list ---------- */

  private async optionStartingWith(select: Locator, prefix: string): Promise<string> {
    const options = await select.locator('option').allInnerTexts();
    const found = options.find((o) => o.startsWith(prefix));
    if (!found) throw new Error(`No option starting "${prefix}" among: ${options.join(' | ')}`);
    return found;
  }

  async show(year: number, branch: BranchCode): Promise<void> {
    await this.yearFilter.selectOption(String(year));
    await this.branchFilter.selectOption({ label: await this.optionStartingWith(this.branchFilter, BRANCH_NAME[branch]) });
    await this.search.fill('');
    // While the list loads, the panel on the right already says "No students in this year and branch.": wait for the list.
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  studentButton(name: string): Locator {
    return this.listTable.getByRole('button', { name, exact: true });
  }

  /** Looks for the student in the list of each branch of the year; returns the branch they are in now. */
  async findStudent(name: string, year: number): Promise<BranchCode> {
    for (const branch of ['CSE', 'ECE'] as const) {
      await this.show(year, branch);
      // The list loads after the filter changes: wait for it to settle on either a row or the empty message.
      await expect(this.listTable.getByRole('row').nth(1).or(this.page.getByText(/No students|Nobody matches/))).toBeVisible();
      if (await this.studentButton(name).count()) return branch;
    }
    throw new Error(`${name} is not in the ${year} list of any branch`);
  }

  async select(name: string): Promise<void> {
    await this.studentButton(name).click();
    await expect(this.page.getByRole('definition').filter({ hasText: name }).first()).toBeVisible();
  }

  /* ---------- the student panel ---------- */

  detail(label: string): Locator {
    return this.page.locator('dt', { hasText: label }).locator('xpath=following-sibling::dd[1]');
  }

  get history(): Locator {
    return this.page.getByRole('table').last();
  }

  get historyRows(): Locator {
    return this.history.locator('tbody tr');
  }

  historyRow(reference: string): Locator {
    return this.history.getByRole('row').filter({ hasText: reference });
  }

  async expectHistory(m: MovementData): Promise<void> {
    const row = this.historyRow(m.reference);
    await expect(row).toHaveCount(1);
    const cells = row.getByRole('cell');
    await expect(cells.nth(0)).toHaveText(dmy(m.movedOn));
    await expect(cells.nth(1)).toHaveText(m.type);
    await expect(cells.nth(2)).toContainText(BRANCH_NAME[m.from]);
    await expect(cells.nth(3)).toContainText(`${m.toYear} · ${BRANCH_NAME[m.to]}`);
    await expect(cells.nth(4)).toHaveText(String(m.semester));
    await expect(cells.nth(6)).toHaveText(m.remarks);
  }

  /* ---------- recording a move ---------- */

  async fillMove(m: Pick<MovementData, 'movedOn' | 'toYear' | 'to' | 'semester' | 'reference' | 'remarks'>): Promise<void> {
    await this.date.fill(m.movedOn);
    await this.toYear.selectOption(String(m.toYear));
    await this.toBranch.selectOption({ label: await this.optionStartingWith(this.toBranch, BRANCH_NAME[m.to]) });
    await this.semester.fill(String(m.semester));
    await this.reference.fill(m.reference);
    await this.remarks.fill(m.remarks);
  }

  /** Clicks the Transfer or Rejoin button and accepts the confirmation. */
  async submit(type: 'Transfer' | 'Rejoin'): Promise<void> {
    const accepted = onceConfirm(this.page, (dialog) => dialog.accept());
    await (type === 'Transfer' ? this.transferButton : this.rejoinButton).click();
    await accepted;
  }

  /* ---------- ensure ---------- */

  /** Opens the student in a batch's list, wherever they are now; returns the branch. */
  private async openStudent(student: Pick<StudentData, 'name'>, batch: number): Promise<BranchCode> {
    await this.open();
    const where = await this.findStudent(student.name, batch);
    await this.select(student.name);
    return where;
  }

  /** Fills, confirms and checks one move of the student whose panel is open. */
  private async record(student: Pick<StudentData, 'name'>, m: MovementData): Promise<void> {
    await expect(this.page.getByText(m.type === 'Transfer' ? 'Record a transfer' : 'Record a rejoin')).toBeVisible();
    await this.fillMove(m);
    await this.submit(m.type);
    await expect(this.done, `Recording ${m.reference} failed: ${await this.alert.allTextContents()}`).toContainText(BRANCH_NAME[m.to]);
    await this.openStudent(student, m.toYear);
    await this.expectHistory(m);
  }

  /**
   * Makes sure the step is in the student's history. If its reference is already there it is only verified; otherwise the
   * student is found where they are now, (for a rejoin) put on a break first, and the move is recorded.
   */
  async ensureMovement(m: MovementData): Promise<EnsureResult> {
    const where = await this.openStudent(MOVING_STUDENT, BATCH2022.year);
    if (await this.historyRow(m.reference).count()) {
      await this.expectHistory(m);
      return 'verified';
    }

    expect(where, `${MOVING_STUDENT.name} must be in ${m.from} to record ${m.reference}`).toBe(m.from);
    if (m.type === 'Rejoin' && (await this.detail('Status').innerText()) === 'Alive') {
      await new StudentsPage(this.page).changeStatus(MOVING_STUDENT, 'Break', BREAK_FROM_SEMESTER);
      await this.openStudent(MOVING_STUDENT, BATCH2022.year);
    }
    await this.record(MOVING_STUDENT, m);
    return 'created';
  }

  /** Whether the student is on a batch's list (any branch) now. Leaves the screen on the student when they are. */
  private async isIn(student: Pick<StudentData, 'name'>, batch: number): Promise<boolean> {
    await this.open();
    if ((await this.yearFilter.locator(`option[value="${batch}"]`).count()) === 0) return false;
    for (const branch of ['CSE', 'ECE'] as const) {
      await this.show(batch, branch);
      await expect(this.listTable.getByRole('row').nth(1).or(this.page.getByText(/No students|Nobody matches/))).toBeVisible();
      if (await this.studentButton(student.name).count()) return true;
    }
    return false;
  }

  /** Where a student with a planned break is by now. */
  async breakState(b: BreakData): Promise<'studying' | 'on a break' | 'rejoined'> {
    if (await this.isIn(b.student, b.toBatch)) return 'rejoined';
    await this.openStudent(b.student, b.student.batch);
    return (await this.detail('Status').innerText()) === 'Break' ? 'on a break' : 'studying';
  }

  /**
   * A student leaves for a year's break after finishing a semester: their status becomes Break from the next semester on,
   * so the app leaves them off the rolls that follow. Already on the break, or back with the junior batch: verified.
   */
  async ensureBreak(b: BreakData): Promise<EnsureResult> {
    if ((await this.breakState(b)) !== 'studying') return 'verified';
    await new StudentsPage(this.page).changeStatus(b.student, 'Break', b.breakFrom);
    await this.openStudent(b.student, b.student.batch);
    await expect(this.detail('Status')).toHaveText('Break');
    return 'created';
  }

  /** The student comes back a year later and is recorded as rejoined, in the junior batch from its present semester on. */
  async ensureRejoin(b: BreakData): Promise<EnsureResult> {
    const m = rejoinMovement(b);
    if ((await this.breakState(b)) === 'rejoined') {
      await this.select(b.student.name);
      await this.expectHistory(m);
      return 'verified';
    }
    await expect(this.detail('Status'), `${b.student.name} must be on a break to rejoin`).toHaveText('Break');
    await this.record(b.student, m);
    await expect(this.detail('Status')).toHaveText('Alive');
    return 'created';
  }

  async ensureAll(): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const m of MOVEMENTS) result[m.reference] = await this.ensureMovement(m);
    return result;
  }
}
