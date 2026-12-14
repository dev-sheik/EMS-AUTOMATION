import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Semester Grade Scheme (SU-05) */
export class SemesterGradeSchemePage extends BasePage {
  readonly path = '/setup/semester-grades';

  constructor(page: Page) {
    super(page);
  }
}
