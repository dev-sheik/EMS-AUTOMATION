import { Locator, Page, Response, expect } from '@playwright/test';
import { ExamCycleData, cycleOfSemester, cycleOptionLabel } from '../../test-data';
import {
  ARRANGEMENT_LABEL,
  ExamSessionData,
  ExpectedSeating,
  PATTERN_LABEL,
  SHUFFLE_LABEL,
  type PlanHall,
  type PlanSeat,
  SEATING_PLAN,
  SeatingPlanSettings,
  expectedSessionSeating,
  planOf,
  seatTitle,
  seatingSessions,
} from '../../test-data/exam-preparation/seating-plans.data';
import { BasePage } from '../BasePage';
import type { EnsureResult } from '../setup/ProgrammesBranchesPage';
import { choiceOption } from '../../utils/choice';
import { PrintedSheet, capturePrintedSheets } from '../../utils/print';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A taken seat as the galley shows it. */
export interface GalleySeat {
  hall: string;
  seatNo: number;
  registerNo: string;
  paperKey: string;
}

/** What the screen's own calls return (the parts the checks read). */
type ScreenHall = PlanHall;
interface SourceStudent {
  studentId: number;
  registerNo: string;
  paperKey: string;
}
interface SavedPlan {
  id: number;
  pattern: string;
  arrangement: string;
  hallOrder: string;
  paperOrder: string[];
  hallIds: number[];
  allotments: { hallId: number; row: number; column: number; seatNo: number; studentId: number; paperKey: string }[];
  lockedAt: string | null;
}
interface SessionSource {
  papers: { paperKey: string; label: string }[];
  students: SourceStudent[];
  plan: SavedPlan | null;
}

/**
 * Seating Plans and Reports (EP-09): seats the students of an exam session in the chosen halls. The plan is worked out
 * on the screen (it changes the moment the halls, pattern or paper order change); nothing is stored until Save.
 */
export class SeatingPlansReportsPage extends BasePage {
  readonly path = '/exam-preparation/seating-plans';

  readonly kindSelect: Locator;
  readonly cycleSelect: Locator;
  readonly dateSelect: Locator;
  readonly sessionSelect: Locator;
  readonly hallOrderSelect: Locator;
  readonly previousDayButton: Locator;
  readonly nextDayButton: Locator;

  readonly patternGroup: Locator;
  readonly seedGroup: Locator;
  readonly shuffleGroup: Locator;
  readonly reshuffleButton: Locator;
  readonly autoUpdateBox: Locator;
  /** Shown only while Auto-update is off. */
  readonly runButton: Locator;
  readonly staleNote: Locator;
  readonly undoButton: Locator;
  readonly resetOrderButton: Locator;
  readonly hallSelectionButton: Locator;

  readonly branchFilter: Locator;
  readonly sectionFilter: Locator;
  readonly genderFilter: Locator;

  /** The SAVED / EDITING / LOCKED pill (other status lines on the screen are told apart by their text). */
  readonly status: Locator;
  readonly alert: Locator;
  readonly saveButton: Locator;
  readonly lockButton: Locator;
  readonly unlockButton: Locator;
  readonly deletePlanButton: Locator;
  readonly hallChartsButton: Locator;
  readonly registerListButton: Locator;
  readonly hallListsButton: Locator;
  readonly lockedNote: Locator;

  readonly papersTable: Locator;
  readonly splitUp: Locator;
  readonly galley: Locator;
  readonly seatCounts: Locator;

  /** The Select halls dialog. */
  readonly hallDialog: Locator;

  /** The last screen and session data the screen loaded (read from its own calls). */
  private screenHalls: ScreenHall[] = [];
  private lastSource: SessionSource | null = null;

