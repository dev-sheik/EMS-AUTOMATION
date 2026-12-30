import type { Page } from '@playwright/test';
import { test, expect } from '../../fixtures/auth.fixture';
import { QuestionPaperCodeAssignmentPage } from '../../pages/exam-preparation/QuestionPaperCodeAssignmentPage';
import { QuestionPaperTemplatePage } from '../../pages/exam-preparation/QuestionPaperTemplatePage';
import { SubjectsPage } from '../../pages/setup/SubjectsPage';
import { BRANCH_CODE, cycleOfSemester, expectedQpLines } from '../../test-data';
import {
  GRAPHICS_PARTS,
  PART_C_PAPER,
  STANDARD_PARTS,
  TEMPLATE_QP_CODE,
  TEMPLATE_SOURCE,
  TEMPLATE_SUBJECT,
  TEMPLATE_TEXT,
  partsTotal,
} from '../../test-data/exam-preparation/qp-template.data';
import { onceConfirm } from '../../utils/confirm';
import { ensureQpCodes } from '../../utils/ensure/ensureQpCodes';
import { currentBatchSemester } from '../../utils/flow/batchSemester';

/**
 * Question Paper Template (EP-16), semester 1's cycle. The rules are the business logic's (EP-16-R1 to R7, still DRAFT):
 * the template must add up to what the paper is valued out of, an either / or question counts once, and nothing can
 * change once marks are entered against it.
 *
 * The papers of the batch are only looked at. The edits are made on a temporary paper (see the data file) that exists
 * for this spec alone: a copy of a subject with its own Q.P. code. It is removed before and after the tests.
 */
const SEMESTER = 1;
const VALUED_OUT_OF = 100;
const cycle = cycleOfSemester(SEMESTER);
const lines = expectedQpLines(SEMESTER);
const written = lines.filter((l) => l.subject.category === 'Theory');
const [firstWritten] = written as [(typeof written)[number]];
const temporaryLine = { subject: TEMPLATE_SUBJECT, course: BRANCH_CODE[TEMPLATE_SUBJECT.branch], batchYear: null };

/** Types (or blanks) the temporary paper's Q.P. code; a line left without one is no longer a paper of the cycle. */
async function setTemporaryCode(page: Page, code: string): Promise<void> {
  const qp = new QuestionPaperCodeAssignmentPage(page);
  await qp.openSemester(SEMESTER);
  await qp.studentsSelect.selectOption('UNREGISTERED');
  const box = qp.codeBox(temporaryLine);
  if ((await box.count()) === 0 || (await box.inputValue()) === code) return;
  await box.fill(code);
  await qp.save();
}

async function removeTemporaryPaper(page: Page): Promise<void> {
  await new QuestionPaperTemplatePage(page).removeSavedTemplate(cycle, TEMPLATE_QP_CODE);
  await setTemporaryCode(page, '');
  const subjects = new SubjectsPage(page);
  await subjects.open();
  await subjects.removeCopies(TEMPLATE_SOURCE.branch);
}

