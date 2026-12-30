import { test, expect } from '../../fixtures/auth.fixture';
import { PracticalExamSchedulesPage } from '../../pages/exam-preparation/PracticalExamSchedulesPage';
import { cycleOfSemester, shortDate } from '../../test-data';
import {
  ENDS_BEFORE_START_SITTING,
  EXAMINER_BUSY_SITTING,
  HOLIDAY_SITTING,
  OTHER_PRACTICAL_COURSE,
  OVERLAPPING_SITTING,
  PRACTICAL_CYCLE,
  PRACTICAL_COURSE,
  PRACTICAL_EXTERNAL,
  PRACTICAL_GATE_REASON,
  PRACTICAL_HOLIDAY,
  PRACTICAL_INTERNAL,
  PRACTICAL_REGISTER_NOS,
  PRACTICAL_SEMESTER,
  PRACTICAL_TEXT,
  REVERSED_RANGE_SITTING,
  SPLIT_SITTINGS,
  SUNDAY_SITTING,
  TEMP_SITTING,
  TEMP_SITTING_EDITED,
  VENUE_BUSY_SITTING,
  WRITTEN_PAPER,
  WRITTEN_SESSION_SITTING,
  type PracticalSittingData,
} from '../../test-data/exam-preparation/practical-schedules.data';
import { readSheetRows } from '../../utils/excel';

/**
 * Practical Exam Schedules (EP-10), against the rules the owner confirmed (2026-12-24):
 * - EP-10-R1: every registered student of a practical course is in exactly one sitting of it; two sittings of one
 *   course and batch may not overlap in section and register number range;
 * - EP-10-R2: the internal and the external examiner are different people;
 * - EP-10-R3: an examiner, and a venue, is in at most one sitting of a date and session;
 * - EP-10-R4: a sitting ends after it starts; the range is not typed backwards;
 * - EP-10-R5: practicals only on working days, never in a session in which the same students write a paper (the app
 *   does not check this: those tests fail until it does, owner's choice; they come last so they stop nothing);
 * - EP-10-R7: a sitting stays in its cycle.
 *
 * Works in semester 7's cycle on the ECE laboratory (see the data file). Every sitting added here is temporary
 * (owner's choice): its venue carries a mark, and strays are removed before, after and in a finally.
 */
const otherCycle = cycleOfSemester(PRACTICAL_SEMESTER + 1);
let ready = false;

