import type { Page, Request } from '@playwright/test';
import { test, expect } from '../../fixtures/auth.fixture';
import { TheoryMarkEntryPage } from '../../pages/results/TheoryMarkEntryPage';
import { SUPPLEMENTARY_CYCLE, cycleOfSemester } from '../../test-data';
import { cycleOptionLabel } from '../../test-data/exam-preparation/exam-applications.data';
import {
  EXTERNAL_MARKS_TEXT,
  MARK_ENTRY_REFUSALS,
  STANDARD_TEMPLATE,
  TOO_SHORT_REASON,
  type TheorySheet,
  UNLOCK_REASON,
  markInWords,
  scriptMarks,
  theorySheets,
  tomorrow,
} from '../../test-data/results/external-marks.data';

/**
 * Theory Mark Entry by dummy number (RS-05), checked against the owner's confirmed rules (2026-12-24):
 * - RS-05-R6: a question's mark cannot exceed its maximum; only one choice of an either/or question takes marks.
 * - RS-05-R8: upload needs the examiner, a chief examiner who is someone else, and a valuation date not in the future.
 * - RS-05-R9: upload locks the sheet; only an unlock with a written reason reopens it.
 * - RS-05-R11: once the cycle's results are published, nothing on the sheet can change.
 *
 * The batch's data is entered by the full flow (each semester's sheets, then the supplementary exam's). This spec needs
 * a published cycle (semester 1) and an uploaded sheet that is not published yet: the supplementary exam's only sheet
 * (Divya Lakshmi's CS7002). To try the refusals it unlocks that sheet with a reason and uploads the same marks again
 * afterwards (owner's choice, 2026-12-24): the marks end up as before, and the audit trail records the visit.
 */
const SEMESTER = 1;
const published: TheorySheet = theorySheets(SEMESTER)[0] as TheorySheet;
const supplementary: TheorySheet = theorySheets('SUPPLEMENTARY')[0] as TheorySheet;
const script = supplementary.scripts[0] as TheorySheet['scripts'][number];
const dummyNo = script.dummyNo as number;
const partA = STANDARD_TEMPLATE[0] as (typeof STANDARD_TEMPLATE)[number];
const marked = scriptMarks(script.valMark as number);
const typedMark = (label: string) => String(marked.find((m) => m.label === label)?.mark ?? '');

/** Collects every upload request the page sends until `stop` is called (a refused upload must send none). */
function watchUploads(page: Page): { urls: string[]; stop: () => void } {
  const urls: string[] = [];
  const onRequest = (r: Request) => {
    if (r.url().includes('/api/theory-marks/upload')) urls.push(r.url());
  };
  page.on('request', onRequest);
  return { urls, stop: () => page.off('request', onRequest) };
}

/** Is a cycle on the screen's list yet (the supplementary cycle is added only after semester 8's results)? */
async function offers(tm: TheoryMarkEntryPage, label: string): Promise<boolean> {
  await tm.open();
  return (await tm.cycleSelect.locator('option', { hasText: label }).count()) > 0;
}

