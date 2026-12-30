import { test, expect } from '../../fixtures/auth.fixture';
import { SeatingPlansReportsPage } from '../../pages/exam-preparation/SeatingPlansReportsPage';
import { ExamHallsPage } from '../../pages/setup/ExamHallsPage';
import { cycleOfSemester } from '../../test-data';
import {
  NO_RULE_BREAKS,
  SEATING_PLAN,
  SEATING_TEXT,
  SHORT_HALL,
  SHORT_PLAN,
  type ExamSessionData,
  damagedSeatTitles,
  expectedSeating,
  expectedSeatingReports,
  expectedSessionSeating,
  seatingRuleBreaks,
  planOf,
  seatingSessions,
  sessionStudents,
} from '../../test-data/exam-preparation/seating-plans.data';
import type { GalleySeat } from '../../pages/exam-preparation/SeatingPlansReportsPage';
import { onceConfirm } from '../../utils/confirm';

/**
 * Seating Plans and Reports (EP-09), against the rules the owner confirmed (2026-12-24):
 * - EP-09-R1: every student writing in the session gets exactly one seat, and no two students share a seat;
 * - EP-09-R2: damaged seats are never used; a hall's capacity is its usable seats;
 * - EP-09-R3: two papers share the benches by the pattern, so two students of the same paper never sit side by side;
 * - EP-09-R5: when the halls are too small the students without a seat are listed, and the plan must not be saved;
 * - EP-09-R6: a locked plan cannot be changed or deleted until it is unlocked.
 *
 * The plans themselves are made by the full flow (every written session of every semester); this spec verifies
 * semester 1's and checks the rules on them. It never changes a saved plan: the too-small plan is only previewed (in a
 * throw-away hall, deleted again), a delete is declined, and a lock is put back the way it was found. Lock and unlock
 * leave an audit-log entry, which is expected.
 */
const SEMESTER = 1;
const sessions = seatingSessions(SEMESTER);
const first = sessions[0] as ExamSessionData;
const slot = (s: ExamSessionData) => `${s.date} ${s.session}`;
/** The first session previewed in the short hall alone: who gets a seat and who does not. */
const short = expectedSeating(sessionStudents(first), SHORT_PLAN, first.papers.map((p) => p.qpCode));
const firstUnseated = short.unseated.map((s) => s.registerNo)[0] as string;

const plan = planOf(first);
const paperOrder = first.papers.map((p) => p.qpCode);
/** Which paper is written on which seat, whoever sits there. */
const papersBySeat = (seats: readonly GalleySeat[]) => seats.map((s) => `${s.hall} ${s.seatNo}: ${s.paperKey}`).sort();
/** Who sits in which hall, whatever the seat. */
const hallOfStudent = (seats: readonly GalleySeat[]) => seats.map((s) => `${s.registerNo}: ${s.hall}`).sort();
const whoSitsWhere = (seats: readonly GalleySeat[]) => seats.map((s) => `${s.hall} ${s.seatNo}: ${s.registerNo}`).sort();

/** Opens the screen; skips the test while the batch has not sat the semester yet. */
async function openOrSkip(seating: SeatingPlansReportsPage): Promise<void> {
  await seating.open();
  // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
  test.skip(!(await seating.hasCycle(cycleOfSemester(SEMESTER))), `semester ${SEMESTER} has not been held yet`);
}

