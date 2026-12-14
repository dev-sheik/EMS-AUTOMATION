import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Duty Allotments and Claims (EP-11) */
export class DutyAllotmentsClaimsPage extends BasePage {
  readonly path = '/exam-preparation/duty-allotments';

  constructor(page: Page) {
    super(page);
  }
}
