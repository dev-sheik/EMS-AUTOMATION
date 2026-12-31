import { Locator, Page, expect } from '@playwright/test';
import { ExamCycleData, StaffData, cycleOfSemester, cycleOptionLabel, shortDate } from '../../test-data';
import {
  QP_USAGE_VALUE,
  QpPaperData,
  QpRequestData,
  qpPapersOfSemester,
  qpRequestLine,
  qpRequestsOfSemester,
} from '../../test-data/exam-preparation/qp-setting.data';
import { onceConfirm } from '../../utils/confirm';
import { BasePage } from '../BasePage';
import type { EnsureResult } from '../setup/ProgrammesBranchesPage';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Question Paper Setting & Receipts (EP-05): for each question paper of an exam cycle (the subjects on its nominal roll,
 * with their Q.P. codes), the requests to setters: who sets which set, when it was asked for, due and received, and
 * whether it was used. Papers are listed on the left; the selected paper's requests and the request form on the right.
 */
export class QuestionPaperSettingReceiptsPage extends BasePage {
  readonly path = '/exam-preparation/qp-setting-receipts';

  readonly cycleSelect: Locator;
  readonly branchSelect: Locator;
  readonly pendingBox: Locator;

  readonly papers: Locator;
  readonly requests: Locator;
  readonly printAllButton: Locator;
  readonly newButton: Locator;

  /** The SAVED / EDITING pill (the "Used" badge of a request is a status too, so it is told apart by its text). */
  readonly status: Locator;
  /** The box of refusals that belong to no field ("That could not be done."). */
  readonly errorBox: Locator;

  // The request form.
  readonly formLegend: Locator;
  readonly departmentSelect: Locator;
  readonly setterButton: Locator;
  readonly setterProfile: Locator;
  readonly setInput: Locator;
  readonly refInput: Locator;
  readonly letterDateInput: Locator;
  readonly expectedDateInput: Locator;
  readonly maxMarksInput: Locator;
  readonly setCountInput: Locator;
  readonly schemeCountInput: Locator;
  readonly translationBox: Locator;
  readonly receivedDateInput: Locator;
  readonly usageSelect: Locator;
  readonly remarksInput: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;

  constructor(page: Page) {
    super(page);
    this.cycleSelect = page.locator('#qs-cycle');
    this.branchSelect = page.locator('#qs-branch');
    this.pendingBox = page.getByRole('checkbox', { name: 'Only papers not yet received' });

    this.papers = page.getByRole('region', { name: 'Papers', exact: true });
    this.requests = page.getByRole('region', { name: 'Requests', exact: true });
    this.printAllButton = page.getByRole('button', { name: /^Print all appointments/ });
    this.newButton = page.getByRole('button', { name: 'New setting', exact: true });

    this.status = page.getByRole('status').filter({ hasText: /^(SAVED|EDITING)$/ });
    this.errorBox = page.getByRole('alert').filter({ hasText: 'That could not be done.' });

    this.formLegend = this.requests.locator('legend');
    this.departmentSelect = page.locator('#qs-department');
    this.setterButton = page.locator('#qs-setter');
    this.setterProfile = page.getByLabel('Setter profile', { exact: true });
    this.setInput = page.locator('#qs-set');
    this.refInput = page.locator('#qs-ref');
    this.letterDateInput = page.locator('#qs-letter');
    this.expectedDateInput = page.locator('#qs-expected');
    this.maxMarksInput = page.locator('#qs-max');
    this.setCountInput = page.locator('#qs-sets');
    this.schemeCountInput = page.locator('#qs-schemes');
    this.translationBox = page.getByRole('checkbox', { name: 'Translation needed' });
    this.receivedDateInput = page.locator('#qs-received');
    this.usageSelect = page.locator('#qs-usage');
    this.remarksInput = page.locator('#qs-remarks');
    this.saveButton = this.requests.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = this.requests.getByRole('button', { name: 'Cancel', exact: true });
  }

  /* ---------- navigation ---------- */

