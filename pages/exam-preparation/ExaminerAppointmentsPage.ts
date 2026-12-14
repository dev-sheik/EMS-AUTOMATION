import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Examiner Appointments (EP-06) */
export class ExaminerAppointmentsPage extends BasePage {
  readonly path = '/exam-preparation/examiner-appointments';

  constructor(page: Page) {
    super(page);
  }
}
