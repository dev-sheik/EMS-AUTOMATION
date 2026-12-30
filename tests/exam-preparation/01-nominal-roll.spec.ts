import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { ROLL_OPTIONS, batchKey, cycleOfSemester, electives, expectedRoll, regularSubjects, rupees } from '../../test-data';
import { ensureNominalRollPrerequisites } from '../../utils/ensure/ensureNominalRoll';
import { currentBatchSemester } from '../../utils/flow/batchSemester';
import { readAllCellText } from '../../utils/excel';
import { onceConfirm } from '../../utils/confirm';

/**
 * Nominal Roll for semester 1 of batch 2022: the first exam the batch sits, END SEMESTER NOV/DEC 2022. Every student is
 * registered for the regular subjects of semester 1; there are no electives and no arrears yet.
 */
const SEMESTER = 1;
const cycle = cycleOfSemester(SEMESTER);
const cse = expectedRoll('CSE', SEMESTER);
const ece = expectedRoll('ECE', SEMESTER);
const [first] = cse as [(typeof cse)[number]];

test.describe(`Nominal Roll (EP-01), batch ${BATCH_YEAR}, semester ${SEMESTER} (${cycle.name})`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    // The roll needs the curriculum, the numbered students and the semester's exam cycle.
    await ensureNominalRollPrerequisites(sharedPage, SEMESTER);
    // A roll is built when the semester's exam comes up: the batch must have reached semester 1 (its cycle current).
    const at = await currentBatchSemester(sharedPage);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(at === null || at < SEMESTER, `batch ${BATCH_YEAR} is not in semester ${SEMESTER} yet (current: ${at ?? 'none'})`);
  });

  for (const branch of ['CSE', 'ECE'] as const) {
    test(`the ${branch} roll registers every student for the regular subjects of semester ${SEMESTER} (built with Auto and saved, or verified when already there)`, async ({ nominalRollPage: roll }, testInfo) => {
      const result = await roll.ensureRoll(SEMESTER, branch);
      testInfo.annotations.push({ type: 'ensure', description: `semester ${SEMESTER} ${branch}: ${result}` });
    });
  }

  test('the saved roll is shown again on a fresh visit, saved, and ready to export', async ({ nominalRollPage: roll }) => {
    await roll.openRoll(SEMESTER, 'CSE');
    await roll.expectRoll('CSE', SEMESTER);
    await expect(roll.summary).not.toContainText('not saved yet');
    await expect(roll.saveButton).toBeDisabled();
    await expect(roll.exportGridButton).toBeEnabled();
    await expect(roll.exportListButton).toBeEnabled();
  });

  test('each branch lists only its own students', async ({ nominalRollPage: roll }) => {
    await roll.openRoll(SEMESTER, 'ECE');
    await roll.expectRoll('ECE', SEMESTER);
    for (const line of cse) await expect(roll.rowOf(line)).toHaveCount(0);
    await roll.show(cycle, 'CSE');
    for (const line of ece) await expect(roll.rowOf(line)).toHaveCount(0);
  });

  test('a student pays each paper\'s exam fee plus the application fee once', async ({ nominalRollPage: roll }) => {
    await roll.openRoll(SEMESTER, 'CSE');
    const papers = regularSubjects('CSE', SEMESTER);
    // 5 theory papers at Rs. 150 and 2 laboratories at Rs. 200, plus the Rs. 100 application fee.
    const fee = papers.reduce((n, s) => n + s.examFee, 0) + 100;
    expect(first.fee).toBe(fee);
    await expect(roll.rowOf(first).getByRole('cell').last()).toHaveText(rupees(fee));
  });

  test('with "Enrol regular and arrear subjects mandatorily" on, no regular subject can be taken off', async ({ nominalRollPage: roll }) => {
    await roll.openRoll(SEMESTER, 'CSE');
    await roll.editButton.click();
    await expect(roll.editTools).toBeVisible();
    await expect(roll.page.getByText('Regular subjects of the semester and arrears are locked')).toBeVisible();
    for (const code of first.papers) await expect(roll.tick(first.student.name, code)).toBeDisabled();
    await roll.editButton.click();
    await expect(roll.editTools).toHaveCount(0);
    await expect(roll.status).toHaveCount(0);
  });

  test('semester 1 has no electives, so no improvement or additional course can be added', async ({ nominalRollPage: roll }) => {
    expect(electives('CSE', SEMESTER)).toHaveLength(0);
    await roll.openRoll(SEMESTER, 'CSE');
    await roll.editButton.click();
    await roll.editTools.getByRole('tab', { name: 'Add improvement / additional' }).click();
    await roll.page.locator('#nr-tool-improvement').selectOption({ label: `${first.registerNo} · ${first.student.name}` });
    await expect(roll.page.getByText(`optional subjects up to semester ${SEMESTER}`)).toBeVisible();
    await expect(roll.page.getByText('No optional subjects are offered up to this student’s semester.', { exact: false })).toBeVisible();
    await roll.editButton.click();
  });

  test('Auto on a saved roll asks before Load drops it: Cancel keeps the draft, OK goes back to the saved roll', async ({ nominalRollPage: roll }) => {
    await roll.openRoll(SEMESTER, 'CSE');
    await roll.auto();

    const cancelled = onceConfirm(roll.page, (d) => {
      expect(d.message()).toBe('Discard your unsaved changes?');
      return d.dismiss();
    });
    await roll.loadButton.click();
    await cancelled;
    await expect(roll.page.getByRole('alertdialog', { name: 'Confirm' })).toHaveCount(0);
    await expect(roll.status).toHaveText('EDITING');

    await roll.discardWithLoad();
    await expect(roll.status).toHaveCount(0);
    await roll.expectRoll('CSE', SEMESTER);
  });

  test('the Options show the registration rules set under Exam Settings', async ({ nominalRollPage: roll }) => {
    await roll.openRoll(SEMESTER, 'CSE');
    await roll.openOptions();
    await expect(roll.optionsDialog.locator('#nr-acc')).toHaveValue(String(ROLL_OPTIONS.additionalCoursesPerSemester));
    await expect(roll.optionsDialog.getByRole('radio', { name: 'Yes' })).toBeChecked();
    await expect(roll.optionsDialog.getByRole('button', { name: 'Save' })).toBeDisabled();
    await roll.closeOptions();
  });

  test('Export #1 gives a workbook with every student and their papers', async ({ nominalRollPage: roll }) => {
    await roll.openRoll(SEMESTER, 'CSE');
    const download = await roll.exportFile(roll.exportGridButton);
    expect(download.suggestedFilename()).toBe(`nominal-roll-${BATCH_YEAR}.xlsx`);
    const cells = await readAllCellText(await download.path());
    for (const line of cse) {
      expect(cells).toContain(line.registerNo);
      expect(cells.some((c) => c.includes(line.student.name))).toBe(true);
    }
    for (const code of first.papers) expect(cells.some((c) => c.includes(code)), `${code} in Export #1`).toBe(true);
  });

  test('Export #2 gives the roll list with the fees payable', async ({ nominalRollPage: roll }) => {
    await roll.openRoll(SEMESTER, 'CSE');
    const download = await roll.exportFile(roll.exportListButton);
    expect(download.suggestedFilename()).toBe(`nominal-roll-${BATCH_YEAR}-fees.xlsx`);
    const cells = await readAllCellText(await download.path());
    for (const line of cse) expect(cells).toContain(line.registerNo);
    expect(cells.some((c) => c.replace(/,/g, '').includes(String(first.fee))), `fee ${first.fee} in Export #2`).toBe(true);
  });
});

