import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Internal Marks Processing (EP-15) */
export class InternalMarksProcessingPage extends BasePage {
  readonly path = '/exam-preparation/internal-marks-processing';

  constructor(page: Page) {
    super(page);
  }
}
