import { Locator, Page, expect } from '@playwright/test';
import type { StaffData } from '../test-data/setup/staff.data';

/**
 * Chooses a member of staff, by staff code (which only they match), in the type-to-narrow lists of the mark entry
 * screens. The app closes such a list on any scroll, and the scroll that brings the box into view can reach the page
 * after the list has opened, so opening, typing and choosing are tried again together.
 */
export async function chooseStaff(page: Page, picker: Locator, staff: StaffData): Promise<void> {
  const name = new RegExp(`^${staff.name.replace(/\./g, '\\.')}`);
  const option = page.getByRole('option', { name }).first();
  await picker.scrollIntoViewIfNeeded();
  await expect(async () => {
    await picker.click();
    await picker.fill(staff.code);
    await option.click({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await expect(picker).toHaveValue(name);
}
