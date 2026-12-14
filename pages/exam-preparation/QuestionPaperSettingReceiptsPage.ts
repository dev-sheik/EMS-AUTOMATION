import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Question Paper Setting and Receipts (EP-05) */
export class QuestionPaperSettingReceiptsPage extends BasePage {
  readonly path = '/exam-preparation/qp-setting-receipts';

  constructor(page: Page) {
    super(page);
  }
}
