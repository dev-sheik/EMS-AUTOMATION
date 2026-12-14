import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Mark Entry (RS-04) */
export class MarkEntryPage extends BasePage {
  readonly path = '/results/mark-entry';

  constructor(page: Page) {
    super(page);
  }
}
