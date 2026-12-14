import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Result Publication (SU-14) */
export class ResultPublicationPage extends BasePage {
  readonly path = '/setup/result-publication';

  constructor(page: Page) {
    super(page);
  }
}
