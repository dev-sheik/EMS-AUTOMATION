import { Download, Locator, Page, expect } from '@playwright/test';
import { BATCH2022, BranchCode, OutcomeData, SubjectData, subjectsOf } from '../../test-data';
import { writeSubjectImport } from '../../utils/excel';
import { BasePage } from '../BasePage';
import type { EnsureResult } from './ProgrammesBranchesPage';
import { onceConfirm } from '../../utils/confirm';

const BRANCH_NAME: Record<BranchCode, string> = {
  CSE: BATCH2022.branches[0].name,
  ECE: BATCH2022.branches[1].name,
};

/** Required fields carry a "*" inside their label, so match the label with or without it. */
const required = (label: string): RegExp => new RegExp('^' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\*?$');

/** Subjects (SU-02): the subject list per academic year and branch. */
export class SubjectsPage extends BasePage {
  readonly path = '/setup/subjects';

  readonly yearSelect: Locator;
  readonly semesterFilter: Locator;
  readonly branchSelect: Locator;
  readonly newSubjectButton: Locator;
  readonly moreActions: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly cloneButton: Locator;
  readonly deleteButton: Locator;
  readonly status: Locator;
  readonly alert: Locator;

  readonly semester: Locator;
  readonly serial: Locator;
  readonly code: Locator;
  readonly name: Locator;
  readonly internalMax: Locator;
  readonly internalMin: Locator;
  readonly externalMax: Locator;
  readonly externalMin: Locator;
  readonly totalMax: Locator;
  readonly totalMin: Locator;
  readonly lecture: Locator;
  readonly tutorial: Locator;
  readonly practical: Locator;
  readonly credits: Locator;
  readonly examFee: Locator;
  readonly arrearFee: Locator;

  /** The open import dialog. */
  readonly importDialog: Locator;

  constructor(page: Page) {
    super(page);
    this.yearSelect = page.locator('#f-year');
    this.semesterFilter = page.locator('#f-sem');
    this.branchSelect = page.locator('#f-branch');
    this.newSubjectButton = page.getByRole('button', { name: 'New subject' });
    this.moreActions = page.getByRole('button', { name: 'More actions' });
    this.saveButton = page.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = page.getByRole('button', { name: 'Cancel', exact: true });
    this.cloneButton = page.getByRole('button', { name: 'Clone', exact: true });
    this.deleteButton = page.getByRole('button', { name: 'Delete', exact: true });
    this.status = page.getByRole('status');
    this.alert = page.getByRole('alert');

    this.semester = page.getByLabel(required('Semester no.'));
    this.serial = page.getByLabel(required('Serial no.'));
    this.code = page.getByLabel(required('Subject code'));
    this.name = page.getByLabel(required('Subject name'));
    this.internalMax = page.getByLabel('Maximum Internal marks', { exact: true });
    this.internalMin = page.getByLabel('Minimum Internal marks', { exact: true });
    this.externalMax = page.getByLabel('Maximum External marks', { exact: true });
    this.externalMin = page.getByLabel('Minimum External marks', { exact: true });
    this.totalMax = page.getByLabel('Maximum Total marks', { exact: true });
    this.totalMin = page.getByLabel('Minimum Total marks', { exact: true });
    this.lecture = page.getByLabel('Lecture (L)', { exact: true });
    this.tutorial = page.getByLabel('Tutorial (T)', { exact: true });
    this.practical = page.getByLabel('Practical (P)', { exact: true });
    this.credits = page.getByLabel('Credits (C)', { exact: true });
    this.examFee = page.locator('#s-examFee');
    this.arrearFee = page.locator('#s-arrearFee');

    this.importDialog = page.locator('dialog[open]');
  }

  /* ---------- navigation and filters ---------- */

  async open(): Promise<void> {
    await this.goto();
    // A page still blank has no "Loading…" either, and the dev server can take longer than 5 s to serve it.
    await expect(this.newSubjectButton).toBeVisible({ timeout: 20_000 });
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  async hasYear(year: number): Promise<boolean> {
    return (await this.yearSelect.locator(`option[value="${year}"]`).count()) > 0;
  }

  /** Shows one branch of a batch (2022 unless another is given) with every semester. The year must already exist. */
  async show(branch: BranchCode, batch: number = BATCH2022.year): Promise<void> {
    if ((await this.yearSelect.inputValue()) !== String(batch)) {
      const listed = this.page.waitForResponse((r) => r.request().method() === 'GET' && /\/api\/subjects\?/.test(r.url()));
      await this.yearSelect.selectOption(String(batch));
      await listed;
    }
    const value = await this.branchSelect.locator('option', { hasText: BRANCH_NAME[branch] }).first().getAttribute('value');
    expect(value, `branch ${BRANCH_NAME[branch]} must be in the branch list`).not.toBeNull();
    if ((await this.branchSelect.inputValue()) !== value) {
      // Choosing another branch fetches its list; wait for it so a count taken next is not of an empty, loading list.
      const listed = this.page.waitForResponse((r) => r.request().method() === 'GET' && /\/api\/subjects\?/.test(r.url()));
      await this.branchSelect.selectOption(value as string);
      await listed;
    }
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
    await this.semesterFilter.selectOption('');
  }

  subjectButton(code: string): Locator {
    return this.page.getByRole('button', { name: code, exact: true });
  }

  group(name: string): Locator {
    return this.page.getByRole('group', { name, exact: true });
  }

  /* ---------- form ---------- */

  async fillForm(data: SubjectData): Promise<void> {
    await this.semester.fill(String(data.semester));
    await this.serial.fill(String(data.serial));
    await this.code.fill(data.code);
    await this.name.fill(data.name);
    if (data.type !== 'Common') await this.group('Subject type').getByLabel(data.type, { exact: true }).check();
    if (data.category !== 'Theory') await this.group('Category').getByLabel(data.category, { exact: true }).check();

    // The total maximum follows internal + external as soon as both are typed.
    await this.internalMax.fill(String(data.internalMax));
    await this.externalMax.fill(String(data.externalMax));
    await this.internalMin.fill(String(data.internalMin));
    await this.externalMin.fill(String(data.externalMin));
    await this.totalMin.fill(String(data.totalMin));

    await this.lecture.fill(String(data.lecture));
    await this.tutorial.fill(String(data.tutorial));
    await this.practical.fill(String(data.practical));
    await this.credits.fill(String(data.credits));
    await this.examFee.fill(String(data.examFee));
    await this.arrearFee.fill(String(data.arrearFee));
  }

  async expectValues(data: SubjectData): Promise<void> {
    await expect(this.semester).toHaveValue(String(data.semester));
    await expect(this.serial).toHaveValue(String(data.serial));
    await expect(this.code).toHaveValue(data.code);
    await expect(this.name).toHaveValue(data.name);
    await expect(this.group('Subject type').getByLabel(data.type, { exact: true })).toBeChecked();
    await expect(this.group('Category').getByLabel(data.category, { exact: true })).toBeChecked();
    await expect(this.internalMax).toHaveValue(String(data.internalMax));
    await expect(this.internalMin).toHaveValue(String(data.internalMin));
    await expect(this.externalMax).toHaveValue(String(data.externalMax));
    await expect(this.externalMin).toHaveValue(String(data.externalMin));
    await expect(this.totalMax).toHaveValue(String(data.totalMax));
    await expect(this.totalMin).toHaveValue(String(data.totalMin));
    await expect(this.lecture).toHaveValue(String(data.lecture));
    await expect(this.tutorial).toHaveValue(String(data.tutorial));
    await expect(this.practical).toHaveValue(String(data.practical));
    // Laboratories carry 1.5 credits; compare as numbers so "1.5" and "1.50" both match.
    await expect.poll(async () => Number(await this.credits.inputValue())).toBe(data.credits);
    // AmountInput may show the fee with or without decimals, so compare as numbers.
    await expect.poll(async () => Number(await this.examFee.inputValue())).toBe(data.examFee);
    await expect.poll(async () => Number(await this.arrearFee.inputValue())).toBe(data.arrearFee);
  }

  async save(): Promise<void> {
    await this.saveButton.click();
    await expect(this.status, `Save failed: ${await this.alert.allTextContents()}`).toHaveText('SAVED');
  }

  /** Deletes the subject now open, accepting the confirmation. */
  async deleteSelected(): Promise<void> {
    const accepted = onceConfirm(this.page, (dialog) => dialog.accept());
    await this.deleteButton.click();
    await accepted;
  }

  /** Removes leftover clones (codes ending -COPY) of a branch, for example after a run that stopped half way. */
  async removeCopies(branch: BranchCode): Promise<void> {
    await this.show(branch);
    const copies = this.page.getByRole('button', { name: /-COPY/ });
    while ((await copies.count()) > 0) {
      const code = ((await copies.first().textContent()) ?? '').trim();
      await copies.first().click();
      await this.deleteSelected();
      await expect(this.subjectButton(code)).toHaveCount(0);
    }
  }

  /* ---------- import dialog ---------- */

  async openImportDialog(): Promise<void> {
    await this.moreActions.click();
    await this.page.getByRole('menuitem', { name: 'Import subjects from Excel' }).click();
    await expect(this.importDialog.getByText('Import subjects from Excel').first()).toBeVisible();
  }

  async chooseImportFile(file: string): Promise<void> {
    await this.importDialog.getByLabel('Excel file').setInputFiles(file);
  }

  get importSummary(): Locator {
    return this.importDialog.getByRole('status');
  }

  async closeImportDialog(): Promise<void> {
    await this.importDialog.getByRole('button', { name: /^(Cancel|Close)$/ }).last().click();
    await expect(this.importDialog).toHaveCount(0);
  }

  /** Checks the file, imports it, and closes the dialog. */
  async importWorkbook(file: string, count: number): Promise<void> {
    await this.openImportDialog();
    await this.chooseImportFile(file);
    await expect(this.importSummary).toContainText(`All ${count} rows are correct and ready to import.`);
    await this.importDialog.getByRole('button', { name: `Import ${count} subjects` }).click();
    await expect(this.importSummary).toContainText(`Imported ${count} subjects.`);
    await this.closeImportDialog();
  }

  /* ---------- course outcomes (CO1, CO2, ... with their programme outcomes and Bloom's level) ---------- */

  get addOutcomeButton(): Locator {
    return this.page.getByRole('button', { name: 'Add the next course outcome', exact: true });
  }

  get removeOutcomeButton(): Locator {
    return this.page.getByRole('button', { name: 'Remove the selected outcome', exact: true });
  }

  outcomePick(n: number): Locator {
    return this.page.getByRole('radio', { name: `Select CO${n}`, exact: true });
  }

  /** Adds one outcome after those already there. */
  async addOutcome(o: OutcomeData): Promise<void> {
    const n = (await this.shownOutcomes()).length + 1;
    await this.addOutcomeButton.click();
    await this.page.getByLabel(`PO mapping of CO${n}`, { exact: true }).fill(o.poMapping);
    await this.page.getByLabel(`BT level of CO${n}`, { exact: true }).selectOption(o.btLevel);
  }

  /** The outcomes on the form, in order (CO1 first). */
  async shownOutcomes(): Promise<OutcomeData[]> {
    const mappings = await this.page.getByLabel(/^PO mapping of CO\d+$/).evaluateAll((boxes) => boxes.map((b) => (b as HTMLInputElement).value));
    const levels = await this.page.getByLabel(/^BT level of CO\d+$/).evaluateAll((boxes) => boxes.map((b) => (b as HTMLSelectElement).value));
    return mappings.map((poMapping, i) => ({ poMapping, btLevel: levels[i] ?? '' }));
  }

  /* ---------- migration to another year / course ---------- */

  /** Opens "Subjects migration" for the branch on screen; every subject starts as Yes with its own code. */
  async openMigration(): Promise<void> {
    await this.moreActions.click();
    await this.page.getByRole('menuitem', { name: 'Migrate subjects to another year / course' }).click();
    await expect(this.importDialog.getByText('Subjects migration')).toBeVisible();
    await expect(this.importDialog.getByText('Loading…')).toHaveCount(0);
  }

  /** Chooses where the subjects go. */
  async migrateTo(branch: BranchCode, batch: number): Promise<void> {
    const course = this.importDialog.getByLabel('Migrate to course', { exact: true });
    await this.importDialog.getByLabel('Migrate to year', { exact: true }).fill(String(batch));
    await course.selectOption((await course.locator('option', { hasText: BRANCH_NAME[branch] }).first().getAttribute('value')) as string);
  }

  migrateSwitch(code: string): Locator {
    return this.importDialog.getByRole('switch', { name: `Migrate ${code}`, exact: true });
  }

  newCodeBox(code: string): Locator {
    return this.importDialog.getByLabel(`New code for ${code}`, { exact: true });
  }

  /** The row of a subject in the dialog, with the problem written under its new code. */
  migrationRow(code: string): Locator {
    return this.importDialog.getByRole('row').filter({ has: this.page.getByLabel(`New code for ${code}`, { exact: true }) });
  }

  get migrateButton(): Locator {
    return this.importDialog.getByRole('button', { name: /^Migrate \d+ subjects?$/ });
  }

  /* ---------- export ---------- */

  async exportAllBranches(): Promise<Download> {
    await this.moreActions.click();
    const download = this.page.waitForEvent('download');
    await this.page.getByRole('menuitem', { name: 'Export all branches to Excel' }).click();
    return download;
  }

  async exportBranch(): Promise<Download> {
    await this.moreActions.click();
    const download = this.page.waitForEvent('download');
    await this.page.getByRole('menuitem', { name: 'Export this branch to Excel' }).click();
    return download;
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * The year filter offers the batches listed in Entity Setting (older app versions: only years that already have
   * subjects, so there the first subject is loaded through the screen's own Excel import). Everything else uses the form.
   */
  async ensureYear(batch: number = BATCH2022.year): Promise<EnsureResult> {
    await this.open();
    if (await this.hasYear(batch)) return 'verified';

    const opener = subjectsOf('CSE')[0] as SubjectData;
    const file = await writeSubjectImport(`subjects-${batch}-opener.xlsx`, batch, [opener]);
    await this.importWorkbook(file, 1);

    await this.open();
    expect(await this.hasYear(batch), `batch ${batch} should now be offered`).toBe(true);
    return 'created';
  }

  async ensureSubject(data: SubjectData): Promise<EnsureResult> {
    await this.show(data.branch);
    const existing = this.subjectButton(data.code);
    if ((await existing.count()) > 0) {
      await existing.click();
      await this.expectValues(data);
      return 'verified';
    }

    await this.newSubjectButton.click();
    await expect(this.semester).toBeVisible();
    await this.fillForm(data);
    await this.save();
    await expect(this.subjectButton(data.code)).toBeVisible();
    await this.expectValues(data);
    return 'created';
  }

  /**
   * Every subject of one branch's 8-semester curriculum. The ones that are missing are loaded together through the
   * screen's own Excel import (about 50 per branch: one by one through the form would take most of an hour at human
   * speed; the form itself is covered by the add / edit / delete tests). Then every subject, old or new, is opened
   * on the form and its values checked.
   */
  async ensureBranchSubjects(branch: BranchCode, batch: number = BATCH2022.year): Promise<Record<string, EnsureResult>> {
    const subjects = subjectsOf(branch);
    await this.open();
    await this.show(branch, batch);

    // If a subject were wrongly counted as missing, the import's own check would refuse it as a duplicate, so no
    // subject can be loaded twice.
    const missing: SubjectData[] = [];
    for (const subject of subjects) if ((await this.subjectButton(subject.code).count()) === 0) missing.push(subject);
    if (missing.length > 0) {
      const file = await writeSubjectImport(`subjects-${batch}-${branch}.xlsx`, batch, missing);
      await this.importWorkbook(file, missing.length);
      await this.open();
      await this.show(branch, batch);
    }

    const result: Record<string, EnsureResult> = {};
    for (const subject of subjects) {
      await this.subjectButton(subject.code).click();
      await this.expectValues(subject);
      result[batch === BATCH2022.year ? subject.code : `${batch} ${subject.code}`] = missing.includes(subject) ? 'created' : 'verified';
    }
    return result;
  }

  /** Programmes first (needs the branches), then the batch's year, then every subject of its curriculum. */
  async ensureAll(batch: number = BATCH2022.year): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = { [`year ${batch}`]: await this.ensureYear(batch) };
    for (const branch of ['CSE', 'ECE'] as const) Object.assign(result, await this.ensureBranchSubjects(branch, batch));
    return result;
  }
}
