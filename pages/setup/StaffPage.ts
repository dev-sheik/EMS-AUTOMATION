import { Download, Locator, Page, expect } from '@playwright/test';
import { HANDLING_YEAR, HandledSubjectData, STAFF, StaffData } from '../../test-data';
import { BasePage } from '../BasePage';
import type { EnsureResult } from './ProgrammesBranchesPage';
import { onceConfirm } from '../../utils/confirm';
import { choiceOption } from '../../utils/choice';

const PREFERENCE_BOXES = [
  'Valuation UG', 'Valuation PG', 'Practical UG', 'Practical PG', 'Q.P. setting UG', 'Q.P. setting PG', 'Viva UG', 'Viva PG',
] as const;

/** Staff (SU-07): staff listed on the left, one long form on the right. */
export class StaffPage extends BasePage {
  readonly path = '/setup/staff';

  readonly newButton: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly deleteButton: Locator;
  readonly status: Locator;
  readonly alert: Locator;
  readonly moreActions: Locator;
  readonly dialog: Locator;
  readonly search: Locator;
  readonly categoryFilter: Locator;
  readonly departmentFilter: Locator;
  readonly listTable: Locator;

  constructor(page: Page) {
    super(page);
    this.newButton = page.getByRole('button', { name: 'New staff' });
    this.saveButton = page.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = page.getByRole('button', { name: 'Cancel', exact: true });
    this.deleteButton = page.getByRole('button', { name: 'Delete', exact: true });
    this.status = page.getByRole('status');
    this.alert = page.getByRole('alert');
    this.moreActions = page.getByRole('button', { name: 'More actions' });
    this.dialog = page.locator('dialog[open]');
    this.search = page.getByRole('searchbox', { name: 'Search staff by name or code' });
    this.categoryFilter = page.locator('#f-category');
    this.departmentFilter = page.locator('#f-department');
    this.listTable = page.getByRole('table').first();
  }

  async open(): Promise<void> {
    const loaded = this.page.waitForResponse((r) => r.url().includes('/api/staff') && r.request().method() === 'GET');
    await this.goto();
    await loaded;
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
    await expect(this.newButton).toBeVisible();
  }

  /** Opens the screen as a user who may only read it: there is no "New staff" button to wait for. */
  async openToRead(): Promise<void> {
    const loaded = this.page.waitForResponse((r) => r.url().includes('/api/staff') && r.request().method() === 'GET');
    await this.goto();
    await loaded;
    await expect(this.search).toBeVisible();
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
  }

  /* ---------- the list ---------- */

  staffButton(name: string): Locator {
    return this.listTable.getByRole('button', { name, exact: true });
  }

  row(name: string): Locator {
    return this.listTable.getByRole('row').filter({ has: this.page.getByRole('button', { name, exact: true }) });
  }

  get listedNames(): Promise<string[]> {
    return this.listTable.locator('tbody tr td:nth-child(2) button').allInnerTexts();
  }

  async find(text: string): Promise<void> {
    await this.search.fill(text);
    // Either some rows or the empty-list message: the list has finished loading and filtering.
    await expect(this.listTable.getByRole('row').nth(1).or(this.page.getByText(/No staff yet|Nobody matches/))).toBeVisible();
  }

  async select(name: string): Promise<void> {
    await this.staffButton(name).click();
    await expect(this.row(name)).toHaveAttribute('aria-current', 'true');
    await expect(this.field('name')).toHaveValue(name);
  }

  async startNew(): Promise<void> {
    await this.newButton.click();
    await expect(this.field('name')).toHaveValue('');
  }

  /* ---------- the form ---------- */

  field(key: string): Locator {
    return this.page.locator(`#st-${key}`);
  }

  choice(legend: string): Locator {
    return this.page.getByRole('group', { name: legend, exact: true });
  }

  async choose(legend: string, label: string): Promise<void> {
    await choiceOption(this.choice(legend), label).check();
  }

  preference(label: string): Locator {
    return this.page.getByRole('checkbox', { name: label, exact: true });
  }

