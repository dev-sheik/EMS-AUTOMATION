import type { Page, Request } from '@playwright/test';
import { IS_THROWAWAY_DATABASE, THROWAWAY_REASON } from '../../config';
import { test, expect } from '../../fixtures/auth.fixture';
import { IndividualMarkEntryPage } from '../../pages/results/IndividualMarkEntryPage';
import { MarkEntryPage } from '../../pages/results/MarkEntryPage';
import { PracticalMarkEntryPage } from '../../pages/results/PracticalMarkEntryPage';
import { SEMESTERS, cycleOfSemester } from '../../test-data';
import { cycleOptionLabel } from '../../test-data/exam-preparation/exam-applications.data';
import {
  type EntryLine,
  MARK_ENTRY_REFUSALS,
  PRACTICAL_OPEN_TEXT as OPEN,
  type PracticalSheet,
  RECORD_SPLIT,
  TOO_SHORT_REASON,
  UNLOCK_REASON,
  abstractOfMarks,
  markInWords,
  practicalSheets,
  toEse,
  tomorrow,
  valuedOutOf,
} from '../../test-data/results/external-marks.data';
import { INDIVIDUAL_TEXT, NOT_A_MARK, corrected, papersOfStudent } from '../../test-data/results/individual-mark-entry.data';
import { PRACTICAL_CLERK } from '../../test-data/setup/user-privileges.data';
import { choiceOption } from '../../utils/choice';
import { onceConfirm } from '../../utils/confirm';
import { publishAgain, takeResultsBack } from '../../utils/flow/reopenedResults';
import { asReadOnlyUser, serverAnswer } from '../../utils/readOnlyUser';

/**
 * Practical Mark Entry by register number (RS-06): laboratories and projects, one sheet per course and branch, every
 * student's total out of 100 (or AB), converted to the end semester maximum on upload.
 *
 * Checked against the owner's confirmed rules (2026-12-24): RS-06-R7 (upload locks the sheet) and RS-06-R9 (a
 * published cycle cannot be changed). The full flow enters every practical sheet and publishes its cycle, so the rules of
 * an open sheet (RS-06-R3 a mark above its maximum, RS-06-R6 examiners and date, RS-06-R7 the unlock) are tried in the
 * second group, which takes the last exam's results back first and publishes them again at the end. That leaves entries in
 * the audit history for good, so it runs only on a throwaway copy of the database.
 */
const SEMESTER = 1;
const cycle = cycleOfSemester(SEMESTER);
const sheets: PracticalSheet[] = practicalSheets(SEMESTER);

test.describe(`Practical Mark Entry by register number (RS-06), semester ${SEMESTER}`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    const pm = new PracticalMarkEntryPage(sharedPage);
    await pm.open();
    let ready = (await pm.cycleSelect.locator('option', { hasText: cycleOptionLabel(cycle) }).count()) > 0;
    if (ready) {
      await pm.loadSheet(cycle, sheets[0] as PracticalSheet);
      ready = await pm.isPublished();
    }
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(!ready, `semester ${SEMESTER}'s results are not published yet (the full flow enters and publishes them)`);
  });

  for (const sheet of sheets) {
    test(`${sheet.subject.code} (${sheet.branch}): every student's total as uploaded, and the published sheet can no longer change`, async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'RS-06-R7' }, { type: 'rule', description: 'RS-06-R9' });
      const pm = new PracticalMarkEntryPage(sharedPage);
      await pm.open();
      await pm.loadSheet(cycle, sheet);
      await expect(pm.courseSelect.locator('option:checked')).toContainText(`(${sheet.students.length} students)`);
      await pm.expectSheet(sheet);
      await expect(pm.marks.getByText(MARK_ENTRY_REFUSALS.practicalPublishedFull)).toBeVisible();
      // A published sheet shows each total as text, with no box to type in, and the absent ticks disabled.
      for (const s of sheet.students) {
        await expect(pm.totalBox(s.line.registerNo), `${s.line.registerNo} total`).toHaveCount(0);
        await expect(pm.absentBox(s.line.registerNo), `${s.line.registerNo} absent`).toBeDisabled();
      }
      await expect(pm.uploadButton).toHaveCount(0);
      await expect(pm.marks.getByRole('button', { name: 'Unlock', exact: true })).toHaveCount(0);
    });
  }

  test('the printed mark statement gives each student\'s marks in figures and words with the abstract; the attendance sheet has a line to sign for everyone', async ({ sharedPage }) => {
    const [sheet] = sheets as [PracticalSheet];
    const pm = new PracticalMarkEntryPage(sharedPage);
    await pm.open();
    await pm.loadSheet(cycle, sheet);
    const date = sheet.valuationDate.split('-').reverse().join('-');
    const isStudent = (r: string[]) => /^\d{12}$/.test(r[1] ?? '');

    const statement = await pm.print('statement');
    for (const text of ['Mark statement', `Date of Examination : ${date}`, `${sheet.subject.code} - ${sheet.subject.name}`, sheet.internalExaminer.name, sheet.externalExaminer.name]) {
      expect(statement.text, `the statement must say "${text}"`).toContain(text);
    }
    expect(statement.text, 'uploaded marks are no draft').not.toContain('Draft');
    expect(statement.rows.filter(isStudent)).toEqual(sheet.students.map((s, i) => [String(i + 1), s.line.registerNo, s.line.student.name, String(s.valMark), markInWords(s.valMark)]));
    expect(statement.rows.at(-1)).toEqual(abstractOfMarks(sheet.students.map((s) => s.valMark)));

    const attendance = await pm.print('attendance');
    expect(attendance.text).toContain('Attendance sheet');
    const lines = attendance.rows.filter(isStudent);
    expect(lines.map((r) => r.slice(0, 3))).toEqual(sheet.students.map((s, i) => [String(i + 1), s.line.registerNo, s.line.student.name]));
    // The answer book number, "AB" and signature columns are for the hall to fill in.
    expect(lines.flatMap((r) => r.slice(3)).filter((cell) => cell !== '')).toEqual([]);
  });
});