test.describe('Practical Exam Schedules (EP-10)', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    const pr = new PracticalExamSchedulesPage(sharedPage);
    ready = await pr.offersCourse(PRACTICAL_CYCLE, PRACTICAL_COURSE);
    // Strays of an interrupted run would make the clash tests fail for the wrong reason.
    await pr.removeStrays(PRACTICAL_CYCLE);
  });

  test.beforeEach(() => {
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(!ready, PRACTICAL_GATE_REASON);
  });

  test.afterAll(async ({ sharedPage }) => {
    await new PracticalExamSchedulesPage(sharedPage).removeStrays(PRACTICAL_CYCLE);
  });

  test('only practical courses students registered for in the cycle are offered: the laboratories, not the written papers', async ({ sharedPage }) => {
    const pr = new PracticalExamSchedulesPage(sharedPage);
    await pr.openCycle(PRACTICAL_CYCLE);
    for (const lab of [PRACTICAL_COURSE, OTHER_PRACTICAL_COURSE]) {
      await expect(pr.courseFilter.locator('option', { hasText: `${lab.code} · ` }), lab.code).toHaveCount(1);
    }
    await expect(pr.courseFilter.locator('option', { hasText: `${WRITTEN_PAPER.subject.code} · ` }), 'a written paper').toHaveCount(0);
  });

  test('a new sitting needs a course and a date; nothing is saved without them', async ({ sharedPage }) => {
    const pr = new PracticalExamSchedulesPage(sharedPage);
    await pr.openCycle(PRACTICAL_CYCLE);
    await pr.startNew();
    await pr.saveButton.click();
    await pr.expectRefusal(PRACTICAL_TEXT.chooseCourse);
    await pr.expectRefusal(PRACTICAL_TEXT.chooseDate);
    await expect(pr.dialogTitle).toHaveText('New sitting');
    await pr.cancelButton.click();
    await expect(pr.dialog).toHaveCount(0);

    await pr.openCycle(PRACTICAL_CYCLE);
    await expect(pr.temporaryRows).toHaveCount(0);
  });

  test('Cancel and Close drop a filled-in sitting without saving it', async ({ sharedPage }) => {
    const pr = new PracticalExamSchedulesPage(sharedPage);
    await pr.openCycle(PRACTICAL_CYCLE);
    await pr.startNew();
    await pr.fillForm(TEMP_SITTING);
    await expect(pr.saveButton).toBeEnabled();
    await pr.cancelButton.click();
    await expect(pr.dialog).toHaveCount(0);
    await pr.startNew();
    await pr.fillForm(TEMP_SITTING);
    await pr.closeButton.click();
    await expect(pr.dialog).toHaveCount(0);
    await expect(pr.rowOf(TEMP_SITTING.venue)).toHaveCount(0);

    await pr.openCycle(PRACTICAL_CYCLE);
    await expect(pr.temporaryRows).toHaveCount(0);
  });

  test('add, edit and remove a sitting; it stays in its own cycle', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-10-R7' });
    const pr = new PracticalExamSchedulesPage(sharedPage);
    try {
      await pr.openCycle(PRACTICAL_CYCLE);
      await pr.add(TEMP_SITTING);

      await pr.openCycle(PRACTICAL_CYCLE);
      await pr.expectRow(TEMP_SITTING);
      await pr.startEdit(TEMP_SITTING.venue);
      await pr.expectForm(TEMP_SITTING);
      // The dialog has no exam cycle to change: a sitting cannot be moved to another cycle from the screen.
      await expect(pr.dialog.locator('#pr-cycle')).toHaveCount(0);
      await expect(pr.dialog.getByLabel('Exam cycle')).toHaveCount(0);
      await pr.fillForm(TEMP_SITTING_EDITED);
      await pr.save();
      await pr.expectRow(TEMP_SITTING_EDITED);

      await pr.openCycle(PRACTICAL_CYCLE);
      await pr.expectRow(TEMP_SITTING_EDITED);
      await expect(pr.rowOf(TEMP_SITTING.venue)).toHaveCount(0);
      // Not listed under another cycle.
      await pr.showCycle(otherCycle);
      await expect(pr.temporaryRows).toHaveCount(0);

      // "Cancel" on the prompt keeps the sitting; confirming removes it.
      await pr.openCycle(PRACTICAL_CYCLE);
      await pr.startEdit(TEMP_SITTING_EDITED.venue);
      // Whether the prompt can be answered with the sitting open is its own test (known app gap, below).
      await pr.removeOpen(false);
      await pr.closeIfOpen();
      await pr.openCycle(PRACTICAL_CYCLE);
      await pr.expectRow(TEMP_SITTING_EDITED);
      await pr.startEdit(TEMP_SITTING_EDITED.venue);
      await pr.removeOpen(true);
      await expect(pr.dialog).toHaveCount(0);
      await expect(pr.rowOf(TEMP_SITTING_EDITED.venue)).toHaveCount(0);

      await pr.openCycle(PRACTICAL_CYCLE);
      await expect(pr.temporaryRows).toHaveCount(0);
    } finally {
      await pr.removeStrays(PRACTICAL_CYCLE);
    }
  });

  test('a sitting is on the consolidated Excel report and has a cover sheet to print, both with its course, time, place, students and examiners', async ({ sharedPage }) => {
    const pr = new PracticalExamSchedulesPage(sharedPage);
    const s = TEMP_SITTING;
    try {
      await pr.openCycle(PRACTICAL_CYCLE);
      await pr.add(s);

      const download = await pr.exportReport();
      expect(download.suggestedFilename()).toBe('practical-schedules.xlsx');
      const rows = await readSheetRows(download, 'Practical exams');
      expect(rows[0]?.[0]).toBe(`Practical examination schedule: ${PRACTICAL_CYCLE.name}`);
      const line = rows.find((r) => r.includes(s.venue)) ?? [];
      expect(line).toEqual(expect.arrayContaining([
        String(s.batchYear), s.subject.code, s.subject.name, s.examDate, 'FN', s.fromTime, s.toTime, s.regFrom, s.regTo, PRACTICAL_INTERNAL.name, PRACTICAL_EXTERNAL.name, String(s.strength),
      ]));

      await pr.openCycle(PRACTICAL_CYCLE);
      const covers = await pr.printCovers();
      expect(covers).toHaveLength(1);
      const cover = Object.fromEntries((covers[0]?.rows ?? []).map((r) => [r[0], r[1]]));
      expect(cover).toMatchObject({
        Course: `${s.subject.code} · ${s.subject.name}`,
        'Programme / branch': s.branch,
        Batch: String(s.batchYear),
        'Date and session': `${shortDate(s.examDate)} · FN · ${s.fromTime} to ${s.toTime}`,
        Venue: s.venue,
        'Register numbers': `${s.regFrom} to ${s.regTo}`,
        'Number of students': String(s.strength),
        'Internal examiner': PRACTICAL_INTERNAL.name,
        'External examiner': PRACTICAL_EXTERNAL.name,
      });
    } finally {
      await pr.removeStrays(PRACTICAL_CYCLE);
    }
  });

  test('two sittings split by register number cover every registered student once; a third overlapping them is refused and nothing is saved', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-10-R1' });
    const pr = new PracticalExamSchedulesPage(sharedPage);
    const [morning, afternoon] = SPLIT_SITTINGS;
    try {
      await pr.openCycle(PRACTICAL_CYCLE);
      await pr.add(morning);
      await pr.add(afternoon);

      // The two strengths add up to the class: nobody is left out and nobody sits twice.
      await pr.openCycle(PRACTICAL_CYCLE);
      await pr.filterBy({ batch: morning.batchYear, branch: morning.branch, course: PRACTICAL_COURSE });
      await pr.expectRow(morning);
      await pr.expectRow(afternoon);
      expect(morning.strength + afternoon.strength).toBe(PRACTICAL_REGISTER_NOS.length);
      expect(afternoon.regFrom > morning.regTo, 'the ranges do not overlap').toBe(true);
      await expect(pr.coverSheetsButton).toHaveText(`Cover sheets (${await pr.rows.count()})`);
      // The other department's filter hides them.
      await pr.filterBy({ branch: EXAMINER_BUSY_SITTING.branch });
      await expect(pr.temporaryRows).toHaveCount(0);

      await pr.openCycle(PRACTICAL_CYCLE);
      await pr.startNew();
      await pr.fillForm(OVERLAPPING_SITTING);
      await pr.saveButton.click();
      await expect(pr.serverRefusal).toContainText(PRACTICAL_TEXT.overlap);

      await pr.openCycle(PRACTICAL_CYCLE);
      await expect(pr.rowOf(OVERLAPPING_SITTING.venue)).toHaveCount(0);
      await expect(pr.temporaryRows).toHaveCount(2);
    } finally {
      await pr.removeStrays(PRACTICAL_CYCLE);
    }
  });

  test('the internal examiner is never offered as the external one: the two are always different people', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-10-R2' });
    const pr = new PracticalExamSchedulesPage(sharedPage);
    await pr.openCycle(PRACTICAL_CYCLE);
    await pr.startNew();
    await pr.fillForm({ ...TEMP_SITTING, external: null });
    const internal = await pr.staffOffered(pr.internalSelect);
    const external = await pr.staffOffered(pr.externalSelect);
    expect(internal).toContain(PRACTICAL_INTERNAL.name);
    expect(external).toContain(PRACTICAL_EXTERNAL.name);
    expect(external, 'nobody is on both lists').toEqual(external.filter((name) => !internal.includes(name)));
    // The same person cannot be picked twice, so the form's own refusal never shows.
    await expect(pr.page.getByRole('alert').filter({ hasText: PRACTICAL_TEXT.sameExaminer })).toHaveCount(0);
    await pr.cancelButton.click();

    await pr.openCycle(PRACTICAL_CYCLE);
    await expect(pr.temporaryRows).toHaveCount(0);
  });

  const clashes: { title: string; data: PracticalSittingData; message: string }[] = [
    { title: 'an examiner already on another sitting in the same date and session', data: EXAMINER_BUSY_SITTING, message: PRACTICAL_TEXT.examinerBusy(TEMP_SITTING) },
    { title: 'a venue already holding another sitting in the same date and session (letter case ignored)', data: VENUE_BUSY_SITTING, message: PRACTICAL_TEXT.venueBusy(VENUE_BUSY_SITTING.venue, TEMP_SITTING) },
  ];
  for (const c of clashes) {
    test(`${c.title} is refused, and nothing is saved`, async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'EP-10-R3' });
      const pr = new PracticalExamSchedulesPage(sharedPage);
      try {
        await pr.openCycle(PRACTICAL_CYCLE);
        await pr.add(TEMP_SITTING);
        await pr.startNew();
        await pr.fillForm(c.data);
        await pr.saveButton.click();
        await expect(pr.serverRefusal).toContainText(c.message);
        await expect(pr.dialogTitle).toHaveText('New sitting');
        await pr.cancelButton.click();

        await pr.openCycle(PRACTICAL_CYCLE);
        await pr.expectRow(TEMP_SITTING);
        await expect(pr.temporaryRows).toHaveCount(1);
      } finally {
        await pr.removeStrays(PRACTICAL_CYCLE);
      }
    });
  }

  const backwards: { title: string; data: PracticalSittingData; message: string }[] = [
    { title: 'a sitting that ends before it starts', data: ENDS_BEFORE_START_SITTING, message: PRACTICAL_TEXT.endsBeforeStart },
    { title: 'a register number range typed backwards', data: REVERSED_RANGE_SITTING, message: PRACTICAL_TEXT.reversedRange },
  ];
  for (const b of backwards) {
    test(`${b.title} is refused, and nothing is saved`, async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'EP-10-R4' });
      const pr = new PracticalExamSchedulesPage(sharedPage);
      try {
        await pr.openCycle(PRACTICAL_CYCLE);
        await pr.startNew();
        await pr.fillForm(b.data);
        await pr.saveButton.click();
        await pr.expectRefusal(b.message);
        await expect(pr.dialogTitle).toHaveText('New sitting');
        await pr.cancelButton.click();

        await pr.openCycle(PRACTICAL_CYCLE);
        await expect(pr.temporaryRows).toHaveCount(0);
      } finally {
        await pr.removeStrays(PRACTICAL_CYCLE);
      }
    });
  }

});

