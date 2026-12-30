import { test, expect } from '../../fixtures/auth.fixture';
import { InternalMarksProcessingPage } from '../../pages/exam-preparation/InternalMarksProcessingPage';
import { ResultPublicationPage } from '../../pages/setup/ResultPublicationPage';
import { cycleOfSemester } from '../../test-data';
import {
  INTERNAL_MARKS_FILES,
  INTERNAL_MARKS_SEMESTER,
  INTERNAL_MARKS_TEXT,
  MARK_CODES,
  NOT_A_MARK,
  internalMarkCells,
  internalMarkColumns,
  internalMarkStudents,
  internalMarksProbe,
  otherMark,
  unregisteredCells,
} from '../../test-data/exam-preparation/internal-tests.data';
import { onceConfirm } from '../../utils/confirm';
import { currentBatchSemester } from '../../utils/flow/batchSemester';
import { capturePrintedPage } from '../../utils/print';

/**
 * Internal Marks Processing (EP-15), against the owner's confirmed rules (2026-12-24):
 * - EP-15-R1: a mark only for a subject the student is registered for on the cycle's saved nominal roll; no roll, no marks;
 * - EP-15-R2: a mark lies between 0 and the subject's internal maximum; anything but a number, AB or AS is refused;
 * - EP-15-R4: marks are typed or imported from the screen's own layout (Export Blank); an import is checked first and
 *   saves nothing if any row is wrong;
 * - EP-15-R7: once the cycle's results are published its internal marks are frozen.
 *
 * The full flow entered every semester's marks and published every semester, so this spec only verifies them and
 * tries changes that must be refused. Every change it tries is on one cell (internalMarksProbe: Naveen Kumar's EC2002
 * in semester 2, whose result the app never finalized), and anything the app wrongly saves is put back in a finally.
 * EP-15-R6 (an arrear's internal mark carried over) is not tested here: the full flow typed the arrear marks itself,
 * so a carried mark cannot be told apart from a typed one on this database.
 */
const SEMESTER = INTERNAL_MARKS_SEMESTER;
const probe = internalMarksProbe();
const probeMax = probe.subject.internalMax;
const changedMark = otherMark(probe);