/**
 * Changing a roll by hand with the Edit tools: electives are chosen by the student, so the office ticks them on. Tried on
 * the latest semester with electives the batch has reached; every change is dropped again, so the saved roll stays as it is.
 */
test.describe(`Nominal Roll (EP-01), batch ${BATCH_YEAR}: changing the roll by hand`, () => {
  test.describe.configure({ mode: 'serial' });

  const ELECTIVE_SEMESTERS = [7, 6, 5];
  let semester = 0;
  const limit = ROLL_OPTIONS.additionalCoursesPerSemester;
  /** The electives a student may add: those of the semester and of the earlier ones, the latest semester first. */
  const offered = () => ELECTIVE_SEMESTERS.filter((n) => n <= semester).flatMap((n) => electives('CSE', n));

  test.beforeAll(async ({ sharedPage }) => {
    const at = (await currentBatchSemester(sharedPage)) ?? 0;
    semester = ELECTIVE_SEMESTERS.find((n) => n <= at) ?? 0;
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(semester === 0, `batch ${BATCH_YEAR} has not reached a semester with electives yet (current: ${at})`);
  });

  test('an elective ticked for one student adds a subject and its exam fee, and unticking takes both off again', async ({ nominalRollPage: roll }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-01-R3 (DRAFT)' }, { type: 'semester', description: batchKey(BATCH_YEAR, String(semester)) });
    const line = expectedRoll('CSE', semester)[0]!;
    const [elective] = electives('CSE', semester) as [(typeof cse)[number]['arrears'][number]];
    await roll.openRoll(semester, 'CSE');
    await roll.openTool('Edit by student');
    await roll.pickStudent(line);

    // The tool lists the semester's subjects: the regular ones ticked and locked, the electives free.
    const rows = await roll.toolRows();
    expect(rows.slice(0, line.papers.length + electives('CSE', semester).length).map((r) => r.cells[2]).sort()).toEqual([...line.papers, ...electives('CSE', semester).map((s) => s.code)].sort());
    for (const code of line.papers) {
      await expect(roll.toolTick(line.student.name, code)).toBeChecked();
      await expect(roll.toolTick(line.student.name, code)).toBeDisabled();
    }

    await roll.toolTick(line.student.name, elective.code).check();
    await expect(roll.status).toHaveText('EDITING');
    await roll.expectTotals(line, line.subjects + 1, line.fee + elective.examFee);
    await expect(roll.exportGridButton, 'an unsaved roll cannot be exported').toBeDisabled();
    await roll.toolTick(line.student.name, elective.code).uncheck();
    await roll.expectTotals(line, line.subjects, line.fee);

    await roll.discardWithLoad();
    await roll.expectRoll('CSE', semester);
  });

  test(`a student can add at most ${limit} improvement or additional courses, from the semester or an earlier one`, async ({ nominalRollPage: roll }) => {
    const line = expectedRoll('CSE', semester)[0]!;
    const courses = offered();
    await roll.openRoll(semester, 'CSE');
    await roll.openTool('Add improvement / additional');
    await roll.pickStudent(line);
    await expect(roll.toolPanel).toContainText(`optional subjects up to semester ${semester}`);
    await expect(roll.toolPanel).toContainText(`0 of ${limit} allowed`);
    await expect.poll(async () => (await roll.toolRows()).map((r) => r.cells[2])).toEqual(courses.map((s) => s.code));

    // The oldest ones first: a course of an earlier semester may be taken now.
    const chosen = [...courses].reverse().slice(0, limit);
    for (const [i, s] of chosen.entries()) {
      await roll.toolTick(line.student.name, s.code).check();
      await expect(roll.toolPanel).toContainText(`${i + 1} of ${limit} allowed`);
    }
    const fees = chosen.reduce((n, s) => n + s.examFee, 0);
    await roll.expectTotals(line, line.subjects + limit, line.fee + fees);
    for (const s of courses.filter((c) => !chosen.includes(c))) {
      await expect(roll.toolTick(line.student.name, s.code)).toBeDisabled();
      await expect(roll.toolPanel.getByRole('row').filter({ hasText: s.code }).getByRole('img', { name: `Up to ${limit} additional courses a semester (Options).` })).toBeVisible();
    }

    await roll.discardWithLoad();
    await roll.expectRoll('CSE', semester);
  });

  test('"Edit by subject" registers a whole class for an elective in one go, and cannot take a regular subject off', async ({ nominalRollPage: roll }) => {
    const lines = expectedRoll('CSE', semester);
    const [elective] = electives('CSE', semester) as [(typeof cse)[number]['arrears'][number]];
    await roll.openRoll(semester, 'CSE');
    await roll.openTool('Edit by subject');
    const optionOf = (code: string) => roll.subjectPicker.locator('option', { hasText: new RegExp(`^${code} · `) });
    await roll.subjectPicker.selectOption((await optionOf(elective.code).getAttribute('value')) as string);
    await expect(roll.toolPanel).toContainText(`0 of ${lines.length} students registered`);
    await roll.toolPanel.getByRole('button', { name: 'Tick all', exact: true }).click();
    await expect(roll.toolPanel).toContainText(`${lines.length} of ${lines.length} students registered`);
    const before = lines.reduce((n, l) => n + l.subjects, 0);
    await expect(roll.summary).toContainText(`${lines.length} students · ${before + lines.length} registrations`);
    await roll.toolPanel.getByRole('button', { name: 'Untick all', exact: true }).click();
    await expect(roll.toolPanel).toContainText(`0 of ${lines.length} students registered`);

    // "Enrol regular and arrear subjects mandatorily" is on, so Untick all leaves a regular subject alone.
    const regular = lines[0]!.papers[0]!;
    await roll.subjectPicker.selectOption((await optionOf(regular).getAttribute('value')) as string);
    await roll.toolPanel.getByRole('button', { name: 'Untick all', exact: true }).click();
    await expect(roll.toolPanel).toContainText(`${lines.length} of ${lines.length} students registered`);

    await roll.discardWithLoad();
    await roll.expectRoll('CSE', semester);
  });

  test('Previous and Next walk through the class in roll order', async ({ nominalRollPage: roll }) => {
    const lines = expectedRoll('CSE', semester);
    const label = (i: number) => `${lines[i]!.registerNo} · ${lines[i]!.student.name}`;
    await roll.openRoll(semester, 'CSE');
    await roll.openTool('Edit by student');
    await roll.pickStudent(lines[0]!);
    const shown = roll.studentPicker.locator('option:checked');
    const previous = roll.toolPanel.getByRole('button', { name: 'Previous student' });
    const next = roll.toolPanel.getByRole('button', { name: 'Next student' });
    await expect(previous).toBeDisabled();
    await next.click();
    await expect(shown).toHaveText(label(1));
    await previous.click();
    await expect(shown).toHaveText(label(0));
    await roll.pickStudent(lines.at(-1)!);
    await expect(next).toBeDisabled();
    await expect(roll.status).toHaveCount(0);
  });

  test('the printed roll lists every student with their papers, number of subjects and fees, ready to sign', async ({ nominalRollPage: roll }) => {
    const lines = expectedRoll('CSE', semester);
    await roll.openRoll(semester, 'CSE');
    const sheet = await roll.print();
    expect(sheet.rows).toHaveLength(lines.length);
    for (const [i, line] of lines.entries()) {
      const [no, registerNo, who, subjects, count, fee, signature] = sheet.rows[i] as string[];
      expect([no, registerNo, count, fee, signature]).toEqual([String(i + 1), line.registerNo, String(line.subjects), rupees(line.fee), '']);
      expect(who).toContain(line.student.name);
      for (const code of [...line.papers, ...line.arrears.map((s) => s.code)]) expect(subjects, `${code} of ${line.student.name}`).toContain(code);
    }
  });
});