/**
 * Known app gaps: these tests fail until the app is fixed. They are not serial, so each one runs even when another
 * fails (a failure restarts the worker, which costs a new login, but no check is hidden behind another).
 */
test.describe('Practical Exam Schedules (EP-10): known app gaps', () => {
  let open = false;

  test.beforeAll(async ({ sharedPage }) => {
    const pr = new PracticalExamSchedulesPage(sharedPage);
    open = await pr.offersCourse(PRACTICAL_CYCLE, PRACTICAL_COURSE);
    await pr.removeStrays(PRACTICAL_CYCLE);
  });

  test.beforeEach(() => {
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(!open, PRACTICAL_GATE_REASON);
  });

  test.afterAll(async ({ sharedPage }) => {
    await new PracticalExamSchedulesPage(sharedPage).removeStrays(PRACTICAL_CYCLE);
  });

  test('the "Remove this sitting?" prompt can be answered while the sitting is open', async ({ sharedPage }) => {
    const pr = new PracticalExamSchedulesPage(sharedPage);
    try {
      await pr.openCycle(PRACTICAL_CYCLE);
      await pr.add(TEMP_SITTING);
      await pr.startEdit(TEMP_SITTING.venue);
      // The sitting is a modal dialog and the prompt is not, so it opens behind it: a user cannot click it.
      const { answerable } = await pr.removeOpen(true);
      expect(answerable, 'the prompt is reachable without closing the sitting first').toBe(true);
    } finally {
      await pr.removeStrays(PRACTICAL_CYCLE);
    }
  });

  // EP-10-R5 is not checked by the app: these fail until it is.
  const offDays: { title: string; data: PracticalSittingData }[] = [
    { title: `a practical on a Sunday (${SUNDAY_SITTING.examDate})`, data: SUNDAY_SITTING },
    { title: `a practical on a holiday (${PRACTICAL_HOLIDAY.nature}, ${HOLIDAY_SITTING.examDate})`, data: HOLIDAY_SITTING },
    {
      title: `a practical in the session in which its students write ${WRITTEN_PAPER.subject.code} (${WRITTEN_PAPER.examDate}, forenoon)`,
      data: WRITTEN_SESSION_SITTING,
    },
  ];
  for (const o of offDays) {
    test(`${o.title} is refused, and nothing is saved`, async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'EP-10-R5' });
      const pr = new PracticalExamSchedulesPage(sharedPage);
      try {
        await pr.openCycle(PRACTICAL_CYCLE);
        await pr.startNew();
        await pr.fillForm(o.data);
        await pr.saveButton.click();
        // Soft: the app has no wording for this yet; what matters is that nothing is saved.
        await expect.soft(pr.serverRefusal).toBeVisible();

        await pr.openCycle(PRACTICAL_CYCLE);
        await expect(pr.rowOf(o.data.venue), 'the sitting must not be saved').toHaveCount(0);
      } finally {
        await pr.removeStrays(PRACTICAL_CYCLE);
      }
    });
  }
});
