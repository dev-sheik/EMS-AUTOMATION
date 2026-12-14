import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Holidays (SU-11) */
export class HolidaysPage extends BasePage {
  readonly path = '/setup/holidays';

  constructor(page: Page) {
    super(page);
  }
}
