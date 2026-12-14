import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Practical Exam Schedules (EP-10) */
export class PracticalExamSchedulesPage extends BasePage {
  readonly path = '/exam-preparation/practical-schedules';

  constructor(page: Page) {
    super(page);
  }
}
