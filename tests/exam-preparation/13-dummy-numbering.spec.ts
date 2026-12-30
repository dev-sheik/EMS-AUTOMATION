import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { cycleOfSemester, shortDate } from '../../test-data';
import { ATTENDANCE_TEXT } from '../../test-data/exam-preparation/end-semester-attendance.data';
import {
  DUMMY_TEXT,
  bundleRefsInExamOrder,
  dummyNumberOf,
  dummyPapers,
  type DummyPaperPlan,
} from '../../test-data/exam-preparation/dummy-numbering.data';
import { DummyNumberingPage } from '../../pages/exam-preparation/DummyNumberingPage';
import { ensureEndSemesterAttendance } from '../../utils/ensure/ensureEndSemesterAttendance';
import { currentBatchSemester } from '../../utils/flow/batchSemester';
import { onceConfirm } from '../../utils/confirm';
import { readAllCellText } from '../../utils/excel';

/**
 * Dummy Numbering for semester 1 of batch 2022 (END SEMESTER NOV/DEC 2022): every present student's answer script gets
 * its confidential number, Ordered from each paper's fixed starting number (see dummy-numbering.data.ts), so mark entry
 * can find each script's number.
 */
const SEMESTER = 1;
const cycle = cycleOfSemester(SEMESTER);
const plans = dummyPapers(SEMESTER);
const [first, second] = plans as [DummyPaperPlan, DummyPaperPlan];
const last = plans.at(-1) as DummyPaperPlan;
const refs = bundleRefsInExamOrder(cycle, plans.map((p) => p.qpCode));
const students = first.numbers.length;
/** Sequence shuffle gives each ten students a run of ten consecutive numbers; it needs two full runs to mix. */
const RUN = 10;
/** The sticker sheet: 12 rows of 4. */
const STICKERS_PER_SHEET = 48;
const canMixRuns = students >= 2 * RUN;
const firstFrom = first.fromNo as number;
/** The written papers' exam dates; laboratories and projects have none. */
const dates = [...new Set(plans.map((p) => p.paper.timetable?.examDate ?? ''))].filter((d) => d !== '').sort();
const [firstDate] = dates as [string];
/** Where the batch is now; clearing and renumbering a paper is only done in the batch's own semester. */
let batchSemester: number | null = null;

