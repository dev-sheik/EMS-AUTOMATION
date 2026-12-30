import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { cycleOfSemester, shortDate } from '../../test-data';
import { INTERNAL_TESTS, INTERNAL_TEST_LEVEL } from '../../test-data/setup/internal-test-settings.data';
import {
  addDays,
  fillDates,
  internalTestByCode,
  internalTestTimetable,
  internalTestTimetableOf,
  isSunday,
  paperColumns,
  semesterOptionLabel,
  testStartDate,
  type TestPaperEntry,
} from '../../test-data/exam-preparation/internal-tests.data';
import { BRANCH_NAME, InternalTestTimetablePage } from '../../pages/exam-preparation/InternalTestTimetablePage';
import { ensureInternalTestSettings } from '../../utils/ensure/ensureInternalTestSettings';
import { ensureNominalRollPrerequisites } from '../../utils/ensure/ensureNominalRoll';
import { currentBatchSemester } from '../../utils/flow/batchSemester';
import { onceConfirm } from '../../utils/confirm';
import { readAllCellText } from '../../utils/excel';
import { capturePrintedPage } from '../../utils/print';

/**
 * Internal Test Timetable for semester 1 of batch 2022 (2022 · Odd semester): the dates of every paper of the two
 * continuous internal assessments and the model examination, all before the end-semester exam starts.
 */
const SEMESTER = 1;
const cycle = cycleOfSemester(SEMESTER);
const CIA1 = internalTestByCode('CIA1');
const CIA2 = internalTestByCode('CIA2');
const MODEL = internalTestByCode('MODEL');
const cia1 = internalTestTimetable(CIA1, SEMESTER);
const [firstCse, secondCse] = internalTestTimetableOf(CIA1, 'CSE', SEMESTER) as [TestPaperEntry, TestPaperEntry];
/** Where the batch is now: only its own semester's option reads "(current)". */
let batchSemester: number | null = null;