  /** Picks a value from a lookup box; if the list does not have it yet, adds it with the "+" button. */
  async chooseLookup(key: 'department' | 'board', value: string): Promise<void> {
    const select = this.field(key);
    const existing = await select.locator('option').allInnerTexts();
    if (!existing.includes(value)) {
      await this.page.getByRole('button', { name: `Add a new ${key}` }).click();
      await this.page.getByLabel(`New ${key} name`).fill(value);
      await this.page.getByRole('button', { name: 'Add', exact: true }).click();
      await expect(select.locator('option', { hasText: value })).toHaveCount(1);
    }
    await select.selectOption({ label: value });
  }

  async fillForm(s: StaffData): Promise<void> {
    await this.choose('Category', s.category);
    await this.field('name').fill(s.name);
    await this.field('code').fill(s.code);
    await this.choose('Gender', s.gender);
    await this.field('dateOfBirth').fill(s.dateOfBirth);
    await this.field('dateOfRetirement').fill(s.dateOfRetirement);
    await this.field('qualification').fill(s.qualification);
    await this.field('designation').fill(s.designation);
    await this.field('yearsOfExperience').fill(String(s.yearsOfExperience));
    if (s.department) await this.chooseLookup('department', s.department);
    if (s.board) await this.chooseLookup('board', s.board);
    await this.field('institution').fill(s.institution);
    await this.field('location').fill(s.location);
    await this.field('fare').fill(String(s.fare));
    await this.field('distanceKm').fill(String(s.distanceKm));
    await this.field('collegeAddress').fill(s.collegeAddress);
    await this.field('collegePin').fill(s.collegePin);
    await this.field('collegePhone').fill(s.collegePhone);
    await this.field('collegeEmail').fill(s.collegeEmail);
    await this.field('residentialAddress').fill(s.residentialAddress);
    await this.field('residentialPin').fill(s.residentialPin);
    await this.field('residentialPhone').fill(s.residentialPhone);
    await this.field('residentialEmail').fill(s.residentialEmail);
    await this.choose('Preferred contact', s.preferredContact);
    for (const box of PREFERENCE_BOXES) await this.preference(box).setChecked(s.preferences.includes(box));
    await this.field('bankAccountNumber').fill(s.bankAccountNumber);
    await this.field('bankAccountName').fill(s.bankAccountName);
    await this.field('bankName').fill(s.bankName);
    await this.field('bankBranch').fill(s.bankBranch);
    await this.field('ifscCode').fill(s.ifscCode);
    await this.field('loginId').fill(s.loginId);
    await this.choose('Status', s.status);
    await this.choose('Internal mark entry', s.internalMarkEntry);
    await this.choose('Attendance entry', s.attendanceEntry);
    for (const subject of s.handling) await this.addHandling(subject);
  }

  async expectForm(s: StaffData): Promise<void> {
    const text: Record<string, string> = {
      name: s.name, code: s.code, dateOfBirth: s.dateOfBirth, dateOfRetirement: s.dateOfRetirement, qualification: s.qualification,
      designation: s.designation, institution: s.institution, location: s.location, collegeAddress: s.collegeAddress,
      collegePin: s.collegePin, collegePhone: s.collegePhone, collegeEmail: s.collegeEmail, residentialAddress: s.residentialAddress,
      residentialPin: s.residentialPin, residentialPhone: s.residentialPhone, residentialEmail: s.residentialEmail,
      bankAccountNumber: s.bankAccountNumber, bankAccountName: s.bankAccountName, bankName: s.bankName, bankBranch: s.bankBranch,
      ifscCode: s.ifscCode, loginId: s.loginId,
    };
    for (const [key, value] of Object.entries(text)) await expect(this.field(key), key).toHaveValue(value);
    expect(Number(await this.field('yearsOfExperience').inputValue()), 'yearsOfExperience').toBe(s.yearsOfExperience);
    expect(Number(await this.field('fare').inputValue()), 'fare').toBe(s.fare);
    expect(Number(await this.field('distanceKm').inputValue()), 'distanceKm').toBe(s.distanceKm);

    if (s.department) expect(await this.selectedText('department'), 'department').toBe(s.department);
    if (s.board) expect(await this.selectedText('board'), 'board').toBe(s.board);

    const choices: [string, string][] = [
      ['Category', s.category], ['Gender', s.gender], ['Preferred contact', s.preferredContact], ['Status', s.status],
      ['Internal mark entry', s.internalMarkEntry], ['Attendance entry', s.attendanceEntry],
    ];
    for (const [legend, label] of choices) {
      await expect(choiceOption(this.choice(legend), label), `${legend}: ${label}`).toBeChecked();
    }
    for (const box of PREFERENCE_BOXES) await expect(this.preference(box), box).toBeChecked({ checked: s.preferences.includes(box) });
    await this.expectHandling(s.handling);
  }

