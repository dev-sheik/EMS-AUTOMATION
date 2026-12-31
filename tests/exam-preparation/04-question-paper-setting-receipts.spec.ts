import { test, expect } from '../../fixtures/auth.fixture';
import { BATCH_YEAR } from '../../config';
import { STAFF, cycleOfSemester, shortDate } from '../../test-data';
import {
  QP_REFUSALS,
  TEMPORARY_QP_RECEIPT,
  QpRequestData,
  branchNameOf,
  isQpSetter,
  qpPapersOfSemester,
  qpRequestLine,
  qpRequestsOfSemester,
  reusablePaper,
  reusedQpRequest,
  setterOptionLabel,
  temporaryQpRequest,
} from '../../test-data/exam-preparation/qp-setting.data';
import { QuestionPaperSettingReceiptsPage } from '../../pages/exam-preparation/QuestionPaperSettingReceiptsPage';
import { ensureQpSettingPrerequisites } from '../../utils/ensure/ensureQpSetting';
import { currentBatchSemester } from '../../utils/flow/batchSemester';
import { onceConfirm } from '../../utils/confirm';
import { capturePrint } from '../../utils/print';

/**
 * Question Paper Setting & Receipts for semester 1 of batch 2022 (END SEMESTER NOV/DEC 2022): every written paper is
 * asked of the department's setter eight weeks ahead, comes back before it is due and is used in the exam.
 */
const SEMESTER = 1;
const cycle = cycleOfSemester(SEMESTER);
const papers = qpPapersOfSemester(SEMESTER);
const requests = qpRequestsOfSemester(SEMESTER);
const withoutSetter = papers.filter((p) => !requests.some((r) => r.paper.qpCode === p.qpCode));
const [first] = requests as [QpRequestData];
const temporary = temporaryQpRequest(SEMESTER);
const setters = STAFF.filter(isQpSetter);
const others = STAFF.filter((s) => s.status === 'Active' && !isQpSetter(s));
const [cseSetter] = setters as [(typeof setters)[number]];