/**
 * EP-01-R7 (confirmed by the owner, 2026-12-24): the saved roll of a past exam stays viewable. Read only.
 * App gap (main 5d09268): "For the exam held" offers only the batches' years and the current cycle's year, so on a
 * finished batch the 2023 and 2024 rolls (semesters 3 to 6) cannot be opened and those tests fail on purpose until it
 * is fixed. Not serial, so that one semester's failure does not hide the others.
 */
test.describe(`Nominal Roll (EP-01), batch ${BATCH_YEAR}: rolls of past exams`, () => {
  let at: number | null = null;

  test.beforeAll(async ({ sharedPage }) => {
    at = await currentBatchSemester(sharedPage);
  });

  for (const semester of [1, 2, 3, 4, 5, 6, 7]) {
    const past = cycleOfSemester(semester);

    test(`the saved roll of semester ${semester} (${past.name}) can still be opened once the exam is past (EP-01-R7)`, async ({ nominalRollPage: roll }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'EP-01-R7' });
      // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
      test.skip(at === null || at <= semester, `semester ${semester} is not past yet (current: ${at ?? 'none'})`);

      await roll.open();
      await expect(roll.yearSelect.locator('option', { hasText: String(past.year) }), `"For the exam held" must offer ${past.year}`).toHaveCount(1);
      for (const branch of ['CSE', 'ECE'] as const) {
        await roll.show(past, branch);
        await expect(roll.summary, `the ${branch} roll must be a saved one`).not.toContainText('not saved yet');
        await roll.expectRoll(branch, semester);
      }
    });
  }
});
