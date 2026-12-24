import { Download, Locator, Page, expect } from '@playwright/test';
import { BATCH2022, BranchCode, INSTITUTION_CODE, StudentData, STUDENTS, studentsOf, expectedRegisterNo } from '../../test-data';
import { writeStudentImport } from '../../utils/excel';
import { BasePage } from '../BasePage';
import type { EnsureResult } from './ProgrammesBranchesPage';
import { onceConfirm } from '../../utils/confirm';

const BRANCH_NAME: Record<BranchCode, string> = {
  CSE: BATCH2022.branches[0].name,
  ECE: BATCH2022.branches[1].name,
};

/** Students (SU-03): the student list per academic year and branch. */
export class StudentsPage extends BasePage {
  readonly path = '/setup/students';

  readonly yearSelect: Locator;
  readonly statusFilter: Locator;
  readonly branchSelect: Locator;
  readonly searchBox: Locator;
  readonly newStudentButton: Locator;
  readonly moreActions: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly deleteButton: Locator;
  readonly status: Locator;
  readonly alert: Locator;

  readonly name: Locator;
  readonly initial: Locator;
  readonly dateOfBirth: Locator;
  readonly admissionNo: Locator;
  readonly admissionDate: Locator;
  readonly rollNo: Locator;
  readonly section: Locator;
  readonly registerNo: Locator;
  readonly guardianName: Locator;
  readonly guardianRelation: Locator;
  readonly phone: Locator;
  readonly email: Locator;
  readonly aadhaar: Locator;

  /** Whichever dialog (import, register numbers) is open. */
  readonly dialog: Locator;

  constructor(page: Page) {
    super(page);
    this.yearSelect = page.locator('#f-year');
    this.statusFilter = page.locator('#f-status');
    this.branchSelect = page.locator('#f-branch');
    this.searchBox = page.getByRole('searchbox', { name: 'Search students by name, admission number or register number' });
    this.newStudentButton = page.getByRole('button', { name: 'New student' });
    this.moreActions = page.getByRole('button', { name: 'More actions' });
    this.saveButton = page.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = page.getByRole('button', { name: 'Cancel', exact: true });
    this.deleteButton = page.getByRole('button', { name: 'Delete', exact: true });
    this.status = page.getByRole('status');
    this.alert = page.getByRole('alert');

    this.name = page.getByLabel('Full name', { exact: true });
    this.initial = page.getByLabel('Initial', { exact: true });
    this.dateOfBirth = page.getByLabel('Date of birth', { exact: true });
    this.admissionNo = page.getByLabel('Admission no.', { exact: true });
    this.admissionDate = page.getByLabel('Admission date', { exact: true });
    this.rollNo = page.getByLabel('Roll number', { exact: true });
    this.section = page.getByLabel('Section', { exact: true });
    this.registerNo = page.getByLabel('Register number', { exact: true });
    this.guardianName = page.getByLabel('Parent / guardian name', { exact: true });
    this.guardianRelation = page.getByLabel('Parent relation (Father / Mother / Guardian)', { exact: true });
    this.phone = page.getByLabel('Phone number', { exact: true });
    this.email = page.getByLabel('Email address', { exact: true });
    this.aadhaar = page.getByLabel('Aadhaar number', { exact: true });

    this.dialog = page.locator('dialog[open]');
  }

  /* ---------- navigation and filters ---------- */

