import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Internal Test Attendance (EP-12) */
export class InternalTestAttendancePage extends BasePage {
  readonly path = '/exam-preparation/internal-test-attendance';

  constructor(page: Page) {
    super(page);
  }
}
