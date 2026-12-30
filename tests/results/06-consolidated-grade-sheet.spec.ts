import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { InstitutionSettingsPage } from '../../pages/setup/InstitutionSettingsPage';
import { ConsolidatedGradeSheetPage } from '../../pages/results/ConsolidatedGradeSheetPage';
import { type PublishedThrough, expectedGradeSheets, notClearedWarning } from '../../test-data/results/grade-sheet.data';
import { EXAM_SETTINGS } from '../../test-data/setup/exam-settings.data';
import { SIGNATURES } from '../../test-data/setup/institution.data';
import { BATCH2022 } from '../../test-data/setup/programmes-branches.data';
import { resultsPublishedThrough } from '../../utils/flow/resultsPublished';
import { plainPicture } from '../../utils/picture';

/**
 * Consolidated Grade Sheet (UG) of batch 2022: the end of the batch's life. Every expected value (each paper's grade
 * and month of passing, the CGPA and the classification) is worked out from the marks plan and the scheme data by
 * test-data/results/grade-sheet.data.ts with the app's own rules.
 *
 * The sheet is built only from cycles published under Result Publication, so the module waits for the batch's results:
 * it runs once semester 8 is published (one student still has a paper for the supplementary exam), and checks the
 * finished sheets once the supplementary exam is published too. It never prints: an issue is permanent history.
 */
const MEDIUM = String(EXAM_SETTINGS.find((g) => g.group === 'Grade sheets')!.values['Medium of instruction on grade sheets']);
const BRANCHES = ['CSE', 'ECE'] as const;
const [cseName, eceName] = BATCH2022.branches.map((b) => b.name) as [string, string];

let through: PublishedThrough = 'SUPPLEMENTARY';