  constructor(page: Page) {
    super(page);
    this.kindSelect = page.locator('#sp-kind');
    this.cycleSelect = page.locator('#sp-cycle');
    this.dateSelect = page.locator('#sp-date');
    this.sessionSelect = page.locator('#sp-session');
    this.hallOrderSelect = page.locator('#sp-order');
    this.previousDayButton = page.getByRole('button', { name: 'Previous exam day' });
    this.nextDayButton = page.getByRole('button', { name: 'Next exam day' });

    this.patternGroup = page.getByRole('group', { name: 'Seating pattern' });
    this.seedGroup = page.getByRole('group', { name: 'Seed' });
    this.shuffleGroup = page.getByRole('group', { name: 'Shuffle' });
    this.reshuffleButton = page.getByRole('button', { name: 'Reshuffle', exact: true });
    this.runButton = page.getByRole('button', { name: 'Run', exact: true });
    this.staleNote = page.getByRole('status').filter({ hasText: 'Settings changed. Choose Run to update the seating, or switch Auto-update on.' });
    this.autoUpdateBox = page.getByRole('checkbox', { name: 'Auto-update' });
    this.undoButton = page.getByRole('button', { name: 'Undo', exact: true });
    this.resetOrderButton = page.getByRole('button', { name: 'Reset order', exact: true });
    this.hallSelectionButton = page.getByRole('button', { name: /^Hall selection \(\d+\)$/ });

    this.branchFilter = page.getByRole('combobox', { name: 'Branch', exact: true });
    this.sectionFilter = page.getByRole('combobox', { name: 'Section', exact: true });
    this.genderFilter = page.getByRole('combobox', { name: 'Gender', exact: true });

    this.status = page.getByRole('status').filter({ hasText: /^(SAVED|EDITING|LOCKED)$/ });
    this.alert = page.getByRole('alert');
    this.hallDialog = page.getByRole('dialog', { name: 'Select halls' });
    // The hall dialog has a Save of its own; this one is clicked only while the dialog is closed.
    this.saveButton = page.getByRole('button', { name: 'Save', exact: true });
    this.lockButton = page.getByRole('button', { name: 'Lock', exact: true });
    this.unlockButton = page.getByRole('button', { name: 'Unlock', exact: true });
    this.deletePlanButton = page.getByRole('button', { name: 'Delete plan', exact: true });
    this.hallChartsButton = page.getByRole('button', { name: 'Hall charts', exact: true });
    this.registerListButton = page.getByRole('button', { name: 'Register list', exact: true });
    this.hallListsButton = page.getByRole('button', { name: 'Hall-wise lists', exact: true });
    this.lockedNote = page.getByRole('status').filter({ hasText: 'This plan is locked. Unlock it to change the seating.' });

    this.papersTable = page.getByRole('region', { name: 'Question papers' }).getByRole('table');
    this.splitUp = page.getByRole('region', { name: 'Split-up' });
    this.galley = page.getByRole('region', { name: 'Galley' });
    this.seatCounts = page.getByRole('status', { name: 'Seat counts' });
  }

  /* ---------- navigation ---------- */

  private isSource(r: Response, date?: string, session?: string): boolean {
    if (r.request().method() !== 'GET' || !r.url().includes('/api/seating-plans/source')) return false;
    const params = new URL(r.url()).searchParams;
    return (date === undefined || params.get('date') === date) && (session === undefined || params.get('session') === session);
  }