  async selectedText(key: 'department' | 'board'): Promise<string> {
    return this.field(key).evaluate((el) => (el as HTMLSelectElement).selectedOptions[0]?.textContent ?? '');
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

  /* ---------- subjects handling ---------- */

  get handlingPicker(): Locator {
    return this.page.getByRole('group', { name: 'Subjects to add', exact: true });
  }

  handlingRow(code: string): Locator {
    return this.page.getByRole('row').filter({ has: this.page.getByLabel(`Section for ${code}`, { exact: true }) });
  }

  private async selectByPrefix(select: Locator, prefix: string): Promise<void> {
    const options = await select.locator('option').allInnerTexts();
    const found = options.find((o) => o.startsWith(prefix));
    if (!found) throw new Error(`No option starting "${prefix}" among: ${options.join(' | ')}`);
    await select.selectOption({ label: found });
  }

  /** Picks the year and course, ticks the subject, chooses the section and adds it (not saved until Save). */
  async addHandling(subject: HandledSubjectData, year: number = HANDLING_YEAR): Promise<void> {
    if (await this.handlingRow(subject.code).count()) return;
    await this.page.getByLabel('Year', { exact: true }).selectOption(String(year));
    await this.selectByPrefix(this.page.getByLabel('Course', { exact: true }), subject.course);
    const box = this.handlingPicker.getByRole('checkbox', { name: new RegExp(subject.code) });
    await box.check();
    await this.page.getByLabel('Section for the subjects being added').selectOption({ label: subject.section });
    await this.page.getByRole('button', { name: /^Add (\d+ )?selected$/ }).click();
    await expect(this.handlingRow(subject.code)).toBeVisible();
  }

  async expectHandling(rows: readonly HandledSubjectData[]): Promise<void> {
    await expect(this.page.getByLabel(/^Section for (?!the subjects)/)).toHaveCount(rows.length);
    for (const subject of rows) {
      const row = this.handlingRow(subject.code);
      await expect(row, subject.code).toBeVisible();
      await expect(row.getByLabel(`Section for ${subject.code}`)).toHaveValue(subject.section === 'All' ? '' : subject.section);
    }
  }

  /* ---------- ensure ---------- */

  /** Finds the member by code, so a list of any size still shows exactly one row. */
  async openMember(s: Pick<StaffData, 'name' | 'code'>): Promise<boolean> {
    await this.open();
    await this.find(s.code);
    if ((await this.row(s.name).count()) === 0) return false;
    await this.select(s.name);
    return true;
  }

  async ensureStaff(s: StaffData): Promise<EnsureResult> {
    if (await this.openMember(s)) {
      await this.expectForm(s);
      return 'verified';
    }

    await this.open();
    await this.startNew();
    await this.fillForm(s);
    await this.save();
    expect(await this.openMember(s), `${s.name} is in the list after saving`).toBe(true);
    await this.expectForm(s);
    return 'created';
  }

  async ensureAll(): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const s of STAFF) result[s.code] = await this.ensureStaff(s);
    return result;
  }

  /** Deletes the member if there; used to clean up after tests, whatever happened in them. */
  async removeIfPresent(s: Pick<StaffData, 'name' | 'code'>): Promise<void> {
    if (!(await this.openMember(s))) return;
    await this.deleteSelected();
    await expect(this.row(s.name)).toHaveCount(0);
  }

  /* ---------- import and export ---------- */

  /** Opens the More actions menu and clicks an item; the menu can re-render as the list finishes loading, so it retries. */
  private async clickMenuItem(name: string): Promise<void> {
    const item = this.page.getByRole('menuitem', { name });
    await expect(async () => {
      if (!(await item.isVisible())) await this.moreActions.click();
      await item.click({ timeout: 2000 });
    }).toPass({ timeout: 15_000 });
  }

  async openImportDialog(): Promise<void> {
    await this.clickMenuItem('Import staff from Excel');
    await expect(this.dialog.getByText('Import staff from Excel').first()).toBeVisible();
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

  async exportStaff(): Promise<Download> {
    const download = this.page.waitForEvent('download');
    await this.clickMenuItem('Export staff to Excel');
    return download;
  }
}