test.describe('Internal Marks Processing (EP-15)', () => {
  test.describe.configure({ mode: 'serial' });

  for (const branch of ['CSE', 'ECE'] as const) {
    test(`semester ${SEMESTER} ${branch}: every student's internal mark of every registered subject is in place, out of the subject's maximum`, async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'EP-15-R1' });
      const im = new InternalMarksProcessingPage(sharedPage);
      testInfo.annotations.push({ type: 'ensure', description: `semester ${SEMESTER} ${branch} internal marks: ${await im.ensureGrid(SEMESTER, branch)}` });
      await im.openGrid(SEMESTER, branch);
      await im.expectGrid(branch, SEMESTER);
    });
  }

  test(`a subject a student is not registered for has no box on the grid, and an import that marks it is refused`, async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-15-R1' });
    const im = new InternalMarksProcessingPage(sharedPage);
    // Semester 2's CSE grid has a column for Bharath Kumar's arrear CS1003, which nobody else writes in that cycle.
    const unregistered = unregisteredCells('CSE', SEMESTER);
    expect(unregistered.length, 'the semester 2 CSE grid has cells nobody is registered for').toBeGreaterThan(0);
    await im.openGrid(SEMESTER, 'CSE');
    for (const c of unregistered) await expect(im.cellBox(c.registerNo, c.subject.code), `${c.registerNo} is not registered for ${c.subject.code}`).toHaveCount(0);

    const target = unregistered[0] as (typeof unregistered)[number];
    const file = await InternalMarksProcessingPage.writeMarksFile(InternalMarksProcessingPage.generatedFile(INTERNAL_MARKS_FILES.notRegistered), [target.subject.code], [
      { registerNo: target.registerNo, marks: { [target.subject.code]: target.subject.internalMin } },
    ]);
    await im.importFile(file, true);
    await expect(im.importResult).toContainText(INTERNAL_MARKS_TEXT.importSummary(1, 0, 0, 1, false));
    await expect(im.importResult).toContainText(INTERNAL_MARKS_TEXT.importError(2, INTERNAL_MARKS_TEXT.notRegistered(target.registerNo, target.subject.code)));
  });

  test('a cycle, batch and branch with no saved nominal roll shows no grid and offers no export or import', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-15-R1' });
    const im = new InternalMarksProcessingPage(sharedPage);
    const choice = await im.findChoiceWithoutRoll();
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(choice === null, 'every cycle and batch the screen offers has a saved nominal roll (batch 2022 sat all of them), so no roll-less choice can be reached');
    testInfo.annotations.push({ type: 'choice', description: `${choice?.cycle}, batch ${choice?.batch}` });
    await expect(im.noRoll).toBeVisible();
    await expect(im.grid).toHaveCount(0);
    await expect(im.exportBlankButton).toBeDisabled();
    await expect(im.importButton).toBeDisabled();
    await expect(im.exportButton).toBeDisabled();
  });

  test(`a mark above the subject's internal maximum is refused on Save and nothing is saved`, async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-15-R2' });
    const im = new InternalMarksProcessingPage(sharedPage);
    const box = im.cellBox(probe.registerNo, probe.subject.code);
    try {
      await im.openGrid(SEMESTER, 'ECE');
      await box.fill(String(probeMax + 1));
      await expect(im.status).toHaveText('EDITING');
      await im.saveButton.click();
      await im.expectRefusal(INTERNAL_MARKS_TEXT.refused);
      await im.expectRefusal(INTERNAL_MARKS_TEXT.aboveMax(probe.registerNo, probe.subject.code, probeMax + 1, probeMax));
      await expect(im.status).toHaveText('EDITING');

      await im.openGrid(SEMESTER, 'ECE');
      await expect(box, 'nothing was saved').toHaveValue(String(probe.mark));
    } finally {
      await im.restoreMark(SEMESTER, 'ECE', probe);
    }
  });

  test('anything but a number, AB or AS is flagged and cannot be saved; AB and AS are taken; Cancel puts the mark back', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-15-R2' });
    const im = new InternalMarksProcessingPage(sharedPage);
    const box = im.cellBox(probe.registerNo, probe.subject.code);
    await im.openGrid(SEMESTER, 'ECE');
    for (const text of NOT_A_MARK) {
      await box.fill(text);
      await expect(box, `"${text}" is not a mark`).toHaveAttribute('aria-invalid', 'true');
      await expect(im.saveButton).toBeDisabled();
    }
    for (const code of MARK_CODES) {
      await box.fill(code);
      await expect(box, `${code} is a valid entry`).toHaveAttribute('aria-invalid', 'false');
      await expect(im.saveButton).toBeEnabled();
    }
    await im.cancelButton.click();
    await expect(box).toHaveValue(String(probe.mark));
    await expect(im.status).toHaveCount(0);

    await im.openGrid(SEMESTER, 'ECE');
    await expect(box, 'nothing was saved').toHaveValue(String(probe.mark));
  });

  test('changing the branch with unsaved marks asks first: No keeps them, Yes discards them', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-15-R4' });
    const im = new InternalMarksProcessingPage(sharedPage);
    const box = im.cellBox(probe.registerNo, probe.subject.code);
    await im.openGrid(SEMESTER, 'ECE');
    const ece = await im.branchValue('ECE');
    const cse = await im.branchValue('CSE');
    await box.fill(String(changedMark));
    await expect(im.status).toHaveText('EDITING');

    let asked = '';
    onceConfirm(sharedPage, async (d) => {
      asked = d.message();
      await d.dismiss();
    });
    await im.branchSelect.selectOption(cse);
    await expect.poll(() => asked).toBe(INTERNAL_MARKS_TEXT.discardPrompt);
    await expect(im.branchSelect).toHaveValue(ece);
    await expect(box).toHaveValue(String(changedMark));

    onceConfirm(sharedPage, (d) => d.accept());
    await im.branchSelect.selectOption(cse);
    await expect(im.summary).toHaveText(im.summaryText('CSE', SEMESTER));
    await expect(im.status).toHaveCount(0);

    await im.openGrid(SEMESTER, 'ECE');
    await expect(box, 'nothing was saved').toHaveValue(String(probe.mark));
  });

  test(`Export Blank gives the screen's import layout: Register no, Name and a column per subject with its maximum, and no marks`, async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-15-R4' });
    const im = new InternalMarksProcessingPage(sharedPage);
    await im.openGrid(SEMESTER, 'ECE');
    const file = await im.saveDownload(im.exportBlankButton, INTERNAL_MARKS_FILES.blank);
    const columns = internalMarkColumns('ECE', SEMESTER);
    const empty = columns.map(() => '');
    expect(await InternalMarksProcessingPage.readFirstSheet(file)).toEqual([
      ['Register no', 'Name', ...columns.map((s) => INTERNAL_MARKS_TEXT.blankHeading(s))],
      ...internalMarkStudents('ECE', SEMESTER).map((s) => [s.registerNo, s.student.name, ...empty]),
    ]);
  });

  test('Print PDF prints every student with every mark, the subjects with their maximum, and nothing cut off, even in the exam with the most subjects', async ({ sharedPage }) => {
    const held = Array.from({ length: (await currentBatchSemester(sharedPage)) ?? SEMESTER }, (_, i) => i + 1);
    const widest = held.reduce((most, n) => (internalMarkColumns('CSE', n).length > internalMarkColumns('CSE', most).length ? n : most));
    const columns = internalMarkColumns('CSE', widest);
    const marks = new Map(internalMarkCells('CSE', widest).map((c) => [`${c.registerNo} ${c.subject.code}`, String(c.mark)]));

    const im = new InternalMarksProcessingPage(sharedPage);
    await im.openGrid(widest, 'CSE');
    const printed = await capturePrintedPage(sharedPage, () => im.printButton.click());
    expect(printed.tables).toHaveLength(1);
    const [headings, ...rows] = printed.tables[0] as string[][];
    expect(headings).toEqual(['S.No', 'Register No.', 'Name', ...columns.map((s) => `${s.code} max ${s.internalMax}`)]);
    // A subject the student is not registered for stays empty.
    expect(rows).toEqual(internalMarkStudents('CSE', widest).map((s, i) => [String(i + 1), s.registerNo, s.student.name, ...columns.map((c) => marks.get(`${s.registerNo} ${c.code}`) ?? '')]));
    expect(printed.cutOff, 'panels cut off on paper').toEqual([]);
    for (const button of ['Export Blank', 'Import Excel', 'Programme / branch']) expect(printed.text, `"${button}" is not printed`).not.toContain(button);
  });

  test('Print PDF of one section prints that section\'s students only', async ({ sharedPage }) => {
    const im = new InternalMarksProcessingPage(sharedPage);
    const students = internalMarkStudents('ECE', SEMESTER);
    const section = students.at(-1)?.student.section as string;
    const own = students.filter((s) => s.student.section === section);
    await im.openGrid(SEMESTER, 'ECE');
    await im.sectionSelect.selectOption(section);
    await expect(im.grid.locator('tbody > tr')).toHaveCount(own.length);
    const printed = await capturePrintedPage(sharedPage, () => im.printButton.click());
    expect(printed.tables[0]?.slice(1).map((r) => r.slice(0, 3))).toEqual(own.map((s, i) => [String(i + 1), s.registerNo, s.student.name]));
  });

  test('an import with one wrong row is reported when checked and saves nothing, not even its good rows', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-15-R4' }, { type: 'rule', description: 'EP-15-R2' });
    const im = new InternalMarksProcessingPage(sharedPage);
    // Row 2 is a good change (the probe cell); row 3 puts another student's mark above the maximum.
    const wrong = internalMarkCells('ECE', SEMESTER).find((c) => c.student.admissionNo !== probe.student.admissionNo) as (typeof probe);
    const tooHigh = wrong.subject.internalMax + 1;
    const file = await InternalMarksProcessingPage.writeMarksFile(
      InternalMarksProcessingPage.generatedFile(INTERNAL_MARKS_FILES.oneWrongRow),
      [probe.subject.code, wrong.subject.code],
      [
        { registerNo: probe.registerNo, marks: { [probe.subject.code]: changedMark } },
        { registerNo: wrong.registerNo, marks: { [wrong.subject.code]: tooHigh } },
      ],
    );
    const error = INTERNAL_MARKS_TEXT.importError(3, INTERNAL_MARKS_TEXT.aboveMax(wrong.registerNo, wrong.subject.code, tooHigh, wrong.subject.internalMax));
    try {
      await im.openGrid(SEMESTER, 'ECE');
      await im.importFile(file, true);
      await expect(im.importResult).toContainText(INTERNAL_MARKS_TEXT.importSummary(2, 1, 0, 1, false));
      await expect(im.importResult).toContainText(error);

      // Import without "Skip rows with errors": refused as a whole.
      await expect(im.skipInvalidBox).not.toBeChecked();
      await im.importFile(file, false);
      await expect(im.importResult).toContainText(INTERNAL_MARKS_TEXT.importSummary(2, 1, 0, 1, false));
      await expect(im.importResult).toContainText(error);

      await im.openGrid(SEMESTER, 'ECE');
      await im.expectGrid('ECE', SEMESTER);
    } finally {
      await im.restoreMark(SEMESTER, 'ECE', probe);
    }
  });

  // Expected to FAIL until the devs fix it (owner's choice, 2026-12-24): the app does not check publication on this
  // screen (EP-15-R7, Known app gaps). If it wrongly saves the change, the finally puts the mark back.
  test(`a published semester's internal mark cannot be changed`, async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-15-R7' });
    const publication = new ResultPublicationPage(sharedPage);
    await publication.openCycle(cycleOfSemester(SEMESTER));
    const published = await publication.publishedBox(cycleOfSemester(SEMESTER)).isChecked();
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(!published, `semester ${SEMESTER}'s results are not published yet`);

    const im = new InternalMarksProcessingPage(sharedPage);
    const box = im.cellBox(probe.registerNo, probe.subject.code);
    try {
      await im.openGrid(SEMESTER, 'ECE');
      await box.fill(String(changedMark));
      const saved = sharedPage.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/api/internal-marks'));
      await im.saveButton.click();
      expect((await saved).ok(), 'a published cycle must refuse the change').toBe(false);
      await im.expectRefusal(INTERNAL_MARKS_TEXT.refused);

      await im.openGrid(SEMESTER, 'ECE');
      await expect(box, 'the published mark is unchanged').toHaveValue(String(probe.mark));
    } finally {
      const restored = await im.restoreMark(SEMESTER, 'ECE', probe);
      testInfo.annotations.push({ type: 'restore', description: `the app saved the change and the mark was put back: ${restored}` });
    }
  });
});
