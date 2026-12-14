import { Locator, Page, expect } from '@playwright/test';
import { INSTITUTION_CODE, INSTITUTION_SETTINGS, LOGO_PNG_BASE64, SettingsGroupData, SettingValue } from '../../test-data';
import { BasePage } from '../BasePage';
import type { EnsureResult } from './ProgrammesBranchesPage';

/** Institution Settings (SU-12): five groups listed on the left, the selected one on the right. */
export class InstitutionSettingsPage extends BasePage {
  readonly path = '/setup/institution-settings';

  readonly institutionCode: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly status: Locator;
  readonly alert: Locator;

  constructor(page: Page) {
    super(page);
    this.institutionCode = page.getByLabel('Institution code', { exact: true });
    this.saveButton = page.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = page.getByRole('button', { name: 'Cancel', exact: true });
    this.status = page.getByRole('status');
    this.alert = page.getByRole('alert');
  }

  async open(): Promise<void> {
    await this.goto();
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
    await expect(this.institutionCode).toBeVisible();
  }

  /** The group buttons in the list show the name and a line of help, so match on the start of the name. */
  groupButton(group: string): Locator {
    return this.page.getByRole('button', { name: new RegExp(`^${group.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) });
  }

  async openGroup(group: string): Promise<void> {
    await this.groupButton(group).click();
    await expect(this.groupButton(group)).toHaveAttribute('aria-current', 'true');
  }

  /** Fresh page load, then the group. */
  async openFresh(group: string): Promise<void> {
    await this.open();
    await this.openGroup(group);
  }

  field(label: string): Locator {
    return this.page.getByLabel(label, { exact: true });
  }

  /** The value as the user sees it: typed text, the chosen option's label, or true/false for a switch. */
  async read(label: string): Promise<SettingValue> {
    return this.field(label).evaluate((el) => {
      if (el.getAttribute('role') === 'switch') return el.getAttribute('aria-checked') === 'true';
      if (el instanceof HTMLSelectElement) return el.selectedOptions[0]?.textContent ?? '';
      const input = el as HTMLInputElement;
      return input.type === 'number' && input.value !== '' ? Number(input.value) : input.value;
    });
  }

  async set(label: string, value: SettingValue): Promise<void> {
    const control = this.field(label);
    if (typeof value === 'boolean') {
      if ((await this.read(label)) !== value) await control.click();
    } else if ((await control.evaluate((el) => el.tagName)) === 'SELECT') {
      await control.selectOption({ label: String(value) });
    } else {
      await control.fill(String(value));
    }
  }

  async save(): Promise<void> {
    await this.saveButton.click();
    await expect(this.status, `Save failed: ${await this.alert.allTextContents()}`).toHaveText('SAVED');
  }

  /** Fields whose value differs from what is wanted. */
  async differences(values: Record<string, SettingValue>): Promise<string[]> {
    const wrong: string[] = [];
    for (const [label, wanted] of Object.entries(values)) {
      if ((await this.read(label)) !== wanted) wrong.push(label);
    }
    return wrong;
  }

  async expectValues(values: Record<string, SettingValue>): Promise<void> {
    for (const [label, wanted] of Object.entries(values)) {
      const control = this.field(label);
      await expect(control, label).toBeVisible();
      expect(await this.read(label), label).toBe(wanted);
    }
  }

  /**
   * Opens the group and checks every field. If any is different it is changed and saved, then the page is reloaded and
   * everything is checked again from what the server kept.
   */
  async ensureGroup(data: SettingsGroupData): Promise<EnsureResult> {
    await this.openFresh(data.group);
    const wrong = await this.differences(data.values);
    if (wrong.length === 0) return 'verified';

    for (const label of wrong) await this.set(label, data.values[label]!);
    await this.save();
    await this.openFresh(data.group);
    await this.expectValues(data.values);
    return 'created';
  }

  async ensureAll(): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const data of INSTITUTION_SETTINGS) result[data.group] = await this.ensureGroup(data);
    return result;
  }

  /** Register numbers start with this code, so it has to be set before students are numbered. */
  async ensureInstitutionCode(code: string = INSTITUTION_CODE): Promise<EnsureResult> {
    await this.open();
    if ((await this.institutionCode.inputValue()) === code) return 'verified';

    await this.institutionCode.fill(code);
    await this.save();
    await this.open();
    await expect(this.institutionCode).toHaveValue(code);
    return 'created';
  }

  /* ---------- logos ---------- */

  logoPicture(label: string): Locator {
    return this.page.getByRole('img', { name: label, exact: true });
  }

  /** The hidden file input has the setting key as its id (the key holds dots, so it is matched as an attribute). */
  logoInput(key: string): Locator {
    return this.page.locator(`[id="${key}"]`);
  }

  async uploadLogo(key: string, file: { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
    await this.logoInput(key).setInputFiles(file);
  }

  static readonly logoFile = {
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: Buffer.from(LOGO_PNG_BASE64, 'base64'),
  };

  /** A logo is on the form; if not, one is uploaded and saved. */
  async ensureLogo(key: string, label: string): Promise<EnsureResult> {
    await this.openFresh('Institution details');
    if (await this.logoPicture(label).count()) return 'verified';

    await this.uploadLogo(key, InstitutionSettingsPage.logoFile);
    await expect(this.logoPicture(label)).toBeVisible();
    await this.save();
    await this.openFresh('Institution details');
    await expect(this.logoPicture(label)).toBeVisible();
    return 'created';
  }

  /* ---------- remuneration rates ---------- */

  get rateInputs(): Locator {
    return this.page.locator('table input:not([disabled])');
  }

  async rateValue(input: Locator): Promise<number | null> {
    const text = (await input.inputValue()).replace(/,/g, '').trim();
    return text === '' ? null : Number(text);
  }

  async ensureRate(amount: number): Promise<EnsureResult> {
    await this.openFresh('Remuneration rates');
    const first = this.rateInputs.first();
    await expect(first).toBeVisible();
    if ((await this.rateValue(first)) === amount) return 'verified';

    await first.fill(String(amount));
    await this.save();
    await this.openFresh('Remuneration rates');
    expect(await this.rateValue(this.rateInputs.first())).toBe(amount);
    return 'created';
  }
}