/* ---------- an uploaded sheet opened again ---------- */

// The last exam: no later exam has grown out of its results.
const LAST = SEMESTERS;
const lastCycle = cycleOfSemester(LAST);
const open = practicalSheets(LAST)[0] as PracticalSheet;
const max = valuedOutOf(open.subject);
const marked = open.students.filter((s): s is EntryLine & { valMark: number } => s.valMark !== 'AB');
const [one, two] = marked as [(typeof marked)[number], (typeof marked)[number]];

/** The first student's mark after a retotalling finds (or takes away) 10 marks. */
const retotalled = one.valMark + (one.valMark > max - 10 ? -10 : 10);

/** The uploads the browser sends while `act` runs: a refusal on screen must not have reached the server. */
async function uploadsDuring(page: Page, act: () => Promise<void>): Promise<number> {
  let sent = 0;
  const count = (r: Request) => {
    if (r.url().includes('/api/practical-marks/upload')) sent += 1;
  };
  page.on('request', count);
  try {
    await act();
  } finally {
    page.off('request', count);
  }
  return sent;
}

test.describe(`Practical Mark Entry by register number (RS-06), ${open.subject.code} opened again after the semester ${LAST} results`, () => {
  test.describe.configure({ mode: 'serial' });
  let ready = false;

  test.beforeAll(async ({ sharedPage }) => {
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(!IS_THROWAWAY_DATABASE, THROWAWAY_REASON);
    const pm = new PracticalMarkEntryPage(sharedPage);
    await pm.open();
    ready = (await pm.cycleSelect.locator('option', { hasText: cycleOptionLabel(lastCycle) }).count()) > 0;
    if (ready) {
      await pm.loadSheet(lastCycle, open);
      ready = await pm.isLocked();
    }
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(!ready, `the practical marks of semester ${LAST} are not uploaded yet (the full flow enters them)`);
    await takeResultsBack(sharedPage, LAST);
  });

  test.beforeEach(async ({ sharedPage }) => {
    const pm = new PracticalMarkEntryPage(sharedPage);
    await pm.open();
    await pm.loadSheet(lastCycle, open);
  });

  test.afterAll(async ({ sharedPage }) => {
    if (ready) await publishAgain(sharedPage, LAST, open);
  });

  test('someone who enters marks but may not unlock them sees the uploaded sheet without an Unlock button, and the server refuses it too', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-07-R1 (DRAFT)' });
    await asReadOnlyUser(
      sharedPage,
      async (page) => {
        const pm = new PracticalMarkEntryPage(page);
        await pm.open();
        await pm.loadSheet(lastCycle, open);
        await pm.expectSheet(open);
        await expect(pm.marks.getByText(OPEN.noUnlockRight)).toBeVisible();
        await expect(pm.unlockButton).toHaveCount(0);
        await expect(pm.uploadButton).toHaveCount(0);

        const again = page.waitForResponse((r) => r.request().method() === 'GET' && /\/api\/practical-marks\?/.test(r.url()));
        await pm.loadButton.click();
        const { sheet } = (await (await again).json()) as { sheet: { id: number } };
        expect(await serverAnswer(page, 'POST', `/api/practical-marks/${sheet.id}/unlock`, { reason: UNLOCK_REASON })).toBe(403);
      },
      PRACTICAL_CLERK,
    );
  });

  test('unlocking needs a reason of at least 5 characters, and opens the sheet with its marks for correction', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-06-R7' }, { type: 'rule', description: 'RS-07-R2 (DRAFT)' }, { type: 'rule', description: 'RS-07-R4 (DRAFT)' });
    const pm = new PracticalMarkEntryPage(sharedPage);
    await expect(pm.totalBox(one.line.registerNo), 'a locked sheet has no box to type in').toHaveCount(0);
    await pm.unlockButton.click();
    await pm.giveReason(TOO_SHORT_REASON);
    await expect(pm.marks.getByText(OPEN.shortReason, { exact: true })).toBeVisible();
    expect(await pm.isLocked()).toBe(true);
    await pm.marks.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(pm.unlockReason).toHaveCount(0);

    await pm.unlock(UNLOCK_REASON);
    for (const s of marked) await expect(pm.totalBox(s.line.registerNo), s.line.registerNo).toHaveValue(String(s.valMark));
    await expect(pm.uploadButton).toBeEnabled();
    // Still open after a fresh visit: it stays so until the marks are uploaded again.
    await pm.open();
    await pm.loadSheet(lastCycle, open);
    expect(await pm.isLocked()).toBe(false);
    await expect(pm.marks.getByText('DRAFT', { exact: true })).toBeVisible();
  });

  test('a mark above the maximum, or something that is not a mark, is named and marked red, and can be neither saved nor uploaded', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-06-R3' });
    const pm = new PracticalMarkEntryPage(sharedPage);
    const box = pm.totalBox(one.line.registerNo);
    const wrong: [string, string][] = [
      [String(max + 1), OPEN.aboveMax(one.line.registerNo, max + 1, max)],
      [NOT_A_MARK, OPEN.notAMark(one.line.registerNo, NOT_A_MARK)],
      ['-5', OPEN.notAMark(one.line.registerNo, '-5')],
    ];
    for (const [typed, message] of wrong) {
      await test.step(typed, async () => {
        await box.fill(typed);
        await expect(box).toHaveAttribute('aria-invalid', 'true');
        await expect(pm.marks.getByRole('listitem').filter({ hasText: message })).toBeVisible();
        await expect(pm.saveButton).toBeDisabled();
        const sent = await uploadsDuring(sharedPage, async () => {
          await pm.uploadButton.click();
          await expect(pm.alert).toContainText(message);
        });
        expect(sent, 'nothing goes to the server').toBe(0);
      });
    }
    // The maximum itself is a mark like any other.
    await box.fill(String(max));
    await expect(box).toHaveAttribute('aria-invalid', 'false');
    await expect(pm.saveButton).toBeEnabled();
    await pm.cancelButton.click();
    await expect(box).toHaveValue(String(one.valMark));
    await expect(pm.saveButton).toBeDisabled();
  });

  test('Upload is refused with every reason at once: a student without a mark, one person as both examiners, a valuation date missing or still to come', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-06-R6' });
    const pm = new PracticalMarkEntryPage(sharedPage);
    await pm.totalBox(one.line.registerNo).fill('');
    await pm.totalBox(two.line.registerNo).fill('');
    await pm.pickStaff(sharedPage.locator('#pm-external'), open.internalExaminer);
    await pm.dateBox.fill(tomorrow());
    const sent = await uploadsDuring(sharedPage, async () => {
      await pm.uploadButton.click();
      for (const message of [OPEN.notEntered([one.line.registerNo, two.line.registerNo]), OPEN.sameExaminers, OPEN.futureDate]) await expect(pm.alert).toContainText(message);
      await pm.dateBox.fill('');
      await pm.uploadButton.click();
      await expect(pm.alert).toContainText(OPEN.noDate);
    });
    expect(sent, 'nothing goes to the server').toBe(0);
    await pm.cancelButton.click();
    await expect(pm.dateBox).toHaveValue(open.valuationDate);
    await expect(pm.totalBox(one.line.registerNo)).toHaveValue(String(one.valMark));
  });

  test('record and practical marks entered apart: their maxima make up the course\'s, both marks are needed, and the total is their sum', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-06-R2 (DRAFT)' });
    const pm = new PracticalMarkEntryPage(sharedPage);
    const no = one.line.registerNo;
    const problem = (text: string) => pm.marks.getByRole('listitem').filter({ hasText: text });
    const asked = onceConfirm(sharedPage, (d) => {
      expect(d.message()).toContain(`${marked.length} student(s) have a total mark.`);
      return d.accept();
    });
    await choiceOption(pm.selection, 'Record & practical mark').click();
    await asked;
    await sharedPage.locator('#pm-rmax').fill(String(RECORD_SPLIT.record));
    await sharedPage.locator('#pm-pmax').fill(String(max - RECORD_SPLIT.record - 10));
    await expect(problem(OPEN.maximaDoNotAddUp(max, max - 10))).toBeVisible();
    await sharedPage.locator('#pm-pmax').fill(String(max - RECORD_SPLIT.record));
    await expect(problem(OPEN.maximaDoNotAddUp(max, max - 10))).toHaveCount(0);

    await pm.recordBox(no).fill(String(RECORD_SPLIT.record));
    await expect(problem(OPEN.bothMarks(no))).toBeVisible();
    await pm.practicalBox(no).fill('60');
    await expect(problem(no)).toHaveCount(0);
    await expect(pm.row(no).getByRole('cell').nth(6), 'the total').toHaveText(String(RECORD_SPLIT.record + 60));
    await expect(pm.row(no).getByRole('cell').nth(7), 'the end semester mark').toHaveText(String(toEse(RECORD_SPLIT.record + 60, open.subject)));
    await pm.recordBox(no).fill(String(RECORD_SPLIT.record + 1));
    await expect(problem(OPEN.aboveRecordMax(no, RECORD_SPLIT.record + 1, RECORD_SPLIT.record))).toBeVisible();
    await expect(pm.recordBox(no)).toHaveAttribute('aria-invalid', 'true');
    await expect(pm.saveButton).toBeDisabled();

    // Left unsaved: Cancel brings the totals back.
    await pm.cancelButton.click();
    await expect(pm.totalBox(no)).toHaveValue(String(one.valMark));
  });

  test('leaving marks unsaved asks first: Cancel keeps them, Discard drops them', async ({ sharedPage }) => {
    const pm = new PracticalMarkEntryPage(sharedPage);
    const box = pm.totalBox(one.line.registerNo);
    await box.fill('77');
    const other = String(practicalSheets(LAST).find((s) => s.batch !== open.batch)?.batch ?? '');
    const kept = onceConfirm(sharedPage, (d) => {
      expect(d.message()).toBe('Discard the marks you have not saved?');
      return d.dismiss();
    });
    await pm.batchSelect.selectOption(other);
    await kept;
    await expect(box).toHaveValue('77');
    const dropped = onceConfirm(sharedPage, (d) => d.accept());
    await pm.batchSelect.selectOption(other);
    await dropped;
    await expect(box).toHaveCount(0);
    await pm.open();
    await pm.loadSheet(lastCycle, open);
    await expect(box).toHaveValue(String(one.valMark));
  });

  test('a corrected mark counts only once uploaded and finalized again: saved, the old result stands; uploaded, the result waits for Final Mark Review', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-06-R7' }, { type: 'rule', description: 'RS-07-R4 (DRAFT)' }, { type: 'rule', description: 'RS-02-R3 (DRAFT)' });
    const pm = new PracticalMarkEntryPage(sharedPage);
    const individual = new IndividualMarkEntryPage(sharedPage);
    const review = new MarkEntryPage(sharedPage);
    const { student, subject } = one.line;
    const papers = papersOfStudent(student, LAST).length;

    await pm.totalBox(one.line.registerNo).fill(String(retotalled));
    await pm.saveButton.click();
    await expect(pm.marks.getByText(OPEN.draftSaved, { exact: true })).toBeVisible();
    await individual.openStudent(lastCycle, student);
    await individual.expectLine(one.line);

    await pm.open();
    await pm.loadSheet(lastCycle, open);
    await expect(pm.totalBox(one.line.registerNo)).toHaveValue(String(retotalled));
    await pm.upload(open);
    expect(await pm.isLocked()).toBe(true);

    await individual.openStudent(lastCycle, student);
    await expect(individual.region.getByText(INDIVIDUAL_TEXT.waiting(1, papers))).toBeVisible();
    expect((await individual.outcome(subject.code)).result).toBe(INDIVIDUAL_TEXT.notFinalized);
    await expect(individual.ciaBox(subject.code)).toBeDisabled();
    await expect(individual.eseBox(subject.code)).toBeDisabled();

    await review.openSheet(lastCycle, open.branch, 'Both', open.batch);
    await review.finalize(open.students.length);
    await individual.openStudent(lastCycle, student);
    await individual.expectLine(corrected(one.line, { ese: toEse(retotalled, subject) }));
  });
});
