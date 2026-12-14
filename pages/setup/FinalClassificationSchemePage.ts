import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Final Classification Scheme (SU-06) */
export class FinalClassificationSchemePage extends BasePage {
  readonly path = '/setup/final-classification';

  constructor(page: Page) {
    super(page);
  }
}
