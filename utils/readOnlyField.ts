import type { Locator, Page } from '@playwright/test';

/** A read-only field as it looks on screen (app change of 2026-12-28: text too long for its field runs through it). */
export interface ReadOnlyField {
  /** The real input, kept for the label and screen readers; it holds the whole value. */
  input: Locator;
  /** The box the user sees; hovering over it shows the whole value and pauses the running text. */
  box: Locator;
  /** The running text; it is there only while the value is too long for the box. */
  running: Locator;
}

export function readOnlyField(page: Page, id: string): ReadOnlyField {
  const input = page.locator(`#${id}`);
  const box = page.locator('div[title]').filter({ has: input });
  // The app marks running text with a class only; there is no role or label to find it by.
  return { input, box, running: box.locator('.marquee-track') };
}