test.describe(`Consolidated Grade Sheet (UG) (RS-03), batch ${BATCH_YEAR}`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    const published = await resultsPublishedThrough(sharedPage);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(published === null, `batch ${BATCH_YEAR}'s results are not complete yet: the semester 8 exam is not published under Result Publication`);
    through = published ?? through;
  });

  test('the batch and branch pickers offer batch 2022 and both of its branches', async ({ sharedPage }) => {
    const gs = new ConsolidatedGradeSheetPage(sharedPage);
    await gs.open();
    await expect(gs.batchSelect.locator('option', { hasText: String(BATCH_YEAR) })).toHaveCount(1);
    await gs.show('CSE');
    await expect(gs.branchSelect.locator('option')).toContainText([cseName, eceName]);
  });

  for (const branch of BRANCHES) {
    test(`the ${branch} list shows each student's cleared and not-cleared courses and CGPA, in register-number order`, async ({ sharedPage }) => {
      const gs = new ConsolidatedGradeSheetPage(sharedPage);
      await gs.openBranch(branch);
      await gs.expectStudentList(expectedGradeSheets(branch, through));
    });
  }

  for (const branch of BRANCHES) {
    test(`each ${branch} student's sheet lists every cleared course with its grade, grade point and month of passing, then the credits, CGPA and classification`, async ({ sharedPage }) => {
      const gs = new ConsolidatedGradeSheetPage(sharedPage);
      await gs.openBranch(branch);
      for (const sheet of expectedGradeSheets(branch, through)) {
        await test.step(`${sheet.student.name} (${sheet.registerNo}): CGPA ${sheet.cgpa}, ${sheet.classification}`, async () => {
          await gs.choose(sheet.registerNo);
          await gs.expectSheet(sheet, MEDIUM);
        });
      }
    });
  }

  test('a student with a paper still to clear gets a warning and cannot be printed until the supplementary result is out', async ({ sharedPage }) => {
    // eslint-disable-next-line playwright/no-skipped-test -- only true between the semester-8 and supplementary results
    test.skip(through !== 'SEMESTER_8', 'the supplementary exam is published: every student has cleared every course');
    const gs = new ConsolidatedGradeSheetPage(sharedPage);
    const pending = BRANCHES.flatMap((b) => expectedGradeSheets(b, through).map((s) => ({ branch: b, s }))).filter(({ s }) => s.notCleared > 0);
    expect(pending.length, 'the marks plan leaves at least one paper for the supplementary exam').toBeGreaterThan(0);
    for (const { branch, s } of pending) {
      await gs.openBranch(branch);
      await gs.choose(s.registerNo);
      await expect(gs.alert).toHaveText(notClearedWarning(s.notCleared));
      await expect(gs.printButton).toBeDisabled();
      // The not-cleared course is left off the sheet.
      for (const code of s.notClearedCodes) await expect(gs.coursesTable.getByRole('cell', { name: code, exact: true })).toHaveCount(0);
    }
  });

  test('once every course is cleared, no student is warned and every sheet is ready to print', async ({ sharedPage }) => {
    // eslint-disable-next-line playwright/no-skipped-test -- needs the supplementary result
    test.skip(through !== 'SUPPLEMENTARY', 'the supplementary exam is not published yet');
    const gs = new ConsolidatedGradeSheetPage(sharedPage);
    for (const branch of BRANCHES) {
      await gs.openBranch(branch);
      for (const s of expectedGradeSheets(branch, through)) {
        await gs.choose(s.registerNo);
        await expect(gs.alert).toHaveCount(0);
        // Checked, never clicked: printing records a permanent issue and opens the browser's print dialog.
        await expect(gs.printButton).toBeEnabled();
      }
    }
  });

  test('the search box finds a student by name or register number, and says so when nothing matches', async ({ sharedPage }) => {
    const gs = new ConsolidatedGradeSheetPage(sharedPage);
    const sheets = expectedGradeSheets('ECE', through);
    const first = sheets[0]!;
    const second = sheets[1]!;
    await gs.openBranch('ECE');
    await gs.searchBox.fill(second.student.name.toLowerCase());
    await expect(gs.studentRows).toHaveCount(1);
    await expect(gs.rowOf(second.registerNo)).toHaveCount(1);
    await gs.searchBox.fill(first.registerNo);
    await expect(gs.studentRows).toHaveCount(1);
    await expect(gs.rowOf(first.registerNo)).toHaveCount(1);
    await gs.searchBox.fill('nobody by this name');
    await expect(gs.studentRows).toHaveCount(0);
    await expect(gs.studentsPanel.getByText('No students match.', { exact: true })).toBeVisible();
    await gs.searchBox.fill('');
    await expect(gs.studentRows).toHaveCount(sheets.length);
  });

  test('each branch lists only its own students', async ({ sharedPage }) => {
    const gs = new ConsolidatedGradeSheetPage(sharedPage);
    await gs.openBranch('CSE');
    for (const s of expectedGradeSheets('ECE', through)) await expect(gs.rowOf(s.registerNo)).toHaveCount(0);
    await gs.show('ECE');
    for (const s of expectedGradeSheets('CSE', through)) await expect(gs.rowOf(s.registerNo)).toHaveCount(0);
  });

  test("the Controller's signature is on the sheet unless it is switched off, the Principal's only when its box is ticked", async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'SU-12-R5' });
    const settings = new InstitutionSettingsPage(sharedPage);
    const gs = new ConsolidatedGradeSheetPage(sharedPage);
    const { principal, controller } = SIGNATURES;
    const before = await settings.readSignatures();
    try {
      await settings.uploadSignature(principal, plainPicture('principal.png', 300, 100, [160, 30, 30]));
      await settings.uploadSignature(controller, plainPicture('controller.png', 300, 100, [30, 30, 160]));
      const principalPicture = (await settings.signaturePicture(principal))!;
      const controllerPicture = (await settings.signaturePicture(controller))!;
      await settings.save();

      for (const printed of [
        { principal: false, controller: true },
        { principal: true, controller: true },
        { principal: true, controller: false },
      ]) {
        await test.step(`Principal ${printed.principal ? 'ticked' : 'not ticked'}, Controller ${printed.controller ? 'on' : 'off'}`, async () => {
          await settings.printSignatures(printed);
          await gs.openBranch('CSE');
          await gs.choose(expectedGradeSheets('CSE', through)[0]!.registerNo);
          for (const [s, on, picture] of [[principal, printed.principal, principalPicture], [controller, printed.controller, controllerPicture]] as const) {
            const shown = () => gs.signaturePicture(s.title).evaluateAll((pictures) => pictures.map((p) => p.getAttribute('src')));
            await expect.poll(shown, s.label).toEqual(on ? [picture] : []);
          }
        });
      }
    } finally {
      await settings.restoreSignatures(before);
    }
  });
});
