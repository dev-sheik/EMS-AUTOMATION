import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import {
  BATCH2022,
  cycleOfSemester,
  examStartDate,
  expectedAbstract,
  expectedRoll,
  shortDate,
  timetableOf,
  timetableOfSemester,
  type TimetableEntry,
} from '../../test-data';
import { ensureQpCodes } from '../../utils/ensure/ensureQpCodes';
import { currentBatchSemester } from '../../utils/flow/batchSemester';
import { onceConfirm } from '../../utils/confirm';
import { readAllCellText } from '../../utils/excel';

/**
 * Exam Timetable for semester 1 of batch 2022 (END SEMESTER NOV/DEC 2022): the date and session of every paper, as the
 * controller of examinations publishes it, before seating and attendance.
 */
const SEMESTER = 1;
const cycle = cycleOfSemester(SEMESTER);
const entries = timetableOfSemester(SEMESTER);
const cse = timetableOf('CSE', SEMESTER);
const written = entries.filter((e) => e.written);
const others = entries.filter((e) => !e.written);
const students = (branch: 'CSE' | 'ECE') => expectedRoll(branch, SEMESTER).length;
const [firstCse, secondCse] = cse as [TimetableEntry, TimetableEntry];
const [cseName] = BATCH2022.branches.map((b) => b.name) as [string];

