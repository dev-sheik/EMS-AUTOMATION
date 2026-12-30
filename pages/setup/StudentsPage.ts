import { Download, Locator, Page, expect } from '@playwright/test';
import { BATCH2022, BranchCode, FIRST_LATERAL_SERIAL, INSTITUTION_CODE, LATERAL_STUDENTS, MOVING_STUDENT, StudentData, breakOf, isSampled, studentsOf, expectedRegisterNo } from '../../test-data';
import { writeStudentImport } from '../../utils/excel';
import type { PictureFile } from '../../utils/picture';
import { readRows } from '../../utils/table';
import { BasePage } from '../BasePage';
import type { EnsureResult } from './ProgrammesBranchesPage';
import { onceConfirm } from '../../utils/confirm';

/** The date and gender as the list prints them: dd-mm-yyyy, M or F. */
const listedDate = (iso: string): string => iso.split('-').reverse().join('-');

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

  /** The photo beside the bio data, and the buttons under it (not there for a user who may only read). */
  readonly photo: Locator;
  readonly photoBox: Locator;
  readonly uploadPhotoButton: Locator;
  readonly changePhotoButton: Locator;
  readonly removePhotoButton: Locator;
  private readonly photoFile: Locator;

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

    this.photoBox = page.getByRole('figure');
    this.photo = page.getByRole('img', { name: 'Student photo', exact: true });
    this.uploadPhotoButton = this.photoBox.getByRole('button', { name: 'Upload photo', exact: true });
    this.changePhotoButton = this.photoBox.getByRole('button', { name: 'Change', exact: true });
    this.removePhotoButton = this.photoBox.getByRole('button', { name: 'Remove', exact: true });
    this.photoFile = page.getByLabel('Choose student photo', { exact: true });

    this.dialog = page.locator('dialog[open]');
  }

  /* ---------- navigation and filters ---------- */

  async open(): Promise<void> {
    await this.goto();
    // A page still blank has no "Loading…" either, and the dev server can take longer than 5 s to serve it.
    await expect(this.newStudentButton).toBeVisible({ timeout: 20_000 });
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  /** Opens the screen as a user who may only read it: there is no "New student" button to wait for. */
  async openToRead(): Promise<void> {
    const loaded = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/students'));
    await this.goto();
    await loaded;
    await expect(this.branchSelect).toBeVisible();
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

  private get listRows(): Locator {
    return this.page.locator('table').first().locator('tbody > tr');
  }

  /** The list on screen shows each of these students with their own name, date of birth and gender; read in one go. */
  async expectListed(students: readonly StudentData[]): Promise<void> {
    await expect
      .poll(async () => {
        const listed = new Map((await readRows(this.listRows)).map((r) => [r.cells[1], r.cells]));
        return students.map((s) => {
          const cells = listed.get(s.admissionNo);
          return cells ? [cells[1], cells[2], cells[3], cells[4]] : [s.admissionNo, 'not listed'];
        });
      })
      .toEqual(students.map((s) => [s.admissionNo, s.name, listedDate(s.dateOfBirth), s.gender === 'Male' ? 'M' : 'F']));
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
    if (data.details) {
      const d = data.details;
      await this.page.locator('#stu-bloodGroup').selectOption(d.bloodGroup);
      for (const [label, value] of this.textDetails(data)) await this.page.getByLabel(label, { exact: true }).fill(value);
      await this.group('Medium in HSC').getByLabel(d.medium, { exact: true }).check();
      await this.group('Boarding status').getByLabel(d.boardingStatus, { exact: true }).check();
      await this.group('Admission quota').getByLabel(d.admissionQuota, { exact: true }).check();
    }
    if (data.lateralFrom !== undefined) {
      await this.group('Mode of admission').getByLabel('Lateral', { exact: true }).check();
      await this.semesterAdmitted.fill(String(data.lateralFrom));
    }
  }

  /** The address and nationality boxes of a student of a full class, by label. */
  private textDetails({ details: d }: StudentData): [string, string][] {
    if (!d) return [];
    return [
      ['Nationality', d.nationality], ['Door number and street', d.doorNoStreet], ['Town / taluk', d.townTaluk], ['City / district', d.cityDistrict],
      ['State', d.state], ['Country', d.country], ['PIN code', d.pinCode],
    ];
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
    if (data.details) {
      const d = data.details;
      await expect(this.page.locator('#stu-bloodGroup')).toHaveValue(d.bloodGroup);
      for (const [label, value] of this.textDetails(data)) await expect(this.page.getByLabel(label, { exact: true })).toHaveValue(value);
      await expect(this.group('Medium in HSC').getByLabel(d.medium, { exact: true })).toBeChecked();
      await expect(this.group('Boarding status').getByLabel(d.boardingStatus, { exact: true })).toBeChecked();
      await expect(this.group('Admission quota').getByLabel(d.admissionQuota, { exact: true })).toBeChecked();
    }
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

  /** Deletes a throw-away student if there; used to clean up after tests, whatever happened in them. */
  async removeIfPresent(student: StudentData): Promise<void> {
    await this.open();
    await this.show(student.branch, student.batch);
    if ((await this.row(student.admissionNo).count()) === 0) return;
    await this.row(student.admissionNo).getByRole('button').first().click();
    await expect(this.admissionNo).toHaveValue(student.admissionNo);
    await this.deleteSelected();
    await expect(this.row(student.admissionNo)).toHaveCount(0);
  }

  /** A text box of the form by the name the app gives the field, e.g. "guardianName". */
  field(key: string): Locator {
    return this.page.locator(`#stu-${key}`);
  }

  /* ---------- photo ---------- */

  /** Picks a photo for a student not saved yet: it is only shown, and goes to the server with the first save. */
  async choosePhoto(file: PictureFile): Promise<void> {
    await this.photoFile.setInputFiles(file);
  }

  /** Picks a photo for a saved student, which saves it at once. Returns how many bytes the server was sent. */
  async uploadPhoto(file: PictureFile): Promise<number> {
    const saved = this.page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith('/photo'));
    await this.choosePhoto(file);
    const response = await saved;
    expect(response.status(), 'the photo is saved').toBe(204);
    return Number((await response.request().allHeaders())['content-length'] ?? 0);
  }

  /** The size of the photo on screen in pixels, as stored (not as shown). */
  async photoSize(): Promise<{ width: number; height: number }> {
    await expect(this.photo).toBeVisible();
    return this.photo.evaluate(async (el) => {
      const img = el as HTMLImageElement;
      await img.decode();
      return { width: img.naturalWidth, height: img.naturalHeight };
    });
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
    await expect(this.importSummary).toContainText(`All ${count} rows are correct and ready to import.`, { timeout: 60_000 });
    await this.dialog.getByRole('button', { name: `Import ${count} students` }).click();
    // A class of 200 takes the server a while (it allows itself two minutes).
    await expect(this.importSummary).toContainText(`Imported ${count} students.`, { timeout: 130_000 });
    await this.closeDialog();
  }

  /* ---------- export ---------- */

  async exportBranch(): Promise<Download> {
    await this.moreActions.click();
    const download = this.page.waitForEvent('download');
    await this.page.getByRole('menuitem', { name: 'Export this branch to Excel' }).click();
    return download;
  }

  async exportAllBranches(): Promise<Download> {
    await this.moreActions.click();
    const download = this.page.waitForEvent('download');
    await this.page.getByRole('menuitem', { name: 'Export all branches to Excel' }).click();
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

  /** The students on the list who do not hold the register number the data set expects (read in one go). */
  private async wronglyNumbered(students: readonly StudentData[]): Promise<string[]> {
    const numbers = new Map((await readRows(this.listRows)).map((r) => [r.cells[1], r.cells[5]]));
    return students
      .filter((s) => numbers.get(s.admissionNo) !== expectedRegisterNo(s))
      .map((s) => `${s.admissionNo}: ${numbers.get(s.admissionNo) || 'no number'}, not ${expectedRegisterNo(s)}`);
  }

  /** True when every one of these students already holds the number the data set expects. */
  async allNumbered(students: readonly StudentData[]): Promise<boolean> {
    return (await this.wronglyNumbered(students)).length === 0;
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

    await expect.poll(() => this.wronglyNumbered(students)).toEqual([]);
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
   * The rest of a full class: whoever is missing is loaded through the screen's own Excel import (one workbook, both
   * branches), then each list is checked in one go and the forms of the samples are opened (isSampled).
   */
  private async ensureClassmates(batch: number, classmates: readonly StudentData[], beforeImport: () => Promise<void>): Promise<EnsureResult> {
    const missing: StudentData[] = [];
    for (const branch of ['CSE', 'ECE'] as const) {
      await this.show(branch, batch);
      const listed = new Set((await readRows(this.listRows)).map((r) => r.cells[1]));
      missing.push(...classmates.filter((s) => s.branch === branch && !listed.has(s.admissionNo)));
    }
    if (missing.length > 0) {
      await beforeImport();
      const file = await writeStudentImport(`students-${batch}-class.xlsx`, batch, missing);
      await this.open();
      await this.importWorkbook(file, missing.length);
      await this.open();
    }
    for (const branch of ['CSE', 'ECE'] as const) {
      const ofBranch = classmates.filter((s) => s.branch === branch);
      await this.show(branch, batch);
      await this.expectListed(ofBranch);
      for (const student of ofBranch.filter(isSampled)) {
        await this.studentButton(student.name).click();
        await this.expectValues(student);
      }
    }
    return missing.length > 0 ? 'created' : 'verified';
  }

  /**
   * The batch's year, every student it admits to its first year, then register numbers for both branches. The students
   * with a story of their own go in through the form, the rest of a full class through the import. A student who has
   * since moved on to the junior batch (a rejoin) is looked up there. `beforeImport` may refuse to add a missing class.
   */
  async ensureAll(batch: number = BATCH2022.year, beforeImport: () => Promise<void> = async () => {}): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = { [`year ${batch}`]: await this.ensureYear(batch) };
    const stayed: Record<BranchCode, StudentData[]> = { CSE: [], ECE: [] };
    const admitted = [...studentsOf('CSE', batch), ...studentsOf('ECE', batch)];
    for (const student of admitted.filter((s) => !s.classmate)) {
      if (await this.isBetweenMoves(student)) {
        result[student.admissionNo] = 'verified';
        continue;
      }
      const moved = await this.movedTo(student);
      if (moved === undefined) stayed[student.branch].push(student);
      result[student.admissionNo] = await this.ensureStudent(student, moved);
    }
    const classmates = admitted.filter((s) => s.classmate);
    if (classmates.length > 0) {
      result[`${batch}: the rest of the class, ${classmates.length} students`] = await this.ensureClassmates(batch, classmates, beforeImport);
      for (const student of classmates) stayed[student.branch].push(student);
    }
    for (const branch of ['CSE', 'ECE'] as const) result[batch === BATCH2022.year ? `register numbers ${branch}` : `${batch} register numbers ${branch}`] = await this.ensureNumbersOf(stayed[branch], 'Regular');
    return result;
  }

  /**
   * Whether the student of the planned transfers is in the other branch now: a run that stopped between the transfer and
   * the transfer back leaves them there. They must not be admitted a second time; Transfer / Rejoin goes on from there.
   */
  private async isBetweenMoves(student: StudentData): Promise<boolean> {
    if (student.admissionNo !== MOVING_STUDENT.admissionNo) return false;
    await this.show(student.branch === 'CSE' ? 'ECE' : 'CSE', student.batch);
    return (await this.row(student.admissionNo).count()) > 0;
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