test.describe(`Question Paper Template (EP-16), semester ${SEMESTER} (${cycle.name})`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    const at = await currentBatchSemester(sharedPage);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(at === null || at < SEMESTER, `the batch is not in semester ${SEMESTER} yet (current: ${at ?? 'none'})`);
    await ensureQpCodes(sharedPage, SEMESTER);
    await removeTemporaryPaper(sharedPage);
  });

  test('every written paper of the cycle is listed with its template, which adds up to what it is valued out of; laboratories have none', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-16-R1 (DRAFT)' }, { type: 'rule', description: 'EP-16-R2 (DRAFT)' });
    const tp = new QuestionPaperTemplatePage(sharedPage);
    await tp.openCycle(cycle);
    expect(await tp.listedCodes()).toEqual(written.map((l) => l.qpCode).sort());
    for (const l of written) {
      await expect(tp.paperRow(l.qpCode).getByRole('cell').nth(1)).toHaveText(`${l.subject.name}${l.subject.code}`);
      await tp.expectListed(l.qpCode, 'Standard', partsTotal(STANDARD_PARTS), VALUED_OUT_OF);
    }
  });

  test('Find a paper narrows the list by Q.P. code, subject code or name', async ({ sharedPage }) => {
    const tp = new QuestionPaperTemplatePage(sharedPage);
    await tp.openCycle(cycle);
    for (const text of [firstWritten.qpCode, firstWritten.subject.code.toLowerCase(), firstWritten.subject.name]) {
      await tp.searchBox.fill(text);
      await expect(tp.paperRow(firstWritten.qpCode), text).toHaveCount(1);
      expect((await tp.listedCodes()).length, text).toBeLessThan(written.length);
    }
    await tp.searchBox.fill('no such paper');
    await expect(sharedPage.getByText('No paper matches the search.')).toBeVisible();
  });

  test('a paper with marks entered shows its template locked: nothing to type in, save or remove', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-16-R7 (DRAFT)' });
    const tp = new QuestionPaperTemplatePage(sharedPage);
    await tp.openCycle(cycle);
    const inUse = await tp.paperRow(firstWritten.qpCode).getByText('In use', { exact: true }).isVisible();
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(!inUse, `no marks are entered for ${firstWritten.qpCode} yet (the full flow enters them)`);
    await tp.choosePaper(firstWritten.qpCode);
    await expect(sharedPage.getByText(TEMPLATE_TEXT.inUse, { exact: true })).toBeVisible();
    await tp.expectParts(STANDARD_PARTS);
    for (const name of ['Standard', 'Engineering Graphics', 'Custom'] as const) await expect(tp.layout(name)).toBeDisabled();
    await expect(tp.questionsBox(0)).toBeDisabled();
    await expect(tp.saveButton).toHaveCount(0);
    await expect(tp.standardButton).toHaveCount(0);
  });

  test.describe('a paper not valued yet (temporary)', () => {
    test.beforeAll(async ({ sharedPage }) => {
      const subjects = new SubjectsPage(sharedPage);
      await subjects.open();
      await subjects.show(TEMPLATE_SOURCE.branch);
      await subjects.subjectButton(TEMPLATE_SOURCE.code).click();
      await subjects.cloneButton.click();
      await expect(subjects.code).toHaveValue(TEMPLATE_SUBJECT.code);
      await setTemporaryCode(sharedPage, TEMPLATE_QP_CODE);
    });

    test.afterAll(async ({ sharedPage }) => {
      await removeTemporaryPaper(sharedPage);
    });

    test('it starts on the standard template: 10 questions of 2 marks, then 5 either / or questions of 16', async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'EP-16-R2 (DRAFT)' });
      const tp = new QuestionPaperTemplatePage(sharedPage);
      await tp.openCycle(cycle);
      await tp.expectListed(TEMPLATE_QP_CODE, 'Standard (default)', VALUED_OUT_OF, VALUED_OUT_OF);
      await tp.choosePaper(TEMPLATE_QP_CODE);
      await expect(tp.layout('Standard')).toBeChecked();
      await tp.expectParts(STANDARD_PARTS);
      // A ready layout's numbers are fixed; there is nothing to save, and no template of its own to take off.
      await expect(tp.questionsBox(0)).toBeDisabled();
      await expect(tp.saveButton).toBeDisabled();
      await expect(tp.cancelButton).toBeDisabled();
      await expect(tp.standardButton).toHaveCount(0);
    });

    test('a template that does not add up to 100, or has a part without questions or marks, is refused and not saved', async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'EP-16-R4 (DRAFT)' }, { type: 'rule', description: 'EP-16-R5 (DRAFT)' });
      const tp = new QuestionPaperTemplatePage(sharedPage);
      await tp.openCycle(cycle);
      await tp.choosePaper(TEMPLATE_QP_CODE);
      await tp.layout('Custom').check();
      // Without its Part C the paper is 15 marks short; each either / or question is counted once.
      const short = PART_C_PAPER.slice(0, 2);
      await tp.fillParts(short);
      await expect(tp.status).toHaveText('EDITING');
      await tp.saveButton.click();
      await expect(tp.alert).toContainText(TEMPLATE_TEXT.wrongTotal(partsTotal(short), VALUED_OUT_OF));

      await tp.addPartButton.click();
      await tp.saveButton.click();
      await expect(tp.alert).toContainText(TEMPLATE_TEXT.noCount('C'));
      await tp.questionsBox(2).fill('1');
      await tp.markBox(2).fill('0');
      await tp.saveButton.click();
      await expect(tp.alert).toContainText(TEMPLATE_TEXT.noMark('C'));

      await tp.cancelButton.click();
      await tp.expectParts(STANDARD_PARTS);
      await tp.openCycle(cycle);
      await tp.expectListed(TEMPLATE_QP_CODE, 'Standard (default)', VALUED_OUT_OF, VALUED_OUT_OF);
    });

    test('a setter\'s paper with a Part C of 15 marks is saved as its own template and gives the mark entry its columns', async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'EP-16-R3 (DRAFT)' }, { type: 'rule', description: 'EP-16-R4 (DRAFT)' });
      const tp = new QuestionPaperTemplatePage(sharedPage);
      await tp.openCycle(cycle);
      await tp.choosePaper(TEMPLATE_QP_CODE);
      await tp.layout('Custom').check();
      await tp.fillParts(PART_C_PAPER);
      await tp.save();

      await tp.openCycle(cycle);
      await tp.expectListed(TEMPLATE_QP_CODE, 'Custom', VALUED_OUT_OF, VALUED_OUT_OF);
      await tp.choosePaper(TEMPLATE_QP_CODE);
      await expect(tp.layout('Custom')).toBeChecked();
      await tp.expectParts(PART_C_PAPER);
      // The other papers of the cycle keep theirs.
      await tp.expectListed(firstWritten.qpCode, 'Standard', VALUED_OUT_OF, VALUED_OUT_OF);
    });

    test('each question can carry a Bloom level, a course outcome and programme outcomes, kept with the template', async ({ sharedPage }) => {
      const tp = new QuestionPaperTemplatePage(sharedPage);
      await tp.openCycle(cycle);
      await tp.choosePaper(TEMPLATE_QP_CODE);
      await tp.openMapping();
      for (const [question, level, co, po] of [['1', 'K1', 'CO1', 'PO1'], ['11-B (i)', 'K4', 'CO5', 'PO2, PO3']] as const) {
        const m = tp.mapping(question);
        await m.btLevel.selectOption(level);
        await m.co.fill(co);
        await m.po.fill(po);
      }
      await tp.save();

      await tp.openCycle(cycle);
      await tp.choosePaper(TEMPLATE_QP_CODE);
      await tp.openMapping();
      await expect(tp.mapping('1').btLevel).toHaveValue('K1');
      await expect(tp.mapping('1').co).toHaveValue('CO1');
      await expect(tp.mapping('11-B (i)').btLevel).toHaveValue('K4');
      await expect(tp.mapping('11-B (i)').po).toHaveValue('PO2, PO3');
      await expect(tp.mapping('11-A (i)').btLevel).toHaveValue('');
      await tp.expectParts(PART_C_PAPER);
    });

    test('leaving a changed template asks first: Cancel stays on it, OK drops the change', async ({ sharedPage }) => {
      const tp = new QuestionPaperTemplatePage(sharedPage);
      await tp.openCycle(cycle);
      await tp.choosePaper(TEMPLATE_QP_CODE);
      await tp.layout('Engineering Graphics').check();
      await tp.expectParts(GRAPHICS_PARTS);

      const stayed = onceConfirm(sharedPage, (d) => {
        expect(d.message()).toBe(TEMPLATE_TEXT.discard);
        return d.dismiss();
      });
      await tp.clickPaper(firstWritten.qpCode);
      await stayed;
      await expect(tp.paperRow(TEMPLATE_QP_CODE)).toHaveAttribute('aria-current', 'true');
      await tp.expectParts(GRAPHICS_PARTS);

      const left = onceConfirm(sharedPage, (d) => d.accept());
      await tp.clickPaper(firstWritten.qpCode);
      await left;
      await expect(tp.paperRow(firstWritten.qpCode)).toHaveAttribute('aria-current', 'true');
      await tp.choosePaper(TEMPLATE_QP_CODE);
      await tp.expectParts(PART_C_PAPER);
    });

    test('Back to standard asks first; when accepted, the saved template goes and the paper uses the standard one again', async ({ sharedPage }, testInfo) => {
      testInfo.annotations.push({ type: 'rule', description: 'EP-16-R7 (DRAFT)' });
      const tp = new QuestionPaperTemplatePage(sharedPage);
      await tp.openCycle(cycle);
      await tp.choosePaper(TEMPLATE_QP_CODE);
      expect(await tp.backToStandard(false)).toBe(TEMPLATE_TEXT.backToStandard(TEMPLATE_QP_CODE));
      await tp.expectParts(PART_C_PAPER);

      await tp.backToStandard(true);
      await tp.expectParts(STANDARD_PARTS);
      await tp.openCycle(cycle);
      await tp.expectListed(TEMPLATE_QP_CODE, 'Standard (default)', VALUED_OUT_OF, VALUED_OUT_OF);
    });
  });
});
