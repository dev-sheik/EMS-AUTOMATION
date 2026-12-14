import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Internal Test Settings (SU-15) */
export class InternalTestSettingsPage extends BasePage {
  readonly path = '/setup/internal-test-settings';

  constructor(page: Page) {
    super(page);
  }
}
