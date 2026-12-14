import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Nominal Roll (EP-01) */
export class NominalRollPage extends BasePage {
  readonly path = '/exam-preparation/nominal-roll';

  constructor(page: Page) {
    super(page);
  }
}
