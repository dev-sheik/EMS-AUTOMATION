import { Download, Locator, Page, expect } from '@playwright/test';
import { BATCH2022, BranchCode, FIRST_LATERAL_SERIAL, INSTITUTION_CODE, LATERAL_STUDENTS, StudentData, breakOf, studentsOf, expectedRegisterNo } from '../../test-data';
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

  /** Shows one branch of a batch (2022 unless another is given). The year must already exist. */
  async show(branch: BranchCode, batch: number = BATCH2022.year): Promise<void> {
    await this.yearSelect.selectOption(String(batch));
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
    if (data.lateralFrom !== undefined) {
      await this.group('Mode of admission').getByLabel('Lateral', { exact: true }).check();
      await this.semesterAdmitted.fill(String(data.lateralFrom));
    }
  }

  /** The semester a student was admitted to: 1, or a later one for a lateral entry, transfer or rejoin. */
  get semesterAdmitted(): Locator {
    return this.page.locator('#stu-semesterAdmitted');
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
    if (data.lateralFrom !== undefined) {
      await expect(this.group('Mode of admission').getByLabel('Lateral', { exact: true })).toBeChecked();
      await expect(this.semesterAdmitted).toHaveValue(String(data.lateralFrom));
    }
  }

  /** Opens a student and sets the Status choice (and the semester it applies from), then saves. */
  async changeStatus(student: StudentData, label: 'Alive' | 'Break' | 'Discontinued', semester?: number): Promise<void> {
    await this.open();
    await this.show(student.branch, student.batch);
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

  /** True when every one of these students already holds the number the data set expects. */
  async allNumbered(students: readonly StudentData[]): Promise<boolean> {
    for (const student of students) {
      const text = (await this.row(student.admissionNo).textContent()) ?? '';
      if (!text.includes(expectedRegisterNo(student))) return false;
    }
    return true;
  }

  /** The register numbers of one mode of admission in a batch's branch: regular students from 001, lateral entry from 301. */
  private async ensureNumbersOf(students: readonly StudentData[], mode: 'Regular' | 'Lateral entry'): Promise<EnsureResult> {
    const [first] = students as readonly [StudentData];
    await this.show(first.branch, first.batch);
    await expect(this.row(first.admissionNo)).toBeVisible();
    if (await this.allNumbered(students)) return 'verified';

    const count = students.length;
    const word = mode.toLowerCase();
    const prefix = expectedRegisterNo(first).slice(0, -3);
    await this.openRegisterNumbers();
    if (mode !== 'Regular') {
      // Each mode numbers from its own range; the screen proposes the first free number of the mode chosen.
      await this.dialog.getByLabel(/^Mode of admission/).selectOption({ label: mode });
      await expect(this.dialog.getByLabel(/^Starting number/)).toHaveValue(String(FIRST_LATERAL_SERIAL));
    }
    await expect(this.dialog).toContainText(INSTITUTION_CODE);
    await expect(this.dialog).toContainText(prefix);
    await expect(this.dialog).toContainText(`${count} ${word} to number now`);
    await this.registerConfirm.check();
    await this.dialog.getByRole('button', { name: `Generate ${count} ${word} register numbers` }).click();
    await expect(this.dialog.getByRole('status')).toContainText(`Numbered ${count} students`);
    await this.closeDialog();

    for (const student of students) await expect(this.row(student.admissionNo)).toContainText(expectedRegisterNo(student));
    return 'created';
  }

  /** The register numbers of the students a batch's branch admitted to its first year. */
  async ensureRegisterNumbers(branch: BranchCode, batch: number = BATCH2022.year): Promise<EnsureResult> {
    return this.ensureNumbersOf(studentsOf(branch, batch), 'Regular');
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  /**
   * Like Subjects, the year filter offers the batches listed in Entity Setting (older app versions: only years that already
   * have students, so there the first student is loaded through the screen's own Excel import).
   */
  async ensureYear(batch: number = BATCH2022.year): Promise<EnsureResult> {
    await this.open();
    if (await this.hasYear(batch)) return 'verified';

    const opener = studentsOf('CSE', batch)[0] as StudentData;
    const file = await writeStudentImport(`students-${batch}-opener.xlsx`, batch, [opener]);
    await this.importWorkbook(file, 1);

    await this.open();
    expect(await this.hasYear(batch), `batch ${batch} should now be offered`).toBe(true);
    return 'created';
  }

  /** One student, in the batch they were admitted to (or in the batch they sit with now, when given). */
  async ensureStudent(data: StudentData, batch: number = data.batch): Promise<EnsureResult> {
    await this.show(data.branch, batch);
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

  async ensureBranchStudents(branch: BranchCode, batch: number = BATCH2022.year): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const student of studentsOf(branch, batch)) result[student.admissionNo] = await this.ensureStudent(student);
    return result;
  }

  /**
   * The batch's year, every student it admits to its first year, then register numbers for both branches. A student who has
   * since moved on to the junior batch (a rejoin) is looked up there.
   */
  async ensureAll(batch: number = BATCH2022.year): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = { [`year ${batch}`]: await this.ensureYear(batch) };
    const stayed: Record<BranchCode, StudentData[]> = { CSE: [], ECE: [] };
    for (const branch of ['CSE', 'ECE'] as const) {
      for (const student of studentsOf(branch, batch)) {
        const moved = await this.movedTo(student);
        if (moved === undefined) stayed[branch].push(student);
        result[student.admissionNo] = await this.ensureStudent(student, moved);
      }
    }
    for (const branch of ['CSE', 'ECE'] as const) result[batch === BATCH2022.year ? `register numbers ${branch}` : `${batch} register numbers ${branch}`] = await this.ensureNumbersOf(stayed[branch], 'Regular');
    return result;
  }

  /** The junior batch a student with a planned break is in by now, or undefined while they are still in their own. */
  private async movedTo(student: StudentData): Promise<number | undefined> {
    const later = breakOf(student.admissionNo)?.toBatch;
    if (later === undefined || !(await this.hasYear(later))) return undefined;
    await this.show(student.branch, later);
    return (await this.studentButton(student.name).count()) > 0 ? later : undefined;
  }

  /** Whether a student is on the list of the batch they were admitted to. */
  async has(student: StudentData): Promise<boolean> {
    await this.open();
    await this.show(student.branch, student.batch);
    return (await this.studentButton(student.name).count()) > 0;
  }

  /**
   * The lateral entry students of a batch: added when the batch starts the semester they join in (they would not be on an
   * earlier roll anyway), then numbered from the lateral entry range.
   */
  async ensureLateralEntry(batch: number): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    await this.open();
    for (const branch of ['CSE', 'ECE'] as const) {
      const students = LATERAL_STUDENTS.filter((s) => s.batch === batch && s.branch === branch);
      if (students.length === 0) continue;
      for (const student of students) result[student.admissionNo] = await this.ensureStudent(student);
      result[`${batch} lateral entry register numbers ${branch}`] = await this.ensureNumbersOf(students, 'Lateral entry');
    }
    return result;
  }
}
