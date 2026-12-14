import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Dummy Numbering (EP-14) */
export class DummyNumberingPage extends BasePage {
  readonly path = '/exam-preparation/dummy-numbering';

  constructor(page: Page) {
    super(page);
  }
}
