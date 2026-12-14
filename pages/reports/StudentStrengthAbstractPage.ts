import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Student Strength Abstract (RP-01) */
export class StudentStrengthAbstractPage extends BasePage {
  readonly path = '/reports/student-strength-abstract';

  constructor(page: Page) {
    super(page);
  }
}
