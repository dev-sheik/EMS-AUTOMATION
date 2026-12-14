import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Students (SU-03) */
export class StudentsPage extends BasePage {
  readonly path = '/setup/students';

  constructor(page: Page) {
    super(page);
  }
}
