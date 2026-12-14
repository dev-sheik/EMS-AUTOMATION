import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Exam Settings (SU-13) */
export class ExamSettingsPage extends BasePage {
  readonly path = '/setup/exam-settings';

  constructor(page: Page) {
    super(page);
  }
}
