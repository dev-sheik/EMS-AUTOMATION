import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import {
  BATCH2022,
  arrearPapersOf,
  batchSemester,
  cycleOfSemester,
  cycleOptionLabel,
  daysApart,
  examDayNumber,
  examStartDate,
  expectedAbstract,
  expectedRegisterNo,
  expectedRoll,
  isExamDay,
  regularSubjects,
  shortDate,
  studentPaperText,
  timetableOf,
  timetableOfSemester,
  type TimetableEntry,
  batchesInExam,
} from '../../test-data';
import { ensureQpCodes } from '../../utils/ensure/ensureQpCodes';
import { currentBatchSemester } from '../../utils/flow/batchSemester';
import { onceConfirm } from '../../utils/confirm';
import { readAllCellText } from '../../utils/excel';
import { capturePrintedPage } from '../../utils/print';
import { ExamTimetablePage } from '../../pages/exam-preparation/ExamTimetablePage';

/**
 * Exam Timetable for semester 1 of batch 2022 (END SEMESTER NOV/DEC 2022): the date and session of every paper, as the
 * controller of examinations publishes it, before seating and attendance.
 */
const SEMESTER = 1;
const cycle = cycleOfSemester(SEMESTER);
// The screen lists written papers only (practicals and projects have their own schedule).
const entries = timetableOfSemester(SEMESTER).filter((e) => e.written);
const cse = timetableOf('CSE', SEMESTER).filter((e) => e.written);
const written = entries;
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

  test('Print prints the timetable as it is filtered: one department alone, without the filters and buttons', async ({ examTimetablePage: tt }) => {
    await tt.openSemester(SEMESTER);
    await tt.branchSelect.selectOption({ label: cseName });
    await tt.subjectsSelect.selectOption('REGULAR');
    const printed = await capturePrintedPage(tt.page, () => tt.printButton.click());
    expect(printed.text).toContain(`Examination timetable ${cycleOptionLabel(cycle)}`);
    expect(printed.tables).toHaveLength(1);
    expect(printed.tables[0]?.slice(1)).toEqual(cse.map(ExamTimetablePage.printedLine));
    for (const button of ['Generate timetable', 'Start dates', 'Clear dates', 'Export']) expect(printed.text, `"${button}" is not printed`).not.toContain(button);
  });

  test('Clear dates asks first and clears only the papers ticked; Cancel brings the dates back', async ({ examTimetablePage: tt }) => {
    await tt.openSemester(SEMESTER);
    let asked = '';
    const cancelled = onceConfirm(tt.page, (d) => {
      asked = d.message();
      return d.dismiss();
    });
    await tt.clearDatesButton.click();
    await cancelled;
    expect(asked).toBe(`Clear the exam dates and sessions of all ${entries.length} subjects shown?`);
    await tt.expectEntry(firstCse);

    await tt.rowOf(firstCse.subject.code).getByRole('checkbox').check();
    onceConfirm(tt.page, (d) => {
      asked = d.message();
      return d.accept();
    });
    await tt.clearDatesButton.click();
    await expect(tt.dateBox(firstCse.subject.code)).toHaveValue('');
    await expect(tt.sessionSelect(firstCse.subject.code)).toHaveValue('');
    expect(asked).toBe('Clear the exam dates and sessions of the 1 selected subjects?');
    await tt.expectEntry(secondCse);
    // The code stays: only the date and session are cleared.
    await expect(tt.qpBox(firstCse.subject.code)).toHaveValue(firstCse.qpCode);

    await tt.cancelButton.click();
    await tt.openSemester(SEMESTER);
    await tt.expectEntries(entries);
  });

  test('"Days between papers" leaves every class that many free days between two papers', async ({ examTimetablePage: tt }) => {
    const gap = 2;
    await tt.openSemester(SEMESTER);
    await tt.dayOrderBox.uncheck();
    await tt.scheduleAgainBox.check();
    await tt.gapDaysInput.fill(String(gap));
    await tt.generate();
    await expect(tt.notice).toContainText(`${written.length} subjects scheduled.`);
    const shown = await tt.shownLines();
    for (const branch of ['CSE', 'ECE'] as const) {
      const codes = timetableOf(branch, SEMESTER).filter((e) => e.written).map((e) => e.subject.code);
      const dates = shown.filter((l) => codes.includes(l.code)).map((l) => l.date).sort();
      expect(dates, `${branch} papers`).toHaveLength(codes.length);
      expect(dates[0]).toBe(examStartDate(SEMESTER));
      for (const [i, date] of dates.slice(1).entries()) expect(daysApart(dates[i] as string, date), `${branch}: ${dates[i]} and ${date}`).toBeGreaterThan(gap);
    }
    await tt.cancelButton.click();
    await tt.openSemester(SEMESTER);
    await tt.expectEntries(entries);
  });

  test('"Seats per session" is never exceeded, and a paper larger than it is reported, not forced into a session', async ({ examTimetablePage: tt }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-07-R8 (DRAFT)' });
    const largest = Math.max(students('CSE'), students('ECE'));
    await tt.openSemester(SEMESTER);
    await tt.scheduleAgainBox.check();

    // One seat too few for both departments together: they can no longer write on the same day.
    const seats = students('CSE') + students('ECE') - 1;
    await tt.seatsInput.fill(String(seats));
    await tt.generate();
    await expect(tt.notice).toContainText(`${written.length} subjects scheduled.`);
    const perSession = new Map<string, number>();
    for (const l of await tt.shownLines()) {
      const writers = entries.find((e) => e.subject.code === l.code)?.writers ?? 0;
      perSession.set(`${l.date} ${l.session}`, (perSession.get(`${l.date} ${l.session}`) ?? 0) + writers);
    }
    for (const [session, n] of perSession) expect(n, session).toBeLessThanOrEqual(seats);
    await tt.cancelButton.click();

    await tt.openSemester(SEMESTER);
    await tt.scheduleAgainBox.check();
    await tt.seatsInput.fill(String(largest - 1));
    await tt.generate();
    await expect(tt.notice).toContainText(`It has ${largest} students, more than the ${largest - 1} seats of a session`);
    await tt.openSemester(SEMESTER);
    await tt.expectEntries(entries);
  });

  test('the clash check finds nothing on the published timetable, and shows who is hit once two papers of a class meet', async ({ examTimetablePage: tt }) => {
    const days = new Set(entries.map((e) => e.examDate));
    await tt.openSemester(SEMESTER);
    await tt.clashCheckTab.click();
    await expect(tt.noClashes).toBeVisible();
    await tt.expectTile('Exam days', days.size);
    await tt.expectTile('Papers with a date', entries.length);
    await tt.expectTile('Papers without a date', 0);
    await tt.expectTile('Students with a clash', 0);
    await tt.expectTile('Students checked', students('CSE') + students('ECE'));

    // The second CSE paper moved onto the first one's day and session, on screen only.
    await tt.subjectsTab.click();
    await tt.dateBox(secondCse.subject.code).fill(firstCse.examDate);
    await tt.clashCheckTab.click();
    await expect(tt.clashAlert).toContainText(`${students('CSE')} students have a clash on 1 day.`);
    await expect(tt.clashAlert).toContainText('This includes your unsaved changes.');
    await tt.expectTile('Students with a clash', students('CSE'));
    const day = tt.calendarRow(firstCse.examDate).getByRole('button');
    await expect(day).toContainText(`${students('CSE')} students`);
    await day.click();
    await expect(tt.page.getByText('two papers in one session', { exact: false }).nth(1)).toBeVisible();

    await tt.cancelButton.click();
    await expect(tt.noClashes).toBeVisible();
    await tt.openSemester(SEMESTER);
    await tt.expectEntries(entries);
  });

  test('choosing another exam with unsaved dates asks first, and Cancel keeps you here', async ({ examTimetablePage: tt }) => {
    await tt.openSemester(SEMESTER);
    await tt.sessionSelect(firstCse.subject.code).selectOption('AFTERNOON');
    const cancelled = onceConfirm(tt.page, (d) => {
      expect(d.message()).toBe('Discard your unsaved changes?');
      return d.dismiss();
    });
    await tt.cycleSelect.selectOption(await tt.cycleValue(cycleOfSemester(SEMESTER + 1)));
    await cancelled;
    await expect(tt.sessionSelect(firstCse.subject.code)).toHaveValue('AFTERNOON');
    await tt.cancelButton.click();
    await tt.openSemester(SEMESTER);
    await tt.expectEntries(entries);
  });
});

