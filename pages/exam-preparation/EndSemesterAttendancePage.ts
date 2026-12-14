import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** End Semester Attendance (EP-13) */
export class EndSemesterAttendancePage extends BasePage {
  readonly path = '/exam-preparation/end-semester-attendance';

  constructor(page: Page) {
    super(page);
  }
}
