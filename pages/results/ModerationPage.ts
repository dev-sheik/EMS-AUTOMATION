import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Moderation (RS-01) */
export class ModerationPage extends BasePage {
  readonly path = '/results/moderation';

  constructor(page: Page) {
    super(page);
  }
}
