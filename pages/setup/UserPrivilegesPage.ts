import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** User Privileges (SU-16) */
export class UserPrivilegesPage extends BasePage {
  readonly path = '/setup/user-privileges';

  constructor(page: Page) {
    super(page);
  }
}
