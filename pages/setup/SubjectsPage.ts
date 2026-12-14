import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Subjects (SU-02) */
export class SubjectsPage extends BasePage {
  readonly path = '/setup/subjects';

  constructor(page: Page) {
    super(page);
  }
}
