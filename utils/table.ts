import { Locator, expect } from '@playwright/test';

/**
 * Whole tables read in one go. With classes of 100 a list has hundreds of cells: asked for one by one that is minutes of
 * waiting on every screen, so the rows are read together and compared as one list.
 */
export interface TableRow {
  /** Each cell's text. */
  cells: string[];
  /** The boxes and drop-downs of the row, by their accessible name. */
  boxes: { label: string; value: string; checked: boolean; disabled: boolean }[];
}

/** Every row the locator finds, e.g. `page.locator('table').first().locator('tbody > tr')`. */
export function readRows(rows: Locator): Promise<TableRow[]> {
  return rows.evaluateAll((elements) =>
    elements.map((row) => ({
      cells: [...row.querySelectorAll(':scope > td, :scope > th')].map((cell) => (cell.textContent ?? '').trim()),
      boxes: [...row.querySelectorAll('input, select')].map((box) => ({
        label: box.getAttribute('aria-label') ?? '',
        value: (box as HTMLInputElement).value,
        checked: (box as HTMLInputElement).checked === true,
        disabled: (box as HTMLInputElement).disabled,
      })),
    })),
  );
}

/** Waits until what `pick` reads from each row is what is expected; a difference shows the whole list, row by row. */
export async function expectRows<T>(rows: Locator, pick: (row: TableRow) => T, expected: readonly T[], message?: string): Promise<void> {
  await expect.poll(async () => (await readRows(rows)).map(pick), { message, timeout: 30_000 }).toEqual(expected);
}
