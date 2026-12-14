import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Question Paper Code Assignment (EP-04) */
export class QuestionPaperCodeAssignmentPage extends BasePage {
  readonly path = '/exam-preparation/qp-code-assignment';

  constructor(page: Page) {
    super(page);
  }
}
