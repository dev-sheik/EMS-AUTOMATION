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

  async signOut(): Promise<void> {
    await this.signOutButton.click();
  }
}