test.describe(`Dummy Numbering (EP-14), batch ${BATCH_YEAR}, semester ${SEMESTER} (${cycle.name})`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    batchSemester = await currentBatchSemester(sharedPage);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(batchSemester === null || batchSemester < SEMESTER, `batch ${BATCH_YEAR} is not in semester ${SEMESTER} yet (current: ${batchSemester ?? 'none'})`);
    // Absentees are left out of the numbering once the attendance is saved, so the attendance comes first.
    await ensureEndSemesterAttendance(sharedPage, SEMESTER);
  });

  test(`every paper of semester ${SEMESTER} is numbered (Ordered from its fixed start and saved, or verified)`, async ({ sharedPage }, testInfo) => {
    const result = await new DummyNumberingPage(sharedPage).ensureSemester(SEMESTER);
    testInfo.annotations.push({ type: 'ensure', description: JSON.stringify(result) });
  });

  test('every paper is listed in exam order with registered, absent, appeared, its number range and its B.R.No.', async ({ sharedPage }) => {
    const dn = new DummyNumberingPage(sharedPage);
    await dn.openSemester(SEMESTER);
    expect(await dn.listedCodes()).toEqual(plans.map((p) => p.qpCode));
    for (const p of plans) await dn.expectPaperRow(p, cycle, true, refs.get(p.qpCode));
    await expect(dn.status).toHaveCount(0);
  });

  test('a paper lists its present students in register number order with their numbers, its start and B.R.No.', async ({ sharedPage }) => {
    const dn = new DummyNumberingPage(sharedPage);
    await dn.openSemester(SEMESTER);
    await dn.choosePaper(second.qpCode);
    await expect(dn.panelTitle).toHaveText(`Dummy numbers · ${second.qpCode}`);
    await dn.expectNumbers(second);
    await expect(dn.toInput).toHaveValue('');
    await expect(dn.bundleRefBox).toHaveValue(refs.get(second.qpCode) as string);
    await expect(dn.summary).toContainText(new RegExp(`^${second.numbers.length} students · \\d+ scripts per cover`));
    // Saved and untouched: nothing to save; the numbers can be cleared, printed and exported.
    await expect(dn.saveButton).toBeDisabled();
    await expect(dn.clearButton).toBeEnabled();
    await expect(dn.exportButton).toBeEnabled();
    await expect(dn.stickerButton).toBeEnabled();
    await expect(dn.printBookRefButton).toBeEnabled();
    // The data file gives mark entry the same numbers.
    for (const n of second.numbers) expect(dummyNumberOf(n.student.admissionNo, second.paper.subject.code, SEMESTER)).toBe(n.dummyNo);
  });

  test('the date and session filters narrow the papers', async ({ sharedPage }) => {
    const dn = new DummyNumberingPage(sharedPage);
    const onFirstDate = plans.filter((p) => p.paper.timetable?.examDate === firstDate).map((p) => p.qpCode);
    await dn.openSemester(SEMESTER);
    await expect(dn.dateSelect.locator('option')).toHaveText(['All', ...dates.map(shortDate)]);
    await dn.dateSelect.selectOption(firstDate);
    await expect.poll(() => dn.listedCodes()).toEqual(onFirstDate);
    await dn.sessionSelect.selectOption('FORENOON');
    await expect.poll(() => dn.listedCodes()).toEqual(onFirstDate);
    await dn.sessionSelect.selectOption('AFTERNOON');
    await expect(dn.paperRows).toHaveCount(0);
    await expect(dn.papersPanel.getByText(ATTENDANCE_TEXT.noMatch, { exact: true })).toBeVisible();
  });

  test('numbering is refused without a start, with a range too small or overlapping another paper; nothing is saved', async ({ sharedPage }) => {
    const dn = new DummyNumberingPage(sharedPage);
    await dn.openSemester(SEMESTER);
    await dn.choosePaper(first.qpCode);

    await dn.fromInput.fill('');
    await dn.orderedButton.click();
    await dn.expectRefusal(DUMMY_TEXT.enterFrom);

    await dn.fromInput.fill(String(firstFrom));
    await dn.toInput.fill(String(firstFrom + 2));
    await dn.orderedButton.click();
    await dn.expectRefusal(DUMMY_TEXT.range(firstFrom, firstFrom + 2, students));

    await dn.toInput.fill('');
    await dn.fromInput.fill(String(second.fromNo));
    await dn.randomButton.click();
    await dn.expectRefusal(
      DUMMY_TEXT.overlap(second.fromNo as number, (second.fromNo as number) + students - 1, { fromNo: second.fromNo as number, toNo: second.toNo as number, qpCode: second.qpCode }),
    );

    // None of these made a preview: the saved numbers stand.
    await expect(dn.status).toHaveCount(0);
    await expect(dn.saveButton).toBeDisabled();
    await dn.openSemester(SEMESTER);
    await dn.expectPaperRow(first, cycle, true, refs.get(first.qpCode));
    await dn.choosePaper(first.qpCode);
    await dn.expectNumbers(first);
  });

  test('a sequence shuffle of too few students for two runs of ten is refused', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-14-R3' });
    // eslint-disable-next-line playwright/no-skipped-test -- depends on the class size, not a disabled test
    test.skip(canMixRuns, `${students} students are enough for a sequence shuffle; the next test covers it`);
    const dn = new DummyNumberingPage(sharedPage);
    await dn.openSemester(SEMESTER);
    await dn.choosePaper(first.qpCode);
    await dn.sequenceButton.click();
    await dn.expectRefusal(DUMMY_TEXT.sequence(students));
    await expect(dn.saveButton).toBeDisabled();
  });

  test('a sequence shuffle gives every ten students ten consecutive numbers with the runs mixed, and is dropped unless saved', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-14-R3' });
    // eslint-disable-next-line playwright/no-skipped-test -- depends on the class size, not a disabled test
    test.skip(!canMixRuns, `${students} students are too few for a sequence shuffle; the test before covers it`);
    const dn = new DummyNumberingPage(sharedPage);
    await dn.openSemester(SEMESTER);
    await dn.choosePaper(first.qpCode);
    await dn.assign(dn.sequenceButton, true);
    await expect(dn.status).toHaveText('EDITING');

    const planned = first.numbers.map((n) => n.dummyNo);
    const shown = await dn.shownNumbers();
    const dealt = first.numbers.map((n) => Number(shown.get(n.registerNo)));
    expect([...dealt].sort((a, b) => a - b), 'the same numbers, each given once').toEqual(planned);
    expect(dealt, 'not the ordered numbers').not.toEqual(planned);
    const fullRuns = Math.floor(students / RUN) * RUN;
    const inRuns = dealt.map((no, i) => (i < fullRuns ? (dealt[i - (i % RUN)] as number) + (i % RUN) : (planned[i] as number)));
    expect(dealt, 'ten consecutive numbers for every ten students, a short last run unmoved').toEqual(inRuns);

    await dn.openSemester(SEMESTER);
    await dn.choosePaper(first.qpCode);
    await dn.expectNumbers(first);
  });

  test('numbering a numbered paper again asks first; Cancel keeps it, OK shows a preview that is dropped unless saved', async ({ sharedPage }) => {
    const dn = new DummyNumberingPage(sharedPage);
    await dn.openSemester(SEMESTER);
    await dn.choosePaper(first.qpCode);
    await dn.assign(dn.orderedButton, false);
    await expect(dn.status).toHaveCount(0);
    await dn.assign(dn.orderedButton, true);
    await expect(dn.status).toHaveText('EDITING');
    await dn.expectNumbers(first);
    await expect(dn.saveButton).toBeEnabled();
    // With a preview on screen the shuffle does not ask again; it deals out the same numbers in another order.
    await dn.assign(dn.randomButton);
    const shuffled = await dn.shownNumbers();
    expect([...shuffled.values()].map(Number).sort((a, b) => a - b)).toEqual(first.numbers.map((n) => n.dummyNo));
    // There is no Cancel: leaving the screen drops the preview.
    await dn.openSemester(SEMESTER);
    await dn.choosePaper(first.qpCode);
    await dn.expectNumbers(first);
    await expect(dn.status).toHaveCount(0);
  });

  test('Clear asks first, and Cancel keeps the numbers', async ({ sharedPage }) => {
    const dn = new DummyNumberingPage(sharedPage);
    await dn.openSemester(SEMESTER);
    await dn.choosePaper(first.qpCode);
    const cancelled = onceConfirm(dn.page, (d) => {
      expect(d.message()).toBe(DUMMY_TEXT.clear(first.qpCode));
      return d.dismiss();
    });
    await dn.clearButton.click();
    await cancelled;
    await expect(dn.page.getByRole('alertdialog', { name: 'Confirm' })).toHaveCount(0);
    await dn.expectNumbers(first);
    await dn.openSemester(SEMESTER);
    await dn.expectPaperRow(first, cycle, true, refs.get(first.qpCode));
  });

  test('a cleared paper loses its numbers and gets the same ones and B.R.No. back when numbered again', async ({ sharedPage }) => {
    // eslint-disable-next-line playwright/no-skipped-test -- only while semester 1 is the batch's current one: later its numbers carry marks
    test.skip(batchSemester !== SEMESTER, `semester ${SEMESTER} is no longer current (now ${batchSemester}); its numbers are left alone`);
    const dn = new DummyNumberingPage(sharedPage);
    try {
      await dn.openSemester(SEMESTER);
      await dn.choosePaper(last.qpCode);
      await dn.clear(last.qpCode);
      await expect(dn.fromInput).toHaveValue('');
      await expect.poll(async () => [...(await dn.shownNumbers()).values()]).toEqual(last.numbers.map(() => null));
      await expect(dn.clearButton).toBeDisabled();
      await expect(dn.exportButton).toBeDisabled();
      await dn.expectPaperRow(last, cycle, false, refs.get(last.qpCode));
    } finally {
      await dn.openSemester(SEMESTER);
      await dn.ensurePaper(last);
    }
    await dn.openSemester(SEMESTER);
    await dn.expectPaperRow(last, cycle, true, refs.get(last.qpCode));
  });

  test('Export downloads the paper\'s register numbers with their dummy numbers', async ({ sharedPage }) => {
    const dn = new DummyNumberingPage(sharedPage);
    await dn.openSemester(SEMESTER);
    await dn.choosePaper(first.qpCode);
    const download = await dn.exportFile();
    expect(download.suggestedFilename()).toBe(DUMMY_TEXT.exportFile);
    const file = test.info().outputPath(DUMMY_TEXT.exportFile);
    await download.saveAs(file);
    const cells = await readAllCellText(file);
    expect(cells).toContain(DUMMY_TEXT.exportTitle(first.qpCode, refs.get(first.qpCode) as string));
    expect(cells).toEqual(expect.arrayContaining(['S.No', 'Register No.', 'Student name', 'Dummy No.']));
    for (const n of first.numbers) expect(cells).toEqual(expect.arrayContaining([n.registerNo, n.student.name, String(n.dummyNo)]));
  });

  test('the stickers carry each script\'s dummy number and the Q.P. code, 48 to a sheet, and never a name or register number', async ({ sharedPage }) => {
    const dn = new DummyNumberingPage(sharedPage);
    await dn.openSemester(SEMESTER);
    await dn.choosePaper(first.qpCode);
    const sheets = await dn.print(dn.stickerButton);
    expect(sheets.flatMap((s) => s.drawn)).toEqual(first.numbers.map((n) => String(n.dummyNo)));
    expect(sheets).toHaveLength(Math.ceil(students / STICKERS_PER_SHEET));
    const text = sheets.map((s) => s.text).join(' ');
    expect(text.split(first.qpCode).length - 1, 'the Q.P. code is on every sticker').toBe(students);
    expect(first.numbers.filter((n) => text.includes(n.registerNo) || text.includes(n.student.name)), 'students who can be recognised').toEqual([]);
  });

  test('the book reference has one slip for each bundle with its B.R.No., part, first and last dummy number and scripts', async ({ sharedPage }) => {
    const dn = new DummyNumberingPage(sharedPage);
    await dn.openSemester(SEMESTER);
    await dn.choosePaper(first.qpCode);
    const perCover = await dn.scriptsPerCover();
    const sheets = await dn.print(dn.printBookRefButton);
    const bundles = Math.ceil(students / perCover);
    expect(sheets, 'two slips to a sheet').toHaveLength(Math.ceil(bundles / 2));
    const words = sheets.flatMap((s) => s.drawn);
    expect(words.filter((w) => w.startsWith('BRF. No.'))).toEqual(Array.from({ length: bundles }, (_, i) => `BRF. No. : ${refs.get(first.qpCode)} - ${i + 1}/${bundles}`));
    for (let i = 0; i < bundles; i++) {
      const scripts = first.numbers.slice(i * perCover, (i + 1) * perCover);
      // The three figures of a slip follow its two "DUMMY No." headings: from, to, number of scripts.
      const at = words.findIndex((w, k) => w === 'DUMMY No. TO' && words.slice(0, k).filter((x) => x === 'DUMMY No. TO').length === i);
      expect(words.slice(at + 1, at + 4), `bundle ${i + 1}`).toEqual([String(scripts[0]?.dummyNo), String(scripts.at(-1)?.dummyNo), String(scripts.length)]);
    }
    expect(first.numbers.filter((n) => words.some((w) => w.includes(n.registerNo) || w.includes(n.student.name))), 'students who can be recognised').toEqual([]);
  });
});
