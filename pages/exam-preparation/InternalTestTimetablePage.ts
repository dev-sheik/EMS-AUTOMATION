import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Internal Test Timetable (EP-08) */
export class InternalTestTimetablePage extends BasePage {
  readonly path = '/exam-preparation/internal-test-timetable';

  constructor(page: Page) {
    super(page);
  }
}
