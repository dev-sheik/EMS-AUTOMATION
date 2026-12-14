import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Consolidated Grade Sheet (UG) (RS-03) */
export class ConsolidatedGradeSheetPage extends BasePage {
  readonly path = '/results/consolidated-grade-sheet';

  constructor(page: Page) {
    super(page);
  }
}
