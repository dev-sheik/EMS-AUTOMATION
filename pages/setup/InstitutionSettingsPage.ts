import { Locator, Page, expect } from '@playwright/test';
import { INSTITUTION_CODE, INSTITUTION_SETTINGS, LOGO_PNG_BASE64, SIGNATURES, type SignatureData } from '../../test-data';
import { type PictureFile, pictureOfDataUrl } from '../../utils/picture';
import type { EnsureResult } from './ProgrammesBranchesPage';
import { SettingsScreenPage } from './SettingsScreenPage';

/** A signature as it was before a test. */
export interface SavedSignature {
  signature: SignatureData;
  picture: string | null;
  printed: boolean;
}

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

  /* ---------- signatures ---------- */

  /** The picture shown for a signature, as the app keeps it (a data URL), or null when there is none. */
  async signaturePicture(s: SignatureData): Promise<string | null> {
    const picture = this.logoPicture(s.label);
    return (await picture.count()) === 0 ? null : picture.getAttribute('src');
  }

  /** "Remove" of one signature: the file box's neighbour. */
  removeSignatureButton(s: SignatureData): Locator {
    return this.logoInput(s.key).locator('xpath=..').getByRole('button', { name: 'Remove', exact: true });
  }

  async uploadSignature(s: SignatureData, file: PictureFile): Promise<void> {
    const before = await this.signaturePicture(s);
    await this.logoInput(s.key).setInputFiles(file);
    await expect.poll(() => this.signaturePicture(s), `the new ${s.label} is shown`).not.toBe(before);
  }

  /** Both signatures and whether each is printed, to put back after a test (`restoreSignatures`). */
  async readSignatures(): Promise<SavedSignature[]> {
    await this.openFresh('Institution details');
    const saved: SavedSignature[] = [];
    for (const s of Object.values(SIGNATURES)) {
      saved.push({ signature: s, picture: await this.signaturePicture(s), printed: (await this.read(s.printSwitch)) === true });
    }
    return saved;
  }

  async restoreSignatures(before: readonly SavedSignature[]): Promise<void> {
    await this.openFresh('Institution details');
    for (const { signature: s, picture, printed } of before) {
      const now = await this.signaturePicture(s);
      if (picture !== now) {
        if (picture === null) await this.removeSignatureButton(s).click();
        else await this.uploadSignature(s, pictureOfDataUrl('signature.png', picture));
      }
      await this.set(s.printSwitch, printed);
    }
    if (await this.saveButton.isEnabled()) await this.save();
  }

  /** Says which signatures are printed on the grade sheet, and saves. */
  async printSignatures(printed: { principal: boolean; controller: boolean }): Promise<void> {
    await this.openFresh('Institution details');
    await this.set(SIGNATURES.principal.printSwitch, printed.principal);
    await this.set(SIGNATURES.controller.printSwitch, printed.controller);
    if (await this.saveButton.isEnabled()) await this.save();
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
