import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Transfer and Rejoin Handling (SU-09) */
export class TransferRejoinHandlingPage extends BasePage {
  readonly path = '/setup/transfer-rejoin';

  constructor(page: Page) {
    super(page);
  }
}