/**
 * The timetable of an exam several batches write together, the latest one the college has reached. Everything is generated
 * on screen and dropped again; the published timetable is not touched.
 */
test.describe('Exam Timetable (EP-07): an exam with several batches and arrears', () => {
  test.describe.configure({ mode: 'serial' });

  /** Exam 8 has almost no written regular papers left for batch 2022, so exam 7 is the fullest one. */
  let exam = 0;

  test.beforeAll(async ({ sharedPage }) => {
    exam = Math.min((await currentBatchSemester(sharedPage)) ?? 0, 7);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(exam < 2, 'the college has not reached an exam with arrears yet');
  });

  test('a generated timetable follows the rules: working days from the start date, regular papers in the forenoon, arrears in the afternoon, batches taking turns, and nobody with a clash', async ({ examTimetablePage: tt }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-07-R10' }, { type: 'rule', description: 'EP-07-R2 to R5, R7 (DRAFT)' });
    const batches = batchesInExam(exam);
    /** 2022 and 2024 write on one exam day, 2023 and 2025 on the next. */
    const turnOf = (batch: number) => ((batch - BATCH_YEAR) % 2) + 1;
    await tt.openSemester(exam);
    await tt.scheduleAgainBox.check();
    for (const batch of batches) await tt.dayBox(batch).fill(String(turnOf(batch)));
    await tt.generate();
    await expect(tt.notice).toContainText('subjects scheduled. Check them under "Clash check", then Save.');
    await expect(tt.notice).not.toContainText('Not placed');

    const lines: { batch: number; code: string; qpCode: string; date: string; session: string; arrear: boolean }[] = [];
    for (const batch of batches) {
      await tt.showBatch(batch);
      for (const line of await tt.shownLines()) lines.push({ batch, ...line });
    }
    expect(lines.length, 'papers on the timetable').toBeGreaterThan(0);
    const regularCodes = new Set(lines.filter((l) => !l.arrear).map((l) => l.qpCode));
    const slots = new Map<string, Set<string>>();
    for (const l of lines) {
      const what = `${l.batch} ${l.code} on ${l.date} ${l.session}`;
      expect(isExamDay(l.date) && l.date >= examStartDate(exam), `${what}: a working day, from the start date on`).toBe(true);
      // A paper juniors write as their regular one is a forenoon paper for the seniors' arrear too.
      expect(l.session, what).toBe(regularCodes.has(l.qpCode) ? 'FORENOON' : 'AFTERNOON');
      slots.set(l.qpCode, (slots.get(l.qpCode) ?? new Set()).add(`${l.date} ${l.session}`));
    }
    // With one batch alone there are no turns to take: a round is one day.
    const round = Math.max(...batches.map(turnOf));
    const offTurn = lines.filter((l) => !l.arrear && (examDayNumber(exam, l.date) - turnOf(l.batch)) % round !== 0);
    expect(offTurn, 'regular papers on another batch\'s exam day').toEqual([]);
    for (const [qpCode, when] of slots) expect([...when], `${qpCode} is written once`).toHaveLength(1);

    await tt.batchSelect.selectOption('');
    await tt.clashCheckTab.click();
    await expect(tt.noClashes).toContainText('This includes your unsaved changes.');
    await tt.cancelButton.click();

    await tt.openSemester(exam);
    for (const batch of batches) {
      await tt.showBatch(batch);
      const published = timetableOfSemester(exam).filter((e) => e.batch === batch && e.written).map((e) => `${e.subject.code} ${e.examDate} ${e.session}`).sort();
      expect((await tt.shownLines()).map((l) => `${l.code} ${l.date} ${l.session}`).sort(), `batch ${batch}'s published dates`).toEqual(published);
    }
  });

  test('a paper seniors and juniors share cannot be moved for one of them alone', async ({ examTimetablePage: tt }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-07-R2 (DRAFT)' });
    const sharedIn = Array.from({ length: exam }, (_, i) => i + 1).flatMap((n) => {
      const papers = timetableOfSemester(n).filter((e) => e.written);
      return papers.filter((e) => !e.arrear && papers.some((o) => o.arrear && o.qpCode === e.qpCode)).map((entry) => ({ exam: n, entry }));
    })[0];
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(sharedIn === undefined, 'no exam so far has a paper two batches write');
    const { exam: n, entry } = sharedIn!;
    const code = entry.subject.code;
    await tt.openSemester(n);
    await tt.showBatch(entry.batch);
    await tt.sessionSelect(code).selectOption('AFTERNOON');
    await expect(tt.alert).toContainText(`${code} is a common paper with ${code}`);
    await expect(tt.alert).toContainText('Common papers keep one date and session in every department, so they cannot be changed one by one.');
    await expect(tt.sessionSelect(code)).toHaveValue(entry.session);
    await expect(tt.dateBox(code)).toHaveValue(entry.examDate);
    await expect(tt.status).toHaveCount(0);
  });

  test("a student's own timetable in the clash check lists the papers they write, arrears marked", async ({ examTimetablePage: tt }) => {
    const line = (['CSE', 'ECE'] as const).flatMap((b) => batchesInExam(exam).flatMap((batch) => expectedRoll(b, exam, batch).map((l) => ({ ...l, batch, branch: b })))).find((l) => arrearPapersOf(l.student.admissionNo, exam).some((s) => s.category === 'Theory'));
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(line === undefined, `nobody has a written arrear in exam ${exam}`);
    const { student, batch, branch } = line!;
    const own = regularSubjects(branch, batchSemester(batch, exam)).map((s) => s.code);
    const arrears = arrearPapersOf(student.admissionNo, exam).map((s) => s.code);
    const mine = timetableOf(branch, exam, batch).filter((e) => e.written && (e.arrear ? arrears.includes(e.subject.code) : own.includes(e.subject.code)));

    await tt.openSemester(exam);
    await tt.clashCheckTab.click();
    const rows = await tt.studentTimetable(expectedRegisterNo(student));
    const dates = [...new Set(mine.map((e) => e.examDate))].sort();
    expect(rows.map((r) => r[0]?.slice(0, 10))).toEqual(dates.map(shortDate));
    const column = { FORENOON: 1, AFTERNOON: 2 } as const;
    for (const e of mine) expect(rows[dates.indexOf(e.examDate)]?.[column[e.session]], `${e.subject.code} on ${e.examDate}`).toContain(studentPaperText(e));
  });

  test('the printed timetable of an exam every batch writes has each paper once with its students, code, date and session, arrears in a list of their own, and nothing cut off', async ({ examTimetablePage: tt }) => {
    await tt.openSemester(exam);
    const printed = await capturePrintedPage(tt.page, () => tt.printButton.click());
    const papers = timetableOfSemester(exam).filter((e) => e.written);
    const lines = (arrear: boolean) => papers.filter((e) => e.arrear === arrear).map((e) => ExamTimetablePage.printedLine(e).join(' | ')).sort();
    const [current = [], arrears = []] = printed.tables.map((t) => t.slice(1).map((r) => r.join(' | ')).sort());
    expect(printed.text).toContain(`Examination timetable ${cycleOptionLabel(cycleOfSemester(exam))}`);
    expect(current).toEqual(lines(false));
    expect(arrears).toEqual(lines(true));
    expect(printed.cutOff, 'panels cut off on paper').toEqual([]);
  });
});
