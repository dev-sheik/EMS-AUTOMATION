import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Individual Mark Entry (RS-02) */
export class IndividualMarkEntryPage extends BasePage {
  readonly path = '/results/individual-mark-entry';

  constructor(page: Page) {
    super(page);
  }
}
