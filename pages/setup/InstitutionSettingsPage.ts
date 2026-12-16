import { Locator, Page, expect } from '@playwright/test';
import { INSTITUTION_CODE, INSTITUTION_SETTINGS, LOGO_PNG_BASE64 } from '../../test-data';
import type { EnsureResult } from './ProgrammesBranchesPage';
import { SettingsScreenPage } from './SettingsScreenPage';

/** Institution Settings (SU-12): five groups listed on the left, the selected one on the right. */
export class InstitutionSettingsPage extends SettingsScreenPage {
  readonly path = '/setup/institution-settings';
  protected readonly firstGroup = 'Institution details';
  protected readonly screenApi = '/api/settings/institution';

  readonly institutionCode: Locator;

  constructor(page: Page) {
    super(page);
    this.institutionCode = page.getByLabel('Institution code', { exact: true });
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
