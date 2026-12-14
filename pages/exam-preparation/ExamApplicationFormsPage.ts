import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Exam Application Forms (EP-03) */
export class ExamApplicationFormsPage extends BasePage {
  readonly path = '/exam-preparation/exam-application-forms';

  constructor(page: Page) {
    super(page);
  }
}
