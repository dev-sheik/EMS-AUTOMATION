import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Programmes & Branches (SU-01) */
export class ProgrammesBranchesPage extends BasePage {
  readonly path = '/setup/programmes-branches';

  constructor(page: Page) {
    super(page);
  }
}
