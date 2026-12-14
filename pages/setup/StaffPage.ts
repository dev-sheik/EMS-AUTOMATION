import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Staff (SU-07) */
export class StaffPage extends BasePage {
  readonly path = '/setup/staff';

  constructor(page: Page) {
    super(page);
  }
}
