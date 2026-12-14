import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Exam Halls (SU-10) */
export class ExamHallsPage extends BasePage {
  readonly path = '/setup/exam-halls';

  constructor(page: Page) {
    super(page);
  }
}