test.describe(`Exam Timetable (EP-07), batch ${BATCH_YEAR}, semester ${SEMESTER} (${cycle.name})`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    const at = await currentBatchSemester(sharedPage);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(at === null || at < SEMESTER, `batch ${BATCH_YEAR} is not in semester ${SEMESTER} yet (current: ${at ?? 'none'})`);
    // Papers come from the nominal roll and carry their question paper codes.
    await ensureQpCodes(sharedPage, SEMESTER);
  });

  test(`the semester ${SEMESTER} timetable is published: start dates, and every paper's date and session`, async ({ examTimetablePage: tt }, testInfo) => {
    const result = await tt.ensureSemester(SEMESTER);
    testInfo.annotations.push({ type: 'ensure', description: JSON.stringify(result) });
  });

  test('every paper of both departments is listed with its students, Q.P. code, date, weekday and session; there are no arrears', async ({ examTimetablePage: tt }) => {
    await tt.openSemester(SEMESTER);
    await tt.expectEntries(entries);
    await expect(tt.arrearPanel).toContainText('0 subjects');
    await expect(tt.arrearPanel.getByText('No subjects.')).toBeVisible();
    // A fresh visit shows no SAVED / EDITING pill.
    await expect(tt.status).toHaveCount(0);
  });

  test('the department and batch filters narrow the list', async ({ examTimetablePage: tt }) => {
    await tt.openSemester(SEMESTER);
    await expect(tt.batchSelect.locator('option')).toHaveText(['All', String(BATCH_YEAR)]);
    await tt.branchSelect.selectOption({ label: cseName });
    await tt.expectEntries(cse);
    await tt.batchSelect.selectOption(String(BATCH_YEAR));
    await tt.expectEntries(cse);
  });

  test('Regulars hides the arrear panel, and Arrears shows only the (empty) arrear panel', async ({ examTimetablePage: tt }) => {
    await tt.openSemester(SEMESTER);
    await tt.subjectsSelect.selectOption('REGULAR');
    await expect(tt.arrearPanel).toHaveCount(0);
    await tt.expectEntries(entries);
    await tt.subjectsSelect.selectOption('ARREAR');
    await expect(tt.page.getByText('No subjects have registered students in this cycle yet. Build the nominal roll first.')).toBeVisible();
  });

  test('the abstract counts the papers and students of each date and session', async ({ examTimetablePage: tt }) => {
    const expected = expectedAbstract(SEMESTER);
    await tt.openSemester(SEMESTER);
    await tt.abstractButton.click();
    await expect(tt.abstractButton).toHaveAttribute('aria-pressed', 'true');
    const rows = tt.abstractTable.getByRole('row').filter({ has: tt.page.getByRole('cell') });
    await expect(rows).toHaveCount(expected.length);
    for (const [i, a] of expected.entries()) {
      const cells = rows.nth(i).getByRole('cell');
      await expect(cells.nth(0)).toHaveText(shortDate(a.date));
      await expect(cells.nth(2)).toHaveText(a.session === 'FORENOON' ? 'FN' : 'AN');
      await expect(cells.nth(3)).toHaveText(String(a.papers));
      await expect(cells.nth(4)).toHaveText(String(a.students));
    }
  });

  test('Generate leaves a timetable alone when every written paper already has a date', async ({ examTimetablePage: tt }) => {
    await tt.openSemester(SEMESTER);
    await tt.generate();
    await expect(tt.notice).toContainText('Nothing to schedule: every written paper shown already has a date. Tick "Schedule again" to replace them.');
    await expect(tt.status).toHaveCount(0);
  });

  test('"Schedule again" places the written papers only and leaves practicals to us; Cancel keeps the published dates', async ({ examTimetablePage: tt }) => {
    await tt.openSemester(SEMESTER);
    await tt.scheduleAgainBox.check();
    await tt.generate();
    await expect(tt.notice).toContainText(`${written.length} subjects scheduled. Check them under "Clash check", then Save.`);
    await expect(tt.notice).toContainText(`${others.length} practical or project papers were left out: they are not written examinations. Set their dates by hand if needed.`);
    await expect(tt.status).toHaveText('EDITING');
    await tt.cancelButton.click();
    await tt.openSemester(SEMESTER);
    await tt.expectEntries(entries);
  });

  test('Generate refuses more than 7 days between papers', async ({ examTimetablePage: tt }) => {
    await tt.openSemester(SEMESTER);
    await tt.scheduleAgainBox.check();
    await tt.gapDaysInput.fill('8');
    await tt.generate();
    await tt.expectRefusal('Up to 7 days between papers');
    await expect(tt.status).toHaveCount(0);
  });

  test('Generate refuses a department without a start date (the start date is put back)', async ({ examTimetablePage: tt }) => {
    await tt.openSemester(SEMESTER);
    await tt.showStartDates();
    try {
      await tt.startDateBox(cseName).fill('');
      await tt.saveStartDates();
      await tt.scheduleAgainBox.check();
      await tt.generate();
      await tt.expectRefusal(`Set the exam start date of: ${cseName}.`);
      await expect(tt.status).toHaveCount(0);
    } finally {
      await tt.restoreStartDate(SEMESTER, cseName, examStartDate(SEMESTER));
    }
    await tt.openSemester(SEMESTER);
    await tt.showStartDates();
    await expect(tt.startDateBox(cseName)).toHaveValue(examStartDate(SEMESTER));
  });

  test('two papers of one student in the same session are refused on Save, and nothing is saved', async ({ examTimetablePage: tt }) => {
    await tt.openSemester(SEMESTER);
    await tt.dateBox(secondCse.subject.code).fill(firstCse.examDate);
    await expect(tt.status).toHaveText('EDITING');
    await tt.saveButton.click();
    await expect(tt.alert).toContainText('A student cannot have a regular and an arrear paper on one date, or two papers in one session.');
    await expect(tt.alert).toContainText(firstCse.subject.code);
    await expect(tt.alert).toContainText(secondCse.subject.code);
    await expect(tt.alert).toContainText(`on ${shortDate(firstCse.examDate)} (${students('CSE')} students, same session)`);
    await tt.cancelButton.click();
    await tt.openSemester(SEMESTER);
    await tt.expectEntries(entries);
  });

  test('Export downloads the timetable with every paper', async ({ examTimetablePage: tt }) => {
    await tt.openSemester(SEMESTER);
    const download = await tt.exportFile();
    expect(download.suggestedFilename()).toBe('exam-timetable.xlsx');
    const file = test.info().outputPath('exam-timetable.xlsx');
    await download.saveAs(file);
    const cells = await readAllCellText(file);
    for (const e of entries) {
      expect(cells, `${e.subject.code} in the export`).toContain(e.subject.code);
    }
  });

  test('choosing another exam with unsaved dates asks first, and Cancel keeps you here', async ({ examTimetablePage: tt }) => {
    await tt.openSemester(SEMESTER);
    await tt.sessionSelect(firstCse.subject.code).selectOption('AFTERNOON');
    onceConfirm(tt.page, (d) => {
      expect(d.message()).toBe('Discard your unsaved changes?');
      void d.dismiss();
    });
    await tt.cycleSelect.selectOption(await tt.cycleValue(cycleOfSemester(SEMESTER + 1)));
    await expect(tt.sessionSelect(firstCse.subject.code)).toHaveValue('AFTERNOON');
    await tt.cancelButton.click();
    await tt.openSemester(SEMESTER);
    await tt.expectEntries(entries);
  });
});
