import { test, expect } from '../../fixtures/auth.fixture';
import { PracticalMarkEntryPage } from '../../pages/results/PracticalMarkEntryPage';
import { cycleOfSemester } from '../../test-data';
import { cycleOptionLabel } from '../../test-data/exam-preparation/exam-applications.data';
import { MARK_ENTRY_REFUSALS, type PracticalSheet, practicalSheets } from '../../test-data/results/external-marks.data';

/**
 * Practical Mark Entry by register number (RS-06): laboratories and projects, one sheet per course and branch, every
 * student's total out of 100 (or AB), converted to the end semester maximum on upload.
 *
 * Checked against the owner's confirmed rules (2026-12-24): RS-06-R7 (upload locks the sheet) and RS-06-R9 (a
 * published cycle cannot be changed). The batch's practical sheets are entered by the full flow, and every one of them
 * is in a published cycle by now (the supplementary exam has no practical), so the refusals of an open sheet
 * (RS-06-R3 a mark above its maximum, RS-06-R6 examiners and date) cannot be tried here without unpublishing results:
 * they are left until there is an unpublished practical sheet to try them on.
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
});
