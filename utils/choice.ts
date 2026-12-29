import type { Locator, Page } from '@playwright/test';

/**
 * One option of a row where exactly one can be chosen (Gender, Status, Odd / Even semester, seating pattern ...).
 * Since the dev change of 2026-12-28 these are radio buttons; before it they were tick boxes. Both are accepted, so the
 * suite runs on an app version from before and after the change. Real tick boxes (several can be ticked) do not use this.
 */
export function choiceOption(scope: Page | Locator, name: string): Locator {
  return scope.getByRole('radio', { name, exact: true }).or(scope.getByRole('checkbox', { name, exact: true }));
}
