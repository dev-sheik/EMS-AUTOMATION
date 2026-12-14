import { Locator } from '@playwright/test';

/** Generic reusable list/table component scoped to a root locator. */
export class DataTable {
  constructor(
    private readonly root: Locator,
    private readonly rowSelector: string,
  ) {}

  get rows(): Locator {
    return this.root.locator(this.rowSelector);
  }

  async count(): Promise<number> {
    return this.rows.count();
  }

  rowByText(text: string | RegExp): Locator {
    return this.rows.filter({ hasText: text });
  }

  async allTexts(selector: string): Promise<string[]> {
    return this.rows.locator(selector).allInnerTexts();
  }
}
