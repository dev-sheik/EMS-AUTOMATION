import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Seating Plans and Reports (EP-09) */
export class SeatingPlansReportsPage extends BasePage {
  readonly path = '/exam-preparation/seating-plans';

  constructor(page: Page) {
    super(page);
  }
}
