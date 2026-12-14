import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Institution Settings (SU-12) */
export class InstitutionSettingsPage extends BasePage {
  readonly path = '/setup/institution-settings';

  constructor(page: Page) {
    super(page);
  }
}
