import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { StudentStrengthAbstractPage } from '../../pages/reports/StudentStrengthAbstractPage';
import { STRENGTH_TEXT, type StrengthLine, expectedStrengthOf, strengthCycleLabel } from '../../test-data/reports/student-strength.data';
import { cycleOfSemester } from '../../test-data/setup/exam-settings.data';
import { SEMESTERS } from '../../test-data/setup/subjects.data';
import { ensureNominalRoll } from '../../utils/ensure/ensureNominalRoll';
import { currentBatchSemester } from '../../utils/flow/batchSemester';
import { readAllCellText } from '../../utils/excel';
import { capturePrintedPage } from '../../utils/print';

/**
 * Student Strength Abstract: how many students sit each end-semester exam, by branch, batch and gender, taken from the
 * saved nominal rolls. Batch 2022 starts with 10 students (CSE 3 men and 3 women, ECE 2 and 2) and keeps them: Meena
 * Kumari's semester-7 transfer and rejoin leave her on the CSE roll, and arrears add no students. From exam 3 on it has
 * the lateral entry student as well, and every other batch writing the exam has its own lines.
 *
 * Real-time: only the semesters the batch has reached have rolls, so each semester's check waits for it.
 */
let at = 0;
/** The rolls need the curriculum (about 100 subjects) and the students of every batch in the exam, all opened and checked. */
const ROLLS_TIMEOUT = 20 * 60 * 1000;
const describeLine = (l: StrengthLine) => `${l.branch} ${l.batchYear}: ${l.male} male + ${l.female} female = ${l.total}`;

test.describe(`Student Strength Abstract (RP-01), batch ${BATCH_YEAR}`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    test.setTimeout(ROLLS_TIMEOUT);
    const semester = await currentBatchSemester(sharedPage);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(semester === null, `no exam cycle of batch ${BATCH_YEAR} is current yet, so it has no nominal roll to count`);
    at = semester ?? 0;
    // The current semester's rolls (both branches) are what the report counts first; earlier ones were saved in their own semester.
    await ensureNominalRoll(sharedPage, at);
  });

  test('the report opens on the current exam cycle', async ({ sharedPage }) => {
    const report = new StudentStrengthAbstractPage(sharedPage);
    const label = `${strengthCycleLabel(cycleOfSemester(at))} (current)`;
    await report.open();
    const current = report.cycleOption(cycleOfSemester(at));
    await expect(current).toHaveText(label);
    await expect(report.cycleSelect).toHaveValue((await current.getAttribute('value')) as string);
    await expect(report.heading).toHaveText(`Students strength · ${label}`);
  });

  for (let n = 1; n <= SEMESTERS; n += 1) {
    const cycle = cycleOfSemester(n);

    test(`semester ${n} (${cycle.name}) counts ${expectedStrengthOf(n).map(describeLine).join(', ')}`, async ({ sharedPage }) => {
      // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate: the batch has not sat this semester yet
      test.skip(n > at, `batch ${BATCH_YEAR} is in semester ${at}; semester ${n}'s roll is built when it gets there`);
      const report = new StudentStrengthAbstractPage(sharedPage);
      await report.openCycle(cycle);
      await expect(report.heading).toContainText(strengthCycleLabel(cycle));
      await expect(report.lines, 'one line for each branch of each batch on the roll').toHaveCount(expectedStrengthOf(n).length);
      for (const line of expectedStrengthOf(n)) await report.expectLine(line);
    });
  }

  test('the Total line adds up every line of the report', async ({ sharedPage }) => {
    const report = new StudentStrengthAbstractPage(sharedPage);
    await report.openCycle(cycleOfSemester(at));
    const { lines, total } = await report.readCounts();
    expect(lines.length).toBeGreaterThanOrEqual(expectedStrengthOf(at).length);
    const sums = total.map((_, column) => lines.reduce((n, line) => n + (line[column] ?? 0), 0));
    expect(total).toEqual(sums);
    // Male plus female (plus not stated) make each line's total.
    for (const line of lines) expect(line.slice(0, -1).reduce((a, b) => a + b, 0)).toBe(line[line.length - 1]);
  });

  test('a cycle the batch has not reached yet has no saved roll: the report says so and offers nothing to export', async ({ sharedPage }) => {
    // eslint-disable-next-line playwright/no-skipped-test -- needs a later semester's cycle, which semester 8 has none of
    test.skip(at >= SEMESTERS, 'the batch is in its last semester: every end-semester cycle has its rolls');
    const report = new StudentStrengthAbstractPage(sharedPage);
    await report.openCycle(cycleOfSemester(at + 1));
    await expect(sharedPage.getByText(STRENGTH_TEXT.noRolls, { exact: true })).toBeVisible();
    await expect(report.table).toHaveCount(0);
    await expect(report.excelButton).toBeDisabled();
    await expect(report.pdfButton).toBeDisabled();
  });

  test('the printed report has every branch line with its count and the total, without the screen\'s buttons', async ({ sharedPage }) => {
    const report = new StudentStrengthAbstractPage(sharedPage);
    await report.openCycle(cycleOfSemester(at));
    const { total } = await report.readCounts();
    const { text: printed, cutOff } = await capturePrintedPage(sharedPage, () => report.pdfButton.click());
    expect(cutOff, 'panels cut off on paper').toEqual([]);
    for (const line of expectedStrengthOf(at)) expect(printed, `${line.branchName} ${line.batchYear}`).toMatch(new RegExp(`${line.branchName} ${line.batchYear} ${line.male} ${line.female} (\\d+ )?${line.total}\\b`));
    expect(printed).toContain(`Total ${total.join(' ')}`);
    expect(printed).not.toContain('Excel');
  });

  test('Excel downloads the chosen cycle\'s report with every branch line and the totals', async ({ sharedPage }) => {
    const cycle = cycleOfSemester(at);
    const report = new StudentStrengthAbstractPage(sharedPage);
    await report.openCycle(cycle);
    await expect(report.pdfButton).toBeEnabled();
    const download = await report.exportExcel();
    expect(download.suggestedFilename()).toBe(STRENGTH_TEXT.exportFile);
    const file = test.info().outputPath(STRENGTH_TEXT.exportFile);
    await download.saveAs(file);
    const cells = await readAllCellText(file);
    // The title names the cycle as the server stores it: its name, then its year.
    expect(cells).toContain(`Student strength: ${cycle.name} ${cycle.year}`);
    for (const header of ['S.No', 'Degree / Branch', 'Batch', 'M', 'F', 'Not stated', 'TOT']) expect(cells).toContain(header);
    for (const line of expectedStrengthOf(at)) {
      expect(cells.some((c) => c.endsWith(line.branchName)), `${line.branchName} in the export`).toBe(true);
    }
    expect(cells).toContain('Total');
  });
});