  /** A fresh visit: waits for the screen's data (cycles, halls, the current cycle's exam days). */
  async open(): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/seating-plans/screen'));
    await this.goto();
    const data = (await (await screen).json()) as { halls: ScreenHall[] };
    this.screenHalls = data.halls;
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
      const loaded = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/seating-plans/dates'));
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
   * A fresh visit to one session of a semester's exam. The session's papers, students and saved plan are read from the
   * screen's own call, so the saved seats can be compared with the expected ones.
   */
  async openSession(semesterNo: number, date: string, session: string): Promise<void> {
    const source = this.page.waitForResponse((r) => this.isSource(r, date, session));
    await this.openSemester(semesterNo);
    if ((await this.dateSelect.inputValue()) !== date) await this.dateSelect.selectOption(date);
    if ((await this.sessionSelect.inputValue()) !== session) await this.sessionSelect.selectOption(session);
    this.lastSource = (await (await source).json()) as SessionSource;
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  /** The session data the screen last loaded (papers, students, saved plan). */
  get source(): SessionSource {
    if (this.lastSource === null) throw new Error('Open a session first');
    return this.lastSource;
  }

  /** The halls the screen knows, with their damaged seats (as loaded by the last open()). */
  get halls(): readonly ScreenHall[] {
    return this.screenHalls;
  }

  /** Whether the cycle is on the Exam cycle list (a semester the batch has not reached yet is not). Call after open(). */
  async hasCycle(cycle: ExamCycleData): Promise<boolean> {
    return (await this.cycleSelect.locator('option', { hasText: new RegExp(`^${escape(cycleOptionLabel(cycle))}( \\(current\\))?$`) }).count()) > 0;
  }

  /** The seats of the session's saved plan as loaded (none when there is no plan). */
  get savedSeats(): readonly PlanSeat[] {
    return this.source.plan?.allotments ?? [];
  }

  /** Everyone writing a paper in the loaded session (the students the screen must seat). */
  get writerIds(): number[] {
    return this.source.students.map((s) => s.studentId);
  }

  /** Whether the session's saved plan was locked when it was loaded. */
  get savedLocked(): boolean {
    return this.source.plan?.lockedAt != null;
  }

  hallId(name: string): number {
    const hall = this.screenHalls.find((h) => h.name === name);
    if (!hall) throw new Error(`Hall ${name} is not on the screen; ensure the exam halls first`);
    return hall.id;
  }

  /* ---------- the plan's settings ---------- */

  patternBox(pattern: keyof typeof PATTERN_LABEL): Locator {
    return choiceOption(this.patternGroup, PATTERN_LABEL[pattern]);
  }

  seedBox(arrangement: keyof typeof ARRANGEMENT_LABEL): Locator {
    return choiceOption(this.seedGroup, ARRANGEMENT_LABEL[arrangement]);
  }

  shuffleBox(shuffle: keyof typeof SHUFFLE_LABEL): Locator {
    return choiceOption(this.shuffleGroup, SHUFFLE_LABEL[shuffle]);
  }

  /** Moves a paper one place up in the order the papers are seated in (Split-up). */
  async movePaperUp(qpCode: string): Promise<void> {
    await this.splitUp.getByRole('button', { name: `Move ${qpCode} up`, exact: true }).click();
  }

  /** Moves the named halls into the plan in that order (Select halls dialog), then saves the dialog. */
  async chooseHalls(names: readonly string[]): Promise<void> {
    await this.hallSelectionButton.click();
    await expect(this.hallDialog).toBeVisible();
    await this.moveHallsIn(names);
    await this.hallDialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(this.hallDialog).toHaveCount(0);
  }

  /** The dialog's right-hand list: the halls of the plan, in fill order (the left-hand list is the first one). */
  get chosenHallsList(): Locator {
    return this.hallDialog.getByRole('list').nth(1);
  }

  private async moveHallsIn(names: readonly string[]): Promise<void> {
    for (const name of names) {
      await this.hallDialog.getByRole('checkbox', { name: `Select ${name}`, exact: true }).check();
      await this.hallDialog.getByRole('button', { name: 'Move selected halls into the plan' }).click();
    }
  }

  /** Takes every hall out of the plan and puts the named ones in instead (only on the screen; nothing is saved). */
  async replaceHalls(names: readonly string[]): Promise<void> {
    await this.hallSelectionButton.click();
    await expect(this.hallDialog).toBeVisible();
    const chosen = this.chosenHallsList.getByRole('checkbox');
    for (const box of await chosen.all()) await box.check();
    if ((await chosen.count()) > 0) await this.hallDialog.getByRole('button', { name: 'Remove selected halls from the plan' }).click();
    await expect(chosen).toHaveCount(0);
    await this.moveHallsIn(names);
    await this.hallDialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(this.hallDialog).toHaveCount(0);
  }

  async applySettings(plan: SeatingPlanSettings): Promise<void> {
    await this.chooseHalls(plan.halls);
    if (!(await this.patternBox(plan.pattern).isChecked())) await this.patternBox(plan.pattern).check();
    if (!(await this.seedBox(plan.arrangement).isChecked())) await this.seedBox(plan.arrangement).check();
    if ((await this.hallOrderSelect.inputValue()) !== plan.hallOrder) await this.hallOrderSelect.selectOption(plan.hallOrder);
  }

  async expectSettings(plan: SeatingPlanSettings): Promise<void> {
    await expect(this.patternBox(plan.pattern)).toBeChecked();
    await expect(this.seedBox(plan.arrangement)).toBeChecked();
    await expect(this.hallOrderSelect).toHaveValue(plan.hallOrder);
    await expect(this.hallSelectionButton).toHaveText(`Hall selection (${plan.halls.length})`);
  }

  /* ---------- what the screen shows ---------- */

  hallCard(name: string): Locator {
    return this.galley.getByRole('region', { name: `Hall ${name}`, exact: true });
  }

  /** The galley cell of a seat, found by the text it shows on hover. */
  seatCell(title: string): Locator {
    return this.galley.getByTitle(title, { exact: true });
  }

  paperRows(): Locator {
    return this.papersTable.getByRole('row').filter({ has: this.page.getByRole('cell') });
  }

  /** Each student in their seat, the hall's use line, and the counts over the galley. */
  async expectGalley(expected: ExpectedSeating): Promise<void> {
    await expect(this.seatCounts).toHaveText(`Required ${expected.required} · Available ${expected.available} · Seated ${expected.seats.length}`);
    for (const use of expected.halls) {
      await expect(this.hallCard(use.hall)).toContainText(`Seated ${use.used} of ${use.capacity} · unused ${use.unused}`);
    }
    // Who sits where, read from every hall of the galley at once (a taken seat's hover text names the student).
    await expect
      .poll(async () => {
        const shown = await this.galley.locator('section[aria-label^="Hall "]').evaluateAll((halls) =>
          halls.flatMap((hall) => [...hall.querySelectorAll('[title^="Seat "]')].map((seat) => `${(hall.getAttribute('aria-label') ?? '').slice('Hall '.length)}: ${seat.getAttribute('title') ?? ''}`)),
        );
        return shown.filter((line) => line.includes(' (')).sort();
      })
      .toEqual(expected.seats.map((seat) => `${seat.hall}: ${seatTitle(seat)}`).sort());
  }

  /** Who sits where on the galley right now: every taken seat, hall by hall. */
  async shownSeats(): Promise<GalleySeat[]> {
    const lines = await this.galley.locator('section[aria-label^="Hall "]').evaluateAll((halls) =>
      halls.flatMap((hall) => [...hall.querySelectorAll('[title^="Seat "]')].map((seat) => [(hall.getAttribute('aria-label') ?? '').slice('Hall '.length), seat.getAttribute('title') ?? ''] as const)),
    );
    return lines.flatMap(([hall, title]) => {
      const seat = /^Seat (\d+): .+ \((\S+)\) · (.+)$/.exec(title);
      return seat ? [{ hall, seatNo: Number(seat[1]), registerNo: seat[2]!, paperKey: seat[3]! }] : [];
    });
  }

  /** Prints one of the reports of the saved plan and returns its sheets. */
  async printReport(button: Locator): Promise<PrintedSheet[]> {
    return capturePrintedSheets(this.page, () => button.click());
  }

  /** The Question papers table: each paper's code and chairs, then the total. */
  async expectPapers(session: ExamSessionData, chairs: (qpCode: string) => number = (qp) => session.papers.find((p) => p.qpCode === qp)?.students.length ?? 0): Promise<void> {
    const rows = this.paperRows();
    await expect(rows).toHaveCount(session.papers.length + 1);
    for (const [i, p] of session.papers.entries()) {
      const cells = rows.nth(i).getByRole('cell');
      await expect(cells.nth(0)).toHaveText(String(i + 1));
      await expect(cells.nth(1)).toHaveText(p.qpCode);
      await expect(cells.nth(2)).toHaveText(String(chairs(p.qpCode)));
    }
    const total = session.papers.reduce((n, p) => n + chairs(p.qpCode), 0);
    await expect(rows.last().getByRole('cell')).toHaveText(['Total', String(total)]);
  }

  /* ---------- the saved plan, as the screen loaded it ---------- */

  /** The saved plan has the data set's settings, the session's halls, and gives every student the expected hall and seat. */
  expectSavedPlan(expected: ExpectedSeating, plan: SeatingPlanSettings = { ...SEATING_PLAN, halls: expected.halls.map((h) => h.hall) }): void {
    const saved = this.source.plan;
    expect(saved, 'a saved seating plan').not.toBeNull();
    expect({ pattern: saved!.pattern, arrangement: saved!.arrangement, hallOrder: saved!.hallOrder }).toEqual({
      pattern: plan.pattern, arrangement: plan.arrangement, hallOrder: plan.hallOrder,
    });
    expect(saved!.hallIds, 'halls of the plan, in fill order').toEqual(plan.halls.map((h) => this.hallId(h)));
    const registerOf = new Map(this.source.students.map((s) => [s.studentId, s.registerNo]));
    const seats = saved!.allotments
      .map((a) => ({ registerNo: registerOf.get(a.studentId) ?? `student ${a.studentId}`, hallId: a.hallId, seatNo: a.seatNo, row: a.row, column: a.column, paperKey: a.paperKey }))
      .sort((a, b) => a.registerNo.localeCompare(b.registerNo));
    const wanted = expected.seats
      .map((s) => ({ registerNo: s.candidate.registerNo, hallId: this.hallId(s.hall), seatNo: s.seatNo, row: s.row, column: s.column, paperKey: s.candidate.paperKey }))
      .sort((a, b) => a.registerNo.localeCompare(b.registerNo));
    expect(seats, 'the saved seat of every student').toEqual(wanted);
  }

  /* ---------- actions ---------- */

  async save(): Promise<void> {
    const saved = this.page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith('/api/seating-plans'));
    await this.saveButton.click();
    expect((await saved).ok(), `Save failed: ${await this.alert.allTextContents()}`).toBe(true);
    await expect(this.status).toHaveText('SAVED');
  }