  async open(): Promise<void> {
    await this.goto();
    // A page still blank has no "Loading…" either, and the dev server can take longer than 5 s to serve it.
    await expect(this.newStudentButton).toBeVisible({ timeout: 20_000 });
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  async hasYear(year: number): Promise<boolean> {
    return (await this.yearSelect.locator(`option[value="${year}"]`).count()) > 0;
  }

  /** Shows one branch of batch 2022. The year must already exist. */
  async show(branch: BranchCode): Promise<void> {
    await this.yearSelect.selectOption(String(BATCH2022.year));
    const value = await this.branchSelect.locator('option', { hasText: BRANCH_NAME[branch] }).first().getAttribute('value');
    expect(value, `branch ${BRANCH_NAME[branch]} must be in the branch list`).not.toBeNull();
    await this.branchSelect.selectOption(value as string);
    await this.statusFilter.selectOption('');
    await this.searchBox.fill('');
    // The list is empty while it loads: a student looked up now would seem to be missing and be added again.
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  /** The student's row in the list. */
  row(admissionNo: string): Locator {
    return this.page.getByRole('row').filter({ hasText: admissionNo });
  }

  studentButton(name: string): Locator {
    return this.page.getByRole('button', { name, exact: true });
  }

  private group(name: string): Locator {
    return this.page.getByRole('group', { name, exact: true });
  }

  /* ---------- form ---------- */

  async fillForm(data: StudentData): Promise<void> {
    await this.name.fill(data.name);
    await this.initial.fill(data.initial);
    await this.group('Gender').getByLabel(data.gender, { exact: true }).check();
    await this.dateOfBirth.fill(data.dateOfBirth);
    await this.admissionNo.fill(data.admissionNo);
    await this.admissionDate.fill(data.admissionDate);
    await this.rollNo.fill(data.rollNo);
    await this.section.fill(data.section);
    await this.guardianName.fill(data.guardianName);
    await this.guardianRelation.fill(data.guardianRelation);
    await this.phone.fill(data.phone);
    await this.email.fill(data.email);
  }

  async expectValues(data: StudentData): Promise<void> {
    await expect(this.name).toHaveValue(data.name);
    await expect(this.initial).toHaveValue(data.initial);
    await expect(this.group('Gender').getByLabel(data.gender, { exact: true })).toBeChecked();
    await expect(this.dateOfBirth).toHaveValue(data.dateOfBirth);
    await expect(this.admissionNo).toHaveValue(data.admissionNo);
    await expect(this.admissionDate).toHaveValue(data.admissionDate);
    await expect(this.rollNo).toHaveValue(data.rollNo);
    await expect(this.section).toHaveValue(data.section);
    await expect(this.guardianName).toHaveValue(data.guardianName);
    await expect(this.guardianRelation).toHaveValue(data.guardianRelation);
    await expect(this.phone).toHaveValue(data.phone);
    await expect(this.email).toHaveValue(data.email);
  }

  /** Opens a batch-2022 student and sets the Status choice (and the semester it applies from), then saves. */
  async changeStatus(student: StudentData, label: 'Alive' | 'Break' | 'Discontinued', semester?: number): Promise<void> {
    await this.open();
    await this.show(student.branch);
    await this.studentButton(student.name).click();
    await expect(this.name).toHaveValue(student.name);
    await this.group('Status').getByLabel(label, { exact: true }).check();
    if (semester !== undefined) await this.page.locator('#stu-statusSemester').fill(String(semester));
    await this.save();
  }

  async save(): Promise<void> {
    await this.saveButton.click();
    await expect(this.status, `Save failed: ${await this.alert.allTextContents()}`).toHaveText('SAVED');
  }

  async deleteSelected(): Promise<void> {
    const accepted = onceConfirm(this.page, (dialog) => dialog.accept());
    await this.deleteButton.click();
    await accepted;
  }

  /* ---------- import dialog ---------- */

  async openImportDialog(): Promise<void> {
    await this.moreActions.click();
    await this.page.getByRole('menuitem', { name: 'Import students from Excel' }).click();
    await expect(this.dialog.getByText('Import students from Excel').first()).toBeVisible();
  }

  async chooseImportFile(file: string): Promise<void> {
    await this.dialog.getByLabel('Excel file').setInputFiles(file);
  }

  get importSummary(): Locator {
    return this.dialog.getByRole('status');
  }

  async closeDialog(): Promise<void> {
    await this.dialog.getByRole('button', { name: /^(Cancel|Close)$/ }).last().click();
    await expect(this.dialog).toHaveCount(0);
  }

  async importWorkbook(file: string, count: number): Promise<void> {
    await this.openImportDialog();
    await this.chooseImportFile(file);
    await expect(this.importSummary).toContainText(`All ${count} rows are correct and ready to import.`);
    await this.dialog.getByRole('button', { name: `Import ${count} students` }).click();
    await expect(this.importSummary).toContainText(`Imported ${count} students.`);
    await this.closeDialog();
  }

  /* ---------- export ---------- */

  async exportBranch(): Promise<Download> {
    await this.moreActions.click();
    const download = this.page.waitForEvent('download');
    await this.page.getByRole('menuitem', { name: 'Export this branch to Excel' }).click();
    return download;
  }

  /* ---------- register numbers ---------- */

  async openRegisterNumbers(): Promise<void> {
    await this.moreActions.click();
    await this.page.getByRole('menuitem', { name: 'Register numbers' }).click();
    await expect(this.dialog.getByText(/^Register numbers · /)).toBeVisible();
  }

  get registerConfirm(): Locator {
    return this.dialog.getByRole('checkbox');
  }

  /** True when every student of the branch already holds the number the data set expects. */
  async allNumbered(branch: BranchCode): Promise<boolean> {
    for (const student of studentsOf(branch)) {
      const text = (await this.row(student.admissionNo).textContent()) ?? '';
      if (!text.includes(expectedRegisterNo(student))) return false;
    }
    return true;
  }

  async ensureRegisterNumbers(branch: BranchCode): Promise<EnsureResult> {
    await this.show(branch);
    await expect(this.row(studentsOf(branch)[0]!.admissionNo)).toBeVisible();
    if (await this.allNumbered(branch)) return 'verified';

    const count = studentsOf(branch).length;
    const prefix = expectedRegisterNo(studentsOf(branch)[0]!).slice(0, -3);
    await this.openRegisterNumbers();
    await expect(this.dialog).toContainText(INSTITUTION_CODE);
    await expect(this.dialog).toContainText(prefix);
    await expect(this.dialog).toContainText(`${count} regular to number now`);
    await this.registerConfirm.check();
    await this.dialog.getByRole('button', { name: `Generate ${count} regular register numbers` }).click();
    await expect(this.dialog.getByRole('status')).toContainText(`Numbered ${count} students`);
    await this.closeDialog();

    for (const student of studentsOf(branch)) {
      await expect(this.row(student.admissionNo)).toContainText(expectedRegisterNo(student));
    }
    return 'created';
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * Like Subjects, the year filter only offers years that already have students, so batch 2022 cannot be started from
   * the form on an empty system. The first student is loaded through the screen's own Excel import.
   */
  async ensureYear(): Promise<EnsureResult> {
    await this.open();
    if (await this.hasYear(BATCH2022.year)) return 'verified';

    const opener = studentsOf('CSE')[0] as StudentData;
    const file = await writeStudentImport(`students-${BATCH2022.year}-opener.xlsx`, BATCH2022.year, [opener]);
    await this.importWorkbook(file, 1);

    await this.open();
    expect(await this.hasYear(BATCH2022.year), `batch ${BATCH2022.year} should now be offered`).toBe(true);
    return 'created';
  }

  async ensureStudent(data: StudentData): Promise<EnsureResult> {
    await this.show(data.branch);
    const existing = this.studentButton(data.name);
    if ((await existing.count()) > 0) {
      await existing.click();
      await this.expectValues(data);
      return 'verified';
    }

    await this.newStudentButton.click();
    await expect(this.name).toBeVisible();
    await this.fillForm(data);
    await this.save();
    await expect(this.studentButton(data.name)).toBeVisible();
    await this.expectValues(data);
    return 'created';
  }

  async ensureBranchStudents(branch: BranchCode): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const student of studentsOf(branch)) result[student.admissionNo] = await this.ensureStudent(student);
    return result;
  }

  /** Year 2022, every student, then register numbers for both branches. */
  async ensureAll(): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = { [`year ${BATCH2022.year}`]: await this.ensureYear() };
    for (const student of STUDENTS) result[student.admissionNo] = await this.ensureStudent(student);
    for (const branch of ['CSE', 'ECE'] as const) result[`register numbers ${branch}`] = await this.ensureRegisterNumbers(branch);
    return result;
  }
}
