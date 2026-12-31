import { randomBytes } from 'node:crypto';
import { Locator, Page, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import type { EnsureResult } from './ProgrammesBranchesPage';
import { fillSecret } from '../../utils/secret';
import { APP_USERS, ADMIN_LOGIN_ID, OverrideData, UserData } from '../../test-data/setup/user-privileges.data';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const MENU_NAMES = ['Setup', 'Exam Preparation', 'Results', 'Reports', 'Internal Staff'] as const;

/**
 * User Privileges (SU-16): users on the left (login ID, status, name and roles); on the right the account, login
 * restrictions, roles and a table of module access where a level other than the roles' one becomes an override.
 *
 * There is no delete: an account is switched off with "Active". This page object never opens or saves the
 * administrator's own account.
 */
export class UserPrivilegesPage extends BasePage {
  readonly path = '/setup/user-privileges';

  readonly userList: Locator;
  readonly search: Locator;
  readonly newButton: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  readonly status: Locator;
  readonly alert: Locator;

  readonly loginId: Locator;
  readonly name: Locator;
  readonly commencesOn: Locator;
  readonly expiresOn: Locator;
  readonly password: Locator;
  readonly active: Locator;
  readonly mustChangePassword: Locator;
  readonly anyAddress: Locator;
  readonly onlyAddresses: Locator;
  readonly addressInput: Locator;
  readonly addAddressButton: Locator;

  constructor(page: Page) {
    super(page);
    this.userList = page.getByRole('complementary', { name: 'Users', exact: true });
    this.search = page.getByRole('searchbox', { name: 'Search users' });
    this.newButton = page.getByRole('button', { name: 'New user', exact: true });
    this.saveButton = page.getByRole('button', { name: 'Save', exact: true });
    this.cancelButton = page.getByRole('button', { name: 'Cancel', exact: true });
    this.status = page.getByRole('status');
    this.alert = page.getByRole('alert');

    this.loginId = page.locator('#u-login');
    this.name = page.locator('#u-name');
    this.commencesOn = page.locator('#u-from');
    this.expiresOn = page.locator('#u-to');
    this.password = page.locator('#u-pw');
    this.active = page.getByRole('checkbox', { name: 'Active', exact: true });
    this.mustChangePassword = page.getByRole('checkbox', { name: 'Must change password at next sign-in', exact: true });
    this.anyAddress = page.getByRole('radio', { name: 'Allow sign-in from any address', exact: true });
    this.onlyAddresses = page.getByRole('radio', { name: 'Only from these addresses', exact: true });
    this.addressInput = page.locator('#u-addr');
    this.addAddressButton = page.getByRole('button', { name: 'Add', exact: true });
  }

  /* ---------- navigation ---------- */

  async open(): Promise<void> {
    const loaded = this.page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/users/screen'));
    await this.goto();
    await loaded;
    await expect(this.userList.getByText('Loading…')).toHaveCount(0);
  }

  /* ---------- the list ---------- */

  /** A user's button on the left: the login ID in bold, then the status, name and roles. */
  userButton(loginId: string): Locator {
    return this.userList.getByRole('button').filter({ has: this.page.getByText(loginId, { exact: true }) });
  }

  /** Opens a user on the form. Never used for the administrator's account. */
  async select(loginId: string): Promise<void> {
    expect(loginId, 'the administrator account is never opened for editing').not.toBe(ADMIN_LOGIN_ID);
    await this.userButton(loginId).click();
    await expect(this.userButton(loginId)).toHaveAttribute('aria-current', 'true');
    await expect(this.loginId).toHaveValue(loginId);
  }

  async startNew(): Promise<void> {
    await this.newButton.click();
    await expect(this.loginId).toHaveValue('');
    await expect(this.page.getByText('Password', { exact: true })).toBeVisible();
  }

  async expectListRow(u: UserData): Promise<void> {
    const button = this.userButton(u.loginId);
    await expect(button).toHaveCount(1);
    await expect(button).toContainText(u.status);
    await expect(button).toContainText(`${u.name} · ${[...u.roles].sort().join(', ')}`);
  }

  /* ---------- roles and module access ---------- */

  roleBox(role: string): Locator {
    return this.page.getByRole('checkbox', { name: role, exact: true });
  }

  /** The line of a menu in the access table: an arrow (▸ closed, ▾ open), the menu name, then "11 of 16 visible". */
  menuToggle(menu: string): Locator {
    return this.page.getByRole('button').filter({ hasText: new RegExp(`^[▸▾]?\\s*${escape(menu)}\\s*\\d+ of \\d+ visible$`) });
  }

  async expandMenu(menu: string): Promise<void> {
    const toggle = this.menuToggle(menu);
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  }

  /** The level buttons of a module (None / Read / Full, or Deny / Allow). */
  levelGroup(module: string): Locator {
    return this.page.getByRole('group', { name: `${module} access`, exact: true });
  }

  moduleRow(module: string): Locator {
    return this.page.getByRole('row').filter({ has: this.levelGroup(module) });
  }

  /**
   * The line under an overridden module with its "Until" date, reason and what the role gives. It has no name of its
   * own: it is the row right after the module's row.
   */
  overrideLine(module: string): Locator {
    return this.moduleRow(module).locator('xpath=following-sibling::tr[1]');
  }

  async setOverride(o: OverrideData): Promise<void> {
    await this.levelGroup(o.module).getByRole('button', { name: o.level, exact: true }).click();
    const line = this.overrideLine(o.module);
    await line.getByLabel('Until', { exact: true }).fill(o.until);
    await line.getByLabel('Reason', { exact: true }).fill(o.reason);
  }

  async expectOverride(o: OverrideData): Promise<void> {
    await expect(this.levelGroup(o.module).getByRole('button', { name: o.level, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(this.moduleRow(o.module)).toContainText('Override');
    const line = this.overrideLine(o.module);
    await expect(line.getByLabel('Until', { exact: true })).toHaveValue(o.until);
    await expect(line.getByLabel('Reason', { exact: true })).toHaveValue(o.reason);
    await expect(line).toContainText(`The role gives ${o.roleGives}.`);
  }

  /** Opens every menu of the access table, so every override shows. */
  async expandAllMenus(): Promise<void> {
    for (const m of MENU_NAMES) await this.expandMenu(m);
  }

  /** Clears every override (each one's "reset" link) so only the roles count. */
  async resetOverrides(): Promise<void> {
    await this.expandAllMenus();
    const resets = this.page.getByRole('button', { name: 'reset', exact: true });
    while ((await resets.count()) > 0) await resets.first().click();
  }

  /* ---------- the form ---------- */

  /** Fills the account, roles and overrides. A new account gets a random password that is never kept (see the data file). */
  async fillForm(u: UserData, isNew: boolean): Promise<void> {
    await this.loginId.fill(u.loginId);
    await this.name.fill(u.name);
    await this.commencesOn.fill(u.commencesOn);
    await this.expiresOn.fill(u.expiresOn);
    if (isNew) await fillSecret(this.password, this.throwawayPassword());
    await this.active.setChecked(u.active);
    await this.mustChangePassword.setChecked(u.mustChangePassword);
    await this.anyAddress.check();
    for (const role of await this.roleNames()) await this.roleBox(role).setChecked(u.roles.includes(role));
    await this.resetOverrides();
    for (const o of u.overrides) await this.setOverride(o);
  }

  /**
   * The names of every role the Roles section offers (the seeded ones and any added since). The section has no name
   * of its own; its role boxes sit beside the hint under them, so the hint's parent holds them.
   */
  async roleNames(): Promise<string[]> {
    const labels = this.page.getByText(/^A role is a reusable set of access levels\./).locator('xpath=..').locator('label');
    await expect(labels.first()).toBeVisible();
    return (await labels.allInnerTexts()).map((t) => t.trim());
  }

  async expectForm(u: UserData): Promise<void> {
    await expect(this.loginId).toHaveValue(u.loginId);
    await expect(this.name).toHaveValue(u.name);
    await expect(this.commencesOn).toHaveValue(u.commencesOn);
    await expect(this.expiresOn).toHaveValue(u.expiresOn);
    // A saved password is never shown.
    await expect(this.password).toHaveValue('');
    await expect(this.active).toBeChecked({ checked: u.active });
    await expect(this.mustChangePassword).toBeChecked({ checked: u.mustChangePassword });
    await expect(this.anyAddress).toBeChecked();
    for (const role of await this.roleNames()) await expect(this.roleBox(role), role).toBeChecked({ checked: u.roles.includes(role) });
    await this.expandAllMenus();
    await expect(this.page.getByText('Override', { exact: true })).toHaveCount(u.overrides.length);
    for (const o of u.overrides) await this.expectOverride(o);
    await expect(this.menuToggle('Setup')).toContainText(u.setupVisible);
  }

  /** A valid password nobody knows; only the Read-only account is ever signed in to with one (utils/readOnlyUser.ts). */
  throwawayPassword(): string {
    return `E2e-${randomBytes(12).toString('base64url')}`;
  }

  /** The "Set all" buttons of a menu's line in the access table (Deny / Read / Full). */
  setAllButton(menu: string, level: 'Deny' | 'Read' | 'Full'): Locator {
    return this.page.getByRole('row').filter({ has: this.menuToggle(menu) }).getByRole('button', { name: level, exact: true });
  }

  /* ---------- actions ---------- */

  async save(): Promise<void> {
    await this.saveButton.click();
    await expect(this.status, `Save failed: ${await this.alert.allTextContents()}`).toHaveText('SAVED');
  }

  /** Switches an inactive account on with a new password (and overrides), so it can be signed in to until `restoreUser` switches it off. */
  async activate(u: UserData, password: string, overrides: readonly OverrideData[] = []): Promise<void> {
    await this.open();
    if ((await this.userButton(u.loginId).count()) === 0) await this.ensureUser(u);
    await this.select(u.loginId);
    await fillSecret(this.password, password);
    await this.active.check();
    if (overrides.length > 0) await this.expandAllMenus();
    for (const o of overrides) await this.setOverride(o);
    await this.save();
  }

  /** Puts an account back to its data-set values after a test changed it (saves only when something differs). */
  async restoreUser(u: UserData): Promise<void> {
    await this.open();
    await this.select(u.loginId);
    await this.fillForm(u, false);
    if (await this.saveButton.isEnabled()) await this.save();
    await this.open();
    await this.select(u.loginId);
    await this.expectForm(u);
  }

  /* ---------- ensure: create when missing, otherwise verify and move on ---------- */

  async ensureUser(u: UserData): Promise<EnsureResult> {
    await this.open();
    if (await this.userButton(u.loginId).count()) {
      await this.expectListRow(u);
      await this.select(u.loginId);
      await this.expectForm(u);
      return 'verified';
    }

    await this.startNew();
    await this.fillForm(u, true);
    await this.save();
    await this.open();
    await this.expectListRow(u);
    await this.select(u.loginId);
    await this.expectForm(u);
    return 'created';
  }

  async ensureAll(): Promise<Record<string, EnsureResult>> {
    const result: Record<string, EnsureResult> = {};
    for (const u of APP_USERS) result[u.loginId] = await this.ensureUser(u);
    return result;
  }
}