test.describe(`Internal Test Timetable (EP-08), batch ${BATCH_YEAR}, semester ${SEMESTER} (${semesterOptionLabel(cycle)})`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    const at = await currentBatchSemester(sharedPage);
    batchSemester = at;
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(at === null || at < SEMESTER, `batch ${BATCH_YEAR} is not in semester ${SEMESTER} yet (current: ${at ?? 'none'})`);
    // The papers are the subjects of each branch's semester; the tests come from Internal Test Settings.
    await ensureNominalRollPrerequisites(sharedPage, SEMESTER);
    await ensureInternalTestSettings(sharedPage);
  });

  test(`every paper of every internal test of semester ${SEMESTER} has its date and session`, async ({ sharedPage }, testInfo) => {
    const result = await new InternalTestTimetablePage(sharedPage).ensureSemester(SEMESTER);
    testInfo.annotations.push({ type: 'ensure', description: JSON.stringify(result) });
  });

  test('each test is timetabled on working days, paper by paper, and ends before the end-semester exam', async ({ sharedPage }) => {
    const tt = new InternalTestTimetablePage(sharedPage);
    for (const t of INTERNAL_TESTS) {
      const entries = internalTestTimetable(t, SEMESTER);
      await tt.openTest(SEMESTER, t);
      await tt.expectEntries(entries, SEMESTER);
    }
  });

  test('the grid shows both branches against the paper numbers, with the semester it is for', async ({ sharedPage }) => {
    const tt = new InternalTestTimetablePage(sharedPage);
    await tt.openTest(SEMESTER, CIA1);
    await expect(tt.cycleSelect.locator('option:checked')).toHaveText(`${semesterOptionLabel(cycle)}${batchSemester === SEMESTER ? ' (current)' : ''}`);
    await expect(tt.batchSelect).toHaveValue(String(BATCH_YEAR));
    await expect(tt.page.getByText(`Semester ${SEMESTER} papers of batch ${BATCH_YEAR}. Days that are Sundays or holidays are flagged.`)).toBeVisible();
    await expect(tt.grid.getByRole('rowheader')).toHaveText([BRANCH_NAME.CSE, BRANCH_NAME.ECE]);
    await expect(tt.grid.getByRole('columnheader')).toHaveCount(paperColumns(SEMESTER) + 1);
    // A fresh visit has no SAVED / EDITING pill; Save and Cancel wait for a change.
    await expect(tt.status).toHaveCount(0);
    await expect(tt.saveButton).toBeDisabled();
    await expect(tt.cancelButton).toBeDisabled();
    await expect(tt.exportButton).toBeEnabled();
  });

  test('the test drop-down names each test with its programme category, and each test keeps its own dates', async ({ sharedPage }) => {
    const tt = new InternalTestTimetablePage(sharedPage);
    await tt.open();
    for (const t of INTERNAL_TESTS) {
      await expect(tt.testSelect.locator('option', { hasText: `${INTERNAL_TEST_LEVEL} · ${t.code} · ${t.name}` })).toHaveCount(1);
    }
    await tt.show(SEMESTER, CIA2);
    await expect(tt.dateBox(firstCse)).toHaveValue(testStartDate(CIA2, SEMESTER));
    await tt.show(SEMESTER, MODEL);
    await expect(tt.dateBox(firstCse)).toHaveValue(testStartDate(MODEL, SEMESTER));
  });

  test('an edit shows EDITING, Cancel puts the saved date back', async ({ sharedPage }) => {
    const tt = new InternalTestTimetablePage(sharedPage);
    await tt.openTest(SEMESTER, CIA1);
    await tt.dateBox(firstCse).fill(addDays(firstCse.date, 1));
    await expect(tt.status).toHaveText('EDITING');
    await expect(tt.saveButton).toBeEnabled();
    // Export and Clear wait until the change is saved or dropped.
    await expect(tt.exportButton).toBeDisabled();
    await expect(tt.clearButton).toBeDisabled();
    await tt.cancelButton.click();
    await expect(tt.dateBox(firstCse)).toHaveValue(firstCse.date);
    await expect(tt.status).toHaveCount(0);
  });

  test('a date on a Sunday is flagged in the paper\'s cell (and not saved)', async ({ sharedPage }) => {
    const tt = new InternalTestTimetablePage(sharedPage);
    let sunday = firstCse.date;
    while (!isSunday(sunday)) sunday = addDays(sunday, 1);
    await tt.openTest(SEMESTER, CIA1);
    await tt.dateBox(firstCse).fill(sunday);
    await expect(tt.cellOf(firstCse)).toContainText('Holiday: Sunday');
    await tt.cancelButton.click();
    await expect(tt.cellOf(firstCse)).not.toContainText('Holiday:');
  });

  test('a paper with a date but no session is refused on Save, and nothing is saved', async ({ sharedPage }) => {
    const tt = new InternalTestTimetablePage(sharedPage);
    await tt.openTest(SEMESTER, CIA1);
    await tt.sessionSelect(secondCse).selectOption('');
    await tt.saveButton.click();
    await expect(tt.cellOf(secondCse).getByRole('alert')).toHaveText('Choose the session (FN or AN) for every paper that has a date');
    await expect(tt.status).toHaveText('EDITING');
    await tt.cancelButton.click();
    await tt.openTest(SEMESTER, CIA1);
    await tt.expectEntries(cia1, SEMESTER);
  });

  test('"Fill dates" asks before replacing dates, then gives paper n the n-th day from the start (Saturdays count, Sundays do not); Cancel drops it', async ({ sharedPage }) => {
    const tt = new InternalTestTimetablePage(sharedPage);
    // A Friday start, so the app's rule shows: the second paper goes on the Saturday, the third skips the Sunday.
    const friday = addDays(testStartDate(CIA1, SEMESTER), -3);
    const expected = fillDates(friday, paperColumns(SEMESTER));
    await tt.openTest(SEMESTER, CIA1);
    await expect(tt.fillDatesButton).toBeDisabled();
    await tt.startDateInput.fill(friday);

    const cancelled = onceConfirm(tt.page, (d) => {
      expect(d.message()).toBe('Replace the dates already set for these papers?');
      return d.dismiss();
    });
    await tt.fillDatesButton.click();
    await cancelled;
    await expect(tt.dateBox(firstCse)).toHaveValue(firstCse.date);
    await expect(tt.status).toHaveCount(0);

    const accepted = onceConfirm(tt.page, (d) => d.accept());
    await tt.fillDatesButton.click();
    await accepted;
    await expect(tt.status).toHaveText('EDITING');
    for (const e of cia1) {
      await expect(tt.dateBox(e)).toHaveValue(expected[e.paperNo - 1] as string);
      await expect(tt.sessionSelect(e)).toHaveValue(e.session);
    }
    await tt.cancelButton.click();
    await tt.openTest(SEMESTER, CIA1);
    await tt.expectEntries(cia1, SEMESTER);
  });

  test('choosing another test with unsaved dates asks first; Cancel keeps you here, OK drops the change', async ({ sharedPage }) => {
    const tt = new InternalTestTimetablePage(sharedPage);
    await tt.openTest(SEMESTER, CIA1);
    await tt.sessionSelect(firstCse).selectOption('AFTERNOON');
    const cia2 = await tt.testValue(CIA2);

    const cancelled = onceConfirm(tt.page, (d) => {
      expect(d.message()).toBe('Discard your unsaved changes?');
      return d.dismiss();
    });
    await tt.testSelect.selectOption(cia2);
    await cancelled;
    await expect(tt.sessionSelect(firstCse)).toHaveValue('AFTERNOON');
    await expect(tt.status).toHaveText('EDITING');

    const accepted = onceConfirm(tt.page, (d) => d.accept());
    await tt.testSelect.selectOption(cia2);
    await accepted;
    await expect(tt.printHeading).toContainText(`${CIA2.name} timetable`);
    await expect(tt.status).toHaveCount(0);

    await tt.openTest(SEMESTER, CIA1);
    await tt.expectEntries(cia1, SEMESTER);
  });

  test('Clear Ex.Date asks first; Cancel keeps every date, OK clears the test (and it is put back)', async ({ sharedPage }) => {
    const tt = new InternalTestTimetablePage(sharedPage);
    const model = internalTestTimetable(MODEL, SEMESTER);
    await tt.openTest(SEMESTER, MODEL);
    const cancelled = onceConfirm(tt.page, (d) => {
      expect(d.message()).toBe('Clear every date and session shown?');
      return d.dismiss();
    });
    await tt.clearButton.click();
    await cancelled;
    await tt.openTest(SEMESTER, MODEL);
    await tt.expectEntries(model, SEMESTER);

    try {
      const accepted = onceConfirm(tt.page, (d) => d.accept());
      const cleared = tt.page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes('/api/internal-test-timetable'));
      await tt.clearButton.click();
      await accepted;
      expect((await cleared).ok()).toBe(true);
      for (const e of model) {
        await expect(tt.dateBox(e)).toHaveValue('');
        await expect(tt.sessionSelect(e)).toHaveValue('');
      }
      // With no dates there is nothing to export or clear.
      await expect(tt.exportButton).toBeDisabled();
      await expect(tt.clearButton).toBeDisabled();
    } finally {
      await tt.ensureTest(SEMESTER, MODEL);
    }
    await tt.openTest(SEMESTER, MODEL);
    await tt.expectEntries(model, SEMESTER);
  });

  test('the printed timetable has the test\'s heading and every paper with its date, without the screen\'s buttons', async ({ sharedPage }) => {
    const tt = new InternalTestTimetablePage(sharedPage);
    await tt.openTest(SEMESTER, CIA1);
    const { text: printed, cutOff } = await capturePrintedPage(sharedPage, () => tt.printButton.click());
    expect(cutOff, 'panels cut off on paper').toEqual([]);
    expect(printed).toContain(`${CIA1.name} timetable · ${cycle.name} · batch ${BATCH_YEAR} · semester ${SEMESTER}`);
    for (const e of cia1) {
      expect(printed, `${e.subject.code} on paper`).toContain(e.subject.code);
      expect(printed, `${e.subject.code}'s date on paper`).toContain(shortDate(e.date));
    }
    for (const button of ['Fill dates', 'Export']) expect(printed, `"${button}" is not printed`).not.toContain(button);
  });

  test('Export downloads the test\'s timetable with every paper, its day and session', async ({ sharedPage }) => {
    const tt = new InternalTestTimetablePage(sharedPage);
    await tt.openTest(SEMESTER, CIA1);
    const download = await tt.exportFile();
    expect(download.suggestedFilename()).toBe('internal-test-timetable.xlsx');
    const file = test.info().outputPath('internal-test-timetable.xlsx');
    await download.saveAs(file);
    const cells = await readAllCellText(file);
    expect(cells).toContain(`${CIA1.name} timetable: ${cycle.year} odd semester, batch ${BATCH_YEAR}, semester ${SEMESTER}`);
    for (const e of cia1) {
      expect(cells, `${e.subject.code} in the export`).toContain(e.subject.code);
      expect(cells, `${e.subject.code}'s date in the export`).toContain(e.date);
    }
    expect(cells).toContain('FN');
  });
});
