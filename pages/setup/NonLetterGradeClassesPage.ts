import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Non-Letter Grade Classes (SU-04) */
export class NonLetterGradeClassesPage extends BasePage {
  readonly path = '/setup/non-letter-grades';

  constructor(page: Page) {
    super(page);
  }
}
