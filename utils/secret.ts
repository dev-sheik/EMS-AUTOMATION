import { Locator, expect } from '@playwright/test';

/**
 * Types a secret without it showing in the report. `fill` names its step after the value ('Fill "<password>"'), and
 * reports are published, so the value is set in the page instead (the step is just "Evaluate"). The native setter
 * plus an input event is what React listens to, so the form sees it like typing.
 */
export async function fillSecret(field: Locator, value: string): Promise<void> {
  await field.evaluate((el, v) => {
    const input = el as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  await expect(field).not.toHaveValue('');
}