test.describe('Theory Mark Entry by dummy number (RS-05)', () => {
  test.describe.configure({ mode: 'serial' });

  test.describe(`a published cycle (semester ${SEMESTER})`, () => {
    test.beforeAll(async ({ sharedPage }) => {
      const tm = new TheoryMarkEntryPage(sharedPage);
      const ready = (await offers(tm, cycleOptionLabel(cycleOfSemester(SEMESTER)))) && (await tm.loadSheet(cycleOfSemester(SEMESTER), published).then(() => tm.isPublished()));
      // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
      test.skip(!ready, `semester ${SEMESTER}'s results are not published yet (the full flow publishes them)`);
    });

    test('the paper list offers every written paper of the cycle with its number of scripts', async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'RS-05-R5' });
      const tm = new TheoryMarkEntryPage(sharedPage);
      await tm.open();
      await tm.chooseCycle(cycleOfSemester(SEMESTER));
      // A full class is entered in bundles; the list counts the scripts of the whole paper.
      const scripts = new Map<string, number>();
      for (const sheet of theorySheets(SEMESTER)) scripts.set(sheet.qpCode, (scripts.get(sheet.qpCode) ?? 0) + sheet.scripts.length);
      for (const [qpCode, count] of scripts) await expect(tm.qpOption(qpCode), qpCode).toContainText(`(${count} scripts)`);
    });

    test('a published sheet shows the uploaded totals and can no longer be changed, saved, uploaded or unlocked', async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'RS-05-R11' });
      const tm = new TheoryMarkEntryPage(sharedPage);
      await tm.open();
      await tm.loadSheet(cycleOfSemester(SEMESTER), published);
      await tm.expectSheet(published);
      await expect(tm.region.getByText(MARK_ENTRY_REFUSALS.theoryPublishedFull)).toBeVisible();
      const first = published.scripts[0]?.dummyNo as number;
      await expect(tm.cell(first, partA.label)).toBeDisabled();
      await expect(tm.statusSelect(first)).toBeDisabled();
      await expect(tm.unlockButton).toHaveCount(0);
      await expect(tm.saveButton).toHaveCount(0);
      await expect(tm.uploadButton).toHaveCount(0);
    });

    test('the printed statements name the paper, scripts and examiners, and give each dummy number its marks, never a name or register number', async ({ sharedPage }) => {
      const tm = new TheoryMarkEntryPage(sharedPage);
      await tm.open();
      await tm.loadSheet(cycleOfSemester(SEMESTER), published);

      const short = await tm.print('Short');
      expect(short).toHaveLength(1);
      const [statement] = short as [(typeof short)[number]];
      for (const text of [
        `Subject: ${published.subject.name}`,
        `Q.P. code: ${published.qpCode}`,
        `Date of valuation: ${published.valuationDate.split('-').reverse().join('-')}`,
        `Dummy numbers: ${published.from}–${published.to}`,
        `Scripts: ${published.scripts.length} · Valued: ${published.scripts.length}`,
        published.examiner.name,
        published.chief.name,
      ]) {
        expect(statement.text, `the statement must say "${text}"`).toContain(text);
      }
      expect(statement.rows).toEqual(published.scripts.map((s, i) => [String(i + 1), String(s.dummyNo), String(s.valMark), markInWords(s.valMark)]));

      const [detailed] = await tm.print('Detailed');
      expect(detailed?.text).toContain('Question-wise mark statement');
      expect(detailed?.rows).toEqual(
        published.scripts.map((s, i) => {
          const marks = new Map(scriptMarks(s.valMark as number).map((m) => [m.label, String(m.mark)]));
          return [String(i + 1), String(s.dummyNo), ...STANDARD_TEMPLATE.map((t) => marks.get(t.label) ?? ''), String(s.valMark)];
        }),
      );
      const known = published.scripts.filter((s) => [statement, detailed].some((p) => p?.text.includes(s.line.registerNo) || p?.text.includes(s.line.student.name)));
      expect(known, 'students who can be recognised').toEqual([]);
    });
  });

  test.describe(`an uploaded sheet that is not published (${supplementary.qpCode}, the supplementary exam)`, () => {
    let ready = false;

    test.beforeAll(async ({ sharedPage }) => {
      const tm = new TheoryMarkEntryPage(sharedPage);
      ready = await offers(tm, cycleOptionLabel(SUPPLEMENTARY_CYCLE));
      if (ready) {
        await tm.chooseCycle(SUPPLEMENTARY_CYCLE);
        ready = (await tm.qpOption(supplementary.qpCode).count()) > 0;
      }
      if (ready) {
        await tm.loadSheet(SUPPLEMENTARY_CYCLE, supplementary);
        ready = (await tm.isLocked()) && !(await tm.isPublished());
      }
      // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
      test.skip(!ready, `the supplementary exam's ${supplementary.qpCode} sheet is not uploaded, or is already published (the full flow uploads it)`);
    });

    // Whatever happens in the tests, the sheet is left uploaded with its own marks, as the full flow made it.
    test.afterAll(async ({ sharedPage }) => {
      if (!ready) return;
      const tm = new TheoryMarkEntryPage(sharedPage);
      await tm.open();
      await tm.loadSheet(SUPPLEMENTARY_CYCLE, supplementary);
      if (!(await tm.isLocked()) && !(await tm.isPublished())) await tm.enterAndUpload(supplementary);
    });

    test('an uploaded sheet is locked, and unlocking it needs a reason of at least five characters', async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'RS-05-R9' });
      const tm = new TheoryMarkEntryPage(sharedPage);
      await tm.open();
      await tm.loadSheet(SUPPLEMENTARY_CYCLE, supplementary);
      await tm.expectSheet(supplementary);
      await expect(tm.region.getByText(EXTERNAL_MARKS_TEXT.locked, { exact: true })).toBeVisible();
      await expect(tm.cell(dummyNo, partA.label)).toBeDisabled();
      await expect(tm.uploadButton).toHaveCount(0);

      await tm.unlockButton.click();
      await expect(tm.page.getByText(MARK_ENTRY_REFUSALS.unlockReasonLabel)).toBeVisible();
      await expect(tm.unlockMarksButton, 'no reason yet').toBeDisabled();
      await tm.reasonBox.fill(TOO_SHORT_REASON);
      await expect(tm.unlockMarksButton, `"${TOO_SHORT_REASON}" is too short`).toBeDisabled();
      await tm.region.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(tm.reasonBox).toHaveCount(0);
      expect(await tm.isLocked(), 'cancelling leaves the sheet locked').toBe(true);
    });

    test('unlocked with a reason, the sheet opens for correction with its marks as uploaded', async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'RS-05-R9' });
      const tm = new TheoryMarkEntryPage(sharedPage);
      await tm.open();
      await tm.loadSheet(SUPPLEMENTARY_CYCLE, supplementary);
      await tm.unlock(UNLOCK_REASON);
      await expect(tm.region.getByRole('status').filter({ hasText: MARK_ENTRY_REFUSALS.unlocked })).toBeVisible();
      expect(await tm.isLocked()).toBe(false);
      await expect(tm.cell(dummyNo, partA.label)).toBeEnabled();
      await expect(tm.cell(dummyNo, partA.label)).toHaveValue(typedMark(partA.label));
      await expect(tm.totalCell(dummyNo)).toHaveText(String(script.valMark));
    });

    test('a mark above a question\'s maximum is flagged, and the sheet can then be neither saved nor uploaded', async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'RS-05-R6' });
      const tm = new TheoryMarkEntryPage(sharedPage);
      const over = partA.max + 1;
      await tm.cell(dummyNo, partA.label).fill(String(over));
      await expect(tm.cell(dummyNo, partA.label)).toHaveAttribute('aria-invalid', 'true');
      const banner = tm.region.getByRole('status').filter({ hasText: MARK_ENTRY_REFUSALS.needsCorrecting(1) });
      await expect(banner).toBeVisible();
      await expect(banner).toContainText(`${dummyNo}: ${MARK_ENTRY_REFUSALS.overQuestionMax(partA.label, over, partA.max)}`);
      await expect(tm.saveButton).toBeDisabled();
      await expect(tm.uploadButton).toBeDisabled();

      // Put back, the script is correct again.
      await tm.cell(dummyNo, partA.label).fill(typedMark(partA.label));
      await expect(banner).toHaveCount(0);
      await expect(tm.totalCell(dummyNo)).toHaveText(String(script.valMark));
    });

    test('only one choice of an either/or question takes marks: the other choice is closed', async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'RS-05-R6' });
      const tm = new TheoryMarkEntryPage(sharedPage);
      // The plan's script marks the A choice of question 11; its B choice is closed while A holds a mark.
      const choiceA = marked.find((m) => m.label.includes('-A'))?.label as string;
      const choiceB = choiceA.replace('-A', '-B');
      await expect(tm.region.getByRole('textbox', { name: MARK_ENTRY_REFUSALS.closedChoice(dummyNo, choiceB, choiceA), exact: true })).toBeDisabled();
    });

    test('upload is refused when the chief examiner is the examiner, or the valuation date is in the future, and nothing is uploaded', async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'RS-05-R8' });
      const tm = new TheoryMarkEntryPage(sharedPage);
      const uploads = watchUploads(sharedPage);
      try {
        await tm.pickStaff(sharedPage.locator('#tm-chief'), supplementary.examiner);
        await tm.uploadButton.click();
        await expect(tm.alert).toContainText(MARK_ENTRY_REFUSALS.sameExaminer);

        await tm.pickStaff(sharedPage.locator('#tm-chief'), supplementary.chief);
        await tm.dateBox.fill(tomorrow());
        await tm.uploadButton.click();
        await expect(tm.alert).toContainText(MARK_ENTRY_REFUSALS.futureDate);
        expect(uploads.urls, 'nothing was sent for upload').toEqual([]);
      } finally {
        uploads.stop();
      }

      // Nothing was saved: a fresh visit shows the sheet still unlocked, with the uploaded valuation details and marks.
      await tm.open();
      await tm.loadSheet(SUPPLEMENTARY_CYCLE, supplementary);
      expect(await tm.isLocked()).toBe(false);
      await expect(tm.dateBox).toHaveValue(supplementary.valuationDate);
      await expect(tm.totalCell(dummyNo)).toHaveText(String(script.valMark));
    });

    test('corrected, the sheet is uploaded again and locked with the same marks', async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'RS-05-R9' });
      const tm = new TheoryMarkEntryPage(sharedPage);
      await tm.enterAndUpload(supplementary);
      await tm.open();
      await tm.loadSheet(SUPPLEMENTARY_CYCLE, supplementary);
      await tm.expectSheet(supplementary);
    });
  });
});