const dayBefore = (date: string) => new Date(new Date(`${date}T00:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);

test.describe(`Question Paper Setting and Receipts (EP-05), batch ${BATCH_YEAR}, semester ${SEMESTER} (${cycle.name})`, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ sharedPage }) => {
    const at = await currentBatchSemester(sharedPage);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(at === null || at < SEMESTER, `batch ${BATCH_YEAR} is not in semester ${SEMESTER} yet (current: ${at ?? 'none'})`);
    // Papers are the subjects on the roll with their Q.P. codes; setters are the staff with the Q.P. setting preference.
    await ensureQpSettingPrerequisites(sharedPage, SEMESTER);
  });

  test(`every written paper of semester ${SEMESTER} is asked of its setter, received and used (made, or verified when already there)`, async ({ sharedPage }, testInfo) => {
    const result = await new QuestionPaperSettingReceiptsPage(sharedPage).ensureSemester(SEMESTER);
    testInfo.annotations.push({ type: 'ensure', description: JSON.stringify(result) });
  });

  test('every paper is listed; written ones show the setter, one set, the scheme and the request, due and received dates; practicals have no request', async ({ sharedPage }) => {
    const qs = new QuestionPaperSettingReceiptsPage(sharedPage);
    await qs.openSemester(SEMESTER);
    await expect(qs.paperRows).toHaveCount(papers.length);
    for (const r of requests) await qs.expectPaperRequests(r.paper, [r]);
    for (const p of withoutSetter) await qs.expectPaperRequests(p, []);
    // A fresh visit shows no SAVED / EDITING pill.
    await expect(qs.status).toHaveCount(0);
    await expect(qs.printAllButton).toHaveText(`Print all appointments (${requests.length})`);
  });

  test('a paper shows its Q.P. code, name and semester, and its request card with setter, reference, dates and "Used"', async ({ sharedPage }) => {
    const qs = new QuestionPaperSettingReceiptsPage(sharedPage);
    await qs.openSemester(SEMESTER);
    await qs.selectPaper(first.paper);
    await expect(qs.requests).toContainText(`${first.paper.qpCode} · ${first.paper.subject.name} · semester ${SEMESTER}`);
    await qs.expectCard(first);
    await expect(qs.requests.getByText('This subject in earlier cycles')).toBeVisible();

    const [lab] = withoutSetter;
    await qs.selectPaper(lab as (typeof withoutSetter)[number]);
    await expect(qs.requests.getByText('No setter has been asked to set this paper yet.')).toBeVisible();
  });

  test('Edit shows every value of a saved request, and Cancel closes the form without changing it', async ({ sharedPage }) => {
    const qs = new QuestionPaperSettingReceiptsPage(sharedPage);
    await qs.openSemester(SEMESTER);
    await qs.selectPaper(first.paper);
    await qs.startEdit(first.setName);
    await expect(qs.status).toHaveText('EDITING');
    await qs.expectForm(first);
    await expect(qs.requests.getByText('This setter in earlier cycles')).toBeVisible();

    await qs.remarksInput.fill('Changed but not saved');
    await qs.cancelButton.click();
    await expect(qs.formLegend).toHaveCount(0);
    await qs.openSemester(SEMESTER);
    await qs.selectPaper(first.paper);
    await qs.expectCard(first);
  });

  test('the Programme / branch filter shows the papers one branch writes', async ({ sharedPage }) => {
    const qs = new QuestionPaperSettingReceiptsPage(sharedPage);
    const csePapers = papers.filter((p) => p.branch === 'CSE');
    await qs.openSemester(SEMESTER);
    await qs.branchSelect.selectOption({ label: branchNameOf('CSE') });
    await expect(qs.paperRows).toHaveCount(csePapers.length);
    for (const p of csePapers) await qs.expectPaper(p);
  });

  test('"Only papers not yet received" leaves just the papers nobody has sent back: the practicals', async ({ sharedPage }) => {
    const qs = new QuestionPaperSettingReceiptsPage(sharedPage);
    await qs.openSemester(SEMESTER);
    await qs.pendingBox.check();
    await expect(qs.paperRows).toHaveCount(withoutSetter.length);
    for (const p of withoutSetter) await qs.expectPaper(p);
    await expect(qs.printAllButton).toBeDisabled();
  });

  test('only staff with the Q.P. setting preference are offered as setters; Board / department narrows them and the profile shows who they are', async ({ sharedPage }) => {
    const qs = new QuestionPaperSettingReceiptsPage(sharedPage);
    await qs.openSemester(SEMESTER);
    await qs.selectPaper(first.paper);
    await qs.startNew();
    await expect(qs.setterProfile).toHaveText('Choose a setter to see the profile.');

    await qs.departmentSelect.selectOption({ label: 'All' });
    await qs.setterButton.click();
    for (const s of setters) await expect(qs.setterOption(s.name)).toHaveText(setterOptionLabel(s));
    for (const s of others) await expect(qs.setterOption(s.name)).toHaveCount(0);
    await qs.setterButton.click();

    await qs.departmentSelect.selectOption({ label: cseSetter.department as string });
    await qs.setterButton.click();
    await expect(qs.page.getByRole('listbox').getByRole('option')).toHaveCount(2); // "Choose…" and the CSE setter
    await qs.setterOption(cseSetter.name).click();
    for (const text of ['Internal', cseSetter.designation, cseSetter.qualification, cseSetter.department as string, cseSetter.institution, `${cseSetter.yearsOfExperience} years`, cseSetter.collegeEmail]) {
      await expect(qs.setterProfile).toContainText(text);
    }
    await qs.cancelButton.click();
    await expect(qs.status).toHaveCount(0);
  });

  test('a new request starts at the next free set with a reference number made up for this exam', async ({ sharedPage }) => {
    const qs = new QuestionPaperSettingReceiptsPage(sharedPage);
    await qs.openSemester(SEMESTER);
    await qs.selectPaper(first.paper);
    await qs.startNew();
    await expect(qs.setInput).toHaveValue('B');
    await expect(qs.refInput).toHaveValue(new RegExp(`/COE/${cycle.year}/\\d{3}$`));
    await expect(qs.setCountInput).toHaveValue('1');
    await expect(qs.schemeCountInput).toHaveValue('1');
    await expect(qs.usageSelect).toHaveValue('');
    await qs.cancelButton.click();
    await qs.openSemester(SEMESTER);
    await qs.expectPaperRequests(first.paper, [first]);
  });

  test('each wrong value is refused beside its field, and nothing is saved', async ({ sharedPage }) => {
    const qs = new QuestionPaperSettingReceiptsPage(sharedPage);
    const cases: { name: string; breakIt: () => Promise<void>; message: string }[] = [
      { name: 'no setter', breakIt: () => qs.setterButton.click().then(() => qs.page.getByRole('listbox').getByRole('option', { name: 'Choose…' }).click()), message: QP_REFUSALS.noSetter },
      { name: 'no set', breakIt: () => qs.setInput.fill(''), message: QP_REFUSALS.noSet },
      { name: 'no request date', breakIt: () => qs.letterDateInput.fill(''), message: QP_REFUSALS.noRequestDate },
      { name: 'due before the request', breakIt: () => qs.expectedDateInput.fill(dayBefore(temporary.letterDate)), message: QP_REFUSALS.expectedBeforeRequest },
      { name: 'received before the request', breakIt: () => qs.receivedDateInput.fill(dayBefore(temporary.letterDate)), message: QP_REFUSALS.receivedBeforeRequest },
      { name: 'used but not received', breakIt: async () => { await qs.usageSelect.selectOption({ label: 'Used' }); }, message: QP_REFUSALS.usageBeforeReceipt },
      { name: 'no sets', breakIt: () => qs.setCountInput.fill('0'), message: QP_REFUSALS.noSets },
      { name: 'zero marks', breakIt: () => qs.maxMarksInput.fill('0'), message: QP_REFUSALS.noMarks },
    ];
    await qs.openSemester(SEMESTER);
    await qs.selectPaper(temporary.paper);
    for (const c of cases) {
      await test.step(c.name, async () => {
        await qs.startNew();
        await qs.fillForm(temporary);
        await c.breakIt();
        await qs.saveButton.click();
        await qs.expectRefusal(c.message);
        await expect(qs.status).toHaveText('EDITING');
        await qs.cancelButton.click();
      });
    }
    await qs.openSemester(SEMESTER);
    await qs.expectPaperRequests(first.paper, [first]);
  });

  test('a second request for a set that already has one is refused', async ({ sharedPage }) => {
    const qs = new QuestionPaperSettingReceiptsPage(sharedPage);
    try {
      await qs.openSemester(SEMESTER);
      await qs.selectPaper(first.paper);
      await qs.startNew();
      await qs.fillForm({ ...temporary, setName: first.setName });
      await qs.saveButton.click();
      await expect(qs.errorBox).toContainText(QP_REFUSALS.duplicateSet);
      await expect(qs.status).toHaveText('EDITING');
      await qs.cancelButton.click();
      await expect(qs.errorBox).toHaveCount(0);
    } finally {
      await qs.removeIfPresent(SEMESTER, temporary.paper, temporary.setName);
    }
    await qs.openSemester(SEMESTER);
    await qs.expectPaperRequests(first.paper, [first]);
  });

  test('a second set is asked of another setter, received and kept in reserve, then deleted (after declining once)', async ({ sharedPage }) => {
    const qs = new QuestionPaperSettingReceiptsPage(sharedPage);
    const received = { ...temporary, receivedDate: temporary.expectedDate, ...TEMPORARY_QP_RECEIPT };
    try {
      await qs.openSemester(SEMESTER);
      await qs.selectPaper(temporary.paper);
      await qs.startNew();
      await qs.fillForm(temporary);
      await qs.save();
      await qs.expectCard(temporary);
      await qs.expectCard(first);
      await qs.expectPaperRequests(first.paper, [first, temporary]);

      await qs.openSemester(SEMESTER);
      await qs.selectPaper(temporary.paper);
      await qs.startEdit(temporary.setName);
      await qs.expectForm(temporary);
      await qs.receivedDateInput.fill(received.receivedDate);
      await qs.usageSelect.selectOption({ label: received.usage });
      await qs.remarksInput.fill(received.remarks);
      await qs.save();
      await qs.openSemester(SEMESTER);
      await qs.selectPaper(temporary.paper);
      await qs.expectCard(received);
      await qs.expectPaperRequests(first.paper, [first, received]);

      const cancelled = onceConfirm(qs.page, (d) => {
        expect(d.message()).toBe(`Delete the request to ${temporary.setter.name} for set ${temporary.setName}?`);
        return d.dismiss();
      });
      await qs.card(temporary.setName).getByRole('button', { name: 'Delete', exact: true }).click();
      await cancelled;
      await expect(qs.card(temporary.setName)).toHaveCount(1);

      onceConfirm(qs.page, (d) => d.accept());
      await qs.card(temporary.setName).getByRole('button', { name: 'Delete', exact: true }).click();
      await expect(qs.card(temporary.setName)).toHaveCount(0);
    } finally {
      await qs.removeIfPresent(SEMESTER, temporary.paper, temporary.setName);
    }
    await qs.openSemester(SEMESTER);
    await qs.expectPaperRequests(first.paper, [first]);
  });

  test('"Use existing" asks an earlier setter again: the new request is filled in from the earlier one and says where it comes from', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-05-R6 (DRAFT)' }, { type: 'rule', description: 'EP-05-R7 (DRAFT)' });
    const reusable = reusablePaper((await currentBatchSemester(sharedPage)) ?? 0);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(reusable === undefined, 'no paper has been set a second time yet');
    const { exam, paper, earlierExam, earlier } = reusable!;
    await ensureQpSettingPrerequisites(sharedPage, exam);
    const qs = new QuestionPaperSettingReceiptsPage(sharedPage);
    const own = qpRequestsOfSemester(exam).find((r) => r.paper.qpCode === paper.qpCode)!;
    const again = reusedQpRequest(reusable!);
    const from = cycleOfSemester(earlierExam);
    const longDate = (iso: string) => iso.split('-').reverse().join('-');
    try {
      await qs.removeIfPresent(exam, paper, again.setName);
      await qs.openSemester(exam);
      await qs.selectPaper(paper);
      await expect(qs.earlierRow(from).getByRole('cell')).toHaveText([from.name, paper.subject.code, earlier.setName, earlier.setter.name, longDate(earlier.receivedDate), earlier.usage, 'Use existing']);

      // Only filled in: Cancel closes it and nothing is saved.
      await qs.useExisting(from);
      await expect(qs.setterButton).toContainText(earlier.setter.name);
      await expect(qs.setInput, 'the next free set').toHaveValue(again.setName);
      await expect(qs.remarksInput).toHaveValue(again.remarks);
      await expect(qs.refInput, 'a new reference number, not the earlier one').not.toHaveValue(earlier.refNo);
      await expect(qs.receivedDateInput).toHaveValue('');
      await qs.cancelButton.click();
      await expect(qs.formLegend).toHaveCount(0);
      await expect(qs.card(again.setName)).toHaveCount(0);

      await qs.useExisting(from);
      await qs.fillForm(again);
      await qs.save();
      await qs.openSemester(exam);
      await qs.selectPaper(paper);
      await qs.expectCard(again);
      await expect(qs.card(again.setName)).toContainText(`${qpRequestLine(again)} · reused from ${from.name} – set ${earlier.setName}`);
      await qs.expectCard(own);
    } finally {
      await qs.removeIfPresent(exam, paper, again.setName);
    }
    await qs.openSemester(exam);
    await qs.expectPaperRequests(paper, [own]);
  });

  test('Print appointment lays out the order to the setter: reference, date, exam, subject, sets and due date', async ({ sharedPage }) => {
    const qs = new QuestionPaperSettingReceiptsPage(sharedPage);
    await qs.openSemester(SEMESTER);
    await qs.selectPaper(first.paper);
    const printed = await capturePrint(qs.page, () => qs.card(first.setName).getByRole('button', { name: 'Print appointment', exact: true }).click());
    for (const text of [
      first.refNo,
      shortDate(first.letterDate),
      first.setter.name,
      `Appointment as question paper setter for the ${cycle.name} examination.`,
      branchNameOf(first.paper.branch),
      first.paper.subject.code,
      first.paper.subject.name,
      `${first.setCount} sets, with ${first.schemeCount} scheme of valuation`,
      shortDate(first.expectedDate),
    ]) {
      expect(printed, `the order must say "${text}"`).toContain(text);
    }
  });

  test('Print all appointments lays out one order for every request listed', async ({ sharedPage }) => {
    const qs = new QuestionPaperSettingReceiptsPage(sharedPage);
    await qs.openSemester(SEMESTER);
    const printed = await capturePrint(qs.page, () => qs.printAllButton.click());
    for (const r of requests) expect(printed, `the order for ${r.paper.subject.code}`).toContain(r.refNo);
    expect(printed.split('Appointment as question paper setter for the').length - 1).toBe(requests.length);
  });

  // Last on purpose: the app refuses the save but gives the wrong reason (a known app gap, EP-05-R5), and a failure
  // stops the serial tests after it.
  test('a request under a reference number already used in the cycle is refused, and the message says so', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-05-R5' });
    const qs = new QuestionPaperSettingReceiptsPage(sharedPage);
    try {
      await qs.openSemester(SEMESTER);
      await qs.selectPaper(temporary.paper);
      await qs.startNew();
      await qs.fillForm({ ...temporary, refNo: first.refNo });
      await qs.saveButton.click();
      await expect(qs.errorBox).toBeVisible();
      await expect(qs.status).toHaveText('EDITING');
      await expect.soft(qs.errorBox).toContainText(QP_REFUSALS.duplicateRef);
      await qs.cancelButton.click();
      await expect(qs.errorBox).toHaveCount(0);
    } finally {
      await qs.removeIfPresent(SEMESTER, temporary.paper, temporary.setName);
    }
    await qs.openSemester(SEMESTER);
    await qs.expectPaperRequests(first.paper, [first]);
  });
});

// On its own, so that this app gap does not stop the tests above.
test.describe('Question Paper Setting and Receipts (EP-05), history', () => {
  test('"This subject in earlier cycles" lists only exams held before this one', async ({ sharedPage }, testInfo) => {
    testInfo.annotations.push({ type: 'rule', description: 'EP-05-R7 (DRAFT)' });
    const reusable = reusablePaper((await currentBatchSemester(sharedPage)) ?? 0);
    // eslint-disable-next-line playwright/no-skipped-test -- a real-time gate, not a disabled test
    test.skip(reusable === undefined, 'no paper has been set a second time yet');
    const { exam, earlierExam, earlier } = reusable!;
    const qs = new QuestionPaperSettingReceiptsPage(sharedPage);
    // The later exam's screen shows the earlier request, so the history has loaded when the earlier exam is opened.
    await qs.openSemester(exam);
    await qs.selectPaper(reusable!.paper);
    await expect(qs.earlierRow(cycleOfSemester(earlierExam))).toHaveCount(1);
    await qs.openSemester(earlierExam);
    const history = sharedPage.waitForResponse((r) => r.url().includes('/api/qp-setting/history'));
    await qs.selectPaper(earlier.paper);
    await history;
    await expect(qs.earlierRow(cycleOfSemester(exam)), `${cycleOfSemester(exam).name} came after ${cycleOfSemester(earlierExam).name}`).toHaveCount(0);
  });
});
