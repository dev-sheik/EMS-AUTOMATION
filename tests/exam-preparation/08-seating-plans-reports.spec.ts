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
  expectedSessionSeating,
  seatingRuleBreaks,
  seatingSessions,
  sessionStudents,
} from '../../test-data/exam-preparation/seating-plans.data';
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
