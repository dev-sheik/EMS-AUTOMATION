import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { BRANCH_CODE, autoQpCodeOf, cycleOfSemester, expectedQpLines, unregisteredSubjects } from '../../test-data';
import { ensureNominalRoll } from '../../utils/ensure/ensureNominalRoll';
import { currentBatchSemester } from '../../utils/flow/batchSemester';
import { onceConfirm } from '../../utils/confirm';

/**
 * Question Paper Code Assignment for semester 1 of batch 2022 (END SEMESTER NOV/DEC 2022): every subject the batch
 * registered for gets its Q.P. code before question papers are set.
 */
const SEMESTER = 1;
const cycle = cycleOfSemester(SEMESTER);
const lines = expectedQpLines(SEMESTER);
const cseLines = lines.filter((l) => l.course === BRANCH_CODE.CSE);
const [first, second] = lines as [(typeof lines)[number], (typeof lines)[number]];

test.describe(`Question Paper Code Assignment (EP-04), batch ${BATCH_YEAR}, semester ${SEMESTER} (${cycle.name})`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    const at = await currentBatchSemester(sharedPage);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(at === null || at < SEMESTER, `batch ${BATCH_YEAR} is not in semester ${SEMESTER} yet (current: ${at ?? 'none'})`);
    // The lines are the subjects registered on the semester's nominal roll.
    await ensureNominalRoll(sharedPage, SEMESTER);
  });

  test(`every subject registered for semester ${SEMESTER} has its Q.P. code (typed and saved, or verified when already there)`, async ({ qpCodesPage: qp }, testInfo) => {
    const result = await qp.ensureSemester(SEMESTER);
    testInfo.annotations.push({ type: 'ensure', description: JSON.stringify(result) });
  });

  test('each line shows the course, batch, subject, semester, the students writing it out of those who could, and its code', async ({ qpCodesPage: qp }) => {
    await qp.openSemester(SEMESTER);
    await qp.expectLines(lines);
    await qp.expectSummary(lines.length, lines.length, 0);
    // The pill shows only after an edit or a save; a fresh visit has none.
    await expect(qp.status).toHaveCount(0);
  });

  test('the Course filter shows one department\'s subjects only', async ({ qpCodesPage: qp }) => {
    await qp.openSemester(SEMESTER);
    await qp.courseSelect.selectOption({ label: 'Computer Science and Engineering' });
    await qp.expectLines(cseLines);
  });

  test('Unregistered lists the batch\'s later odd-semester subjects, which nobody writes in this exam', async ({ qpCodesPage: qp }) => {
    const later = unregisteredSubjects(SEMESTER);
    await qp.openSemester(SEMESTER);
    await qp.studentsSelect.selectOption('UNREGISTERED');
    await expect(qp.lineRows).toHaveCount(later.length);
    for (const s of later) {
      const line = { subject: s, course: BRANCH_CODE[s.branch], batchYear: null };
      await expect(qp.codeBox(line)).toHaveValue('');
      await expect(qp.table.getByRole('row').filter({ has: qp.codeBox(line) }).getByRole('cell').nth(5)).toHaveText('0 / 0');
    }
  });

  test('nobody has an arrear in the first semester, and no subject is left without a code', async ({ qpCodesPage: qp }) => {
    await qp.openSemester(SEMESTER);
    await qp.subjectsSelect.selectOption('ARREAR');
    await expect(qp.page.getByText('No subjects match these filters.')).toBeVisible();
    await qp.subjectsSelect.selectOption('BOTH');
    await qp.onlyBlankBox.check();
    await expect(qp.page.getByText('Every subject shown has a question paper code.')).toBeVisible();
  });

  test('one Q.P. code typed for two subject codes is refused, and Cancel puts the codes back', async ({ qpCodesPage: qp }) => {
    await qp.openSemester(SEMESTER);
    await qp.codeBox(second).fill(first.qpCode);
    await expect(qp.status).toHaveText('EDITING');
    await expect(qp.rowOf(first)).toContainText(`Also typed for ${second.subject.code}`);

    await qp.saveButton.click();
    await expect(qp.alert).toContainText(`Question paper code ${first.qpCode.toUpperCase()} is typed against subject codes`);
    await expect(qp.alert).toContainText('A question paper code belongs to one subject code.');

    await qp.cancelButton.click();
    await expect(qp.codeBox(second)).toHaveValue(second.qpCode);
    await qp.openSemester(SEMESTER);
    await qp.expectLines(lines);
  });

  test('Clear codes asks first; even when accepted nothing is lost until Save, and Cancel brings the codes back', async ({ qpCodesPage: qp }) => {
    await qp.openSemester(SEMESTER);
    const cancelled = onceConfirm(qp.page, (d) => {
      expect(d.message().trim()).toBe(`Clear the question paper codes of the ${lines.length} lines shown?`);
      return d.dismiss();
    });
    await qp.clearButton.click();
    await cancelled;
    await expect(qp.codeBox(first)).toHaveValue(first.qpCode);

    onceConfirm(qp.page, (d) => d.accept());
    await qp.clearButton.click();
    for (const l of lines) await expect(qp.codeBox(l)).toHaveValue('');
    await qp.expectSummary(lines.length, lines.length, lines.length);

    await qp.cancelButton.click();
    await qp.expectLines(lines);
    await qp.openSemester(SEMESTER);
    await qp.expectLines(lines);
  });

  test('Auto-generate asks first, fills only the blank codes in the pattern year, O/E, department, semester and serial, and stores nothing until Save', async ({ qpCodesPage: qp }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-04-R4 (DRAFT)' }, { type: 'rule', description: 'EP-04-R2 (DRAFT)' });
    await qp.openSemester(SEMESTER);
    // Every code is there, so there is nothing to generate.
    await expect(qp.autoGenerateButton).toBeDisabled();

    // All codes cleared on screen, and one typed by hand.
    onceConfirm(qp.page, (d) => d.accept());
    await qp.clearButton.click();
    await expect(qp.codeBox(first)).toHaveValue('');
    const typed = 'HANDMADE1';
    await qp.codeBox(first).fill(typed);

    let asked = '';
    const cancelled = onceConfirm(qp.page, (d) => {
      asked = d.message();
      return d.dismiss();
    });
    await qp.autoGenerateButton.click();
    await cancelled;
    expect(asked).toContain(`Generate the question paper codes of the ${lines.length - 1} subject codes shown without one?`);
    expect(asked).toContain('Codes already typed are kept.');
    await expect(qp.codeBox(second)).toHaveValue('');

    onceConfirm(qp.page, (d) => d.accept());
    await qp.autoGenerateButton.click();
    const expected = lines.map((l) => (l === first ? typed : autoQpCodeOf(l.subject, SEMESTER)));
    expect(new Set(expected).size, 'every subject code has a question paper code of its own').toBe(lines.length);
    for (const [i, l] of lines.entries()) await expect(qp.codeBox(l)).toHaveValue(expected[i] as string);
    await expect(qp.status).toHaveText('EDITING');
    await expect(qp.autoGenerateButton).toBeDisabled();

    await qp.cancelButton.click();
    await qp.expectLines(lines);
    await qp.openSemester(SEMESTER);
    await qp.expectLines(lines);
  });

  test('choosing another exam with unsaved codes asks first, and Cancel keeps you here', async ({ qpCodesPage: qp }) => {
    await qp.openSemester(SEMESTER);
    await qp.codeBox(first).fill(`${first.qpCode}X`);
    const cancelled = onceConfirm(qp.page, (d) => {
      expect(d.message()).toBe('Discard your unsaved changes?');
      return d.dismiss();
    });
    await qp.cycleSelect.selectOption(await qp.cycleValue(cycleOfSemester(SEMESTER + 1)));
    await cancelled;
    await expect(qp.codeBox(first)).toHaveValue(`${first.qpCode}X`);
    await qp.cancelButton.click();
    await qp.openSemester(SEMESTER);
    await qp.expectLines(lines);
  });
});
