import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR, IS_THROWAWAY_DATABASE, THROWAWAY_REASON } from '../../config';
import { InstitutionSettingsPage } from '../../pages/setup/InstitutionSettingsPage';
import { ConsolidatedGradeSheetPage } from '../../pages/results/ConsolidatedGradeSheetPage';
import { type ExpectedGradeSheet, PRINT_REFUSALS, type PublishedThrough, expectedGradeSheets, notClearedWarning, printedDetails, shown } from '../../test-data/results/grade-sheet.data';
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
 * finished sheets once the supplementary exam is published too. An issue is permanent history, so the printing tests at
 * the end run only on a throwaway copy of the database.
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
        // Checked, not clicked: a print is recorded for good (see the printing tests below).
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

  test('TOP and LEFT move the sheet down and to the right for pre-printed paper, never out of it', async ({ sharedPage }) => {
    const gs = new ConsolidatedGradeSheetPage(sharedPage);
    const padding = () => gs.sheet.evaluate((sheet) => (sheet as HTMLElement).style.padding);
    await gs.openBranch('CSE');
    await gs.choose(expectedGradeSheets('CSE', through)[0]!.registerNo);
    expect(await padding(), 'the margins of plain paper').toBe('6mm');
    await gs.topInput.fill('10');
    await gs.leftInput.fill('5');
    await expect.poll(padding).toBe('16mm 6mm 6mm 11mm');
    await gs.topInput.fill('-4');
    await gs.leftInput.fill('');
    await expect.poll(padding, 'a sheet cannot start above the paper').toBe('6mm');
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

test.describe(`Consolidated Grade Sheet (UG) (RS-03), printing, batch ${BATCH_YEAR}`, () => {
  test.describe.configure({ mode: 'serial' });

  /** Two students with every course cleared and no sheet printed yet: one gets the original and a duplicate, one gets nothing. */
  let student: ExpectedGradeSheet;
  let notIssued: ExpectedGradeSheet;
  /** The serial number the app gave the original. */
  let original = '';
  const FOLIO = 'E2E-FOLIO-1';
  const today = () => new Date().toISOString().slice(0, 10).split('-').reverse().join('-');

  test.beforeAll(async ({ sharedPage }) => {
    // eslint-disable-next-line playwright/no-skipped-test -- each print is recorded for good
    test.skip(!IS_THROWAWAY_DATABASE, THROWAWAY_REASON);
    const published = await resultsPublishedThrough(sharedPage);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(published === null, `batch ${BATCH_YEAR}'s results are not complete yet`);
    through = published ?? through;
    const gs = new ConsolidatedGradeSheetPage(sharedPage);
    await gs.openBranch('ECE');
    const waiting: ExpectedGradeSheet[] = [];
    for (const s of expectedGradeSheets('ECE', through).filter((x) => x.notCleared === 0)) {
      if (waiting.length < 2 && (await gs.lastSerial(s.registerNo)) === '') waiting.push(s);
    }
    expect(waiting, 'two students who have no grade sheet yet').toHaveLength(2);
    [student, notIssued] = waiting as [ExpectedGradeSheet, ExpectedGradeSheet];
  });

  test('a duplicate is refused while there is no original, and nothing is recorded', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-03-R5 (DRAFT)' });
    const gs = new ConsolidatedGradeSheetPage(sharedPage);
    await gs.openBranch('ECE');
    await gs.choose(notIssued.registerNo);
    await gs.duplicateBox.check();
    await expect(gs.printButton).toHaveText('Print duplicate');
    expect((await gs.pressPrint()).ok()).toBe(false);
    await expect(gs.alert).toContainText(PRINT_REFUSALS.noOriginal);
    await gs.openBranch('ECE');
    await gs.choose(notIssued.registerNo);
    expect(await gs.lastSerial(notIssued.registerNo)).toBe('');
    expect(await gs.issues()).toEqual([]);
  });

  test('the first print is the original: the whole sheet with the next serial number, and it is in the issue register', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-03-R5 (DRAFT)' }, { type: 'rule', description: 'RS-03-R6 (DRAFT)' });
    const gs = new ConsolidatedGradeSheetPage(sharedPage);
    await gs.openBranch('ECE');
    await gs.choose(student.registerNo);
    await expect(gs.printButton).toHaveText('Print');
    await expect(gs.duplicateBox).not.toBeChecked();
    original = await gs.nextSerial();
    expect(original).toMatch(new RegExp(`^CGS/${new Date().getFullYear()}/\\d{5}$`));
    await gs.folioInput.fill(FOLIO);

    const paper = await gs.print();
    const details = printedDetails(paper);
    expect(details['Name of the student']).toBe(student.student.name);
    expect(details['Register number']).toBe(student.registerNo);
    expect(details['Folio number']).toBe(FOLIO);
    expect(details['Statement serial number']).toBe(original);
    expect(details['Total credits earned']).toBe(shown(student.totalCredits));
    expect(details['Cumulative grade point average (CGPA)']).toBe(shown(student.cgpa));
    expect(details['Final classification']).toBe(student.classification);
    expect(paper.rows.filter((r) => r.length === 7).map((r) => [r[1], r[4]]), 'every course with its grade').toEqual(student.courses.map((c) => [c.code, c.grade]));
    expect(paper.text.toLowerCase(), 'an original is not marked as a copy').not.toContain('duplicate');

    // After a fresh visit it is on record, and only duplicates can follow.
    await gs.openBranch('ECE');
    expect(await gs.lastSerial(student.registerNo)).toBe(original);
    await gs.choose(student.registerNo);
    expect(await gs.issues()).toEqual([{ serialNo: original, folioNo: FOLIO, printed: today(), type: 'Original' }]);
    await expect(gs.sheetPanel.getByText(`Already issued (${original}), so any further print is a numbered duplicate.`)).toBeVisible();
    await expect(gs.printButton).toHaveText('Print duplicate');
    await expect(gs.duplicateBox).toBeChecked();
    await expect(gs.duplicateBox).toBeDisabled();
    expect(await gs.nextSerial(), 'a serial number is given once').not.toBe(original);
  });

  test('a serial number that is taken is refused, and nothing is recorded', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-03-R6 (DRAFT)' });
    const gs = new ConsolidatedGradeSheetPage(sharedPage);
    await gs.openBranch('ECE');
    await gs.choose(notIssued.registerNo);
    await gs.serialInput.fill(original);
    expect((await gs.pressPrint()).ok()).toBe(false);
    await expect(gs.alert).toContainText(PRINT_REFUSALS.serialTaken(original));
    await gs.openBranch('ECE');
    expect(await gs.lastSerial(notIssued.registerNo)).toBe('');
  });

  test('a lost sheet is printed again as a duplicate: marked as one, with its own number and that of the original', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'RS-03-R5 (DRAFT)' });
    const gs = new ConsolidatedGradeSheetPage(sharedPage);
    await gs.openBranch('ECE');
    await gs.choose(student.registerNo);
    const serial = `${original}-D1`;
    await gs.serialInput.fill(serial);

    const paper = await gs.print();
    expect(printedDetails(paper)['Statement serial number']).toBe(`${serial} (copy of ${original})`);
    expect(paper.text).toContain('Consolidated grade sheet (duplicate)');
    expect(paper.rows.filter((r) => r.length === 7), 'the same courses as the original').toHaveLength(student.courses.length);

    await gs.openBranch('ECE');
    expect(await gs.lastSerial(student.registerNo)).toBe(serial);
    await gs.choose(student.registerNo);
    expect((await gs.issues()).map((i) => [i.serialNo, i.type])).toEqual([[serial, `Duplicate of ${original}`], [original, 'Original']]);
  });
});