  async lock(): Promise<void> {
    await this.lockButton.click();
    await expect(this.status).toHaveText('LOCKED');
  }

  async unlock(): Promise<void> {
    await this.unlockButton.click();
    await expect(this.status).toHaveText('SAVED');
  }

  /** Locks or unlocks the plan on screen, whichever is needed to reach `locked` (does nothing when it is already so). */
  async setLock(locked: boolean): Promise<void> {
    await expect(this.status).toHaveText(/^(SAVED|LOCKED)$/);
    const isLocked = (await this.status.textContent()) === 'LOCKED';
    if (isLocked === locked) return;
    const answered = this.page.waitForResponse((r) => r.request().method() === 'POST' && /\/api\/seating-plans\/\d+\/(lock|unlock)$/.test(r.url()));
    await (locked ? this.lockButton : this.unlockButton).click();
    expect((await answered).ok(), `${locked ? 'Lock' : 'Unlock'} failed: ${await this.alert.allTextContents()}`).toBe(true);
    await expect(this.status).toHaveText(locked ? 'LOCKED' : 'SAVED');
  }

  /** The warning over the galley that some students have no seat. */
  get unseatedWarning(): Locator {
    return this.galley.getByRole('alert');
  }

  /**
   * Tries to save a plan that leaves students without a seat, never letting it through: if Save is enabled it is
   * clicked, and any "Save anyway?" question is answered Cancel. Reports whether Save could be pressed, what the app
   * asked, and whether a save request went out anyway.
   */
  async attemptSaveDeclining(): Promise<{ saveEnabled: boolean; question: string | null; saveSent: boolean }> {
    if (!(await this.saveButton.isEnabled())) return { saveEnabled: false, question: null, saveSent: false };
    let saveSent = false;
    const watch = (r: { method(): string; url(): string }) => {
      if (r.method() === 'PUT' && r.url().endsWith('/api/seating-plans')) saveSent = true;
    };
    this.page.on('request', watch);
    try {
      const confirm = this.page.getByRole('alertdialog', { name: 'Confirm' });
      await this.saveButton.click();
      const asked = await confirm.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true, () => false);
      const question = asked ? ((await confirm.locator('p').first().textContent()) ?? '') : null;
      if (asked) {
        await confirm.getByRole('button', { name: 'Cancel' }).click();
        await expect(confirm).toHaveCount(0);
      }
      // A save that went out would come back within the screen's load time; the status shows the outcome.
      await expect(this.page.getByRole('button', { name: 'Saving…' })).toHaveCount(0);
      return { saveEnabled: true, question, saveSent };
    } finally {
      this.page.off('request', watch);
    }
  }

  /** Puts a plan back in the unlocked state after a test locked it (does nothing when it is not locked). */
  async unlockIfLocked(semesterNo: number, date: string, session: string): Promise<void> {
    await this.openSession(semesterNo, date, session);
    if (this.source.plan?.lockedAt) await this.unlock();
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * One session's seating plan. A saved plan is only checked (settings and every student's seat; a different plan
   * fails, it is never overwritten); a missing one is made with the data set's halls and pattern, checked on the
   * galley, saved, and checked again after a fresh visit.
   */
  async ensureSession(semesterNo: number, session: ExamSessionData): Promise<EnsureResult> {
    const plan = planOf(session);
    const expected = expectedSessionSeating(session);
    expect(expected.unseated, `every student of ${session.date} has a seat in ${plan.halls.join(', ')}`).toEqual([]);
    await this.openSession(semesterNo, session.date, session.session);
    expect(this.source.students.map((s) => s.registerNo).sort(), `students of ${session.date}`).toEqual(expected.seats.map((s) => s.candidate.registerNo).sort());

    if (this.source.plan !== null) {
      this.expectSavedPlan(expected, plan);
      await expect(this.status).toHaveText(this.source.plan.lockedAt ? 'LOCKED' : 'SAVED');
      return 'verified';
    }

    await expect(this.status).toHaveCount(0);
    await this.applySettings(plan);
    await expect(this.status).toHaveText('EDITING');
    await this.expectGalley(expected);
    await this.save();

    await this.openSession(semesterNo, session.date, session.session);
    this.expectSavedPlan(expected, plan);
    await this.expectSettings(plan);
    await this.expectGalley(expected);
    return 'created';
  }

  /** The seating plan of every written session of the semester, keyed by date and session. */
  async ensureSemester(semesterNo: number): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const s of seatingSessions(semesterNo)) result[`${s.date} ${s.session}`] = await this.ensureSession(semesterNo, s);
    return result;
  }
}
