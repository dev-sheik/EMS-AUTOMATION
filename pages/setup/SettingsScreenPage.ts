import { Locator, Page, expect } from '@playwright/test';
import type { SettingsGroupData, SettingValue } from '../../test-data';
import { BasePage } from '../BasePage';
import type { EnsureResult } from './ProgrammesBranchesPage';

/**
 * Screens built from a list of settings groups (Institution Settings, Exam Settings): the groups on the left, the selected
 * group's fields on the right, one Save for the group. Fields are found by their label.
 */
export abstract class SettingsScreenPage extends BasePage {
  /** The group shown when the screen opens. */
  protected abstract readonly firstGroup: string;
  /** The API call that fills the screen, so a test knows the data has arrived. */
  protected abstract readonly screenApi: string;

  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly status: Locator;
  readonly alert: Locator;

  protected constructor(page: Page) {
    super(page);
    this.saveButton = page.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = page.getByRole('button', { name: 'Cancel', exact: true });
    this.status = page.getByRole('status');
    this.alert = page.getByRole('alert');
  }

  async open(): Promise<void> {
    const loaded = this.page.waitForResponse((r) => r.url().includes(this.screenApi) && r.request().method() === 'GET');
    await this.goto();
    await loaded;
    await expect(this.page.getByText('Loading…')).toHaveCount(0);
    await expect(this.groupButton(this.firstGroup)).toBeVisible();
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
      await expect(this.field(label), label).toBeVisible();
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
}
