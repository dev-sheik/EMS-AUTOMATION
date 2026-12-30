import { test, expect } from '../../fixtures/auth.fixture';
import { ModerationPage, analysisRows, eligibleRows } from '../../pages/results/ModerationPage';
import { BATCH_YEAR } from '../../config';
import { SEMESTERS, cycleOfSemester } from '../../test-data';
import { cycleOptionLabel } from '../../test-data/exam-preparation/exam-applications.data';
import { plannedOutcome } from '../../test-data/results/marks-plan.data';
import { DEFAULT_ALLOWANCE, MAX_ALLOWANCE, MODERATION_TEXT, type ModerationLine, allowanceToModerate, expectedModeration } from '../../test-data/results/moderation.data';
import { capturePrintedPage } from '../../utils/print';

/**
 * Moderation (RS-01), against the college's policy as the owner confirmed it (2026-12-24):
 * - RS-01-R1/R2: eligible only with exactly one failed subject in the semester, needing no more than the allowed marks
 *   (default 5 a semester, optionally capped per subject);
 * - RS-01-R3: the marks needed are the larger of what the ESE minimum and the total minimum still require; an absent
 *   or withheld student is never eligible;
 * - RS-01-R6 / SH-ARR-R8: arrear papers are never moderated;
 * - RS-01-R8: the screen shows the pass percentage before and after, by course, by subject and overall;
 * - RS-01-R9: after publication moderation can be neither applied nor reversed.
 *
 * Run only previews (nothing is saved), so every test here leaves the data as it is. Batch 2022's examination board
 * applied no moderation, so Update is never pressed: every semester is published by now, which disables it anyway.
 */
const semesters = Array.from({ length: SEMESTERS }, (_, i) => i + 1);
const firstFailure = allowanceToModerate(1) as { allowance: number; row: ModerationLine };
const codes = (rows: ModerationLine[]) => rows.map((r) => `${r.line.registerNo} ${r.line.subject.code}`);

test.describe('Moderation (RS-01)', () => {
  test.describe.configure({ mode: 'serial' });

  for (const n of semesters) {
    test(`semester ${n}: Run with the default ${DEFAULT_ALLOWANCE} marks shows exactly the students the policy makes eligible, the pass analysis, and nothing applied`, async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'RS-01-R2' }, { type: 'rule', description: 'RS-01-R8' });
      const mod = new ModerationPage(sharedPage);
      await mod.open();
      // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
      test.skip((await mod.cycleSelect.locator('option', { hasText: cycleOptionLabel(cycleOfSemester(n)) }).count()) === 0, `semester ${n} has not been held yet`);
      await mod.choose(cycleOfSemester(n), n);
      await mod.run();
      await expect(mod.appliedBadge, 'the board applied no moderation').toHaveCount(0);
      await mod.expectResult(expectedModeration(n));
    });
  }

  test(`a larger allowance makes semester 1's failure eligible, needing exactly the ${firstFailure.allowance} marks it is short by; one mark less leaves it out`, async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-01-R2' }, { type: 'rule', description: 'RS-01-R3' });
    const mod = new ModerationPage(sharedPage);
    const { allowance, row } = firstFailure;
    await mod.runSemester(1, allowance);
    await mod.expectResult(expectedModeration(1, allowance));
    expect(codes(expectedModeration(1, allowance).rows)).toContain(`${row.line.registerNo} ${row.line.subject.code}`);

    await mod.runSemester(1, allowance - 1);
    await mod.expectEligible(expectedModeration(1, allowance - 1).rows);
  });

  test('a per-subject cap below the marks needed leaves the student out, however large the semester allowance', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-01-R1' });
    const mod = new ModerationPage(sharedPage);
    const cap = firstFailure.allowance - 1;
    await mod.runSemester(1, MAX_ALLOWANCE, cap);
    await mod.expectEligible(expectedModeration(1, MAX_ALLOWANCE, cap).rows);
    expect(codes(expectedModeration(1, MAX_ALLOWANCE, cap).rows)).not.toContain(`${firstFailure.row.line.registerNo} ${firstFailure.row.line.subject.code}`);
  });

  test('semester 2: an arrear paper is never moderated, and a student absent for a paper is never eligible, whatever the allowance', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-01-R6' }, { type: 'rule', description: 'RS-01-R3' });
    const mod = new ModerationPage(sharedPage);
    const arrear = plannedOutcome(firstFailure.row.line.student.admissionNo, firstFailure.row.line.subject.code);
    expect(arrear?.attempts.some((a) => a.cycle === 2), 'the plan re-sits the semester-1 failure as an arrear in semester 2').toBe(true);
    await mod.runSemester(2, MAX_ALLOWANCE);
    const expected = expectedModeration(2, MAX_ALLOWANCE);
    await mod.expectEligible(expected.rows);
    expect(codes(expected.rows).some((c) => c.endsWith(firstFailure.row.line.subject.code)), 'no arrear row').toBe(false);
    await expect(mod.eligibleTable.getByRole('cell', { name: firstFailure.row.line.subject.code, exact: true })).toHaveCount(0);
  });

  test('a published semester can no longer be moderated: Update and Reverse stay disabled even with an eligible student ticked', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-01-R9' });
    const mod = new ModerationPage(sharedPage);
    await mod.runSemester(1, firstFailure.allowance);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(!(await mod.isPublished()), 'semester 1 is not published yet');
    await expect(mod.alert).toContainText(MODERATION_TEXT.published);
    await expect(mod.rowTick(firstFailure.row)).toBeChecked();
    await expect(mod.updateButton).toBeDisabled();
    await expect(mod.reverseButton).toBeDisabled();
  });

  test('PDF prints the run for the board: batch and semester, the totals, the eligible students with their marks and both analyses, without tick boxes or buttons', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-01-R8' });
    const mod = new ModerationPage(sharedPage);
    const { allowance } = firstFailure;
    const expected = expectedModeration(1, allowance);
    await mod.runSemester(1, allowance);
    const printed = await capturePrintedPage(sharedPage, () => mod.pdfButton.click());

    const { summary: s } = expected;
    expect(printed.text).toContain(`Moderation marks eligibility · batch ${BATCH_YEAR} · semester 1`);
    expect(printed.text).toContain(`Total registered ${s.registered} Passed ${s.passedBefore} Pass % ${s.passPercentBefore} Beneficiary ${s.passedAfter} After moderation ${s.totalAfter} (${s.passPercentAfter}%)`);
    const [eligible, course, subject] = printed.tables;
    expect(printed.tables).toHaveLength(3);
    expect(eligible?.[0]?.slice(-2), 'the Selection column stays off the paper').toEqual(['REQ.', 'Applied']);
    expect(eligible?.slice(1)).toEqual(eligibleRows(expected.rows));
    expect(course?.slice(1)).toEqual(analysisRows(expected.course));
    expect(subject?.slice(1)).toEqual(analysisRows(expected.subject));
    expect(printed.cutOff, 'panels cut off on paper').toEqual([]);
    for (const button of ['Reverse', 'Marks allowed per semester', MODERATION_TEXT.published]) expect(printed.text, `"${button}" is not printed`).not.toContain(button);
  });
});