  async open(): Promise<void> {
    const screen = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/qp-setting/screen'));
    await this.goto();
    await screen;
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  /** The value of a cycle's option (its label gains " (current)" while it is the current cycle). */
  async cycleValue(cycle: ExamCycleData): Promise<string> {
    const option = this.cycleSelect.locator('option', { hasText: new RegExp(`^${escape(cycleOptionLabel(cycle))}( \\(current\\))?$`) });
    await expect(option, `cycle ${cycle.name} must be offered`).toHaveCount(1);
    return (await option.getAttribute('value')) as string;
  }

  /** Chooses the exam cycle (one more call when it is not the one the screen opened on). */
  async showCycle(cycle: ExamCycleData): Promise<void> {
    const value = await this.cycleValue(cycle);
    if ((await this.cycleSelect.inputValue()) !== value) {
      const loaded = this.page.waitForResponse((r) => r.request().method() === 'GET' && /\/api\/qp-setting\?/.test(r.url()));
      await this.cycleSelect.selectOption(value);
      await loaded;
    }
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  async openSemester(semesterNo: number): Promise<void> {
    await this.open();
    await this.showCycle(cycleOfSemester(semesterNo));
  }

  /* ---------- papers ---------- */

  get paperRows(): Locator {
    return this.papers.getByRole('row').filter({ has: this.page.getByRole('cell') });
  }

  paperRow(qpCode: string): Locator {
    return this.papers.getByRole('row').filter({ has: this.page.getByRole('cell', { name: qpCode, exact: true }) });
  }

  /** Picks a paper in the list; its requests show on the right. */
  async selectPaper(paper: QpPaperData): Promise<void> {
    const row = this.paperRow(paper.qpCode);
    if ((await row.getAttribute('aria-selected')) !== 'true') await row.click();
    await expect(row).toHaveAttribute('aria-selected', 'true');
    await expect(this.requests).toContainText(`Setting · ${paper.subject.code}`);
  }

  /** A paper's line: Q.P. code, "code · name", and with no request yet an empty setter and no sets. */
  async expectPaper(paper: QpPaperData): Promise<void> {
    const cells = this.paperRow(paper.qpCode).getByRole('cell');
    await expect(cells.nth(1)).toHaveText(paper.qpCode);
    await expect(cells.nth(2)).toHaveText(`${paper.subject.code} · ${paper.subject.name}`);
  }

  /** The line of a paper with exactly the given requests: setters, sets, schemes, and the first request's dates. */
  async expectPaperRequests(paper: QpPaperData, requests: QpRequestData[]): Promise<void> {
    await this.expectPaper(paper);
    const cells = this.paperRow(paper.qpCode).getByRole('cell');
    const first = requests[0];
    await expect(cells.nth(3)).toHaveText([...new Set(requests.map((r) => r.setter.name))].join(', '));
    await expect(cells.nth(4)).toHaveText(String(requests.length));
    await expect(cells.nth(5)).toHaveText(String(requests.reduce((n, r) => n + r.schemeCount, 0)));
    await expect(cells.nth(6)).toHaveText(first ? shortDate(first.letterDate) : '');
    await expect(cells.nth(7)).toHaveText(first?.expectedDate ? shortDate(first.expectedDate) : '');
    const received = requests.filter((r) => r.receivedDate !== '');
    const latest = received.map((r) => r.receivedDate).sort().at(-1);
    const rec = requests.length === 0 ? '' : received.length === requests.length ? shortDate(latest as string) : `${received.length} of ${requests.length}`;
    await expect(cells.nth(8)).toHaveText(rec);
  }

  /* ---------- requests of the selected paper ---------- */

  /** The card of one set's request. */
  card(setName: string): Locator {
    return this.requests.locator('div.rounded').filter({ has: this.page.getByText(`Set ${setName}`, { exact: true }) });
  }

  /** A request's card: set, setter, reference number, the dates line, remarks and the Used / Not used badge. */
  async expectCard(r: QpRequestData): Promise<void> {
    const card = this.card(r.setName);
    await expect(card).toHaveCount(1);
    await expect(card).toContainText(r.setter.name);
    await expect(card).toContainText(r.refNo);
    await expect(card).toContainText(qpRequestLine(r));
    if (r.remarks) await expect(card).toContainText(r.remarks);
    const badge = card.getByRole('status');
    if (r.usage === 'Not decided') await expect(badge).toHaveCount(0);
    else await expect(badge).toHaveText(r.usage);
  }

  /** The earlier requests for the selected paper's subject, one line per request, under "This subject in earlier cycles". */
  get earlierRows(): Locator {
    const section = this.requests.getByRole('heading', { name: 'This subject in earlier cycles', exact: true }).locator('xpath=..');
    return section.getByRole('row').filter({ has: this.page.getByRole('cell') });
  }

  earlierRow(cycle: ExamCycleData): Locator {
    return this.earlierRows.filter({ has: this.page.getByRole('cell', { name: cycle.name, exact: true }) });
  }

  /** "Use existing" on an earlier request: opens a new request filled in from it. */
  async useExisting(cycle: ExamCycleData): Promise<void> {
    await this.earlierRow(cycle).getByRole('button', { name: 'Use existing', exact: true }).click();
    await expect(this.formLegend).toHaveText('New setting');
    await expect(this.status).toHaveText('EDITING');
  }

  /* ---------- the form ---------- */

  async startNew(): Promise<void> {
    await this.newButton.click();
    await expect(this.formLegend).toHaveText('New setting');
    await expect(this.status).toHaveText('EDITING');
  }

  async startEdit(setName: string): Promise<void> {
    await this.card(setName).getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(this.formLegend).toHaveText('Edit setting');
  }

  setterOption(name: string): Locator {
    return this.page.getByRole('listbox').getByRole('option', { name: new RegExp(`^${escape(name)}`) });
  }

  /** Opens the setter list (showing every department) and picks one. */
  async chooseSetter(setter: StaffData): Promise<void> {
    await this.departmentSelect.selectOption({ label: 'All' });
    await this.setterButton.click();
    await this.setterOption(setter.name).click();
    await expect(this.setterButton).toContainText(setter.name);
  }

  async fillForm(r: QpRequestData): Promise<void> {
    await this.chooseSetter(r.setter);
    await this.setInput.fill(r.setName);
    await this.refInput.fill(r.refNo);
    await this.letterDateInput.fill(r.letterDate);
    await this.expectedDateInput.fill(r.expectedDate);
    await this.maxMarksInput.fill(String(r.maxMarks));
    await this.setCountInput.fill(String(r.setCount));
    await this.schemeCountInput.fill(String(r.schemeCount));
    await this.translationBox.setChecked(r.translation);
    await this.receivedDateInput.fill(r.receivedDate);
    await this.usageSelect.selectOption({ value: QP_USAGE_VALUE[r.usage] });
    await this.remarksInput.fill(r.remarks);
  }

  async expectForm(r: QpRequestData): Promise<void> {
    await expect(this.setterButton).toContainText(r.setter.name);
    await expect(this.setInput).toHaveValue(r.setName);
    await expect(this.refInput).toHaveValue(r.refNo);
    await expect(this.letterDateInput).toHaveValue(r.letterDate);
    await expect(this.expectedDateInput).toHaveValue(r.expectedDate);
    await expect(this.maxMarksInput).toHaveValue(String(r.maxMarks));
    await expect(this.setCountInput).toHaveValue(String(r.setCount));
    await expect(this.schemeCountInput).toHaveValue(String(r.schemeCount));
    if (r.translation) await expect(this.translationBox).toBeChecked();
    else await expect(this.translationBox).not.toBeChecked();
    await expect(this.receivedDateInput).toHaveValue(r.receivedDate);
    await expect(this.usageSelect).toHaveValue(QP_USAGE_VALUE[r.usage]);
    await expect(this.remarksInput).toHaveValue(r.remarks);
  }

  async save(): Promise<void> {
    await this.saveButton.click();
    await expect(this.status, `Save failed: ${await this.page.getByRole('alert').allTextContents()}`).toHaveText('SAVED');
  }

  /** Deletes one set's request of a paper if it is there (clean-up of the temporary request). */
  async removeIfPresent(semesterNo: number, paper: QpPaperData, setName: string): Promise<void> {
    await this.openSemester(semesterNo);
    await this.selectPaper(paper);
    if ((await this.card(setName).count()) === 0) return;
    onceConfirm(this.page, (d) => d.accept());
    await this.card(setName).getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(this.card(setName)).toHaveCount(0);
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * Every written paper of a semester's exam has its request to the setter, received and used. Requests already there
   * are only checked (a different value fails the check: nothing is overwritten); missing ones are made through the
   * form and saved, then everything is checked again after a fresh visit.
   */
  async ensureSemester(semesterNo: number): Promise<Record<string, EnsureResult>> {
    const papers = qpPapersOfSemester(semesterNo);
    const requests = qpRequestsOfSemester(semesterNo);
    await this.openSemester(semesterNo);
    await expect(this.paperRows).toHaveCount(papers.length);

    const result: Record<string, EnsureResult> = {};
    for (const r of requests) {
      await this.selectPaper(r.paper);
      if ((await this.card(r.setName).count()) === 0) {
        await this.startNew();
        await this.fillForm(r);
        await this.save();
        result[r.paper.qpCode] = 'created';
      } else {
        result[r.paper.qpCode] = 'verified';
      }
      await this.expectCard(r);
    }
    if (Object.values(result).includes('created')) await this.openSemester(semesterNo);
    await expect(this.paperRows).toHaveCount(papers.length);
    for (const r of requests) await this.expectPaperRequests(r.paper, [r]);
    return result;
  }
}