test.describe('Seating Plans and Reports (EP-09)', () => {
  test.describe.configure({ mode: 'serial' });

  test(`semester ${SEMESTER}: every written session has its saved plan, with the data set's halls, pattern and seats`, async ({ sharedPage }, testInfo) => {
    const seating = new SeatingPlansReportsPage(sharedPage);
    await openOrSkip(seating);
    const results = await seating.ensureSemester(SEMESTER);
    for (const [session, result] of Object.entries(results)) testInfo.annotations.push({ type: 'ensure', description: `seating ${session}: ${result}` });
    expect(Object.keys(results)).toEqual(sessions.map(slot));
  });

  for (const session of sessions) {
    test(`semester ${SEMESTER}, ${slot(session)}: every writer has exactly one seat, no seat is shared or damaged, and no two students of a paper sit side by side`, async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'EP-09-R1' }, { type: 'rule', description: 'EP-09-R2' }, { type: 'rule', description: 'EP-09-R3' });
      const seating = new SeatingPlansReportsPage(sharedPage);
      await openOrSkip(seating);
      await seating.openSession(SEMESTER, session.date, session.session);
      expect(seating.source.plan, 'a saved seating plan').not.toBeNull();
      expect(seating.savedSeats, 'seats given').toHaveLength(seating.writerIds.length);
      expect(seatingRuleBreaks(seating.savedSeats, seating.halls, seating.writerIds)).toEqual(NO_RULE_BREAKS);

      // What the galley shows: everyone in their seat, and each damaged seat left as damaged.
      await seating.expectGalley(expectedSessionSeating(session));
      for (const hall of SEATING_PLAN.halls) {
        for (const title of damagedSeatTitles(hall)) await expect(seating.hallCard(hall).getByTitle(title, { exact: true }), title).toBeVisible();
      }
    });
  }

  test('a locked plan cannot be changed or deleted; once unlocked it can be again (the lock is put back as it was found)', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-09-R6' });
    const seating = new SeatingPlansReportsPage(sharedPage);
    await openOrSkip(seating);
    await seating.openSession(SEMESTER, first.date, first.session);
    const wasLocked = seating.savedLocked;
    try {
      await seating.setLock(true);
      await expect(seating.lockedNote).toHaveText(SEATING_TEXT.locked);
      await expect(seating.saveButton).toBeDisabled();
      await expect(seating.deletePlanButton).toHaveCount(0);
      await expect(seating.hallSelectionButton).toBeDisabled();
      await expect(seating.hallOrderSelect).toBeDisabled();
      await expect(seating.patternBox('FIT')).toBeDisabled();
      await expect(seating.seedBox('BRANCH')).toBeDisabled();
      await expect(seating.unlockButton).toBeEnabled();

      // The lock is stored, not just shown: a fresh visit finds it locked, with the same seats.
      await seating.openSession(SEMESTER, first.date, first.session);
      expect(seating.savedLocked, 'locked after a fresh visit').toBe(true);
      await expect(seating.status).toHaveText('LOCKED');
      await seating.expectGalley(expectedSessionSeating(first));

      await seating.setLock(false);
      await expect(seating.lockedNote).toHaveCount(0);
      await expect(seating.saveButton).toBeEnabled();
      await expect(seating.deletePlanButton).toBeEnabled();
      await expect(seating.hallSelectionButton).toBeEnabled();
      await expect(seating.patternBox('FIT')).toBeEnabled();
      await expect(seating.lockButton).toBeEnabled();
    } finally {
      await seating.openSession(SEMESTER, first.date, first.session);
      await seating.setLock(wasLocked);
    }
    seating.expectSavedPlan(expectedSessionSeating(first));
  });

  test('Delete plan asks first, and answering Cancel keeps the saved plan', async ({ sharedPage }) => {
    const seating = new SeatingPlansReportsPage(sharedPage);
    await openOrSkip(seating);
    await seating.openSession(SEMESTER, first.date, first.session);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(seating.savedLocked, `the plan of ${slot(first)} is locked, so it offers no Delete`);
    let asked = '';
    const cancelled = onceConfirm(sharedPage, (d) => {
      asked = d.message();
      return d.dismiss();
    });
    await seating.deletePlanButton.click();
    await cancelled;
    await expect.poll(() => asked).toBe(SEATING_TEXT.deletePrompt);
    await expect(seating.status).toHaveText('SAVED');

    await seating.openSession(SEMESTER, first.date, first.session);
    seating.expectSavedPlan(expectedSessionSeating(first));
  });

  test('the pattern, the grouping and the paper order change the seats at once, Undo takes each change back, and nothing is saved', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-09-R3' }, { type: 'rule', description: 'EP-09-R4 (DRAFT)' });
    const seating = new SeatingPlansReportsPage(sharedPage);
    await openOrSkip(seating);
    await seating.openSession(SEMESTER, first.date, first.session);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(seating.savedLocked, `the plan of ${slot(first)} is locked, so its seats cannot be changed on screen`);
    await expect(seating.undoButton).toBeDisabled();
    await expect(seating.resetOrderButton).toBeDisabled();

    const students = sessionStudents(first);
    for (const pattern of ['BA_BA', 'AA_BB', 'FIT'] as const) {
      await seating.patternBox(pattern).click();
      await expect(seating.patternBox(pattern)).toBeChecked();
      await seating.expectGalley(expectedSeating(students, { ...plan, pattern }, paperOrder));
      await expect(seating.status).toHaveText('EDITING');
      await seating.undoButton.click();
      await expect(seating.patternBox(plan.pattern)).toBeChecked();
      await seating.expectGalley(expectedSessionSeating(first));
    }

    await seating.seedBox('GENDER').click();
    await seating.expectGalley(expectedSeating(students, { ...plan, arrangement: 'GENDER' }, paperOrder));
    await seating.undoButton.click();

    // The second paper moved before the first one takes the first seat of every bench.
    const [a, b, ...others] = paperOrder as [string, string, ...string[]];
    await seating.movePaperUp(b);
    await seating.expectGalley(expectedSeating(students, plan, [b, a, ...others]));
    await seating.resetOrderButton.click();
    await seating.expectGalley(expectedSessionSeating(first));

    await seating.openSession(SEMESTER, first.date, first.session);
    seating.expectSavedPlan(expectedSessionSeating(first));
  });

  test('with Auto-update off the seats stay as they are until Run is chosen', async ({ sharedPage }) => {
    const seating = new SeatingPlansReportsPage(sharedPage);
    await openOrSkip(seating);
    await seating.openSession(SEMESTER, first.date, first.session);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(seating.savedLocked, `the plan of ${slot(first)} is locked, so its seats cannot be changed on screen`);
    await seating.autoUpdateBox.uncheck();
    await seating.runButton.click();
    await expect(seating.staleNote).toHaveCount(0);

    await seating.patternBox('BA_BA').click();
    await expect(seating.staleNote).toBeVisible();
    await seating.expectGalley(expectedSessionSeating(first));
    await seating.runButton.click();
    await expect(seating.staleNote).toHaveCount(0);
    await seating.expectGalley(expectedSeating(sessionStudents(first), { ...plan, pattern: 'BA_BA' }, paperOrder));

    await seating.openSession(SEMESTER, first.date, first.session);
    await expect(seating.autoUpdateBox).toBeChecked();
    seating.expectSavedPlan(expectedSessionSeating(first));
  });

  test('Shuffle mixes the students of a paper inside their hall or over all halls; every seat keeps its paper, and Undo brings back the same mix', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-09-R1' }, { type: 'rule', description: 'EP-09-R3' }, { type: 'rule', description: 'EP-09-R4 (DRAFT)' });
    const seating = new SeatingPlansReportsPage(sharedPage);
    await openOrSkip(seating);
    await seating.openSession(SEMESTER, first.date, first.session);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(seating.savedLocked, `the plan of ${slot(first)} is locked, so its seats cannot be changed on screen`);
    await seating.expectGalley(expectedSessionSeating(first));
    const saved = await seating.shownSeats();
    expect(saved).toHaveLength(seating.writerIds.length);
    await expect(seating.reshuffleButton).toBeDisabled();
    /** The seats once they differ from the ones before. */
    const mixedSince = async (before: GalleySeat[]) => {
      await expect.poll(async () => whoSitsWhere(await seating.shownSeats()), { message: 'the students must be mixed' }).not.toEqual(whoSitsWhere(before));
      return seating.shownSeats();
    };

    // Within each hall: everyone stays in their hall, on a seat of their own paper.
    await seating.shuffleBox('HALL').click();
    const inHall = await mixedSince(saved);
    expect(papersBySeat(inHall)).toEqual(papersBySeat(saved));
    expect(hallOfStudent(inHall)).toEqual(hallOfStudent(saved));

    await seating.reshuffleButton.click();
    const again = await mixedSince(inHall);
    expect(papersBySeat(again)).toEqual(papersBySeat(saved));
    expect(hallOfStudent(again)).toEqual(hallOfStudent(saved));
    await seating.undoButton.click();
    await expect.poll(async () => whoSitsWhere(await seating.shownSeats()), { message: 'Undo must bring back the mix before' }).toEqual(whoSitsWhere(inHall));

    // Across all halls: still one seat each and the same paper on every seat, but anywhere.
    await seating.shuffleBox('ALL').click();
    const everywhere = await mixedSince(inHall);
    expect(papersBySeat(everywhere)).toEqual(papersBySeat(saved));
    expect(everywhere.map((s) => s.registerNo).sort()).toEqual(saved.map((s) => s.registerNo).sort());

    // Reports are of the saved plan, so an unsaved one cannot be printed.
    for (const report of [seating.hallChartsButton, seating.registerListButton, seating.hallListsButton]) await expect(report).toBeDisabled();

    await seating.shuffleBox('NONE').click();
    await seating.expectGalley(expectedSessionSeating(first));
    await seating.openSession(SEMESTER, first.date, first.session);
    seating.expectSavedPlan(expectedSessionSeating(first));
  });

  test('a list narrowed to one department is not saved without asking, and Cancel keeps everybody\'s seat', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-09-R1' });
    const seating = new SeatingPlansReportsPage(sharedPage);
    await openOrSkip(seating);
    await seating.openSession(SEMESTER, first.date, first.session);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(seating.savedLocked, `the plan of ${slot(first)} is locked`);
    const department = first.papers[0]!.students[0]!.branchName;
    const theirs = sessionStudents(first).filter((s) => s.branchName === department);
    await seating.branchFilter.selectOption(department);
    await seating.expectGalley(expectedSeating(theirs, plan, paperOrder));
    const attempt = await seating.attemptSaveDeclining();
    expect(attempt).toEqual({ saveEnabled: true, question: SEATING_TEXT.filterOn, saveSent: false });

    await seating.openSession(SEMESTER, first.date, first.session);
    seating.expectSavedPlan(expectedSessionSeating(first));
  });

  test('the printed hall charts, register list and hall-wise lists show every student in the saved hall and seat', async ({ sharedPage }) => {
    const seating = new SeatingPlansReportsPage(sharedPage);
    await openOrSkip(seating);
    await seating.openSession(SEMESTER, first.date, first.session);
    const expected = expectedSeatingReports(first);

    const register = await seating.printReport(seating.registerListButton);
    expect(register.map((s) => s.heading)).toEqual(['Register number, hall and seat']);
    expect(register[0]!.lines[0]).toBe(expected.title);
    expect(register[0]!.rows).toEqual(expected.register);

    const lists = await seating.printReport(seating.hallListsButton);
    expect(lists.map((s) => ({ heading: s.heading, rows: s.rows }))).toEqual(expected.hallLists);

    const charts = await seating.printReport(seating.hallChartsButton);
    expect(
      charts.map((s) => ({
        heading: s.heading,
        seated: s.boxes.filter(([, who]) => who !== '' && who !== 'X').sort((x, y) => Number(x[0]) - Number(y[0])),
        damaged: s.boxes.filter(([, who]) => who === 'X').length,
      })),
    ).toEqual(expected.charts);
  });

  // Last on purpose: it fails until the app follows EP-09-R5 (a known app gap), and a failure stops the serial tests after it.
  test('halls too small: the galley says how many have no seat, lists them, and the plan cannot be saved; the saved plan stays as it was', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-09-R5' }, { type: 'rule', description: 'EP-09-R2' });
    const seating = new SeatingPlansReportsPage(sharedPage);
    const halls = new ExamHallsPage(sharedPage);
    const expected = short;
    expect(expected.unseated.length, `${SHORT_HALL.name} must be too small for ${slot(first)}`).toBeGreaterThan(0);
    await openOrSkip(seating);
    try {
      testInfo.annotations.push({ type: 'ensure', description: `${SHORT_HALL.name}: ${await halls.ensureHall(SHORT_HALL)}` });
      await seating.openSession(SEMESTER, first.date, first.session);
      // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
      test.skip(seating.savedLocked, `the plan of ${slot(first)} is locked, so its halls cannot be changed on screen`);
      await seating.replaceHalls(SHORT_PLAN.halls);
      await expect(seating.status).toHaveText('EDITING');

      // The short hall's capacity is its usable seats (the damaged one is never given out), and every seat is filled.
      await seating.expectGalley(expected);
      for (const title of damagedSeatTitles(SHORT_HALL.name)) await expect(seating.hallCard(SHORT_HALL.name).getByTitle(title, { exact: true })).toBeVisible();
      await expect(seating.unseatedWarning).toHaveText(SEATING_TEXT.unseated(expected.unseated.length, expected.required - expected.available));
      // EP-09-R5 asks for the students without a seat to be listed, so the office knows whom to place.
      await expect.soft(seating.page.getByText(firstUnseated, { exact: true }), 'the students without a seat are listed (EP-09-R5)').toBeVisible();

      // Save must not let an incomplete plan through. Any "Save anyway?" question is answered Cancel, so nothing is stored.
      const attempt = await seating.attemptSaveDeclining();
      expect(attempt.saveSent, 'no save request may go out').toBe(false);
      await expect(seating.status).toHaveText('EDITING');
      expect.soft(attempt, 'a plan that leaves students without a seat cannot be saved (EP-09-R5)').toEqual({ saveEnabled: false, question: null, saveSent: false });

      // A fresh visit finds the saved plan exactly as before.
      await seating.openSession(SEMESTER, first.date, first.session);
      seating.expectSavedPlan(expectedSessionSeating(first));
      await expect(seating.status).toHaveText('SAVED');
    } finally {
      await halls.removeIfPresent(SHORT_HALL.name);
    }
  });
});
