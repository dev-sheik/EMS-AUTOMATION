import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { MarkEntryPage } from '../../pages/results/MarkEntryPage';
import { SUPPLEMENTARY_CYCLE, cycleOfSemester } from '../../test-data';
import { FINAL_REVIEW_TEXT, type MarkLine, markLinesOf, markSummary } from '../../test-data/results/mark-entry.data';
import { readSheetRows } from '../../utils/excel';
import { hasSupplementaryCycle } from '../../utils/flow/batchSemester';

/**
 * Final Mark Review (consolidated) (RS-04): the marks of a cycle for one batch and major, as on the mark sheet, for the
 * Controller of Examinations to check and finalize. Nothing is typed here: CIA comes from Internal Marks Processing,
 * VAL from Theory / Practical Mark Entry. Checked against the owner's confirmed rules (2026-12-24):
 * - RS-04-R4: a result with a mark still missing is pending and cannot be finalized;
 * - RS-04-R5: Update finalizes every complete result shown;
 * - RS-04-R8: once the cycle's results are published, nothing here can be finalized or changed;
 * - SH-ARR-R6: an arrear's internal mark is carried over from the earlier attempt (supplementary exam).
 *
 * Semester 2 is used for the published sheet: it holds an ordinary arrear (Bharath Kumar's CS1003) besides the regular
 * papers. Its planned absentee (Naveen Kumar, EC2002) is the known AB gap (SKIP_ABSENTEE_AB_CHECK, CLAUDE.md section 9).
 */
const SEMESTER = 2;
const cycle = cycleOfSemester(SEMESTER);
const BRANCHES = ['CSE', 'ECE'] as const;
const arrears = (lines: MarkLine[]) => lines.filter((l) => l.kind === 'ARREAR');
const regular = (lines: MarkLine[]) => lines.filter((l) => l.kind === 'REGULAR');

test.describe('Final Mark Review (consolidated) (RS-04)', () => {
  test.describe.configure({ mode: 'serial' });

  test.describe(`a published cycle (semester ${SEMESTER})`, () => {
    test.beforeAll(async ({ sharedPage }) => {
      const fmr = new MarkEntryPage(sharedPage);
      await fmr.openSheet(cycle, 'CSE');
      // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
      test.skip(!(await fmr.isPublished()), `semester ${SEMESTER}'s results are not published yet (the full flow publishes them)`);
    });

    for (const branch of BRANCHES) {
      test(`${branch}: every paper's marks, result and grade as the plan gives them, all finalized, with the summary line`, async ({ sharedPage }, testInfo) => {
        testInfo.annotations.push({ type: 'rule', description: 'RS-04-R5' });
        const fmr = new MarkEntryPage(sharedPage);
        await fmr.openSheet(cycle, branch);
        await fmr.expectSheet(markLinesOf(branch, SEMESTER));
      });
    }

    test('the Regular and Arrear choices split the sheet: the arrear paper is shown only with the arrears', async ({ sharedPage }) => {
      const fmr = new MarkEntryPage(sharedPage);
      const lines = markLinesOf('CSE', SEMESTER);
      expect(arrears(lines).length, 'the plan has an arrear in semester 2 (CS1003)').toBeGreaterThan(0);
      await fmr.openSheet(cycle, 'CSE', 'Arrear');
      await fmr.expectSheet(arrears(lines));
      await fmr.openSheet(cycle, 'CSE', 'Regular');
      await fmr.expectSheet(regular(lines));
    });

    test('Export downloads the mark sheet with the same students, papers, marks and results as the screen', async ({ sharedPage }) => {
      const fmr = new MarkEntryPage(sharedPage);
      await fmr.openSheet(cycle, 'CSE');
      const shown = await fmr.readRows();
      const download = sharedPage.waitForEvent('download');
      await fmr.exportButton.click();
      const file = await download;
      expect(file.suggestedFilename()).toMatch(new RegExp(`^mark-sheet-${BATCH_YEAR}-.+\\.xlsx$`));
      const [headings = [], ...rows] = await readSheetRows(file, 'Marks');
      const COMPARED = ['Dummy Number', 'Register Number', 'Q.P.Code', 'CIA Mark', 'VAL Mark', 'TOT Mark', 'RES.', 'GR.'] as const;
      const inFile = rows.map((r) => COMPARED.map((h) => r[headings.indexOf(h)] ?? '').join(' | '));
      expect(inFile).toEqual(shown.map((r) => COMPARED.map((h) => r[h]).join(' | ')));
    });

    test('a published cycle can no longer be finalized: Update is disabled and the screen says why', async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'RS-04-R8' });
      const fmr = new MarkEntryPage(sharedPage);
      await fmr.openSheet(cycle, 'CSE');
      await expect(fmr.alert).toHaveText(FINAL_REVIEW_TEXT.published);
      await expect(fmr.updateButton).toBeDisabled();
      await expect(fmr.updateButton).toHaveAttribute('title', FINAL_REVIEW_TEXT.publishedTitle);
    });
  });

  test.describe(`the supplementary exam (${SUPPLEMENTARY_CYCLE.name})`, () => {
    const lines = markLinesOf('CSE', 'SUPPLEMENTARY');

    test.beforeAll(async ({ sharedPage }) => {
      // This screen offers the year already for semester 8's exam, so the cycle itself is looked up.
      const held = await hasSupplementaryCycle(sharedPage);
      // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
      test.skip(!held || lines.length === 0, 'the supplementary exam has not been held yet (the full flow holds it after semester 8)');
    });

    test('a supplementary candidate keeps the internal mark of the earlier attempt, so the result is complete and can be finalized', async ({ sharedPage }, testInfo) => {
      // Known app finding (CLAUDE.md section 9, 2026-12-24): the app carries no internal mark and Internal Marks
      // Processing offers no supplementary cycle, so this fails until the devs fix it (owner's choice: keep it red).
      testInfo.annotations.push({ type: 'rule', description: 'SH-ARR-R6' }, { type: 'rule', description: 'RS-04-R4' });
      const fmr = new MarkEntryPage(sharedPage);
      await fmr.openSheet(SUPPLEMENTARY_CYCLE, 'CSE');
      await expect(fmr.dataRows).toHaveCount(lines.length);
      const rows = await fmr.readRows();
      for (const [i, l] of lines.entries()) fmr.expectMarks(rows[i] as Parameters<MarkEntryPage['expectMarks']>[0], l);
      await expect(fmr.summary).toContainText(markSummary(lines).replace(/ · \d+ finalized\.$/, ''));
    });
  });
});
