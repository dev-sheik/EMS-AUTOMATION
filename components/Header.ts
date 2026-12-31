import { Locator, Page } from '@playwright/test';

/** The EMS top bar and main menu, present on every signed-in screen. */
export class Header {
  readonly signOutButton: Locator;
  readonly appearanceButton: Locator;
  readonly mainMenu: Locator;

  constructor(page: Page) {
    this.signOutButton = page.getByRole('button', { name: 'Sign out' });
    this.appearanceButton = page.getByRole('button', { name: 'Appearance' });
    this.mainMenu = page.getByRole('navigation', { name: 'Main menu' });
  }

  /** Opens a menu of the main menu and returns the modules it lists, as the user sees them. */
  async modulesOf(menu: string): Promise<string[]> {
    const button = this.mainMenu.getByRole('button', { name: menu, exact: true });
    if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
    const items = this.mainMenu.getByRole('menuitem');
    await items.first().waitFor();
    return (await items.allInnerTexts()).map((t) => t.replace(/\s*soon$/, '').trim());
  }

  async signOut(): Promise<void> {
    await this.signOutButton.click();
  }
}
